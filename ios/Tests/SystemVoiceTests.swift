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
}
