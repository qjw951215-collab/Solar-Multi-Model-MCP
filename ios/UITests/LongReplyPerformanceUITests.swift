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
