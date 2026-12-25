import SwiftUI
import RustyMailShell

/// The card over the bottom bar's Resume or Pause button.
struct DownloadBriefingCard: View {
    let briefing: DownloadBriefing

    static let width: CGFloat = 340
    private static let numberSize: CGFloat = 16

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text(briefing.title).font(.headline)
                Text(briefing.summary).foregroundStyle(.secondary)
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(briefing.heading).fontWeight(.semibold)
                ForEach(Array(briefing.steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(String(index + 1)).font(.caption.bold().monospacedDigit())
                            .foregroundStyle(.secondary)
                            .frame(width: Self.numberSize, height: Self.numberSize)
                            .background(.quaternary, in: Circle())
                        VStack(alignment: .leading, spacing: 1) {
                            Text(step.text)
                            ForEach(step.notes, id: \.self) { note in
                                Text(note).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
        }
        .font(.callout)
        .fixedSize(horizontal: false, vertical: true)
        .padding(14)
        .frame(width: Self.width, alignment: .leading)
    }
}
