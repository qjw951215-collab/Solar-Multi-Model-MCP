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
}
