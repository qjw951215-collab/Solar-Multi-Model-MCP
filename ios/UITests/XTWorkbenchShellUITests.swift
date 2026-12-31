import XCTest

final class XTWorkbenchShellUITests:XCTestCase {
    private func reveal(_ item:XCUIElement,_ app:XCUIApplication){
        for _ in 0..<6{
            if item.waitForExistence(timeout:1) && item.isHittable{return}
            app.swipeUp()
        }
        XCTAssertTrue(item.exists && item.isHittable)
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
        XCTAssertTrue(app.buttons["xt.home.newChat"].exists)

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
            XCTAssertTrue(app.buttons["xt.home.newChat"].waitForExistence(timeout:5))
            chat.tap()
            XCTAssertTrue(answer.waitForExistence(timeout:5))
        }
        print("XT_WORKBENCH_MOCK_TAB_INTERACTIONS",ProcessInfo.processInfo.systemUptime-start)
        app.buttons["返回对话"].tap()
        XCTAssertTrue(app.buttons["solar.history.00000000-0000-0000-0000-000000000001"].waitForExistence(timeout:5))
        workbench.tap()
        let capture=XCTAttachment(screenshot:app.screenshot());capture.name="XT-Workbench-Native";capture.lifetime = .keepAlways;add(capture)
    }
}
