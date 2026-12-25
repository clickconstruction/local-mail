import Foundation

/// What the card over the bottom bar's Resume or Pause button says: how things stand now,
/// and what choosing the button will do. The wording follows the confirmation it leads to.
public struct DownloadBriefing: Equatable, Sendable {
    public struct Step: Equatable, Sendable {
        public let text: String
        public var notes: [String] = []
    }

    public let title: String
    public let summary: String
    public let heading: String
    public let steps: [Step]

    /// Addresses the card names before it counts the rest.
    public static let namedAccounts = 2

    /// - Parameter lastCheck: how long ago mail was last checked ("5 min ago"), if it ever was.
    public init(_ change: DownloadChange, accounts: [String], interval: Int, lastCheck: String?,
                scheduledTriage: Bool, app: String = AppInfo.name()) {
        let every = "every " + MailActivity.cadence(interval)
        let last: Step
        switch change {
        case .resume where accounts.isEmpty:
            title = "Downloads are paused"
            summary = "No account is connected yet, so there is nothing to fetch. Add one in Accounts."
            last = Step(text: "Turn downloads on, checking " + every,
                        notes: ["An account you add after that starts downloading as soon as it connects."])
        case .resume:
            title = "Downloads are paused"
            summary = ["Nothing is being fetched.", lastCheck.map { "The last check was \($0)." },
                       "You stay signed in and keep the mail already on this Mac."]
                .compactMap { $0 }.joined(separator: " ")
            last = Step(text: "Check \(Self.subject(accounts)) now, then \(every)",
                        notes: [Self.names(accounts),
                                scheduledTriage ? "Scheduled triage suggestions resume too." : nil].compactMap { $0 })
        case .pause:
            title = "Downloads are on"
            summary = accounts.isEmpty ? "No account is connected yet, so there is nothing to check."
                : "\(app) checks \(Self.subject(accounts)) \(every) while it is running."
            last = Step(text: "Stop downloads and scheduled triage for all accounts",
                        notes: ["You stay signed in and keep the mail already on this Mac."])
        }
        heading = change == .resume ? "Resume will" : "Pause will"
        steps = [Step(text: "Ask you to confirm"),
                 Step(text: "Reload the mail window", notes: ["Save unfinished work first."]),
                 last]
    }

    /// The whole card as one passage, for VoiceOver.
    public var spoken: String {
        let actions = steps.map { ([$0.text + "."] + $0.notes).joined(separator: " ") }
        return ([title + ".", summary, heading + ":"] + actions).joined(separator: " ")
    }

    static func subject(_ accounts: [String]) -> String {
        switch accounts.count {
        case 1: return accounts[0]
        case 2: return "both accounts"
        default: return "all \(accounts.count) accounts"
        }
    }

    /// The addresses behind "both accounts" or "all 5 accounts". One account is already named.
    static func names(_ accounts: [String]) -> String? {
        guard accounts.count > 1 else { return nil }
        let named = accounts.prefix(namedAccounts).joined(separator: ", ")
        let rest = accounts.count - namedAccounts
        return rest > 0 ? "\(named) and \(rest) more" : named
    }
}
