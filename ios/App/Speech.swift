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
// Keep the callback's utterance alive across the actor hop. This reference is
// read for identity only; the actual AVSpeechUtterance remains system-owned.
private struct SpeechUtteranceReference:@unchecked Sendable {
    let value:AVSpeechUtterance
}
/// Both modules use the same serial audio-session owner. AVAudioSession may
/// need to wait for system audio services; the UI must not wait synchronously
/// for session activation or release.
private enum NativeAudioSessions {
    static let shared=NativeAudioSessionGate(activate:{ mode in
        let session=AVAudioSession.sharedInstance()
        switch mode{
        case .playback:try session.setCategory(.playback,mode:.spokenAudio,options:[.duckOthers])
        case .recording:try session.setCategory(.record,mode:.measurement,options:[])
        }
        try session.setActive(true)
    },deactivate:{
        try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    })
}
@MainActor final class Reader: NSObject,ObservableObject,AVSpeechSynthesizerDelegate {
    @Published private(set) var activeID:UUID?
    @Published private(set) var paused=false
    @Published private(set) var chineseChoices:[VoiceChoice]=[]
    @Published private(set) var preferredVoiceID:String
    @Published private(set) var automaticVoiceLabel="系统默认中文声音"
    @Published private(set) var hasEnhancedChinese=false

