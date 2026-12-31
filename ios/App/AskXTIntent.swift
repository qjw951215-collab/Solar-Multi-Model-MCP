import AppIntents

struct AskXTIntent: AppIntent {
    static var title: LocalizedStringResource = "启用 JT"
    static var description = IntentDescription("把这个问题发给已连接的 SolarOS 服务，由 Siri 读出回答。")
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { false }

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .background }

    @Parameter(title: "问题", requestValueDialog: "你想问什么？")
    var question: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let outcome = await VoiceQuestion.run(question, followUp: { answer in
            // Deliver the answer once, as the prompt for the next turn. Asking for
            // a new value suspends this invocation instead of restarting perform().
            let prompt: IntentDialog = answer.isEmpty ? "你想问什么？" : "\(answer)"
            return try await self.$question.requestValue(prompt)
        })
        try Task.checkCancellation()
        let dialog: IntentDialog
        switch outcome {
        case .answer(let text):
            dialog = "\(text)"
        case .needsConnection:
            dialog = "请先在 XT 的连接设置中验证服务。"
        case .silent:
            // No synthesized fallback or technical error text from the app.
            dialog = ""
        }
        return .result(dialog: dialog)
    }
}

struct XTShortcuts: AppShortcutsProvider {
    // Register the built-in action again when the app launches after an update.
    static func refreshRegistration() {
        updateAppShortcutParameters()
    }

    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AskXTIntent(),
            phrases: ["启用\(.applicationName)", "\(.applicationName)"],
            shortTitle: "启用 JT",
            systemImageName: "bubble.left.and.bubble.right"
        )
    }
}
