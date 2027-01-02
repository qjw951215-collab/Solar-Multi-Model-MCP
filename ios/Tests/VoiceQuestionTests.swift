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
        XCTAssertEqual(output, .completed(transcript:"第1轮\n用户：我叫小明\n助手：你好！😊\n\n第2轮\n用户：我叫什么？\n助手：你好！😊\n\n第3轮\n用户：把名字拼出来\n助手：你好！😊"))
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
            if ["结束。","結束對話","退出","Stop!"].contains(next){
                XCTAssertEqual(result,.completed(transcript:"第1轮\n用户：同一个问题\n助手：合成测试"))
            }else{XCTAssertEqual(result,.silent)}
            let calls = await server.all()
            XCTAssertEqual(calls.count, 2)
        }
    }

    func testHostTimeoutAfterAnsweredTurnNeverProducesCompletedTranscript() async {
        let server=MockServer()
        let output=await VoiceQuestion.run("第一问",load:fixture,transport:{await server.receive($0)},followUp:{_ in
            throw URLError(.timedOut)
        })
        XCTAssertEqual(output,.silent)
        let calls=await server.all()
        XCTAssertEqual(calls.count,2)
    }

    func testNativeCompletedTranscriptSpeechFallbackKeepsTurnsWithoutEmoji() {
        let raw="第1轮\n用户：问题1\n助手：**答案1**！😊\n\n第2轮\n用户：问题2\n助手：答案2👍🏻"
        let spoken=SpeechPlanner.cleaned(raw,language:SpeechPlanner.language(raw))
        XCTAssertTrue(spoken.contains("第1轮\n用户：问题1\n助手：答案1！"))
        XCTAssertTrue(spoken.contains("第2轮\n用户：问题2\n助手：答案2"))
        XCTAssertFalse(spoken.contains("😊"))
        XCTAssertFalse(spoken.contains("👍🏻"))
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
        XCTAssertEqual(output,.completed(transcript:"第1轮\n用户：如何结束聊天？\n助手：👍🏻😊"))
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

extension VoiceQuestionTests {
    private func directFixture(id: UUID = UUID(), base: String = "https://voice.invalid/v1",
                               key: String = "fixture-key-direct", model: String = "voice-mock",
                               wire: DirectAPIProtocol = .openAI, maxTokens: Int? = nil) throws -> DirectAPIProfile {
        DirectAPIProfile(id:id,name:"Mock voice",
            credential:try DirectAPICredential(base:base,key:key,model:model,wireProtocol:wire,nativeMaxTokens:maxTokens))
    }

    private actor DirectVoiceMock {
        private var requests: [URLRequest] = []
        private let response: String
        private let status: Int
        init(_ response: String = #"{"model":"voice-mock","choices":[{"message":{"content":"**你好**！😊"},"finish_reason":"stop"}]}"#,status: Int = 200) {
            self.response=response;self.status=status
        }
        func call(_ request: URLRequest) -> (Data, HTTPURLResponse) {
            requests.append(request)
            return (Data(response.utf8),HTTPURLResponse(url:request.url!,statusCode:status,httpVersion:nil,headerFields:nil)!)
        }
        func all() -> [URLRequest] { requests }
    }

    /// Same entry point used by AskXTIntent, exercising three direct turns,
    /// fresh invocation context, native selection, and spoken emoji cleanup.
    func testSelectedDirectVoiceThreeTurnsWithoutMCPOrDiscoveryAndFreshStart() async throws {
        let profile=try directFixture()
        let server=DirectVoiceMock()
        var followed=[String]()
        var mcpLoads=0
        let output=await VoiceQuestion.runSelected("我叫小明",loadMode:{.direct},
            load:{mcpLoads+=1;return nil},loadDirect:{profile},
            transport:{_ in XCTFail("Direct voice must not call MCP");throw DialogueError.notConfigured},
            directTransport:{await server.call($0)},followUp:{ answer in
                followed.append(answer)
                switch followed.count {case 1:return "我叫什么？";case 2:return "再说一次";default:return "结束。"}
            })
        XCTAssertEqual(output,.completed(transcript:"第1轮\n用户：我叫小明\n助手：**你好**！😊\n\n第2轮\n用户：我叫什么？\n助手：**你好**！😊\n\n第3轮\n用户：再说一次\n助手：**你好**！😊"))
        XCTAssertEqual(mcpLoads,0)
        XCTAssertEqual(followed,["你好！","你好！","你好！"])
        let fresh=await VoiceQuestion.runSelected("新问题",loadMode:{.direct},loadDirect:{profile},directTransport:{await server.call($0)})
        XCTAssertEqual(fresh,.answer("你好！"))
        let calls=await server.all()
        XCTAssertEqual(calls.count,4)
        XCTAssertTrue(calls.allSatisfy{$0.url?.absoluteString=="https://voice.invalid/v1/chat/completions" && $0.httpMethod=="POST"})
        XCTAssertTrue(calls.allSatisfy{$0.value(forHTTPHeaderField:"Authorization")=="Bearer fixture-key-direct"})
        XCTAssertTrue(calls.allSatisfy{$0.value(forHTTPHeaderField:DialogueClient.voiceHintHeader)==nil})
        let payloads=try calls.map{try XCTUnwrap(JSONSerialization.jsonObject(with:XCTUnwrap($0.httpBody)) as? [String:Any])}
        XCTAssertTrue(payloads.allSatisfy{$0["model"] as? String=="voice-mock" && $0["max_tokens"]==nil && $0["mode"]==nil})
        let bodies=try payloads.map{try XCTUnwrap($0["messages"] as? [[String:String]])}
        XCTAssertEqual(bodies[0],[["role":"user","content":"我叫小明"]])
        XCTAssertEqual(bodies[1].map{$0["role"]},["user","assistant","user"])
        XCTAssertEqual(bodies[1].map{$0["content"]},["我叫小明","**你好**！😊","我叫什么？"])
        XCTAssertEqual(bodies[2].map{$0["content"]},["我叫小明","**你好**！😊","我叫什么？","**你好**！😊","再说一次"])
        XCTAssertEqual(bodies[3],[["role":"user","content":"新问题"]])
    }

    func testSelectedModeDoesNotReadOtherCredentialsAndMissingDirectNeverFallsBack() async throws {
        let server=DirectVoiceMock(),mcp=MockServer()
        var mcpLoads=0,directLoads=0
        let missing=await VoiceQuestion.runSelected("问题",loadMode:{.direct},load:{mcpLoads+=1;return try fixture()},
            loadDirect:{directLoads+=1;return nil},transport:{await mcp.receive($0)},directTransport:{await server.call($0)})
        XCTAssertEqual(missing,.needsConnection)
        XCTAssertEqual(mcpLoads,0);XCTAssertEqual(directLoads,1)
        let exit=await VoiceQuestion.runSelected("退出 Siri",loadMode:{.direct},load:{mcpLoads+=1;return nil},
            loadDirect:{directLoads+=1;return nil},transport:{await mcp.receive($0)},directTransport:{await server.call($0)})
        XCTAssertEqual(exit,.silent)
        XCTAssertEqual(directLoads,1)
        let unknown=await VoiceQuestion.runSelected("问题",loadMode:{nil},load:{mcpLoads+=1;return nil},
            loadDirect:{directLoads+=1;return nil},transport:{await mcp.receive($0)},directTransport:{await server.call($0)})
        XCTAssertEqual(unknown,.needsConnection)
        XCTAssertEqual(mcpLoads,0);XCTAssertEqual(directLoads,1)
        let calls=await server.all(),mcpCalls=await mcp.all()
        XCTAssertTrue(calls.isEmpty);XCTAssertTrue(mcpCalls.isEmpty)
        let result=await VoiceQuestion.runSelected("问题",loadMode:{.mcp},load:fixture,
            loadDirect:{XCTFail("MCP should not read direct profile");return nil},transport:{await mcp.receive($0)})
        XCTAssertEqual(result,.answer("合成测试"))
        let finalMCP=await mcp.all()
        XCTAssertEqual(finalMCP.count,2)
    }

    func testSelectedDirectSiriStopsOnModelProviderProfileOrModeChange() async throws {
        let initial=try directFixture()
        let variants=[
            try directFixture(id:initial.id,model:"other-model"),
            try directFixture(id:initial.id,base:"https://different.invalid/v1"),
            try directFixture(id:initial.id,key:"fixture-new-key"),
            try directFixture(id:initial.id,model:"voice-mock",wire:.gemini),
            try directFixture()
        ]
        for next in variants {
            let server=DirectVoiceMock()
            var selection=initial
            let output=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},
                load:{XCTFail("No MCP fallback");return nil},loadDirect:{selection},
                directTransport:{await server.call($0)},followUp:{_ in selection=next;return "第二问"})
            XCTAssertEqual(output,.silent)
            let calls=await server.all()
            XCTAssertEqual(calls.count,1)
            XCTAssertEqual(calls[0].url?.host,"voice.invalid")
        }
        let server=DirectVoiceMock(),mcp=MockServer()
        var mode=AppConnectionMode.direct
        let output=await VoiceQuestion.runSelected("第一问",loadMode:{mode},load:fixture,loadDirect:{initial},
            transport:{await mcp.receive($0)},directTransport:{await server.call($0)},
            followUp:{_ in mode = .mcp;return "第二问"})
        XCTAssertEqual(output,.silent)
        let calls=await server.all(),mcpCalls=await mcp.all()
        XCTAssertEqual(calls.count,1);XCTAssertTrue(mcpCalls.isEmpty)
    }

    private final class VoiceSelectionBox: @unchecked Sendable {
        private let lock=NSLock()
        private var value:DirectAPIProfile
        init(_ value:DirectAPIProfile){self.value=value}
        func read()->DirectAPIProfile{lock.lock();defer{lock.unlock()};return value}
        func replace(_ value:DirectAPIProfile){lock.lock();defer{lock.unlock()};self.value=value}
    }

    func testDirectChangeWhileWaitingSuppressesOldReply() async throws {
        let profile=try directFixture(),next=try directFixture(id:profile.id,model:"other-model")
        let selection=VoiceSelectionBox(profile),server=DirectVoiceMock()
        let output=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{selection.read()},
            directTransport:{request in
                let response=await server.call(request)
                selection.replace(next)
                return response
            },followUp:{_ in XCTFail("Old response should not be spoken after switch");return "再问"})
        XCTAssertEqual(output,.silent)
        let calls=await server.all()
        XCTAssertEqual(calls.count,1)
    }

    func testDirectConnectionGenerationInvalidatesRestoredSelection() async throws {
        let profile=try directFixture()
        let server=DirectVoiceMock()
        var generation="first"
        let result=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},
            loadGeneration:{generation},directTransport:{await server.call($0)},followUp:{_ in
                // User switched away and back; exact profile is now restored
                // but a new selection generation ends the old conversation.
                generation="changed"
                return "第二问"
            })
        XCTAssertEqual(result,.silent)
        let calls=await server.all();XCTAssertEqual(calls.count,1)
    }

    func testDirectAuthTimeoutTruncationAndStaleInputNeverReplay() async throws {
        let profile=try directFixture(),unauthorized=DirectVoiceMock("{}",status:401)
        let denied=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},
            directTransport:{await unauthorized.call($0)},followUp:{_ in XCTFail("Unauthorized reply");return "再问"})
        XCTAssertEqual(denied,.needsConnection)
        let authCalls=await unauthorized.all();XCTAssertEqual(authCalls.count,1)
        let timed=DirectVoiceMock()
        let timeout=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},directTransport:{ request in
            _=await timed.call(request);throw URLError(.timedOut)
        })
        XCTAssertEqual(timeout,.silent)
        let timeCalls=await timed.all();XCTAssertEqual(timeCalls.count,1)

        let truncated=DirectVoiceMock(#"{"choices":[{"message":{"content":"不完整"},"finish_reason":"length"}]}"#)
        let incomplete=await VoiceQuestion.runSelected("问题",loadMode:{.direct},loadDirect:{profile},directTransport:{await truncated.call($0)},
            followUp:{_ in XCTFail("Truncated reply should not be spoken");return "再问"})
        XCTAssertEqual(incomplete,.silent)
        let truncCalls=await truncated.all();XCTAssertEqual(truncCalls.count,1)

        for end in ["结束","退出 Siri","  ","第一问","cancel-test"] {
            let server=DirectVoiceMock()
            let output=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{profile},directTransport:{await server.call($0)},
                followUp:{_ in if end=="cancel-test" { throw CancellationError() }; return end})
            if ["结束","退出 Siri"].contains(end){
                XCTAssertEqual(output,.completed(transcript:"第1轮\n用户：第一问\n助手：**你好**！😊"))
            }else{XCTAssertEqual(output,.silent)}
            let calls=await server.all();XCTAssertEqual(calls.count,1)
        }
    }

    func testDirectVoiceUsesNativeGeminiAndClaudeWireProtocols() async throws {
        let gemini=try directFixture(base:"https://voice.invalid/v1beta",model:"models/mock",wire:.gemini)
        let geminiResponse=DirectVoiceMock(#"{"modelVersion":"mock","candidates":[{"content":{"parts":[{"text":"隐藏思考","thought":true},{"text":"答案😊"}]},"finishReason":"STOP"}]}"#)
        var geminiFollowed=0
        let gem=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{gemini},
            directTransport:{await geminiResponse.call($0)},followUp:{text in
                XCTAssertEqual(text,"答案");geminiFollowed+=1;return geminiFollowed==1 ? "第二问":"结束"
            })
        XCTAssertEqual(gem,.completed(transcript:"第1轮\n用户：第一问\n助手：答案😊\n\n第2轮\n用户：第二问\n助手：答案😊"))
        let gemCalls=await geminiResponse.all()
        XCTAssertEqual(gemCalls.count,2)
        XCTAssertTrue(gemCalls.allSatisfy{$0.url?.path=="/v1beta/models/mock:generateContent" && $0.value(forHTTPHeaderField:"x-goog-api-key")=="fixture-key-direct" && $0.value(forHTTPHeaderField:"Authorization")==nil})
        let gemPayload=try XCTUnwrap(JSONSerialization.jsonObject(with:XCTUnwrap(gemCalls.last?.httpBody)) as? [String:Any])
        let contents=try XCTUnwrap(gemPayload["contents"] as? [[String:Any]])
        XCTAssertEqual(contents.compactMap{$0["role"] as? String},["user","model","user"])

        let claude=try directFixture(model:"claude-mock",wire:.anthropic,maxTokens:128000)
        let events=[
            #"data: {"type":"message_start","message":{"model":"claude-mock"}}"#,
            #"data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"答案😊"}}"#,
            #"data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}"#,
            #"data: {"type":"message_stop"}"#
        ].joined(separator:"\n\n")+"\n\n"
        let claudeResponse=DirectVoiceMock(events)
        var claudeFollowed=0
        let cla=await VoiceQuestion.runSelected("第一问",loadMode:{.direct},loadDirect:{claude},
            directTransport:{await claudeResponse.call($0)},followUp:{text in
                XCTAssertEqual(text,"答案");claudeFollowed+=1;return claudeFollowed==1 ? "第二问":"结束"
            })
        XCTAssertEqual(cla,.completed(transcript:"第1轮\n用户：第一问\n助手：答案😊\n\n第2轮\n用户：第二问\n助手：答案😊"))
        let claCalls=await claudeResponse.all()
        XCTAssertEqual(claCalls.count,2)
        XCTAssertTrue(claCalls.allSatisfy{$0.url?.path=="/v1/messages" && $0.value(forHTTPHeaderField:"anthropic-version")=="2026-10-21"})
        let claPayload=try XCTUnwrap(JSONSerialization.jsonObject(with:XCTUnwrap(claCalls.last?.httpBody)) as? [String:Any])
        XCTAssertEqual(claPayload["max_tokens"] as? Int,128000)
        XCTAssertEqual((claPayload["messages"] as? [[String:String]])?.map{$0["role"]},["user","assistant","user"])
    }

    func testMCPVoiceChangingToDirectStopsInsteadOfForwarding() async throws {
        let direct=try directFixture(),server=MockServer(),directServer=DirectVoiceMock()
        var mode=AppConnectionMode.mcp
        let result=await VoiceQuestion.runSelected("第一问",loadMode:{mode},load:fixture,loadDirect:{direct},
            transport:{await server.receive($0)},directTransport:{await directServer.call($0)},
            followUp:{_ in mode = .direct;return "第二问"})
        XCTAssertEqual(result,.silent)
        let calls=await server.all(),directCalls=await directServer.all()
        XCTAssertEqual(calls.count,2);XCTAssertTrue(directCalls.isEmpty)
    }
}


