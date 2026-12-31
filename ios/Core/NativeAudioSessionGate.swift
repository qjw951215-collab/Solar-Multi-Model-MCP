import Foundation

/// AVAudioSession is shared by playback and recording. Keep its system calls
/// off the UI actor, serialize them, and reject delayed activation/release
/// requests from any superseded user action. Only reserveOwner uses a lock;
/// it cannot wait for a system audio call.
final class NativeAudioSessionGate:@unchecked Sendable {
    enum Mode:Sendable {case playback,recording}
    private let queue=DispatchQueue(label:"org.solar.dialogue.audio-session",qos:.userInitiated)
    private let ticketLock=NSLock()
    private var ticket:UInt64=0
    // These properties are confined to queue.
    private var newestTransition:UInt64=0
    private var activeOwner:UInt64?
    private let activateSystem:@Sendable (Mode)throws->Void
    private let deactivateSystem:@Sendable ()->Void

    init(activate:@escaping @Sendable (Mode)throws->Void,deactivate:@escaping @Sendable ()->Void){
        activateSystem=activate;deactivateSystem=deactivate
    }
    func reserveOwner()->UInt64{
        ticketLock.lock();defer{ticketLock.unlock()}
        ticket+=1
        return ticket
    }
    func activate(owner:UInt64,mode:Mode)async throws{
        try Task.checkCancellation()
        try await withCheckedThrowingContinuation{(continuation:CheckedContinuation<Void,Error>) in
            queue.async{[self] in
                // A release may have arrived before the activation's async
                // entry. Never revive a canceled or superseded owner.
                guard owner>newestTransition else{continuation.resume(throwing:CancellationError());return}
                newestTransition=owner
                do{
                    try activateSystem(mode)
                    activeOwner=owner
                    continuation.resume()
                }catch{continuation.resume(throwing:error)}
            }
        }
    }
    func release(owner:UInt64){
        queue.async{[self] in
            newestTransition=max(newestTransition,owner)
            // A late cancellation cannot deactivate another reader/recorder.
            guard activeOwner==owner else{return}
            activeOwner=nil
            deactivateSystem()
        }
    }
    // Deterministic synchronization for mock regression tests, not UI polling.
    func drain()async{
        await withCheckedContinuation{(continuation:CheckedContinuation<Void,Never>) in queue.async{continuation.resume()}}
    }
}

/// Recovery only for a native engine that is genuinely idle while it still
/// owes delegate completions. Never time-limit active speech or user pauses,
/// and never count a missing delegate callback as successful playback.
struct SpeechQueueIdleDetector:Sendable{
    private var idleSince:TimeInterval?
    private var hasReportedActivity=false
    mutating func observe(now:TimeInterval,speaking:Bool,enginePaused:Bool,userPaused:Bool,pending:Int)->Bool{
        if speaking || enginePaused{
            hasReportedActivity=true
        }
        guard pending>0,!speaking,!enginePaused,!userPaused else{
            idleSince=nil
            return false
        }
        guard let start=idleSince else{idleSince=now;return false}
        // Cold-start grace allows loading a system voice. An engine that
        // reports active for any duration is never stopped on a deadline.
        return now-start >= (hasReportedActivity ? 4 : 15)
    }
}