    @Published private(set) var notice:String?
    @Published private(set) var noticeID:UUID?
    #if DEBUG
    @Published private(set) var debugSpeechStart:Double?
    @Published private(set) var debugSpeechFirstWord:Double?
    @Published private(set) var debugSpeechFinished=0
    @Published private(set) var debugSpeechTotal=0
    @Published private(set) var debugSpeechElapsed:Double?
    @Published private(set) var debugSpeechStopped=false
    @Published private(set) var debugSpeechInterrupted=false
    private var debugSpeechRequestedAt:Double=0
    #endif
    var testSpeechValue:String{
        #if DEBUG
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_VOICE_SMOKE"]=="1",debugSpeechTotal>0{
            let start=debugSpeechStart.map{String(format:"%.3f",$0)} ?? "pending"
            let word=debugSpeechFirstWord.map{String(format:"%.3f",$0)} ?? "pending"
            let elapsed=debugSpeechElapsed.map{String(format:"%.3f",$0)} ?? "pending"
            let status=debugSpeechInterrupted ? "interrupted":(debugSpeechStopped ? "stopped":(debugSpeechFinished==debugSpeechTotal ? "completed":"active"))
            return "SYSTEM start=\(start) word=\(word) finished=\(debugSpeechFinished)/\(debugSpeechTotal) elapsed=\(elapsed) status=\(status)"
        }
        #endif
        return ""
    }
    // One stable synthesizer per reader, warmed when voice settings are
    // opened or first requested. Destroying it on didFinish can make the
    // speech service reinitialize and stall accessibility/UI processing.
    private var engine:AVSpeechSynthesizer?
    private var audioOwner:UInt64?
    private var idleTask:Task<Void,Never>?
    private func ensureEngine(){
        guard engine==nil else{return}
        let created=AVSpeechSynthesizer()
        created.delegate=self
        engine=created
    }
    private var playback=SpeechPlaybackTracker<ObjectIdentifier>()
    private var queued:[ObjectIdentifier:AVSpeechUtterance]=[:]
    private var planTask:Task<Void,Never>?
    private var generation=UUID()
    private var speechQueue:[SpeechSegment]=[]
    private var nextSegment=0
    private var speechVoice:AVSpeechSynthesisVoice?
    private var speechRate:Float=AVSpeechUtteranceDefaultSpeechRate
    private let queueDepth=4

    private let previewID=UUID()
    var isPreviewing:Bool{activeID==previewID}
    override init(){
        preferredVoiceID=SystemVoicePreference.migrate(UserDefaults.standard)
        super.init()
    }
    func refreshVoices(){
        ensureEngine()
        let voices=AVSpeechSynthesisVoice.speechVoices().filter{SpeechPlanner.baseLanguage($0.language)=="zh"}
        let ordered=voices.sorted{
            if $0.solarFemale != $1.solarFemale{return $0.solarFemale}
            if $0.solarQuality != $1.solarQuality{return $0.solarQuality>$1.solarQuality}
            if $0.language != $1.language{return $0.language<$1.language}
            return $0.name<$1.name
        }
        let choices=ordered.map{VoiceChoice(id:$0.identifier,name:$0.name,language:$0.language,quality:$0.solarQualityLabel,gender:$0.solarGenderLabel)}
        if choices != chineseChoices{chineseChoices=choices}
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
        preferredVoiceID=id
        if id.isEmpty{UserDefaults.standard.removeObject(forKey:SystemVoicePreference.voiceKey)}
        else{UserDefaults.standard.set(id,forKey:SystemVoicePreference.voiceKey)}
    }

    func preview(){
        if isPreviewing{stop();return}
        // Retain the original actual preview text, now synthesized by the
        // selected iPhone system voice, never a fixed sample.
        speak(text:"哈囉，很高興見到你呀！今天想聊些什麼呢？",id:previewID)
    }
    func read(_ turn:Turn){
        guard let text=turn.reply,!text.isEmpty else{return}
        if activeID==turn.id{
            if planTask != nil{paused.toggle();return}
            if paused{
                if playback.pending.isEmpty{paused=false;fillSpeechQueue()}
                else if engine?.continueSpeaking()==true{paused=false}
            }else if engine?.pauseSpeaking(at:.word)==true{paused=true}
            return
        }
        speak(text:text,id:turn.id)
    }
    private func speak(text:String,id:UUID){
        stop();notice=nil;noticeID=nil
        ensureEngine()
        activeID=id;paused=false
        let runID=generation,requestedAt=ProcessInfo.processInfo.systemUptime
        // Long replies must not perform regex cleanup/segmentation on the UI
        // actor. Cancellation invalidates the result even inside a system regex.
        let worker=Task.detached(priority:.userInitiated){()->(String,[SpeechSegment]) in
            if Task.isCancelled{return ("zh-CN",[])}
            let cleaned=SpeechPlanner.cleaned(text,language:"en-US")
            let locale=SpeechPlanner.language(cleaned)
            if Task.isCancelled{return (locale,[])}
            let spoken=SpeechPlanner.baseLanguage(locale)=="zh" ? SpeechPlanner.cleaned(text,language:locale) : cleaned
            return (locale,SpeechPlanner.segments(spoken))
        }
        planTask=Task{[weak self] in
            let result=await withTaskCancellationHandler(operation:{await worker.value},onCancel:{worker.cancel()})
            guard let self,self.generation==runID,!Task.isCancelled else{return}
            guard !result.1.isEmpty else{self.releasePlayback();return}
            await self.speakSystem(result.1,locale:result.0,id:id,runID:runID,requestedAt:requestedAt)
        }
    }
    private func speakSystem(_ segments:[SpeechSegment],locale:String,id:UUID,runID:UUID,requestedAt:Double)async{
        let voices=AVSpeechSynthesisVoice.speechVoices()
        let preferred=SpeechPlanner.baseLanguage(locale)=="zh" && !preferredVoiceID.isEmpty ? preferredVoiceID:nil
        let choice=SpeechPlanner.chooseVoice(voices.map{$0.solarCandidate},language:locale,preferred:preferred)
        speechVoice=choice.flatMap{AVSpeechSynthesisVoice(identifier:$0)} ?? AVSpeechSynthesisVoice(language:locale)
        speechRate=AVSpeechUtteranceDefaultSpeechRate * (SpeechPlanner.baseLanguage(locale)=="zh" ? 0.92:0.95)
        speechQueue=segments;nextSegment=0
        #if DEBUG
        debugSpeechStart=nil;debugSpeechFirstWord=nil;debugSpeechElapsed=nil
        debugSpeechFinished=0;debugSpeechTotal=segments.count;debugSpeechStopped=false;debugSpeechInterrupted=false
        debugSpeechRequestedAt=requestedAt
        #endif
        let owner=NativeAudioSessions.shared.reserveOwner()
        audioOwner=owner
        do{
            try await NativeAudioSessions.shared.activate(owner:owner,mode:.playback)
        }catch{
            NativeAudioSessions.shared.release(owner:owner)
            guard generation==runID,!Task.isCancelled else{return}
            #if DEBUG
            debugSpeechInterrupted=true
            #endif
            releasePlayback()
            notice="本机系统朗读暂不可用，请稍后重试。";noticeID=id
            return
        }
        guard generation==runID,!Task.isCancelled,audioOwner==owner else{
            NativeAudioSessions.shared.release(owner:owner)
            return
        }
        planTask=nil
        fillSpeechQueue()
        monitorNativeIdle(runID:runID)
    }
    private func monitorNativeIdle(runID:UUID){
        idleTask?.cancel()
        idleTask=Task{[weak self] in
            var detector=SpeechQueueIdleDetector()
            while !Task.isCancelled{
                do{try await Task.sleep(nanoseconds:750_000_000)}catch{return}
                guard let self,self.generation==runID,let active=self.activeID,let engine=self.engine else{return}
                // Do not stop a valid long answer, paused voice or engine
                // that still reports queued playback. An idle native queue
                // with unacknowledged utterances is an error, never success.
                if detector.observe(now:ProcessInfo.processInfo.systemUptime,speaking:engine.isSpeaking,
                    enginePaused:engine.isPaused,userPaused:self.paused,pending:self.playback.pending.count){
                    #if DEBUG
                    self.debugSpeechInterrupted=true
                    #endif
                    self.generation=UUID()
                    self.releasePlayback()
                    self.notice="系统朗读已停止，但未确认全部片段完成，可手动再次朗读。";self.noticeID=active
                    return
                }
            }
        }
    }
    /// Native queue always has look-ahead, but does not create thousands of
    /// AVSpeechUtterance objects at once for a very long answer.
    private func fillSpeechQueue(){
        guard !paused,let engine else{return}
        while playback.pending.count<queueDepth,nextSegment<speechQueue.count{
            let part=speechQueue[nextSegment];nextSegment+=1
            let speech=AVSpeechUtterance(string:part.text)
            speech.voice=speechVoice;speech.rate=speechRate;speech.pitchMultiplier=1.0
            speech.preUtteranceDelay=0;speech.postUtteranceDelay=part.pauseAfter
            let key=ObjectIdentifier(speech);queued[key]=speech
            playback.enqueue([key])
            engine.speak(speech)
        }
    }
    private func releasePlayback(){
        planTask=nil
        idleTask?.cancel();idleTask=nil
        activeID=nil;paused=false;playback.stop();queued.removeAll();speechQueue=[];nextSegment=0;speechVoice=nil
        // Render real idle immediately. The serialized system session
        // release is independent of the UI and cannot affect a newer owner.
        if let owner=audioOwner{audioOwner=nil;NativeAudioSessions.shared.release(owner:owner)}
    }
    func stop(){
        // Holding a warmed synthesizer is not owning an audio session.
        // Do not synchronously query it or publish redundant idle state.
        guard activeID != nil || audioOwner != nil || planTask != nil || !queued.isEmpty else{return}
        let hadQueuedAudio = !queued.isEmpty
        #if DEBUG
        if activeID != nil && !playback.pending.isEmpty{debugSpeechStopped=true}
        #endif
        generation=UUID();planTask?.cancel();planTask=nil
        // Invalidate identifiers before stopping actual speech. Any late
        // callbacks belong to an empty queue, never the next generation.
        activeID=nil;paused=false;playback.stop();queued.removeAll();speechQueue=[];nextSegment=0;speechVoice=nil
        if hadQueuedAudio{engine?.stopSpeaking(at:.immediate)}
        releasePlayback()
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,didStart utterance:AVSpeechUtterance){
        #if DEBUG
        let ref=SpeechUtteranceReference(value:utterance),id=ObjectIdentifier(utterance),now=ProcessInfo.processInfo.systemUptime
        Task{@MainActor [weak self] in
            guard let self,self.queued[id] === ref.value,self.playback.pending.contains(id),self.debugSpeechStart==nil else{return}
            self.debugSpeechStart=max(0,now-self.debugSpeechRequestedAt)
        }
        #endif
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,willSpeakRangeOfSpeechString characterRange:NSRange,utterance:AVSpeechUtterance){
        #if DEBUG
        guard characterRange.length>0 else{return}
        let ref=SpeechUtteranceReference(value:utterance),id=ObjectIdentifier(utterance),now=ProcessInfo.processInfo.systemUptime
        Task{@MainActor [weak self] in
            guard let self,self.queued[id] === ref.value,self.playback.pending.contains(id),self.debugSpeechFirstWord==nil else{return}
            self.debugSpeechFirstWord=max(0,now-self.debugSpeechRequestedAt)
        }
        #endif
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,didFinish utterance:AVSpeechUtterance){
        let ref=SpeechUtteranceReference(value:utterance),id=ObjectIdentifier(utterance),now=ProcessInfo.processInfo.systemUptime
        Task{@MainActor [weak self] in
            guard let self,self.queued[id] === ref.value,self.playback.pending.contains(id) else{return}
            self.queued.removeValue(forKey:id)
            #if DEBUG
            self.debugSpeechFinished+=1
            #endif
            let empty=self.playback.finished(id)
            if self.nextSegment<self.speechQueue.count{self.fillSpeechQueue();return}
            guard empty else{return}
            #if DEBUG
            self.debugSpeechElapsed=max(0,now-self.debugSpeechRequestedAt)
            #endif
            self.releasePlayback()
        }
    }
    nonisolated func speechSynthesizer(_ synthesizer:AVSpeechSynthesizer,didCancel utterance:AVSpeechUtterance){
        let ref=SpeechUtteranceReference(value:utterance),id=ObjectIdentifier(utterance)
        Task{@MainActor [weak self] in
            guard let self,self.queued[id] === ref.value,self.playback.cancelled(id) else{return}
            #if DEBUG
            self.debugSpeechStopped=true
            #endif
            self.engine?.stopSpeaking(at:.immediate)
            self.releasePlayback()
        }
    }
}

