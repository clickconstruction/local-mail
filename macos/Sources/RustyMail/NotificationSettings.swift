import SwiftUI
import UserNotifications
import RustyMailShell

/// General settings: whether macOS lets the app announce new mail, and where to change that.
/// Which senders notify is set per sender in the mail window, not here.
struct NewMailNotificationSection: View {
    @ObservedObject private var notifier = NewMailNotifier.shared

    /// The Notifications pane of System Settings, on this app's row where macOS supports it.
    private static var systemSettings: URL? {
        var parts = URLComponents(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension")
        if let id = Bundle.main.bundleIdentifier { parts?.queryItems = [URLQueryItem(name: "id", value: id)] }
        return parts?.url
    }

    var body: some View {
        Section {
            LabeledContent("New mail") {
                switch notifier.authorization {
                case .notDetermined:
                    Button("Allow Notifications…") { Task { await notifier.requestAuthorization() } }
                case .denied:
                    Button("Open Notification Settings") {
                        if let url = Self.systemSettings { NSWorkspace.shared.open(url) }
                    }
                case .authorized, .provisional:
                    Text("On").foregroundStyle(.secondary)
                default:
                    Text("Unavailable").foregroundStyle(.secondary)
                }
            }
        } header: {
            Text("Notifications")
        } footer: {
            Text(explanation).fixedSize(horizontal: false, vertical: true)
        }
        .task { await notifier.refreshAuthorization() }
    }

    private var explanation: String {
        var text = "\(AppInfo.name()) announces new Inbox mail from people and from priority senders, with the sender and the subject. To change it for one sender, open their sender settings and use Notify me."
        switch notifier.authorization {
        case .notDetermined: text += " macOS asks for permission the first time such mail arrives."
        case .denied: text += " Notifications for \(AppInfo.name()) are turned off in System Settings."
        default: break
        }
        return text
    }
}
