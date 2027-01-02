import XCTest

final class XTWorkbenchShellUITests:XCTestCase {
    private func reveal(_ item:XCUIElement,_ app:XCUIApplication){
        for _ in 0..<6{
            if item.waitForExistence(timeout:1) && item.isHittable{return}
            app.swipeUp()
        }
        XCTAssertTrue(item.exists && item.isHittable)
    }
    private func openChatSidebar(_ app:XCUIApplication){
        let button=app.buttons["xt.sidebar.open"]
        XCTAssertTrue(button.waitForExistence(timeout:5));button.tap()
        XCTAssertTrue(app.buttons["xt.sidebar.newChat"].waitForExistence(timeout:5))
    }
    private func newChatFromSidebar(_ app:XCUIApplication){
        openChatSidebar(app);app.buttons["xt.sidebar.newChat"].tap()
    }
    func testNativeTabsProjectsHistoryAndConnectedSettings()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
        app.launch()
        defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
        let home=app.buttons["xt.tab.home"],chat=app.buttons["xt.tab.chat"],workbench=app.buttons["xt.tab.workbench"]
        XCTAssertTrue(home.waitForExistence(timeout:10));XCTAssertTrue(chat.exists && workbench.exists)
        XCTAssertFalse(app.buttons["xt.home.newChat"].exists)
        XCTAssertTrue(app.buttons["xt.home.connection"].exists)
        XCTAssertTrue(app.buttons["xt.home.task"].exists)

        workbench.tap()
        for name in ["browser","github","development","build","connections","settings"]{
            XCTAssertTrue(app.buttons["xt.workbench."+name].waitForExistence(timeout:5),"Missing workbench entry "+name)
        }
        let settings=app.buttons["xt.workbench.settings"]
        reveal(settings,app);settings.tap()
        XCTAssertTrue(app.buttons["xt.settings.update"].waitForExistence(timeout:5))
        app.buttons["xt.navigation.back"].tap()
        let connection=app.buttons["xt.workbench.connections"]
        reveal(connection,app);connection.tap()
        XCTAssertTrue(app.navigationBars["连接设置"].waitForExistence(timeout:5))
        app.buttons["取消"].tap()
        home.tap()

