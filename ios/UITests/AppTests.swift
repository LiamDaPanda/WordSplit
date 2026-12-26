import XCTest

/// The website has its own tests. These cover what only the native app does:
/// loading the bundled pages, keeping progress, and drawing confirm boxes.
final class AppTests: XCTestCase {
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    func testStudyKeepsProgressAcrossLaunches() {
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.buttons["Start"].waitForExistence(timeout: 60), "the page never loaded")
        shot("1-today")

        app.buttons["Practice"].tap()
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Pick the meaning'")).firstMatch.tap()
        let answer = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'A '")).firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout: 10))
        answer.tap()
        let next = app.buttons["Next"]
        XCTAssertTrue(next.waitForExistence(timeout: 10))
        sleep(2)
        shot("2-marked")
        next.tap()
        sleep(1)

        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["Keep going"].waitForExistence(timeout: 60), "progress was lost")
        shot("3-relaunched")

        app.buttons["Settings"].tap()
        let reset = app.buttons["Reset all progress"]
        XCTAssertTrue(reset.waitForExistence(timeout: 10))
        reset.tap()
        XCTAssertTrue(app.alerts.buttons["Cancel"].waitForExistence(timeout: 10), "confirm() was ignored")
        app.alerts.buttons["Cancel"].tap()
        XCTAssertFalse(app.staticTexts["Add to Home Screen"].exists)
        shot("4-settings")
    }
}
