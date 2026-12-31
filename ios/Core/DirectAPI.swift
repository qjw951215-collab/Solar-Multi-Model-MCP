import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Explicitly selected app-only connection; never changes Siri's credential.
enum AppConnectionMode: String, CaseIterable, Identifiable, Sendable {
    case mcp, direct
    var id: Self { self }
    var title: String { self == .mcp ? "MCP 服务" : "API 直连" }
}
enum DirectAPIProtocol: String, CaseIterable, Codable, Identifiable, Sendable {
    case openAI, anthropic, gemini
    var id: Self { self }
    var title: String {
        switch self {
        case .openAI: return "OpenAI 兼容"
        case .anthropic: return "Claude 原生 Messages"
        case .gemini: return "Gemini 原生 GenerateContent"
        }
    }
    var defaultPath: String { self == .gemini ? "v1beta" : "v1" }
}
enum DirectAPIPreset: String, CaseIterable, Identifiable {
    case siliconFlow, tackleKey, aiHubMix, bailianCN, bailianSG, bailianHK, bailianUS, deepSeek, kimiCN, kimiGlobal, zhipu, doubao, miniMax, openAI, claude, gemini, openRouter, groq, mistral, nvidia, custom
    var id: Self { self }
    var title: String {
        switch self {
        case .siliconFlow: return "硅基流动"
        case .tackleKey: return "TackleKey"
        case .aiHubMix: return "AIHubMix"
        case .bailianCN: return "阿里云百炼 / 通义千问 · 北京"
        case .bailianSG: return "阿里云百炼 / 通义千问 · 新加坡"
        case .bailianHK: return "阿里云百炼 / 通义千问 · 香港"
        case .bailianUS: return "阿里云百炼 / 通义千问 · 美国"
        case .openAI: return "OpenAI"
        case .claude: return "Anthropic Claude"
        case .gemini: return "Google Gemini"
        case .deepSeek: return "DeepSeek"
        case .kimiCN: return "月之暗面 Kimi · 中国"
        case .kimiGlobal: return "月之暗面 Kimi · 国际"
        case .zhipu: return "智谱 GLM"
        case .doubao: return "火山方舟 / 豆包"
        case .miniMax: return "MiniMax"
        case .openRouter: return "OpenRouter"
        case .groq: return "Groq"
        case .mistral: return "Mistral AI"
        case .nvidia: return "NVIDIA NIM"
        case .custom: return "自定义供应商"
        }
    }
    var wireProtocol: DirectAPIProtocol { self == .claude ? .anthropic : (self == .gemini ? .gemini : .openAI) }
    var baseURL: String {
        switch self {
        case .siliconFlow: return "https://api.siliconflow.cn/v1"
        case .tackleKey: return "https://api.tacklekey.com/v1"
        case .aiHubMix: return "https://aihubmix.com/v1"
        case .bailianCN: return "https://dashscope.aliyuncs.com/compatible-mode/v1"
        case .bailianSG: return "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
        case .bailianHK: return "https://cn-hongkong.dashscope.aliyuncs.com/compatible-mode/v1"
        case .bailianUS: return "https://dashscope-us.aliyuncs.com/compatible-mode/v1"
        case .openAI: return "https://api.openai.com/v1"
        case .claude: return "https://api.anthropic.com/v1"
        case .gemini: return "https://generativelanguage.googleapis.com/v1beta"
        case .deepSeek: return "https://api.deepseek.com"
        case .kimiCN: return "https://api.moonshot.cn/v1"
        case .kimiGlobal: return "https://api.moonshot.ai/v1"
        case .zhipu: return "https://open.bigmodel.cn/api/paas/v4"
        case .doubao: return "https://ark.cn-beijing.volces.com/api/v3"
        case .miniMax: return "https://api.minimax.io/v1"
        case .openRouter: return "https://openrouter.ai/api/v1"
        case .groq: return "https://api.groq.com/openai/v1"
        case .mistral: return "https://api.mistral.ai/openai/v1"
        case .nvidia: return "https://integrate.api.nvidia.com/v1"
        case .custom: return ""
        }
    }
    var documentationURL: URL? {
        switch self {
        case .siliconFlow: return URL(string: "https://docs.siliconflow.cn/docs/userguide/quickstart")
        case .tackleKey: return URL(string: "https://tacklekey.com/integrations/openai-sdk-base-url")
        case .aiHubMix: return URL(string: "https://aihubmix.com/developers")
        case .bailianCN, .bailianSG, .bailianHK, .bailianUS: return URL(string: "https://help.aliyun.com/zh/model-studio/base-url")
        case .openAI: return URL(string: "https://developers.openai.com/api/reference/resources/models/methods/list")
        case .claude: return URL(string: "https://platform.claude.com/docs/en/api/models/list")
        case .gemini: return URL(string: "https://aistudio.google.com/api-reference/models")
        case .deepSeek: return URL(string: "https://api-docs.deepseek.com/")
        case .kimiCN: return URL(string: "https://platform.kimi.com/docs/get-api-key")
        case .kimiGlobal: return URL(string: "https://platform.kimi.ai/docs/get-your-api-key")
        case .zhipu: return URL(string: "https://docs.bigmodel.cn/cn/best-practice/case/ai-search-engine")
        case .doubao: return URL(string: "https://docs.volcengine.com/docs/ark/compatible-with-openai-sdk?lang=zh")
        case .miniMax: return URL(string: "https://platform.minimax.io/docs/guides/text-generation")
        case .openRouter: return URL(string: "https://openrouter.ai/docs/quickstart")
        case .groq: return URL(string: "https://console.groq.com/docs/openai")
        case .mistral: return URL(string: "https://docs.mistral.ai/inference/conversations/chat-completion")
        case .nvidia: return URL(string: "https://docs.api.nvidia.com/nim/reference/llm-apis")
        case .custom: return nil
        }
    }
}
/// Each supplied account is independent; catalog discovery never transfers
/// one profile's key to another endpoint.
struct DirectAPIProfile: Codable, Identifiable, Equatable, Sendable {
    let id: UUID
    let name: String
    var credential: DirectAPICredential
    init(id: UUID = UUID(), name: String, credential: DirectAPICredential) {
        self.id = id
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        self.name = clean.isEmpty ? (credential.baseURL.host ?? "API") : String(clean.prefix(100))
        self.credential = credential
    }
}
struct DirectAPISelection: Equatable, Sendable {
    let id: UUID
    let label: String
    let capabilities: DialogueCapabilities
    init(_ profile: DirectAPIProfile) {
        id = profile.id
        label = profile.name + " · " + profile.credential.model
        capabilities = profile.credential.localCapabilities
    }
}
struct DirectAPIProfiles: Codable, Equatable, Sendable {
    var profiles: [DirectAPIProfile] = []
    var selectedID: UUID?
    var selected: DirectAPIProfile? { profiles.first { $0.id == selectedID } }
    mutating func save(_ profile: DirectAPIProfile) {
        if let i = profiles.firstIndex(where: { $0.id == profile.id }) { profiles[i] = profile }
        else { profiles.append(profile) }
        selectedID = profile.id
    }
    mutating func select(_ id: UUID) throws {
        guard profiles.contains(where: { $0.id == id }) else { throw DirectAPIError.invalidModel }
        selectedID = id
    }
    mutating func remove(_ id: UUID) {
        profiles.removeAll { $0.id == id }
        if selectedID == id { selectedID = nil }
    }
}
enum DirectAPIError: Error, LocalizedError, Equatable {
    case invalidURL, invalidKey, invalidModel, noModels, incompatibleCatalog, imagesNotEnabled, unsupportedAttachment, missingAnthropicOutputLimit
    var errorDescription: String? {
        switch self {
        case .invalidURL: return "请填写供应商的 HTTPS API Base URL（例如 https://api.example.com/v1），不含账号、参数或片段。"
        case .invalidKey: return "请填写供应商 API Key，不含空白或换行。"
        case .invalidModel: return "请先读取模型列表并选择一个模型。"
        case .noModels: return "此接口未返回任何模型；请检查密钥权限及供应商地址。"
        case .incompatibleCatalog: return "模型列表格式不兼容或不完整，此连接未保存。"
        case .imagesNotEnabled: return "当前直连模型未确认支持图片输入，请选择相应模型或切回 MCP。"
        case .missingAnthropicOutputLimit: return "Claude 原生接口要求 max_tokens。请重新读取模型元数据，或输入此模型供应商公布的最大输出 Token 数；不设置任意低额度。"
        case .unsupportedAttachment: return "通用 API 直连模式支持文字及有明确确认的图片输入。PDF、音频与视频请使用 MCP 模式。"
        }
    }
}
struct DirectAPICredential: Codable, Sendable, Equatable {
    let baseURL: URL
    let key: String
    let model: String
    let allowsImages: Bool
    let wireProtocol: DirectAPIProtocol
    let nativeMaxTokens: Int?
    var providerLabel: String { "API 直连 · " + (baseURL.host ?? "") }
    var localCapabilities: DialogueCapabilities {
        let caps = DialogueCapabilities.localMaximum
        return DialogueCapabilities(protocolVersion: caps.protocolVersion, activeProtocol: caps.activeProtocol,
            maxTextChars: caps.maxTextChars, maxTextBytes: caps.maxTextBytes, maxRequestBytes: caps.maxRequestBytes,
            maxMediaBytes: caps.maxMediaBytes, maxImageDimension: caps.maxImageDimension, maxImagePixels: caps.maxImagePixels,
            mediaMimeTypes: allowsImages ? ["image/jpeg", "image/png"] : [], maxResponseBytes: nil,
            maxRequestSeconds: nil, legacyReplyMaxChars: nil)
    }

