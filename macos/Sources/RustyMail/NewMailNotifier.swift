import AppKit
import UserNotifications
import RustyMailShell

/// Announces new Inbox mail. The server decides which mail that is (each sender's
/// "Notify me"); this asks it what arrived, posts one notification per mail with the
/// sender and the subject, and opens the mail when its notification is clicked.
@MainActor
final class NewMailNotifier: NSObject, ObservableObject, UNUserNotificationCenterDelegate {
    static let shared = NewMailNotifier()

    /// What macOS allows this app. Nil until it was looked up, and outside an app bundle.
    @Published private(set) var authorization: UNAuthorizationStatus?
    private var watch = NewMailWatch()
    private var polling: Task<Void, Never>?
    private var asking = false

    /// Outside a bundle (tests, `swift run`) there is no notification centre, and asking for it raises.
    private var center: UNUserNotificationCenter? {
        Bundle.main.bundleIdentifier == nil ? nil : .current()
    }

    /// Before the app finishes launching, so a click that launched it is delivered.
    func register() {
        center?.delegate = self
    }

    /// Asks the running server what arrived, one request at a time. While downloads are
    /// paused nothing is announced; the watch still follows the cache, so what a later
    /// resume downloads counts as new.
    func start(_ client: ServerClient, paused: Bool) {
        stop()
        guard center != nil else { return }
        polling = Task { [weak self] in
            while !Task.isCancelled {
                await self?.check(client, announcing: !paused)
                try? await Task.sleep(for: .seconds(NewMailWatch.pollSeconds))
            }
        }
    }

    func stop() {
        polling?.cancel()
        polling = nil
    }

    private func check(_ client: ServerClient, announcing: Bool) async {
        // A failed answer leaves the watch where it was; the next one covers the gap.
        guard let answer = try? await client.newMail(after: watch.after), !Task.isCancelled else { return }
        let mails = watch.take(answer)
        // Waiting for the owner's answer to macOS must not hold up the next check.
        if announcing, !mails.isEmpty { Task { await announce(mails) } }
    }

    private func announce(_ mails: [MailAnnouncement]) async {
        guard let center, await allowed(by: center) else { return }
        for mail in mails {
            let content = UNMutableNotificationContent()
            content.title = mail.title
            content.body = mail.text
            content.sound = .default
            content.threadIdentifier = mail.account
            content.userInfo = mail.userInfo
            try? await center.add(UNNotificationRequest(identifier: mail.identifier, content: content, trigger: nil))
        }
    }

    /// macOS asks the owner once. The app asks for that the first time there is mail to
    /// announce (or from Settings), so the question comes with its reason, never at launch.
    private func allowed(by center: UNUserNotificationCenter) async -> Bool {
        var status = await center.notificationSettings().authorizationStatus
        if status == .notDetermined {
            // Mail that arrives while the question is open is not queued behind it.
            guard !asking else { return false }
            asking = true
            _ = try? await center.requestAuthorization(options: [.alert, .sound])
            asking = false
            status = await center.notificationSettings().authorizationStatus
        }
        authorization = status
        return status == .authorized || status == .provisional
    }

    /// For Settings: what macOS allows right now.
    func refreshAuthorization() async {
        guard let center else { return }
        authorization = await center.notificationSettings().authorizationStatus
    }

    /// For Settings: has macOS ask the owner, if it has not yet.
    func requestAuthorization() async {
        guard let center else { return }
        _ = await allowed(by: center)
    }

    /// Shown while the app is in front too: the mail list does not announce new mail itself.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    /// A click opens the mail. Dismissing a notification does nothing.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let clicked = response.actionIdentifier == UNNotificationDefaultActionIdentifier
        let mail = clicked ? MailAnnouncement.reference(in: response.notification.request.content.userInfo) : nil
        Task { @MainActor in
            if let mail { AppModel.shared.show(mail) }
            completionHandler()
        }
    }
}
