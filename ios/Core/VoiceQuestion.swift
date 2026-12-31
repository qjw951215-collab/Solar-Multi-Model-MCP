import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import CryptoKit
import OSLog

/// Only negotiated transport metadata (no question, reply or model auth
/// decision) lives here. One short-lived entry, exact same credentials only.
/// Server authentication and model state are checked by every ask.
final class VoiceCapabilitiesCache: @unchecked Sendable {
    static let shared = VoiceCapabilitiesCache()
    private let lock = NSLock()
    private var entry: (URL, SHA256.Digest, DialogueCapabilities, TimeInterval)?
    private let lifetime: TimeInterval
    init(lifetime: TimeInterval = 60) { self.lifetime = lifetime }
    private func credentialDigest(_ credential: DialogueCredential) -> SHA256.Digest {
        SHA256.hash(data:Data(credential.token.utf8))
    }
    func read(_ credential: DialogueCredential, now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> DialogueCapabilities? {
        lock.lock(); defer { lock.unlock() }
        guard let entry, entry.0 == credential.endpoint, entry.1 == credentialDigest(credential), now >= entry.3, now-entry.3 < lifetime else {
            self.entry = nil
            return nil
        }
        return entry.2
    }
    func write(_ capability: DialogueCapabilities, credential: DialogueCredential, now: TimeInterval = ProcessInfo.processInfo.systemUptime) {
        lock.lock(); defer { lock.unlock() }
        entry = capability.isLegacy ? nil : (credential.endpoint,credentialDigest(credential),capability,now)
    }
    func clear(_ credential: DialogueCredential? = nil) {
        lock.lock(); defer { lock.unlock() }
        guard let credential else { entry = nil; return }
        if entry.map({$0.0 == credential.endpoint && $0.1 == credentialDigest(credential)}) == true { entry = nil }
    }
}

/// Persist only a random selection generation, never credentials or dialogue.
enum VoiceConnectionGeneration {
    private static let key = "XT.connectionGeneration"
    static func current() -> String? { UserDefaults.standard.string(forKey:key) }
    static func changed() { UserDefaults.standard.set(UUID().uuidString,forKey:key) }
}

/// One invocation owns exactly one conversation. Disk recording is off by
/// default; an explicitly opted-in, separate local vault is the only exception.
enum VoiceQuestion {
    private static let logger = Logger(subsystem:"org.solar.dialogue",category:"SiriLatency")
    private static func timing(_ stage:String,from start:TimeInterval) {
        let ms=(ProcessInfo.processInfo.systemUptime-start)*1000
        // Fixed stage names and numeric duration only, no dialogue, endpoint or identity.
        logger.debug("stage=\(stage, privacy: .public) ms=\(ms, privacy: .public)")
    }
    enum Outcome: Equatable {
        case answer(String)
        // A voluntarily finished invocation may provide Siri a complete
        // semantic transcript. Intermediate spoken dialogs are not repeated.
        case completed(transcript:String)
        case needsConnection
        case silent
    }

    private static let endings: Set<String> = [
        "结束", "結束", "结束对话", "結束對話", "结束聊天", "結束聊天",
        "退出", "退出对话", "退出對話", "退出siri", "关闭siri", "關閉siri",
        "停止", "取消", "不用了", "再见", "再見", "stop", "exit", "cancel", "goodbye"
    ]

    private static func normalizedEnding(_ text:String)->String {
        text.lowercased().trimmingCharacters(in:.punctuationCharacters)
            .filter{!$0.isWhitespace}
    }
    private static func isEnd(_ text:String)->Bool {
        let command=normalizedEnding(text)
        return command.isEmpty || endings.contains(command)
    }
    // Retain the original complete question/answer independently of the
    // provider's negotiated context. This is memory only during invocation.
    private struct CompletedExchange {
        let question:String
        let answer:String
    }
    private static func transcript(_ exchanges:[CompletedExchange])->String {
        exchanges.enumerated().map { index,exchange in
            "第\(index+1)轮\n用户：\(exchange.question)\n助手：\(exchange.answer)"
        }.joined(separator:"\n\n")
    }

    /// Read the same explicit connection selector as the XT UI. This is
    /// the native App Intent entry point; no profile is selected implicitly.
    static func runSelected(_ input: String,
                            loadMode: () -> AppConnectionMode? = {
                                // A genuinely absent selection is the legacy MCP
                                // configuration. Do not turn an invalid value into
                                // a paid request on a different route.
                                guard let raw=UserDefaults.standard.string(forKey:"XT.connectionMode") else { return .mcp }
                                return AppConnectionMode(rawValue:raw)
                            },
                            load: () throws -> DialogueCredential? = Credentials.load,
                            loadDirect: () throws -> DirectAPIProfile? = { try DirectAPICredentials.load().selected },
                            loadGeneration: () -> String? = VoiceConnectionGeneration.current,
                            transport: DialogueClient.Transport? = nil,
                            directTransport: DirectAPIClient.Transport? = nil,
                            capabilityCache: VoiceCapabilitiesCache? = nil,
                            recordVault: SiriRecordVault? = nil,
                            followUp: ((String) async throws -> String)? = nil) async -> Outcome {
        await run(input, load: load, transport: transport, capabilityCache: capabilityCache,
                  loadMode: loadMode, loadDirect: loadDirect, loadGeneration:loadGeneration, directTransport: directTransport, recordVault:recordVault, followUp: followUp)
    }

