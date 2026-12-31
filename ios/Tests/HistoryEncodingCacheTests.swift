import Foundation
import XCTest
@testable import SolarDialogueCore

/// Fully synthetic history. This suite never logs contents or dispatches a
/// model. It checks original Snapshot format from an old JSONEncoder reader.
final class HistoryEncodingCacheTests:XCTestCase {
    private let now=Date(timeIntervalSince1970:1_800_000_000.25)
    private func makeSessions(_ count:Int,reply:String)->[Dialogue]{
        (0..<count).map{i in
            let date=now.addingTimeInterval(Double(-i))
            let turn=Turn(id:UUID(),createdAt:date,prompt:"合成 \(i) \"quoted\" \\ \n🌞",reply:reply,
                          model:"fixture",provider:"mock",attachmentKind:nil,state:.completed,
                          transportTruncated:i%3==0,truncated:i%5==0)
            return Dialogue(id:UUID(),createdAt:date,updatedAt:date,turns:[turn])
        }
    }
    private func directory()->URL{
        FileManager.default.temporaryDirectory.appendingPathComponent("XT-history-encoding-test-"+UUID().uuidString)
    }
    private func put(_ snapshot:HistoryStore.Snapshot,in dir:URL)throws {
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        try JSONEncoder().encode(snapshot).write(to:dir.appendingPathComponent("history.json"),options:.atomic)
    }
    private func oldDecode(_ directory:URL)throws->HistoryStore.Snapshot{
        try JSONDecoder().decode(HistoryStore.Snapshot.self,from:Data(contentsOf:directory.appendingPathComponent("history.json")))
    }
    func testWarmFragmentsPreserveExactOldSnapshotAndExternalWriterInvalidates()async throws{
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let text="完整\u{0}回答\n\t\"quoted\"\\/👨‍👩‍👧‍👦a\u{301}🇯🇵"
        var original=makeSessions(160,reply:text);let tombstone=UUID()
        try put(HistoryStore.Snapshot(sessions:original,deletedSessions:[tombstone]),in:dir)
        let store=HistoryStore(directory:dir),legacy=HistoryStore(directory:dir,encodedCacheEnabled:false)
        let sid=original[7].id,tid=UUID()
        _=try await store.list()
        let beforeCacheBytes=await store.encodedCacheBytes;XCTAssertEqual(beforeCacheBytes,0)
        _=try await store.begin(sessionID:sid,turnID:tid,prompt:text,attachmentKind:"image/jpeg",now:now)
        let encodedAfterBegin=await store.encodedCacheBytes
        XCTAssertGreaterThan(encodedAfterBegin,0)
        let pending=try oldDecode(dir);XCTAssertEqual(pending.deletedSessions,[tombstone])
        XCTAssertEqual(pending.sessions[7].turns.last?.state,.pending)
        XCTAssertEqual(pending.sessions[7].turns.last?.prompt,text)
        for i in original.indices where i != 7{XCTAssertEqual(pending.sessions[i],original[i])}
        _=try await store.complete(sessionID:sid,turnID:tid,reply:DialogueReply(ok:true,reply:text,model:"fixture",provider:"mock",transportTruncated:true,truncated:false),now:now)
        let complete=try oldDecode(dir);XCTAssertEqual(complete.sessions[7].turns.last?.reply,text)
        XCTAssertEqual(complete.sessions[7].turns.last?.transportTruncated,true)
        XCTAssertEqual(complete.sessions[7].turns.last?.state,.completed)
        for i in original.indices where i != 7{XCTAssertEqual(complete.sessions[i],original[i])}
        // A second writer deliberately uses the old whole-snapshot path.
        let external=UUID(),externalTurn=UUID()
        _=try await legacy.begin(sessionID:external,turnID:externalTurn,prompt:"合成外部写入",attachmentKind:nil,now:now)
        _=try await store.fail(sessionID:external,turnID:externalTurn,status:.unknown,now:now)
        let changed=try oldDecode(dir)
        XCTAssertEqual(changed.sessions.last?.turns.last?.state,.unknown)
        XCTAssertEqual(changed.sessions[7].turns.last?.reply,text)
        _=try await store.delete(sid)
        let deleted=try oldDecode(dir)
        XCTAssertFalse(deleted.sessions.contains{$0.id==sid})
        XCTAssertEqual(Set(deleted.deletedSessions),Set([tombstone,sid]))
        do{_=try await legacy.begin(sessionID:sid,turnID:UUID(),prompt:"已删除不可重建",attachmentKind:nil);XCTFail("tombstoned session accepted")}catch{XCTAssertEqual(error as? DialogueError,.deleted)}
        await store.releaseCachedSnapshot()
        let bytesAfterWarning=await store.encodedCacheBytes
        XCTAssertEqual(bytesAfterWarning,0)
        let reloaded=try await store.list()
        XCTAssertEqual(Set(reloaded.map{$0.id}),Set(deleted.sessions.map{$0.id}))
        // New writer using old format still understands clear/tombstones.
        _=try await store.clear()
        let cleared=try oldDecode(dir);XCTAssertTrue(cleared.sessions.isEmpty)
        original.remove(at:7)
        XCTAssertEqual(Set(cleared.deletedSessions),Set(original.map{$0.id}+[external,tombstone,sid]))
    }

