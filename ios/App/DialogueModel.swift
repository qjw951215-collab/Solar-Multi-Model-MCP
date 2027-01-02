import SwiftUI

@MainActor final class DialogueModel:ObservableObject{
    @Published private(set) var sessions:[Dialogue]=[]
    @Published private(set) var historyRevision=0
    @Published var selected:UUID?
    @Published var draft=""
    @Published var attachment:Attachment?
    @Published private(set) var sending=false
    @Published private(set) var sendPresentation:DialogueSendPresentation?{didSet{presentationRevision+=1}}
    private var presentationRevision=0
    private var sessionPositions:[UUID:Int]=[:]
    private var cachedPresentation:(selection:UUID?,history:Int,presentation:Int,value:Dialogue?)?
    private var lastReadRevision:UInt64?
    private var refreshing=false
    // Retain a validated answer in memory if the local atomic write fails.
    // This is never used to silently repeat inference or marked saved.
    @Published private(set) var unsavedReplies:[UUID:DialogueSendPresentation]=[:]{didSet{presentationRevision+=1}}
    var unsavedCurrentReply:DialogueSendPresentation?{selected.flatMap{unsavedReplies[$0]}}
    @Published var notice:String?
    @Published private(set) var capabilities = DialogueCapabilities.localMaximum
    @Published private(set) var contextNotice:String?
    @Published var showConnection=false
    @Published var showDirectModelSwitch=false
    @Published var showSpeechSettings=false
    @Published var showAppUpdate=false
    @Published private(set) var configured=false
    @Published private(set) var connectionHint:String?
    @Published private(set) var connectionMode=AppConnectionMode(rawValue:UserDefaults.standard.string(forKey:"XT.connectionMode") ?? "") ?? .mcp
    @Published private(set) var directSelection:DirectAPISelection?
    private var connectionRevision=0
    var serviceLabel:String{connectionMode == .direct ? (directSelection?.label ?? "API 直连 · 尚未配置") : "MCP 服务"}
    var allowsAttachments:Bool{connectionMode == .mcp || !capabilities.mediaMimeTypes.isEmpty}
    @Published var autoRead=UserDefaults.standard.bool(forKey:"autoRead"){didSet{UserDefaults.standard.set(autoRead,forKey:"autoRead")}}
    let reader=Reader()
    let dictation=Dictation()
    private var task:Task<Void,Never>?
    private var activeTurnID:UUID?
    private var historyMutationGeneration=0
    private var attachmentGeneration=UUID()
    private let worker=DialogueRequestWorker.shared
    private let store:HistoryStore = {
        #if DEBUG
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_FIXTURE"]=="1",
           let raw=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_DELETE_HISTORY"],let id=UUID(uuidString:raw){
            return HistoryStore(directory:FileManager.default.temporaryDirectory.appendingPathComponent("XT-delete-"+id.uuidString))
        }
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_CHAT_PERF"]=="1" || DirectModelSwitchFixture.enabled {
            return HistoryStore(directory:FileManager.default.temporaryDirectory.appendingPathComponent("XT-perf-"+UUID().uuidString))
        }
        #endif
        return HistoryStore.shared
    }()
    var current:Dialogue?{
        guard let selected,let index=sessionPositions[selected],sessions.indices.contains(index),sessions[index].id==selected else{return nil}
        return sessions[index]
    }
    var presentedDialogue:Dialogue?{
        // The composer and dictation publish on every keystroke. A preview
        // overlay may copy the session's entire turns array; do this only
        // when its durable/transient history revision or selection changes.
        if let cachedPresentation,cachedPresentation.selection==selected,
            cachedPresentation.history==historyRevision,cachedPresentation.presentation==presentationRevision{
            return cachedPresentation.value
        }
        let durable=current
        let recoverable=unsavedCurrentReply?.overlay(durable,selected:selected) ?? durable
        let value=sendPresentation?.overlay(recoverable,selected:selected) ?? recoverable
        cachedPresentation=(selected,historyRevision,presentationRevision,value)
        return value
    }
    func releaseCaches(){
        cachedPresentation=nil
        Task{await store.releaseCachedSnapshot()}
    }
    var pendingTurnID:UUID?{activeTurnID}
    var timelineRevision:Int{historyRevision+presentationRevision}
    var draftHasQuestion:Bool{draft.contains(where:{!$0.isWhitespace})}
    private var isPerformanceFixture:Bool{
        #if DEBUG
        return ProcessInfo.processInfo.environment["SOLAR_UI_TEST_CHAT_PERF"]=="1"
        #else
        return false
        #endif
    }
    #if DEBUG
    private var deletionFixtureInitialized=false
    private var modelSwitchFixtureInitialized=false
    private var performanceFixtureDispatches=0
    #endif
    // Snapshots from HistoryStore are already durably ordered. Avoid a deep
    // equality traversal of every historical turn on the UI thread.
    private func applySnapshot(_ value:[Dialogue]){
        var positions:[UUID:Int]=[:];positions.reserveCapacity(value.count)
        for (index,session) in value.enumerated() where positions[session.id]==nil{positions[session.id]=index}
        sessionPositions=positions
        cachedPresentation=nil
        sessions=value;historyRevision+=1
    }
    func refresh()async{
        // SwiftUI's first .task and foreground scene phase can both request
        // refresh. Keep exactly one in flight; never queue redundant status
        // calls or re-read the full history while that refresh is active.
        guard !refreshing else{return}
        refreshing=true;defer{refreshing=false}
        #if DEBUG
        if DirectModelSwitchFixture.enabled {
            if !modelSwitchFixtureInitialized {
                modelSwitchFixtureInitialized=true
                let now=Date()
                let item=Turn(id:UUID(),createdAt:now,prompt:"旧供应商问题",reply:"旧供应商回答",
                    model:"mock-a",provider:"fixture",attachmentKind:nil,state:.completed)
                applySnapshot([Dialogue(id:DirectModelSwitchFixture.dialogueID,createdAt:now,updatedAt:now,turns:[item])])
                connectionMode = .direct
                if let chosen=DirectModelSwitchFixture.profiles.selected {
                    let selection=DirectAPISelection(chosen)
                    directSelection=selection;capabilities=selection.capabilities;configured=true;connectionHint=nil
                }
            }
            return
        }
        // Read-only synthetic history for native simulator screenshots only.
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_FIXTURE"]=="1"{
            let now=Date()
            let baseReply="先确定三件最重要的事情，再将其他事项按紧急程度排序。留出一段不被打扰的时间完成第一项。"
            // Preserve the first two original latency-test clauses; add a
            // third natural clause only for real synthesis/grouping coverage.
            let fixtureReply=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_VOICE_SMOKE"]=="1" ? baseReply+"最后记下完成情况，并给明天留出一点调整时间。":baseReply
            let first=Turn(id:UUID(uuidString:"00000000-0000-0000-0000-000000000011")!,createdAt:now,prompt:"合成示例 · 如何整理今天的工作？",reply:fixtureReply,model:"示例模型（测试）",provider:"模拟服务商",attachmentKind:nil,state:.completed)
            let older=Turn(id:UUID(uuidString:"00000000-0000-0000-0000-000000000012")!,createdAt:now.addingTimeInterval(-86400),prompt:"合成示例 · 图片与文件",reply:"此记录仅用于界面截图，不来自真实模型调用。",model:nil,provider:nil,attachmentKind:"image/jpeg",state:.completed)
            let examples=[Dialogue(id:UUID(uuidString:"00000000-0000-0000-0000-000000000001")!,createdAt:first.createdAt,updatedAt:first.createdAt,turns:[first]),Dialogue(id:UUID(uuidString:"00000000-0000-0000-0000-000000000002")!,createdAt:older.createdAt,updatedAt:older.createdAt,turns:[older])]
            // Only the dedicated deletion test writes to its own isolated
            // real HistoryStore. Screenshot fixtures remain read-only.
            if let raw=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_DELETE_HISTORY"],UUID(uuidString:raw) != nil{
                if !deletionFixtureInitialized{
                    deletionFixtureInitialized=true
                    if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_DELETE_SEED"]=="1"{
                        do{
                            for dialogue in examples{
                                for turn in dialogue.turns{
                                    _=try await store.begin(sessionID:dialogue.id,turnID:turn.id,prompt:turn.prompt,attachmentKind:turn.attachmentKind,now:turn.createdAt)
                                    _=try await store.complete(sessionID:dialogue.id,turnID:turn.id,
                                        reply:DialogueReply(ok:true,reply:turn.reply ?? "",model:turn.model,provider:turn.provider,transportTruncated:turn.transportTruncated,truncated:turn.truncated),now:turn.createdAt)
                                }
                            }
                        }catch{notice=error.localizedDescription;return}
                    }
                }
                await refreshHistory()
            }else{applySnapshot(examples)}
            return
        }
        #endif
        // History and credentials are separate capabilities. A fresh unsigned
        // simulator (or locked Keychain) must not block local history.
        async let historyRefresh:Void=refreshHistory()
        // Slow/failing preflight cannot delay local history display, and a
        // very large history cannot delay reading the current connection.
        if isPerformanceFixture{connectionMode = .mcp;configured=true;capabilities = .localMaximum;connectionHint=nil}
        else{await refreshConnection()}
        await historyRefresh
    }
    private func refreshHistory()async{
        let generation=historyMutationGeneration
        do{
            let result=try await store.listIfChanged(after:lastReadRevision)
            guard !Task.isCancelled,generation==historyMutationGeneration,!sending else{return}
            if let sessions=result.sessions{applySnapshot(sessions)}
            lastReadRevision=result.revision
        }catch{
            if !Task.isCancelled,generation==historyMutationGeneration,!sending{notice=error.localizedDescription}
        }
    }
    func refreshConnection()async{
        let revision=connectionRevision
        let mode=connectionMode
        do{
            if mode == .direct {
                let selection=try await worker.directSelection()
                guard !Task.isCancelled,!sending,revision==connectionRevision else{return}
                if directSelection != selection{directSelection=selection}
                if configured != (selection != nil){configured=selection != nil}
                let newCapabilities=selection?.capabilities ?? .localMaximum
                if capabilities != newCapabilities{capabilities=newCapabilities}
                let hint=configured ? nil:"尚未配置 API · 点击设置"
                if connectionHint != hint{connectionHint=hint}
                return
            }
            let credential=try await worker.loadCredential()
            guard !Task.isCancelled,!sending,revision==connectionRevision else{return}
            if directSelection != nil{directSelection=nil}
            if configured != (credential != nil){configured=credential != nil}
            let hint=configured ? nil:"尚未连接 · 点击设置"
            if connectionHint != hint{connectionHint=hint}
            if let credential,let negotiated=try? await worker.capabilities(for:credential),
                !Task.isCancelled,!sending,revision==connectionRevision,let currentCredential=try? await worker.loadCredential(),
                !Task.isCancelled,!sending,revision==connectionRevision,currentCredential.endpoint==credential.endpoint,currentCredential.token==credential.token {
                if capabilities != negotiated{capabilities=negotiated}
            }
        }
        catch{if !Task.isCancelled,!sending,revision==connectionRevision{configured=false;directSelection=nil;connectionHint="本机安全连接暂不可读 · 点击设置"}}
    }
    func useConnection(_ mode:AppConnectionMode)async{
        guard !sending else{return}
        VoiceConnectionGeneration.changed()
        connectionRevision+=1
        // Deliberate connection/profile changes must not silently carry an
        // existing conversation into a different service. Keep unsent text,
        // remove the old attachment, and start a fresh session when in chat.
        reader.stop();dictation.stop();clearAttachment();contextNotice=nil
        if selected != nil{selected=UUID()}
        configured=false;directSelection=nil;capabilities = .localMaximum
        connectionMode=mode
        UserDefaults.standard.set(mode.rawValue,forKey:"XT.connectionMode")
        await refreshConnection()
    }
    /// Selection was durably saved by the model-switch worker. Preserve the
    /// draft but never carry the open conversation into a different profile
    /// or model. A no-op selection does not replace the current conversation.
    func applyQuickDirectSelection(_ value:DirectAPISelection){
        guard !sending,connectionMode == .direct else{return}
        connectionRevision+=1
        if directSelection != value {
            VoiceConnectionGeneration.changed()
            reader.stop();dictation.stop();clearAttachment();contextNotice=nil
            if selected != nil{selected=UUID()}
        }
        directSelection=value;capabilities=value.capabilities
        configured=true;connectionHint=nil
    }
    func directSelectionRemoved()async {
        guard !sending,connectionMode == .direct else{return}
        VoiceConnectionGeneration.changed()
        connectionRevision+=1
        await refreshConnection()
    }
    func openSpeechSettings(){guard !sending else{return};dictation.stop();reader.stop();showSpeechSettings=true}
    func newChat(){guard !sending else{return};reader.stop();dictation.stop();selected=UUID();draft="";clearAttachment();notice=nil;contextNotice=nil}
    func open(_ id:UUID){guard !sending else{return};reader.stop();dictation.stop();selected=id;draft="";clearAttachment();notice=nil}
    func home(){guard !sending else{return};reader.stop();dictation.stop();selected=nil;draft="";clearAttachment();contextNotice=nil}
    func beginAttachmentSelection()->UUID{attachmentGeneration=UUID();return attachmentGeneration}
    func clearAttachment(){attachment=nil;attachmentGeneration=UUID()}
    func attach(_ result:Result<Attachment,Error>,ticket:UUID){guard ticket==attachmentGeneration,selected != nil,!sending else{return};switch result{case .success(let item):attachment=item;case .failure(let error):notice=error.localizedDescription}}
    private func prepareSend(original:String,prior:[Turn],item:Attachment?,consent:Bool,mode:AppConnectionMode,profileID:UUID?)async throws->DialogueRequestWorker.Prepared{
        #if DEBUG
        if DirectModelSwitchFixture.enabled {throw DialogueError.notConfigured}
        if isPerformanceFixture{
            // Isolated scratch history and transport for XCUITest only. No
            // credential is read from Keychain or transmitted to any server.
            performanceFixtureDispatches+=1
            // Deliberately hold the first cancellation fixture preflight long
            // enough for a slow hosted accessibility process to observe the
            // real pending state and tap Stop. The second send and long-reply
            // fixture use finite synthetic delays; production is unaffected.
            let isLong=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_CHAT_LONG_REPLY"]=="1"
            let benchmark=NativePerfProbe.enabled
            let scenario=ProcessInfo.processInfo.environment["SOLAR_UI_TEST_BENCH_SCENARIO"] ?? "success"
            let statusDelay:UInt64=benchmark ? (scenario=="cancel-before" ? 40_000_000_000 : 3_000_000_000) : (isLong ? 15_000_000_000 : (performanceFixtureDispatches==1 ? 40_000_000_000 : 8_000_000_000))
            return try await worker.prepare(original:original,previous:prior,attachment:item,consent:consent,
                loadCredential:{try DialogueCredential(endpoint:"https://example.invalid/api/dialogue",token:String(repeating:"a",count:64))},
                transport:{request in
                    let body=try JSONSerialization.jsonObject(with:request.httpBody ?? Data()) as? [String:Any]
                    let status=(body?["mode"] as? String)=="status"
                    if benchmark && !status { await MainActor.run { NativePerfProbe.shared.dispatched() } }
                    try await Task.sleep(nanoseconds:status ? statusDelay : (benchmark ? (scenario=="cancel-during" ? 40_000_000_000 : 8_000_000_000) : 300_000_000))
                    if benchmark && !status && scenario=="disconnect" { throw URLError(.networkConnectionLost) }
                    let fixtureAnswer:String
                    if status { fixtureAnswer="" }
                    else if benchmark && isLong {
                        let prefix="合成超长回答开头\n",suffix="合成超长回答末尾"
                        fixtureAnswer=prefix+String(String(repeating:"完整回答中文。\n",count:8000).prefix(50000-prefix.count-suffix.count))+suffix
                    }else{
                        fixtureAnswer=isLong ? "合成超长回答开头\n"+String(repeating:"完整回答中文🌞。\n",count:8000)+"合成超长回答末尾":"合成响应 · 已收到完整回答"
                    }
                    let reply=DialogueReply(ok:true,reply:status ? "" : fixtureAnswer,model:status ? nil : "模拟模型",provider:nil,
                        capabilities:status ? .localMaximum:nil)
                    return (try JSONEncoder().encode(reply),HTTPURLResponse(url:request.url!,statusCode:200,httpVersion:nil,headerFields:nil)!)
                })
        }
        #endif
        if mode == .direct {
            return try await worker.prepareDirect(original:original,previous:prior,attachment:item,consent:consent,profileID:profileID)
        }
        return try await worker.prepare(original:original,previous:prior,attachment:item,consent:consent)
    }
    func send(consentFor:UUID?=nil){
        let hasQuestion=draftHasQuestion
        guard !sending,(hasQuestion || attachment != nil),let sessionID=selected else{return}
        guard unsavedReplies[sessionID]==nil else{notice="本轮已收到回答但尚未保存。请先重试保存或复制回答；不会重新调用模型。";return}
        guard configured else{showConnection=true;return}
        guard attachment==nil || attachment?.id==consentFor else{notice=DialogueError.consentRequired.localizedDescription;return}
        #if DEBUG
        if NativePerfProbe.enabled { NativePerfProbe.shared.mark("modelEntry") }
        #endif
        let originalDraft=draft,item=attachment,turnID=UUID(),prior=current?.turns ?? [],now=Date()
        let consent=item != nil && item?.id==consentFor
        let mode=connectionMode,profileID=directSelection?.id
        // Acknowledge immediately, without awaiting Keychain, status, encoding
        // or disk. This overlay is not part of persisted history.
        activeTurnID=turnID;historyMutationGeneration+=1;notice=nil;contextNotice=nil
        sendPresentation = .preparing(sessionID:sessionID,turnID:turnID,
            prompt:hasQuestion ? originalDraft : "请分析附件。",attachmentKind:item?.mimeType,now:now)
        sending=true;draft=""
        #if DEBUG
        if NativePerfProbe.enabled { NativePerfProbe.shared.mark("stateCleared") }
        #endif
        clearAttachment();dictation.stop();reader.stop()
        #if DEBUG
        if NativePerfProbe.enabled { NativePerfProbe.shared.mark("sendSyncFinished") }
        #endif
        task=Task{[weak self] in
            guard let self else{return}
            var begun=false,dispatched=false,validatedReply=false
            do{
                let prepared=try await prepareSend(original:originalDraft,prior:prior,item:item,consent:consent,mode:mode,profileID:profileID)
                #if DEBUG
                if NativePerfProbe.enabled { NativePerfProbe.shared.mark("preflightDone") }
                #endif
                capabilities=prepared.capabilities
                contextNotice=prepared.omittedTurns>0 ? "服务器接入容量有限，本轮未发送 \(prepared.omittedTurns) 条较早对话；本地记录仍保留。" : nil
                try Task.checkCancellation()
                // Durably record the pending turn before any inference call.
                let before=try await store.begin(sessionID:sessionID,turnID:turnID,prompt:prepared.original,attachmentKind:item?.mimeType,now:now)
                begun=true
                #if DEBUG
                if NativePerfProbe.enabled { NativePerfProbe.shared.mark("pendingSaved") }
                #endif
                if activeTurnID==turnID{applySnapshot(before);sendPresentation=nil}
                try Task.checkCancellation()
                dispatched=true
                let reply=try await worker.execute(prepared)
                // A validated reply is known, even if stop is tapped at
                // this moment. Show it while the atomic write is underway,
                // and persist rather than discard or replay it.
                validatedReply=true
                #if DEBUG
                if NativePerfProbe.enabled { NativePerfProbe.shared.mark("replyValidated");NativePerfProbe.shared.replyLength(reply.reply.count) }
                #endif
                if activeTurnID==turnID{
                    sendPresentation=DialogueSendPresentation.preparing(sessionID:sessionID,turnID:turnID,
                        prompt:prepared.original,attachmentKind:item?.mimeType,now:now).saving(reply)
                }
                let after=try await store.complete(sessionID:sessionID,turnID:turnID,reply:reply)
                #if DEBUG
                if NativePerfProbe.enabled { NativePerfProbe.shared.mark("replySaved");NativePerfProbe.shared.savedLength(after.first(where:{$0.id==sessionID})?.turns.first(where:{$0.id==turnID})?.reply?.count ?? 0) }
                #endif
                if activeTurnID==turnID{
                    applySnapshot(after);sendPresentation=nil
                    if !Task.isCancelled,selected==sessionID,autoRead,!isPerformanceFixture,
                       let turn=current?.turns.first(where:{$0.id==turnID}){reader.read(turn)}
                }
            }catch{
                let cancelled=error is CancellationError || Task.isCancelled
                let state=SendOutcome.failure(dispatched:dispatched,cancelled:cancelled,error:error)
                if !begun{
                    if activeTurnID==turnID{
                        // Nothing was sent. Remove the transient overlay and
                        // restore the input so only an explicit resend is possible.
                        sendPresentation=nil;if draft.isEmpty && attachment==nil{draft=originalDraft;attachment=item}
                        if !cancelled,let issue=error as? DialogueError,[.notConfigured,.credentialUnavailable].contains(issue){
                            showConnection=true
                        }else{
                            notice=cancelled ? "发送前已取消。":((error as? DirectAPIError)?.localizedDescription ?? (error as? DialogueError)?.localizedDescription ?? "未能确认服务器接入能力或安全保存本机记录。")+" 未发送模型请求。"
                        }
                    }
                }else if validatedReply{
                    if activeTurnID==turnID,let visible=sendPresentation{
                        unsavedReplies[sessionID]=visible
                        notice="已收到回答，但本机未能安全保存。回答会保留在当前运行中；请复制或重试保存，不会再次调用模型。"
                    }
                }else{
                    do{
                        let value=try await store.fail(sessionID:sessionID,turnID:turnID,status:state)
                        if activeTurnID==turnID{
                            applySnapshot(value);sendPresentation=nil
                            if state == .unknown{
                                notice=(error as? DialogueError) == .responseTooLarge ? DialogueError.responseTooLarge.localizedDescription : "请求结果未知，可能已产生费用；未自动重试。"
                            }else if state == .cancelledBeforeSend{
                                notice="发送前已取消。"
                            }else{
                                notice=mode == .direct && (error as? DialogueError) == .authentication ? "供应商拒绝此 API Key。请检查该供应商的本机配置；未自动重试。":((error as? DialogueError)?.localizedDescription ?? "请求未完成。未自动重试。")
                            }
                        }
                    }catch{
                        // Previous durable pending turn remains readable as
                        // unknown on next launch. Never pretend it was saved.
                        if activeTurnID==turnID{sendPresentation=nil;notice="本机未能安全保存请求最终状态，可能已有费用；未自动重试。"}
                    }
                }
            }
            if activeTurnID==turnID{sendPresentation=nil;historyMutationGeneration+=1;activeTurnID=nil;sending=false;task=nil}
            #if DEBUG
            if NativePerfProbe.enabled { NativePerfProbe.shared.mark("finished") }
            #endif
        }
    }
    func stop(){task?.cancel()}
    func retrySaveCurrentReply()async{
        guard !sending,let sessionID=selected,let presentation=unsavedReplies[sessionID],let text=presentation.turn.reply else{return}
        sending=true;historyMutationGeneration+=1
        defer{sending=false;historyMutationGeneration+=1}
        let t=presentation.turn
        let reply=DialogueReply(ok:true,reply:text,model:t.model,provider:t.provider,
            transportTruncated:t.transportTruncated,truncated:t.truncated)
        do{
            let saved=try await store.complete(sessionID:sessionID,turnID:t.id,reply:reply)
            applySnapshot(saved);unsavedReplies.removeValue(forKey:sessionID)
        }catch{notice="仍无法安全保存。请先复制回答，未重新调用模型。"}
    }
    func delete(_ id:UUID)async{
        guard !sending else{return}
        historyMutationGeneration+=1
        defer{historyMutationGeneration+=1}
        do{let value=try await store.delete(id);unsavedReplies.removeValue(forKey:id);if selected==id{home()};applySnapshot(value)}
        catch{notice=error.localizedDescription}
    }
    func clear()async{
        guard !sending else{return}
        historyMutationGeneration+=1
        defer{historyMutationGeneration+=1}
        do{let value=try await store.clear();unsavedReplies.removeAll();home();applySnapshot(value)}catch{notice=error.localizedDescription}
    }
    func unlink(){guard !sending else{return}
        VoiceConnectionGeneration.changed()
        if connectionMode == .direct {
            // Disable send synchronously, preventing an old-profile dispatch
            // while Keychain removal is awaiting the worker.
            connectionRevision+=1;configured=false;directSelection=nil
            capabilities = .localMaximum;connectionHint="尚未配置 API · 点击设置"
            Task {
                do{try await worker.removeDirectSelection();await directSelectionRemoved();notice="已移除本机选中的 API 连接，其他配置与历史仍保留。"}
                catch{await refreshConnection();notice=error.localizedDescription}
            }
            return
        }
        do{try Credentials.clear();configured=false;capabilities = .localMaximum;connectionHint="尚未连接 · 点击设置";notice="已移除本机 APP 连接，历史对话仍保留。"}catch{notice=error.localizedDescription}
    }
}
