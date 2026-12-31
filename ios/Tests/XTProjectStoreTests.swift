import XCTest
@testable import SolarDialogueCore

final class XTProjectStoreTests:XCTestCase {
    func testProjectsPersistReferenceOnlyAndNeverDeleteHistory()async throws{
        let directory=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:directory)}
        let store=XTProjectStore(directory:directory)
        let history=HistoryStore(directory:directory)
        let conversation=UUID()
        _=try await history.begin(sessionID:conversation,turnID:UUID(),prompt:"Local history fixture",attachmentKind:nil)
        let initial=try await store.list()
        XCTAssertTrue(initial.isEmpty)
        let created=try await store.create(name:"  Example project  ")
        let project=try XCTUnwrap(created.first)
        XCTAssertEqual(project.name,"Example project")
        XCTAssertTrue(project.conversationIDs.isEmpty)
        _=try await store.addConversation(conversation,to:project.id)
        let linked=try await store.addConversation(conversation,to:project.id)
        XCTAssertEqual(linked.first?.conversationIDs,[conversation])
        let reopened=XTProjectStore(directory:directory)
        let saved=try await reopened.list()
        XCTAssertEqual(saved,linked)
        let renamed=try await reopened.rename(project.id,name:"Renamed")
        XCTAssertEqual(renamed.first?.name,"Renamed")
        let unlinked=try await reopened.removeConversation(conversation,from:project.id)
        XCTAssertTrue(unlinked.first?.conversationIDs.isEmpty==true)
        _=try await reopened.addConversation(conversation,to:project.id)
        let removed=try await reopened.remove(project.id)
        XCTAssertTrue(removed.isEmpty)
        let retained=try await history.list()
        XCTAssertEqual(retained.first?.id,conversation)
        XCTAssertEqual(retained.first?.turns.first?.prompt,"Local history fixture")
    }

    func testProjectionCountsOnlyExistingConversationsAndExcludesAlreadyLinked()throws{
        let a=UUID(),b=UUID(),missing=UUID(),now=Date()
        let sessions=[Dialogue(id:a,createdAt:now,updatedAt:now,turns:[]),
                      Dialogue(id:b,createdAt:now,updatedAt:now,turns:[])]
        let item=XTLocalProject(id:UUID(),name:"Fixture",createdAt:now,conversationIDs:[a,missing,a])
        let result=XTProjectProjection.make(projects:[item],sessions:sessions,selectedID:item.id)
        XCTAssertEqual(result.counts[item.id],1)
        XCTAssertEqual(result.linked.map(\.id),[a])
        XCTAssertEqual(result.choices.map(\.id),[b])
    }

    func testInvalidProjectCannotEraseExistingProjects()async throws{
        let directory=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:directory)}
        let store=XTProjectStore(directory:directory)
        let before=try await store.create(name:"Fixture")
        do{
            _=try await store.create(name:"  \n ")
            XCTFail("Blank project name accepted")
        }catch{}
        do{
            _=try await store.addConversation(UUID(),to:UUID())
            XCTFail("Unknown project accepted")
        }catch{}
        let after=try await store.list()
        XCTAssertEqual(after,before)
    }
}