        let sidebar=app.buttons["xt.sidebar.open"]
        XCTAssertTrue(sidebar.waitForExistence(timeout:5));sidebar.tap()
        let projects=app.buttons["xt.sidebar.项目"]
        XCTAssertTrue(projects.waitForExistence(timeout:5));projects.tap()
        let create=app.buttons["xt.projects.create"]
        XCTAssertTrue(create.waitForExistence(timeout:5));create.tap()
        let alert=app.alerts.firstMatch,field=alert.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout:5));field.tap();field.typeText("Mock Project")
        alert.buttons["创建"].tap()
        let project=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","Mock Project")).firstMatch
        XCTAssertTrue(project.waitForExistence(timeout:5));project.tap()
        let link=app.buttons["xt.projects.link"]
        XCTAssertTrue(link.waitForExistence(timeout:5));link.tap()
        let sample=app.buttons["合成示例 · 如何整理今天的工作？"]
        XCTAssertTrue(sample.waitForExistence(timeout:5));sample.tap()
        let linked=app.buttons.matching(NSPredicate(format:"label CONTAINS %@","如何整理今天的工作")).firstMatch
        XCTAssertTrue(linked.waitForExistence(timeout:5));linked.tap()
        let answer=app.descendants(matching:.any).matching(identifier:"solar.chat.reply").firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout:5))

        // Repeated native tab transitions preserve the actual loaded chat.
        // Fixture contains no API credential and these actions never send.
        let start=ProcessInfo.processInfo.systemUptime
        for _ in 0..<3{
            workbench.tap()
            XCTAssertTrue(app.buttons["xt.workbench.connections"].waitForExistence(timeout:5))
            chat.tap()
            XCTAssertTrue(answer.waitForExistence(timeout:5))
            XCTAssertFalse(app.buttons["停止等待"].exists)
            home.tap()
            XCTAssertTrue(app.buttons["xt.home.connection"].waitForExistence(timeout:5))
            XCTAssertFalse(app.buttons["xt.home.newChat"].exists)
            chat.tap()
            XCTAssertTrue(answer.waitForExistence(timeout:5))
        }
        print("XT_WORKBENCH_MOCK_TAB_INTERACTIONS",ProcessInfo.processInfo.systemUptime-start)
        // New chat is now in the dedicated XT sidebar, not on Home. Old
        // project-linked history remains readable and an unsent draft is not
        // discarded without a deliberate confirmation.
        newChatFromSidebar(app)
        XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
        let input=app.textFields["solar.chat.input"]
        XCTAssertTrue(input.waitForExistence(timeout:5));input.tap();input.typeText("unsent fixture")
        newChatFromSidebar(app)
        let discard=app.buttons["开始新对话"]
        XCTAssertTrue(discard.waitForExistence(timeout:5))
        app.buttons["取消"].tap()
        XCTAssertTrue((input.value as? String ?? "").contains("unsent fixture"))
        newChatFromSidebar(app);XCTAssertTrue(discard.waitForExistence(timeout:5));discard.tap()
        XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
        XCTAssertFalse((input.value as? String ?? "").contains("unsent fixture"))
        openChatSidebar(app)
        let oldChat=app.buttons["xt.sidebar.chat.00000000-0000-0000-0000-000000000001"]
        XCTAssertTrue(oldChat.waitForExistence(timeout:5));oldChat.tap()
        XCTAssertTrue(answer.waitForExistence(timeout:5))
        openChatSidebar(app);app.buttons["xt.sidebar.历史"].tap()
        XCTAssertTrue(app.buttons["solar.history.00000000-0000-0000-0000-000000000001"].waitForExistence(timeout:5))
        workbench.tap()
        let capture=XCTAttachment(screenshot:app.screenshot());capture.name="XT-Workbench-Native";capture.lifetime = .keepAlways;add(capture)
    }
    func testNativeSidebarDeletionConfirmationAndPersistence()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_DELETE_HISTORY"]=UUID().uuidString
        app.launchEnvironment["SOLAR_UI_TEST_DELETE_SEED"]="1"
        app.launch()
        defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
        let firstID="00000000-0000-0000-0000-000000000001",secondID="00000000-0000-0000-0000-000000000002"
        let first=app.buttons["xt.sidebar.chat."+firstID],second=app.buttons["xt.sidebar.chat."+secondID]
        let trash=app.buttons["xt.sidebar.delete."+firstID]
        let alert=app.alerts["删除这条对话？"]
        XCTAssertTrue(app.buttons["xt.tab.chat"].waitForExistence(timeout:5))
        app.buttons["xt.tab.chat"].tap()
        openChatSidebar(app)
        XCTAssertTrue(first.waitForExistence(timeout:5) && second.waitForExistence(timeout:5))
        XCTAssertTrue(trash.isHittable)
        XCTAssertGreaterThanOrEqual(trash.frame.height,44)
        XCTAssertGreaterThanOrEqual(trash.frame.width,44)
        trash.tap()
        XCTAssertTrue(alert.waitForExistence(timeout:5))
        alert.buttons["取消"].tap()
        XCTAssertTrue(first.exists && second.exists)
        // Long press and the explicit control must use the same confirmation.
        first.press(forDuration:1)
        let action=app.buttons["删除"]
        XCTAssertTrue(action.waitForExistence(timeout:5));action.tap()
        XCTAssertTrue(alert.waitForExistence(timeout:5))
        alert.buttons["删除"].tap()
        let gone=XCTNSPredicateExpectation(predicate:NSPredicate(format:"exists == false"),object:first)
        XCTAssertEqual(XCTWaiter.wait(for:[gone],timeout:5),.completed)
        XCTAssertTrue(second.exists)
        app.buttons["xt.sidebar.历史"].tap()
        let remaining=app.buttons["solar.history."+secondID]
        XCTAssertTrue(remaining.waitForExistence(timeout:5))
        XCTAssertFalse(app.buttons["solar.history."+firstID].exists)

        // Relaunch the same isolated store without reseeding or model calls.
        app.terminate()
        app.launchEnvironment["SOLAR_UI_TEST_DELETE_SEED"]="0"
        app.launch()
        XCTAssertTrue(app.buttons["xt.tab.chat"].waitForExistence(timeout:5))
        app.buttons["xt.tab.chat"].tap()
        openChatSidebar(app)
        XCTAssertTrue(second.waitForExistence(timeout:5))
        XCTAssertFalse(first.exists)
    }
    private func capture(_ app:XCUIApplication,name:String){
        let image=XCTAttachment(screenshot:app.screenshot())
        image.name=name;image.lifetime = .keepAlways;add(image)
    }

    /// Native screenshot evidence and accessibility/layout assertions. These
    /// checks never send a prompt, open a website, or read real account data.
    func testNativeHomeWorkbenchSidebarLightAndDark()throws{
        continueAfterFailure=false
        for style in ["light","dark"]{
            let app=XCUIApplication()
            app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH"]="1"
            app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
            app.launchEnvironment["SOLAR_UI_TEST_STYLE"]=style
            app.launch()
            defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
            let home=app.buttons["xt.tab.home"],chat=app.buttons["xt.tab.chat"],workbench=app.buttons["xt.tab.workbench"]
            XCTAssertTrue(home.waitForExistence(timeout:10))
            for item in [home,chat,workbench]{
                XCTAssertTrue(item.isHittable)
                XCTAssertGreaterThanOrEqual(item.frame.height,44)
            }
            let task=app.buttons["xt.home.task"]
            XCTAssertFalse(app.buttons["xt.home.newChat"].exists)
            XCTAssertTrue(app.buttons["xt.home.connection"].isHittable && task.isHittable)
            XCTAssertGreaterThanOrEqual(task.frame.height,44)
            capture(app,name:"XT-Home-"+style)

            chat.tap()
            XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
            XCTAssertFalse(app.buttons["xt.chat.newChat"].exists)
            capture(app,name:"XT-ChatNew-"+style)
            openChatSidebar(app)
            let newChat=app.buttons["xt.sidebar.newChat"]
            XCTAssertTrue(newChat.isHittable)
            XCTAssertGreaterThanOrEqual(newChat.frame.height,44)
            let historyRow=app.buttons["xt.sidebar.chat.00000000-0000-0000-0000-000000000001"]
            XCTAssertTrue(historyRow.waitForExistence(timeout:5))
            capture(app,name:"XT-ChatSidebar-"+style)
            if style=="light"{
                let search=app.textFields["xt.sidebar.search"]
                XCTAssertTrue(search.waitForExistence(timeout:5));search.tap()
                search.typeText("unmatchedfixture")
                XCTAssertTrue(app.staticTexts["未找到匹配标题"].waitForExistence(timeout:5))
                XCTAssertFalse(historyRow.exists)
                app.buttons["清除搜索"].tap()
                XCTAssertTrue(historyRow.waitForExistence(timeout:5))
            }
            newChat.tap()
            XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
            openChatSidebar(app);capture(app,name:"XT-ChatNewSidebar-"+style)
            XCTAssertTrue(historyRow.waitForExistence(timeout:5));historyRow.tap()
            XCTAssertTrue(app.staticTexts["solar.chat.reply"].waitForExistence(timeout:5))
            capture(app,name:"XT-ChatHistory-"+style)
            openChatSidebar(app);capture(app,name:"XT-ChatHistorySidebar-"+style)
            app.buttons["xt.sidebar.close"].tap()

            workbench.tap()
            let tiles=["browser","github","development","build","connections","settings"].map{app.buttons["xt.workbench."+$0]}
            XCTAssertTrue(tiles[0].waitForExistence(timeout:5))
            for item in tiles{
                XCTAssertTrue(item.exists)
                XCTAssertGreaterThanOrEqual(item.frame.width,44)
                XCTAssertGreaterThanOrEqual(item.frame.height,44)
            }
            for pair in [(0,1),(2,3),(4,5)]{
                XCTAssertEqual(tiles[pair.0].frame.width,tiles[pair.1].frame.width,accuracy:3)
                XCTAssertEqual(tiles[pair.0].frame.height,tiles[pair.1].frame.height,accuracy:4)
            }
            capture(app,name:"XT-Workbench-"+style)
            let openSidebar=app.buttons["xt.sidebar.open"]
            XCTAssertTrue(openSidebar.isHittable);openSidebar.tap()
            let close=app.buttons["xt.sidebar.close"],projects=app.buttons["xt.sidebar.项目"]
            XCTAssertTrue(close.waitForExistence(timeout:5))
            XCTAssertGreaterThanOrEqual(close.frame.height,44)
            XCTAssertTrue(projects.isHittable);XCTAssertGreaterThanOrEqual(projects.frame.height,44)
            capture(app,name:"XT-Sidebar-"+style)
            close.tap()

            if style=="light"{
                // Full-screen browser must own one navigation surface and
                // leave no redundant, clickable outer tab bar underneath.
                tiles[0].tap()
                XCTAssertTrue(app.buttons["xt.workbench.browser.open"].waitForExistence(timeout:5))
                XCTAssertFalse(workbench.isHittable)
                XCTAssertEqual(app.navigationBars.count,1)
                let back=app.buttons["xt.navigation.back"]
                XCTAssertTrue(back.waitForExistence(timeout:5));back.tap()
                let visible=XCTNSPredicateExpectation(predicate:NSPredicate(format:"hittable == true"),object:workbench)
                XCTAssertEqual(XCTWaiter.wait(for:[visible],timeout:5),.completed)
            }
            app.terminate()
        }
    }

    func testAccessibilitySizeCanReachWorkbenchControls()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
        // Request an accessibility content-size category for the simulator.
        // The test asserts usable controls, not a specific rendered point size.
        app.launchArguments += ["-UIPreferredContentSizeCategoryName","UICTContentSizeCategoryAccessibilityM"]
        app.launch()
        defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
        let workbench=app.buttons["xt.tab.workbench"]
        XCTAssertTrue(workbench.waitForExistence(timeout:10));workbench.tap()
        let settings=app.buttons["xt.workbench.settings"]
        reveal(settings,app)
        XCTAssertGreaterThanOrEqual(settings.frame.height,44)
        capture(app,name:"XT-Workbench-Accessibility")
        settings.tap()
        let back=app.buttons["xt.navigation.back"]
        XCTAssertTrue(back.waitForExistence(timeout:5));XCTAssertGreaterThanOrEqual(back.frame.height,44)
    }

    func testSiriLocalHistoryOptInIsExplicitAndReversible()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH"]="1"
        app.launchEnvironment["SOLAR_UI_TEST_FIXTURE"]="1"
        app.launch()
        defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
        let workbench=app.buttons["xt.tab.workbench"]
        XCTAssertTrue(workbench.waitForExistence(timeout:10));workbench.tap()
        let settings=app.buttons["xt.workbench.settings"]
        reveal(settings,app);settings.tap()
        let records=app.buttons["xt.settings.siriRecords"]
        XCTAssertTrue(records.waitForExistence(timeout:5));records.tap()
        let toggle=app.switches["xt.siri.records.optIn"]
        XCTAssertTrue(toggle.waitForExistence(timeout:5));XCTAssertEqual(toggle.value as? String,"0")
        capture(app,name:"XT-Siri-Records-Default-Off")
        func tapNativeSwitch(){
            let inner=toggle.switches.firstMatch
            if inner.exists && inner.isHittable{inner.tap()}
            else{toggle.coordinate(withNormalizedOffset:CGVector(dx:0.94,dy:0.5)).tap()}
        }
        tapNativeSwitch()
        let confirmation=app.alerts.firstMatch
        XCTAssertTrue(confirmation.waitForExistence(timeout:5))
        confirmation.buttons["启用"].tap()
        let enabled=XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@","1"),object:toggle)
        XCTAssertEqual(XCTWaiter.wait(for:[enabled],timeout:5),.completed)
        XCTAssertTrue(app.staticTexts["没有本机 Siri 记录"].exists)
        tapNativeSwitch()
        let disabled=XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@","0"),object:toggle)
        XCTAssertEqual(XCTWaiter.wait(for:[disabled],timeout:5),.completed)
        app.buttons["完成"].tap()
        XCTAssertTrue(records.waitForExistence(timeout:5))
    }


}
