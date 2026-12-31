import XCTest
import Foundation
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

actor MockServer {
    var requests:[URLRequest]=[]
    let status:Int
    let response:Data
    init(status:Int=200,json:String="{\"ok\":true,\"reply\":\"合成测试\",\"model\":\"fixture\",\"provider\":\"fixture-provider\"}"){self.status=status;self.response=Data(json.utf8)}
    func receive(_ request:URLRequest)->(Data,HTTPURLResponse){
        requests.append(request)
        return(response,HTTPURLResponse(url:request.url!,statusCode:status,httpVersion:"HTTP/1.1",headerFields:["Content-Type":"application/json"])!)
    }
    func all()->[URLRequest]{requests}
}
final class CoreTests:XCTestCase{
    let token=String(repeating:"a",count:64)
    private func config()throws->DialogueCredential{try DialogueCredential(endpoint:"https://example.invalid/api/dialogue",token:token)}

    func testSpeechVoiceQualityLanguageAndFallback(){
        let voices=[
            SpeechVoiceCandidate(identifier:"zh-default",language:"zh-CN",quality:0,female:true),
            SpeechVoiceCandidate(identifier:"zh-enhanced",language:"zh-CN",quality:1,female:true),
            SpeechVoiceCandidate(identifier:"tw-premium",language:"zh-TW",quality:2,female:true),
            SpeechVoiceCandidate(identifier:"male-premium",language:"zh-CN",quality:2,female:false),
            SpeechVoiceCandidate(identifier:"cantonese-premium",language:"zh-HK",quality:2,female:true),
            SpeechVoiceCandidate(identifier:"en-premium",language:"en-US",quality:2,female:true)]
        XCTAssertEqual(SpeechPlanner.chooseVoice(voices,language:"zh-CN"),"tw-premium")
        XCTAssertEqual(SpeechPlanner.chooseVoice(voices,language:"zh-CN",preferred:"zh-enhanced"),"zh-enhanced")
        XCTAssertEqual(SpeechPlanner.chooseVoice(voices,language:"zh-CN",preferred:"missing"),"tw-premium")
        XCTAssertEqual(SpeechPlanner.chooseVoice(voices,language:"en-US",preferred:"zh-enhanced"),"en-premium")
        XCTAssertEqual(SpeechPlanner.chooseVoice(voices.filter{!$0.female},language:"zh-CN"),"male-premium")
        XCTAssertNil(SpeechPlanner.chooseVoice(voices,language:"ja-JP"))
        XCTAssertEqual(SpeechPlanner.language("你好，今天我们一起聊聊 Solar 的新功能。"),"zh-CN")
        XCTAssertEqual(SpeechPlanner.language("Hello, this is a simple English sentence."),"en-US")
        XCTAssertEqual(SpeechPlanner.language("こんにちは、今日もいい天気ですね。"),"ja-JP")
        XCTAssertEqual(SpeechPlanner.language("안녕하세요. 오늘은 좋은 날입니다."),"ko-KR")
    }
    func testSpeechCleanupAndNaturalSegmentation(){
        let fence=String(repeating:"\u{60}",count:3)
        let original="# 标题\n**你好**，[说明](https://example.invalid/help)！\n"+fence+"swift\nlet a=1\n"+fence+"\n网址 https://example.invalid/z。数字3.14。结束？"
        let cleaned=SpeechPlanner.cleaned(original,language:"zh-CN")
        XCTAssertTrue(cleaned.contains("标题"));XCTAssertTrue(cleaned.contains("你好，说明！"))
        XCTAssertTrue(cleaned.contains("代码略"));XCTAssertTrue(cleaned.contains("链接"))
        XCTAssertFalse(cleaned.contains("https://"));XCTAssertFalse(cleaned.contains("**"));XCTAssertFalse(cleaned.contains("let a"))
        XCTAssertTrue(original.contains("https://"))
        let parts=SpeechPlanner.segments(cleaned)
        XCTAssertTrue(parts.contains(where:{$0.text.contains("3.14")}))
        XCTAssertTrue(parts.allSatisfy{!$0.text.isEmpty && $0.pauseAfter>=0})
        XCTAssertGreaterThan(parts.count,2)
        let long=String(repeating:"林",count:1200)
        let longParts=SpeechPlanner.segments(long)
        XCTAssertTrue(longParts.allSatisfy{$0.text.count<=220})
        XCTAssertEqual(longParts.map{$0.text}.joined(),long)
        XCTAssertTrue(SpeechPlanner.segments(" \n ").isEmpty)
    }
    func testSpeechPlaybackStopReplaceAndStaleCallbacks(){
        var tracker=SpeechPlaybackTracker<Int>()
        tracker.begin([1,2,3])
        XCTAssertFalse(tracker.finished(1))
        XCTAssertFalse(tracker.finished(2))
        XCTAssertTrue(tracker.finished(3))
        XCTAssertFalse(tracker.finished(3))
        tracker.begin([4,5]);tracker.stop()
        XCTAssertFalse(tracker.cancelled(4));XCTAssertFalse(tracker.finished(5))
        tracker.begin([6,7]);tracker.begin([8,9])
        XCTAssertFalse(tracker.finished(6));XCTAssertFalse(tracker.cancelled(7))
        XCTAssertFalse(tracker.finished(8));XCTAssertTrue(tracker.cancelled(9))
        XCTAssertFalse(tracker.finished(9));XCTAssertTrue(tracker.pending.isEmpty)
    }

