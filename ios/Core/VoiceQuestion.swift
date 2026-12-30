import Foundation

/// A single explicitly requested question. No UI, chat store, TTS or prior turns.
enum VoiceQuestion {
    enum Outcome: Equatable {
        case answer(String)
        case needsConnection
        case silent
    }

    static func run(_ input: String,
                    load: () throws -> DialogueCredential? = Credentials.load,
                    transport: DialogueClient.Transport? = nil) async -> Outcome {
        let question = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !question.isEmpty, !Task.isCancelled else { return .silent }
        do {
            guard let credential = try load() else { return .needsConnection }
            let client = DialogueClient(credential: credential, transport: transport)
            let capabilities = try await client.fetchCapabilities()
            let request = try client.request(prompt: question, capabilities: capabilities)
            try Task.checkCancellation()
            let reply = try await client.execute(request: request)
            // Never let a partial response sound like a complete recommendation.
            guard reply.transportTruncated != true, reply.truncated != true,
                  !Task.isCancelled else { return .silent }
            let text = SpeechPlanner.cleaned(reply.reply, language: SpeechPlanner.language(reply.reply))
            guard !text.isEmpty, !Task.isCancelled else { return .silent }
            return .answer(text)
        } catch DialogueError.authentication {
            return .needsConnection
        } catch {
            // Errors can contain URLs or provider diagnostics. Never speak or replay them.
            return .silent
        }
    }
}
