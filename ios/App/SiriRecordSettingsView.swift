import SwiftUI

@MainActor struct SiriRecordSettingsView:View {
    let vault:SiriRecordVault
    init(vault:SiriRecordVault = .shared){self.vault=vault}
    @Environment(\.dismiss) private var dismiss
    @State private var snapshot:SiriRecordSnapshot?
    @State private var busy=false
    @State private var errorMessage:String?
    private enum Decision:Identifiable {
        case enable,clear,delete(UUID)
        var id:String{
            switch self {case .enable:return "enable";case .clear:return "clear";case .delete(let id):return id.uuidString}
        }
        var title:String{
            switch self {case .enable:return "启用 XT 本机 Siri 记录？";case .clear:return "清空全部 Siri 记录？";case .delete:return "删除这次 Siri 对话？"}
        }
        var detail:String{
            switch self {
            case .enable:return "以后每次唤醒 Siri 使用 XT 所生成的完整提问与回复都会保存到本机，不写入系统 Siri 历史，不上传或备份。可能包含个人隐私。你可以随时关闭并删除。"
            case .clear:return "将删除本机 XT 的所有 Siri 记录，普通 XT 对话不受影响，无法撤销。"
            case .delete:return "只删除 XT 本机的这次 Siri 对话，无法撤销。"
            }
        }
    }
    @State private var decision:Decision?
    var body:some View {
        NavigationStack {
            Form {
                Section("保存到本机") {
                    if let snapshot {
                        Toggle("保存 Siri 对话",isOn:Binding(get:{snapshot.enabled},set:{enabled in
                            if enabled {decision = .enable}
                            else {changeEnabled(false)}
                        }))
                        .disabled(busy)
                        .accessibilityIdentifier("xt.siri.records.optIn")
                    }else if busy {ProgressView()}
                    else {Text("尚未读取设置").foregroundStyle(.secondary)}
                    Text("默认关闭。只记录已成功生成的完整提问与回答，连 Siri 连续追问也保留。关闭后不会继续记录，已有记录直到手动删除。新一次 Siri 唤醒时生效。")
                        .font(.footnote).foregroundStyle(.secondary)
                    Text("只保存在 XT 本机，独立于普通聊天和系统 Siri APP 历史；不上传、不用于新模型会话，也不产生额外模型调用。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if snapshot?.writeFailed == true {
                    Section("记录提示") {
                        Label("有 Siri 对话记录未确认保存，未自动重试。语音请求仍独立运行。",systemImage:"exclamationmark.triangle")
                            .foregroundStyle(.orange)
                        Button("知道了"){runOperation{await vault.acknowledgeFailure()}}
                            .disabled(busy)
                    }
                }
                Section("Siri 记录") {
                    if let sessions=snapshot?.sessions {
                        if sessions.isEmpty {Text("没有本机 Siri 记录").foregroundStyle(.secondary)}
                        ForEach(sessions){session in
                            NavigationLink{
                                SiriRecordDetailView(session:session)
                            }label:{
                                VStack(alignment:.leading,spacing:4){
                                    Text(session.title).lineLimit(1)
                                    Text("\(session.turns.count) 轮 · \(session.updatedAt.formatted(date:.abbreviated,time:.shortened))")
                                        .font(.caption).foregroundStyle(.secondary)
                                }
                            }
                            .swipeActions {
                                Button("删除",role:.destructive){decision = .delete(session.id)}
                            }
                            .contextMenu{
                                Button(role:.destructive){decision = .delete(session.id)}label:{Label("删除这次对话",systemImage:"trash")}
                            }
                        }
                    }
                    Button("重新读取"){refresh()}
                    if snapshot?.sessions.isEmpty==false || errorMessage != nil {
                        Button("清空全部 Siri 记录",role:.destructive){decision = .clear}
                            .accessibilityIdentifier("xt.siri.records.clear")
                    }
                }
                if let errorMessage {
                    Section {
                        Text(errorMessage).font(.footnote).foregroundStyle(.orange)
                    }
                }
            }
            .navigationTitle("Siri 记录")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){dismiss()}}}
            .task{await load()}
            .alert(item:$decision){item in
                switch item {
                case .enable:
                    return Alert(title:Text(item.title),message:Text(item.detail),primaryButton:.default(Text("启用")){changeEnabled(true)},secondaryButton:.cancel())
                case .clear:
                    return Alert(title:Text(item.title),message:Text(item.detail),primaryButton:.destructive(Text("清空")){runOperation{try await vault.clear()}},secondaryButton:.cancel())
                case .delete(let id):
                    return Alert(title:Text(item.title),message:Text(item.detail),primaryButton:.destructive(Text("删除")){runOperation{try await vault.delete(id)}},secondaryButton:.cancel())
                }
            }
        }
    }
    private func load()async {
        guard !busy else{return};busy=true;defer{busy=false}
        do{snapshot=try await vault.snapshot();errorMessage=nil}
        catch{snapshot=nil;errorMessage="无法读取本机 Siri 记录或设置。未覆盖原文件；可重试或明确清空。"}
    }
    private func refresh(){Task{await load()}}
    private func changeEnabled(_ enabled:Bool){runOperation{try await vault.setEnabled(enabled)}}
    private func runOperation(_ operation:@escaping @MainActor () async throws->Void) {
        guard !busy else{return};busy=true
        Task {
            defer{busy=false}
            do{
                try await operation()
                snapshot=try await vault.snapshot();errorMessage=nil
            }catch{
                // Don't present a guessed setting or a falsely successful deletion.
                snapshot=try? await vault.snapshot()
                errorMessage="本机记录操作未确认完成，请重新读取后检查。不会自动重新执行。"
            }
        }
    }
}
private struct SiriRecordDetailView:View {
    let session:SiriRecordSession
    var body:some View {
        ScrollView {
            LazyVStack(alignment:.leading,spacing:18){
                ForEach(session.turns.indices,id:\.self){index in
                    let turn=session.turns[index]
                    VStack(alignment:.leading,spacing:8){
                        Text("第 \(index+1) 轮 · \(turn.generatedAt.formatted(date:.omitted,time:.shortened))")
                            .font(.caption).foregroundStyle(.secondary)
                        Text("你").font(.caption.weight(.semibold))
                        Text(turn.question).textSelection(.enabled)
                        Text("XT（模型生成）").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        Text(turn.answer).textSelection(.enabled)
                    }
                    Divider()
                }
            }.padding()
        }
        .navigationTitle(session.title).navigationBarTitleDisplayMode(.inline)
    }
}
