import Foundation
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

/// One invocation owns exactly one conversation. No disk storage or microphone.
enum VoiceQuestion {
    private static let logger = Logger(subsystem:"org.solar.dialogue",category:"SiriLatency")
    private static func timing(_ stage:String,from start:TimeInterval) {
        let ms=(ProcessInfo.processInfo.systemUptime-start)*1000
        // Fixed stage names and numeric duration only, no dialogue, endpoint or identity.
        logger.debug("stage=\(stage, privacy: .public) ms=\(ms, privacy: .public)")
    }
    enum Outcome: Equatable {
        case answer(String)
        case needsConnection
        case silent
    }

    private static let endings: Set<String> = [
        "结束", "結束", "结束对话", "結束對話", "结束聊天", "結束聊天",
        "退出", "退出对话", "退出對話", "退出siri", "关闭siri", "關閉siri",
        "停止", "取消", "不用了", "再见", "再見", "stop", "exit", "cancel", "goodbye"
    ]

    private static func isEnd(_ text: String) -> Bool {
        let command = text.lowercased().trimmingCharacters(in: .punctuationCharacters)
            .filter { !$0.isWhitespace }
        return command.isEmpty || endings.contains(command)
    }

    static func run(_ input: String,
                    load: () throws -> DialogueCredential? = Credentials.load,
                    transport: DialogueClient.Transport? = nil,
                    capabilityCache: VoiceCapabilitiesCache? = nil,
                    followUp: ((String) async throws -> String)? = nil) async -> Outcome {
        var question = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isEnd(question), !Task.isCancelled else { return .silent }
        var history = [Turn]()
        // Tests with injected transports are isolated by default.
        let cache = capabilityCache ?? (transport == nil ? VoiceCapabilitiesCache.shared : nil)
        var activeCredential: DialogueCredential?
        let reusable = transport == nil ? VoiceDialogueSession() : nil
        defer { reusable?.close() }
        do {
            guard let credential = try load() else { cache?.clear(); return .needsConnection }
            activeCredential = credential
            let client = DialogueClient(credential: credential, transport: transport ?? { request in
                try await BoundedDialogueTransport.send(request, shared: reusable)
            })
            var capabilities: DialogueCapabilities
            let negotiationStart=ProcessInfo.processInfo.systemUptime
            if let cached = cache?.read(credential) {
                capabilities = cached
            } else {
                let result = try await client.fetchCapabilitiesResponse(voice:true)
                capabilities = result.0
                if result.1 { cache?.write(capabilities,credential:credential) }
            }
            timing("capabilities",from:negotiationStart)
            while !Task.isCancelled {
                // Never forward even the initial question after a credential
                // change during capability negotiation.
                guard let current = try load(), current.endpoint == credential.endpoint,
                      current.token == credential.token else {
                    cache?.clear(credential)
                    return .silent
                }
                let prepareStart=ProcessInfo.processInfo.systemUptime
                let context = try PromptContext.prepare(question, previous: history, capabilities: capabilities)
                if context.omittedTurns > 0 { history.removeFirst(context.omittedTurns) }
                let request = try client.request(prompt: context.prompt, capabilities: capabilities, voice:true)
                timing("prepare",from:prepareStart)
                try Task.checkCancellation()
                let askStart=ProcessInfo.processInfo.systemUptime
                let reply = try await client.execute(request: request)
                timing("response",from:askStart)
                if reply.voiceCapabilities == true, let advertised = reply.capabilities {
                    capabilities = try advertised.negotiated()
                    cache?.write(capabilities,credential:credential)
                } else {
                    // A legacy server never opts into fast negotiation.
                    cache?.clear(credential)
                }
                guard reply.transportTruncated != true, reply.truncated != true,
                      !Task.isCancelled else { return .silent }
                let cleanStart=ProcessInfo.processInfo.systemUptime
                let text = SpeechPlanner.cleaned(reply.reply, language: SpeechPlanner.language(reply.reply))
                timing("clean",from:cleanStart)
                guard !Task.isCancelled else { return .silent }
                guard let followUp else { return text.isEmpty ? .silent : .answer(text) }
                // Only append a complete pair. Never nest the assembled prompt in the history.
                history.append(Turn(id: UUID(), createdAt: Date(), prompt: question, reply: reply.reply,
                                    model: reply.model, provider: reply.provider, state: .completed))
                let next = try await followUp(text).trimmingCharacters(in: .whitespacesAndNewlines)
                // A host reusing an already resolved parameter must not trigger a paid loop.
                guard !Task.isCancelled, !isEnd(next), next != question else { return .silent }
                question = next
            }
            return .silent
        } catch DialogueError.authentication {
            if let activeCredential { cache?.clear(activeCredential) }
            return .needsConnection
        } catch {
            if let activeCredential { cache?.clear(activeCredential) }
            // Dismissal, timeout and failed requests never replay a paid question.
            return .silent
        }
    }
}