    func testNoOpDoesNotRewriteOrAdvanceRevisionAndCorruptionFailsClosed()async throws{
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let sessions=makeSessions(150,reply:"合成")
        let deleted=UUID()
        try put(HistoryStore.Snapshot(sessions:sessions,deletedSessions:[deleted]),in:dir)
        let store=HistoryStore(directory:dir)
        let initial=try await store.listIfChanged(after:nil),file=dir.appendingPathComponent("history.json")
        let original=try Data(contentsOf:file)
        _=try await store.fail(sessionID:sessions[0].id,turnID:sessions[0].turns[0].id,status:.unknown)
        _=try await store.delete(deleted)
        let same=try await store.listIfChanged(after:initial.revision)
        XCTAssertNil(same.sessions);XCTAssertEqual(same.revision,initial.revision);XCTAssertEqual(try Data(contentsOf:file),original)
        let sid=UUID(),tid=UUID()
        _=try await store.begin(sessionID:sid,turnID:tid,prompt:"待保存",attachmentKind:nil)
        let encoded=await store.encodedCacheBytes
        XCTAssertGreaterThan(encoded,0)
        let bad=Data("corrupted synthetic file".utf8);try bad.write(to:file,options:.atomic)
        do{_=try await store.complete(sessionID:sid,turnID:tid,reply:DialogueReply(ok:true,reply:"拒绝覆盖损坏文件",model:nil,provider:nil));XCTFail("stale fragment cache overwrote corruption")}catch{XCTAssertEqual(error as? DialogueError,.storage)}
        XCTAssertEqual(try Data(contentsOf:file),bad)
        let invalidated=await store.encodedCacheBytes
        XCTAssertEqual(invalidated,0)
    }

    func testOptionalCacheBudgetAndDuplicateLegacyIDsNeverTruncateSnapshot()async throws{
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let original=makeSessions(150,reply:String(repeating:"合成历史",count:100))
        // Simulate a tiny cache budget WITHOUT imposing a history/answer cap.
        try put(HistoryStore.Snapshot(sessions:original),in:dir)
        let store=HistoryStore(directory:dir,encodedCacheByteBudget:1024),id=UUID(),turn=UUID()
        _=try await store.begin(sessionID:id,turnID:turn,prompt:"合成",attachmentKind:nil)
        XCTAssertEqual(try oldDecode(dir).sessions.count,151)
        let bytes=await store.encodedCacheBytes
        XCTAssertEqual(bytes,0)
        _=try await store.complete(sessionID:id,turnID:turn,reply:DialogueReply(ok:true,reply:String(repeating:"完整长回复",count:3000),model:nil,provider:nil))
        XCTAssertEqual(try oldDecode(dir).sessions.last?.turns.last?.reply,String(repeating:"完整长回复",count:3000))
        // Do not collapse legacy duplicate IDs into a dictionary.
        try put(HistoryStore.Snapshot(sessions:original+[original[0]]),in:dir)
        let fallback=HistoryStore(directory:dir)
        _=try await fallback.begin(sessionID:UUID(),turnID:UUID(),prompt:"合成",attachmentKind:nil)
        let roundtrip=try oldDecode(dir)
        XCTAssertEqual(roundtrip.sessions.count,152)
        XCTAssertEqual(roundtrip.sessions[0],roundtrip.sessions[150])
        let fallbackBytes=await fallback.encodedCacheBytes
        XCTAssertEqual(fallbackBytes,0)
    }

