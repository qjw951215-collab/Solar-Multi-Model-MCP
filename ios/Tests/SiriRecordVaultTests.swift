import Foundation
import XCTest
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class SiriRecordVaultTests:XCTestCase {
    private func directory()->URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("XTSiriRecords-test-"+UUID().uuidString,isDirectory:true)
    }
    private func question(_ prompt:String="第一轮",_ answer:String="完整答案😊")->SiriRecordTurn {
        .init(id:UUID(),generatedAt:Date(),question:prompt,answer:answer)
    }
    private func fixture()throws->DialogueCredential {
        try DialogueCredential(endpoint:"https://fixture.invalid/api/dialogue",token:String(repeating:"a",count:64))
    }
    func testDefaultOffWritesNothingThenExplicitOptInPersistsCompleteTurns() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir)
        let initial=try await vault.snapshot(),noPermit=await vault.begin()
        XCTAssertFalse(initial.enabled);XCTAssertTrue(initial.sessions.isEmpty);XCTAssertNil(noPermit)
        XCTAssertFalse(FileManager.default.fileExists(atPath:dir.path))
        try await vault.setEnabled(true)
        let rawPermit=await vault.begin(),permit=try XCTUnwrap(rawPermit)
        let first=question(),second=question("继续追问","第二个完整答案")
        let savedFirst=await vault.append(permit:permit,turn:first,expectedVoiceGeneration:nil)
        let savedSecond=await vault.append(permit:permit,turn:second,expectedVoiceGeneration:nil)
        let duplicate=await vault.append(permit:permit,turn:second,expectedVoiceGeneration:nil)
        XCTAssertEqual(savedFirst,.saved);XCTAssertEqual(savedSecond,.saved);XCTAssertEqual(duplicate,.saved)
        let otherHost=SiriRecordVault(directory:dir)
        let result=try await otherHost.snapshot()
        XCTAssertTrue(result.enabled);XCTAssertEqual(result.sessions.count,1)
        XCTAssertEqual(result.sessions.first?.turns,[first,second])
    }
    func testDisableClearAndDeleteRevokeOldPermitAcrossHosts() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let writer=SiriRecordVault(directory:dir),settings=SiriRecordVault(directory:dir)
        try await settings.setEnabled(true)
        let initial=await writer.begin(),first=try XCTUnwrap(initial)
        let saved=await writer.append(permit:first,turn:question(),expectedVoiceGeneration:nil)
        XCTAssertEqual(saved,.saved)
        try await settings.setEnabled(false);try await settings.setEnabled(true)
        let revoked=await writer.append(permit:first,turn:question(),expectedVoiceGeneration:nil)
        XCTAssertEqual(revoked,.notRecorded)
        let newer=await writer.begin(),second=try XCTUnwrap(newer)
        _=await writer.append(permit:second,turn:question(),expectedVoiceGeneration:nil)
        try await settings.delete(second.sessionID)
        let deleted=await writer.append(permit:second,turn:question(),expectedVoiceGeneration:nil)
        XCTAssertEqual(deleted,.notRecorded)
        let remaining=try await settings.snapshot()
        XCTAssertEqual(remaining.sessions.map(\.id),[first.sessionID])
        let next=await writer.begin(),third=try XCTUnwrap(next)
        _=await writer.append(permit:third,turn:question(),expectedVoiceGeneration:nil)
        try await settings.clear()
        let cleared=await writer.append(permit:third,turn:question(),expectedVoiceGeneration:nil)
        let result=try await settings.snapshot()
        XCTAssertEqual(cleared,.notRecorded);XCTAssertTrue(result.sessions.isEmpty);XCTAssertTrue(result.enabled)
    }
    func testVoiceEntryKeepsGeneratedReplyIfSiriDismissesFollowUp() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
        let server=MockServer(json:#"{"ok":true,"reply":"**完整回复**😊"}"#)
        let output=await VoiceQuestion.runSelected("第一问",loadMode:{.mcp},load:fixture,
            transport:{await server.receive($0)},recordVault:vault,followUp:{_ in throw CancellationError()})
        XCTAssertEqual(output,.silent)
        let result=try await vault.snapshot(),calls=await server.all()
        XCTAssertEqual(result.sessions.count,1);XCTAssertEqual(result.sessions.first?.turns.map(\.answer),["**完整回复**😊"])
        XCTAssertEqual(calls.count,2)
    }
    func testVoiceDirectThreeTurnsPersistIndependentlyFromFinalTranscript() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
        let profile=DirectAPIProfile(name:"Fixture",credential:try DirectAPICredential(base:"https://fixture.invalid/v1",key:"fixture-key",model:"fixture"))
        let server=MockServer(json:#"{"choices":[{"message":{"content":"完整回复😊"},"finish_reason":"stop"}]}"#)
        var shown=[String]()
        let output=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},
            directTransport:{await server.receive($0)},recordVault:vault,followUp:{text in
                shown.append(text);return shown.count==1 ? "第二问" : shown.count==2 ? "第三问":"结束"
            })
        XCTAssertEqual(output,.completed(transcript:"第1轮\n用户：第一问\n助手：完整回复😊\n\n第2轮\n用户：第二问\n助手：完整回复😊\n\n第3轮\n用户：第三问\n助手：完整回复😊"))
        let result=try await vault.snapshot(),calls=await server.all()
        XCTAssertEqual(result.sessions.count,1)
        XCTAssertEqual(result.sessions.first?.turns.map(\.question),["第一问","第二问","第三问"])
        XCTAssertEqual(result.sessions.first?.turns.map(\.answer),["完整回复😊","完整回复😊","完整回复😊"])
        XCTAssertEqual(shown,["完整回复","完整回复","完整回复"])
        XCTAssertEqual(calls.count,3)
    }
    func testMCPArchiveAllCompletedTurnsAcrossNormalEndCancelAndLaterFailure() async throws {
        for scenario in ["finish","cancel","failure"] {
            let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
            let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
            let server=MockServer(json:#"{"ok":true,"reply":"**完整回复**😊"}"#)
            var shown=[String]()
            let output=await VoiceQuestion.runSelected("第一问",loadMode:{.mcp},load:fixture,
                transport:{request in
                    let response=await server.receive(request)
                    let requests=await server.all()
                    if scenario=="failure",requests.count==4 {
                        return (Data(#"{"error":"fixture unavailable"}"#.utf8),HTTPURLResponse(url:request.url!,statusCode:503,httpVersion:"HTTP/1.1",headerFields:nil)!)
                    }
                    return response
                },recordVault:vault,followUp:{text in
                    shown.append(text)
                    switch shown.count {
                    case 1:return "第二问"
                    case 2:return "第三问"
                    default:return scenario=="cancel" ? "取消":"结束"
                    }
                })
            let expectedQuestions=scenario=="failure" ? ["第一问","第二问"]:["第一问","第二问","第三问"]
            let expectedAnswers=Array(repeating:"**完整回复**😊",count:expectedQuestions.count)
            let result=try await vault.snapshot(),requests=await server.all()
            XCTAssertEqual(result.sessions.count,1,scenario)
            XCTAssertEqual(result.sessions.first?.turns.map(\.question),expectedQuestions,scenario)
            XCTAssertEqual(result.sessions.first?.turns.map(\.answer),expectedAnswers,scenario)
            XCTAssertEqual(shown,Array(repeating:"完整回复",count:expectedQuestions.count),scenario)
            XCTAssertFalse(result.writeFailed,scenario)
            let bodies=try requests.map{try JSONDecoder().decode([String:String].self,from:XCTUnwrap($0.httpBody))}
            XCTAssertEqual(bodies.compactMap{$0["mode"]},["status","ask","ask","ask"],scenario)
            if scenario=="finish" {
                XCTAssertEqual(output,.completed(transcript:"第1轮\n用户：第一问\n助手：**完整回复**😊\n\n第2轮\n用户：第二问\n助手：**完整回复**😊\n\n第3轮\n用户：第三问\n助手：**完整回复**😊"))
            }else{XCTAssertEqual(output,.silent,scenario)}
        }
    }
    func testDirectArchiveRetainsCompletedTurnsAfterLaterProviderFailure() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
        let profile=DirectAPIProfile(name:"Fixture",credential:try DirectAPICredential(base:"https://fixture.invalid/v1",key:"fixture-key",model:"fixture"))
        let server=MockServer(json:#"{"choices":[{"message":{"content":"完整回复😊"},"finish_reason":"stop"}]}"#)
        var shown=[String]()
        let output=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},
            directTransport:{request in
                let response=await server.receive(request)
                let requests=await server.all()
                if requests.count==3 {
                    return (Data(#"{"error":"fixture unavailable"}"#.utf8),HTTPURLResponse(url:request.url!,statusCode:503,httpVersion:"HTTP/1.1",headerFields:nil)!)
                }
                return response
            },recordVault:vault,followUp:{text in
                shown.append(text);return shown.count==1 ? "第二问":"第三问"
            })
        let result=try await vault.snapshot(),calls=await server.all()
        XCTAssertEqual(output,.silent)
        XCTAssertEqual(result.sessions.count,1)
        XCTAssertEqual(result.sessions.first?.turns.map(\.question),["第一问","第二问"])
        XCTAssertEqual(result.sessions.first?.turns.map(\.answer),["完整回复😊","完整回复😊"])
        XCTAssertEqual(shown,["完整回复","完整回复"])
        XCTAssertEqual(calls.count,3)
        XCTAssertFalse(result.writeFailed)
    }
    private final class CredentialBox:@unchecked Sendable {
        private let lock=NSLock()
        private var credential:DialogueCredential
        init(_ credential:DialogueCredential){self.credential=credential}
        func get()->DialogueCredential{lock.lock();defer{lock.unlock()};return credential}
        func replace(_ value:DialogueCredential){lock.lock();defer{lock.unlock()};credential=value}
    }
    func testNoFalseRecordForIncompleteOrChangedSelection() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
        let truncated=MockServer(json:#"{"ok":true,"reply":"不完整","truncated":true}"#)
        let incomplete=await VoiceQuestion.runSelected("问题",loadMode:{.mcp},load:fixture,
            transport:{await truncated.receive($0)},recordVault:vault)
        XCTAssertEqual(incomplete,.silent)
        let server=MockServer()
        let credential=CredentialBox(try fixture())
        let changed=await VoiceQuestion.runSelected("问题",loadMode:{.mcp},load:{credential.get()},transport:{request in
            // Change the route before the response reaches VoiceQuestion.
            let response=await server.receive(request)
            if await server.all().count==2 {
                credential.replace(try DialogueCredential(endpoint:"https://different.invalid/api/dialogue",token:String(repeating:"b",count:64)))
            }
            return response
        },recordVault:vault)
        XCTAssertEqual(changed,.silent)
        let stored=try await vault.snapshot()
        XCTAssertTrue(stored.sessions.isEmpty)
    }
    func testFailedLocalWriteDoesNotReplayModelAndShowsFailure() async throws {
        let dir=directory();defer{try? FileManager.default.removeItem(at:dir)}
        let vault=SiriRecordVault(directory:dir);try await vault.setEnabled(true)
        // A local file at the expected directory path makes persistence fail.
        let obstacle=dir.appendingPathComponent("sessions")
        try Data("fixture".utf8).write(to:obstacle)
        let server=MockServer()
        let output=await VoiceQuestion.runSelected("问题",loadMode:{.mcp},load:fixture,
            transport:{await server.receive($0)},recordVault:vault)
        XCTAssertEqual(output,.answer("合成测试"))
        try FileManager.default.removeItem(at:obstacle)
        let result=try await vault.snapshot(),calls=await server.all()
        XCTAssertTrue(result.writeFailed);XCTAssertTrue(result.sessions.isEmpty)
        XCTAssertEqual(calls.count,2)
        await vault.acknowledgeFailure()
        let acknowledged=try await vault.snapshot()
        XCTAssertFalse(acknowledged.writeFailed)
    }
}
