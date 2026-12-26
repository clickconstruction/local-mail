import SwiftUI
import RustyMailShell

extension DownloadChange {
    var action: String { self == .resume ? "Resume Downloads" : "Pause Downloads" }
    /// The bottom bar's button, where the status beside it says what is resumed or paused.
    var shortAction: String { self == .resume ? "Resume" : "Pause" }
    var progress: String { self == .resume ? "Resuming downloads…" : "Pausing downloads…" }
    var status: String { self == .resume ? "Mail downloads paused" : "Mail downloads on" }

    func explanation(scheduledTriage: Bool) -> String {
        var text: String
        switch self {
        case .resume:
            text = "Local Mail will check all connected accounts now, then download and index mail on this Mac on schedule. Closing the window won’t stop downloads."
            if scheduledTriage { text += " Scheduled triage suggestions will resume too." }
            text += " You can pause again here."
        case .pause:
            text = "Downloads and scheduled triage will stop. You’ll stay signed in and keep the mail already on this Mac."
        }
        return text + "\n\nThe mail window will reload. Save any unfinished work first."
    }
}

struct DownloadControls: View {
    @EnvironmentObject private var model: AppModel

    /// The bottom bar's form: the button alone, which explains itself in a card.
    var compact = false
    /// False while the bar is showing its details, which would sit under the card.
    var explains = true
    /// How long ago mail was last checked, as the bar has read it.
    var lastCheck: String?

    var body: some View {
        DownloadRow(settings: model.settings, change: model.downloadChange, compact: compact,
                    hasAccounts: !compact || !model.accounts.isEmpty,
                    briefing: compact && explains ? briefing : nil) { change in
            Task { await model.applyDownloadChange(change) }
        }
        .disabled(model.phase != .running || model.signingIn)
    }

    private var briefing: DownloadBriefing {
        DownloadBriefing(DownloadChange(settings: model.settings), accounts: model.accounts,
                         interval: model.settings.syncIntervalSeconds, lastCheck: lastCheck,
                         scheduledTriage: model.settings.triageEveryHours > 0)
    }
}

/// The main window and General settings share the same action and confirmation.
struct DownloadRow: View {
    let settings: ShellSettings
    let change: DownloadChange?
    var compact = false
    /// Resume is the window's main action only once there is an account to check.
    var hasAccounts = true
    /// What the button's card says. Nil where the row explains itself in words.
    var briefing: DownloadBriefing?
    let onConfirm: (DownloadChange) -> Void
    @State private var confirmation: DownloadChange?

    private var next: DownloadChange { DownloadChange(settings: settings) }

    var body: some View {
        HStack(spacing: 10) {
            if let change {
                ProgressView().controlSize(.small)
                Text(change.progress)
                Spacer()
            } else {
                if !compact {
                    Image(systemName: settings.downloadsPaused ? "pause.circle.fill" : "arrow.triangle.2.circlepath")
                        .foregroundStyle(settings.downloadsPaused ? Color.secondary : Color.accentColor)
                        .accessibilityHidden(true)
                    Text(next.status).fontWeight(.medium).fixedSize()
                    ViewThatFits(in: .horizontal) {
                        Text(detail).foregroundStyle(.secondary).fixedSize()
                        Color.clear.frame(width: 0, height: 0)
                    }
                    Spacer(minLength: 0)
                }
                if settings.downloadsPaused && hasAccounts {
                    button.buttonStyle(.borderedProminent).tint(.accentColor)
                } else {
                    button.buttonStyle(.bordered)
                }
            }
        }
        .alert(confirmation == .pause ? "Pause downloads for all accounts?" : "Resume downloads for all accounts?",
               isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }),
               presenting: confirmation) { requested in
            Button("Cancel", role: .cancel) {}
            Button(requested.action) { onConfirm(requested) }
        } message: { requested in
            Text(requested.explanation(scheduledTriage: settings.triageEveryHours > 0))
        }
    }

    private var button: some View {
        Button { confirmation = next } label: {
            Label(compact ? next.shortAction : next.action + "…", systemImage: settings.downloadsPaused ? "play.fill" : "pause.fill")
        }
        .fixedSize()
        .accessibilityLabel(next.action)
        .accessibilityHint(briefing?.spoken ?? "")
        .hoverCard(isEnabled: briefing != nil && confirmation == nil) {
            if let briefing { DownloadBriefingCard(briefing: briefing) }
        }
    }

    private var detail: String {
        if settings.downloadsPaused { return "Sign-in stays active. Resume to check all accounts." }
        switch settings.syncIntervalSeconds {
        case 60: return "Checks all accounts every minute."
        case 3600: return "Checks all accounts every hour."
        case let seconds where seconds % 60 == 0: return "Checks all accounts every \(seconds / 60) minutes."
        default: return "Checks all accounts every \(settings.syncIntervalSeconds) seconds."
        }
    }
}
