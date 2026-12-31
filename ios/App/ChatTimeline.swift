import SwiftUI
import UIKit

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
    }
    private var scrollKey:ScrollKey{ScrollKey(last:dialogue.turns.last?.id,replyVisible:dialogue.turns.last?.reply != nil)}
    @State private var followsLatest=true

    var body:some View {
        GeometryReader{viewport in
            ScrollViewReader{proxy in
                ScrollView{
                    LazyVStack(alignment:.leading,spacing:23){
                        ForEach(dialogue.turns){turn in
                            ChatTurnRow(turn:turn,inProgress:pendingID==turn.id,preparing:preparingID==turn.id,
                                saving:savingID==turn.id,reader:reader,dictation:dictation).equatable().id(turn.id)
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
                     if let offset,offset>=0,offset<=viewport.size.height+80{followsLatest=true}
                 }
                 .onAppear{followsLatest=true;proxy.scrollTo("bottom",anchor:.bottom)}
                 .onChange(of:scrollKey){old,current in
                     guard followsLatest,let last=current.last else{return}
                     // Avoid animated traversal/layout of a new long response.
                     // On receipt start at the newest turn, not the last line.
                     if current.last==old.last && current.replyVisible && !old.replyVisible {
                         proxy.scrollTo(last,anchor:.top)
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
    @Environment(\.colorScheme) private var scheme
    nonisolated static func ==(lhs:Self,rhs:Self)->Bool {
        // Turn UUID identifies immutable prompt; history only transitions a
        // pending turn once (no edit operation). The transient flag changes
        // cover the raw draft -> normalized prompt and preview -> durable reply.
        lhs.turn.id==rhs.turn.id && lhs.turn.state==rhs.turn.state &&
        (lhs.turn.reply != nil)==(rhs.turn.reply != nil) &&
        lhs.inProgress==rhs.inProgress && lhs.preparing==rhs.preparing && lhs.saving==rhs.saving
    }
    var body:some View{
        VStack(alignment:.leading,spacing:14){
            HStack{
                Spacer(minLength:24)
                VStack(alignment:.trailing,spacing:5){
                    if turn.attachmentKind != nil{Label("已选择附件",systemImage:"paperclip").font(.caption).foregroundStyle(.secondary)}
                    Text(turn.prompt).font(.body).textSelection(.enabled).accessibilityIdentifier("solar.chat.prompt")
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
                ReplyBody(response:response)
                if saving{ProgressView("正在安全保存…").font(.caption).accessibilityIdentifier("solar.chat.saving")}
                else{ReplyActions(turn:turn,reader:reader,dictation:dictation)}
            }else if turn.state == .pending && inProgress{
                HStack(spacing:8){
                    ProgressView().accessibilityHidden(true)
                    Text(preparing ? "正在准备…" : "正在请求…").font(.caption)
                        .accessibilityIdentifier(preparing ? "solar.chat.preparing" : "solar.chat.requesting")
                }.foregroundStyle(.secondary)
            }else{
                Text(turn.state == .pending || turn.state == .unknown ? "请求结果未知，可能已产生费用；未自动重发。":turn.state == .cancelledBeforeSend ? "发送前已取消。":"请求未完成，未自动重试。").font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

/// Small answers keep normal native selection. Long replies are broken into
/// presentation-only pieces off the UI actor, so a single huge selectable
/// Text does not monopolize the initial layout. Copy and speech retain full
/// original text; no truncation or model-output restriction is introduced.
private struct ReplyBody:View {
    let response:String
    @State private var chunks:[Substring]?
    private func text<S:StringProtocol>(_ value:S)->some View{
        Text(String(value)).font(.body).lineSpacing(6).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading)
    }
    var body:some View{
        if response.utf8.count<=ReplyDisplayChunks.smallByteCount{
            text(response).accessibilityIdentifier("solar.chat.reply")
        }else{
            Group{
                if let chunks {
                    LazyVStack(alignment:.leading,spacing:0){
                        ForEach(chunks.indices,id:\.self){index in
                            text(chunks[index]).accessibilityIdentifier("solar.chat.reply.chunk."+String(index))
                        }
                    }
                }else{
                    ProgressView("正在呈现长回答…").font(.caption)
                }
            }.task{
                guard chunks==nil else{return}
                let original=response
                let worker=Task.detached(priority:.userInitiated){try ReplyDisplayChunks.slices(original)}
                let value=try? await withTaskCancellationHandler(operation:{try await worker.value},onCancel:{worker.cancel()})
                guard !Task.isCancelled,let value else{return}
                chunks=value
            }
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
