import Foundation
import XCTest
@testable import SolarDialogueCore

final class WorkbenchRecentTaskStoreTests:XCTestCase {
    private func directory()->URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("XTRecentFixture-"+UUID().uuidString,isDirectory:true)
    }
    func testEmptyAndActualLifecycleStoresOnlyGenericSummary() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let store=WorkbenchRecentTaskStore(directory:dir),id=UUID(),start=Date()
        let empty=try await store.loadRecent()
        XCTAssertTrue(empty.isEmpty)
        let kind=WorkbenchRecentTaskKind(scope:WorkbenchScope(hosts:["example.com"],repositories:["private/identifier"]))
        try await store.record(id:id,kind:kind,phase:.starting,startedAt:start,updatedAt:start,sequence:1)
        try await store.record(id:id,kind:kind,phase:.planning,startedAt:start,updatedAt:start.addingTimeInterval(1),sequence:2)
        try await store.record(id:id,kind:kind,phase:.completed,startedAt:start,updatedAt:start.addingTimeInterval(2),sequence:3)
        let recent=try await store.loadRecent()
        XCTAssertEqual(recent.count,1);XCTAssertEqual(recent.first?.id,id)
        XCTAssertEqual(recent.first?.title,"浏览器与 GitHub 任务");XCTAssertEqual(recent.first?.phase,.completed)
        XCTAssertEqual(recent.first?.startedAt,start)
        let text=try String(contentsOf:dir.appendingPathComponent("recent.json"),encoding:.utf8)
        XCTAssertFalse(text.contains("example.com"));XCTAssertFalse(text.contains("private/identifier"))
        XCTAssertFalse(text.contains("prompt"));XCTAssertFalse(text.contains("token"))
    }
    func testOutOfOrderAndTerminalCannotRevive() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let store=WorkbenchRecentTaskStore(directory:dir),id=UUID(),start=Date()
        try await store.record(id:id,kind:.github,phase:.cancelled,startedAt:start,updatedAt:start.addingTimeInterval(1),sequence:2)
        try await store.record(id:id,kind:.github,phase:.starting,startedAt:start,updatedAt:start,sequence:1)
        try await store.record(id:id,kind:.github,phase:.planning,startedAt:start,updatedAt:start.addingTimeInterval(3),sequence:3)
        let recent=try await store.loadRecent()
        XCTAssertEqual(recent.first?.phase,.cancelled)
    }
    func testNewProcessInterruptsNonTerminalButPreservesTerminal() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let writer=WorkbenchRecentTaskStore(directory:dir),activeID=UUID(),finishedID=UUID(),start=Date()
        try await writer.record(id:activeID,kind:.browser,phase:.awaitingApproval,startedAt:start,updatedAt:start,sequence:1)
        try await writer.record(id:finishedID,kind:.github,phase:.failed,startedAt:start,updatedAt:start,sequence:1)
        let reader=WorkbenchRecentTaskStore(directory:dir)
        let restarted=try await reader.loadRecent()
        XCTAssertEqual(restarted.first(where:{$0.id==activeID})?.phase,.interrupted)
        XCTAssertEqual(restarted.first(where:{$0.id==finishedID})?.phase,.failed)
        try await reader.record(id:activeID,kind:.browser,phase:.planning,startedAt:start,updatedAt:Date(),sequence:2)
        let still=try await reader.loadRecent()
        XCTAssertEqual(still.first(where:{$0.id==activeID})?.phase,.interrupted)
        let persisted=try await WorkbenchRecentTaskStore(directory:dir).loadRecent()
        XCTAssertEqual(persisted.first(where:{$0.id==activeID})?.phase,.interrupted)
    }
    func testRecentListRetentionAndSortNotModelLimit() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let store=WorkbenchRecentTaskStore(directory:dir),start=Date()
        var ids:[UUID]=[]
        for i in 0..<10 {
            let id=UUID();ids.append(id)
            let date=start.addingTimeInterval(Double(i))
            try await store.record(id:id,kind:.other,phase:.completed,startedAt:date,updatedAt:date,sequence:1)
        }
        let recent=try await store.loadRecent()
        XCTAssertEqual(recent.map(\.id),Array(ids.suffix(8).reversed()))
    }
    func testCorruptFileReportsErrorAndNotOverwritten() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        let file=dir.appendingPathComponent("recent.json"),corrupt=Data("not a summary".utf8)
        try corrupt.write(to:file)
        let store=WorkbenchRecentTaskStore(directory:dir)
        do { _=try await store.loadRecent();XCTFail("Expected unreadable storage") } catch {}
        do {try await store.record(id:UUID(),kind:.other,phase:.starting,startedAt:Date(),updatedAt:Date(),sequence:1);XCTFail("Must preserve corrupt storage")} catch {}
        XCTAssertEqual(try Data(contentsOf:file),corrupt)
    }
}
