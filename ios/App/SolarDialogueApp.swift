import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import UIKit
import AVFoundation

@main @MainActor struct SolarDialogueApp:App{
    @StateObject private var model:DialogueModel
    init(){
        _model=StateObject(wrappedValue:DialogueModel())
        XTShortcuts.refreshRegistration()
    }
    var body:some Scene{WindowGroup{
        #if DEBUG
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_WORKBENCH_TASK"]=="1" {
            NavigationStack{WorkbenchTaskView.fixture()}
        }else{
            RootView(model:model,workbenchModules:modules)
        }
        #else
        RootView(model:model,workbenchModules:modules)
        #endif
    }}
    private var modules:XTWorkbenchModules {
        XTWorkbenchModules(browser:{AnyView(WorkbenchBrowserView())},
            github:{AnyView(GitHubWorkbenchView(entry:.repositories))},
            development:{AnyView(GitHubWorkbenchView(entry:.development))},
            build:{AnyView(GitHubWorkbenchView(entry:.build))},
            task:{AnyView(XTConnectedTaskView(model:model))})
    }
}
/// The approved XT “Luminous precision” palette. All color decisions are
/// appearance-dependent, while primary/secondary text remains system-adaptive.
enum XTVisual {
    static func canvas(_ scheme:ColorScheme)->Color {
        scheme == .dark ? Color(red:0.035,green:0.038,blue:0.047):Color(red:0.965,green:0.966,blue:0.978)
    }
    static func surface(_ scheme:ColorScheme)->Color {
        scheme == .dark ? Color(red:0.095,green:0.097,blue:0.115):Color(red:0.991,green:0.991,blue:0.997)
    }
    static func raised(_ scheme:ColorScheme)->Color {
        scheme == .dark ? Color(red:0.145,green:0.149,blue:0.174):Color(red:0.925,green:0.928,blue:0.955)
    }
    static func border(_ scheme:ColorScheme)->Color {
        Color.primary.opacity(scheme == .dark ? 0.13:0.10)
    }
    static func accent(_ scheme:ColorScheme)->Color {
        scheme == .dark ? Color(red:0.71,green:0.70,blue:1):Color(red:0.30,green:0.26,blue:0.73)
    }
    static func selected(_ scheme:ColorScheme)->Color {
        accent(scheme).opacity(scheme == .dark ? 0.19:0.12)
    }
    static func userBubble(_ scheme:ColorScheme)->Color {
        scheme == .dark ? Color(red:0.235,green:0.214,blue:0.385):Color(red:0.86,green:0.85,blue:0.985)
    }
}

