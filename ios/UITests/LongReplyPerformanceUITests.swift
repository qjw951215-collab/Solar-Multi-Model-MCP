import XCTest

final class LongReplyPerformanceUITests:XCTestCase{
    func testLongMockReplyRendersAndComposerRemainsUsable(){
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_CHAT_PERF"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_CHAT_LONG_REPLY"]="1"
        app.launch()
        defer { if app.state == .runningForeground || app.state == .runningBackground { app.terminate() } }
        let tab=app.buttons["xt.tab.chat"]
        XCTAssertTrue(tab.waitForExistence(timeout:10));tab.tap()
        let sidebar=app.buttons["xt.sidebar.open"]
        XCTAssertTrue(sidebar.waitForExistence(timeout:5));sidebar.tap()
        let newChat=app.buttons["xt.sidebar.newChat"]
        XCTAssertTrue(newChat.waitForExistence(timeout:10));newChat.tap()
        let input=app.descendants(matching:.any).matching(identifier:"solar.chat.input").firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:8));input.tap();input.typeText("long mock response")
        app.buttons["发送"].tap()
        let pending=app.staticTexts["solar.chat.preparing"]
        XCTAssertTrue(pending.waitForExistence(timeout:4))
        // Mock preflight suspends fifteen seconds. The large reply is genuine UI
        // data but synthetic and is never sent to a network.
        let first=app.descendants(matching:.any).matching(identifier:"solar.chat.reply.chunk.0").firstMatch
        XCTAssertTrue(first.waitForExistence(timeout:30))
        XCTAssertTrue(first.label.contains("合成超长回答开头"))
        XCTAssertTrue(app.buttons["停止等待"].waitForNonExistence(timeout:12))
        input.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:3){input.tap()}
        input.typeText("composer still responsive")
        XCTAssertTrue((input.value as? String ?? "").contains("composer still responsive"))
        // No second model request: exercise typing while the long answer is displayed.
    }
}

