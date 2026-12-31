import Foundation
import XCTest
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class DialoguePerformanceTests:XCTestCase {
    private func credential()throws->DialogueCredential{
        try DialogueCredential(endpoint:"https://example.invalid/api/dialogue",token:String(repeating:"a",count:64))
    }

    func testPreparationKeepsContextAndNeverDispatchesUntilExplicitExecute()async throws{
        let credential=try credential(),session=UUID(),id=UUID()
        let prior=Turn(id:id,createdAt:Date(),prompt:"以前问题",reply:"以前回答",model:nil,provider:nil,attachmentKind:nil,state:.completed)
        let response=DialogueReply(ok:true,reply:"完整回复",model:"fixture",provider:"mock",capabilities:.localMaximum)
        let server=MockServer(json:String(decoding:try JSONEncoder().encode(response),as:UTF8.self))
        let worker=DialogueRequestWorker()
        let prepared=try await worker.prepare(original:"   当前问题 \n",previous:[prior],attachment:nil,consent:false,
            loadCredential:{credential},transport:{request in await server.receive(request)})
        XCTAssertEqual(prepared.original,"当前问题")
        XCTAssertEqual(prepared.omittedTurns,0)
        let before=await server.all()
        XCTAssertEqual(before.count,1)
        let status=try JSONSerialization.jsonObject(with:before[0].httpBody!) as! [String:Any]
        XCTAssertEqual(status["mode"] as? String,"status")
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir)
        let durable=try await store.begin(sessionID:session,turnID:UUID(),prompt:prepared.original,attachmentKind:nil)
        XCTAssertEqual(durable.first?.turns.first?.state,.pending)
        let reply=try await worker.execute(prepared)
        XCTAssertEqual(reply.reply,"完整回复")
        let requests=await server.all();XCTAssertEqual(requests.count,2)
        let ask=try JSONSerialization.jsonObject(with:requests[1].httpBody!) as! [String:Any]
        XCTAssertEqual(ask["mode"] as? String,"ask")
        XCTAssertTrue((ask["prompt"] as? String ?? "").contains("以前回答"))
        XCTAssertTrue((ask["prompt"] as? String ?? "").hasSuffix("当前问题"))
        XCTAssertEqual(requests[1].value(forHTTPHeaderField:"Authorization"),"Bearer "+credential.token)
    }

    func testPreparationCancellationAndMissingCredentialDoNotDispatch()async throws{
        let server=MockServer(),worker=DialogueRequestWorker()
        do{
            _=try await worker.prepare(original:"不会发送",previous:[],attachment:nil,consent:false,
                loadCredential:{nil},transport:{request in await server.receive(request)})
            XCTFail("missing credential accepted")
        }catch{XCTAssertEqual(error as? DialogueError,.notConfigured)}
        let noRequests=await server.all();XCTAssertTrue(noRequests.isEmpty)
        let credential=try credential()
        let task=Task{
            try await worker.prepare(original:"不会推理",previous:[],attachment:nil,consent:false,
                loadCredential:{credential},transport:{request in
                    _=await server.receive(request)
                    try await Task.sleep(nanoseconds:1_000_000_000)
                    throw CancellationError()
                })
        }
        task.cancel()
        do{_=try await task.value;XCTFail("cancelled preparation accepted")}
        catch{XCTAssertTrue(error is CancellationError)}
        let requests=await server.all()
        XCTAssertLessThanOrEqual(requests.count,1)
        for request in requests{
            let body=try JSONSerialization.jsonObject(with:request.httpBody!) as! [String:Any]
            XCTAssertEqual(body["mode"] as? String,"status")
        }
    }

    func testPresentationIsNeverDurableOrDuplicatedAndPreservesFullReply()throws{
        let session=UUID(),turnID=UUID(),now=Date()
        let transient=DialogueSendPresentation.preparing(sessionID:session,turnID:turnID,prompt:"我的问题",attachmentKind:nil,now:now)
        XCTAssertEqual(transient.stage,.preparing)
        XCTAssertNil(transient.overlay(nil,selected:UUID()))
        let shown=try XCTUnwrap(transient.overlay(nil,selected:session))
        XCTAssertEqual(shown.turns.map(\.id),[turnID])
        let pending=Dialogue(id:session,createdAt:now,updatedAt:now,turns:[transient.turn])
        let reply=String(repeating:"完整回答🌞。\n",count:12_000)
        let saving=transient.saving(DialogueReply(ok:true,reply:reply,model:"fixture",provider:"mock"))
        XCTAssertEqual(saving.stage,.saving)
        let visible=try XCTUnwrap(saving.overlay(pending,selected:session))
        XCTAssertEqual(visible.turns.count,1);XCTAssertEqual(visible.turns.first?.reply,reply)
        XCTAssertEqual(visible.turns.first?.state,.pending)
        XCTAssertNil(pending.turns.first?.reply,"Transient presentation cannot mutate durable history")
        let chunks=try ReplyDisplayChunks.split(reply)
        XCTAssertGreaterThan(chunks.count,1)
        XCTAssertTrue(chunks.allSatisfy{!$0.isEmpty && $0.count<=ReplyDisplayChunks.targetCharacters})
        XCTAssertEqual(chunks.joined(),reply)
        let unusual="👨‍👩‍👧‍👦a\u{301}🇯🇵\n中文\r\n\tEND"
        XCTAssertEqual(try ReplyDisplayChunks.split(unusual,target:3).joined(),unusual)
    }

    func testLargeHistoryPreflightRetainsExactAdmissionBehavior()throws{
        let older=Turn(id:UUID(),createdAt:Date(),prompt:"较早",reply:String(repeating:"大",count:20_000),model:nil,provider:nil,attachmentKind:nil,state:.completed)
        let recent=Turn(id:UUID(),createdAt:Date(),prompt:"近期",reply:"完整短回答",model:nil,provider:nil,attachmentKind:nil,state:.completed)
        let context=try PromptContext.prepare("现在",previous:[older,recent],capabilities:.legacy)
        XCTAssertEqual(context.omittedTurns,1)
        XCTAssertTrue(context.prompt.contains("近期"));XCTAssertFalse(context.prompt.contains("较早"))
        XCTAssertTrue(context.prompt.hasSuffix("现在"))
    }
    func testWarmHistorySkipsDecodeAndSortButExternalMutationInvalidates()async throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        let now=Date(timeIntervalSince1970:1_800_000_000)
        let sessions=(0..<1500).map{i -> Dialogue in
            let date=now.addingTimeInterval(Double(-i))
            let turn=Turn(id:UUID(),createdAt:date,prompt:"问题 \(i)",reply:String(repeating:"完整历史中文🌞",count:256),
                          model:nil,provider:nil,attachmentKind:nil,state:.completed)
            return Dialogue(id:UUID(),createdAt:date,updatedAt:date,turns:[turn])
        }
        let file=dir.appendingPathComponent("history.json")
        try JSONEncoder().encode(HistoryStore.Snapshot(sessions:sessions)).write(to:file,options:.atomic)
        let store=HistoryStore(directory:dir),other=HistoryStore(directory:dir)
        let first=try await store.listIfChanged(after:nil)
        XCTAssertEqual(first.sessions,sessions)
        for _ in 0..<6{
            let unchanged=try await store.listIfChanged(after:first.revision)
            XCTAssertEqual(unchanged.revision,first.revision);XCTAssertNil(unchanged.sessions)
        }
        let warmDecode=await store.decodeCount;XCTAssertEqual(warmDecode,1)
        let sid=UUID(),tid=UUID()
        _=try await other.begin(sessionID:sid,turnID:tid,prompt:"外部待处理",attachmentKind:nil,now:now.addingTimeInterval(1))
        let changed=try await store.listIfChanged(after:first.revision)
        XCTAssertNotEqual(changed.revision,first.revision);XCTAssertEqual(changed.sessions?.count,1501)
        XCTAssertEqual(changed.sessions?.first?.turns.first?.id,tid)
        let secondDecode=await store.decodeCount;XCTAssertEqual(secondDecode,2)
        _=try await store.complete(sessionID:sid,turnID:tid,reply:DialogueReply(ok:true,reply:"本机已持久化",model:nil,provider:nil))
        let written=try await store.list()
        let thirdDecode=await store.decodeCount;XCTAssertEqual(thirdDecode,2,"Successful atomic replacement may reuse its just-encoded snapshot.")
        XCTAssertEqual(written.first(where:{$0.id==sid})?.turns.first?.reply,"本机已持久化")
        let external=try await other.list()
        XCTAssertEqual(external,written)
        await store.releaseCachedSnapshot()
        let reloaded=try await store.list()
        XCTAssertEqual(reloaded,written)
        let afterRelease=await store.decodeCount;XCTAssertEqual(afterRelease,3)
    }

    func testWarmedCacheNeverOverwritesExternallyCorruptedHistory()async throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir),sid=UUID(),tid=UUID()
        _=try await store.begin(sessionID:sid,turnID:tid,prompt:"先持久化",attachmentKind:nil)
        _=try await store.list()
        let file=dir.appendingPathComponent("history.json"),invalid=Data("corrupted JSON".utf8)
        try invalid.write(to:file,options:.atomic)
        do{
            _=try await store.complete(sessionID:sid,turnID:tid,reply:DialogueReply(ok:true,reply:"不得覆盖损坏历史",model:nil,provider:nil))
            XCTFail("cached snapshot must not overwrite a corrupt replacement")
        }catch{XCTAssertEqual(error as? DialogueError,.storage)}
        XCTAssertEqual(try Data(contentsOf:file),invalid)
    }

    func testLargeAttachmentSlicesAndLongPresentationAreLossless()throws{
        var file=Data(repeating:0,count:8*1024*1024)
        file.replaceSubrange(0..<5,with:Data("%PDF-".utf8))
        var storage=Data([7,8,9]);storage.append(file)
        let slice=storage.dropFirst(3)
        XCTAssertEqual(slice.count,file.count)
        let item=try Attachment(mimeType:"application/pdf",data:slice,name:"fixture.pdf")
        XCTAssertEqual(item.data,file)
        let response=String(repeating:"完整回答🌞👨‍👩‍👧‍👦a\u{301}。\n",count:30_000)+"保留最后一行"
        let slices=try ReplyDisplayChunks.slices(response)
        XCTAssertGreaterThan(slices.count,1)
        XCTAssertTrue(slices.allSatisfy{!$0.isEmpty && $0.count<=ReplyDisplayChunks.targetCharacters})
        XCTAssertEqual(slices.joined(),response)
        XCTAssertTrue(slices.last?.hasSuffix("保留最后一行")==true)
    }

    // Quantitative diagnostics only. No production telemetry, real prompts,
    // secrets, provider calls or hard timing gates on shared macOS runners.
    private func elapsedMS(_ start:Double)->Double {
        (ProcessInfo.processInfo.systemUptime-start)*1000
    }
    private func timingSummary(_ values:[Double])->String {
        let sorted=values.sorted()
        guard !sorted.isEmpty else{return "n=0"}
        return String(format:"n=%d min_ms=%.3f median_ms=%.3f max_ms=%.3f",
            sorted.count,sorted[0],sorted[sorted.count/2],sorted[sorted.count-1])
    }

    /// Atomic begin must precede provider dispatch. Discover how this
    /// local cost scales, without weakening durability or truncating history.
    func testSyntheticHistoryDurabilityTimingBySize()async throws{
        let now=Date(timeIntervalSince1970:1_800_000_000)
        let storedReply=String(repeating:"合成历史内容🌞。",count:256)
        let longReply=String(repeating:"合成完整回复中文🌞。\n",count:4000)
        for size in [10,1500,5000] {
            let dir=FileManager.default.temporaryDirectory.appendingPathComponent("XT-perf-history-"+UUID().uuidString)
            defer{try? FileManager.default.removeItem(at:dir)}
            try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
            let sessions=(0..<size).map { i -> Dialogue in
                let date=now.addingTimeInterval(Double(-i))
                let turn=Turn(id:UUID(),createdAt:date,prompt:"合成问题 \(i)",reply:storedReply,
                    model:"fixture",provider:"fixture",attachmentKind:nil,state:.completed)
                return Dialogue(id:UUID(),createdAt:date,updatedAt:date,turns:[turn])
            }
            let data=try JSONEncoder().encode(HistoryStore.Snapshot(sessions:sessions))
            try data.write(to:dir.appendingPathComponent("history.json"),options:.atomic)

            let store=HistoryStore(directory:dir)
            let coldStart=ProcessInfo.processInfo.systemUptime
            let initial=try await store.listIfChanged(after:nil)
            let cold=elapsedMS(coldStart)
            XCTAssertEqual(initial.sessions?.count,size)
            var warm:[Double]=[],begin:[Double]=[],complete:[Double]=[]
            for _ in 0..<7 {
                let start=ProcessInfo.processInfo.systemUptime
                let result=try await store.listIfChanged(after:initial.revision)
                warm.append(elapsedMS(start))
                XCTAssertNil(result.sessions)
            }
            for i in 0..<7 {
                let sid=UUID(),tid=UUID(),date=now.addingTimeInterval(Double(i+1))
                let start=ProcessInfo.processInfo.systemUptime
                let pending=try await store.begin(sessionID:sid,turnID:tid,prompt:"合成新问题",attachmentKind:nil,now:date)
                begin.append(elapsedMS(start))
                XCTAssertEqual(pending.first?.id,sid)
                XCTAssertEqual(pending.first?.turns.last?.state,.pending)
                let writeStart=ProcessInfo.processInfo.systemUptime
                let completed=try await store.complete(sessionID:sid,turnID:tid,
                    reply:DialogueReply(ok:true,reply:longReply,model:"fixture",provider:"fixture"),now:date)
                complete.append(elapsedMS(writeStart))
                XCTAssertEqual(completed.first?.id,sid)
                XCTAssertEqual(completed.first?.turns.last?.state,.completed)
                XCTAssertEqual(completed.first?.turns.last?.reply,longReply)
            }
            let durable=try await HistoryStore(directory:dir).list()
            XCTAssertEqual(durable.count,size+7)
            print("XT_HISTORY_PERF sessions=\(size) initial_bytes=\(data.count) cold_ms=\(String(format:"%.3f",cold)) warm{\(timingSummary(warm))} begin{\(timingSummary(begin))} complete{\(timingSummary(complete))}")
        }
    }

    /// Measure the actual presentation overlay algorithm used synchronously
    /// on the main actor, not pixels or accessibility polling. Preserve every
    /// original turn and show the appended prompt immediately.
    func testSyntheticTransientOverlayTimingByHistoryLength()async throws{
        let now=Date(timeIntervalSince1970:1_800_000_000)
        for size in [1,100,5000] {
            let sid=UUID()
            let turns=(0..<size).map { i in
                Turn(id:UUID(),createdAt:now,prompt:"合成问题 \(i)",reply:"合成回答",
                    model:"fixture",provider:"fixture",attachmentKind:nil,state:.completed)
            }
            let base=Dialogue(id:sid,createdAt:now,updatedAt:now,turns:turns)
            let transient=DialogueSendPresentation.preparing(sessionID:sid,turnID:UUID(),prompt:"合成发送",attachmentKind:nil,now:now)
            let samples=try await MainActor.run{() throws->[Double] in
                var times:[Double]=[]
                for _ in 0..<21 {
                    let start=ProcessInfo.processInfo.systemUptime
                    let visible=try XCTUnwrap(transient.overlay(base,selected:sid))
                    times.append((ProcessInfo.processInfo.systemUptime-start)*1000)
                    XCTAssertEqual(visible.turns.count,size+1)
                    XCTAssertEqual(visible.turns.last?.id,transient.turn.id)
                    XCTAssertEqual(visible.turns.last?.state,.pending)
                    XCTAssertEqual(base.turns.count,size)
                }
                return times
            }
            print("XT_OVERLAY_PERF turns=\(size) \(timingSummary(samples))")
        }
    }

}