@MainActor struct VoiceSettingsView:View{
    @ObservedObject var reader:Reader
    @Environment(\.dismiss) private var dismiss
    private var unavailable:Bool{
        !reader.preferredVoiceID.isEmpty && !reader.chineseChoices.contains(where:{$0.id==reader.preferredVoiceID})
    }
    var body:some View{
        NavigationStack{
            Form{
                previewSection
                systemSection
            }
            .navigationTitle("朗读声音")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){if reader.isPreviewing{reader.stop()};dismiss()}}}
            .onAppear{reader.refreshVoices()}
            .onDisappear{if reader.isPreviewing{reader.stop()}}
        }
    }
    private var previewSection:some View{
        Section{
            Button{reader.preview()}label:{
                Label(reader.isPreviewing ? "停止试听":"试听音色",systemImage:reader.isPreviewing ? "stop.fill":"speaker.wave.2")
                    .frame(maxWidth:.infinity)
            }.accessibilityIdentifier("solar.voice.preview").accessibilityValue(reader.testSpeechValue)
        }footer:{
            if let note=reader.notice{Text(note)}
            Text("使用 iPhone 本机系统声音。试听和回答朗读不消耗 AI API 额度。")
        }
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
                            if (reader.preferredVoiceID.isEmpty || unavailable){Image(systemName:"checkmark").foregroundStyle(.indigo)}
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
                                if reader.preferredVoiceID==choice.id{Image(systemName:"checkmark").foregroundStyle(.indigo)}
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
}

