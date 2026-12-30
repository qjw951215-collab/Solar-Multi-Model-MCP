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
        let output = await VoiceQuestion.run("问题", load: fixture, transport: { request in
            let response = await server.receive(request)
            if await server.all().count > 1 { throw URLError(.timedOut) }
            return response
        })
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

extension VoiceQuestionTests {
    func testSkipEmojiWithoutEatingDigitsOrPunctuation() {
        let source = "你好！很高兴见到你 😊\n**第 3 次** 👍🏽👨‍👩‍👧‍👦🇨🇳❤️🥰！\n单价 3.14，编号 #12，2*3=6。"
        let speech = SpeechPlanner.cleaned(source, language: "zh-CN")
        XCTAssertEqual(speech, "你好！很高兴见到你\n第 3 次 ！\n单价 3.14，编号 #12，2*3=6。")
        XCTAssertTrue(source.contains("😊"))
        XCTAssertEqual(SpeechPlanner.cleaned("Hi👩🏾‍💻there! 1️⃣2️⃣ #️⃣ *️⃣", language:"en-US"), "Hi there!")
        XCTAssertEqual(SpeechPlanner.cleaned("😊😃✨🫶🏻🏳️‍🌈☺️", language: "zh-CN"), "")
        XCTAssertEqual(SpeechPlanner.cleaned("XT 1.6.1，10:30，80%！", language:"zh-CN"), "XT 1.6.1，10:30，80%！")
    }

    func testThreeQuestionsWithoutReinvocationAndFreshStart() async throws {
        let server = MockServer(json: #"{"ok":true,"reply":"你好！😊"}"#)
        let transport: DialogueClient.Transport = { await server.receive($0) }
        var prompts: [String] = []
        let output = await VoiceQuestion.run("我叫小明", load: fixture, transport: transport, followUp: { text in
            prompts.append(text)
            switch prompts.count {
            case 1: return "  我叫什么？ "
            case 2: return "把名字拼出来"
            default: return "退出 Siri。"
            }
        })
        XCTAssertEqual(output, .silent)
        XCTAssertEqual(prompts, ["你好！", "你好！", "你好！"])
        let fresh = await VoiceQuestion.run("新问题", load: fixture, transport: transport)
        XCTAssertEqual(fresh, .answer("你好！"))
        let calls = await server.all()
        let bodies = try calls.map { try JSONDecoder().decode([String:String].self, from: XCTUnwrap($0.httpBody)) }
        XCTAssertEqual(bodies.compactMap { $0["mode"] }, ["status", "ask", "ask", "ask", "status", "ask"])
        let questions = bodies.compactMap { $0["prompt"] }
        guard questions.count == 4 else { return XCTFail("Unexpected number of requests") }
        XCTAssertEqual(questions[0], "我叫小明")
        XCTAssertTrue(questions[1].contains("用户：我叫小明\n助手：你好！😊"))
        XCTAssertTrue(questions[1].hasSuffix("当前问题：\n我叫什么？"))
        XCTAssertEqual(questions[2].components(separatedBy:"我叫小明").count, 2)
        XCTAssertTrue(questions[2].contains("用户：我叫什么？"))
        XCTAssertEqual(questions[3], "新问题")
    }

    func testCancellationSilenceExitAndStaleInputNeverReplay() async {
        for next in ["结束。", "結束對話", "退出", "取消", " \n ", "Stop!", "同一个问题", "cancel-test"] {
            let server = MockServer()
            let result = await VoiceQuestion.run("同一个问题", load: fixture, transport: { await server.receive($0) },
                                                  followUp: { _ in
                if next == "cancel-test" { throw CancellationError() }
                return next
            })
            XCTAssertEqual(result, .silent)
            let calls = await server.all()
            XCTAssertEqual(calls.count, 2)
        }
    }

    func testExitBeforeFirstTurnDoesNotUseModel() async {
        let server = MockServer()
        let result = await VoiceQuestion.run("退出 Siri", load: fixture, transport: { await server.receive($0) })
        XCTAssertEqual(result, .silent)
        let calls = await server.all()
        XCTAssertTrue(calls.isEmpty)
    }

    func testChangedCredentialEndsSessionBeforeForwardingHistory() async throws {
        let server = MockServer()
        var account = try fixture()
        let output = await VoiceQuestion.run("第一问", load: { account }, transport: { await server.receive($0) },
                                             followUp: { _ in
            account = try DialogueCredential(endpoint: "https://another.invalid/api/dialogue",
                                             token: String(repeating: "c", count:64))
            return "第二问"
        })
        XCTAssertEqual(output, .silent)
        let calls = await server.all()
        XCTAssertEqual(calls.count, 2)
    }

    func testOnlyEmojiStillAllowsFollowUpAndStopInQuestionIsNotACommand() async {
        let server = MockServer(json: #"{"ok":true,"reply":"👍🏻😊"}"#)
        var shown = [String]()
        let output = await VoiceQuestion.run("如何结束聊天？", load: fixture, transport: { await server.receive($0) },
                                             followUp: { answer in
            shown.append(answer)
            return "结束"
        })
        XCTAssertEqual(output, .silent)
        XCTAssertEqual(shown, [""])
        let calls = await server.all()
        XCTAssertEqual(calls.count, 2)
    }
}

extension VoiceQuestionTests {
    func testFastCapabilityCacheIsOptInAndCredentialBound() async throws {
        let cache = VoiceCapabilitiesCache(lifetime: 60)
        let credential = try fixture()
        cache.write(.localMaximum,credential:credential,now:100)
        XCTAssertEqual(cache.read(credential,now:159),.localMaximum)
        XCTAssertNil(cache.read(credential,now:160))
        cache.write(.localMaximum,credential:credential,now:200)
        let other = try DialogueCredential(endpoint:"https://example.invalid/api/dialogue",token:String(repeating:"c",count:64))
        XCTAssertNil(cache.read(other,now:201))
        XCTAssertNil(cache.read(credential,now:201))
        cache.write(.legacy,credential:credential,now:200)
        XCTAssertNil(cache.read(credential,now:201))
    }

    func testFastHintWarmInvocationSkipsStatusAndAuthFailureNeverReplays() async throws {
        let cache = VoiceCapabilitiesCache()
        let fast = DialogueReply(ok:true,reply:"答案",model:nil,provider:nil,capabilities:.localMaximum,voiceCapabilities:true)
        let json = try XCTUnwrap(String(data:JSONEncoder().encode(fast),encoding:.utf8))
        let server = MockServer(json:json)
        let credential = try fixture()
        let transport: DialogueClient.Transport = { await server.receive($0) }
        let first = await VoiceQuestion.run("你好",load:{credential},transport:transport,capabilityCache:cache)
        let second = await VoiceQuestion.run("晚安",load:{credential},transport:transport,capabilityCache:cache)
        XCTAssertEqual(first,.answer("答案"))
        XCTAssertEqual(second,.answer("答案"))
        let calls = await server.all()
        let modes = try calls.map { try JSONDecoder().decode([String:String].self,from:XCTUnwrap($0.httpBody))["mode"] }
        XCTAssertEqual(modes,["status","ask","ask"])
        XCTAssertTrue(calls.allSatisfy {$0.value(forHTTPHeaderField:DialogueClient.voiceHintHeader) == "voice"})
        let refused = MockServer(status:401)
        let result = await VoiceQuestion.run("问题",load:{credential},transport:{await refused.receive($0)},capabilityCache:cache)
        XCTAssertEqual(result,.needsConnection)
        let rejected = await refused.all()
        XCTAssertEqual(rejected.count,1)
        XCTAssertNil(cache.read(credential))
    }
}
