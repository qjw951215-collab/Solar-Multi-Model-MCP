import XCTest

final class DirectModelSwitchUITests:XCTestCase {
    private func bringIntoView(_ item:XCUIElement,_ app:XCUIApplication){
        for _ in 0..<6 {
            if item.waitForExistence(timeout:1) && item.isHittable{return}
            app.swipeUp()
        }
        XCTAssertTrue(item.exists && item.isHittable)
    }
    func testSwitchFromExistingChatUsesSelectedProviderCatalogAndKeepsHistory()throws {
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_MODEL_SWITCH"]="1"
        app.launch()
        let tab=app.buttons["xt.tab.chat"]
        XCTAssertTrue(tab.waitForExistence(timeout:10));tab.tap()
        defer{if app.state == .runningForeground || app.state == .runningBackground{app.terminate()}}
        XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:10))
        app.buttons["xt.sidebar.open"].tap()
        let sidebarHistory=app.buttons["xt.sidebar.chat.00000000-0000-0000-0000-000000000033"]
        XCTAssertTrue(sidebarHistory.waitForExistence(timeout:10));sidebarHistory.tap()
        let history=app.buttons["solar.history.00000000-0000-0000-0000-000000000033"]
        // The history screen also has a switch button; require navigating
        // into the old chat before opening the picker, not simply tapping it.
        XCTAssertTrue(app.buttons["solar.chat.connection"].waitForExistence(timeout:8))
        let oldReply=app.staticTexts["solar.chat.reply"]
        XCTAssertTrue(oldReply.waitForExistence(timeout:5));XCTAssertEqual(oldReply.label,"旧供应商回答")
        let entry=app.buttons["solar.direct.quickSwitch"]
        XCTAssertTrue(entry.waitForExistence(timeout:5));entry.tap()
        XCTAssertTrue(app.navigationBars["切换 API 模型"].waitForExistence(timeout:5))
        let supplier=app.buttons["solar.direct.quick.profile.00000000-0000-0000-0000-000000000032"]
        XCTAssertTrue(supplier.waitForExistence(timeout:5));supplier.tap()
        let read=app.buttons["solar.direct.quick.discover"]
        bringIntoView(read,app);read.tap()
        let next=app.buttons["solar.direct.quick.model.mock-b-next"]
        bringIntoView(next,app);next.tap()
        let switchTo=app.buttons["solar.direct.quick.apply"]
        bringIntoView(switchTo,app)
        let pickerShot=XCTAttachment(screenshot:app.screenshot());pickerShot.name="XT-Direct-Model-Picker";pickerShot.lifetime = .keepAlways;add(pickerShot)
        switchTo.tap()

        let closed=app.navigationBars["切换 API 模型"].waitForNonExistence(timeout:12)
        if !closed{print("MODEL_SWITCH_FAILURE",app.debugDescription)}
        XCTAssertTrue(closed,"The picker must close after saving a model.")
        let current=app.buttons["solar.chat.connection"]
        let exists=current.waitForExistence(timeout:12)
        let chatShot=XCTAttachment(screenshot:app.screenshot());chatShot.name="XT-Direct-Model-Selected-Chat";chatShot.lifetime = .keepAlways;add(chatShot)
        if !exists{print("MODEL_SWITCH_CHAT_FAILURE",app.debugDescription)}
        XCTAssertTrue(exists,"The active chat must expose its selected connection button.")
        let selectedLabel=NSPredicate(format:"label CONTAINS %@ AND label CONTAINS %@","模拟供应商 B","mock-b-next")
        XCTAssertEqual(XCTWaiter.wait(for:[XCTNSPredicateExpectation(predicate:selectedLabel,object:current)],timeout:8),.completed)
        // A different profile/model starts a fresh chat, keeping old content
        // in local history. This fixture never reads Keychain or sends network.
        XCTAssertTrue(app.staticTexts["今天想聊什么？"].waitForExistence(timeout:5))
        XCTAssertFalse(app.staticTexts["旧供应商回答"].exists)
        app.buttons["xt.sidebar.open"].tap()
        XCTAssertTrue(app.buttons["xt.sidebar.chat.00000000-0000-0000-0000-000000000033"].waitForExistence(timeout:5))
        app.buttons["xt.sidebar.历史"].tap()
        XCTAssertTrue(history.waitForExistence(timeout:5))
        let screenshot=XCTAttachment(screenshot:app.screenshot());screenshot.name="XT-Direct-Model-Switched";screenshot.lifetime = .keepAlways;add(screenshot)
    }
}