@MainActor final class Dictation:ObservableObject{
    @Published private(set) var recording=false
    @Published private(set) var error:String?
    private var audio:AVAudioEngine?
    private var audioOwner:UInt64?
    private var starting=false
    private var request:SFSpeechAudioBufferRecognitionRequest?
    private var recognition:SFSpeechRecognitionTask?
    private var tapInstalled=false
    private var generation=UUID()
    func begin(update:@escaping (String)->Void)async{
        guard !recording,!starting else{return}
        error=nil
        let id=UUID();generation=id;starting=true
        defer{if id==generation{starting=false}}
        let speech=await withCheckedContinuation{(c:CheckedContinuation<SFSpeechRecognizerAuthorizationStatus,Never>) in SFSpeechRecognizer.requestAuthorization{c.resume(returning:$0)}}
        guard id==generation else{return}
        guard speech == .authorized else{error="未授权语音识别，请在系统设置中开启。";return}
        let mic=await withCheckedContinuation{(c:CheckedContinuation<Bool,Never>) in AVAudioSession.sharedInstance().requestRecordPermission{c.resume(returning:$0)}}
        guard id==generation else{return}
        guard mic else{error="未授权麦克风。";return}
        guard let recognizer=SFSpeechRecognizer(locale:Locale(identifier:"zh-CN")),recognizer.isAvailable,recognizer.supportsOnDeviceRecognition else{error="此设备当前不支持中文离线识别，可使用系统键盘听写。";return}
        let owner=NativeAudioSessions.shared.reserveOwner()
        audioOwner=owner
        do{
            try await NativeAudioSessions.shared.activate(owner:owner,mode:.recording)
            guard id==generation,!Task.isCancelled,audioOwner==owner else{
                NativeAudioSessions.shared.release(owner:owner)
                return
            }
            let audio=AVAudioEngine();self.audio=audio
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
        }catch{
            NativeAudioSessions.shared.release(owner:owner)
            guard id==generation else{return}
            stop();self.error="无法启动麦克风。"
        }
    }
    func stop(){
        let owned=recording || audio != nil || tapInstalled || request != nil || audioOwner != nil
        generation=UUID();starting=false
        // The generation still invalidates an outstanding permission prompt;
        // avoid creating audio engines or publishing state for idle text sends.
        guard owned || recognition != nil else{return}
        if let audio{
            if audio.isRunning{audio.stop()}
            if tapInstalled{audio.inputNode.removeTap(onBus:0)}
        }
        tapInstalled=false;audio=nil
        request?.endAudio();recognition?.cancel();recognition=nil;request=nil;recording=false
        if let owner=audioOwner{audioOwner=nil;NativeAudioSessions.shared.release(owner:owner)}
    }
}
