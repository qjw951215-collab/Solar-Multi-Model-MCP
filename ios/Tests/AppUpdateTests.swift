import XCTest
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import SolarDialogueCore

final class AppUpdateTests: XCTestCase {
    private let version = AppReleaseVersion(version: "1.3.0", build: 4)!
    private let endpoint = "https://example.invalid/api/dialogue"
    private let token = String(repeating: "a", count: 64)

    private func client(_ body: Data, httpCode: Int = 200) throws -> DialogueClient {
        let credential = try DialogueCredential(endpoint: endpoint, token: token)
        return DialogueClient(credential: credential) { request in
            XCTAssertEqual(request.url, credential.endpoint)
            XCTAssertEqual(request.httpMethod, "POST")
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer " + credential.token)
            let json = try JSONSerialization.jsonObject(with: XCTUnwrap(request.httpBody)) as? [String: String]
            XCTAssertEqual(json, ["mode": "status"])
            return (body, HTTPURLResponse(url: credential.endpoint, statusCode: httpCode,
                                          httpVersion: "HTTP/1.1", headerFields: nil)!)
        }
    }

    private func payload(_ manifest: Any? = nil) throws -> Data {
        var json: [String: Any] = ["ok": true, "reply": "status"]
        json["app_update"] = manifest
        return try JSONSerialization.data(withJSONObject: json)
    }

    private func valid(version: String = "1.4.0", build: Int = 5) -> [String: Any] {
        ["version": version, "build": build, "download_url": "https://github.com/example-owner/example_repo/releases/download/v1.4.0/Solar.ipa",
         "sha256": String(repeating: "AB", count: 32), "size_bytes": 12345, "release_notes": "新功能"]
    }

    func testNumericVersionComparison() {
        XCTAssertTrue(AppReleaseVersion(version: "1.10.0", build: 1)! > version)
        XCTAssertTrue(AppReleaseVersion(version: "1.3.0", build: 5)! > version)
        XCTAssertTrue(AppReleaseVersion(version: "1.2.99", build: 99)! < version)
        XCTAssertNil(AppReleaseVersion(version: "1.03.0", build: 3))
        XCTAssertNil(AppReleaseVersion(version: "1.2", build: 3))
        XCTAssertNil(AppReleaseVersion(version: "1.3.0", build: 0))
    }

    func testAbsentAndNullManifest() async throws {
        let absent = try await client(payload()).checkAppUpdate(current: version)
        let null = try await client(payload(NSNull())).checkAppUpdate(current: version)
        XCTAssertEqual(absent, .notAdvertised)
        XCTAssertEqual(null, .notAdvertised)
    }

    func testNewerAndOlderManifest() async throws {
        let value = try await client(payload(valid())).checkAppUpdate(current: version)
        guard case .available(let manifest) = value else { return XCTFail("expected update") }
        XCTAssertEqual(manifest.release.description, "1.4.0 (5)")
        XCTAssertEqual(manifest.sizeBytes, 12345)
        XCTAssertEqual(manifest.sha256, String(repeating: "ab", count: 32))
        let installed = try await client(payload(valid(version: "1.3.0", build: 4))).checkAppUpdate(current: version)
        let downgrade = try await client(payload(valid(version: "1.2.99", build: 99))).checkAppUpdate(current: version)
        XCTAssertEqual(installed, .noNewerVersion)
        XCTAssertEqual(downgrade, .noNewerVersion)
    }

    func testUnsafeURLRejected() {
        for candidate in [
            "http://github.com/a/b/releases/download/v1/Solar.ipa",
            "https://github.com.evil.invalid/a/b/releases/download/v1/Solar.ipa",
            "https://attacker@github.com/a/b/releases/download/v1/Solar.ipa",
            "https://github.com:443/a/b/releases/download/v1/Solar.ipa",
            "https://github.com/a/b/releases/download/v1/Solar.ipa?token=x",
            "https://github.com/a/b/releases/download/v1/Solar.ipa#fragment",
            "https://github.com/a/b/releases/download/%2e%2e/Solar.ipa",
            "https://github.com/a/b/releases/download/../Solar.ipa",
            "https://github.com/a/b/releases/latest/download/Solar.ipa",
            "https://github.com/a/b/releases/download/v1/Solar.zip",
            "https://github.com/a/b/releases/download/v1/Solar%2Eipa",
            "https://github.com/a/b/releases/download/v1/Solar.ipa\n"
        ] {
            XCTAssertNil(AppUpdateManifest.releaseURL(candidate), "accepted \(candidate)")
        }
        XCTAssertNotNil(AppUpdateManifest.releaseURL("https://github.com/example-owner/example_repo/releases/download/v1.4.0/Solar.ipa"))
    }

    func testMalformedManifestAndRedirectRejected() async throws {
        for (key, value) in [("size_bytes", 0 as Any), ("sha256", "placeholder" as Any), ("download_url", "https://elsewhere.invalid/a.ipa" as Any), ("version", "bad" as Any), ("build", 0 as Any)] {
            var invalid = valid()
            invalid[key] = value
            do {
                _ = try await client(payload(invalid)).checkAppUpdate(current: version)
                XCTFail("accepted \(key)")
            } catch {
                XCTAssertEqual(error as? AppUpdateError, .invalidManifest)
            }
        }
        do {
            _ = try await client(payload(valid()), httpCode: 302).checkAppUpdate(current: version)
            XCTFail("accepted redirect")
        } catch {
            XCTAssertEqual(error as? DialogueError, .redirect)
        }
    }

    func testNetworkFailureDoesNotReportLatest() async throws {
        let credential = try DialogueCredential(endpoint: endpoint, token: token)
        let c = DialogueClient(credential: credential) { _ in throw URLError(.notConnectedToInternet) }
        do {
            _ = try await c.checkAppUpdate(current: version)
            XCTFail("network failure should be reported")
        } catch {
            XCTAssertEqual((error as? URLError)?.code, .notConnectedToInternet)
        }
    }
}