/// A single quiet, fixed light trace, not an animation or a hit target.
/// Reserved for the real connection/status card and tool cards.
struct XTLightTrace:View {
    @Environment(\.colorScheme) private var scheme
    var body:some View {
        GeometryReader{geometry in
            Path{path in
                let w=geometry.size.width,h=geometry.size.height
                path.move(to:CGPoint(x:w*0.50,y:h))
                path.addQuadCurve(to:CGPoint(x:w,y:h*0.12),control:CGPoint(x:w*0.85,y:h*0.69))
            }
            .stroke(LinearGradient(colors:[.clear,XTVisual.accent(scheme).opacity(0.7),Color.cyan.opacity(0.55),.clear],startPoint:.bottomLeading,endPoint:.topTrailing),style:StrokeStyle(lineWidth:1.1,lineCap:.round))
        }.allowsHitTesting(false).accessibilityHidden(true)
    }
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
    var emphasized=false
    let action:()->Void
    @Environment(\.colorScheme) private var scheme
    var body:some View{
        Button(action:action){
            Image(systemName:icon).font(.system(size:19,weight:.medium)).frame(width:48,height:48)
                .foregroundStyle(emphasized ? (scheme == .dark ? Color.black:Color.white):Color.primary)
                .background(emphasized ? XTVisual.accent(scheme):XTVisual.raised(scheme),in:Circle())
                .overlay(Circle().strokeBorder(XTVisual.border(scheme),lineWidth:0.7))
                .contentShape(Circle())
        }.buttonStyle(.plain).disabled(disabled).accessibilityLabel(label)
    }
}
private struct SolarBackdrop:View{
    @Environment(\.colorScheme) private var scheme
    var body:some View{
        LinearGradient(colors:[XTVisual.canvas(scheme),scheme == .dark ? Color(red:0.016,green:0.018,blue:0.022):Color(red:0.988,green:0.988,blue:0.997)],startPoint:.topLeading,endPoint:.bottomTrailing)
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
    var workbenchModules=XTWorkbenchModules()
    @Environment(\.scenePhase) private var phase
    private var previewScheme:ColorScheme?{
        #if DEBUG
        switch ProcessInfo.processInfo.environment["SOLAR_UI_TEST_STYLE"]{case "light":return .light;case "dark":return .dark;default:break}
        #endif
        return nil
    }
    var body:some View{
        XTWorkbenchShell(model:model,modules:workbenchModules)
        .background{SolarBackdrop()}
        .preferredColorScheme(previewScheme)
        .tint(Color.primary)
        .task{await model.refresh()}
        .onChange(of:phase){_,state in
            if state == .active{Task{await model.refresh()}}
            else if state == .background{model.dictation.stop()}
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.didReceiveMemoryWarningNotification)){_ in model.releaseCaches()}
        .onReceive(NotificationCenter.default.publisher(for:AVAudioSession.interruptionNotification)){notification in
            guard let raw=notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,AVAudioSession.InterruptionType(rawValue:raw) == .began else{return}
            model.dictation.stop();model.reader.stop()
        }
        .sheet(isPresented:$model.showConnection){ConnectionSetupView(model:model)}
        .sheet(isPresented:$model.showDirectModelSwitch){DirectAPIModelSwitchView(model:model)}
        .sheet(isPresented:$model.showSpeechSettings){VoiceSettingsView(reader:model.reader)}
        .sheet(isPresented:$model.showAppUpdate){AppUpdateView()}
        .alert("XT",isPresented:Binding(get:{model.notice != nil},set:{if !$0{model.notice=nil}})){
            Button("好"){model.notice=nil}
        }message:{Text(model.notice ?? "")}
    }
}
struct HistoryView:View{
    @ObservedObject var model:DialogueModel
    var onOpen:((UUID)->Void)?=nil
    var onSidebar:(()->Void)?=nil
    var onTask:(()->Void)?=nil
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
            HStack(spacing:10){
                Button{model.showConnection=true}label:{
                    Label(model.serviceLabel,systemImage:"point.3.connected.trianglepath.dotted").font(.caption).lineLimit(1)
                }.buttonStyle(.plain).foregroundStyle(.secondary)
                  .accessibilityIdentifier("solar.connection.current")
                if model.connectionMode == .direct {
                    Button{focus=false;model.showDirectModelSwitch=true}label:{
                        Label("切换模型",systemImage:"chevron.up.chevron.down").font(.caption.weight(.semibold)).fixedSize()
                    }.accessibilityIdentifier("solar.direct.quickSwitch")
                }
                if let onTask{
                    Button{focus=false;onTask()}label:{
                        Label("执行任务",systemImage:"list.bullet.clipboard").font(.caption.weight(.semibold)).fixedSize()
                    }.accessibilityIdentifier("xt.chat.task")
                }
            }.padding(.horizontal,20).padding(.bottom,4).disabled(model.sending)
            if searching{
                HStack{
                    Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
                    TextField("搜索对话",text:$search).focused($focus)
                    Button("取消"){search="";searching=false;focus=false}.font(.subheadline)
                }.padding(14).background(.thinMaterial,in:Capsule()).padding(.horizontal,20).padding(.vertical,8)
            }
            if groups.isEmpty{
                Spacer();Text(search.isEmpty ? "没有对话":"没有找到相关对话").foregroundStyle(.secondary).font(.subheadline.weight(.medium)).padding(.top,12)
                if !model.configured && search.isEmpty{Button("连接设置"){model.showConnection=true}.font(.subheadline).padding(.top,10).accessibilityIdentifier("solar.connection.open")}
                Spacer()
            }else{
                historyList
            }
            HStack{
                RoundButton(icon:"magnifyingglass",label:"搜索"){searching=true;focus=true}
                Spacer()
            }.padding(.horizontal,26).padding(.top,10).padding(.bottom,5)
        }
        .task(id:projectionKey){await project(projectionKey)}
        .confirmationDialog("清空所有本机对话？",isPresented:$showClear,titleVisibility:.visible){
            Button("清空全部",role:.destructive){Task{await model.clear()}}
        }message:{Text("本机的问题和回答将删除；服务器不会收到删除请求。")}
        .confirmationDialog("移除本机连接？",isPresented:$showUnlink,titleVisibility:.visible){
            Button("移除",role:.destructive){model.unlink()}
        }message:{Text(model.connectionMode == .direct ? "只移除当前选中的本机 API 配置，其他供应商与历史保留，不撤销 API Key。":"只移除本机 APP 访问密钥，不修改服务器。")}
        .confirmationDialog("删除这条对话？",isPresented:Binding(get:{deleting != nil},set:{if !$0{deleting=nil}}),titleVisibility:.visible){
            Button("删除",role:.destructive){if let value=deleting{Task{await model.delete(value.id)}};deleting=nil}
        }
    }
    private var header:some View{
        HStack{
            if let onSidebar{
                RoundButton(icon:"sidebar.left",label:"打开侧栏"){focus=false;onSidebar()}
                    .accessibilityIdentifier("xt.sidebar.open")
            }else{Color.clear.frame(width:56,height:56)}
            Spacer();Text("对话").font(.system(size:24,weight:.semibold));Spacer()
            Menu{
                Button(sortNewest ? "改为最早在前":"改为最新在前",systemImage:"arrow.up.arrow.down"){sortNewest.toggle()}
                Toggle("自动朗读回复",isOn:$model.autoRead)
                Button("朗读声音",systemImage:"waveform"){model.openSpeechSettings()}.accessibilityIdentifier("solar.voice.settings")
                Button("版本更新",systemImage:"arrow.down.app"){model.showAppUpdate=true}.accessibilityIdentifier("solar.update.settings")
                Button("连接设置",systemImage:"key"){model.showConnection=true}
                Button(model.connectionMode == .direct ? "移除当前 API 配置":"移除本机连接",systemImage:"key.horizontal",role:.destructive){showUnlink=true}
                Button("清空历史",systemImage:"trash",role:.destructive){showClear=true}
            }label:{Image(systemName:"line.3.horizontal.decrease").font(.system(size:22,weight:.medium)).frame(width:56,height:56).solarSurface(Circle())}
            .accessibilityLabel("对话选项")
        }.padding(.horizontal,18).padding(.vertical,8).overlay(alignment:.bottom){Divider().opacity(0.45)}
    }
    private var historyList:some View{
        List{
            ForEach(groups){group in
                Section{
                    ForEach(group.items){d in
                        Button{if let onOpen{onOpen(d.id)}else{model.open(d.id)}}label:{
                            VStack(alignment:.leading,spacing:8){
                                Text(d.title).font(.system(.title3,design:.default,weight:.semibold)).foregroundStyle(.primary).lineLimit(1)
                                Text(d.summary).font(.body).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.leading)
                            }.frame(maxWidth:.infinity,alignment:.leading)
                                .contentShape(Rectangle())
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
    let reader:Reader
    @ObservedObject var dictation:Dictation
    var onBack:(()->Void)?=nil
    var onSidebar:(()->Void)?=nil
    var onTask:(()->Void)?=nil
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
    @Environment(\.colorScheme) private var scheme
    var body:some View{
        let presented=model.presentedDialogue
        VStack(spacing:0){
            header
            if let onTask{
                Button{focus=false;onTask()}label:{Label("执行任务",systemImage:"list.bullet.clipboard").font(.caption.weight(.semibold))}
                    .accessibilityIdentifier("xt.chat.task").disabled(model.sending)
            }
            if let dialogue=presented,!dialogue.turns.isEmpty{
                ChatTimeline(dialogue:dialogue,revision:model.timelineRevision,pendingID:model.pendingTurnID,
                    preparingID:model.sendPresentation?.stage == .preparing ? model.sendPresentation?.turn.id:nil,
                    savingID:model.sendPresentation?.stage == .saving ? model.sendPresentation?.turn.id:nil,
                    reader:reader,dictation:dictation).equatable()
            }
            else{emptyChat}
            if !model.configured{Button(model.connectionHint ?? "尚未连接 · 点击设置"){focus=false;model.showConnection=true}.font(.caption).foregroundStyle(.secondary).padding(.bottom,6)}
            if let a=model.attachment{attachmentChip(a)}
            if let error=dictation.error{Text(error).font(.caption2).foregroundStyle(.secondary)}
            if let contextNotice=model.contextNotice { Text(contextNotice).font(.caption).foregroundStyle(.secondary).padding(.horizontal,20) }
            if model.unsavedCurrentReply != nil {
                HStack {
                    Text("回答尚未保存，请先复制或重试保存。").font(.caption).foregroundStyle(.orange)
                    Button("重试保存"){Task{await model.retrySaveCurrentReply()}}.font(.caption.weight(.semibold)).disabled(model.sending)
                }.padding(.horizontal,20)
            }
            composer
        }
        #if DEBUG
        .overlay(alignment:.topLeading){if NativePerfProbe.enabled {NativePerfDiagnostics()}}
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardWillHideNotification)){_ in if NativePerfProbe.enabled{NativePerfProbe.shared.mark("keyboardWillHide")}}
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardDidHideNotification)){_ in if NativePerfProbe.enabled{NativePerfProbe.shared.mark("keyboardDidHide")}}
        #endif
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
        .fileImporter(isPresented:$showFiles,allowedContentTypes:model.connectionMode == .direct ? [.image]:[.image,.pdf,.audio,.movie],allowsMultipleSelection:false){result in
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
        }message:{Text(model.connectionMode == .direct ? "附件将直接发送至当前选中的 API 模型。请确认不含个人或机密数据，此请求可能产生供应商费用。":"单个附件只发送给服务器选定的媒体模型（自动匹配兼容模型）。请确认不含个人或机密数据；已授权的上游服务可能计费。")}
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
                Text("今天想聊什么？").font(.system(.title2,design:.default,weight:.semibold))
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
        HStack(spacing:7){
            Button{
                focus=false
                if let onSidebar{onSidebar()}else if let onBack{onBack()}else{model.home()}
            }label:{
                Image(systemName:onSidebar == nil ? "chevron.left":"line.3.horizontal")
                    .font(.system(size:19,weight:.medium)).frame(width:44,height:44).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(model.sending)
                .accessibilityLabel(onSidebar == nil ? "返回对话":"打开侧栏")
                .accessibilityIdentifier(onSidebar == nil ? "xt.chat.back":"xt.sidebar.open")
            HStack(spacing:0){
                Button{focus=false;model.showConnection=true}label:{
                    HStack(spacing:5){
                        Circle().fill(model.configured ? Color.green:Color.secondary).frame(width:6,height:6).accessibilityHidden(true)
                        Text(model.serviceLabel).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                        if model.connectionMode != .direct {Image(systemName:"chevron.down").font(.caption2)}
                    }.padding(.horizontal,10).frame(minHeight:44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(model.serviceLabel).accessibilityIdentifier("solar.chat.connection")
                if model.connectionMode == .direct{
                    Button{focus=false;model.showDirectModelSwitch=true}label:{
                        Image(systemName:"chevron.up.chevron.down").font(.caption.weight(.semibold)).frame(width:44,height:44).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel("切换模型").accessibilityIdentifier("solar.direct.quickSwitch")
                }
            }.frame(maxWidth:254).background(XTVisual.raised(scheme),in:Capsule())
                .overlay(Capsule().strokeBorder(XTVisual.border(scheme),lineWidth:0.65))
                .frame(maxWidth:.infinity)
                .disabled(model.sending)
            if model.current != nil{
                Menu{
                    Toggle("自动朗读",isOn:$model.autoRead)
                    Button("朗读声音",systemImage:"waveform"){model.openSpeechSettings()}.accessibilityIdentifier("solar.voice.settings")
                    Button("删除会话",systemImage:"trash",role:.destructive){showDelete=true}
                }label:{Image(systemName:"ellipsis").font(.system(size:19,weight:.semibold)).frame(width:44,height:44).contentShape(Rectangle())}
                .disabled(model.sending).accessibilityLabel("会话选项")
            }else{Color.clear.frame(width:44,height:44).accessibilityHidden(true)}
        }.padding(.horizontal,16).padding(.vertical,6)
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
            }label:{Image(systemName:"plus").font(.system(size:20,weight:.medium)).frame(width:48,height:48)
                .background(XTVisual.raised(scheme),in:Circle()).overlay(Circle().strokeBorder(XTVisual.border(scheme),lineWidth:0.7))}
            .disabled(model.sending || !model.allowsAttachments).accessibilityLabel("添加附件")
            TextField("问问星语",text:$model.draft,axis:.vertical)
                .lineLimit(1...5).padding(.horizontal,15).padding(.vertical,12).frame(minHeight:48)
                .background(XTVisual.surface(scheme),in:RoundedRectangle(cornerRadius:24))
                .overlay(RoundedRectangle(cornerRadius:24).strokeBorder(XTVisual.border(scheme),lineWidth:0.8))
                // Keep keyboard and draft responsive while an answer is pending.
                // The send action is still replaced by Stop and the model rejects
                // parallel sends; typing never dispatches a second request.
                .focused($focus).accessibilityIdentifier("solar.chat.input")
                #if DEBUG
                .background { if NativePerfProbe.enabled && model.sending && model.draft.isEmpty { NativePerfFrameProbe(stage:"composerFrame") } }
                #endif
            if model.sending{RoundButton(icon:"stop.fill",label:"停止等待",emphasized:true){model.stop()}}
            else if (model.draftHasQuestion || model.attachment != nil) && !dictation.recording{
                RoundButton(icon:"arrow.up",label:"发送",emphasized:true){
                    if !model.configured{focus=false;model.showConnection=true}
                    else if let a=model.attachment{consentID=a.id;showMediaConsent=true}else{
                        #if DEBUG
                        if NativePerfProbe.enabled { NativePerfProbe.shared.start() }
                        #endif
                        // A regular text send clears the draft immediately without
                        // synchronously dismissing the system keyboard. The user
                        // can draft the next turn or swipe the keyboard away.
                        model.send()
                    }
                }
            }else{
                RoundButton(icon:dictation.recording ? "stop.fill":"mic.fill",label:dictation.recording ? "停止听写":"语音输入"){
                    toggleDictation()
                }
            }
        }.padding(.horizontal,16).padding(.vertical,8)
    }
}