/// Explicit opt-in benchmark lives alongside the unchanged functional
/// regression. All traffic is the existing in-process, fake credential
/// transport; no model, account, or external network is contacted.
final class NativePerformanceAcceptanceUITests:XCTestCase {
    private func fixture(_ scenario:String="success",long:Bool=false)->XCUIApplication {
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_CHAT_PERF"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_NATIVE_BENCH"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_BENCH_SCENARIO"]=scenario
        if long{app.launchEnvironment["SOLAR_UI_TEST_CHAT_LONG_REPLY"]="1"}
        return app
    }
    private func open(_ app:XCUIApplication)->XCUIElement{
        app.launch()
        let tab=app.buttons["xt.tab.chat"];XCTAssertTrue(tab.waitForExistence(timeout:10));tab.tap()
        let sidebar=app.buttons["xt.sidebar.open"];XCTAssertTrue(sidebar.waitForExistence(timeout:10));sidebar.tap()
        let chat=app.buttons["xt.sidebar.newChat"];XCTAssertTrue(chat.waitForExistence(timeout:10));chat.tap()
        let input=app.descendants(matching:.any).matching(identifier:"solar.chat.input").firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:10));return input
    }
    private func send(_ app:XCUIApplication,_ input:XCUIElement)->Double{
        input.tap();if !app.keyboards.firstMatch.waitForExistence(timeout:3){input.tap()}
        input.typeText("synthetic benchmark")
        let started=ProcessInfo.processInfo.systemUptime
        app.buttons["发送"].tap()
        let prompt=app.staticTexts["solar.chat.prompt"].firstMatch
        XCTAssertTrue(prompt.waitForExistence(timeout:8))
        XCTAssertEqual(prompt.label,"synthetic benchmark")
        XCTAssertFalse((input.value as? String ?? "").contains("synthetic benchmark"))
        return (ProcessInfo.processInfo.systemUptime-started)*1000
    }
    private func fields(_ app:XCUIApplication,needs:[String],timeout:Double=25)->[String:Double]{
        let probe=app.staticTexts["solar.chat.benchmark"]
        XCTAssertTrue(probe.waitForExistence(timeout:5))
        let end=ProcessInfo.processInfo.systemUptime+timeout
        var values:[String:Double]=[:]
        repeat{
            values=[:]
            for field in probe.label.split(separator:" ") {
                let pair=field.split(separator:"=",maxSplits:1)
                if pair.count==2,let n=Double(pair[1]){values[String(pair[0])]=n}
            }
            if needs.allSatisfy({values[$0] != nil}){break}
            Thread.sleep(forTimeInterval:0.15)
        }while ProcessInfo.processInfo.systemUptime<end
        for key in needs{XCTAssertNotNil(values[key],"Missing benchmark evidence: "+key)}
        return values
    }
    private func report(_ name:String,_ values:[String:Double]){
        let payload=values.keys.sorted().map{"\($0)=\(values[$0]!)"}.joined(separator:" ")
        print("XT_NATIVE_BENCH \(name) \(payload)")
        let a=XCTAttachment(string:"\(name) \(payload)");a.name="XT_NATIVE_BENCH-"+name;a.lifetime = .keepAlways;add(a)
    }
    func testNativeFeedbackAndEightSecondReplyRepeated(){
        continueAfterFailure=false
        var feedback:[Double]=[]
        for i in 0..<3 {
            let app=fixture()
            let input=open(app)
            let ax=send(app,input)
            let reply=app.descendants(matching:.any).matching(identifier:"solar.chat.reply").firstMatch
            XCTAssertTrue(reply.waitForExistence(timeout:30))
            XCTAssertEqual(reply.label,"合成响应 · 已收到完整回答")
            var m=fields(app,needs:["stateCleared","sendSyncFinished","promptFrame","composerFrame","pendingFrame","preflightDone","pendingSaved","requestDispatched","replyValidated","replyFrame","replySaved","finished"])
            m["xcuiTapAndPromptObservedMs"]=ax
            XCTAssertEqual(m["requests"],1)
            XCTAssertGreaterThanOrEqual(m["replyValidated"]!-m["requestDispatched"]!,7990)
            XCTAssertGreaterThanOrEqual(m["replySaved"]!,m["replyValidated"]!)
            m["localPreDispatchMs"]=m["requestDispatched"]!
            m["mockNetworkAndValidationMs"]=m["replyValidated"]!-m["requestDispatched"]!
            m["replyViewAfterValidationMs"]=m["replyFrame"]!-m["replyValidated"]!
            m["durableWriteMs"]=m["replySaved"]!-m["replyValidated"]!
            feedback.append(max(m["promptFrame"]!,m["composerFrame"]!,m["pendingFrame"]!))
            report("feedback-\(i)",m)
            app.terminate()
        }
        let sorted=feedback.sorted()
        report("feedback-summary",["minMs":sorted[0],"medianMs":sorted[1],"maxMs":sorted[2],
            "within200ms":Double(feedback.filter{$0<=200}.count),"sampleCount":Double(feedback.count)])
        // 100–200ms is the local UX goal, not an arbitrary runner failure
        // threshold; unexpected latency triggers diagnosis/retest on device.
    }
    func testNativeDraftWhileWaitingDoesNotDispatchAnotherRequest(){
        continueAfterFailure=false
        let app=fixture(),input=open(app)
        defer{app.terminate()}
        _=send(app,input)
        // Regular sends retain the keyboard so a follow-up draft can be
        // prepared; Stop remains the only dispatch control while pending.
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout:3))
        input.typeText("next draft")
        XCTAssertTrue((input.value as? String ?? "").contains("next draft"))
        XCTAssertTrue(app.buttons["停止等待"].exists)
        let reply=app.descendants(matching:.any).matching(identifier:"solar.chat.reply").firstMatch
        XCTAssertTrue(reply.waitForExistence(timeout:30))
        let m=fields(app,needs:["finished","replySaved"])
        XCTAssertEqual(m["requests"],1)
        XCTAssertTrue((input.value as? String ?? "").contains("next draft"))
        report("draft-while-waiting",m)
    }
    func testNativeCancellationAndWeakNetworkNoReplay(){
        continueAfterFailure=false
        for scenario in ["cancel-before","cancel-during","disconnect"]{
            let app=fixture(scenario),input=open(app)
            let ax=send(app,input)
            if scenario=="cancel-before"{
                let pending=app.staticTexts["solar.chat.preparing"]
                XCTAssertTrue(pending.waitForExistence(timeout:5))
                let a=XCTAttachment(screenshot:app.screenshot());a.name="XT-Benchmark-Pending";a.lifetime = .keepAlways;add(a)
                app.buttons["停止等待"].tap()
            }else if scenario=="cancel-during"{
                XCTAssertTrue(app.staticTexts["solar.chat.requesting"].waitForExistence(timeout:15))
                let before=fields(app,needs:["requestDispatched"])
                XCTAssertEqual(before["requests"],1)
                app.buttons["停止等待"].tap()
            }
            let alert=app.alerts.firstMatch
            XCTAssertTrue(alert.waitForExistence(timeout:30))
            let text=scenario=="cancel-before" ? "发送前已取消。" : "请求结果未知，可能已产生费用；未自动重试。"
            XCTAssertTrue(alert.staticTexts[text].exists)
            alert.buttons["好"].tap()
            var m=fields(app,needs:["finished","stateCleared","promptFrame","composerFrame","pendingFrame"])
            XCTAssertEqual(m["requests"],scenario=="cancel-before" ? 0:1)
            XCTAssertNil(m["replyValidated"])
            XCTAssertNil(m["replySaved"])
            if scenario=="cancel-before"{XCTAssertTrue((input.value as? String ?? "").contains("synthetic benchmark"))}
            Thread.sleep(forTimeInterval:1)
            let final=fields(app,needs:["finished"])
            XCTAssertEqual(final["requests"],m["requests"],"Cancelled/interrupted requests must not silently replay.")
            m["xcuiTapAndPromptObservedMs"]=ax
            report(scenario,m)
            app.terminate()
        }
    }
    func testNativeLongReplyScrollComposerMetrics(){
        continueAfterFailure=false
        let app=fixture(long:true),input=open(app)
        defer{app.terminate()}
        let ax=send(app,input)
        let first=app.descendants(matching:.any).matching(identifier:"solar.chat.reply.chunk.0").firstMatch
        XCTAssertTrue(first.waitForExistence(timeout:30))
        XCTAssertTrue(first.label.contains("合成超长回答开头"))
        var m=fields(app,needs:["replyFrame","replyValidated","replySaved","finished","replySlicesStarted","replySlicesReady"])
        XCTAssertFalse(app.staticTexts["solar.chat.requesting"].exists,"A completed long response must replace the pending row, not merely add chunks.")
        XCTAssertGreaterThanOrEqual(m["replySlicesReady"]!,m["replySlicesStarted"]!)
        XCTAssertEqual(m["chars"],50000);XCTAssertEqual(m["savedChars"],50000)
        XCTAssertEqual(m["requests"],1);m["xcuiTapAndPromptObservedMs"]=ax
        report("long-reply",m)
        let options=XCTMeasureOptions();options.iterationCount=3
        var metrics:[XCTMetric]=[XCTClockMetric(),XCTMemoryMetric(application:app)]
        if #available(iOS 26.0, *) {
            metrics.append(XCTHitchMetric(application:app))
        }else{
            print("XT_NATIVE_BENCH hitch-metric-unavailable runtime-before-iOS26")
        }
        measure(metrics:metrics,options:options){
            let scroll=app.scrollViews.firstMatch
            XCTAssertTrue(scroll.exists)
            scroll.swipeUp();scroll.swipeUp();scroll.swipeDown();scroll.swipeDown()
        }
        input.tap()
        if !app.keyboards.firstMatch.waitForExistence(timeout:3){input.tap()}
        input.typeText("composer still responsive")
        XCTAssertTrue((input.value as? String ?? "").contains("composer still responsive"))
        let after=fields(app,needs:["finished"])
        XCTAssertEqual(after["requests"],1)
        report("long-scroll-composer",after)
        // Verify actual forward scrolling even with the keyboard/draft present.
        // A 50,000-character answer can be over 60,000 points high: requiring
        // a fixed number of swipes in a 357-point viewport does not establish
        // that a user can navigate it efficiently. The product now provides
        // a direct jump while preserving normal native scrolling.
        let scroll=app.scrollViews.firstMatch
        XCTAssertTrue(scroll.exists)
        let later=app.staticTexts.matching(NSPredicate(format:"identifier BEGINSWITH %@ AND identifier != %@","solar.chat.reply.chunk.","solar.chat.reply.chunk.0"))
        var advanced=false
        for _ in 0..<12{
            if later.allElementsBoundByIndex.contains(where:{$0.isHittable && $0.frame.intersects(scroll.frame)}){advanced=true;break}
            scroll.swipeUp(velocity:.fast)
        }
        XCTAssertTrue(advanced,"Native scrolling must expose later text slices.")
        let endings=app.staticTexts.matching(NSPredicate(format:"identifier BEGINSWITH %@ AND label CONTAINS %@","solar.chat.reply.chunk.","合成超长回答末尾"))
        let jump=app.buttons["solar.chat.jump.latest"]
        if !(endings.firstMatch.exists && endings.firstMatch.isHittable){
            XCTAssertTrue(jump.waitForExistence(timeout:5))
            jump.tap()
        }
        XCTAssertTrue(endings.firstMatch.waitForExistence(timeout:15))
        XCTAssertTrue(endings.firstMatch.isHittable && endings.firstMatch.frame.intersects(scroll.frame),"The real final slice of the original 50,000-character answer must be reachable on screen.")
        XCTAssertTrue(endings.firstMatch.label.contains("合成超长回答末尾"))
        XCTAssertTrue((input.value as? String ?? "").contains("composer still responsive"))
        XCTAssertEqual(fields(app,needs:["finished"])["requests"],1)
    }
    func testNativeLaunchMetrics(){
        let app=fixture()
        let options=XCTMeasureOptions();options.iterationCount=3
        measure(metrics:[XCTApplicationLaunchMetric(waitUntilResponsive:true)],options:options){
            app.launch()
        }
        app.terminate()
    }
}
