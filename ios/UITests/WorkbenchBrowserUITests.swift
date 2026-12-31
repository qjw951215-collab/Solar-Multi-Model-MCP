import XCTest

final class WorkbenchBrowserUITests:XCTestCase {
    func testPublicSyntheticBrowserAndRestrictedVisibleText()throws{
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["XT_WORKBENCH_PUBLIC_FIXTURE"]="1"
        app.launch()
        let tab=app.buttons["xt.tab.workbench"]
        XCTAssertTrue(tab.waitForExistence(timeout:12));tab.tap()
        let tile=app.buttons["xt.workbench.browser"]
        XCTAssertTrue(tile.waitForExistence(timeout:10));tile.tap()
        let open=app.buttons["xt.workbench.browser.open"]
        XCTAssertTrue(open.waitForExistence(timeout:8))
        XCTAssertFalse(app.buttons["xt.workbench.browser.read"].exists,"Manual browsing must not expose AI read tools.")
        let fixture=app.buttons["xt.workbench.browser.fixture"]
        XCTAssertTrue(fixture.waitForExistence(timeout:5));fixture.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","页面已加载")).firstMatch.waitForExistence(timeout:20))
        app.buttons["xt.workbench.browser.stop"].tap()
        let stopped=app.staticTexts["xt.workbench.browser.notice"]
        let closed=XCTNSPredicateExpectation(predicate:NSPredicate(format:"label CONTAINS %@","已停止并释放"),object:stopped)
        XCTAssertEqual(XCTWaiter.wait(for:[closed],timeout:8),.completed)
        XCTAssertEqual(app.state,.runningForeground,"Stopping WebKit must not terminate XT.")
        XCTAssertTrue(app.staticTexts["没有打开网页"].waitForExistence(timeout:5))

        let mode=app.segmentedControls.firstMatch.buttons["受限 AI 浏览"]
        XCTAssertTrue(mode.waitForExistence(timeout:5));mode.tap()
        let grant=app.buttons["xt.workbench.browser.allowAI"]
        XCTAssertTrue(grant.waitForExistence(timeout:5));grant.tap()
        XCTAssertTrue(fixture.waitForExistence(timeout:5));fixture.tap()
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","页面已加载")).firstMatch.waitForExistence(timeout:20))
        let read=app.buttons["xt.workbench.browser.read"]
        XCTAssertTrue(read.waitForExistence(timeout:5));read.tap()
        let result=app.staticTexts["xt.workbench.browser.toolResult"]
        XCTAssertTrue(result.waitForExistence(timeout:8))
        XCTAssertTrue(result.label.contains("不可信数据"))
        let snapshot=app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","公开合成测试页面")).firstMatch
        XCTAssertTrue(snapshot.waitForExistence(timeout:5))
        XCTAssertFalse(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","INVISIBLE_FIXTURE_CONTENT")).firstMatch.exists)
        app.buttons["xt.workbench.browser.takeover"].tap()
        XCTAssertFalse(read.exists)
        // No form submission, inference, external URL, login, or personal data.
    }
}
