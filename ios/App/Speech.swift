import AVFoundation
import Speech
import SwiftUI

private extension AVSpeechSynthesisVoice {
    var solarQuality:Int{
        if #available(iOS 16.0,*),quality == .premium{return 2}
        return quality == .enhanced ? 1:0
    }
    var solarFemale:Bool{
        if #available(iOS 13.0,*){return gender == .female}
        return false
    }
    var solarGenderLabel:String{
        if #available(iOS 13.0,*){
            switch gender{case .female:return "女声";case .male:return "男声";default:return "系统音色"}
        }
        return "系统音色"
    }
    var solarQualityLabel:String{
        switch solarQuality{case 2:return "高级";case 1:return "增强";default:return "默认"}
    }
    var solarCandidate:SpeechVoiceCandidate{
        SpeechVoiceCandidate(identifier:identifier,language:language,quality:solarQuality,female:solarFemale)
    }
}
struct VoiceChoice:Identifiable,Equatable{
    let id:String
    let name:String
    let language:String
    let quality:String
    let gender:String
}
@MainActor final class Reader: NSObject,ObservableObject,AVSpeechSynthesizerDelegate {
    @Published private(set) var activeID:UUID?
    @Published private(set) var paused=false
    @Published private(set) var chineseChoices:[VoiceChoice]=[]
    @Published private(set) var preferredVoiceID=UserDefaults.standard.string(forKey:"solar.reader.voiceID") ?? ""
    @Published private(set) var automaticVoiceLabel="系统默认中文声音"
    @Published private(set) var hasEnhancedChinese=false
    @Published private(set) var offlineNote:String?
    @Published private(set) var offlineNoteID:UUID?
    @Published private(set) var isPreparingOffline=false
    @Published private(set) var offlinePhase="正在本机生成语音…"
    @Published private(set) var isLivePreview=false
    #if DEBUG
    @Published private(set) var debugVoiceSamples=0
    @Published private(set) var debugVoicePack=""
    @Published private(set) var debugVoiceFirstPCMSeconds:Double=0
    @Published private(set) var debugVoiceContinuousFrames=0
    @Published private(set) var debugVoiceReadySeconds:Double=0
    @Published private(set) var debugVoicePairedGroups=0
    #endif
    var testPCMValue:String{
        #if DEBUG
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_VOICE_SMOKE"]=="1",debugVoiceSamples>0,debugVoiceContinuousFrames>=debugVoiceSamples{return "PCM "+debugVoicePack+" "+String(debugVoiceSamples)+" · 连贯 "+String(debugVoiceContinuousFrames)+" · 分组 "+String(debugVoicePairedGroups)+String(format:" · 就绪 %.2fs · 首段 %.2fs",debugVoiceReadySeconds,debugVoiceFirstPCMSeconds)}
        #endif
        return ""
    }
    let packs=OfflineVoiceStore()
    private let engine=AVSpeechSynthesizer()
    private var offlineTask:Task<Void,Never>?
    private var demoTask:Task<Void,Never>?
    private var prewarmTask:Task<Void,Never>?
    private var player:AVAudioPlayer?
    private var generation=UUID()
    private var isOfflinePlayback=false
    private var playback=SpeechPlaybackTracker<ObjectIdentifier>()
    private let previewID=UUID()
    var isPreviewing:Bool{activeID==previewID}
    override init(){super.init();engine.delegate=self}
    func refreshVoices(){
        let voices=AVSpeechSynthesisVoice.speechVoices().filter{SpeechPlanner.baseLanguage($0.language)=="zh"}
        let ordered=voices.sorted{
            if $0.solarFemale != $1.solarFemale{return $0.solarFemale}
            if $0.solarQuality != $1.solarQuality{return $0.solarQuality>$1.solarQuality}
            if $0.language != $1.language{return $0.language<$1.language}
            return $0.name<$1.name
        }
        chineseChoices=ordered.map{VoiceChoice(id:$0.identifier,name:$0.name,language:$0.language,quality:$0.solarQualityLabel,gender:$0.solarGenderLabel)}
        hasEnhancedChinese=voices.contains{$0.solarQuality>0 && $0.solarFemale}
        if let id=SpeechPlanner.chooseVoice(voices.map{$0.solarCandidate},language:"zh-CN"),let voice=voices.first(where:{$0.identifier==id}){
            automaticVoiceLabel=voice.name+" · "+voice.solarQualityLabel
        }else{automaticVoiceLabel="系统默认中文声音"}
        // A downloaded voice can be removed in iOS. Keep the stored choice
        // until explicitly changed, but gracefully use automatic selection.
    }
    func chooseVoice(_ id:String){
        stop()
        guard id.isEmpty || chineseChoices.contains(where:{$0.id==id}) else{return}
        prewarmTask?.cancel();prewarmTask=nil
        packs.choose(nil)
        preferredVoiceID=id
        if id.isEmpty{UserDefaults.standard.removeObject(forKey:"solar.reader.voiceID")}
        else{UserDefaults.standard.set(id,forKey:"solar.reader.voiceID")}
    }
    func selectOffline(_ pack:OfflineVoicePack){
        stop();prewarmTask?.cancel();packs.choose(pack);offlineNote=nil
        guard packs.selected==pack,packs.state(pack) == .ready else{return}
        let spec=pack.manifest
        prewarmTask=Task.detached(priority:.utility){
            guard let root=try? VoicePackDisk.root() else{return}
            _ = try? await VoicePackIntegrityCache.shared.prepare(spec,root:root)
        }
    }
    func setTaiwanFast(_ fast:Bool){stop();packs.chooseTaiwanFast(fast)}
    var hasOfflinePreview:Bool{
        guard let p=packs.selected else{return false}
        return packs.state(p) == .ready
    }
    func reduceMemoryPressure(){
        prewarmTask?.cancel();prewarmTask=nil
        guard isOfflinePlayback else{return}
        let id=activeID;stop()
        offlineNote="设备内存紧张，已停止本机朗读。";offlineNoteID=id
    }
    func deleteOffline(_ pack:OfflineVoicePack){
        stop()
        guard packs.beginRemoval(pack) else{return}
        let pending=offlineTask,prewarm=prewarmTask
        prewarm?.cancel();prewarmTask=nil
        Task{[weak self] in
            _ = await pending?.value;_ = await prewarm?.value
            self?.packs.remove(pack)
        }
    }
    func preview(){
        if isPreviewing && !isLivePreview{stop();return}
        guard let pack=packs.selected,hasOfflinePreview else{
            speak(text:"你好！我是 Solar。今天，我们一起探索新的想法。",id:previewID);return
        }
        stop()
        offlineNote=nil;offlineNoteID=nil
        #if DEBUG
        debugVoiceSamples=0;debugVoicePack="";debugVoiceFirstPCMSeconds=0;debugVoiceContinuousFrames=0;debugVoiceReadySeconds=0;debugVoicePairedGroups=0
        #endif
        do{
            // Exact prior approved synthesized sample. This is explicitly
            // labelled an example, never used for arbitrary chat playback.
            guard let url=Bundle.main.url(forResource:pack.rawValue,withExtension:"wav",subdirectory:"VoiceSamples") else{throw VoicePackError.engine}
            let demo=try AVAudioPlayer(contentsOf:url)
            demo.prepareToPlay();activeID=previewID;isOfflinePlayback=true;player=demo
            activateAudio()
            guard demo.play() else{throw VoicePackError.engine}
            let id=generation
            demoTask=Task{[weak self] in
                while demo.isPlaying{
                    try? await Task.sleep(nanoseconds:50_000_000)
                    guard let self,self.generation==id,!Task.isCancelled else{return}
                }
                guard let self,self.generation==id,!Task.isCancelled else{return}
                self.releasePlayback()
            }
        }catch{
            stop();offlineNote="音色示例暂不可播放，可选择实际生成测试。"
        }
    }
    func previewLive(){
        if isPreviewing && isLivePreview{stop();return}
        speak(text:packs.selected == .taiwan ? "哈囉，很高興見到你呀！今天想聊些什麼呢？":"你好，很高兴见到你。下个星期，我们一起去图书馆，看看新的资料，再慢慢聊聊今天的发现。",id:previewID)
        isLivePreview=activeID==previewID
    }
    func read(_ turn:Turn){
        guard let text=turn.reply,!text.isEmpty else{return}
        if activeID==turn.id{
            if isOfflinePlayback{
                paused.toggle()
                if paused{player?.pause()}else{player?.play()}
            }else if paused{if engine.continueSpeaking(){paused=false}}
            else if engine.pauseSpeaking(at:.word){paused=true}
            return
        }
        speak(text:text,id:turn.id)
    }
    private func speak(text:String,id:UUID){
        let locale=SpeechPlanner.language(SpeechPlanner.cleaned(text,language:"en-US"))
        let spoken=SpeechPlanner.cleaned(text,language:locale)
        let segments=SpeechPlanner.segments(spoken)
        guard !segments.isEmpty else{return}
        stop()
        offlineNote=nil;offlineNoteID=nil
        #if DEBUG
        debugVoiceSamples=0;debugVoicePack="";debugVoiceFirstPCMSeconds=0;debugVoiceContinuousFrames=0;debugVoiceReadySeconds=0;debugVoicePairedGroups=0
        #endif
        if let pack=packs.selected{
            let parts=VoicePackPolicy.continuousChunks(spoken,pack:pack)
            if packs.state(pack) == .ready && !parts.isEmpty{
                activeID=id;paused=false;isPreparingOffline=true;isOfflinePlayback=true
                offlinePhase="正在校验离线音色…"
                let runID=generation,previous=offlineTask,fast=packs.fastTaiwan
                let started=ProcessInfo.processInfo.systemUptime
                offlineTask=Task{[weak self] in
                    _ = await previous?.value
                    guard let self,self.generation==runID,!Task.isCancelled else{return}
                    await self.runOffline(pack,parts:parts,locale:locale,id:id,runID:runID,fast:fast,started:started)
                }
                return
            }
            offlineNote="所选离线语音包尚未安装，使用系统声音。";offlineNoteID=id
        }
        speakSystem(segments,locale:locale,id:id)
    }
    private func activateAudio(){
        let session=AVAudioSession.sharedInstance()
        try? session.setCategory(.playback,mode:.spokenAudio,options:[.duckOthers])
        try? session.setActive(true)
    }
    private func speakSystem(_ segments:[SpeechSegment],locale:String,id:UUID){
        let voices=AVSpeechSynthesisVoice.speechVoices()
        let preferred=SpeechPlanner.baseLanguage(locale)=="zh" && !preferredVoiceID.isEmpty ? preferredVoiceID:nil
        let choice=SpeechPlanner.chooseVoice(voices.map{$0.solarCandidate},language:locale,preferred:preferred)
        let voice=choice.flatMap{AVSpeechSynthesisVoice(identifier:$0)} ?? AVSpeechSynthesisVoice(language:locale)
        let utterances=segments.map{part->AVSpeechUtterance in
            let speech=AVSpeechUtterance(string:part.text)
            speech.voice=voice
            speech.rate=AVSpeechUtteranceDefaultSpeechRate * (SpeechPlanner.baseLanguage(locale)=="zh" ? 0.92:0.95)
            speech.pitchMultiplier=1.0
            speech.preUtteranceDelay=0
            speech.postUtteranceDelay=part.pauseAfter
            return speech
        }
        activeID=id;paused=false
        playback.begin(utterances.map{ObjectIdentifier($0)})
        activateAudio()
        for utterance in utterances{engine.speak(utterance)}
    }
    private func runOffline(_ pack:OfflineVoicePack,parts:[SpeechSegment],locale:String,id:UUID,runID:UUID,fast:Bool,started:Double)async{
        var kokoro:KokoroVoiceEngine?
        var pending:Task<[OfflineAudioBuffer],Error>?
        var beganPlayback=false
        do{
            let spec=pack.manifest
            let dir=try await VoicePackIntegrityCache.shared.prepare(spec,root:VoicePackDisk.root())
            try Task.checkCancellation()
            if pack == .mandarin{kokoro=KokoroVoiceEngine(directory:dir)}
            let threads=OfflineSynthesis.preferredThreads()
            var continuous=try ContinuousOfflinePCM(sampleRate:Int(pack.sampleRate))
            // First fragment always runs alone: its PCM timing is measured
            // independently. Subsequent Taiwan clauses share only one loaded
            // graph per inference phase, at most two clauses at a time.
            var index=0
            while index<parts.count{
                try Task.checkCancellation()
                guard generation==runID else{throw CancellationError()}
                isPreparingOffline=true
                offlinePhase="正在完整合成语音（\(index+1)/\(parts.count)）…"
                let group=VoicePackPolicy.synthesisGroup(start:index,count:parts.count,canGroup:pack == .taiwan && OfflineSynthesis.canGroupTaiwan())
                let task=OfflineSynthesis.buffers(pack:pack,directory:dir,texts:group.map{parts[$0].text},kokoro:kokoro,threads:threads,fast:fast)
                pending=task
                let rendered=try await withTaskCancellationHandler(operation:{try await task.value},onCancel:{task.cancel()})
                pending=nil
                try Task.checkCancellation()
                guard generation==runID else{throw CancellationError()}
                guard rendered.count==group.count else{throw VoicePackError.engine}
                #if DEBUG
                if group.count==2{debugVoicePairedGroups+=1}
                #endif
                for (position,buffer) in zip(group,rendered){
                    try Task.checkCancellation()
                    try continuous.append(buffer.pcm,frames:buffer.frames,pauseAfter:position+1<parts.count ? parts[position].pauseAfter:0)
                    #if DEBUG
                    if position==0{
                        debugVoiceSamples=buffer.frames;debugVoicePack=pack.rawValue
                        debugVoiceFirstPCMSeconds=ProcessInfo.processInfo.systemUptime-started
                    }
                    #endif
                }
                index=group.upperBound
            }
            if let engine=kokoro{await engine.close();kokoro=nil}
            try Task.checkCancellation()
            guard generation==runID else{throw CancellationError()}
            let combined=try continuous.finish()
            let next=try AVAudioPlayer(data:combined)
            next.prepareToPlay()
            player=next
            isPreparingOffline=false
            while paused{try await Task.sleep(nanoseconds:50_000_000)}
            try Task.checkCancellation()
            activateAudio()
            guard generation==runID,next.play() else{throw VoicePackError.engine}
            beganPlayback=true
            #if DEBUG
            debugVoiceContinuousFrames=continuous.frames
            debugVoiceReadySeconds=ProcessInfo.processInfo.systemUptime-started
            #endif
            while next.isPlaying || paused{
                try await Task.sleep(nanoseconds:50_000_000)
                guard generation==runID else{throw CancellationError()}
            }
            guard next.currentTime==0 || next.currentTime>=max(0,next.duration-0.12) else{throw CancellationError()}
            guard generation==runID,!Task.isCancelled else{return}
            releasePlayback()
        }catch{
            if let pending{pending.cancel();_ = await pending.result}
            if let kokoro{await kokoro.close()}
            guard generation==runID,!Task.isCancelled else{return}
            if error is CancellationError{releasePlayback();return}
            player?.stop();player=nil;isPreparingOffline=false;isOfflinePlayback=false
            offlineNote=((error as? LocalizedError)?.errorDescription ?? "离线语音暂不可用。")+(beganPlayback ? " 已停止，未重复朗读。":" 已切换至系统声音。");offlineNoteID=id
            if beganPlayback{releasePlayback()}else{speakSystem(parts,locale:locale,id:id)}
        }
    }
    private func releasePlayback(){
        activeID=nil;paused=false;isPreparingOffline=false;isOfflinePlayback=false;isLivePreview=false;player=nil;playback.stop()
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    }
    func stop(){
        let owned=activeID != nil || engine.isSpeaking
        // Clear identifiers before cancelling; stale callbacks from older
        // speech must never stop a newer reply or deactivate dictation.
        generation=UUID();offlineTask?.cancel();demoTask?.cancel();demoTask=nil;player?.stop();player=nil;isPreparingOffline=false;isOfflinePlayback=false;isLivePreview=false
        activeID=nil;paused=false;playback.stop()
        engine.stopSpeaking(at:.immediate)
        if owned{try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,didFinish utterance:AVSpeechUtterance){
        let id=ObjectIdentifier(utterance)
        Task{@MainActor [weak self] in
            guard let self,self.playback.finished(id) else{return}
            self.releasePlayback()
        }
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,didCancel utterance:AVSpeechUtterance){
        let id=ObjectIdentifier(utterance)
        Task{@MainActor [weak self] in
            guard let self,self.playback.cancelled(id) else{return}
            self.engine.stopSpeaking(at:.immediate)
            self.releasePlayback()
        }
    }
}
@MainActor struct VoiceSettingsView:View{
    @ObservedObject var reader:Reader
    @ObservedObject private var packs:OfflineVoiceStore
    @Environment(\.dismiss) private var dismiss
    @State private var downloadConfirmation:OfflineVoicePack?
    @State private var deleteConfirmation:OfflineVoicePack?
    init(reader:Reader){self.reader=reader;self.packs=reader.packs}
    private var unavailable:Bool{
        !reader.preferredVoiceID.isEmpty && !reader.chineseChoices.contains(where:{$0.id==reader.preferredVoiceID})
    }
    var body:some View{
        NavigationStack{
            Form{
                previewSection
                packsSection
                systemSection
            }
            .navigationTitle("朗读声音")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){if reader.isPreviewing{reader.stop()};dismiss()}}}
            .onAppear{reader.refreshVoices();packs.refresh()}
            .onDisappear{if reader.isPreviewing{reader.stop()}}
            .alert("下载离线音色？",isPresented:Binding(get:{downloadConfirmation != nil},set:{if !$0{downloadConfirmation=nil}})){
                Button("取消",role:.cancel){downloadConfirmation=nil}
                Button("下载"){if let pack=downloadConfirmation{packs.download(pack)};downloadConfirmation=nil}
            }message:{
                if let pack=downloadConfirmation{Text(pack.title+" · "+ByteCountFormatter.string(fromByteCount:pack.manifest.bytes,countStyle:.file)+"。从 Hugging Face 下载固定模型数据，逐文件校验 SHA-256。不消耗 API 额度，可能使用流量。")}
            }
            .alert("删除此离线语音包？",isPresented:Binding(get:{deleteConfirmation != nil},set:{if !$0{deleteConfirmation=nil}})){
                Button("取消",role:.cancel){deleteConfirmation=nil}
                Button("删除",role:.destructive){if let pack=deleteConfirmation{reader.deleteOffline(pack)};deleteConfirmation=nil}
            }message:{Text("仅删除语音模型，不删除聊天记录、连接或系统音色。")}
        }
    }
    private var previewSection:some View{
                Section{
                    Button{
                        reader.preview()
                    }label:{
                        Label(reader.isPreviewing && !reader.isLivePreview ? "停止试听":(reader.hasOfflinePreview ? "试听音色（即时示例）":"试听音色"),systemImage:reader.isPreviewing && !reader.isLivePreview ? "stop.fill":"speaker.wave.2")
                            .frame(maxWidth:.infinity)
                    }.accessibilityIdentifier("solar.voice.preview")
                    if reader.hasOfflinePreview{
                        Button{reader.previewLive()}label:{
                            Label(reader.isPreviewing && reader.isLivePreview ? "停止生成测试":"实际生成测试",systemImage:reader.isPreviewing && reader.isLivePreview ? "stop.fill":"waveform")
                                .frame(maxWidth:.infinity)
                        }.accessibilityIdentifier("solar.voice.livePreview").accessibilityValue(reader.testPCMValue)
                    }
                }footer:{
                    if reader.isPreparingOffline{Text(reader.offlinePhase)}
                    #if DEBUG
                    if !reader.testPCMValue.isEmpty{
                        Text(reader.testPCMValue).accessibilityIdentifier("solar.voice.smoke."+reader.debugVoicePack)
                    }
                    #endif
                    if let note=reader.offlineNote{Text(note).accessibilityIdentifier("solar.voice.offline.note")}
                    if reader.hasOfflinePreview{Text("即时示例是同款离线模型高质量合成的固定短句，仅用于听音色。速度模式效果请使用实际生成测试；聊天在本机完整合成后连续播放，长回答等待会更久，不使用 API 额度。")}
                    else{Text("试听与回答朗读均由本机完成，不使用 API 额度。")}
                }
    }
    private var packsSection:some View{
                Section{
                    ForEach(OfflineVoicePack.allCases){pack in
                        packRow(pack)
                    }
                    if packs.selected == .taiwan && packs.state(.taiwan) == .ready{
                        Toggle("速度优先",isOn:Binding(get:{packs.fastTaiwan},set:{reader.setTaiwanFast($0)}))
                            .accessibilityIdentifier("solar.voice.taiwanFast")
                        Text(packs.fastTaiwan ? "使用5步流匹配，同一台湾女声，细节可能略有变化。":"高质量 · 10步流匹配（默认）").font(.caption).foregroundStyle(.secondary)
                    }
                }header:{Text("可选离线语音包")}
                footer:{Text("仅主动下载模型数据，下载后完全离线。模型较大，建议 Wi-Fi；首次生成可能等待。仅选择已下载的音色才使用。无法生成的部分使用系统语音，不上传对话。")}
    }
    private var systemSection:some View{
                Section{
                    Button{
                        reader.chooseVoice("")
                    }label:{
                        HStack{
                            VStack(alignment:.leading,spacing:4){
                                Text("自动优选（推荐）").foregroundStyle(.primary)
                                Text(reader.automaticVoiceLabel).font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if packs.selected==nil && (reader.preferredVoiceID.isEmpty || unavailable){Image(systemName:"checkmark").foregroundStyle(.indigo)}
                        }
                    }.accessibilityIdentifier("solar.voice.automatic")
                    ForEach(reader.chineseChoices){choice in
                        Button{reader.chooseVoice(choice.id)}label:{
                            HStack{
                                VStack(alignment:.leading,spacing:4){
                                    Text(choice.name).foregroundStyle(.primary)
                                    Text(choice.language+" · "+choice.gender+" · "+choice.quality).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if packs.selected==nil && reader.preferredVoiceID==choice.id{Image(systemName:"checkmark").foregroundStyle(.indigo)}
                            }
                        }.accessibilityIdentifier("solar.voice.choice."+choice.id)
                    }
                }header:{Text("本机中文音色")}
                footer:{
                    if unavailable{Text("以前选的音色已不可用，当前自动选择。")}
                    if !reader.hasEnhancedChinese{Text("当前未检测到增强或高级中文女声。可到 iOS 设置 → 辅助功能中的朗读/语音设置，下载更高品质音色，再返回选择。系统下载可能使用网络，本 App 不自动下载。")}
                    else{Text("自动优先高级、增强中文女声。如选择其他语言内容，将使用相应语言的可用音色。")}
                }
    }
    private func packRow(_ pack:OfflineVoicePack)->some View{
                        VStack(alignment:.leading,spacing:9){
                            HStack{
                                Button{reader.selectOffline(pack)}label:{
                                    VStack(alignment:.leading,spacing:4){
                                        Text(pack.title).foregroundStyle(.primary)
                                        Text(pack.source+" · "+ByteCountFormatter.string(fromByteCount:pack.manifest.bytes,countStyle:.file)).font(.caption).foregroundStyle(.secondary)
                                    }
                                }.buttonStyle(.plain).disabled(packs.state(pack) != .ready).accessibilityIdentifier("solar.voice.pack.select."+pack.rawValue)
                                Spacer()
                                if packs.selected==pack && packs.state(pack) == .ready{Image(systemName:"checkmark").foregroundStyle(.indigo)}
                                switch packs.state(pack){
                                case .ready:
                                    Button("删除",systemImage:"trash",role:.destructive){deleteConfirmation=pack}.labelStyle(.iconOnly).buttonStyle(.borderless).disabled(packs.busy).accessibilityIdentifier("solar.voice.pack.delete."+pack.rawValue)
                                case .downloading:
                                    Button("取消",systemImage:"xmark.circle"){packs.cancel()}.labelStyle(.iconOnly).buttonStyle(.borderless).accessibilityIdentifier("solar.voice.pack.cancel."+pack.rawValue)
                                default:
                                    Button("下载",systemImage:"arrow.down.circle"){downloadConfirmation=pack}.labelStyle(.iconOnly).buttonStyle(.borderless).disabled(packs.busy).accessibilityIdentifier("solar.voice.pack.download."+pack.rawValue)
                                }
                            }
                            switch packs.state(pack){
                            case .ready:Text("已下载 · 点击音色使用").font(.caption).foregroundStyle(.secondary)
                            case .downloading(let fraction):
                                ProgressView(value:fraction)
                                Text("下载及校验 "+String(Int(fraction*100))+"%").font(.caption).foregroundStyle(.secondary)
                            case .failed(let reason):Text(reason).font(.caption).foregroundStyle(.secondary)
                            case .missing:Text(packs.deleting==pack ? "正在删除…":"未下载").font(.caption).foregroundStyle(.secondary)
                            }
                        }
    }

}

@MainActor final class Dictation:ObservableObject{
    @Published private(set) var recording=false
    @Published private(set) var error:String?
    private let audio=AVAudioEngine()
    private var request:SFSpeechAudioBufferRecognitionRequest?
    private var recognition:SFSpeechRecognitionTask?
    private var tapInstalled=false
    private var generation=UUID()
    func begin(update:@escaping (String)->Void)async{
        guard !recording else{return}
        error=nil
        let id=UUID();generation=id
        let speech=await withCheckedContinuation{(c:CheckedContinuation<SFSpeechRecognizerAuthorizationStatus,Never>) in SFSpeechRecognizer.requestAuthorization{c.resume(returning:$0)}}
        guard id==generation else{return}
        guard speech == .authorized else{error="未授权语音识别，请在系统设置中开启。";return}
        let mic=await withCheckedContinuation{(c:CheckedContinuation<Bool,Never>) in AVAudioSession.sharedInstance().requestRecordPermission{c.resume(returning:$0)}}
        guard id==generation else{return}
        guard mic else{error="未授权麦克风。";return}
        guard let recognizer=SFSpeechRecognizer(locale:Locale(identifier:"zh-CN")),recognizer.isAvailable,recognizer.supportsOnDeviceRecognition else{error="此设备当前不支持中文离线识别，可使用系统键盘听写。";return}
        do{
            let session=AVAudioSession.sharedInstance()
            try session.setCategory(.record,mode:.measurement,options:[])
            try session.setActive(true)
            let r=SFSpeechAudioBufferRecognitionRequest();r.shouldReportPartialResults=true;r.requiresOnDeviceRecognition=true
            request=r
            let node=audio.inputNode,format=node.outputFormat(forBus:0)
            guard format.sampleRate>0,format.channelCount>0 else{throw DialogueError.rejected}
            node.installTap(onBus:0,bufferSize:1024,format:format){buffer,_ in r.append(buffer)}
            tapInstalled=true
            audio.prepare();try audio.start();recording=true
            recognition=recognizer.recognitionTask(with:r){[weak self] result,error in
                Task{@MainActor in
                    guard let self,self.generation==id else{return}
                    if let result{update(result.bestTranscription.formattedString)}
                    if result?.isFinal==true || error != nil{self.stop();if error != nil && result==nil{self.error="语音识别已停止，请检查系统权限。"}}
                }
            }
        }catch{stop();self.error="无法启动麦克风。"}
    }
    func stop(){
        let owned=recording || audio.isRunning || tapInstalled || request != nil
        generation=UUID()
        if audio.isRunning{audio.stop()}
        if tapInstalled{audio.inputNode.removeTap(onBus:0);tapInstalled=false}
        request?.endAudio();recognition?.cancel();recognition=nil;request=nil;recording=false
        if owned{try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)}
    }
}
