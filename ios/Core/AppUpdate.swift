import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Canonical release version used for numeric comparison, not string ordering.
struct AppReleaseVersion: Comparable, Equatable, Sendable {
    let major: Int
    let minor: Int
    let patch: Int
    let build: Int

    init?(version: String, build: Int) {
        let parts = version.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3, build > 0 else { return nil }
        var values: [Int] = []
        for part in parts {
            guard !part.isEmpty, part.utf8.count <= 9,
                  part.utf8.allSatisfy({ $0 >= 48 && $0 <= 57 }),
                  part.count == 1 || part.first != "0",
                  let value = Int(part) else { return nil }
            values.append(value)
        }
        self.major = values[0]
        self.minor = values[1]
        self.patch = values[2]
        self.build = build
    }

    var description: String { "\(major).\(minor).\(patch) (\(build))" }

    static func < (lhs: Self, rhs: Self) -> Bool {
        [lhs.major, lhs.minor, lhs.patch, lhs.build].lexicographicallyPrecedes(
            [rhs.major, rhs.minor, rhs.patch, rhs.build]
        )
    }

    static func installed(bundle: Bundle = .main) -> Self? {
        guard let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
              let buildString = bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
              buildString.utf8.allSatisfy({ $0 >= 48 && $0 <= 57 }),
              let build = Int(buildString) else { return nil }
        return Self(version: version, build: build)
    }
}

struct AppUpdateManifest: Equatable, Sendable {
    let release: AppReleaseVersion
    let downloadURL: URL
    let sha256: String
    let sizeBytes: Int64
    let releaseNotes: String

    fileprivate struct Wire: Decodable {
        let version: String
        let build: Int
        let downloadURL: String
        let sha256: String
        let sizeBytes: Int64
        let releaseNotes: String

        enum CodingKeys: String, CodingKey {
            case version, build, sha256
            case downloadURL = "download_url"
            case sizeBytes = "size_bytes"
            case releaseNotes = "release_notes"
        }
    }

    fileprivate init(wire: Wire) throws {
        guard let release = AppReleaseVersion(version: wire.version, build: wire.build),
              let url = Self.releaseURL(wire.downloadURL),
              wire.sha256.utf8.count == 64,
              wire.sha256.utf8.allSatisfy({
                  ($0 >= 48 && $0 <= 57) || ($0 >= 65 && $0 <= 70) || ($0 >= 97 && $0 <= 102)
              }),
              wire.sizeBytes > 0, wire.releaseNotes.utf16.count <= 4000
        else { throw AppUpdateError.invalidManifest }
        self.release = release
        self.downloadURL = url
        self.sha256 = wire.sha256.lowercased()
        self.sizeBytes = wire.sizeBytes
        self.releaseNotes = wire.releaseNotes
    }

    /// No URL normalization, userinfo, ports, percent-escapes, traversal,
    /// arbitrary hosts, query or fragment. A pinned asset path only.
    static func releaseURL(_ raw: String) -> URL? {
        guard raw.utf8.count <= 1500,
              raw.hasPrefix("https://github.com/"),
              let parts = URLComponents(string: raw),
              parts.scheme == "https", parts.host == "github.com",
              parts.user == nil, parts.password == nil, parts.port == nil,
              parts.query == nil, parts.fragment == nil,
              parts.percentEncodedPath == parts.path,
              let url = parts.url, url.absoluteString == raw
        else { return nil }
        let path = parts.path.split(separator: "/", omittingEmptySubsequences: false)
        guard path.count == 7, path[0].isEmpty,
              path[3] == "releases", path[4] == "download"
        else { return nil }
        func safe(_ component: Substring, dotAllowed: Bool = true) -> Bool {
            !component.isEmpty && component != "." && component != ".." &&
            component.utf8.allSatisfy {
                ($0 >= 65 && $0 <= 90) || ($0 >= 97 && $0 <= 122) ||
                ($0 >= 48 && $0 <= 57) || $0 == 45 ||
                (dotAllowed && ($0 == 46 || $0 == 95))
            }
        }
        guard safe(path[1], dotAllowed: false), safe(path[2]), safe(path[5]),
              safe(path[6]), path[6].lowercased().hasSuffix(".ipa"),
              path[6].count > 4
        else { return nil }
        return url
    }
}

enum AppUpdateResult: Equatable, Sendable {
    /// Older servers and null manifests do not imply the app is current.
    case notAdvertised
    case noNewerVersion
    case available(AppUpdateManifest)
}

enum AppUpdateError: LocalizedError, Equatable {
    case invalidManifest
    case installedVersionUnavailable

    var errorDescription: String? {
        switch self {
        case .invalidManifest: return "服务器提供的更新信息格式不正确，已拒绝打开下载链接。"
        case .installedVersionUnavailable: return "无法识别当前应用版本。"
        }
    }
}

extension DialogueClient {
    /// Explicitly called by the update UI. Uses the existing ephemeral,
    /// redirect-rejecting authenticated transport, but never requests inference.
    /// It returns only the validated manifest, not credentials or response text.
    func checkAppUpdate(current: AppReleaseVersion) async throws -> AppUpdateResult {
        var req = URLRequest(url: credential.endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer " + credential.token, forHTTPHeaderField: "Authorization")
        req.setValue("2", forHTTPHeaderField: DialogueClient.protocolHeader)
        req.httpBody = try JSONSerialization.data(withJSONObject: ["mode": "status"])
        try Task.checkCancellation()
        let (data, http) = try await transport(req)
        try Task.checkCancellation()
        if (300..<400).contains(http.statusCode) { throw DialogueError.redirect }
        if http.statusCode == 401 || http.statusCode == 403 { throw DialogueError.authentication }
        if http.statusCode == 503 { throw DialogueError.serviceNotConfigured }
        guard (200..<300).contains(http.statusCode), data.count <= 128 * 1024,
              let reply = try? JSONDecoder().decode(DialogueReply.self, from: data), reply.ok
        else { throw DialogueError.rejected }

        struct Status: Decodable {
            let appUpdate: AppUpdateManifest.Wire?
            enum CodingKeys: String, CodingKey { case appUpdate = "app_update" }
        }
        guard let status = try? JSONDecoder().decode(Status.self, from: data)
        else { throw AppUpdateError.invalidManifest }
        guard let wire = status.appUpdate else { return .notAdvertised }
        let manifest = try AppUpdateManifest(wire: wire)
        return manifest.release > current ? .available(manifest) : .noNewerVersion
    }
}
