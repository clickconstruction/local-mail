import SwiftUI

/// Sits behind a control. It tells the presenter where on the screen the control is, and
/// reports when keyboard focus reaches or leaves the control.
struct HoverCardAnchor: NSViewRepresentable {
    let presenter: HoverCardPresenter
    let onFocusChange: (Bool) -> Void

    func makeNSView(context: Context) -> HoverCardAnchorView {
        let view = HoverCardAnchorView()
        presenter.anchor = view
        return view
    }

    func updateNSView(_ view: HoverCardAnchorView, context: Context) {
        presenter.anchor = view
        view.onFocusChange = onFocusChange
    }
}

/// SwiftUI draws a bordered button with an AppKit control, which is what takes keyboard focus
/// when Keyboard navigation is on. The control is not this view, so it is recognised by place:
/// the focused control that covers this view's middle.
final class HoverCardAnchorView: NSView {
    var onFocusChange: ((Bool) -> Void)?
    private var focus: NSKeyValueObservation?
    private var keyChanges: [NSObjectProtocol] = []

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        keyChanges.forEach(NotificationCenter.default.removeObserver)
        keyChanges = []
        focus = window?.observe(\.firstResponder) { [weak self] _, _ in
            MainActor.assumeIsolated { self?.report() }
        }
        guard let window else { return }
        // A card must not float over a window the user has left.
        keyChanges = [NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification].map { name in
            NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.report() }
            }
        }
    }

    private func report() {
        guard let window, window.isKeyWindow, let control = window.firstResponder as? NSControl else {
            onFocusChange?(false)
            return
        }
        let middle = convert(NSPoint(x: bounds.midX, y: bounds.midY), to: nil)
        onFocusChange?(control.convert(control.bounds, to: nil).contains(middle))
    }
}
