import SwiftUI

/// Shows a hover card in a small panel above the control it explains. A popover would take
/// the keyboard from the mail window while the pointer merely rests on a button; this panel
/// never takes the keyboard or a click.
@MainActor
final class HoverCardPresenter {
    /// The control the card belongs to, set by `HoverCardAnchor`.
    weak var anchor: NSView?
    private var panel: NSPanel?
    private var monitor: Any?

    private static let gap: CGFloat = 6
    private static let screenMargin: CGFloat = 8
    private static let cornerRadius: CGFloat = 10
    private static let fade: TimeInterval = 0.12

    func show<Card: View>(_ card: Card, onDismiss: @escaping @MainActor () -> Void) {
        hide()
        guard let anchor, let window = anchor.window else { return }
        let shape = RoundedRectangle(cornerRadius: Self.cornerRadius)
        // The control's accessibility hint already reads the card aloud.
        let host = NSHostingView(rootView: card.background(.regularMaterial, in: shape)
            .overlay(shape.strokeBorder(.separator)).accessibilityHidden(true))
        let panel = HoverCardPanel(contentRect: NSRect(origin: .zero, size: host.fittingSize),
                                   styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        panel.contentView = host
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.ignoresMouseEvents = true
        panel.setFrameOrigin(origin(for: panel.frame.size, above: anchor, in: window))
        panel.alphaValue = 0
        window.addChildWindow(panel, ordered: .above)
        NSAnimationContext.runAnimationGroup { context in
            context.duration = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : Self.fade
            panel.animator().alphaValue = 1
        }
        self.panel = panel
        // Like a tooltip: any key or click puts the card away and still does its own job.
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .leftMouseDown, .rightMouseDown]) { event in
            MainActor.assumeIsolated { onDismiss() }
            return event
        }
    }

    func hide() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        guard let panel else { return }
        panel.parent?.removeChildWindow(panel)
        panel.orderOut(nil)
        self.panel = nil
    }

    /// Above the control and lined up with its leading edge, kept on the screen.
    private func origin(for size: NSSize, above anchor: NSView, in window: NSWindow) -> NSPoint {
        let control = window.convertToScreen(anchor.convert(anchor.bounds, to: nil))
        var origin = NSPoint(x: control.minX, y: control.maxY + Self.gap)
        guard let screen = window.screen?.visibleFrame else { return origin }
        origin.x = max(screen.minX + Self.screenMargin, min(origin.x, screen.maxX - size.width - Self.screenMargin))
        if origin.y + size.height > screen.maxY { origin.y = control.minY - Self.gap - size.height }
        return origin
    }
}

private final class HoverCardPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}
