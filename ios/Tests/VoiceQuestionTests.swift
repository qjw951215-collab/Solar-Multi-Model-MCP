import XCTest
import Foundation
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class VoiceQuestionTests: XCTestCase {
    private func fixture() throws -> DialogueCredential {
        try DialogueCredential(endpoint: "https://example.invalid/api/dialogue",
                               token: String(repeating: "b", count: 64))
    }

    func testTextOnlyOnceWithNoHistoryOrAttachments() async throws {
        let server = MockServer(json: #"{"ok":true,"reply":"**答案**见[说明](https://example.invalid)"}"#)
        let output = await VoiceQuestion.run("  你好？\n", load: fixture,
                                             transport: { await server.receive($0) })
        XCTAssertEqual(output, .answer("答案见说明"))
        let calls = await server.all()
        XCTAssertEqual(calls.map { $0.url?.path }, ["/api/dialogue", "/api/dialogue"])
        let bodies = try calls.map { try JSONDecoder().decode([String:String].self, from: XCTUnwrap($0.httpBody)) }
        XCTAssertEqual(bodies, [["mode":"status"], ["mode":"ask", "model":"auto", "prompt":"你好？"]])
    }

    func testEmptyAndMissingConnectionNeverSend() async {
        let server = MockServer()
        let transport: DialogueClient.Transport = { await server.receive($0) }
        let empty = await VoiceQuestion.run(" \n", load: fixture, transport: transport)
        let missing = await VoiceQuestion.run("问题", load: { nil }, transport: transport)
        XCTAssertEqual(empty, .silent)
        XCTAssertEqual(missing, .needsConnection)
        let calls = await server.all()
        XCTAssertTrue(calls.isEmpty)
    }

    func testNoSpokenTimeoutOrRetryAfterDispatch() async {
        let server = MockServer()
        let output = await VoiceQuestion.run("问题", load: fixture) { request in
            let response = await server.receive(request)
            if await server.all().count > 1 { throw URLError(.timedOut) }
            return response
        }
        XCTAssertEqual(output, .silent)
        let calls = await server.all()
        XCTAssertEqual(calls.count, 2)
    }

    func testRejectedCredentialsStopBeforeAsk() async {
        let server = MockServer(status: 401)
        let output = await VoiceQuestion.run("问题", load: fixture, transport: { await server.receive($0) })
        XCTAssertEqual(output, .needsConnection)
        let calls = await server.all()
        XCTAssertEqual(calls.count, 1)
    }

    func testDoNotReadIncompleteReply() async {
        let server = MockServer(json: #"{"ok":true,"reply":"内容未完","transport_truncated":true}"#)
        let output = await VoiceQuestion.run("问题", load: fixture, transport: { await server.receive($0) })
        XCTAssertEqual(output, .silent)
    }
}
