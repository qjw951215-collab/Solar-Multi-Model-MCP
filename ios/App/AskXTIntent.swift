import AppIntents

struct AskXTIntent: AppIntent {
    static var title: LocalizedStringResource = "问问星语"
    static var description = IntentDescription("把这个问题发给 XT 当前启用的服务，由 Siri 读出回答。")
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { false }

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .background }

    @Parameter(title: "问题", requestValueDialog: "你想问什么？")
    var question: String

    func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
        let outcome = await VoiceQuestion.runSelected(question,recordVault:.shared,followUp: { answer in
            // Deliver the answer once, as the prompt for the next turn. Asking for
            // a new value suspends this invocation instead of restarting perform().
            let prompt: IntentDialog = answer.isEmpty ? "你想问什么？" : "\(answer)"
            return try await self.$question.requestValue(prompt)
        })
        try Task.checkCancellation()
        let dialog: IntentDialog
        let value:String
        switch outcome {
        case .answer(let text):
            value=text
            dialog = "\(text)"
        case .completed(let transcript):
            // Siri owns its history and may summarize a typed result. Do
            // not speak the complete transcript again as a final dialog.
            value=transcript
            dialog="已结束。"
        case .needsConnection:
            value=""
            dialog = "请先在 XT 的连接设置中检查当前连接。"
        case .silent:
            value=""
            // No synthesized fallback or technical error text from the app.
            dialog = ""
        }
        return .result(value:value,dialog:dialog)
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
            phrases: ["问问\(.applicationName)"],
            shortTitle: "问问星语",
            systemImageName: "bubble.left.and.bubble.right"
        )
    }
}
