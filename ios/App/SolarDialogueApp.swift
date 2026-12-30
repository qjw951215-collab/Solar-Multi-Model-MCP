import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import UIKit
import Darwin
import AVFoundation

@main @MainActor struct SolarDialogueApp:App{
    @StateObject private var model:DialogueModel
    init(){
        // Static runtime is built with no telemetry. Also opt out before any
        // ORT environment can initialize, including the Sherpa entry point.
        setenv("ORT_DISABLE_TELEMETRY","1",1)
        _model=StateObject(wrappedValue:DialogueModel())
    }
    var body:some Scene{WindowGroup{RootView(model:model)}}
}
private extension View {
    @ViewBuilder func solarSurface<S:Shape>(_ shape:S)->some View {
        if #available(iOS 26.0, *) {self.glassEffect(.clear.interactive(),in:shape)
            .overlay(shape.stroke(Color.primary.opacity(0.10),lineWidth:0.7))
            .shadow(color:.black.opacity(0.065),radius:7,y:3)}
        else {self.background(.ultraThinMaterial,in:shape).overlay(shape.stroke(Color.primary.opacity(0.08),lineWidth:0.5))}
    }
}
private struct RoundButton:View{
    let icon:String,label:String
    var disabled=false
    let action:()->Void
    var body:some View{
        Button(action:action){
            Image(systemName:icon).font(.system(size:21,weight:.medium)).frame(width:56,height:56)
                .solarSurface(Circle())
        }.buttonStyle(.plain).disabled(disabled).accessibilityLabel(label)
    }
}
private struct SolarBackdrop:View{
    @Environment(\.colorScheme) private var scheme
    var body:some View{
        LinearGradient(colors:scheme == .dark
            ? [Color(red:0.07,green:0.09,blue:0.14),Color(red:0.035,green:0.047,blue:0.073),Color(red:0.025,green:0.03,blue:0.05)]
            : [Color(red:0.955,green:0.955,blue:0.992),Color(red:0.987,green:0.983,blue:0.993),Color(red:0.964,green:0.972,blue:0.985)],
            startPoint:.topLeading,endPoint:.bottomTrailing)
        .overlay(alignment:.topTrailing){
            RadialGradient(colors:[(scheme == .dark ? Color.indigo:Color.purple).opacity(scheme == .dark ? 0.065:0.035),.clear],center:.topTrailing,startRadius:0,endRadius:280)
        }
        .ignoresSafeArea()
    }
}
struct SolarMark:View{
    var prominent=false
    @Environment(\.colorScheme) private var scheme
    var body:some View{
        // A contrast-clipped luminance mask reuses the exact approved wave
        // art while eliminating its dark luminous background, not its contours.
        LinearGradient(colors:prominent
            ? (scheme == .dark ? [Color(red:0.82,green:0.85,blue:1),Color(red:0.62,green:0.81,blue:0.83),Color(red:0.72,green:0.7,blue:0.93)] : [Color(red:0.40,green:0.39,blue:0.64),Color(red:0.24,green:0.47,blue:0.52),Color(red:0.54,green:0.49,blue:0.69)])
            : [Color.primary.opacity(scheme == .dark ? 0.42:0.32),Color.primary.opacity(scheme == .dark ? 0.33:0.24)],
            startPoint:.topTrailing,endPoint:.bottomLeading)
            .frame(width:prominent ? 160:142,height:prominent ? 160:142)
            .mask(Image("TideScript").resizable().scaledToFit().contrast(1.8).luminanceToAlpha())
            .accessibilityHidden(true)
    }
}
struct RootView:View{
    @ObservedObject var model:DialogueModel
    @Environment(\.scenePhase) private var phase
    private var previewScheme:ColorScheme?{
        #if DEBUG
        switch ProcessInfo.processInfo.environment["SOLAR_UI_TEST_STYLE"]{case "light":return .light;case "dark":return .dark;default:break}
        #endif
        return nil
    }
    var body:some View{
        Group{
            if model.selected==nil{HistoryView(model:model)}
            else{ChatView(model:model,reader:model.reader,dictation:model.dictation)}
        }
        .background{SolarBackdrop()}
        .preferredColorScheme(previewScheme)
        .tint(Color.primary)
        .task{await model.refresh()}
        .onChange(of:phase){_,state in
            if state == .active{Task{await model.refresh()}}
            else if state == .background{model.dictation.stop()}
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.didReceiveMemoryWarningNotification)){_ in model.reader.reduceMemoryPressure()}
        .onReceive(NotificationCenter.default.publisher(for:AVAudioSession.interruptionNotification)){notification in
            guard let raw=notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,AVAudioSession.InterruptionType(rawValue:raw) == .began else{return}
            model.dictation.stop();model.reader.stop()
        }
        .sheet(isPresented:$model.showConnection){ConnectionSetupView(model:model)}
        .sheet(isPresented:$model.showSpeechSettings){VoiceSettingsView(reader:model.reader)}
        .sheet(isPresented:$model.showAppUpdate){AppUpdateView()}
        .alert("Solar",isPresented:Binding(get:{model.notice != nil},set:{if !$0{model.notice=nil}})){
            Button("好"){model.notice=nil}
        }message:{Text(model.notice ?? "")}
    }
}
struct HistoryView:View{
    @ObservedObject var model:DialogueModel
    @State private var search=""
    @State private var searching=false
    @State private var sortNewest=true
    @State private var showClear=false
    @State private var showUnlink=false
    @State private var deleting:HistoryRow?
    @State private var groups:[HistorySection]=[]
    @State private var projectedSearch=""
    @FocusState private var focus:Bool
    private struct ProjectionKey:Equatable{let revision:Int;let search:String;let newest:Bool;let day:Date}
    private var projectionKey:ProjectionKey{ProjectionKey(revision:model.historyRevision,search:search,newest:sortNewest,day:Calendar.current.startOfDay(for:Date()))}
    private func project(_ key:ProjectionKey)async{
        if key.search != projectedSearch{try? await Task.sleep(nanoseconds:200_000_000)}
        guard !Task.isCancelled,key==projectionKey else{return}
        let sessions=model.sessions,query=key.search,newest=key.newest,day=key.day
        let worker=Task.detached(priority:.userInitiated){HistoryProjection.groups(sessions,search:query,newestFirst:newest,now:day)}
        let result=await withTaskCancellationHandler(operation:{await worker.value},onCancel:{worker.cancel()})
        guard !Task.isCancelled,key==projectionKey else{return}
        projectedSearch=key.search;groups=result
    }
    var body:some View{
        VStack(spacing:0){
            header
            if searching{
                HStack{
                    Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
                    TextField("搜索对话",text:$search).focused($focus)
                    Button("取消"){search="";searching=false;focus=false}.font(.subheadline)
                }.padding(14).background(.thinMaterial,in:Capsule()).padding(.horizontal,20).padding(.vertical,8)
            }
            if groups.isEmpty{
                Spacer();SolarMark();Text(search.isEmpty ? "没有对话":"没有找到相关对话").foregroundStyle(.secondary).font(.subheadline.weight(.medium)).padding(.top,12)
                if !model.configured && search.isEmpty{Button("连接设置"){model.showConnection=true}.font(.subheadline).padding(.top,10).accessibilityIdentifier("solar.connection.open")}
                Spacer()
            }else{
                historyList
            }
            HStack{
                RoundButton(icon:"magnifyingglass",label:"搜索"){searching=true;focus=true}
                Spacer()
                RoundButton(icon:"square.and.pencil",label:"新对话"){model.newChat()}
            }.padding(.horizontal,26).padding(.top,10).padding(.bottom,5)
        }
        .task(id:projectionKey){await project(projectionKey)}
        .confirmationDialog("清空所有本机对话？",isPresented:$showClear,titleVisibility:.visible){
            Button("清空全部",role:.destructive){Task{await model.clear()}}
        }message:{Text("本机的问题和回答将删除；服务器不会收到删除请求。")}
        .confirmationDialog("移除本机连接？",isPresented:$showUnlink,titleVisibility:.visible){
            Button("移除",role:.destructive){model.unlink()}
        }message:{Text("只移除本机 APP 访问密钥，不修改服务器。")}
        .confirmationDialog("删除这条对话？",isPresented:Binding(get:{deleting != nil},set:{if !$0{deleting=nil}}),titleVisibility:.visible){
            Button("删除",role:.destructive){if let value=deleting{Task{await model.delete(value.id)}};deleting=nil}
        }
    }
    private var header:some View{
        HStack{
            Color.clear.frame(width:56,height:56)
            Spacer();Text("对话").font(.system(size:24,weight:.semibold));Spacer()
            Menu{
                Button(sortNewest ? "改为最早在前":"改为最新在前",systemImage:"arrow.up.arrow.down"){sortNewest.toggle()}
                Toggle("自动朗读回复",isOn:$model.autoRead)
                Button("朗读声音",systemImage:"waveform"){model.openSpeechSettings()}.accessibilityIdentifier("solar.voice.settings")
                Button("版本更新",systemImage:"arrow.down.app"){model.showAppUpdate=true}.accessibilityIdentifier("solar.update.settings")
                Button("连接设置",systemImage:"key"){model.showConnection=true}
                Button("移除本机连接",systemImage:"key.horizontal",role:.destructive){showUnlink=true}
                Button("清空历史",systemImage:"trash",role:.destructive){showClear=true}
            }label:{Image(systemName:"line.3.horizontal.decrease").font(.system(size:22,weight:.medium)).frame(width:56,height:56).solarSurface(Circle())}
            .accessibilityLabel("对话选项")
        }.padding(.horizontal,26).padding(.vertical,8).overlay(alignment:.bottom){Divider().opacity(0.45)}
    }
    private var historyList:some View{
        List{
            ForEach(groups){group in
                Section{
                    ForEach(group.items){d in
                        Button{model.open(d.id)}label:{
                            VStack(alignment:.leading,spacing:8){
                                Text(d.title).font(.system(.title3,design:.default,weight:.semibold)).foregroundStyle(.primary).lineLimit(1)
                                Text(d.summary).font(.body).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.leading)
                            }.frame(maxWidth:.infinity,alignment:.leading)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("solar.history."+d.id.uuidString)
                        .listRowInsets(EdgeInsets(top:15,leading:22,bottom:15,trailing:22))
                        .listRowBackground(Color.clear)
                        .swipeActions(edge:.trailing,allowsFullSwipe:false){
                            Button(role:.destructive){deleting=d}label:{Label("删除",systemImage:"trash")}
                        }
                        .contextMenu{Button("删除",systemImage:"trash",role:.destructive){deleting=d}}
                    }
                }header:{Text(group.id).font(.headline).foregroundStyle(.secondary).textCase(nil).padding(.top,6)}
            }
        }.listStyle(.plain).scrollContentBackground(.hidden).scrollDismissesKeyboard(.interactively)
    }

}
struct ChatView:View{
    @ObservedObject var model:DialogueModel
    @ObservedObject var reader:Reader
    @ObservedObject var dictation:Dictation
    @State private var picker:PhotosPickerItem?
    @State private var selectionTicket:UUID?
    @State private var selectionSession:UUID?
    @State private var mediaTask:Task<Void,Never>?
    @State private var mediaTaskID:UUID?
    @State private var showPhotos=false
    @State private var showCamera=false
    @State private var showFiles=false
    @State private var showMediaConsent=false
    @State private var consentID:UUID?
    @State private var showDelete=false
    @FocusState private var focus:Bool
    var body:some View{
        VStack(spacing:0){
            header
            if let d=model.current,!d.turns.isEmpty{conversation(d)}
            else{emptyChat}
            if !model.configured{Button(model.connectionHint ?? "尚未连接 · 点击设置"){focus=false;model.showConnection=true}.font(.caption).foregroundStyle(.secondary).padding(.bottom,6)}
            if let a=model.attachment{attachmentChip(a)}
            if let error=dictation.error{Text(error).font(.caption2).foregroundStyle(.secondary)}
            if let contextNotice=model.contextNotice { Text(contextNotice).font(.caption).foregroundStyle(.secondary).padding(.horizontal,20) }
            composer
        }
        .photosPicker(isPresented:$showPhotos,selection:$picker,matching:.images)
        .onChange(of:picker){_,selection in
            guard let selection,let ticket=selectionTicket,let session=selectionSession,
                  isCurrentSelection(ticket,session) else{return}
            let caps=model.capabilities
            startMediaLoad(ticket:ticket,session:session){
                guard let imported=try await selection.loadTransferable(type:PhotoTransfer.self) else{throw DialogueError.mediaInvalid}
                if caps.permits(imported.attachment) { return imported.attachment }
                return try await MediaImportWorker.shared.run { try MediaPicker.image(imported.attachment.data,name:imported.attachment.name,capabilities:caps) }
            }
        }
        .fileImporter(isPresented:$showFiles,allowedContentTypes:[.image,.pdf,.audio,.movie],allowsMultipleSelection:false){result in
            guard let ticket=selectionTicket,let session=selectionSession,isCurrentSelection(ticket,session) else{return}
            switch result{
            case .success(let urls):
                guard let url=urls.first else{return}
                let caps=model.capabilities
                startMediaLoad(ticket:ticket,session:session){
                    try await MediaImportWorker.shared.run{try MediaPicker.file(url,capabilities:caps)}
                }
            case .failure(let error):
                if !(error is CancellationError),(error as? CocoaError)?.code != .userCancelled{
                    model.attach(.failure(error),ticket:ticket)
                }
            }
        }
        .sheet(isPresented:$showCamera){
            if let ticket=selectionTicket,let session=selectionSession{
                CameraCapture{result in
                    guard isCurrentSelection(ticket,session) else{return}
                    switch result{
                    case .success(let input):
                        let caps=model.capabilities
                        startMediaLoad(ticket:ticket,session:session){
                            try await MediaImportWorker.shared.run{try MediaPicker.image(input.image,name:"相机照片",capabilities:caps)}
                        }
                    case .failure(let error):model.attach(.failure(error),ticket:ticket)
                    }
                }.ignoresSafeArea()
            }
        }
        .onChange(of:model.selected){_,_ in cancelMediaLoad()}
        .onChange(of:model.sending){_,sending in if sending{cancelMediaLoad()}}
        .onDisappear{if model.selected != selectionSession{cancelMediaLoad()}}
        .confirmationDialog("确认发送附件",isPresented:$showMediaConsent,titleVisibility:.visible){
            Button("同意并发送"){focus=false;model.send(consentFor:consentID)}
            Button("取消",role:.cancel){}
        }message:{Text("单个附件只发送给服务器选定的媒体模型（自动匹配兼容模型）。请确认不含个人或机密数据；已授权的上游服务可能计费。")}
        .confirmationDialog("删除此会话？",isPresented:$showDelete,titleVisibility:.visible){
            Button("删除",role:.destructive){if let id=model.selected{Task{await model.delete(id)}}}
        }
    }
    private func isCurrentSelection(_ ticket:UUID,_ session:UUID)->Bool{
        selectionTicket==ticket && selectionSession==session && model.selected==session && !model.sending
    }
    private func cancelMediaLoad(){
        mediaTask?.cancel();mediaTask=nil;mediaTaskID=nil
        selectionTicket=nil;selectionSession=nil;picker=nil
    }
    private func beginMediaSelection()->Bool{
        guard let session=model.selected,!model.sending else{return false}
        cancelMediaLoad()
        selectionTicket=model.beginAttachmentSelection()
        selectionSession=session
        return true
    }
    /// All imports share a single cancellable task; an old selection may complete
    /// after a view/session change, but it cannot attach or raise a stale alert.
    private func startMediaLoad(ticket:UUID,session:UUID,operation:@escaping @Sendable ()async throws->Attachment){
        guard isCurrentSelection(ticket,session) else{return}
        mediaTask?.cancel()
        let operationID=UUID()
        mediaTaskID=operationID
        mediaTask=Task{@MainActor in
            defer{
                if mediaTaskID==operationID{
                    mediaTask=nil;mediaTaskID=nil;picker=nil
                }
            }
            do{
                try Task.checkCancellation()
                let item=try await operation()
                try Task.checkCancellation()
                guard mediaTaskID==operationID,isCurrentSelection(ticket,session) else{return}
                model.attach(.success(item),ticket:ticket)
            }catch{
                guard !Task.isCancelled,!(error is CancellationError),mediaTaskID==operationID,
                      isCurrentSelection(ticket,session) else{return}
                if (error as? CocoaError)?.code != .userCancelled{
                    model.attach(.failure(error),ticket:ticket)
                }
            }
        }
    }
    private var emptyChat:some View{
        ScrollView{
            VStack(spacing:12){
                SolarMark(prominent:true)
                Text("今天想聊什么？").font(.system(.title2,design:.default,weight:.semibold))
                Text("智能调度 · 多模态").font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
            }.frame(maxWidth:.infinity).padding(.horizontal,20).padding(.vertical,32)
        }.defaultScrollAnchor(.center).scrollBounceBehavior(.basedOnSize)
    }
    private func toggleDictation(){
        if dictation.recording{dictation.stop()}
        else{
            reader.stop();let prefix=model.draft
            Task{await dictation.begin{model.draft=prefix.isEmpty ? $0 : prefix+" "+$0}}
        }
    }
    private var header:some View{
        HStack{
            RoundButton(icon:"chevron.left",label:"返回对话",disabled:model.sending){focus=false;model.home()}
            Spacer()
            if let title=model.current?.title{Text(title).font(.headline).lineLimit(1).truncationMode(.tail)}
            Spacer()
            if model.current != nil{
                Menu{
                    Toggle("自动朗读",isOn:$model.autoRead)
                    Button("朗读声音",systemImage:"waveform"){model.openSpeechSettings()}.accessibilityIdentifier("solar.voice.settings")
                    Button("删除会话",systemImage:"trash",role:.destructive){showDelete=true}
                }label:{Image(systemName:"ellipsis").font(.system(size:20,weight:.semibold)).frame(width:56,height:56).solarSurface(Circle())}
                .disabled(model.sending).accessibilityLabel("会话选项")
            }else{Color.clear.frame(width:56,height:56)}
        }.padding(.horizontal,24).padding(.vertical,9).overlay(alignment:.bottom){if model.current != nil{Divider()}}
    }
    // A small geometry preference, no comparison of all turn bodies.
    private struct BottomOffset:PreferenceKey{
        static var defaultValue:CGFloat?{nil}
        static func reduce(value:inout CGFloat?,nextValue:()->CGFloat?){if let next=nextValue(){value=next}}
    }
    @State private var followsLatest=true
    private func conversation(_ dialogue:Dialogue)->some View{
        GeometryReader{viewport in
            ScrollViewReader{proxy in
                ScrollView{
                    LazyVStack(alignment:.leading,spacing:23){
                        ForEach(dialogue.turns){turn in
                            turnView(turn).id(turn.id)
                        }
                        Color.clear.frame(height:1)
                            .background{GeometryReader{geometry in
                                Color.clear.preference(key:BottomOffset.self,value:geometry.frame(in:.named("solar.conversation")).minY)
                            }}.id("bottom")
                    }.padding(.horizontal,21).padding(.vertical,22)
                }.coordinateSpace(name:"solar.conversation")
                 .scrollDismissesKeyboard(.interactively)
                 .simultaneousGesture(DragGesture(minimumDistance:12).onChanged{drag in
                     // A downward finger movement reads older content; don't
                     // jump back when a pending answer lands during this.
                     if drag.translation.height>12{followsLatest=false}
                 })
                 .onPreferenceChange(BottomOffset.self){offset in
                     if let offset,offset>=0,offset<=viewport.size.height+80{followsLatest=true}
                 }
                 .onAppear{followsLatest=true;proxy.scrollTo("bottom",anchor:.bottom)}
                 .onChange(of:dialogue.updatedAt){_,_ in
                     guard followsLatest else{return}
                     withAnimation(.easeOut(duration:0.2)){proxy.scrollTo("bottom",anchor:.bottom)}
                 }
            }
        }
    }
    private func turnView(_ turn:Turn)->some View{
        VStack(alignment:.leading,spacing:14){
            HStack{
                Spacer(minLength:24)
                VStack(alignment:.trailing,spacing:5){
                    if turn.attachmentKind != nil{Label("已选择附件",systemImage:"paperclip").font(.caption).foregroundStyle(.secondary)}
                    Text(turn.prompt).font(.body).textSelection(.enabled)
                }.padding(.horizontal,16).padding(.vertical,12).background(.thinMaterial,in:RoundedRectangle(cornerRadius:24))
            }
            if let response=turn.reply{
                if turn.transportTruncated == true { Label("不完整的旧协议回答",systemImage:"exclamationmark.triangle").font(.caption).foregroundStyle(.orange) }
                if turn.truncated == true { Label("上游模型未完整生成回答",systemImage:"exclamationmark.triangle").font(.caption).foregroundStyle(.orange) }
                if let name=turn.model,!name.isEmpty {
                    VStack(alignment:.leading,spacing:3){
                        Label(name,systemImage:"sparkle").font(.subheadline.weight(.semibold)).lineLimit(2)
                        if let provider=turn.provider,!provider.isEmpty{Text("服务商 · "+provider).font(.caption2).foregroundStyle(.secondary).lineLimit(1)}
                    }.foregroundStyle(.primary)
                } else if let provider=turn.provider,!provider.isEmpty {
                    Text("服务商 · "+provider).font(.caption2).foregroundStyle(.secondary)
                }
                Text(response).font(.body).lineSpacing(6).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)
                HStack(spacing:4){
                    Button{UIPasteboard.general.string=response}label:{Image(systemName:"document.on.document").frame(width:44,height:44)}.accessibilityLabel("复制回答")
                    Button{
                        dictation.stop();reader.read(turn)
                    }label:{Image(systemName:reader.activeID==turn.id ? (reader.paused ? "play.fill":"pause.fill"):"speaker.wave.2").frame(width:44,height:44)}
                    .accessibilityLabel(reader.activeID==turn.id ? (reader.paused ? "继续朗读":"暂停朗读"):"朗读回答").accessibilityIdentifier("solar.reply.read."+turn.id.uuidString).accessibilityValue(reader.testPCMValue)
                    if reader.activeID==turn.id{Button{reader.stop()}label:{Image(systemName:"stop.fill").frame(width:44,height:44)}.accessibilityLabel("停止朗读")}
                    Spacer()
                }.font(.system(size:18)).foregroundStyle(.secondary).buttonStyle(.plain)
                if reader.activeID==turn.id && reader.isPreparingOffline{Text(reader.offlinePhase).font(.caption).foregroundStyle(.secondary)}
                #if DEBUG
                if !reader.testPCMValue.isEmpty{
                    Text(reader.testPCMValue).accessibilityIdentifier("solar.voice.smoke."+reader.debugVoicePack)
                }
                #endif
                if reader.offlineNoteID==turn.id,let note=reader.offlineNote{Text(note).font(.caption).foregroundStyle(.secondary)}
            }else if turn.state == .pending && model.sending{
                ProgressView("正在请求…").font(.caption)
            }else{Text(turn.state == .pending || turn.state == .unknown ? "请求结果未知，可能已产生费用；未自动重发。":turn.state == .cancelledBeforeSend ? "发送前已取消。":"请求未完成，未自动重试。").font(.caption).foregroundStyle(.secondary)}
        }
    }
    private func attachmentChip(_ a:Attachment)->some View{
        HStack{
            Image(systemName:a.isImage ? "photo":"doc")
            VStack(alignment:.leading){Text(a.name).lineLimit(1);Text("\(a.data.count/1024) KiB · 仅发送前确认").font(.caption2).foregroundStyle(.secondary)}
            Spacer();Button{cancelMediaLoad();model.clearAttachment()}label:{Image(systemName:"xmark.circle.fill").foregroundStyle(.secondary)}.accessibilityLabel("移除附件")
        }.padding(10).background(.thinMaterial,in:RoundedRectangle(cornerRadius:16)).padding(.horizontal,20)
    }
    private var composer:some View{
        HStack(alignment:.bottom,spacing:10){
            Menu{
                Button("相机",systemImage:"camera"){
                    if UIImagePickerController.isSourceTypeAvailable(.camera){if beginMediaSelection(){showCamera=true}}else{model.notice="此设备暂无可用相机。"}
                }.accessibilityIdentifier("solar.attachment.camera.menu")
                Button("照片",systemImage:"photo"){if beginMediaSelection(){showPhotos=true}}.accessibilityIdentifier("solar.attachment.photo.menu")
                Button("文件",systemImage:"doc"){if beginMediaSelection(){showFiles=true}}.accessibilityIdentifier("solar.attachment.file.menu")
            }label:{Image(systemName:"plus").font(.system(size:22,weight:.medium)).frame(width:56,height:56).solarSurface(Circle())}
            .disabled(model.sending).accessibilityLabel("添加附件")
            TextField("问问 Solar",text:$model.draft,axis:.vertical)
                .lineLimit(1...5).padding(.horizontal,17).padding(.vertical,13)
                .solarSurface(RoundedRectangle(cornerRadius:25)).focused($focus).disabled(model.sending).accessibilityIdentifier("solar.chat.input")
            if model.sending{RoundButton(icon:"stop.fill",label:"停止等待"){model.stop()}}
            else if (!model.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || model.attachment != nil) && !dictation.recording{
                RoundButton(icon:"arrow.up",label:"发送"){
                    if !model.configured{focus=false;model.showConnection=true}
                    else if let a=model.attachment{consentID=a.id;showMediaConsent=true}else{focus=false;model.send()}
                }
            }else{
                RoundButton(icon:dictation.recording ? "stop.fill":"mic.fill",label:dictation.recording ? "停止听写":"语音输入"){
                    toggleDictation()
                }
            }
        }.padding(.horizontal,20).padding(.vertical,10)
    }
}