extension VoiceQuestionTests {
    func testCompletedTranscriptRetainsAllTurnsEvenWhenMCPContextOmitsOldOnes() async throws {
        let raw=String(repeating:"完整回答。",count:650)+"😊"
        let json=try XCTUnwrap(String(data:JSONEncoder().encode(DialogueReply(ok:true,reply:raw,model:nil,provider:nil)),encoding:.utf8))
        let server=MockServer(json:json)
        var shown=[String]()
        let result=await VoiceQuestion.run("第一问",load:fixture,transport:{await server.receive($0)},followUp:{answer in
            shown.append(answer);return shown.count==1 ? "第二问":"结束"
        })
        XCTAssertEqual(shown.count,2)
        XCTAssertFalse(shown[0].contains("😊"))
        XCTAssertEqual(result,.completed(transcript:"第1轮\n用户：第一问\n助手：\(raw)\n\n第2轮\n用户：第二问\n助手：\(raw)"))
        let calls=await server.all()
        XCTAssertEqual(calls.count,3)
        let last=try JSONDecoder().decode([String:String].self,from:XCTUnwrap(calls.last?.httpBody))
        XCTAssertEqual(last["prompt"],"第二问","Negotiated legacy context may omit old turns, not final transcript")
    }

    func testExplicitEndAfterSelectionChangedDoesNotExposeTranscript() async throws {
        let server=MockServer()
        var current=try fixture()
        let result=await VoiceQuestion.run("第一问",load:{current},transport:{await server.receive($0)},followUp:{_ in
            current=try DialogueCredential(endpoint:"https://other.invalid/api/dialogue",token:String(repeating:"a",count:64))
            return "结束"
        })
        XCTAssertEqual(result,.silent)
        let calls=await server.all();XCTAssertEqual(calls.count,2)
    }
}
