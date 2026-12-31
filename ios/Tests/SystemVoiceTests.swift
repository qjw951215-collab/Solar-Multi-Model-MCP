import XCTest
import Foundation
@testable import SolarDialogueCore

final class SystemVoiceTests:XCTestCase {
    func testRetiredSelectionMigratesOnlyPreferencesAndKeepsSystemChoice() throws {
        let name="solar-system-voice-test-"+UUID().uuidString
        let defaults=try XCTUnwrap(UserDefaults(suiteName:name))
        defer{defaults.removePersistentDomain(forName:name)}
        defaults.set("system.voice",forKey:SystemVoicePreference.voiceKey)
        defaults.set(true,forKey:"solar.reader.taiwanFast")
        XCTAssertEqual(SystemVoicePreference.migrate(defaults),"system.voice")
        XCTAssertNil(defaults.object(forKey:"solar.reader.taiwanFast"))
        defaults.set("taiwan",forKey:"solar.reader.offlinePack")
        defaults.set("unchanged-history-placeholder",forKey:"solar.unrelated")
        XCTAssertEqual(SystemVoicePreference.migrate(defaults),"")
        XCTAssertNil(defaults.object(forKey:"solar.reader.offlinePack"))
        XCTAssertEqual(defaults.string(forKey:"solar.unrelated"),"unchanged-history-placeholder")
        XCTAssertEqual(SystemVoicePreference.migrate(defaults),"")
    }
    func testLongSpeechPlannerKeepsAllGraphemesAndBoundedFragments(){
        let text=String(repeating:"中文连续朗读测试无标点",count:5000)
        let start=ProcessInfo.processInfo.systemUptime
        let parts=SpeechPlanner.segments(text)
        XCTAssertEqual(parts.map(\.text).joined(),text)
        XCTAssertTrue(parts.allSatisfy{$0.text.count<=220})
        print("SYSTEM_SPEECH_LONG_PLAN",text.utf16.count,parts.count,ProcessInfo.processInfo.systemUptime-start)
    }
    func testBoundedEnqueueStaleCallbacksAndStop(){
        var tracker=SpeechPlaybackTracker<Int>()
        tracker.enqueue([1,2,3,4])
        XCTAssertEqual(tracker.pending.count,4)
        XCTAssertFalse(tracker.finished(1));tracker.enqueue([5])
        XCTAssertEqual(tracker.pending.count,4)
        XCTAssertFalse(tracker.finished(1))
        tracker.stop();tracker.enqueue([10,11])
        XCTAssertFalse(tracker.cancelled(5))
        XCTAssertFalse(tracker.finished(10))
        XCTAssertTrue(tracker.finished(11))
        XCTAssertTrue(tracker.pending.isEmpty)
    }
    func testIdleRecoveryRequiresNativeIdleAndNeverCompletesSpeech(){
        var cold=SpeechQueueIdleDetector()
        XCTAssertFalse(cold.observe(now:0,speaking:false,enginePaused:false,userPaused:false,pending:2))
        XCTAssertFalse(cold.observe(now:14,speaking:false,enginePaused:false,userPaused:false,pending:2))
        XCTAssertTrue(cold.observe(now:15,speaking:false,enginePaused:false,userPaused:false,pending:2))

        var active=SpeechQueueIdleDetector()
        XCTAssertFalse(active.observe(now:0,speaking:true,enginePaused:false,userPaused:false,pending:4))
        // Arbitrarily long actual speech has no watchdog time limit.
        XCTAssertFalse(active.observe(now:100_000,speaking:true,enginePaused:false,userPaused:false,pending:4))
        XCTAssertFalse(active.observe(now:100_001,speaking:false,enginePaused:true,userPaused:true,pending:4))
        XCTAssertFalse(active.observe(now:200_000,speaking:false,enginePaused:true,userPaused:true,pending:4))
        XCTAssertFalse(active.observe(now:200_001,speaking:false,enginePaused:false,userPaused:false,pending:4))
        XCTAssertFalse(active.observe(now:200_004,speaking:false,enginePaused:false,userPaused:false,pending:4))
        // Resumed work invalidates the idle observation; a stale native
        // snapshot never completes or stops the newly active queue.
        XCTAssertFalse(active.observe(now:200_005,speaking:true,enginePaused:false,userPaused:false,pending:4))
        XCTAssertFalse(active.observe(now:200_010,speaking:false,enginePaused:false,userPaused:false,pending:4))
        XCTAssertTrue(active.observe(now:200_014,speaking:false,enginePaused:false,userPaused:false,pending:4))
        XCTAssertFalse(active.observe(now:200_020,speaking:false,enginePaused:false,userPaused:false,pending:0))
    }

    func testSerialAudioSessionOwnerRejectsLateActivationAndRelease()async throws{
        final class Events:@unchecked Sendable{
            private let lock=NSLock()
            private var values:[String]=[]
            func add(_ text:String){lock.lock();defer{lock.unlock()};values.append(text)}
            func snapshot()->[String]{lock.lock();defer{lock.unlock()};return values}
        }
        let events=Events()
        let gate=NativeAudioSessionGate(activate:{ mode in
            switch mode{case .playback:events.add("play");case .recording:events.add("record")}
        },deactivate:{events.add("release")})
        let canceled=gate.reserveOwner()
        // Stop during queued permissions/planning, before actual system activation.
        gate.release(owner:canceled)
        do{
            try await gate.activate(owner:canceled,mode:.playback)
            XCTFail("canceled owner silently revived")
        }catch{XCTAssertTrue(error is CancellationError)}
        XCTAssertTrue(events.snapshot().isEmpty)

        let reader=gate.reserveOwner()
        try await gate.activate(owner:reader,mode:.playback)
        gate.release(owner:reader)
        let recorder=gate.reserveOwner()
        try await gate.activate(owner:recorder,mode:.recording)
        // An old finished callback and an obsolete activation must not
        // deactivate or restart the newly active recording.
        gate.release(owner:reader)
        do{
            try await gate.activate(owner:reader,mode:.playback)
            XCTFail("superseded reader activated")
        }catch{XCTAssertTrue(error is CancellationError)}
        await gate.drain()
        XCTAssertEqual(events.snapshot(),["play","release","record"])
        gate.release(owner:recorder)
        gate.release(owner:recorder)
        await gate.drain()
        XCTAssertEqual(events.snapshot(),["play","release","record","release"])
    }

}