    private enum Connection {
        case mcp(DialogueCredential)
        case direct(DirectAPIProfile)

        var mode: AppConnectionMode {
            switch self { case .mcp: return .mcp; case .direct: return .direct }
        }

        func matches(mode currentMode: AppConnectionMode?,
                     load: () throws -> DialogueCredential?,
                     loadDirect: () throws -> DirectAPIProfile?) throws -> Bool {
            guard mode == currentMode else { return false }
            switch self {
            case .mcp(let original):
                guard let current = try load() else { return false }
                return current.endpoint == original.endpoint && current.token == original.token
            case .direct(let original):
                guard let current = try loadDirect() else { return false }
                // The selected ID alone is not enough: a configuration can be
                // edited in place, including origin, Key, protocol and model.
                return current.id == original.id && current.credential == original.credential
            }
        }
    }

    private enum RoutedClient {
        case mcp(DialogueClient)
        case direct(DirectAPIClient)
    }

    /// Existing MCP core tests may inject an explicit mode without reading
    /// device defaults; the real App Intent always enters runSelected above.
    static func run(_ input: String,
                    load: () throws -> DialogueCredential? = Credentials.load,
                    transport: DialogueClient.Transport? = nil,
                    capabilityCache: VoiceCapabilitiesCache? = nil,
                    loadMode: () -> AppConnectionMode? = { .mcp },
                    loadDirect: () throws -> DirectAPIProfile? = { try DirectAPICredentials.load().selected },
                    loadGeneration: () -> String? = { nil },
                    directTransport: DirectAPIClient.Transport? = nil,
                    recordVault: SiriRecordVault? = nil,
                    followUp: ((String) async throws -> String)? = nil) async -> Outcome {
        var question = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isEnd(question), !Task.isCancelled else { return .silent }
        var history = [Turn]()
        var completedTranscript=[CompletedExchange]()
        // Keep one invocation on the exact connection explicitly selected by
        // the owner. Don't read another mode's credential or fall back.
        guard let selectedMode = loadMode() else { return .needsConnection }
        let generation = loadGeneration()
        let injectedTransport = selectedMode == .mcp ? transport : directTransport
        let cache = selectedMode == .mcp ? (capabilityCache ?? (transport == nil ? VoiceCapabilitiesCache.shared : nil)) : nil
        var activeCredential: DialogueCredential?
        var activeConnection: Connection?
        let reusable = injectedTransport == nil ? VoiceDialogueSession() : nil
        defer { reusable?.close() }

        do {
            let connection: Connection
            let client: RoutedClient
            var capabilities: DialogueCapabilities? = nil
            switch selectedMode {
            case .mcp:
                guard let credential = try load() else { cache?.clear(); return .needsConnection }
                connection = .mcp(credential)
                activeConnection = connection
                activeCredential = credential
                let mcp = DialogueClient(credential: credential, transport: transport ?? { request in
                    try await BoundedDialogueTransport.send(request, shared: reusable)
                })
                client = .mcp(mcp)
                guard generation==loadGeneration(), try connection.matches(mode: loadMode(), load: load, loadDirect: loadDirect),
                      !Task.isCancelled else { cache?.clear(credential); return .silent }
                let negotiationStart=ProcessInfo.processInfo.systemUptime
                if let cached = cache?.read(credential) {
                    capabilities = cached
                } else {
                    let result = try await mcp.fetchCapabilitiesResponse(voice:true)
                    capabilities = result.0
                    if result.1 { cache?.write(result.0,credential:credential) }
                }
                timing("capabilities",from:negotiationStart)
            case .direct:
                // Read only this chosen profile. No server status request,
                // model-catalog probe, MCP credential or automatic inference.
                guard let profile = try loadDirect() else { return .needsConnection }
                connection = .direct(profile)
                activeConnection = connection
                client = .direct(DirectAPIClient(credential: profile.credential, transport: directTransport ?? { request in
                    try await BoundedDialogueTransport.send(request, shared: reusable)
                }))
            }

            func stillSelected() throws -> Bool {
                guard generation==loadGeneration() else { return false }
                return try connection.matches(mode: loadMode(), load: load, loadDirect: loadDirect)
            }

            let recordingPermit=await recordVault?.begin()
            while !Task.isCancelled {
                // Re-read the selection before preparation and immediately
                // before dispatch, also after the network response. Never
                // forward previous questions to a changed provider/model.
                guard try stillSelected() else {
                    if let credential=activeCredential { cache?.clear(credential) }
                    return .silent
                }
                let prepareStart=ProcessInfo.processInfo.systemUptime
                let request: URLRequest
                switch client {
                case .mcp(let mcp):
                    guard let currentCapabilities=capabilities else { return .silent }
                    let context=try PromptContext.prepare(question,previous:history,capabilities:currentCapabilities)
                    if context.omittedTurns > 0 { history.removeFirst(context.omittedTurns) }
                    request=try mcp.request(prompt:context.prompt,capabilities:currentCapabilities,voice:true)
                case .direct(let direct):
                    // Native wire protocols use the actual turns instead of
                    // flattening/re-nesting the transcript as a single prompt.
                    request=try direct.request(prompt:question,previous:history)
                }
                timing("prepare",from:prepareStart)
                try Task.checkCancellation()
                guard try stillSelected() else {
                    if let credential=activeCredential { cache?.clear(credential) }
                    return .silent
                }
                let askStart=ProcessInfo.processInfo.systemUptime
                let reply: DialogueReply
                switch client {
                case .mcp(let mcp): reply=try await mcp.execute(request:request)
                case .direct(let direct): reply=try await direct.execute(request:request)
                }
                timing("response",from:askStart)
                guard try stillSelected(), !Task.isCancelled else {
                    if let credential=activeCredential { cache?.clear(credential) }
                    return .silent
                }
                if let credential=activeCredential {
                    if reply.voiceCapabilities == true, let advertised=reply.capabilities {
                        capabilities=try advertised.negotiated()
                        if let capabilities { cache?.write(capabilities,credential:credential) }
                    } else {
                        // A legacy server never opts into fast negotiation.
                        cache?.clear(credential)
                    }
                }
                guard reply.transportTruncated != true, reply.truncated != true,
                      !Task.isCancelled else { return .silent }
                let cleanStart=ProcessInfo.processInfo.systemUptime
                let text=SpeechPlanner.cleaned(reply.reply,language:SpeechPlanner.language(reply.reply))
                timing("clean",from:cleanStart)
                guard !Task.isCancelled, try stillSelected() else {
                    if let credential=activeCredential { cache?.clear(credential) }
                    return .silent
                }
                let turn=Turn(id:UUID(),createdAt:Date(),prompt:question,reply:reply.reply,
                              model:reply.model,provider:reply.provider,state:.completed)
                if let recordVault,let recordingPermit {
                    // Only an explicit on-device permit records this already
                    // generated reply; no extra model request, no false answer.
                    _=await recordVault.append(permit:recordingPermit,
                        turn:.init(id:turn.id,generatedAt:turn.createdAt,question:question,answer:reply.reply),
                        expectedVoiceGeneration:generation)
                    guard !Task.isCancelled,try stillSelected() else {
                        if let credential=activeCredential {cache?.clear(credential)}
                        return .silent
                    }
                }
                guard let followUp else { return text.isEmpty ? .silent : .answer(text) }
                // Only append a complete pair. Never nest the assembled prompt.
                history.append(turn)
                let next=try await followUp(text).trimmingCharacters(in:.whitespacesAndNewlines)
                // Only the current, still-authorized invocation may hand a
                // result to Siri. Dismissal, cancellation, reused parameter or
                // changed selection must not emit data or repeat an ask.
                guard !Task.isCancelled,try stillSelected() else {
                    if let credential=activeCredential {cache?.clear(credential)}
                    return .silent
                }
                let command=normalizedEnding(next)
                guard !command.isEmpty,next != question,command != "取消",command != "cancel" else{return .silent}
                // The host accepted a new user value after the answer was
                // displayed/spoken. The original reply (not speech-cleaned)
                // is retained for the final semantic result only.
                // Even a complete emoji-only result belongs to the written
                // transcript. Speech remains cleaned and is never replayed.
                completedTranscript.append(.init(question:question,answer:reply.reply))
                if endings.contains(command) {
                    guard !completedTranscript.isEmpty else{return .silent}
                    return .completed(transcript:transcript(completedTranscript))
                }
                question=next
            }
            return .silent
        } catch DialogueError.authentication {
            if let activeCredential { cache?.clear(activeCredential) }
            // Don't surface an old route's authentication error after it
            // has been changed or the invocation was dismissed.
            guard !Task.isCancelled, generation==loadGeneration(), let activeConnection,
                  (try? activeConnection.matches(mode:loadMode(),load:load,loadDirect:loadDirect)) == true else { return .silent }
            // Authentication errors are not retried or switched to another route.
            return .needsConnection
        } catch {
            if let activeCredential { cache?.clear(activeCredential) }
            // Dismissal, timeout and failed requests never replay a paid question.
            return .silent
        }
    }
}
