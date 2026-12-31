import Foundation
import XCTest
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

final class DirectAPITests: XCTestCase {
    private actor MockTransport {
        var requests: [URLRequest] = []
        var responses: [(String, Int)]
        init(_ responses: [(String, Int)]) { self.responses = responses }
        func handle(_ request: URLRequest) throws -> (Data, HTTPURLResponse) {
            requests.append(request)
            guard !responses.isEmpty else { throw DialogueError.invalidResponse }
            let (body, status) = responses.removeFirst()
            return (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
        }
        func calls() -> [URLRequest] { requests }
    }
    private func credential(_ wire: DirectAPIProtocol = .openAI, model: String = "mock-model",
                            images: Bool = false, maxTokens: Int? = nil) throws -> DirectAPICredential {
        try DirectAPICredential(base: "https://fixture.invalid/custom/v1/", key: "test-opaque-key", model: model,
                                allowsImages: images, wireProtocol: wire, nativeMaxTokens: maxTokens)
    }
    private func prior() -> [Turn] {
        [Turn(id: UUID(), createdAt: Date(), prompt: "旧问题", reply: "完整回答", model: nil, provider: nil, attachmentKind: nil, state: .completed),
         Turn(id: UUID(), createdAt: Date(), prompt: "未完成", reply: nil, model: nil, provider: nil, attachmentKind: nil, state: .failed)]
    }
    private func payload(_ request: URLRequest) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: XCTUnwrap(request.httpBody)) as? [String: Any])
    }
    func testSecureBaseAndKeyValidation() throws {
        XCTAssertEqual(try DirectAPICredential.normalizedBase("https://fixture.invalid").absoluteString, "https://fixture.invalid")
        XCTAssertEqual(try DirectAPICredential.normalizedBase("https://fixture.invalid/api/v1/chat/completions").absoluteString, "https://fixture.invalid/api/v1")
        XCTAssertEqual(try DirectAPICredential.normalizedBase("https://fixture.invalid",wireProtocol:.gemini).absoluteString, "https://fixture.invalid")
        for bad in ["http://fixture.invalid/v1", "https://user:pass@fixture.invalid/v1", "https://fixture.invalid/v1?key=x", "https://fixture.invalid/v1#x", "https://fixture.invalid/../v1", "https://fixture.invalid/v1%2f", "https://fixture.invalid//v1"] {
            XCTAssertThrowsError(try DirectAPICredential.normalizedBase(bad), bad)
        }
        XCTAssertEqual(try DirectAPICredential.normalizedKey(" Bearer test-opaque-key "), "test-opaque-key")
        XCTAssertThrowsError(try DirectAPICredential.normalizedKey("a\nb"))
        XCTAssertThrowsError(try credential(.gemini, model: "models/../secret"))
    }
    func testOfficialPresetsAreEditableAndValidated() throws {
        for preset in DirectAPIPreset.allCases where preset != .custom {
            XCTAssertNotNil(preset.documentationURL)
            let normalized = try DirectAPICredential.normalizedBase(preset.baseURL, wireProtocol: preset.wireProtocol)
            XCTAssertEqual(normalized.absoluteString, preset.baseURL, preset.title)
        }
        let direct = DirectAPIClient(credential: try DirectAPICredential(base: DirectAPIPreset.deepSeek.baseURL, key: "fixture-key", model: "fixture"))
        XCTAssertEqual(try direct.request(prompt: "测试", previous: []).url?.absoluteString, "https://api.deepseek.com/chat/completions")
    }
    func testDirectImageRequiresOptInAndConsent() throws {
        let bytes=Data([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1])
        let image=try Attachment(mimeType:"image/png",data:bytes,name:"fixture.png")
        let denied=DirectAPIClient(credential:try credential())
        XCTAssertThrowsError(try denied.request(prompt:"测试",previous:[],attachment:image,consent:true)){XCTAssertEqual($0 as? DirectAPIError,.imagesNotEnabled)}
        for wire in DirectAPIProtocol.allCases {
            let allowed=DirectAPIClient(credential:try credential(wire,model:"mock-model",images:true,maxTokens:4096))
            XCTAssertThrowsError(try allowed.request(prompt:"测试",previous:[],attachment:image)){XCTAssertEqual($0 as? DialogueError,.consentRequired)}
            let body=String(decoding:try XCTUnwrap(allowed.request(prompt:"测试",previous:[],attachment:image,consent:true).httpBody),as:UTF8.self)
            XCTAssertTrue(body.contains("image/png"),wire.title)
            XCTAssertTrue(body.contains(bytes.base64EncodedString()),wire.title)
        }
    }
    func testIndependentProviderProfilesAndDeletion() throws {
        let first = DirectAPIProfile(name: "甲", credential: try credential())
        let second = DirectAPIProfile(name: "乙", credential: try credential(.gemini,model:"models/mock"))
        var profiles = DirectAPIProfiles()
        profiles.save(first); profiles.save(second)
        XCTAssertEqual(profiles.selected, second)
        try profiles.select(first.id); XCTAssertEqual(profiles.selected, first)
        XCTAssertEqual(try JSONDecoder().decode(DirectAPIProfiles.self, from: JSONEncoder().encode(profiles)), profiles)
        profiles.remove(second.id)
        XCTAssertEqual(profiles.selected, first)
        profiles.remove(first.id)
        XCTAssertNil(profiles.selected)
    }
    func testOpenAIModelListPagesNoInference() async throws {
        let server=MockTransport([(#"{"data":[{"id":"m1"},{"id":"duplicate"}],"has_more":true,"last_id":"p1"}"#,200),
                                  (#"{"data":[{"id":"duplicate"},{"id":"m2"}]}"#,200)])
        let list=try await DirectAPIClient.discover(base:"https://fixture.invalid/api/v1",key:"test-opaque-key",transport:{ try await server.handle($0) })
        XCTAssertEqual(list.map(\.id), ["m1","duplicate","m2"])
        let calls=await server.calls();XCTAssertEqual(calls.count,2)
        XCTAssertEqual(calls[0].url?.absoluteString,"https://fixture.invalid/api/v1/models")
        XCTAssertEqual(calls[1].url?.query,"after=p1")
        for call in calls {
            XCTAssertEqual(call.httpMethod,"GET"); XCTAssertNil(call.httpBody)
            XCTAssertEqual(call.value(forHTTPHeaderField:"Authorization"),"Bearer test-opaque-key")
        }
    }
    func testOpenAIRequestAndCompleteHistory() async throws {
        let server=MockTransport([(#"{"model":"actual","choices":[{"message":{"content":"全部回答"},"finish_reason":"length"}]}"#,200)])
        let client=DirectAPIClient(credential:try credential(),transport:{try await server.handle($0)})
        let prepared=try client.request(prompt:"现在",previous:prior())
        let body=try payload(prepared)
        XCTAssertNil(body["max_tokens"]); XCTAssertEqual(body["model"] as? String,"mock-model")
        let msgs=try XCTUnwrap(body["messages"] as? [[String: String]])
        XCTAssertEqual(msgs.map{$0["content"]},["旧问题","完整回答","现在"])
        let reply=try await client.execute(request:prepared)
        XCTAssertEqual(reply.reply,"全部回答");XCTAssertEqual(reply.model,"actual");XCTAssertEqual(reply.truncated,true)
        let calls=await server.calls();XCTAssertEqual(calls.count,1)
        XCTAssertEqual(calls[0].url?.path,"/custom/v1/chat/completions")
        var tampered=prepared;tampered.url=URL(string:"https://other.invalid/chat/completions")
        do{_ = try await client.execute(request:tampered);XCTFail("credential escaped origin")}catch{XCTAssertEqual(error as? DialogueError,.invalidEndpoint)}
        let still=await server.calls();XCTAssertEqual(still.count,1)
    }
    func testGeminiUsesHeaderAndFiltersNonGenerationModels() async throws {
        let server=MockTransport([(#"{"models":[{"name":"models/embed","supportedGenerationMethods":["embedContent"]},{"name":"models/chat","supportedGenerationMethods":["generateContent"]}],"nextPageToken":"next+/="}"#,200),
                                  (#"{"models":[{"name":"models/chat2","supportedGenerationMethods":["generateContent"]}]}"#,200),
                                  (#"{"modelVersion":"actual","candidates":[{"content":{"parts":[{"text":"private thinking","thought":true},{"text":"visible"},{"text":" answer"}]},"finishReason":"STOP"}]}"#,200)])
        let transport: DirectAPIClient.Transport={try await server.handle($0)}
        let models=try await DirectAPIClient.discover(base:"https://fixture.invalid/v1beta",key:"test-opaque-key",wireProtocol:.gemini,transport:transport)
        XCTAssertEqual(models.map(\.id),["models/chat","models/chat2"])
        let client=DirectAPIClient(credential:try credential(.gemini,model:models[0].id),transport:transport)
        let req=try client.request(prompt:"现在",previous:prior())
        XCTAssertEqual(req.url?.path,"/custom/v1/models/chat:generateContent")
        let body=try payload(req);let contents=try XCTUnwrap(body["contents"] as? [[String:Any]])
        XCTAssertEqual(contents.compactMap{$0["role"] as? String},["user","model","user"])
        XCTAssertNil(body["generationConfig"])
        let reply=try await client.execute(request:req)
        XCTAssertEqual(reply.reply,"visible answer")
        let calls=await server.calls();XCTAssertEqual(calls.count,3)
        XCTAssertTrue(calls[1].url?.absoluteString.contains("next%2B") == true)
        for request in calls {
            XCTAssertEqual(request.value(forHTTPHeaderField:"x-goog-api-key"),"test-opaque-key")
            XCTAssertNil(request.value(forHTTPHeaderField:"Authorization"))
            XCTAssertFalse(request.url!.absoluteString.contains("test-opaque-key"))
        }
    }
    func testClaudeAdvertisedMaxAndBufferedCompleteSSE() async throws {
        let events = [
            #"data: {"type":"message_start","message":{"model":"actual-claude"}}"#,
            #"data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"ignored"}}"#,
            #"data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"完整"}}"#,
            #"data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"回答"}}"#,
            #"data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}"#,
            #"data: {"type":"message_stop"}"#
        ].joined(separator:"\r\n\r\n")+"\r\n\r\n"
        let server=MockTransport([(#"{"data":[{"id":"claude","max_tokens":128000,"display_name":"Claude","capabilities":{"image_input":{"supported":true}}}]}"#,200),
                                  (events,200)])
        let transport:DirectAPIClient.Transport={try await server.handle($0)}
        let models=try await DirectAPIClient.discover(base:"https://fixture.invalid/v1",key:"test-opaque-key",wireProtocol:.anthropic,transport:transport)
        let model=try XCTUnwrap(models.first);XCTAssertEqual(model.maxTokens,128000);XCTAssertEqual(model.imageSupported,true)
        let client=DirectAPIClient(credential:try credential(.anthropic,model:model.id,maxTokens:model.maxTokens),transport:transport)
        let req=try client.request(prompt:"现在",previous:prior())
        XCTAssertEqual(req.url?.path,"/custom/v1/messages")
        XCTAssertEqual(try payload(req)["max_tokens"] as? Int,128000)
        XCTAssertEqual(req.value(forHTTPHeaderField:"anthropic-version"),"2026-10-21")
        let reply=try await client.execute(request:req)
        XCTAssertEqual(reply.reply,"完整回答");XCTAssertEqual(reply.model,"actual-claude")
        let calls=await server.calls();XCTAssertEqual(calls.count,2)
        XCTAssertEqual(calls[0].httpMethod,"GET")
        let unconfigured=DirectAPIClient(credential:try credential(.anthropic))
        XCTAssertThrowsError(try unconfigured.request(prompt:"现在",previous:[])){XCTAssertEqual($0 as? DirectAPIError,.missingAnthropicOutputLimit)}
        let interrupted=MockTransport([(String(events.prefix(200)),200)])
        let incomplete=DirectAPIClient(credential:try credential(.anthropic,model:model.id,maxTokens:model.maxTokens),transport:{try await interrupted.handle($0)})
        do {_=try await incomplete.execute(request:try incomplete.request(prompt:"测试",previous:[]));XCTFail("Incomplete SSE accepted")}catch{}
    }
    func testResponseFailureDoesNotAutomaticallyRetry() async throws {
        let server=MockTransport([("{}",500)])
        let client=DirectAPIClient(credential:try credential(),transport:{try await server.handle($0)})
        do{_=try await client.execute(request:try client.request(prompt:"测试",previous:[]));XCTFail("expected error")}catch{}
        let calls=await server.calls();XCTAssertEqual(calls.count,1)
    }
    func testDirectWorkerPreparesWithoutAnyNetworkAndExecutesOnce() async throws {
        let profile=DirectAPIProfile(name:"Mock",credential:try credential())
        let server=MockTransport([(#"{"choices":[{"message":{"content":"回答"},"finish_reason":"stop"}]}"#,200)])
        let worker=DialogueRequestWorker()
        let prepared=try await worker.prepareDirect(original:"测试",previous:prior(),attachment:nil,consent:false,profileID:profile.id,
                                                    loadProfile:{profile},transport:{try await server.handle($0)})
        let before=await server.calls();XCTAssertTrue(before.isEmpty)
        let response=try await worker.execute(prepared);XCTAssertEqual(response.reply,"回答")
        let after=await server.calls();XCTAssertEqual(after.count,1)
        XCTAssertEqual(after[0].httpMethod,"POST")
    }
}
