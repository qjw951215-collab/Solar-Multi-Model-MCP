import SwiftUI
import Foundation

@MainActor struct AppUpdateView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var result: AppUpdateResult?
    @State private var errorMessage: String?
    @State private var waiting = false
    @State private var confirmDownload = false
    @State private var task: Task<Void, Never>?

    private let installed = AppReleaseVersion.installed()

    var body: some View {
        NavigationStack {
            Form {
                Section("当前版本") {
                    LabeledContent("Solar", value: installed?.description ?? "未知")
                    Button {
                        check()
                    } label: {
                        HStack {
                            Label("检查更新", systemImage: "arrow.clockwise")
                            Spacer()
                            if waiting { ProgressView() }
                        }
                    }
                    .accessibilityIdentifier("solar.update.check")
                    .disabled(waiting || installed == nil)
                    if let errorMessage {
                        Text(errorMessage).font(.footnote).foregroundStyle(.secondary)
                    }
                }
                if let result {
                    switch result {
                    case .notAdvertised:
                        Section {
                            Text("当前服务器尚未提供应用更新信息。")
                                .foregroundStyle(.secondary)
                        }
                    case .noNewerVersion:
                        Section {
                            Label("没有可用的更高版本", systemImage: "checkmark.circle")
                        }
                    case .available(let update):
                        Section {
                            LabeledContent("版本", value: update.release.description)
                            LabeledContent("大小", value: ByteCountFormatter.string(
                                fromByteCount: update.sizeBytes, countStyle: .file))
                            if !update.releaseNotes.isEmpty {
                                Text(update.releaseNotes).font(.body)
                            }
                            VStack(alignment: .leading, spacing: 6) {
                                Text("SHA-256").font(.caption).foregroundStyle(.secondary)
                                Text(update.sha256).font(.system(.footnote, design: .monospaced))
                                    .textSelection(.enabled)
                            }
                            Button("在 GitHub 查看 IPA", systemImage: "arrow.up.right.square") {
                                confirmDownload = true
                            }
                            .accessibilityIdentifier("solar.update.open")
                        } header: {
                            Text("可用更新")
                        } footer: {
                            Text("仅在确认后打开外部链接，Solar 不会自动下载或安装应用。安装前请核验 SHA-256；适用时需要使用自己的有效签名。")
                        }
                    }
                }
                Section {
                    Text("检查更新只向已连接的服务器请求状态，不调用模型、不消耗模型额度。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("版本更新")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }
                }
            }
            .confirmationDialog("打开外部 GitHub 下载链接？", isPresented: $confirmDownload, titleVisibility: .visible) {
                if case .available(let update)? = result {
                    Button("继续打开 GitHub") { openURL(update.downloadURL) }
                }
                Button("取消", role: .cancel) {}
            } message: {
                Text("此操作将在外部应用打开 GitHub。不会发送 Solar APP 访问密钥，也不会自动安装。")
            }
        }
        .onDisappear {
            task?.cancel()
            task = nil
        }
    }

    private func check() {
        guard !waiting, let installed else { return }
        waiting = true
        result = nil
        errorMessage = nil
        task = Task {
            defer { waiting = false; task = nil }
            do {
                guard let credential = try Credentials.load() else { throw DialogueError.notConfigured }
                let update = try await DialogueClient(credential: credential).checkAppUpdate(current: installed)
                try Task.checkCancellation()
                result = update
            } catch is CancellationError {
                return
            } catch {
                guard !Task.isCancelled else { return }
                // Do not display transport descriptions that might reveal URLs
                // or hidden response content.
                if let safe = error as? AppUpdateError {
                    errorMessage = safe.localizedDescription
                } else if let safe = error as? DialogueError {
                    errorMessage = safe.localizedDescription
                } else {
                    errorMessage = "暂时无法检查更新，请稍后重试。"
                }
            }
        }
    }
}