    func testStrictCredential()throws{
        XCTAssertEqual(Credentials.account,"dialogue-endpoint-v2")
        XCTAssertNotEqual(Credentials.account,"dialogue-endpoint-v1")
        XCTAssertEqual(try config().endpoint.absoluteString,"https://example.invalid/api/dialogue")
        for invalid in ["http://example.invalid/api/dialogue","https://alice@example.invalid/api/dialogue","https://example.invalid/api/dialogue?q=1","https://example.invalid/api/dialogue#x","https://example.invalid/monitor","https://example.invalid/api/siri","https://example.invalid/api/dialogue/","https://example.invalid:1234/api/dialogue"]{
            XCTAssertThrowsError(try DialogueCredential(endpoint:invalid,token:token),invalid)
        }
        for invalid in [token+"\n",token+"\r\n",String(repeating:"g",count:64),String(repeating:"Ａ",count:64),String(repeating:"a",count:63)]{
            XCTAssertThrowsError(try DialogueCredential(endpoint:"https://example.invalid/api/dialogue",token:invalid))
        }
    }
    private func connectionCode(_ value:[String:Any])throws->String {
        let bytes=try JSONSerialization.data(withJSONObject:value,options:[.sortedKeys])
        return "XT2."+bytes.base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
    func testConnectionCodeLocalDecodeAndStatusOnlyActivation() async throws {
        let endpoint="https://example.invalid/api/dialogue"
        let code=try connectionCode(["endpoint":endpoint,"token":token])
        let decoded=try XTConnectionCode.decode("  "+code+"\n")
        XCTAssertEqual(decoded.endpoint.absoluteString,endpoint);XCTAssertEqual(decoded.token,token)
        let server=MockServer()
        var authenticated=false,writes=0
        try await ConnectionSetup.activate(code:code,authenticate:{authenticated=true},transport:{request in
            XCTAssertTrue(authenticated);return await server.receive(request)
        },save:{credential in
            XCTAssertTrue(authenticated);XCTAssertEqual(credential.endpoint.absoluteString,endpoint);XCTAssertEqual(credential.token,self.token);writes+=1
        })
        let requests=await server.all()
        XCTAssertEqual(requests.count,1);XCTAssertEqual(writes,1)
        XCTAssertEqual(requests.first?.url?.absoluteString,endpoint)
        XCTAssertEqual(requests.first?.value(forHTTPHeaderField:"Authorization"),"Bearer "+token)
        let body=try JSONSerialization.jsonObject(with:requests[0].httpBody!) as? [String:String]
        XCTAssertEqual(body,["mode":"status"])
    }
    func testConnectionCodeInvalidBeforeAuthenticationOrTransport() async throws {
        let server=MockServer()
        let endpoint="https://example.invalid/api/dialogue"
        let values:[[String:Any]]=[
            ["endpoint":"http://example.invalid/api/dialogue","token":token],
            ["endpoint":"https://example.invalid/mcp","token":token],
            ["endpoint":endpoint+"?key=x","token":token],
            ["endpoint":"https://alice@example.invalid/api/dialogue","token":token],
            ["endpoint":endpoint,"token":"short"],
            ["endpoint":endpoint,"token":token,"extra":true],
            ["endpoint":endpoint],
        ]
        var invalid=["XT2.invalid","XT2.a","XT2.%%%","XT1."+String(try connectionCode(["endpoint":endpoint,"token":token]).dropFirst(4)),String(repeating:"x",count:5000)]
        invalid += try values.map{try connectionCode($0)}
        for value in invalid {
            do {
                try await ConnectionSetup.activate(code:value,authenticate:{XCTFail("Invalid code must not authenticate")},transport:{request in await server.receive(request)},save:{_ in XCTFail("Invalid code must not save")})
                XCTFail("Invalid code accepted")
            } catch {XCTAssertEqual(error as? DialogueError,.invalidConnectionCode)}
        }
        let requests=await server.all();XCTAssertTrue(requests.isEmpty)
    }
    func testInAppSetupNormalizesAndSavesOnlyAfterStatus()async throws{
        let server=MockServer()
        var saved:DialogueCredential?
        var authenticated=false
        try await ConnectionSetup.activate(endpoint:"https://example.invalid/api/dialogue",rawToken:" Bearer  "+String(token.prefix(32))+" "+String(token.suffix(32))+"\n",authenticate:{authenticated=true},transport:{request in await server.receive(request)},save:{value in XCTAssertTrue(authenticated);saved=value})
        XCTAssertEqual(saved?.token,token)
        let requests=await server.all();XCTAssertEqual(requests.count,1)
        let body=try JSONSerialization.jsonObject(with:requests[0].httpBody!) as! [String:Any]
        XCTAssertEqual(body.count,1);XCTAssertEqual(body["mode"] as? String,"status")
        XCTAssertEqual(requests[0].value(forHTTPHeaderField:"Authorization"),"Bearer "+token)
    }
    func testInAppSetupFailClosed()async throws{
        let server=MockServer(),denied=MockServer(status:401),unconfigured=MockServer(status:503)
        var writes=0
        for invalid in ["invalid","Bearer "+token+"!",String(repeating:"Ａ",count:64)]{
            do{try await ConnectionSetup.activate(endpoint:"https://example.invalid/api/dialogue",rawToken:invalid,authenticate:{XCTFail("Invalid input must not authenticate")},transport:{request in await server.receive(request)},save:{_ in writes+=1});XCTFail("invalid input accepted")}catch{}
        }
        do{try await ConnectionSetup.activate(endpoint:"https://example.invalid/api/dialogue",rawToken:token,authenticate:{throw DialogueError.deviceAuthentication},transport:{request in await server.receive(request)},save:{_ in writes+=1});XCTFail("auth expected to fail")}catch{XCTAssertEqual(error as? DialogueError,.deviceAuthentication)}
        let unopened=await server.all();XCTAssertTrue(unopened.isEmpty)
        do{try await ConnectionSetup.activate(endpoint:"https://example.invalid/api/dialogue",rawToken:token,authenticate:{},transport:{request in await denied.receive(request)},save:{_ in writes+=1});XCTFail("status expected to fail")}catch{XCTAssertEqual(error as? DialogueError,.authentication)}
        let attempts=await denied.all();XCTAssertEqual(attempts.count,1)
        do{try await ConnectionSetup.activate(endpoint:"https://example.invalid/api/dialogue",rawToken:token,authenticate:{},transport:{request in await unconfigured.receive(request)},save:{_ in writes+=1});XCTFail("unconfigured service expected")}catch{XCTAssertEqual(error as? DialogueError,.serviceNotConfigured)}
        let unavailable=await unconfigured.all();XCTAssertEqual(unavailable.count,1)
        XCTAssertEqual(writes,0)
    }
    func testReadOnlyStatusAndOneAsk()async throws{
        let server=MockServer(),client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        try await client.verifyStatus()
        let reply=try await client.ask(prompt:"合成问题")
        XCTAssertEqual(reply.model,"fixture");XCTAssertEqual(reply.provider,"fixture-provider")
        let reqs=await server.all();XCTAssertEqual(reqs.count,2)
        let status=try JSONSerialization.jsonObject(with:reqs[0].httpBody!) as! [String:Any]
        XCTAssertEqual(status.count,1);XCTAssertEqual(status["mode"] as? String,"status")
        let ask=try JSONSerialization.jsonObject(with:reqs[1].httpBody!) as! [String:Any]
        XCTAssertEqual(ask["mode"] as? String,"ask");XCTAssertEqual(ask["model"] as? String,"auto");XCTAssertEqual(ask["prompt"] as? String,"合成问题")
        XCTAssertEqual(reqs[1].value(forHTTPHeaderField:"Authorization"),"Bearer "+token)
        XCTAssertNil(reqs[1].value(forHTTPHeaderField:"Cookie"))
        XCTAssertTrue(reqs.allSatisfy{$0.value(forHTTPHeaderField:DialogueClient.protocolHeader)=="2"})
        XCTAssertNoThrow(try client.request(prompt:String(repeating:"长",count:20_000)))
        XCTAssertThrowsError(try client.request(prompt:String(repeating:"中",count:2001),capabilities:.legacy))
    }
    func testTransportOnlyHintIsNotVoiceOrFullStatus()async throws {
        let server=MockServer(),client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        _=try await client.fetchTransportCapabilities()
        _=try await client.fetchCapabilities()
        _=try await client.fetchCapabilitiesResponse(voice:true)
        _=try await client.ask(prompt:"合成问题")
        let reqs=await server.all()
        XCTAssertEqual(reqs.count,4)
        XCTAssertEqual(reqs[0].value(forHTTPHeaderField:DialogueClient.voiceHintHeader),"dialogue")
        XCTAssertNil(reqs[1].value(forHTTPHeaderField:DialogueClient.voiceHintHeader))
        XCTAssertEqual(reqs[2].value(forHTTPHeaderField:DialogueClient.voiceHintHeader),"voice")
        XCTAssertNil(reqs[3].value(forHTTPHeaderField:DialogueClient.voiceHintHeader))
        XCTAssertTrue(reqs.allSatisfy{$0.value(forHTTPHeaderField:"Authorization")=="Bearer "+token})
    }
    func testProtocolCapabilitiesAndFullReply()async throws {
        let capabilities=DialogueCapabilities.localMaximum
        let longReply=String(repeating:"完整回答",count:10_000)
        let response=DialogueReply(ok:true,reply:longReply,model:"fixture",provider:nil,capabilities:capabilities,transportTruncated:false)
        let server=MockServer(json:String(decoding:try JSONEncoder().encode(response),as:UTF8.self))
        let client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        let negotiated=try await client.fetchCapabilities()
        XCTAssertEqual(negotiated,capabilities)
        let reply=try await client.execute(request:client.request(prompt:String(repeating:"问",count:10_000),capabilities:negotiated))
        XCTAssertEqual(reply.reply,longReply)
        XCTAssertEqual(reply.transportTruncated,false)
        let records=await server.all()
        XCTAssertEqual(records.count,2)
        XCTAssertTrue(records.allSatisfy{$0.value(forHTTPHeaderField:DialogueClient.protocolHeader)=="2"})
        let legacy=MockServer()
        let legacyClient=DialogueClient(credential:try config(),transport:{request in await legacy.receive(request)})
        let legacyCaps=try await legacyClient.fetchCapabilities()
        XCTAssertEqual(legacyCaps,.legacy)
    }
    func testLargeFullReplyRoundTripAndBoundedHistoryPreview()async throws{
        let body=String(repeating:"完整长回答。",count:60_000)
        let response=DialogueReply(ok:true,reply:body,model:"fixture",provider:"synthetic")
        let data=try JSONEncoder().encode(response)
        XCTAssertGreaterThan(data.count,128*1024)
        let server=MockServer(json:String(decoding:data,as:UTF8.self))
        let client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        let started=ProcessInfo.processInfo.systemUptime
        let received=try await client.ask(prompt:"合成大回答")
        XCTAssertEqual(received.reply,body)
        let requests=await server.all()
        XCTAssertEqual(requests.count,1)
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir),sid=UUID(),tid=UUID()
        _=try await store.begin(sessionID:sid,turnID:tid,prompt:"合成大回答",attachmentKind:nil)
        let incomplete=DialogueReply(ok:true,reply:received.reply,model:received.model,provider:received.provider,truncated:true)
        _=try await store.complete(sessionID:sid,turnID:tid,reply:incomplete)
        let recoveredRows=try await HistoryStore(directory:dir).list()
        let recovered=try XCTUnwrap(recoveredRows.first)
        XCTAssertEqual(recovered.turns.first?.reply,body)
        XCTAssertTrue(recovered.summaryPrefix(180).hasPrefix("［不完整回答］"))
        XCTAssertEqual(recovered.summaryPrefix(180).count,180)
        XCTAssertEqual(recovered.summaryPrefix(4),"［不完整")
        let groups=HistoryProjection.groups([recovered],search:"",newestFirst:true)
        XCTAssertEqual(groups.first?.items.first?.summary.count,180)
        print("SYSTEM_LONG_REPLY_ROUNDTRIP",data.count,ProcessInfo.processInfo.systemUptime-started)
    }
    func testExactEncodedTextAdmissionAndPartialReplyHistory()async throws {
        let client=DialogueClient(credential:try config())
        let caps=DialogueCapabilities(protocolVersion:2,activeProtocol:2,maxTextChars:500,maxTextBytes:200,maxRequestBytes:1024,
            maxMediaBytes:512,maxImageDimension:2048,maxImagePixels:2048*2048,mediaMimeTypes:DialogueCapabilities.supportedMedia,
            maxResponseBytes:nil,maxRequestSeconds:nil,legacyReplyMaxChars:nil)
        let escaped=String(repeating:"\\",count:100)
        XCTAssertTrue(caps.permitsText(escaped))
        XCTAssertThrowsError(try client.request(prompt:escaped,capabilities:caps)){
            XCTAssertEqual($0 as? DialogueError,.invalidPrompt)
        }
        XCTAssertNoThrow(try client.request(prompt:"普通文本",capabilities:caps))
        let wire=#"{"ok":true,"reply":"部分回答","model":"fixture","truncated":true,"transport_truncated":false}"#
        let partial=try JSONDecoder().decode(DialogueReply.self,from:Data(wire.utf8))
        XCTAssertEqual(partial.truncated,true)
        XCTAssertEqual(partial.transportTruncated,false)
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir),sid=UUID(),tid=UUID()
        _=try await store.begin(sessionID:sid,turnID:tid,prompt:"合成问题",attachmentKind:nil)
        _=try await store.complete(sessionID:sid,turnID:tid,reply:partial)
        let loaded=try await HistoryStore(directory:dir).list()
        let recovered=try XCTUnwrap(loaded.first)
        XCTAssertEqual(recovered.turns.first?.truncated,true)
        XCTAssertEqual(recovered.turns.first?.isIncomplete,true)
        XCTAssertTrue(recovered.summary.hasPrefix("［不完整回答］"))
        let context=try PromptContext.make("继续",previous:recovered.turns)
        XCTAssertTrue(context.contains("此前回答不完整，仅供参考"))
        XCTAssertTrue(context.contains("部分回答"))
    }
    func testMediaConsentAndExactRouting()async throws{
        let server=MockServer(),client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        let pdf=try Attachment(mimeType:"application/pdf",data:Data("%PDF-1.7\nsynthetic".utf8),name:"fixture.pdf")
        do{_=try await client.ask(prompt:"测试",attachment:pdf);XCTFail("consent expected")}catch{XCTAssertEqual(error as? DialogueError,.consentRequired)}
        let none=await server.all();XCTAssertTrue(none.isEmpty)
        _=try await client.ask(prompt:"测试",attachment:pdf,consent:true)
        let reqs=await server.all();XCTAssertEqual(reqs.count,1)
        let b=try JSONSerialization.jsonObject(with:reqs[0].httpBody!) as! [String:Any]
        XCTAssertEqual(b["mode"] as? String,"media");XCTAssertEqual(b["model"] as? String,"auto");XCTAssertEqual(b["consent"] as? Bool,true)
        let mime=b["media"] as! [String:String];XCTAssertEqual(mime["mime_type"],"application/pdf");XCTAssertEqual(mime["data"],pdf.data.base64EncodedString())
        XCTAssertThrowsError(try Attachment(mimeType:"application/pdf",data:Data(repeating:0,count:Attachment.maxBytes+1),name:"big.pdf"))
        XCTAssertThrowsError(try Attachment(mimeType:"application/pdf",data:Data("not-a-pdf".utf8),name:"wrong.pdf"))
        var png=[UInt8]([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,32,1,0,0,0,1])
        XCTAssertThrowsError(try Attachment(mimeType:"image/png",data:Data(png),name:"over.png"))
        png[18]=4;png[19]=0
        let image=try Attachment(mimeType:"image/png",data:Data(png),name:"ok.png")
        let imageReq=try client.request(prompt:"测试",attachment:image,consent:true)
        let imageBody=try JSONSerialization.jsonObject(with:imageReq.httpBody!) as! [String:Any]
        XCTAssertEqual(imageBody["model"] as? String,"auto")
    }
    func testNoReplayOnAuthRedirectAndInvalidResponse()async throws{
        for code in [401,403,302,429,500,503]{
            let server=MockServer(status:code),client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
            do{_=try await client.ask(prompt:"测试");XCTFail("failure expected")}catch{}
            let records=await server.all();XCTAssertEqual(records.count,1)
        }
        let server=MockServer(json:"{\"ok\":false,\"reply\":\"failed\"}"),client=DialogueClient(credential:try config(),transport:{request in await server.receive(request)})
        do{_=try await client.ask(prompt:"测试");XCTFail("failure expected")}catch{XCTAssertEqual(error as? DialogueError,.invalidResponse)}
    }
    func testLocalBoundedContext()throws{
        let turns=(0..<5).map{i in Turn(id:UUID(),createdAt:Date(),prompt:"问题\(i)",reply:"回答\(i)",model:nil,provider:nil,attachmentKind:i==4 ? "image/jpeg":nil,state:.completed)}
        let result=try PromptContext.make("新问题",previous:turns)
        XCTAssertTrue(result.contains("问题3"));XCTAssertTrue(result.contains("问题4"));XCTAssertTrue(result.hasSuffix("新问题"))
        XCTAssertEqual(try PromptContext.make(String(repeating:"中",count:2000),previous:turns,capabilities:.legacy).utf16.count,2000)
        XCTAssertThrowsError(try PromptContext.make(String(repeating:"😀",count:1001),previous:[],capabilities:.legacy))
    }
    func testHistoryIdempotencyAtomicAndDeletion()async throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir),other=HistoryStore(directory:dir),session=UUID(),turn=UUID()
        _=try await store.begin(sessionID:session,turnID:turn,prompt:"测试",attachmentKind:nil)
        do{_=try await other.begin(sessionID:session,turnID:turn,prompt:"不同",attachmentKind:nil);XCTFail("conflict expected")}catch{XCTAssertEqual(error as? DialogueError,.duplicateConflict)}
        _=try await store.complete(sessionID:session,turnID:turn,reply:DialogueReply(ok:true,reply:"回答",model:"actual",provider:"actual-provider"))
        let before=try await other.list();XCTAssertEqual(before.first?.turns.count,1);XCTAssertEqual(before.first?.turns.first?.provider,"actual-provider")
        let next=UUID();_=try await store.begin(sessionID:session,turnID:next,prompt:"等待",attachmentKind:nil)
        _=try await store.fail(sessionID:session,turnID:next,status:.unknown)
        let unknown=try await other.list();XCTAssertEqual(unknown.first?.turns.last?.state,.unknown)
        _=try await store.delete(session)
        let empty=try await store.list();XCTAssertTrue(empty.isEmpty)
        do{_=try await other.begin(sessionID:session,turnID:UUID(),prompt:"测试",attachmentKind:nil);XCTFail("deleted expected")}catch{XCTAssertEqual(error as? DialogueError,.deleted)}
        let raw=try Data(contentsOf:dir.appendingPathComponent("history.json"))
        XCTAssertFalse(String(decoding:raw,as:UTF8.self).contains("回答"))
    }
    func testCorruptHistoryIsNotOverwritten()async throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        let file=dir.appendingPathComponent("history.json"),corrupted=Data("invalid JSON".utf8)
        try corrupted.write(to:file)
        let store=HistoryStore(directory:dir)
        do{_=try await store.begin(sessionID:UUID(),turnID:UUID(),prompt:"测试",attachmentKind:nil);XCTFail("storage error expected")}catch{XCTAssertEqual(error as? DialogueError,.storage)}
        XCTAssertEqual(try Data(contentsOf:file),corrupted)
    }
    func testProjectionLargeSyntheticHistoryAndStableOrder()throws{
        let now=Date(timeIntervalSince1970:1_800_000_000)
        var calendar=Calendar(identifier:.gregorian);calendar.timeZone=TimeZone(secondsFromGMT:0)!
        let sessions=(0..<4000).map{i in
            let date=now.addingTimeInterval(-Double(i)*2400)
            let turn=Turn(id:UUID(),createdAt:date,prompt:"问题 \(i)",reply:i%20==0 ? "匹配标记"+String(repeating:"字",count:400):"普通回答",model:nil,provider:nil,attachmentKind:nil,state:.completed)
            return Dialogue(id:UUID(),createdAt:date,updatedAt:date,turns:[turn])
        }
        let all=HistoryProjection.groups(sessions,search:"",newestFirst:true,calendar:calendar,now:now)
        XCTAssertEqual(all.flatMap{$0.items}.map{$0.id},sessions.map{$0.id})
        XCTAssertEqual(Set(all.map{$0.id}).count,all.count)
        let found=HistoryProjection.groups(sessions,search:"匹配标记",newestFirst:true,calendar:calendar,now:now).flatMap{$0.items}
        XCTAssertEqual(found.count,200);XCTAssertTrue(found.allSatisfy{$0.summary.count<=180})
        let reverse=HistoryProjection.groups(sessions,search:"",newestFirst:false,calendar:calendar,now:now).flatMap{$0.items}
        XCTAssertEqual(reverse.map{$0.id},Array(sessions.reversed()).map{$0.id})
        XCTAssertTrue(HistoryProjection.groups(sessions,search:"不存在",newestFirst:true,calendar:calendar,now:now).isEmpty)
    }
    func testMutationSnapshotsAndIndependentDurableCommits()async throws{
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:dir)}
        let store=HistoryStore(directory:dir),external=HistoryStore(directory:dir),session=UUID(),turn=UUID()
        let pending=try await store.begin(sessionID:session,turnID:turn,prompt:"测试",attachmentKind:nil)
        XCTAssertEqual(pending.first?.turns.first?.state,.pending)
        let independentlyRead=try await external.list();XCTAssertEqual(independentlyRead,pending)
        let externalID=UUID(),externalTurn=UUID();_=try await external.begin(sessionID:externalID,turnID:externalTurn,prompt:"外部",attachmentKind:nil)
        _=try await external.complete(sessionID:externalID,turnID:externalTurn,reply:DialogueReply(ok:true,reply:"回答",model:nil,provider:nil))
        let completed=try await store.complete(sessionID:session,turnID:turn,reply:DialogueReply(ok:true,reply:"最终回答",model:nil,provider:nil))
        XCTAssertEqual(completed.count,2);XCTAssertEqual(completed.first(where:{$0.id==session})?.turns.first?.state,.completed)
        let durable=try await external.list();XCTAssertEqual(durable,completed)
        let deleted=try await store.delete(session);XCTAssertFalse(deleted.contains{$0.id==session})
        let cleared=try await store.clear();XCTAssertTrue(cleared.isEmpty)
    }

}
