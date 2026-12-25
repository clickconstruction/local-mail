import SwiftUI
import RustyMailShell

/// Explains a control without getting in its way: a card that shows while the pointer rests
/// on the control or keyboard focus is on it, and goes on leave, on any key (Escape included)
/// or on a click. Nothing has to be dismissed.
struct HoverCard<Card: View>: ViewModifier {
    /// False while something else has the user's attention, such as a confirmation.
    let isEnabled: Bool
    @ViewBuilder let card: () -> Card

    @State private var state = HoverCardState()
    @State private var presenter = HoverCardPresenter()

    func body(content: Content) -> some View {
        content
            .onHover { state.pointerMoved(inside: $0) }
            .background(HoverCardAnchor(presenter: presenter) { state.focusChanged($0) })
            .task(id: state.isHovering) {
                guard state.isHovering else { return }
                try? await Task.sleep(for: HoverCardState.restDelay)
                if !Task.isCancelled { state.pointerRested() }
            }
            .onChange(of: state.isShown && isEnabled) { _, visible in
                if visible {
                    presenter.show(card()) { state.dismiss() }
                } else {
                    presenter.hide()
                }
            }
            .onDisappear { presenter.hide() }
    }
}

extension View {
    func hoverCard<Card: View>(isEnabled: Bool = true, @ViewBuilder _ card: @escaping () -> Card) -> some View {
        modifier(HoverCard(isEnabled: isEnabled, card: card))
    }
}
