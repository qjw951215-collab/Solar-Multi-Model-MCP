import XCTest
final class LaunchTests:XCTestCase {
    private func capture(_ name:String,_ app:XCUIApplication){
        let image=XCTAttachment(screenshot:app.screenshot());image.name=name;image.lifetime = .keepAlways;add(image)
    }
    private func waitPCM(_ element:XCUIElement,pack:String,timeout:Double=180)->String{
        let pred=NSPredicate(format:"value BEGINSWITH %@", "PCM "+pack+" ")
        let exp=XCTNSPredicateExpectation(predicate:pred,object:element)
        XCTAssertEqual(XCTWaiter.wait(for:[exp],timeout:timeout),.completed,"The complete continuous native waveform must be generated and playback started.")
        return element.value as? String ?? ""
    }
    func testFreshHistoryLaunchAndNativeChatTyping()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_STYLE"]="light"
        app.launch()
        XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
        XCTAssertFalse(app.alerts.firstMatch.waitForExistence(timeout:2),"Fresh native history must not be blocked by a storage or authorization alert.")
        let connection=app.buttons["solar.connection.open"]
        XCTAssertTrue(connection.waitForExistence(timeout:5))
        connection.tap()
        XCTAssertTrue(app.navigationBars["连接设置"].waitForExistence(timeout:5))
        let endpoint=app.textFields["solar.connection.endpoint"],token=app.secureTextFields["solar.connection.token"]
        XCTAssertTrue(endpoint.waitForExistence(timeout:5));XCTAssertTrue(token.exists)
        endpoint.tap();endpoint.typeText("https://example.invalid/api/dialogue")
        token.tap();token.typeText("invalid")
        // Invalid local input stops before device authentication or transport.
        app.buttons["solar.connection.save"].tap()
        XCTAssertTrue(app.staticTexts["solar.connection.error"].waitForExistence(timeout:5))
        app.buttons["取消"].tap()
        app.buttons["新对话"].tap()
        let input=app.descendants(matching:.any).matching(identifier:"solar.chat.input").firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:5))
        input.tap()
        input.typeText("Solar native typing")
        XCTAssertTrue((input.value as? String ?? "").contains("Solar native typing"))
        XCTAssertTrue(app.buttons["发送"].waitForExistence(timeout:5))
        // No Send tap: this verifies only the native input flow, never inference.
    }
    func testNativeVisualStatesInBothAppearances()throws{
        continueAfterFailure=false
        for style in ["light","dark"]{
            let app=XCUIApplication()
            app.launchEnvironment["SOLAR_UI_TEST_STYLE"]=style
            app.launch()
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
            capture("Solar-VoiceSettings-"+style,app)
            preview.tap()
            // Simulator voice assets vary. If speech is still active, stop it;
            // otherwise the completed/cancelled path should already reset it.
            if app.buttons["solar.voice.preview"].label.contains("停止试听"){app.buttons["solar.voice.preview"].tap()}
            XCTAssertTrue(app.buttons["solar.voice.preview"].label.contains("试听音色"))
            app.buttons["完成"].tap()
            let connection=app.buttons["solar.connection.open"]
            XCTAssertTrue(connection.waitForExistence(timeout:5));connection.tap()
            XCTAssertTrue(app.navigationBars["连接设置"].waitForExistence(timeout:5))
            XCTAssertTrue(app.secureTextFields["solar.connection.token"].exists)
            capture("Solar-Connection-"+style,app)
            app.buttons["取消"].tap()
            app.buttons["新对话"].tap()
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
            app.launch()
            let sample=app.buttons["solar.history.00000000-0000-0000-0000-000000000001"]
            XCTAssertTrue(sample.waitForExistence(timeout:10))
            sample.tap()
            XCTAssertTrue(app.staticTexts["示例模型（测试）"].waitForExistence(timeout:5))
            let readButton=app.buttons["朗读回答"]
            XCTAssertTrue(readButton.exists);readButton.tap()
            let stop=app.buttons["停止朗读"]
            if stop.exists{stop.tap()}
            XCTAssertTrue(app.buttons["朗读回答"].waitForExistence(timeout:5))
            app.terminate()
        }
    }

    // Real public weights are verified and installed into this simulator's
    // private app data before this test. No API calls and no remote TTS.
    func testZRealOfflineVoicePlaybackAndSwitch()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        var previewFirstSeconds:Double?
        app.launchEnvironment["SOLAR_UI_TEST_VOICE_SMOKE"]="1"
        app.launch()
        XCTAssertTrue(app.staticTexts["对话"].waitForExistence(timeout:10))
        app.buttons["对话选项"].tap()
        let settings=app.buttons["solar.voice.settings"]
        XCTAssertTrue(settings.waitForExistence(timeout:5));settings.tap()
        for pack in ["mandarin","taiwan"]{
            let choice=app.buttons["solar.voice.pack.select."+pack]
            if !choice.isHittable{app.swipeUp()}
            XCTAssertTrue(choice.waitForExistence(timeout:5));XCTAssertTrue(choice.isEnabled);choice.tap()
            let preview=app.buttons["solar.voice.preview"]
            if !preview.isHittable{app.swipeDown()}
            XCTAssertTrue(preview.waitForExistence(timeout:5));preview.tap()
            // Instant sample is a clearly labeled fixed waveform, not
            // evidence of dynamic inference. Real generation is tested below.
            XCTAssertTrue(preview.label.contains("停止试听"))
            XCTAssertFalse(app.staticTexts["solar.voice.smoke."+pack].exists)
            capture("Solar-InstantExample-"+pack,app)
            preview.tap()
            let live=app.buttons["solar.voice.livePreview"]
            XCTAssertTrue(live.waitForExistence(timeout:5));live.tap()
            let qualityValue=waitPCM(live,pack:pack)
            XCTAssertTrue(qualityValue.contains(" · 连贯 "), "Actual complete waveform must have started playback.")
            print("VOICE_QUALITY_TEST",pack,qualityValue)
            capture("Solar-OfflineQuality-"+pack,app)
            if live.label.contains("停止生成测试"){live.tap()}
            XCTAssertTrue(live.label.contains("实际生成测试"))
            if pack=="taiwan"{
                let fast=app.switches["solar.voice.taiwanFast"]
                if !fast.isHittable{app.swipeUp()}
                XCTAssertTrue(fast.waitForExistence(timeout:5))
                if (fast.value as? String)=="0"{
                    fast.coordinate(withNormalizedOffset:CGVector(dx:0.93,dy:0.5)).tap()
                }
                let enabled=XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@", "1"),object:fast)
                XCTAssertEqual(XCTWaiter.wait(for:[enabled],timeout:5),.completed,"The actual native speed switch must be on.")
                if !live.isHittable{app.swipeDown()}
                live.tap()
                let fastValue=waitPCM(live,pack:pack)
                XCTAssertTrue(fastValue.contains(" · 连贯 "), "One complete waveform must have started playback.")
                print("VOICE_FAST_TEST",fastValue)
                if let field=fastValue.components(separatedBy:"首段 ").last,let seconds=Double(field.replacingOccurrences(of:"s",with:"").replacingOccurrences(of:",",with:".")){
                    previewFirstSeconds=seconds
                }
                // Record both original fixtures even if this one misses the
                // strict latency target; no threshold is removed or softened.
                capture("Solar-OfflineFast-taiwan",app)
                if live.label.contains("停止生成测试"){live.tap()}
            }
        }
        // Second different arbitrary reply, through the real history/read entry
        // point. Its content is a synthetic debug fixture, not an API request.
        app.buttons["完成"].tap()
        app.terminate()
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1";app.launch()
        let fixture=app.buttons["solar.history.00000000-0000-0000-0000-000000000001"]
        XCTAssertTrue(fixture.waitForExistence(timeout:10));fixture.tap()
        app.buttons["朗读回答"].tap()
        let read=app.buttons["solar.reply.read.00000000-0000-0000-0000-000000000011"]
        let replyValue=waitPCM(read,pack:"taiwan")
        XCTAssertTrue(replyValue.contains(" · 连贯 "), "Arbitrary reply must play as one waveform.")
        let paired=replyValue.components(separatedBy:" · 分组 ").last?.components(separatedBy:" · ").first.flatMap(Int.init) ?? -1
        print("VOICE_FAST_ARBITRARY",replyValue)
        var replyFirstSeconds:Double?
        if let field=replyValue.components(separatedBy:"首段 ").last,let seconds=Double(field.replacingOccurrences(of:"s",with:"").replacingOccurrences(of:",",with:".")){
            replyFirstSeconds=seconds
        }
        let stop=app.buttons["停止朗读"];if stop.exists{stop.tap()}
        XCTAssertTrue(app.buttons["朗读回答"].waitForExistence(timeout:5))
        // All performance evidence is now captured. Report every failed gate.
        continueAfterFailure=true
        XCTAssertGreaterThan(paired,0,"Real grouped-tail synthesis must return both nonempty fragments on the target Release simulator.")
        XCTAssertLessThan(previewFirstSeconds ?? .infinity,20.0,"Fast mode true first PCM must meet the 20-second simulator target.")
        XCTAssertLessThan(replyFirstSeconds ?? .infinity,20.0,"A different real reply's first segment must meet the 20-second simulator target.")
    }
}
