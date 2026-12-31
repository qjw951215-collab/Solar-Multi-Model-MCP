import SwiftUI
import LocalAuthentication

/// Read-only view state excludes API keys. The Keychain record is loaded only
/// inside the dedicated worker when a user explicitly opens/settings or switches.
struct DirectAPIProfileRow: Identifiable, Equatable, Sendable {
    let id: UUID
    let name: String
    let base: String
    let model: String
    let wire: DirectAPIProtocol
    let images: Bool
    let maxTokens: Int?
    let selected: Bool
    init(_ profile: DirectAPIProfile, selected: UUID?) {
        id = profile.id; name = profile.name; base = profile.credential.baseURL.absoluteString
        model = profile.credential.model; wire = profile.credential.wireProtocol
        images = profile.credential.allowsImages; maxTokens = profile.credential.nativeMaxTokens
        self.selected = selected == profile.id
    }
}

private actor DirectAPISetupWorker {
    static let shared = DirectAPISetupWorker()
    func rows() throws -> [DirectAPIProfileRow] {
        let value = try DirectAPICredentials.load()
        return value.profiles.map { DirectAPIProfileRow($0, selected: value.selectedID) }
    }
    /// Only reuse a saved key for its exact originally authorized protocol + URL.
    private func resolve(existing id: UUID?, base: String, key: String, wire: DirectAPIProtocol) throws -> String {
        if !key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return try DirectAPICredential.normalizedKey(key)
        }
        guard let id, let saved = try DirectAPICredentials.load().profiles.first(where: { $0.id == id }),
              saved.credential.baseURL == (try DirectAPICredential.normalizedBase(base, wireProtocol: wire)),
              saved.credential.wireProtocol == wire else { throw DirectAPIError.invalidKey }
        return saved.credential.key
    }
    func discover(existing: UUID?, base: String, key: String, wire: DirectAPIProtocol) async throws -> [DirectAPIModel] {
        let secret = try resolve(existing: existing, base: base, key: key, wire: wire)
        let found=try await DirectAPIClient.discover(base: base, key: secret, wireProtocol: wire)
        try Task.checkCancellation()
        // Sorting a large provider catalog belongs to the worker, once per
        // successful discovery, not SwiftUI's form body on every keystroke.
        return found.sorted { $0.id.localizedStandardCompare($1.id) == .orderedAscending }
    }
    func save(existing: UUID?, name: String, base: String, key: String, model: String, wire: DirectAPIProtocol, images: Bool, tokens: Int?) throws {
        let secret = try resolve(existing: existing, base: base, key: key, wire: wire)
        let credential = try DirectAPICredential(base: base, key: secret, model: model, allowsImages: images, wireProtocol: wire, nativeMaxTokens: tokens)
        var value = try DirectAPICredentials.load()
        value.save(DirectAPIProfile(id: existing ?? UUID(), name: name, credential: credential))
        try DirectAPICredentials.save(value)
    }
    func select(_ id: UUID) throws {
        var value = try DirectAPICredentials.load()
        try value.select(id)
        try DirectAPICredentials.save(value)
    }
    func remove(_ id: UUID) throws -> Bool {
        var value = try DirectAPICredentials.load()
        let active = value.selectedID == id
        value.remove(id)
        try DirectAPICredentials.save(value)
        return active
    }
}

struct DirectAPISettingsView: View {
    let onActivate: () async -> Void
    let onClearSelection: () async -> Void
    @State private var profiles: [DirectAPIProfileRow] = []
    @State private var editingID: UUID?
    @State private var profileOpen = false
    @State private var preset = DirectAPIPreset.custom
    @State private var wire = DirectAPIProtocol.openAI
    @State private var name = ""
    @State private var base = ""
    @State private var key = ""
    @State private var catalog: [DirectAPIModel] = []
    @State private var model = ""
    @State private var manual = false
    @State private var imageOptIn = false
    @State private var maxTokens = ""
    @State private var busy = false
    @State private var failure: String?
    @State private var discoveryStatus: String?
    @State private var deleting: DirectAPIProfileRow?
    private let worker = DirectAPISetupWorker.shared

