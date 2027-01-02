import AppIntents
import SwiftUI

struct AskXTIntent: AppIntent {
    static var title: LocalizedStringResource = "问问星语"
    static var description = IntentDescription("把这个问题发给 XT 当前启用的服务，由 Siri 读出回答。")
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { false }

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .background }

    @Parameter(title: "问题", requestValueDialog: "你想问什么？")
    var question: String

    func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> & ShowsSnippetView {
        let outcome = await VoiceQuestion.runSelected(question,recordVault:.shared,followUp: { answer in
            // Deliver the answer once, as the prompt for the next turn. Asking for
            // a new value suspends this invocation instead of restarting perform().
            let prompt: IntentDialog = answer.isEmpty ? "你想问什么？" : "\(answer)"
            return try await self.$question.requestValue(prompt)
        })
        try Task.checkCancellation()
        let dialog: IntentDialog
        let value:String
        var completedTranscript:String? = nil
        switch outcome {
        case .answer(let text):
            value=text
            dialog = "\(text)"
        case .completed(let transcript):
            // Return original text as the semantic result and native visual
            // snippet. If Siri omits the snippet, it may speak the full cleaned
            // dialogue again. Siri itself owns display and history.
            value=transcript
            completedTranscript=transcript
            let spoken=SpeechPlanner.cleaned(transcript,language:SpeechPlanner.language(transcript))
            dialog=IntentDialog(full:"\(spoken)",supporting:"对话已结束。")
        case .needsConnection:
            value=""
            dialog = "请先在 XT 的连接设置中检查当前连接。"
        case .silent:
            value=""
            // No synthesized fallback or technical error text from the app.
            dialog = ""
        }
        try Task.checkCancellation()
        return .result(value:value,dialog:dialog,view:XTNativeSiriTranscript(transcript:completedTranscript))
    }
}

/// Final visual output only for an explicitly completed invocation.
/// The system may choose whether and how much to present.
private struct XTNativeSiriTranscript:View {
    let transcript:String?
    @ViewBuilder var body:some View {
        if let transcript {
            ScrollView {
                Text(verbatim:transcript)
                    .font(.body)
                    .frame(maxWidth:.infinity,alignment:.leading)
                    .fixedSize(horizontal:false,vertical:true)
            }
            .frame(maxHeight:320)
        } else {
            EmptyView()
        }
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
