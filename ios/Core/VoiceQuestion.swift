import Foundation

/// One invocation owns exactly one conversation. No singleton, disk storage or microphone.
enum VoiceQuestion {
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
                    followUp: ((String) async throws -> String)? = nil) async -> Outcome {
        var question = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isEnd(question), !Task.isCancelled else { return .silent }
        var history = [Turn]()
        do {
            guard let credential = try load() else { return .needsConnection }
            let client = DialogueClient(credential: credential, transport: transport)
            let capabilities = try await client.fetchCapabilities()
            while !Task.isCancelled {
                if !history.isEmpty {
                    // Never forward previous turns to a newly configured account.
                    guard let current = try load(), current.endpoint == credential.endpoint,
                          current.token == credential.token else { return .silent }
                }
                let context = try PromptContext.prepare(question, previous: history, capabilities: capabilities)
                if context.omittedTurns > 0 { history.removeFirst(context.omittedTurns) }
                let request = try client.request(prompt: context.prompt, capabilities: capabilities)
                try Task.checkCancellation()
                let reply = try await client.execute(request: request)
                guard reply.transportTruncated != true, reply.truncated != true,
                      !Task.isCancelled else { return .silent }
                let text = SpeechPlanner.cleaned(reply.reply, language: SpeechPlanner.language(reply.reply))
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
            return .needsConnection
        } catch {
            // Dismissal, timeout and failed requests never replay a paid question.
            return .silent
        }
    }
}