    var body: some View {
        Form {
            Section {
                ForEach(profiles) { profile in
                    HStack(spacing: 12) {
                        Button {
                            run {
                                try await worker.select(profile.id)
                                await onActivate()
                            }
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(profile.name).font(.body.weight(.medium))
                                    Text(profile.model).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                                    Text(profile.wire.title).font(.caption2).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if profile.selected { Image(systemName: "checkmark.circle.fill") }
                            }
                        }.buttonStyle(.borderless).accessibilityLabel("启用 \(profile.name)")
                        Button { beginEdit(profile) } label: { Image(systemName: "slider.horizontal.3") }
                            .buttonStyle(.borderless).accessibilityLabel("编辑 \(profile.name)")
                    }
                    .swipeActions {
                        Button(role: .destructive) { deleting = profile } label: { Label("删除", systemImage: "trash") }
                    }
                }
                Button("添加 API 供应商", systemImage: "plus") { beginEdit(nil) }
                    .accessibilityIdentifier("solar.direct.add")
            } header: { Text("已保存供应商") }
              footer: { Text("独立 API 直连可以在 XT App 内聊天，也能通过 Siri「问问星语」使用当前选定模型。切换供应商或连接模式会开始新对话；手动打开旧会话继续提问时，会把该会话的文字历史发给当前供应商。") }
            if profileOpen {
                Section {
                    Picker("预设", selection: $preset) {
                        ForEach(DirectAPIPreset.allCases) { value in Text(value.title).tag(value) }
                    }
                    .accessibilityIdentifier("solar.direct.preset")
                    .onChange(of: preset) { _, value in
                        guard value != .custom else { return }
                        name = value.title; base = value.baseURL; wire = value.wireProtocol
                        key = ""; invalidateCatalog()
                    }
                    Picker("API 协议", selection: $wire) {
                        ForEach(DirectAPIProtocol.allCases) { value in Text(value.title).tag(value) }
                    }
                    .onChange(of: wire) { _, _ in invalidateCatalog() }
                    Text("选择预设会自动填写协议和 API 地址。你只需在对应供应商的开发者控制台创建并粘贴自己的 API Key。").font(.caption).foregroundStyle(.secondary)
                    if let url = preset.documentationURL {
                        Link("官方 API 地址与密钥获取说明", destination: url).font(.caption)
                    }
                    TextField("供应商名称（可选）", text: $name)
                    TextField("HTTPS API Base URL", text: $base)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityIdentifier("solar.direct.base")
                        .onChange(of: base) { _, _ in invalidateCatalog() }
                    Text("Base URL 是官方 API 文档的接口根地址，不是官网、登录页或控制台。无需附加 /models 或 /chat/completions。地址与 Key 必须对应同一地区、业务空间或账号；例如百炼工作空间专属域名可修改这里。").font(.caption).foregroundStyle(.secondary)
                    SecureField(editingID == nil ? "API Key" : "API Key（地址不变可留空）", text: $key)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityIdentifier("solar.direct.key")
                        .onChange(of: key) { _, _ in invalidateCatalog() }
                    Button {
                        let capturedID = editingID, capturedURL = base, capturedKey = key, capturedWire = wire
                        run {
                            try await authenticate()
                            let found = try await worker.discover(existing: capturedID, base: capturedURL, key: capturedKey, wire: capturedWire)
                            catalog = found
                            model = found.contains(where: { $0.id == model }) ? model : (found.count == 1 ? found[0].id : "")
                            if let chosen = found.first(where: { $0.id == model }) { updateFromModel(chosen) }
                            manual = false
                            discoveryStatus = "发现 \(found.count) 个模型。只读取模型目录，尚未验证实际推理、额度或媒体兼容性。"
                        }
                    } label: { if busy { ProgressView() } else { Text("读取模型列表（不调用模型）") } }
                    .disabled(!canReadModels)
                    .accessibilityIdentifier("solar.direct.discover")
                    if let discoveryStatus { Text(discoveryStatus).font(.caption).foregroundStyle(.secondary) }
                    if !catalog.isEmpty {
                        Picker("选择模型", selection: $model) {
                            Text("请选择模型").tag("")
                            ForEach(catalog) { value in
                                Text(value.id).tag(value.id)
                            }
                        }.accessibilityIdentifier("solar.direct.model")
                        .onChange(of: model) { _, chosen in
                            if let value = catalog.first(where: { $0.id == chosen }) { updateFromModel(value) }
                        }
                    }
                    Toggle("手动输入模型 ID（未验证）", isOn: $manual)
                        .onChange(of: manual) { _, value in
                            if !value, let selected = catalog.first(where: { $0.id == model }) {
                                updateFromModel(selected)
                            } else {
                                if !value { model = "" }
                                imageOptIn = false; maxTokens = ""
                            }
                        }
                    if manual {
                        TextField("模型 ID", text: $model)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .accessibilityIdentifier("solar.direct.manualModel")
                        Text("用于供应商不提供兼容模型列表的情况。未验证，不会自动试用。").font(.caption).foregroundStyle(.secondary)
                    }
                    if !model.isEmpty {
                        if wire == .anthropic {
                            TextField("该模型公开的最大输出 Token（必填）", text: $maxTokens)
                                .keyboardType(.numberPad)
                                .disabled(catalog.first(where: { $0.id == model })?.maxTokens.map({ $0 > 0 }) == true && !manual)
                            Text("Claude 原生接口要求填写最大输出 Token，优先使用模型目录公布的真实上限，不施加额外上限。").font(.caption).foregroundStyle(.secondary)
                        }
                        Toggle("我已确认此模型支持图片输入", isOn: $imageOptIn)
                            .disabled(catalog.first(where: { $0.id == model })?.imageSupported == false && !manual)
                    }
                    if let failure { Text(failure).foregroundStyle(.red).font(.caption).accessibilityIdentifier("solar.direct.error") }
                    Button("保存并启用") {
                        let capturedID = editingID, capturedName = name, capturedBase = base, capturedKey = key, capturedModel = model
                        let capturedWire = wire, capturedImages = imageOptIn, capturedTokens = Int(maxTokens)
                        run {
                            try await authenticate()
                            try await worker.save(existing: capturedID, name: capturedName, base: capturedBase, key: capturedKey, model: capturedModel,
                                                  wire: capturedWire, images: capturedImages, tokens: capturedTokens)
                            key = ""; profileOpen = false
                            await onActivate()
                        }
                    }
                    .disabled(!canSave)
                    .accessibilityIdentifier("solar.direct.save")
                    Button("取消编辑", role: .cancel) { key = ""; profileOpen = false; invalidateCatalog(); failure = nil }
                } header: { Text(editingID == nil ? "添加供应商" : "编辑连接") }
                  footer: { Text("Key 只保存在本机钥匙串；不会通过 MCP 或发给其他供应商。仅在主动发送或 Siri 提问后发起可能付费的请求。通用直连支持文字及确认兼容的图片；PDF、音频、视频仍通过 MCP。") }
            } else if let failure {
                Section { Text(failure).foregroundStyle(.red).font(.caption) }
            }
        }
        .navigationTitle("API 直连")
        .navigationBarTitleDisplayMode(.inline)
        .disabled(busy)
        .interactiveDismissDisabled(busy)
        .task { await reload() }
        .confirmationDialog("删除这个本机 API 配置？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
            Button("删除", role: .destructive) {
                if let id = deleting?.id {
                    run {
                        let cleared = try await worker.remove(id)
                        if cleared { await onClearSelection() }
                        await reload()
                    }
                }
                deleting = nil
            }
        } message: { Text("只删除本机该供应商配置，不撤销供应商密钥、不清除聊天记录。") }
    }
    private var canReadModels: Bool {
        !busy && !base.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && (!key.isEmpty || editingID != nil)
    }
    private var canSave: Bool {
        canReadModels && DirectAPICredential.validModelID(model) &&
        (manual || catalog.contains(where: { $0.id == model })) &&
        (wire != .anthropic || (Int(maxTokens).map { $0 > 0 } ?? false))
    }
    private func invalidateCatalog() {
        catalog = []; model = ""; manual = false; imageOptIn = false; maxTokens = ""; discoveryStatus = nil
    }
    private func beginEdit(_ row: DirectAPIProfileRow?) {
        editingID = row?.id; preset = .custom
        // State changes may trigger onChange to reset stale model selection.
        // Re-discover to change model or save any edited credential.
        name = row?.name ?? ""; base = row?.base ?? ""; wire = row?.wire ?? .openAI
        key = ""; invalidateCatalog(); profileOpen = true; failure = nil
    }
    private func updateFromModel(_ model: DirectAPIModel) {
        imageOptIn = false
        maxTokens = model.maxTokens.flatMap { $0 > 0 ? String($0) : nil } ?? ""
    }
    private func reload() async {
        do { profiles = try await worker.rows() }
        catch { failure = "本机 API 配置不可读，请确认设备已解锁。" }
    }
    private func authenticate() async throws {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { throw DialogueError.deviceAuthentication }
        do {
            guard try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "验证并安全保存 XT API 连接") else { throw DialogueError.deviceAuthentication }
        } catch { throw DialogueError.deviceAuthentication }
    }
    private func run(_ work: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true; failure = nil
        Task {
            defer { busy = false }
            do { try await work() }
            catch let error as DirectAPIError { failure = error.localizedDescription }
            catch let error as DialogueError { failure = error == .authentication ? "供应商未接受此 API Key，原连接未修改。" : error.localizedDescription }
            catch { failure = "API 操作未完成，请检查地址、网络和密钥。原连接未修改。" }
        }
    }
}