    init(base raw: String, key rawKey: String, model: String, allowsImages: Bool = false, wireProtocol: DirectAPIProtocol = .openAI, nativeMaxTokens: Int? = nil) throws {
        self.baseURL = try Self.normalizedBase(raw, wireProtocol: wireProtocol)
        self.key = try Self.normalizedKey(rawKey)
        guard Self.validModelID(model) else { throw DirectAPIError.invalidModel }
        self.model = model
        self.allowsImages = allowsImages
        self.wireProtocol = wireProtocol
        self.nativeMaxTokens = nativeMaxTokens.flatMap { $0 > 0 ? $0 : nil }
        if wireProtocol == .gemini { guard Self.validGeminiModelID(model) else { throw DirectAPIError.invalidModel } }
    }
    static func normalizedBase(_ raw: String, wireProtocol: DirectAPIProtocol = .openAI) throws -> URL {
        guard var value = URLComponents(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
              value.scheme?.lowercased() == "https",
              let host = value.host, !host.isEmpty,
              value.user == nil, value.password == nil, value.query == nil, value.fragment == nil,
              value.port.map({ (1...65_535).contains($0) }) ?? true else { throw DirectAPIError.invalidURL }
        value.scheme = "https"
        // Keep provider prefixes such as /api/v1. Refuse ambiguous encoded
        // separators, traversal and characters that proxies may reinterpret.
        let rawPath = value.percentEncodedPath
        guard rawPath.utf8.allSatisfy({
            (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) ||
            [45, 46, 47, 95, 126].contains($0)
        }), !rawPath.contains("//") else { throw DirectAPIError.invalidURL }
        var path = rawPath.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard !path.contains("."), !path.contains("..") else { throw DirectAPIError.invalidURL }
        if path.count >= 2, path[path.count - 2] == "chat", path.last == "completions" { path.removeLast(2) }
        else if path.last == "models" || (wireProtocol == .anthropic && path.last == "messages") { path.removeLast() }
        // Preserve an explicitly root-level endpoint (e.g. DeepSeek); presets use
        // the exact documented path rather than guessing a protocol prefix.
        value.percentEncodedPath = path.isEmpty ? "" : "/" + path.joined(separator: "/")
        guard let url = value.url else { throw DirectAPIError.invalidURL }
        return url
    }
    static func normalizedKey(_ raw: String) throws -> String {
        var value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.lowercased().hasPrefix("bearer ") { value = String(value.dropFirst(7)).trimmingCharacters(in: .whitespacesAndNewlines) }
        // Authorization headers are never built using control characters.
        guard !value.isEmpty, value.utf8.count <= 16_384,
              value.utf8.allSatisfy({ (33...126).contains($0) }) else { throw DirectAPIError.invalidKey }
        return value
    }
    static func validModelID(_ id: String) -> Bool {
        !id.isEmpty && id.utf8.count <= 4096 &&
        id == id.trimmingCharacters(in: .whitespacesAndNewlines) &&
        id.unicodeScalars.allSatisfy { !CharacterSet.controlCharacters.contains($0) }
    }
    static func validGeminiModelID(_ id: String) -> Bool {
        let name = id.hasPrefix("models/") ? String(id.dropFirst(7)) : id
        return !name.isEmpty && name.utf8.allSatisfy {
            (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45 || $0 == 95 || $0 == 46
        } && name != "." && name != ".."
    }
    // Revalidate instead of trusting encoded local values.
    private enum CodingKeys: String, CodingKey { case baseURL, key, model, allowsImages, wireProtocol, nativeMaxTokens }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        try self.init(base: c.decode(URL.self, forKey: .baseURL).absoluteString,
                      key: c.decode(String.self, forKey: .key),
                      model: c.decode(String.self, forKey: .model),
                      allowsImages: c.decodeIfPresent(Bool.self, forKey: .allowsImages) ?? false,
                      wireProtocol: c.decodeIfPresent(DirectAPIProtocol.self, forKey: .wireProtocol) ?? .openAI,
                      nativeMaxTokens: c.decodeIfPresent(Int.self, forKey: .nativeMaxTokens))
    }
}

struct DirectAPIModel: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let ownedBy: String?
    let displayName: String?
    let maxTokens: Int?
    let imageSupported: Bool?
    enum CodingKeys: String, CodingKey {
        case id, imageSupported, capabilities
        case ownedBy = "owned_by", displayName = "display_name", maxTokens = "max_tokens"
    }
    init(id: String, ownedBy: String?, displayName: String? = nil, maxTokens: Int? = nil, imageSupported: Bool? = nil) {
        self.id = id; self.ownedBy = ownedBy; self.displayName = displayName; self.maxTokens = maxTokens; self.imageSupported = imageSupported
    }
    private struct Capabilities: Decodable {
        let imageInput: ImageInput?
        enum CodingKeys: String, CodingKey { case imageInput = "image_input" }
        struct ImageInput: Decodable { let supported: Bool? }
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let capabilities = try? c.decode(Capabilities.self, forKey: .capabilities)
        self.init(id: try c.decode(String.self, forKey: .id), ownedBy: try c.decodeIfPresent(String.self, forKey: .ownedBy),
                  displayName: try c.decodeIfPresent(String.self, forKey: .displayName),
                  maxTokens: try c.decodeIfPresent(Int.self, forKey: .maxTokens),
                  imageSupported: capabilities?.imageInput?.supported)
    }
}
private struct DirectModelPage: Decodable {
    let data: [DirectAPIModel]
    let hasMore: Bool?
    let lastID: String?
    enum CodingKeys: String, CodingKey { case data; case hasMore = "has_more"; case lastID = "last_id" }
}
private struct GeminiModelPage: Decodable {
    let models: [Model]
    let nextPageToken: String?
    struct Model: Decodable {
        let name: String
        let displayName: String?
        let outputTokenLimit: Int?
        let supportedGenerationMethods: [String]?
    }
}
struct DirectAPIClient: Sendable {
    typealias Transport = DialogueClient.Transport
    let credential: DirectAPICredential
    private let transport: Transport
    init(credential: DirectAPICredential, transport: Transport? = nil) {
        self.credential = credential
        self.transport = transport ?? { try await BoundedDialogueTransport.send($0) }
    }
    private static func checkedHTTP(_ response: HTTPURLResponse) throws {
        if (300..<400).contains(response.statusCode) { throw DialogueError.redirect }
        if response.statusCode == 401 || response.statusCode == 403 { throw DialogueError.authentication }
        guard (200..<300).contains(response.statusCode) else { throw DialogueError.rejected }
    }
    private func makeRequest(url: URL, method: String, timeout: TimeInterval) -> URLRequest {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        request.httpMethod = method
        switch credential.wireProtocol {
        case .openAI: request.setValue("Bearer " + credential.key, forHTTPHeaderField: "Authorization")
        case .anthropic:
            request.setValue("Bearer " + credential.key, forHTTPHeaderField: "Authorization")
            request.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        case .gemini: request.setValue(credential.key, forHTTPHeaderField: "x-goog-api-key")
        }
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
    /// Catalog discovery only; no inference or model-name heuristics. An
    /// advertised model may be embedding/audio-only or require extra permissions.
    static func discover(base: String, key: String, wireProtocol: DirectAPIProtocol = .openAI, transport: Transport? = nil) async throws -> [DirectAPIModel] {
        let validated = try DirectAPICredential(base: base, key: key, model: "catalog", wireProtocol: wireProtocol)
        let client = DirectAPIClient(credential: validated, transport: transport ?? { try await BoundedDialogueTransport.send($0, catalogue: true) })
        let endpoint = validated.baseURL.appendingPathComponent("models", isDirectory: false)
        var cursor: String?
        var visited = Set<String>()
        var result: [DirectAPIModel] = []
        var modelIDs = Set<String>()
        // Bound metadata work, not model usage. Fail explicitly if any page
        // cannot be obtained; never pretend a partial catalogue is complete.
        for _ in 0..<100 {
            try Task.checkCancellation()
            guard var components = URLComponents(url: endpoint, resolvingAgainstBaseURL: false) else { throw DirectAPIError.invalidURL }
            if let cursor {
                let name = wireProtocol == .gemini ? "pageToken" : (wireProtocol == .anthropic ? "after_id" : "after")
                components.queryItems = [URLQueryItem(name: name, value: cursor)]
                // Opaque provider cursor: preserve literal plus signs for
                // servers that parse the query using form-style decoding.
                components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
            }
            guard let url = components.url else { throw DirectAPIError.invalidURL }
            let request = client.makeRequest(url: url, method: "GET", timeout: 30)
            let (data, response) = try await client.transport(request)
            try Task.checkCancellation()
            try checkedHTTP(response)
            guard data.count <= BoundedDialogueTransport.catalogueResponseBytes else { throw DirectAPIError.incompatibleCatalog }
            let items: [DirectAPIModel], nextCursor: String?, more: Bool
            if wireProtocol == .gemini {
                guard let page = try? JSONDecoder().decode(GeminiModelPage.self, from: data) else { throw DirectAPIError.incompatibleCatalog }
                items = page.models.filter { $0.supportedGenerationMethods?.contains("generateContent") == true && DirectAPICredential.validGeminiModelID($0.name) }.map {
                    DirectAPIModel(id: $0.name, ownedBy: nil, displayName: $0.displayName, maxTokens: $0.outputTokenLimit)
                }
                nextCursor = page.nextPageToken
                more = !(nextCursor?.isEmpty ?? true)
            } else {
                guard let page = try? JSONDecoder().decode(DirectModelPage.self, from: data) else { throw DirectAPIError.incompatibleCatalog }
                items = page.data
                nextCursor = page.lastID ?? page.data.last?.id
                more = page.hasMore == true
            }
            for item in items {
                guard DirectAPICredential.validModelID(item.id) else { continue }
                if modelIDs.insert(item.id).inserted { result.append(item) }
            }
            if !more {
                guard !result.isEmpty else { throw DirectAPIError.noModels }
                return result
            }
            guard let next = nextCursor, !next.isEmpty, next.utf8.count <= 4096, visited.insert(next).inserted else { throw DirectAPIError.incompatibleCatalog }
            cursor = next
        }
        throw DirectAPIError.incompatibleCatalog
    }

    private func generationEndpoint() throws -> URL {
        switch credential.wireProtocol {
        case .openAI: return credential.baseURL.appendingPathComponent("chat", isDirectory: true).appendingPathComponent("completions", isDirectory: false)
        case .anthropic: return credential.baseURL.appendingPathComponent("messages", isDirectory: false)
        case .gemini:
            guard DirectAPICredential.validGeminiModelID(credential.model) else { throw DirectAPIError.invalidModel }
            let id = credential.model.hasPrefix("models/") ? String(credential.model.dropFirst(7)) : credential.model
            return credential.baseURL.appendingPathComponent("models", isDirectory: true).appendingPathComponent(id + ":generateContent", isDirectory: false)
        }
    }
    /// Full completed text turns plus the new question. Only negotiated real
    /// provider constraints and local memory safeguards; do not silently
    /// trim context or invent token budgets.
    func request(prompt: String, previous: [Turn], attachment: Attachment? = nil, consent: Bool = false) throws -> URLRequest {
        guard !prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw DialogueError.invalidPrompt }
        let wire = credential.wireProtocol
        // Fail before allocating huge JSON/Base64 requests. This lower bound
        // cannot reject a request that fits the existing local transport envelope.
        let limit = DialogueCapabilities.localMaximum.maxRequestBytes
        var minimum = prompt.utf8.count
        guard minimum <= limit else { throw DialogueError.invalidPrompt }
        if let attachment {
            let bytes = attachment.data.count
            guard bytes <= limit - minimum else { throw DialogueError.invalidPrompt }
            minimum += bytes
        }
        var messages: [[String: Any]] = []
        func textMessage(_ role: String, _ content: String) -> [String: Any] {
            if wire == .gemini { return ["role": role == "assistant" ? "model" : role, "parts": [["text": content]]] }
            return ["role": role, "content": content]
        }
        for turn in previous where turn.state == .completed {
            try Task.checkCancellation()
            guard let reply = turn.reply else { continue }
            let qBytes = turn.prompt.utf8.count, aBytes = reply.utf8.count
            guard qBytes <= limit - minimum else { throw DialogueError.invalidPrompt }
            minimum += qBytes
            guard aBytes <= limit - minimum else { throw DialogueError.invalidPrompt }
            minimum += aBytes
            messages.append(textMessage("user", turn.prompt))
            messages.append(textMessage("assistant", reply))
        }
        if let attachment {
            guard consent else { throw DialogueError.consentRequired }
            guard attachment.isImage else { throw DirectAPIError.unsupportedAttachment }
            guard credential.allowsImages else { throw DirectAPIError.imagesNotEnabled }
            let base64 = attachment.data.base64EncodedString()
            switch wire {
            case .openAI:
                messages.append(["role": "user", "content": [
                    ["type": "text", "text": prompt],
                    ["type": "image_url", "image_url": ["url": "data:" + attachment.mimeType + ";base64," + base64]]
                ] as [[String: Any]]])
            case .anthropic:
                messages.append(["role": "user", "content": [
                    ["type": "text", "text": prompt],
                    ["type": "image", "source": ["type": "base64", "media_type": attachment.mimeType, "data": base64]]
                ] as [[String: Any]]])
            case .gemini:
                messages.append(["role": "user", "parts": [
                    ["text": prompt],
                    ["inlineData": ["mimeType": attachment.mimeType, "data": base64]]
                ] as [[String: Any]]])
            }
        } else {
            messages.append(textMessage("user", prompt))
        }
        let endpoint = try generationEndpoint()
        var request = makeRequest(url: endpoint, method: "POST", timeout: BoundedDialogueTransport.Timing.ask.request)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let payload: [String: Any]
        switch wire {
        case .openAI: payload = ["model": credential.model, "messages": messages, "stream": false]
        case .anthropic:
            guard let requiredMaximum = credential.nativeMaxTokens, requiredMaximum > 0 else { throw DirectAPIError.missingAnthropicOutputLimit }
            // Official Messages requires max_tokens. Use advertised (or
            // explicitly supplied) actual model ceiling rather than fixed cap.
            // SSE is buffered and fully validated before returning; this avoids
            // Anthropic's short non-streaming request restriction.
            request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
            payload = ["model": credential.model, "messages": messages, "max_tokens": requiredMaximum, "stream": true]
        case .gemini: payload = ["contents": messages]
        }
        try Task.checkCancellation()
        let bytes = try JSONSerialization.data(withJSONObject: payload, options: [.withoutEscapingSlashes])
        try Task.checkCancellation()
        guard bytes.count <= DialogueCapabilities.localMaximum.maxRequestBytes else { throw DialogueError.invalidPrompt }
        request.httpBody = bytes
        return request
    }
    private struct ChatResponse: Decodable {
        let model: String?
        let choices: [Choice]
        struct Choice: Decodable {
            let message: Message
            let finishReason: String?
            enum CodingKeys: String, CodingKey { case message; case finishReason = "finish_reason" }
            struct Message: Decodable {
                let content: String?
            }
        }
    }
    private struct GeminiResponse: Decodable {
        let modelVersion: String?
        let candidates: [Candidate]?
        struct Candidate: Decodable {
            let content: Content?
            let finishReason: String?
            struct Content: Decodable {
                let parts: [Part]
                struct Part: Decodable { let text: String?; let thought: Bool? }
            }
        }
    }
    private struct AnthropicEvent: Decodable {
        let type: String
        let message: Message?
        let delta: Delta?
        let contentBlock: Block?
        enum CodingKeys: String, CodingKey { case type, message, delta; case contentBlock = "content_block" }
        struct Message: Decodable { let model: String? }
        struct Delta: Decodable {
            let type: String?; let text: String?; let stopReason: String?
            enum CodingKeys: String, CodingKey { case type, text; case stopReason = "stop_reason" }
        }
        struct Block: Decodable { let type: String; let text: String? }
    }
    private static func parseAnthropic(_ data: Data) throws -> (String, String?, Bool) {
        guard let raw = String(data: data, encoding: .utf8) else { throw DialogueError.invalidResponse }
        var text = "", model: String?, stopReason: String?, didStop = false
        var eventData: [String] = []
        func consume() throws {
            guard !eventData.isEmpty else { return }
            let json = Data(eventData.joined(separator: "\n").utf8)
            eventData.removeAll(keepingCapacity: true)
            guard let event = try? JSONDecoder().decode(AnthropicEvent.self, from: json) else { throw DialogueError.invalidResponse }
            switch event.type {
            case "message_start": model = event.message?.model
            case "content_block_start":
                if event.contentBlock?.type == "text", let initial = event.contentBlock?.text { text += initial }
            case "content_block_delta":
                if event.delta?.type == "text_delta", let delta = event.delta?.text { text += delta }
            case "message_delta": if let reason = event.delta?.stopReason { stopReason = reason }
            case "message_stop": didStop = true
            case "error": throw DialogueError.rejected
            default: break
            }
        }
        // Parse only SSE data fields (ignore comments, event names and ping).
        // Never return a partial answer as complete if message_stop was absent.
        for line in raw.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n").components(separatedBy: "\n") {
            if line.isEmpty { try consume() }
            else if line.hasPrefix("data:") {
                var value = String(line.dropFirst(5)); if value.hasPrefix(" ") { value.removeFirst() }
                eventData.append(value)
            }
        }
        try consume()
        guard didStop else { throw DialogueError.invalidResponse }
        return (text, model, ["max_tokens", "refusal", "tool_use", "pause_turn"].contains(stopReason ?? ""))
    }
    func execute(request: URLRequest) async throws -> DialogueReply {
        let expected = try generationEndpoint()
        let header = credential.wireProtocol == .gemini ? request.value(forHTTPHeaderField: "x-goog-api-key") : request.value(forHTTPHeaderField: "Authorization")
        let expectedHeader = credential.wireProtocol == .gemini ? credential.key : "Bearer " + credential.key
        guard request.url == expected, request.httpMethod == "POST", header == expectedHeader else { throw DialogueError.invalidEndpoint }
        try Task.checkCancellation()
        let (data, response) = try await transport(request)
        try Task.checkCancellation()
        try Self.checkedHTTP(response)
        guard data.count <= BoundedDialogueTransport.maximumResponseBytes else { throw DialogueError.responseTooLarge }
        let content: String, returnedModel: String?, incomplete: Bool
        switch credential.wireProtocol {
        case .openAI:
            guard let decoded = try? JSONDecoder().decode(ChatResponse.self, from: data),
                  let choice = decoded.choices.first, let text = choice.message.content else { throw DialogueError.invalidResponse }
            content = text; returnedModel = decoded.model
            incomplete = ["length", "content_filter", "tool_calls", "function_call"].contains(choice.finishReason ?? "")
        case .anthropic: (content, returnedModel, incomplete) = try Self.parseAnthropic(data)
        case .gemini:
            guard let decoded = try? JSONDecoder().decode(GeminiResponse.self, from: data),
                  let candidate = decoded.candidates?.first, let parts = candidate.content?.parts else { throw DialogueError.invalidResponse }
            content = parts.filter { $0.thought != true }.compactMap(\.text).joined()
            returnedModel = decoded.modelVersion
            incomplete = (candidate.finishReason.map { $0 != "STOP" } ?? false)
        }
        guard !content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw DialogueError.invalidResponse }
        let actual = returnedModel.flatMap { DirectAPICredential.validModelID($0) ? $0 : nil }
        return DialogueReply(ok: true, reply: content, model: actual, provider: credential.providerLabel, truncated: incomplete)
    }
}
