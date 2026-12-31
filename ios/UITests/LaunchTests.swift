import XCTest
final class LaunchTests:XCTestCase {
    private func enterXT(_ app:XCUIApplication){
        let tab=app.buttons["xt.tab.chat"]
        XCTAssertTrue(tab.waitForExistence(timeout:10));tab.tap()
        XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:10))
    }
    private func enterHistory(_ app:XCUIApplication){
        enterXT(app)
        let menu=app.buttons["xt.sidebar.open"]
        XCTAssertTrue(menu.waitForExistence(timeout:5));menu.tap()
        let history=app.buttons["xt.sidebar.历史"]
        XCTAssertTrue(history.waitForExistence(timeout:5));history.tap()
    }
    private func newXTChat(_ app:XCUIApplication){
        let menu=app.buttons["xt.sidebar.open"]
        XCTAssertTrue(menu.waitForExistence(timeout:5));menu.tap()
        let newChat=app.buttons["xt.sidebar.newChat"]
        XCTAssertTrue(newChat.waitForExistence(timeout:5));newChat.tap()
    }
    private func capture(_ name:String,_ app:XCUIApplication){
        let image=XCTAttachment(screenshot:app.screenshot());image.name=name;image.lifetime = .keepAlways;add(image)
    }
    private func waitSpeech(_ element:XCUIElement,status:String,timeout:Double=90)->String{
        let pred=NSPredicate(format:"value BEGINSWITH %@ AND value CONTAINS %@","SYSTEM ","status="+status)
        let exp=XCTNSPredicateExpectation(predicate:pred,object:element)
        let waiter=XCTWaiter.wait(for:[exp],timeout:timeout)
        let observed=element.value as? String ?? ""
        // On hosted simulators the AX snapshot itself can consume the full
        // waiter window. The final live value is still real callback evidence;
        // never accept a missing status or skip the independent start/queue
        // assertions below just because the waiter timed out.
        XCTAssertTrue(observed.hasPrefix("SYSTEM ") && observed.contains("status="+status),
                      "Actual system speech callback status must be observed (waiter: \(waiter.rawValue), value: \(observed)).")
        return observed
    }
    private func speechField(_ key:String,_ value:String)->String?{
        value.split(separator:" ").first(where:{$0.hasPrefix(key+"=")}).map{String($0.dropFirst(key.count+1))}
    }
    private func assertCompleteSpeech(_ value:String,file:StaticString=#filePath,line:UInt=#line){
        let counts=speechField("finished",value)?.split(separator:"/").compactMap{Int($0)} ?? []
        XCTAssertEqual(counts.count,2,file:file,line:line)
        XCTAssertTrue(counts.count==2 && counts[0]==counts[1] && counts[1]>1,"Every natural utterance must complete in the same native queue.",file:file,line:line)
        XCTAssertNotNil(speechField("elapsed",value).flatMap(Double.init),file:file,line:line)
    }
    private func assertStart(_ value:String,file:StaticString=#filePath,line:UInt=#line){
        XCTAssertLessThan(speechField("start",value).flatMap(Double.init) ?? .infinity,20.0,"Actual AVSpeechSynthesizer didStart under 20s, not a PCM/acoustic measurement.",file:file,line:line)
        XCTAssertLessThan(speechField("word",value).flatMap(Double.init) ?? .infinity,20.0,"Actual willSpeakRange callback under 20s; no prerecorded audio.",file:file,line:line)
    }
    func testFreshHistoryLaunchAndNativeChatTyping()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_STYLE"]="light"
        app.launch();enterHistory(app)
        XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
        XCTAssertFalse(app.alerts.firstMatch.waitForExistence(timeout:2),"Fresh native history must not be blocked by a storage or authorization alert.")
        let connection=app.buttons["solar.connection.open"]
        XCTAssertTrue(connection.waitForExistence(timeout:5))
        connection.tap()
        XCTAssertTrue(app.navigationBars["连接设置"].waitForExistence(timeout:5))
        let code=app.secureTextFields["solar.connection.code"]
        XCTAssertTrue(code.waitForExistence(timeout:5))
        code.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:3){code.tap()}
        code.typeText("invalid")
        let save=app.buttons["solar.connection.save"]
        if !save.isHittable{app.swipeUp()}
        save.tap()
        XCTAssertTrue(app.staticTexts["solar.connection.error"].waitForExistence(timeout:5))
        let manual=app.buttons["solar.connection.manual"]
        if !manual.isHittable{app.swipeDown()}
        XCTAssertTrue(manual.waitForExistence(timeout:5));manual.tap()
        XCTAssertTrue(app.secureTextFields["solar.connection.code"].waitForNonExistence(timeout:6),"Manual entry must replace the code field.")
        let endpoint=app.textFields["solar.connection.endpoint"],token=app.secureTextFields["solar.connection.token"]
        if !endpoint.isHittable{app.swipeUp()}
        XCTAssertTrue(endpoint.waitForExistence(timeout:5));XCTAssertTrue(token.exists)
        endpoint.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:3){endpoint.tap()}
        endpoint.typeText("https://example.invalid/api/dialogue")
        token.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:3){token.tap()}
        token.typeText("invalid")
        // Invalid local input stops before device authentication or transport.
        app.buttons["solar.connection.save"].tap()
        XCTAssertTrue(app.staticTexts["solar.connection.error"].waitForExistence(timeout:5))
        app.buttons["取消"].tap()
        XCTAssertTrue(app.navigationBars["连接设置"].waitForNonExistence(timeout:8))
        newXTChat(app)
        let input=app.textFields["solar.chat.input"]
        XCTAssertTrue(input.waitForExistence(timeout:8))
        input.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:4){input.tap()}
        let expected="Solar native typing"
        input.typeText(expected)
        let typedPredicate=NSPredicate(format:"value CONTAINS %@",expected)
        if XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:typedPredicate,object:input)],timeout:4) != .completed {
            // A simulator may still be finishing the previous keyboard dismissal.
            // Retry only if no input was accepted; partial text must fail as usual.
            let actual=input.value as? String ?? ""
            if actual.isEmpty || actual == "问问星语" {
                input.tap()
                if !app.keyboards.firstMatch.waitForExistence(timeout:4){input.tap()}
                input.typeText(expected)
            }
        }
        XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:typedPredicate,object:input)],timeout:5),.completed,"Native chat input must contain the typed text.")
        XCTAssertTrue(app.buttons["发送"].waitForExistence(timeout:5))
        // No Send tap: this verifies only the native input flow, never inference.
    }
    // Test provider selection first on a fresh simulator process. The previous
    // CI run could not terminate the preceding mock-send app before this test.
    func testADirectProviderPresetFillsOfficialURLWithoutInference()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launch();enterHistory(app)
        defer { if app.state == .runningForeground || app.state == .runningBackground { app.terminate() } }
        XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
        let connection=app.buttons["solar.connection.open"]
        XCTAssertTrue(connection.waitForExistence(timeout:5));connection.tap()
        let entry=app.descendants(matching:.any).matching(identifier:"solar.connection.direct").firstMatch
        XCTAssertTrue(entry.waitForExistence(timeout:5));entry.tap()
        let add=app.buttons["solar.direct.add"]
        XCTAssertTrue(add.waitForExistence(timeout:5));add.tap()
        let picker=app.descendants(matching:.any).matching(identifier:"solar.direct.preset").firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout:5));picker.tap()
        let choice=app.buttons["阿里云百炼 / 通义千问 · 北京"]
        XCTAssertTrue(choice.waitForExistence(timeout:8));choice.tap()
        let url=app.textFields["solar.direct.base"]
        XCTAssertTrue(url.waitForExistence(timeout:5))
        XCTAssertEqual(url.value as? String,"https://dashscope.aliyuncs.com/compatible-mode/v1")
        XCTAssertTrue(app.secureTextFields["solar.direct.key"].exists)
        let discover=app.buttons["solar.direct.discover"]
        if !discover.exists { app.swipeUp() }
        XCTAssertTrue(discover.waitForExistence(timeout:5))
        XCTAssertFalse(discover.isEnabled,"No key means no discovery or paid call.")
        capture("XT-DirectProviderPreset",app)
    }
    func testChatSendShowsPendingBeforeSlowStatusAndAllowsStop()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_CHAT_PERF"]="1"
        app.launch();enterXT(app)
        defer { if app.state == .runningForeground || app.state == .runningBackground { app.terminate() } }
        newXTChat(app)
        let input=app.descendants(matching:.any).matching(identifier:"solar.chat.input").firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:5));input.tap();input.typeText("XT mock send")
        app.buttons["发送"].tap()
        // The isolated mock holds status open. This prompt must be visible while
        // preflight is still suspended, rather than wait for network or disk.
        let pending=app.staticTexts["solar.chat.preparing"]
        XCTAssertTrue(pending.waitForExistence(timeout:4))
        XCTAssertEqual(app.staticTexts["solar.chat.prompt"].firstMatch.label,"XT mock send")
        let stop=app.buttons["停止等待"]
        XCTAssertTrue(stop.exists);stop.tap()
        let cancelled=app.alerts.firstMatch
        XCTAssertTrue(cancelled.waitForExistence(timeout:5));XCTAssertTrue(cancelled.staticTexts["发送前已取消。"].exists)
        cancelled.buttons["好"].tap()
        XCTAssertTrue((input.value as? String ?? "").contains("XT mock send"))
        XCTAssertFalse(app.staticTexts["合成响应 · 已收到完整回答"].exists)

        app.buttons["发送"].tap()
        let reply=app.descendants(matching:.any).matching(identifier:"solar.chat.reply").firstMatch
        XCTAssertTrue(reply.waitForExistence(timeout:20))
        XCTAssertTrue(app.buttons["复制回答"].waitForExistence(timeout:5))
        XCTAssertTrue(app.buttons["发送"].exists || app.buttons["语音输入"].exists)
        XCTAssertFalse(app.buttons["停止等待"].exists)
        capture("XT-MockSendComplete",app)
    }
    func testNativeVisualStatesInBothAppearances()throws{
        continueAfterFailure=false
        for style in ["light","dark"]{
            let app=XCUIApplication()
            app.launchEnvironment["SOLAR_UI_TEST_STYLE"]=style
            app.launch();enterHistory(app)
            XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
            app.buttons["对话选项"].tap()
            let voiceSettings=app.buttons["solar.voice.settings"]
            XCTAssertTrue(voiceSettings.waitForExistence(timeout:5));voiceSettings.tap()
            XCTAssertTrue(app.navigationBars["朗读声音"].waitForExistence(timeout:5))
            let automatic=app.buttons["solar.voice.automatic"]
            if !automatic.isHittable{app.swipeUp()}
            XCTAssertTrue(automatic.waitForExistence(timeout:5));automatic.tap()
            app.swipeDown()
            let preview=app.buttons["solar.voice.preview"]
            XCTAssertTrue(preview.exists)
            XCTAssertTrue(preview.label.contains("试听音色"))
            capture("Solar-VoiceSettings-"+style,app)
            // Keep the appearance test independent of native speech service
            // scheduling. The dedicated real-speech test below starts the
            // exact same preview, measures delegate callbacks, completes the
            // full queue and tests Stop, so no voice behavior gate is removed.
            app.buttons["完成"].tap()
            let connection=app.buttons["solar.connection.open"]
            XCTAssertTrue(connection.waitForExistence(timeout:5));connection.tap()
            XCTAssertTrue(app.navigationBars["连接设置"].waitForExistence(timeout:5))
            XCTAssertTrue(app.secureTextFields["solar.connection.code"].exists)
            XCTAssertTrue(app.buttons["solar.connection.manual"].exists)
            capture("Solar-Connection-"+style,app)
            app.buttons["取消"].tap()
            newXTChat(app)
            XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
            // No duplicate controls beneath the brand. The single bottom composer
            // is the point of entry for attachments and voice.
            XCTAssertFalse(app.buttons["相机"].exists)
            XCTAssertFalse(app.buttons["照片"].exists)
            XCTAssertFalse(app.buttons["文件"].exists)
            XCTAssertEqual(app.buttons.matching(identifier:"添加附件").count,1)
            XCTAssertEqual(app.buttons.matching(identifier:"语音输入").count,1)
            XCTAssertTrue(app.descendants(matching:.any).matching(identifier:"solar.chat.input").firstMatch.exists)
            capture("Solar-NewChat-"+style,app)
            app.buttons["添加附件"].tap()
            XCTAssertTrue(app.buttons["solar.attachment.camera.menu"].waitForExistence(timeout:5))
            XCTAssertTrue(app.buttons["solar.attachment.photo.menu"].exists)
            XCTAssertTrue(app.buttons["solar.attachment.file.menu"].exists)
            capture("Solar-Attachments-"+style,app)
            app.terminate()
            app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
            app.launch();enterHistory(app)
            let sample=app.buttons["solar.history.00000000-0000-0000-0000-000000000001"]
            XCTAssertTrue(sample.waitForExistence(timeout:10))
            sample.tap()
            XCTAssertTrue(app.staticTexts["示例模型（测试）"].waitForExistence(timeout:5))
            let readButton=app.buttons["朗读回答"]
            XCTAssertTrue(readButton.exists)
            capture("Solar-HistoryReply-"+style,app)
            // Real playback of this exact fixture is asserted in the separate
            // testZRealSystemSpeechStartQueueAndStop, not during screenshots.
            app.terminate()
        }
    }

    // Original synthetic preview and arbitrary history reply are spoken by the
    // real AVSpeechSynthesizer. No remote APIs, model files, prerecorded WAV or
    // claimed physical sound/PCM latency. Delegate start and word callbacks,
    // complete queue progress and a real Stop interaction are measured.
    func testZRealSystemSpeechStartQueueAndStop()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_VOICE_SMOKE"]="1"
        app.launch();enterHistory(app)
        XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
        app.buttons["对话选项"].tap()
        let settings=app.buttons["solar.voice.settings"]
        XCTAssertTrue(settings.waitForExistence(timeout:5));settings.tap()
        let automatic=app.buttons["solar.voice.automatic"]
        if !automatic.isHittable{app.swipeUp()}
        XCTAssertTrue(automatic.waitForExistence(timeout:5));automatic.tap()
        let preview=app.buttons["solar.voice.preview"]
        if !preview.isHittable{app.swipeDown()}
        XCTAssertTrue(preview.waitForExistence(timeout:5))
        XCTAssertFalse(app.staticTexts["可选离线语音包"].exists)
        preview.tap()
        let previewValue=waitSpeech(preview,status:"completed")
        print("SYSTEM_VOICE_PREVIEW",previewValue)
        XCTAssertTrue(preview.label.contains("试听音色"))
        capture("Solar-SystemVoice-Preview",app)

        // The original distinct multi-clause history fixture, through the real
        // read entry point; the app never sends this sample to an API.
        app.buttons["完成"].tap()
        app.terminate()
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1";app.launch();enterHistory(app)
        let fixture=app.buttons["solar.history.00000000-0000-0000-0000-000000000001"]
        XCTAssertTrue(fixture.waitForExistence(timeout:10));fixture.tap()
        let read=app.buttons["solar.reply.read.00000000-0000-0000-0000-000000000011"]
        XCTAssertTrue(read.waitForExistence(timeout:5));read.tap()
        let replyValue=waitSpeech(read,status:"completed")
        print("SYSTEM_VOICE_ARBITRARY",replyValue)
        XCTAssertTrue(app.buttons["朗读回答"].waitForExistence(timeout:5))
        capture("Solar-SystemVoice-Reply",app)

        // Independently prove real Stop while this long reply is active.
        read.tap()
        let stop=app.buttons["停止朗读"]
        XCTAssertTrue(stop.waitForExistence(timeout:5))
        let speaking=XCTNSPredicateExpectation(predicate:NSPredicate(format:"value BEGINSWITH %@ AND value CONTAINS %@ AND NOT (value CONTAINS %@)","SYSTEM ","status=active","word=pending"),object:read)
        XCTAssertEqual(XCTWaiter.wait(for:[speaking],timeout:20),.completed)
        print("SYSTEM_VOICE_STOP_BEFORE",read.value as? String ?? "")
        XCTAssertTrue(stop.exists);stop.tap()
        let stoppedValue=waitSpeech(read,status:"stopped",timeout:10)
        print("SYSTEM_VOICE_STOP_AFTER",stoppedValue)
        XCTAssertTrue(app.buttons["朗读回答"].waitForExistence(timeout:5))
        XCTAssertFalse(app.buttons["停止朗读"].exists)
        // A stale callback after cancellation must not restart speech.
        Thread.sleep(forTimeInterval:1.0)
        XCTAssertTrue((read.value as? String ?? "").contains("status=stopped"))
        XCTAssertTrue(app.buttons["朗读回答"].exists)

        // Both original texts, all evidence collected before enforcing the
        // strict two independent callback limits; no threshold is relaxed.
        continueAfterFailure=true
        assertStart(previewValue);assertCompleteSpeech(previewValue)
        assertStart(replyValue);assertCompleteSpeech(replyValue)
    }
}
