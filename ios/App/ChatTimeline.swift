import SwiftUI
import UIKit

// A pending row and a long-reply header must not share SwiftUI identity.
// Otherwise lazy row reuse can retain the pending cell or never mount the
// task that prepares the already-validated answer.
private struct LongReplyAnchor:Hashable{let turn:UUID}

/// Do not rebuild the conversation when the composer, dictation, capability
/// status, or speech progress changes. History revisions are cheap counters;
/// never compare a full megabyte-sized response to decide whether to render.
struct ChatTimeline: View, Equatable {
    let dialogue:Dialogue
    let revision:Int
    let pendingID:UUID?
    let preparingID:UUID?
    let savingID:UUID?
    let reader:Reader
    let dictation:Dictation

    nonisolated static func == (lhs:Self,rhs:Self)->Bool {
        lhs.dialogue.id==rhs.dialogue.id && lhs.revision==rhs.revision &&
        lhs.pendingID==rhs.pendingID && lhs.preparingID==rhs.preparingID && lhs.savingID==rhs.savingID
    }
    private struct BottomOffset:PreferenceKey{
        static var defaultValue:CGFloat?{nil}
        static func reduce(value:inout CGFloat?,nextValue:()->CGFloat?){if let next=nextValue(){value=next}}
    }
    private struct ScrollKey:Equatable {
        let last:UUID?
        let replyVisible:Bool
        let longReply:Bool
    }
    private var scrollKey:ScrollKey{
        let turn=dialogue.turns.last
        return ScrollKey(last:turn?.id,replyVisible:turn?.reply != nil,longReply:(turn?.reply?.utf8.count ?? 0)>ReplyDisplayChunks.smallByteCount)
    }
    @State private var followsLatest=true
    @State private var bottomVisible=false

    var body:some View {
        GeometryReader{viewport in
            ScrollViewReader{proxy in
                ScrollView{
                    LazyVStack(alignment:.leading,spacing:0){
                        ForEach(dialogue.turns){turn in
                            if let response=turn.reply,response.utf8.count>ReplyDisplayChunks.smallByteCount{
                                LongChatTurnRows(turn:turn,response:response,saving:savingID==turn.id,reader:reader,dictation:dictation)
                            }else{
                                ChatTurnRow(turn:turn,inProgress:pendingID==turn.id,preparing:preparingID==turn.id,
                                    saving:savingID==turn.id,reader:reader,dictation:dictation).equatable().id(turn.id).padding(.bottom,23)
                            }
                        }
                        Color.clear.frame(height:1)
                            .background{GeometryReader{geometry in
                                Color.clear.preference(key:BottomOffset.self,value:geometry.frame(in:.named("solar.conversation")).minY)
                            }}.id("bottom")
                    }.padding(.horizontal,21).padding(.vertical,22)
                }.coordinateSpace(name:"solar.conversation")
                 .scrollDismissesKeyboard(.interactively)
                 .simultaneousGesture(DragGesture(minimumDistance:12).onChanged{drag in
                     if drag.translation.height>12{followsLatest=false}
                 })
                 .onPreferenceChange(BottomOffset.self){offset in
                     let nearBottom=offset.map{$0>=0 && $0<=viewport.size.height+80} ?? false
                     bottomVisible=nearBottom
                     if nearBottom{followsLatest=true}
                 }
                 .overlay(alignment:.bottomTrailing){
                     // A long response can be tens of thousands of points tall.
                     // Keep the original text selectable and offer a direct,
                     // nonanimated viewport jump instead of requiring dozens
                     // of finger swipes. This never changes the stored answer.
                     if scrollKey.longReply && !bottomVisible{
                         Button{
                             followsLatest=true
                             proxy.scrollTo("bottom",anchor:.bottom)
                         }label:{
                             Image(systemName:"arrow.down").font(.system(size:16,weight:.semibold))
                                 .frame(width:44,height:44)
                                 .background(.regularMaterial,in:Circle())
                                 .overlay(Circle().strokeBorder(Color.secondary.opacity(0.20),lineWidth:0.65))
                         }.buttonStyle(.plain)
                             .accessibilityLabel("跳至回答末尾")
                             .accessibilityIdentifier("solar.chat.jump.latest")
                             .padding(.trailing,14).padding(.bottom,10)
                     }
                 }
                 .onAppear{followsLatest=true;proxy.scrollTo("bottom",anchor:.bottom)}
                 .onChange(of:scrollKey){old,current in
                     guard followsLatest,let last=current.last else{return}
                     // Avoid animated traversal/layout of a new long response.
                     // On receipt start at the newest turn, not the last line.
                     if current.last==old.last && current.replyVisible && !old.replyVisible {
                         if current.longReply{proxy.scrollTo(LongReplyAnchor(turn:last),anchor:.top)}
                         else{proxy.scrollTo(last,anchor:.top)}
                     }else if old.last != current.last {
                         proxy.scrollTo("bottom",anchor:.bottom)
                     }
                 }
            }
        }
    }
}

