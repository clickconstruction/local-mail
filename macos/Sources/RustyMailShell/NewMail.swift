import Foundation

/// One new Inbox mail the server says to announce: who it is from, what it is about and
/// where it is. The server decides which mail that is (each sender's "Notify me") and
/// never sends a body here, so a notification cannot show one.
public struct MailAnnouncement: Decodable, Equatable, Sendable {
    public let account: String
    public let folder: String
    public let uid: Int
    /// The sender's name, or the address when the mail gives no name.
    public let sender: String
    public let subject: String

    public static let unknownSender = "Unknown sender"
    /// The dashboard's wording for a mail without a subject (EmailBody.tsx).
    public static let noSubject = "(No subject)"

    public init(account: String, folder: String, uid: Int, sender: String, subject: String) {
        self.account = account
        self.folder = folder
        self.uid = uid
        self.sender = sender
        self.subject = subject
    }

    /// The notification's title: the sender.
    public var title: String { Self.shown(sender, else: Self.unknownSender) }
    /// The notification's text: the subject, and nothing else of the mail.
    public var text: String { Self.shown(subject, else: Self.noSubject) }

    private static func shown(_ value: String, else fallback: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? fallback : trimmed
    }

    public var reference: MailReference { MailReference(account: account, folder: folder, uid: uid) }

    /// One per mail, so the same mail announced again replaces its notification.
    public var identifier: String { [account, folder, String(uid)].joined(separator: "\n") }

    enum InfoKey {
        static let account = "account"
        static let folder = "folder"
        static let uid = "uid"
    }

    /// What the notification carries so that a click can open the mail.
    public var userInfo: [String: Any] {
        [InfoKey.account: account, InfoKey.folder: folder, InfoKey.uid: uid]
    }

    /// The mail a clicked notification names, or nil when it is not one of these.
    public static func reference(in userInfo: [AnyHashable: Any]) -> MailReference? {
        guard let account = userInfo[InfoKey.account] as? String, !account.isEmpty,
              let folder = userInfo[InfoKey.folder] as? String, !folder.isEmpty,
              let uid = userInfo[InfoKey.uid] as? Int, uid > 0 else { return nil }
        return MailReference(account: account, folder: folder, uid: uid)
    }
}

/// The server's answer to "what arrived since `after`?".
public struct NewMail: Decodable, Equatable, Sendable {
    /// The newest mail on this Mac; the next question starts after it.
    public let latest: Int
    public let mails: [MailAnnouncement]

    public init(latest: Int, mails: [MailAnnouncement]) {
        self.latest = latest
        self.mails = mails
    }
}

/// Remembers how far new mail has been announced. It lives as long as the app runs, so a
/// server restart (pausing and resuming downloads) neither repeats nor skips mail.
public struct NewMailWatch: Sendable {
    /// How often the app asks its own server. Only the server's cache is read.
    public static let pollSeconds = 30

    /// The `latest` of the last answer; nil until the first one.
    public private(set) var after: Int?

    public init() {}

    /// Takes an answer and gives the mail to announce now.
    public mutating func take(_ answer: NewMail) -> [MailAnnouncement] {
        defer { after = answer.latest }
        // The first answer only says where to start: mail already on this Mac is not new.
        return after == nil ? [] : answer.mails
    }
}
