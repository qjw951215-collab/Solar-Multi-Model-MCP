import XCTest
final class WorkbenchTaskUITests:XCTestCase {
    private func bringIntoView(_ item:XCUIElement,_ app:XCUIApplication) {
        for _ in 0..<8 {
            if item.waitForExistence(timeout:1),item.isHittable {return}
            app.swipeUp()
        }
        XCTAssertTrue(item.exists && item.isHittable)
    }
    private func tapNativeSwitch(_ row:XCUIElement,_ app:XCUIApplication){
        bringIntoView(row,app)
        // SwiftUI Form exposes both a full-width labelled switch row and an
        // inner UISwitch. Tapping the center of the row can tap only the label.
        let control=row.switches.firstMatch
        if control.exists && control.isHittable{control.tap()}
        else{row.coordinate(withNormalizedOffset:CGVector(dx:0.94,dy:0.5)).tap()}
        let on=XCTNSPredicateExpectation(predicate:NSPredicate(format:"value == %@","1"),object:row)
        XCTAssertEqual(XCTWaiter.wait(for:[on],timeout:5),.completed)
    }
    private func finishTyping(_ app:XCUIApplication){
        let done=app.buttons["workbench-keyboard-done"]
        if done.waitForExistence(timeout:3){done.tap()}
        else if app.keyboards.firstMatch.exists{app.swipeUp()}
    }
    func testNaturalLanguagePatchRequiresFullDiffAndApproval() {
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH_TASK"]="1"
        app.launch()
        defer{app.terminate()}
        let task=app.textViews["workbench-task-input"]
        XCTAssertTrue(task.waitForExistence(timeout:8));task.tap();task.typeText("Update README")
        finishTyping(app)
        let read=app.switches["workbench-github-read"]
        tapNativeSwitch(read,app)
        let repo=app.textFields["workbench-repos"]
        bringIntoView(repo,app);repo.tap();repo.typeText("fixture/repo")
        finishTyping(app)
        let write=app.switches["workbench-github-write"]
        tapNativeSwitch(write,app)
        let consent=app.switches["workbench-consent"]
        tapNativeSwitch(consent,app)
        let start=app.buttons["workbench-start"]
        bringIntoView(start,app);XCTAssertTrue(start.isEnabled);start.tap()
        let preview=app.descendants(matching:.any)["workbench-approval-preview"]
        bringIntoView(preview,app)
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","Fixture change")).firstMatch.exists)
        let approve=app.buttons["workbench-approve"]
        bringIntoView(approve,app);XCTAssertFalse(approve.isEnabled)
        let check=app.switches["workbench-review-confirmed"]
        XCTAssertTrue(check.waitForExistence(timeout:8));if !check.isHittable {app.swipeDown()};tapNativeSwitch(check,app)
        bringIntoView(approve,app);XCTAssertTrue(approve.isEnabled);approve.tap()
        let result=app.staticTexts["Fixture patch applied (mock only)"]
        bringIntoView(result,app)
        XCTAssertTrue(result.waitForExistence(timeout:10))
        let attachment=XCTAttachment(screenshot:app.screenshot());attachment.name="XT-Workbench-Approved-Fixture";attachment.lifetime = .keepAlways;add(attachment)
    }
}