private struct ChatTurnRow:View,Equatable {
    let turn:Turn
    let inProgress:Bool
    let preparing:Bool
    let saving:Bool
    let reader:Reader
    let dictation:Dictation
    var showsReplyBody=true
    @Environment(\.colorScheme) private var scheme
    nonisolated static func ==(lhs:Self,rhs:Self)->Bool {
        // Turn UUID identifies immutable prompt; history only transitions a
        // pending turn once (no edit operation). The transient flag changes
        // cover the raw draft -> normalized prompt and preview -> durable reply.
        lhs.turn.id==rhs.turn.id && lhs.turn.state==rhs.turn.state &&
        (lhs.turn.reply != nil)==(rhs.turn.reply != nil) &&
        lhs.inProgress==rhs.inProgress && lhs.preparing==rhs.preparing && lhs.saving==rhs.saving && lhs.showsReplyBody==rhs.showsReplyBody
    }
    var body:some View{
        VStack(alignment:.leading,spacing:14){
            HStack{
                Spacer(minLength:24)
                VStack(alignment:.trailing,spacing:5){
                    if turn.attachmentKind != nil{Label("已选择附件",systemImage:"paperclip").font(.caption).foregroundStyle(.secondary)}
                    Text(turn.prompt).font(.body).textSelection(.enabled).accessibilityIdentifier("solar.chat.prompt")
                    #if DEBUG
                    .background { if preparing && NativePerfProbe.enabled { NativePerfFrameProbe(stage:"promptFrame") } }
                    #endif
                }.padding(.horizontal,16).padding(.vertical,12)
                    .background(XTVisual.userBubble(scheme),in:RoundedRectangle(cornerRadius:19))
                    .overlay(RoundedRectangle(cornerRadius:19).strokeBorder(XTVisual.border(scheme),lineWidth:0.65))
            }
            if let response=turn.reply{
                if turn.transportTruncated == true { Label("不完整的旧协议回答",systemImage:"exclamationmark.triangle").font(.caption).foregroundStyle(.orange) }
                if turn.truncated == true { Label("上游模型未完整生成回答",systemImage:"exclamationmark.triangle").font(.caption).foregroundStyle(.orange) }
                if let name=turn.model,!name.isEmpty {
                    VStack(alignment:.leading,spacing:3){
                        Label(name,systemImage:"sparkle").font(.subheadline.weight(.semibold)).lineLimit(2)
                        if let provider=turn.provider,!provider.isEmpty{Text("服务商 · "+provider).font(.caption2).foregroundStyle(.secondary).lineLimit(1)}
                    }.foregroundStyle(.primary)
                }else if let provider=turn.provider,!provider.isEmpty {
                    Text("服务商 · "+provider).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                }
                if showsReplyBody{
                    Text(response).font(.body).lineSpacing(6).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)
                        .accessibilityIdentifier("solar.chat.reply")
                        #if DEBUG
                        .background { if NativePerfProbe.enabled { NativePerfFrameProbe(stage:"replyFrame") } }
                        #endif
                    if saving{ProgressView("正在安全保存…").font(.caption).accessibilityIdentifier("solar.chat.saving")}
                    else{ReplyActions(turn:turn,reader:reader,dictation:dictation)}
                }
            }else if turn.state == .pending && inProgress{
                HStack(spacing:8){
                    ProgressView().accessibilityHidden(true)
                    Text(preparing ? "正在准备…" : "正在请求…").font(.caption)
                        .accessibilityIdentifier(preparing ? "solar.chat.preparing" : "solar.chat.requesting")
                        #if DEBUG
                        .background { if preparing && NativePerfProbe.enabled { NativePerfFrameProbe(stage:"pendingFrame") } }
                        #endif
                }.foregroundStyle(.secondary)
            }else{
                Text(turn.state == .pending || turn.state == .unknown ? "请求结果未知，可能已产生费用；未自动重发。":turn.state == .cancelledBeforeSend ? "发送前已取消。":"请求未完成，未自动重试。").font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

/// Long replies are separate children of the outer lazy timeline rather than
/// one enormous VStack nested inside a turn. The prompt has a distinct
/// long-reply scroll anchor; each visible chunk keeps its own stable ID.
/// The stored/copy/spoken response is still the complete original string.
private struct LongChatTurnRows:View {
    let turn:Turn
    let response:String
    let saving:Bool
    let reader:Reader
    let dictation:Dictation
    @State private var chunks:[Substring]?
    private struct ChunkID:Hashable{let turn:UUID;let offset:Int}
    var body:some View{
        Group{
            ChatTurnRow(turn:turn,inProgress:false,preparing:false,saving:saving,reader:reader,dictation:dictation,showsReplyBody:false)
                .equatable().id(LongReplyAnchor(turn:turn.id)).padding(.bottom,14)
            if let chunks{
                ForEach(chunks.indices,id:\.self){index in
                    Text(String(chunks[index])).font(.body).lineSpacing(6).textSelection(.enabled)
                        .frame(maxWidth:.infinity,alignment:.leading)
                        .accessibilityIdentifier("solar.chat.reply.chunk."+String(index))
                        .id(ChunkID(turn:turn.id,offset:index))
                        #if DEBUG
                        .background { if index==0 && NativePerfProbe.enabled { NativePerfFrameProbe(stage:"replyFrame") } }
                        #endif
                }
            }else{
                // Schedule from this newly mounted lazy child, not from the
                // header reused by the prior pending row. A cancelled task is
                // retried naturally if the placeholder becomes visible again.
                ProgressView("正在呈现长回答…").font(.caption)
                    .id(ChunkID(turn:turn.id,offset:-1))
                    .task(id:turn.id){
                        guard chunks==nil else{return}
                        #if DEBUG
                        if NativePerfProbe.enabled { NativePerfProbe.shared.mark("replySlicesStarted") }
                        #endif
                        let original=response
                        let worker=Task.detached(priority:.userInitiated){try ReplyDisplayChunks.slices(original)}
                        let value=try? await withTaskCancellationHandler(operation:{try await worker.value},onCancel:{worker.cancel()})
                        guard !Task.isCancelled,let value else{return}
                        #if DEBUG
                        if NativePerfProbe.enabled { NativePerfProbe.shared.mark("replySlicesReady") }
                        #endif
                        chunks=value
                    }
            }
            Group{
                if saving{ProgressView("正在安全保存…").font(.caption).accessibilityIdentifier("solar.chat.saving")}
                else{ReplyActions(turn:turn,reader:reader,dictation:dictation)}
            }.padding(.top,14).padding(.bottom,23)
        }
    }
}

/// Only the controls subscribe to speech callbacks, not the conversation
/// viewport or every text body.
private struct ReplyActions:View {
    let turn:Turn
    @ObservedObject var reader:Reader
    let dictation:Dictation
    var body:some View{
        VStack(alignment:.leading,spacing:5){
            HStack(spacing:4){
                Button{UIPasteboard.general.string=turn.reply ?? ""}label:{Image(systemName:"document.on.document").frame(width:44,height:44)}.accessibilityLabel("复制回答")
                Button{
                    dictation.stop();reader.read(turn)
                }label:{Image(systemName:reader.activeID==turn.id ? (reader.paused ? "play.fill":"pause.fill"):"speaker.wave.2").frame(width:44,height:44)}
                .accessibilityLabel(reader.activeID==turn.id ? (reader.paused ? "继续朗读":"暂停朗读"):"朗读回答").accessibilityIdentifier("solar.reply.read."+turn.id.uuidString).accessibilityValue(reader.testSpeechValue)
                if reader.activeID==turn.id{Button{reader.stop()}label:{Image(systemName:"stop.fill").frame(width:44,height:44)}.accessibilityLabel("停止朗读")}
                Spacer()
            }.font(.system(size:18)).foregroundStyle(.secondary).buttonStyle(.plain)
            if reader.noticeID==turn.id,let note=reader.notice{Text(note).font(.caption).foregroundStyle(.secondary)}
        }
    }
}


#if DEBUG
/// Synthetic test only. No prompt, model response, key, identifier or user
/// data is emitted. Monotonic timestamps are milliseconds since Send.
@MainActor final class NativePerfProbe: ObservableObject {
    static var enabled:Bool {
        let e=ProcessInfo.processInfo.environment
        return e["SOLAR_UI_TEST_CHAT_PERF"]=="1" && e["SOLAR_UI_TEST_NATIVE_BENCH"]=="1"
    }
    static let shared=NativePerfProbe()
    @Published private(set) var value="idle"
    private var t0:CFTimeInterval?
    private var times:[String:Double]=[:]
    private var requests=0
    private var characters=0
    private var durableCharacters=0
    private var samples=0
    private var missed=0
    private var longest:Double=0
    private var prior:CFTimeInterval?
    private var link:CADisplayLink?
    func start(){
        t0=CACurrentMediaTime();times=[:];requests=0;characters=0;durableCharacters=0
        samples=0;missed=0;longest=0;prior=nil
        link?.invalidate()
        let new=CADisplayLink(target:self,selector:#selector(tick(_:)))
        link=new;new.add(to:.main,forMode:.common);publish()
    }
    func mark(_ stage:String){
        guard let t0,times[stage]==nil else{return}
        times[stage]=(CACurrentMediaTime()-t0)*1000;publish()
    }
    func dispatched(){requests+=1;mark("requestDispatched")}
    func replyLength(_ count:Int){characters=count;publish()}
    func savedLength(_ count:Int){durableCharacters=count;publish()}
    @objc private func tick(_ sender:CADisplayLink){
        if let prior{
            let gap=(sender.timestamp-prior)*1000
            samples+=1;longest=max(longest,gap)
            if gap>1.5*sender.duration*1000{missed+=1}
        }
        prior=sender.timestamp
        // Update diagnostics sparsely so its AX label does not redraw
        // the conversation every display callback.
        if samples>0 && samples%120==0{publish()}
    }
    private func publish(){
        let ordered=times.keys.sorted().map{"\($0)=\(String(format:"%.3f",times[$0]!))"}.joined(separator:" ")
        value="\(ordered) requests=\(requests) chars=\(characters) savedChars=\(durableCharacters) frameSamples=\(samples) frameGaps=\(missed) maxGapMs=\(String(format:"%.3f",longest))"
    }
}
/// Background attached to the actual visible SwiftUI text. Require a
/// nonempty window/ancestor-clipped rect over two display callbacks; this
/// bounds the on-screen rendering opportunity, not a GPU pixel readback.
/// XCUI separately asserts prompt/pending text and captures its screenshot.
final class PerfViewportView:UIView {
    var stage=""
    private var link:CADisplayLink?
    private var consecutive=0
    override func didMoveToWindow(){
        super.didMoveToWindow()
        link?.invalidate();link=nil;consecutive=0
        if window != nil {
            NativePerfProbe.shared.mark(stage+"Mounted")
            let next=CADisplayLink(target:self,selector:#selector(sample(_:)))
            link=next;next.add(to:.main,forMode:.common)
        }
    }
    @objc private func sample(_ sender:CADisplayLink){
        guard let window,!window.isHidden,!bounds.isEmpty else{consecutive=0;return}
        var visible=convert(bounds,to:window).intersection(window.bounds)
        var ancestor:UIView?=self
        while let view=ancestor {
            if view.isHidden || view.alpha<0.01{visible = .null;break}
            if view.clipsToBounds{visible=visible.intersection(view.convert(view.bounds,to:window))}
            ancestor=view.superview
        }
        guard !visible.isNull,visible.width>1,visible.height>1 else{consecutive=0;return}
        consecutive+=1
        if consecutive>=2{
            NativePerfProbe.shared.mark(stage)
            sender.invalidate();link=nil
        }
    }
}
struct NativePerfFrameProbe:UIViewRepresentable {
    let stage:String
    func makeUIView(context:Context)->PerfViewportView{
        let view=PerfViewportView();view.stage=stage;view.isUserInteractionEnabled=false
        view.backgroundColor = .clear;return view
    }
    func updateUIView(_ view:PerfViewportView,context:Context){}
}
struct NativePerfDiagnostics:View {
    @ObservedObject private var probe=NativePerfProbe.shared
    var body:some View{
        // Test-only overlay (1pt label, existing UI space unaffected).
        Text("metrics").font(.system(size:1)).foregroundStyle(.secondary)
            .accessibilityIdentifier("solar.chat.benchmark").accessibilityLabel(probe.value)
            .allowsHitTesting(false)
    }
}
#endif
