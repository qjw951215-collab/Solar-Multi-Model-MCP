import Foundation

/// The UI's transient view is deliberately separate from durable history.
/// A prompt may be shown before preflight succeeds; a validated answer may be
/// visible while its atomic write completes. Neither is claimed saved early.
struct DialogueSendPresentation: Sendable {
    enum Stage: String, Equatable, Sendable { case preparing, saving }
    let sessionID: UUID
    let turn: Turn
    let stage: Stage

    static func preparing(sessionID:UUID,turnID:UUID,prompt:String,attachmentKind:String?,now:Date=Date())->Self {
        Self(sessionID:sessionID,turn:Turn(id:turnID,createdAt:now,prompt:prompt,reply:nil,
            model:nil,provider:nil,attachmentKind:attachmentKind,state:.pending),stage:.preparing)
    }
    func saving(_ reply:DialogueReply)->Self {
        var value=turn
        value.reply=reply.reply;value.model=reply.model;value.provider=reply.provider
        value.transportTruncated=reply.transportTruncated;value.truncated=reply.truncated
        // Still pending on disk until HistoryStore.complete succeeds.
        return Self(sessionID:sessionID,turn:value,stage:.saving)
    }
    func overlay(_ durable:Dialogue?,selected:UUID?)->Dialogue? {
        guard selected==sessionID else{return durable}
        if var display=durable,display.id==sessionID {
            if let index=display.turns.firstIndex(where:{$0.id==turn.id}) {
                display.turns[index]=turn
            }else{display.turns.append(turn)}
            return display
        }
        return Dialogue(id:sessionID,createdAt:turn.createdAt,updatedAt:turn.createdAt,turns:[turn])
    }
}

/// Presentation-only split for long native Text views. This never changes
/// the reply used by history, copy, speech, or subsequent model context.
enum ReplyDisplayChunks {
    static let smallByteCount=8_192
    // Bound work for a single visible Text layout, not the answer.
    // Smaller rows reduce first-page layout and make long native scrolling
    // more predictable with the keyboard open.
    static let targetCharacters=512
    static func split(_ text:String,target:Int=targetCharacters)throws->[String] {
        try slices(text,target:target).map{String($0)}
    }
    /// Substrings share the immutable response storage. SwiftUI converts
    /// only visible slices to native Text; never duplicate a multi-megabyte
    /// response into an entire second array of independently owned Strings.
    static func slices(_ text:String,target:Int=targetCharacters)throws->[Substring] {
        guard target>0 else{return [text[...]]}
        var result:[Substring]=[],start=text.startIndex
        while start<text.endIndex {
            try Task.checkCancellation()
            var end=start,lastBreak:String.Index?,count=0
            while end<text.endIndex && count<target {
                let character=text[end]
                text.formIndex(after:&end);count+=1
                if count>=target/2 && character.isNewline {lastBreak=end}
            }
            if end<text.endIndex,let boundary=lastBreak{end=boundary}
            result.append(text[start..<end])
            start=end
        }
        return result
    }
}