    private func ms(_ start:Double)->Double{(ProcessInfo.processInfo.systemUptime-start)*1000}
    private func stats(_ samples:[Double])->String{
        let s=samples.sorted();return String(format:"n=%d median_ms=%.3f p95_ms=%.3f max_ms=%.3f",s.count,s[s.count/2],s[min(s.count-1,Int(ceil(0.95*Double(s.count)))-1)],s.last!)
    }
    // A/B measures the same atomic writer, same synthetic snapshot on same
    // runner with optional cache explicitly on/off. Cold first mutation cost
    // is reported separately; no hard thresholds or production logging.
    func testSyntheticAtomicEncodingWarmAB()async throws{
        for size in [1500,5000]{
            let sessions=makeSessions(size,reply:String(repeating:"合成历史内容🌞。",count:256))
            let reply=String(repeating:"合成完整回复中文🌞。\n",count:4000)
            let dirs=[directory(),directory()]
            defer{for dir in dirs{try? FileManager.default.removeItem(at:dir)}}
            let baseSnapshot=HistoryStore.Snapshot(sessions:sessions)
            for d in dirs{try put(baseSnapshot,in:d)}
            let stores=[HistoryStore(directory:dirs[0],encodedCacheEnabled:false),HistoryStore(directory:dirs[1])]
            for store in stores{_=try await store.list()}
            var first=[0.0,0.0],begin=[[Double](),[Double]()],complete=[[Double](),[Double]()]
            for i in 0..<6{
                let sid=UUID(),tid=UUID()
                for mode in (i%2==0 ? [0,1]:[1,0]){
                    let store=stores[mode]
                    let t=ProcessInfo.processInfo.systemUptime
                    let pending=try await store.begin(sessionID:sid,turnID:tid,prompt:"合成测试",attachmentKind:nil,now:now.addingTimeInterval(Double(i+1)))
                    let b=ms(t)
                    if i==0{first[mode]=b}else{begin[mode].append(b)}
                    XCTAssertEqual(pending.first?.turns.last?.state,.pending)
                    let c=ProcessInfo.processInfo.systemUptime
                    let saved=try await store.complete(sessionID:sid,turnID:tid,reply:DialogueReply(ok:true,reply:reply,model:nil,provider:nil),now:now.addingTimeInterval(Double(i+1)))
                    complete[mode].append(ms(c))
                    XCTAssertEqual(saved.first?.turns.last?.reply,reply)
                }
            }
            let left=try oldDecode(dirs[0]),right=try oldDecode(dirs[1])
            XCTAssertEqual(left.sessions,right.sessions);XCTAssertEqual(left.deletedSessions,right.deletedSessions)
            let cached=await stores[1].encodedCacheBytes
            XCTAssertGreaterThan(cached,0)
            print("XT_HISTORY_ENCODING_AB sessions=\(size) baseline_first_ms=\(first[0]) cache_first_ms=\(first[1]) baseline_begin{\(stats(begin[0]))} cache_begin{\(stats(begin[1]))} baseline_complete{\(stats(complete[0]))} cache_complete{\(stats(complete[1]))} cache_bytes=\(cached)")
        }
    }
}
