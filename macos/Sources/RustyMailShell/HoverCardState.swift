import Foundation

/// When a hover card is on screen. The card explains a control: it shows once the pointer
/// has rested on the control or keyboard focus reaches it, and goes when the pointer or
/// focus leaves, or on any key or click. It never has to be dismissed.
public struct HoverCardState: Equatable, Sendable {
    /// How long the pointer must stay, so one that only crosses the control shows nothing.
    public static let restDelay: Duration = .milliseconds(450)

    public private(set) var isHovering = false
    private var hasRested = false
    private var focusReveals = false

    public init() {}

    public var isShown: Bool { hasRested || focusReveals }

    public mutating func pointerMoved(inside: Bool) {
        isHovering = inside
        if !inside { hasRested = false }
    }

    /// `restDelay` has passed since the pointer arrived.
    public mutating func pointerRested() {
        if isHovering { hasRested = true }
    }

    /// Keyboard users see the card at once: reaching the control is already deliberate.
    public mutating func focusChanged(_ focused: Bool) {
        focusReveals = focused
    }

    /// A key or a click. The card stays away until the pointer or focus arrives afresh.
    public mutating func dismiss() {
        hasRested = false
        focusReveals = false
    }
}
