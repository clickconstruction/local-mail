import XCTest
@testable import RustyMailShell

final class DownloadBriefingTests: XCTestCase {
    private func card(_ change: DownloadChange, _ accounts: [String] = ["a@example.com", "b@example.com"],
                      interval: Int = 300, lastCheck: String? = "5 min ago",
                      triage: Bool = false) -> DownloadBriefing {
        DownloadBriefing(change, accounts: accounts, interval: interval, lastCheck: lastCheck,
                         scheduledTriage: triage, app: "Local Mail")
    }

    func testEveryCardConfirmsThenReloadsBeforeItActs() {
        for briefing in [card(.resume), card(.resume, []), card(.pause), card(.pause, [])] {
            XCTAssertEqual(briefing.steps.count, 3)
            XCTAssertEqual(briefing.steps[0], .init(text: "Ask you to confirm"))
            XCTAssertEqual(briefing.steps[1], .init(text: "Reload the mail window",
                                                    notes: ["Save unfinished work first."]))
        }
    }

    func testResumeSaysWhatIsKeptAndWhichAccountsWillBeChecked() {
        let both = card(.resume)
        XCTAssertEqual(both.title, "Downloads are paused")
        XCTAssertEqual(both.heading, "Resume will")
        XCTAssertEqual(both.summary, "Nothing is being fetched. The last check was 5 min ago. "
                       + "You stay signed in and keep the mail already on this Mac.")
        XCTAssertEqual(both.steps[2], .init(text: "Check both accounts now, then every 5 minutes",
                                            notes: ["a@example.com, b@example.com"]))
        let one = card(.resume, ["a@example.com"], interval: 60, lastCheck: nil, triage: true)
        XCTAssertEqual(one.summary, "Nothing is being fetched. You stay signed in and keep the mail already on this Mac.")
        XCTAssertEqual(one.steps[2], .init(text: "Check a@example.com now, then every minute",
                                           notes: ["Scheduled triage suggestions resume too."]))
        let many = card(.resume, (1...5).map { "u\($0)@example.com" }, interval: 3600)
        XCTAssertEqual(many.steps[2], .init(text: "Check all 5 accounts now, then every hour",
                                            notes: ["u1@example.com, u2@example.com and 3 more"]))
    }

    func testResumeWithNoAccountSaysThereIsNothingToFetchYet() {
        let none = card(.resume, [], triage: true)
        XCTAssertEqual(none.summary, "No account is connected yet, so there is nothing to fetch. Add one in Accounts.")
        XCTAssertEqual(none.steps[2].text, "Turn downloads on, checking every 5 minutes")
        XCTAssertEqual(none.steps[2].notes, ["An account you add after that starts downloading as soon as it connects."])
        XCTAssertFalse(none.spoken.contains("last check"))
    }

    func testPauseMatchesItsConfirmation() {
        let running = card(.pause, ["a@example.com"], interval: 900)
        XCTAssertEqual(running.title, "Downloads are on")
        XCTAssertEqual(running.heading, "Pause will")
        XCTAssertEqual(running.summary, "Local Mail checks a@example.com every 15 minutes while it is running.")
        XCTAssertEqual(running.steps[2], .init(text: "Stop downloads and scheduled triage for all accounts",
                                               notes: ["You stay signed in and keep the mail already on this Mac."]))
        XCTAssertEqual(card(.pause, []).summary, "No account is connected yet, so there is nothing to check.")
    }

    func testSpokenCardReadsInOrder() {
        XCTAssertEqual(card(.pause).spoken, "Downloads are on. Local Mail checks both accounts every 5 minutes "
                       + "while it is running. Pause will: Ask you to confirm. Reload the mail window. "
                       + "Save unfinished work first. Stop downloads and scheduled triage for all accounts. "
                       + "You stay signed in and keep the mail already on this Mac.")
    }
}
