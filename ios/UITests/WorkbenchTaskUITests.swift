import XCTest
final class WorkbenchTaskUITests:XCTestCase {
    private func bringIntoView(_ item:XCUIElement,_ app:XCUIApplication) {
        for _ in 0..<8 {
            if item.waitForExistence(timeout:1),item.isHittable {return}
            app.swipeUp()
        }
        XCTAssertTrue(item.exists && item.isHittable)
    }
    func testNaturalLanguagePatchRequiresFullDiffAndApproval() {
        continueAfterFailure=false
        let app=XCUIApplication()
        app.launchEnvironment["SOLAR_UI_TEST_WORKBENCH_TASK"]="1"
        app.launch()
        defer{app.terminate()}
        let task=app.textViews["workbench-task-input"]
        XCTAssertTrue(task.waitForExistence(timeout:8));task.tap();task.typeText("Update README")
        let read=app.switches["workbench-github-read"]
        bringIntoView(read,app);read.tap()
        let repo=app.textFields["workbench-repos"]
        bringIntoView(repo,app);repo.tap();repo.typeText("fixture/repo")
        let write=app.switches["workbench-github-write"]
        bringIntoView(write,app);write.tap()
        let consent=app.switches["workbench-consent"]
        bringIntoView(consent,app);consent.tap()
        let start=app.buttons["workbench-start"]
        bringIntoView(start,app);XCTAssertTrue(start.isEnabled);start.tap()
        let preview=app.descendants(matching:.any)["workbench-approval-preview"]
        bringIntoView(preview,app)
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format:"label CONTAINS %@","Fixture change")).firstMatch.exists)
        let approve=app.buttons["workbench-approve"]
        bringIntoView(approve,app);XCTAssertFalse(approve.isEnabled)
        let check=app.switches["workbench-review-confirmed"]
        XCTAssertTrue(check.waitForExistence(timeout:8));if !check.isHittable {app.swipeDown()};check.tap()
        bringIntoView(approve,app);XCTAssertTrue(approve.isEnabled);approve.tap()
        let result=app.staticTexts["Fixture patch applied (mock only)"]
        bringIntoView(result,app)
        XCTAssertTrue(result.waitForExistence(timeout:10))
        let attachment=XCTAttachment(screenshot:app.screenshot());attachment.name="XT-Workbench-Approved-Fixture";attachment.lifetime = .keepAlways;add(attachment)
    }
}
