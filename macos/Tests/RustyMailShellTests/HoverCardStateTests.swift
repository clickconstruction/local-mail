import XCTest
@testable import RustyMailShell

final class HoverCardStateTests: XCTestCase {
    func testShowsOnlyAfterThePointerRestsAndGoesWhenItLeaves() {
        var card = HoverCardState()
        card.pointerMoved(inside: true)
        XCTAssertFalse(card.isShown)
        card.pointerRested()
        XCTAssertTrue(card.isShown)
        card.pointerMoved(inside: false)
        XCTAssertFalse(card.isShown)
    }

    func testAPointerThatOnlyCrossesShowsNothing() {
        var card = HoverCardState()
        card.pointerMoved(inside: true)
        card.pointerMoved(inside: false)
        card.pointerRested()
        XCTAssertFalse(card.isShown)
    }

    func testKeyboardFocusShowsAtOnceAndLeavingHides() {
        var card = HoverCardState()
        card.focusChanged(true)
        XCTAssertTrue(card.isShown)
        card.focusChanged(false)
        XCTAssertFalse(card.isShown)
    }

    func testAKeyOrClickPutsItAwayUntilThePointerComesBack() {
        var card = HoverCardState()
        card.pointerMoved(inside: true)
        card.pointerRested()
        card.dismiss()
        XCTAssertFalse(card.isShown)
        XCTAssertTrue(card.isHovering, "Escape does not move the pointer")
        card.pointerRested()
        XCTAssertTrue(card.isShown, "Only a fresh rest brings it back")
        card.dismiss()
        card.pointerMoved(inside: false)
        card.pointerMoved(inside: true)
        XCTAssertFalse(card.isShown)
        card.pointerRested()
        XCTAssertTrue(card.isShown)
    }

    func testDismissedWhileFocusedStaysAwayUntilFocusReturns() {
        var card = HoverCardState()
        card.focusChanged(true)
        card.dismiss()
        XCTAssertFalse(card.isShown)
        card.focusChanged(false)
        card.focusChanged(true)
        XCTAssertTrue(card.isShown)
    }

    func testFocusKeepsTheCardWhenThePointerLeaves() {
        var card = HoverCardState()
        card.focusChanged(true)
        card.pointerMoved(inside: true)
        card.pointerRested()
        card.pointerMoved(inside: false)
        XCTAssertTrue(card.isShown)
    }
}
