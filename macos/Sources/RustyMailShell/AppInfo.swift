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

    /// Set by scripts/build-app.sh: the short commit the app was built from, with a + when
    /// its files had changes that were not committed, and when it was built.
    public static let commitKey = "BuiltFromCommit"
    public static let builtAtKey = "BuiltAt"

    /// Which copy of the app is running, as the window's bottom bar shows it:
    /// "v0.1.0 · build 840 · 48ec127". build-app.sh sets the build number to the number of
    /// commits the app was built from, so it differs whenever the code does, and the commit
    /// says exactly which code. Nil when the program runs outside its bundle (tests,
    /// `swift run`), where there is nothing to show.
    public static func versionLine(bundle: Bundle = .main) -> String? {
        let version = (bundle.object(forInfoDictionaryKey: versionKey) as? String).map { "v\($0)" }
        let build = (bundle.object(forInfoDictionaryKey: buildKey) as? String).map { "build \($0)" }
        let commit = bundle.object(forInfoDictionaryKey: commitKey) as? String
        let parts = [version, build, commit].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    /// The longer account of the same, for the label's tooltip.
    public static func versionDetail(bundle: Bundle = .main) -> String {
        var lines = ["The version of \(name(bundle: bundle)) that is running."]
        if let commit = bundle.object(forInfoDictionaryKey: commitKey) as? String {
            lines.append(commit.hasSuffix("+")
                ? "Built from commit \(commit.dropLast()), with changes that were not committed."
                : "Built from commit \(commit).")
        } else {
            lines.append("This copy does not say which commit it was built from.")
        }
        if let builtAt = bundle.object(forInfoDictionaryKey: builtAtKey) as? String {
            lines.append("Built \(builtAt).")
        }
        return lines.joined(separator: " ")
    }
}
