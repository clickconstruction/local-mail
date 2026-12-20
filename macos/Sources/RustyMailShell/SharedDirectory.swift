// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import Foundation
import Darwin

/// A publisher owns one snapshot. Peers receive read access only to this projection,
/// never the publisher's account file, mail cache, server or Keychain.
public struct SharedDirectory {
    public enum Failure: String, LocalizedError {
        case login = "Enter other local Mac login names, separated by commas."
        case invalid = "The shared list is invalid. No account changes were made."
        case access = "Local Mail couldn’t update sharing permissions. Check the Mac login names."
        case stale = "The shared list changed. Refresh and try again."
        public var errorDescription: String? { rawValue }
    }

    public struct Peer: Codable, Equatable, Sendable {
        public let name: String
        public let uid: uid_t
        public init(_ name: String) throws {
            guard name.range(of: "^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$", options: .regularExpression) != nil,
                  name.lowercased() != "guest" else { throw Failure.login }
            var account = passwd()
            var result: UnsafeMutablePointer<passwd>?
            var buffer = [CChar](repeating: 0, count: 16384)
            let id = try buffer.withUnsafeMutableBufferPointer { bytes -> uid_t in
                guard getpwnam_r(name, &account, bytes.baseAddress!, bytes.count, &result) == 0,
                      result != nil, account.pw_uid >= 501, let shortName = account.pw_name,
                      String(cString: shortName) == name, let home = account.pw_dir,
                      String(cString: home).hasPrefix("/Users/") else { throw Failure.login }
                return account.pw_uid
            }
            self.name = name
            self.uid = id
        }
    }

    public struct Listing: Codable, Equatable, Sendable {
        public enum Provider: String, Codable, Sendable { case google, microsoft, imap }
        public let id: UUID
        public let email: String
        public let provider: Provider
        public init(email: String, provider: Provider) {
            self.id = UUID()
            self.email = email
            self.provider = provider
        }
    }

    public struct Snapshot: Codable, Equatable, Sendable {
        public let version: Int
        public let revision: UUID
        public let entries: [Listing]
        public init(_ entries: [Listing]) {
            version = 1
            revision = UUID()
            self.entries = entries
        }
        func validate() throws {
            guard version == 1, entries.count <= 100,
                  Set(entries.map(\.id)).count == entries.count,
                  Set(entries.map { $0.email.lowercased() }).count == entries.count,
                  entries.allSatisfy({ entry in
                      entry.email.utf8.count <= 254 &&
                      entry.email.range(of: "^[^@\\s<>]+@[^@\\s<>]+$", options: .regularExpression) != nil &&
                      entry.email.rangeOfCharacter(from: .controlCharacters) == nil
                  }) else { throw Failure.invalid }
        }
    }

    private let directory: URL
    private let name: String
    public init() {
        directory = URL(fileURLWithPath: "/Users/Shared", isDirectory: true)
        name = ".local-mail-directory-v1"
    }

    // Tests use a unique namespace. They cannot open the production directory file.
    init(directory: URL, testID: UUID) {
        self.directory = directory
        name = ".local-mail-test-" + testID.uuidString
    }

    func file(_ uid: uid_t) -> URL {
        directory.appendingPathComponent(name + "-" + String(uid) + ".json")
    }

    public static func peers(_ names: String) throws -> [Peer] {
        let parts = names.split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        let peers = try parts.map(Peer.init)
        guard peers.count <= 20, !peers.contains(where: { $0.uid == getuid() }),
              Set(peers.map(\.uid)).count == peers.count else { throw Failure.login }
        return peers
    }

    public func received(from peer: Peer) throws -> Snapshot? {
        guard try Peer(peer.name) == peer, peer.uid != getuid() else { throw Failure.login }
        return try read(peer.uid)
    }

    public func own() throws -> Snapshot? { try read(getuid()) }

    private func read(_ uid: uid_t) throws -> Snapshot? {
        let fd = open(file(uid).path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
        if fd < 0 {
            if errno == ENOENT || (uid != getuid() && errno == EACCES) { return nil }
            throw Failure.access
        }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_uid == uid, info.st_mode & S_IFMT == S_IFREG,
              info.st_mode & 0o077 == 0, info.st_nlink == 1, info.st_size <= 65536,
              let data = try handle.read(upToCount: 65537), data.count <= 65536,
              let snapshot = try? JSONDecoder().decode(Snapshot.self, from: data) else { throw Failure.invalid }
        try snapshot.validate()
        return snapshot
    }

    /// The application serializes edits on the main actor. A stale window must
    /// not be able to remove a newly re-shared address with an old listing ID.
    @discardableResult
    public func publish(_ entries: [Listing], to peers: [Peer], replacing revision: UUID?) throws -> Snapshot {
        let next = Snapshot(entries)
        try next.validate()
        guard !peers.isEmpty || entries.isEmpty, peers.count <= 20 else { throw Failure.login }
        guard try own()?.revision == revision else { throw Failure.stale }
        let data = try JSONEncoder().encode(next)
        guard data.count <= 65536 else { throw Failure.invalid }
        let temp = directory.appendingPathComponent(name + "-" + UUID().uuidString + ".tmp")
        let fd = open(temp.path, O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { throw Failure.access }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close(); unlink(temp.path) }
        try handle.write(contentsOf: data)
        try handle.synchronize()
        // A fresh inode on every write drops all old grants, including removed logins.
        for peer in peers {
            guard try Peer(peer.name) == peer, peer.uid != getuid() else { throw Failure.login }
            let tool = Process()
            tool.executableURL = URL(fileURLWithPath: "/bin/chmod")
            tool.arguments = ["+a", "user:" + peer.name + " allow read,readattr", temp.path]
            try tool.run()
            tool.waitUntilExit()
            guard tool.terminationStatus == 0 else { throw Failure.access }
        }
        guard try own()?.revision == revision else { throw Failure.stale }
        guard rename(temp.path, file(getuid()).path) == 0 else { throw Failure.access }
        return next
    }
}
