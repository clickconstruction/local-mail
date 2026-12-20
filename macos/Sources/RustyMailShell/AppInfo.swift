import Foundation

/// The app's name as people see it. It comes from the bundle's Info.plist, so the name is
/// set in one place; the server inside, and the code, keep the name RustyMail.
public enum AppInfo {
    public static let nameKey = "CFBundleName"
    /// Used when the program runs outside its bundle (tests, `swift run`).
    public static let fallbackName = "Local Mail"

    public static func name(bundle: Bundle = .main) -> String {
        (bundle.object(forInfoDictionaryKey: nameKey) as? String) ?? fallbackName
    }

    public static let versionKey = "CFBundleShortVersionString"
    public static let buildKey = "CFBundleVersion"

    /// Which copy of the app is running, as the window's bottom bar shows it: "v0.1.0 · build 51".
    /// The build number is the part that changes from one test build to the next. Nil when the
    /// program runs outside its bundle (tests, `swift run`), where there is nothing to show.
    public static func versionLine(bundle: Bundle = .main) -> String? {
        let version = (bundle.object(forInfoDictionaryKey: versionKey) as? String).map { "v\($0)" }
        let build = (bundle.object(forInfoDictionaryKey: buildKey) as? String).map { "build \($0)" }
        let parts = [version, build].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}
