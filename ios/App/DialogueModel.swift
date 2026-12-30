import SwiftUI

@MainActor final class DialogueModel:ObservableObject{
    @Published private(set) var sessions:[Dialogue]=[]
    @Published private(set) var historyRevision=0
    @Published var selected:UUID?
    @Published var draft=""
    @Published var attachment:Attachment?
    @Published private(set) var sending=false
    @Published var notice:String?
    @Published private(set) var capabilities = DialogueCapabilities.localMaximum
    @Published private(set) var contextNotice:String?
    @Published var showConnection=false
    @Published var showSpeechSettings=false
    @Published var showAppUpdate=false
    @Published private(set) var configured=false
    @Published private(set) var connectionHint:String?
    @Published var autoRead=UserDefaults.standard.bool(forKey:"autoRead"){didSet{UserDefaults.standard.set(autoRead,forKey:"autoRead")}}
    let reader=Reader()
    let dictation=Dictation()
    private var task:Task<Void,Never>?
    private var activeTurnID:UUID?
    private var historyMutationGeneration=0
    private var attachmentGeneration=UUID()
    private let store=HistoryStore.shared
    var current:Dialogue?{sessions.first(where:{$0.id==selected})}
    // Snapshots from HistoryStore are already durably ordered. Avoid a deep
    // equality traversal of every historical turn on the UI thread.
    private func applySnapshot(_ value:[Dialogue]){sessions=value;historyRevision+=1}
    func refresh()async{
        #if DEBUG
        // Read-only synthetic history for native simulator screenshots only.
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_FIXTURE"]=="1"{
            let now=Date()
            let baseReply="先确定三件最重要的事情，再将其他事项按紧急程度排序。留出一段不被打扰的时间完成第一项。"
            // Preserve the first two original latency-test clauses; add a
            // third natural clause only for real synthesis/grouping coverage.
            let fixtureReply=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_VOICE_SMOKE"]=="1" ? baseReply+"最后记下完成情况，并给明天留出一点调整时间。":baseReply
            let first=Turn(id:UUID(uuidString:"00000000-0000-0000-0000-000000000011")!,createdAt:now,prompt:"合成示例 · 如何整理今天的工作？",reply:fixtureReply,model:"示例模型（测试）",provider:"模拟服务商",attachmentKind:nil,state:.completed)
            let older=Turn(id:UUID(uuidString:"00000000-0000-0000-0000-000000000012")!,createdAt:now.addingTimeInterval(-86400),prompt:"合成示例 · 图片与文件",reply:"此记录仅用于界面截图，不来自真实模型调用。",model:nil,provider:nil,attachmentKind:"image/jpeg",state:.completed)
            applySnapshot([Dialogue(id:UUID(uuidString:"00000000-0000-0000-0000-000000000001")!,createdAt:first.createdAt,updatedAt:first.createdAt,turns:[first]),Dialogue(id:UUID(uuidString:"00000000-0000-0000-0000-000000000002")!,createdAt:older.createdAt,updatedAt:older.createdAt,turns:[older])])
            return
        }
        #endif
        // History and credentials are separate capabilities. A fresh unsigned
        // simulator (or locked Keychain) must not block local history.
        let generation=historyMutationGeneration
        do{
            let value=try await store.list()
            if generation==historyMutationGeneration && !sending{applySnapshot(value)}
        }catch{if generation==historyMutationGeneration && !sending{notice=error.localizedDescription}}
        do{
            let credential=try Credentials.load()
            configured=credential != nil;connectionHint=configured ? nil:"尚未连接 · 点击设置"
            if let credential,!sending, let negotiated=try? await DialogueClient(credential:credential).fetchCapabilities(),
                !sending, let currentCredential=try? Credentials.load(),
                currentCredential.endpoint==credential.endpoint,currentCredential.token==credential.token {
                capabilities=negotiated
            }
        }
        catch{configured=false;connectionHint="本机安全连接暂不可读 · 点击设置"}
    }
    func openSpeechSettings(){guard !sending else{return};dictation.stop();reader.stop();showSpeechSettings=true}
    func newChat(){guard !sending else{return};reader.stop();dictation.stop();selected=UUID();draft="";clearAttachment();notice=nil;contextNotice=nil}
    func open(_ id:UUID){guard !sending else{return};reader.stop();dictation.stop();selected=id;draft="";clearAttachment();notice=nil}
    func home(){guard !sending else{return};reader.stop();dictation.stop();selected=nil;draft="";clearAttachment();contextNotice=nil}
    func beginAttachmentSelection()->UUID{attachmentGeneration=UUID();return attachmentGeneration}
    func clearAttachment(){attachment=nil;attachmentGeneration=UUID()}
    func attach(_ result:Result<Attachment,Error>,ticket:UUID){guard ticket==attachmentGeneration,selected != nil,!sending else{return};switch result{case .success(let item):attachment=item;case .failure(let error):notice=error.localizedDescription}}
    func send(consentFor:UUID?=nil){
        guard !sending,(!draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || attachment != nil),let sessionID=selected else{return}
        guard configured else{showConnection=true;return}
        guard attachment==nil || attachment?.id==consentFor else{notice=DialogueError.consentRequired.localizedDescription;return}
        let originalDraft=draft, item=attachment,turnID=UUID(),prior=current?.turns ?? []
        let question=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        let original=question.isEmpty ? "请分析附件。" : question
        do{
            guard let credential=try Credentials.load() else{throw DialogueError.notConfigured}
            let client=DialogueClient(credential:credential),consent=item != nil && item?.id==consentFor
            sending=true;activeTurnID=turnID;historyMutationGeneration+=1;notice=nil;contextNotice=nil;dictation.stop();reader.stop()
            draft="";clearAttachment()
            task=Task{[weak self] in
                guard let self else{return}
                var begun=false,dispatched=false,validatedReply=false
                do{
                    let negotiated=try await client.fetchCapabilities()
                    capabilities=negotiated
                    let context=try PromptContext.prepare(original,previous:prior,capabilities:negotiated)
                    let prepared=try client.request(prompt:context.prompt,attachment:item,consent:consent,capabilities:negotiated)
                    contextNotice=context.omittedTurns>0 ? "服务器接入容量有限，本轮未发送 \(context.omittedTurns) 条较早对话；本地记录仍保留。" : nil
                    try Task.checkCancellation()
                    let before=try await store.begin(sessionID:sessionID,turnID:turnID,prompt:original,attachmentKind:item?.mimeType)
                    begun=true
                    if activeTurnID==turnID{applySnapshot(before)}
                    try Task.checkCancellation()
                    dispatched=true
                    let reply=try await client.execute(request:prepared)
                    // A validated reply is known, even if stop is tapped at
                    // this moment. Persist it rather than discard or replay it.
                    validatedReply=true
                    let after=try await store.complete(sessionID:sessionID,turnID:turnID,reply:reply)
                    if activeTurnID==turnID{
                        applySnapshot(after)
                        if !Task.isCancelled,selected==sessionID,autoRead,
                           let turn=current?.turns.first(where:{$0.id==turnID}){reader.read(turn)}
                    }
                }catch{
                    let cancelled=error is CancellationError || Task.isCancelled
                    let state=SendOutcome.failure(dispatched:dispatched,cancelled:cancelled,error:error)
                    if !begun{
                        if activeTurnID==turnID{
                            // The pending write did not succeed, so nothing
                            // was sent. Restore input for an explicit resend.
                            draft=originalDraft;attachment=item
                            notice=cancelled ? "发送前已取消。":((error as? DialogueError)?.localizedDescription ?? "未能确认服务器接入能力或安全保存本机记录。")+" 未发送模型请求。"
                        }
                    }else{
                        do{
                            let value=try await store.fail(sessionID:sessionID,turnID:turnID,status:state)
                            if activeTurnID==turnID{
                                applySnapshot(value)
                                if validatedReply{
                                    notice="已收到回答，但本机未能安全保存；未自动重试。"
                                }else if state == .unknown{
                                    notice=(error as? DialogueError) == .responseTooLarge ? DialogueError.responseTooLarge.localizedDescription : "请求结果未知，可能已产生费用；未自动重试。"
                                }else if state == .cancelledBeforeSend{
                                    notice="发送前已取消。"
                                }else{
                                    notice=(error as? DialogueError)?.localizedDescription ?? "请求未完成。未自动重试。"
                                }
                            }
                        }catch{
                            // Previous durable pending turn remains readable as
                            // unknown on next launch. Never pretend it was saved.
                            if activeTurnID==turnID{notice="本机未能安全保存请求最终状态，可能已有费用；未自动重试。"}
                        }
                    }
                }
                if activeTurnID==turnID{historyMutationGeneration+=1;sending=false;task=nil;activeTurnID=nil}
            }
        }catch{
            if let error=error as? DialogueError,[.notConfigured,.credentialUnavailable].contains(error){showConnection=true}
            else{notice=error.localizedDescription}
        }
    }
    func stop(){task?.cancel()}
    func delete(_ id:UUID)async{
        guard !sending else{return}
        historyMutationGeneration+=1
        defer{historyMutationGeneration+=1}
        do{let value=try await store.delete(id);if selected==id{home()};applySnapshot(value)}
        catch{notice=error.localizedDescription}
    }
    func clear()async{
        guard !sending else{return}
        historyMutationGeneration+=1
        defer{historyMutationGeneration+=1}
        do{let value=try await store.clear();home();applySnapshot(value)}catch{notice=error.localizedDescription}
    }
    func unlink(){guard !sending else{return};do{try Credentials.clear();configured=false;capabilities = .localMaximum;connectionHint="尚未连接 · 点击设置";notice="已移除本机 APP 连接，历史对话仍保留。"}catch{notice=error.localizedDescription}}
}
