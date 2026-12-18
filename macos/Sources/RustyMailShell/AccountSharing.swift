// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import Foundation
import SQLite3

/// An account incarnation belongs to this login only. The creation date distinguishes
/// removing and re-adding the same address from an ordinary edit or token refresh.
public struct LocalAccountIndex: Decodable {
    public struct Row: Decodable, Equatable {
        public let email_address: String
        public let created_at: String
        public let is_active: Bool
        public let oauth_provider: String?
        public var provider: SharedDirectory.Listing.Provider {
            .init(rawValue: oauth_provider ?? "") ?? .imap
        }
    }
    public let accounts: [Row]
    public static func load(data: URL) throws -> Self {
        let file = data.appendingPathComponent("config/accounts.json")
        // Only these four non-secret fields are decoded. Never export the source document.
        return try JSONDecoder().decode(Self.self, from: Data(contentsOf: file))
    }
    public func find(_ email: String) -> Row? { accounts.first { $0.email_address == email } }
}

/// Private to each login. A directory listing does not, on its own, authorize
/// changes to a local account. Only an explicit link created at sign-in can do that.
public struct AccountSharing: Codable, Equatable {
    public typealias Listing = SharedDirectory.Listing
    public typealias Peer = SharedDirectory.Peer
    public struct Link: Codable, Equatable {
        public let entry: Listing
        public let peer: Peer?
        let created: String
        public func matches(_ row: LocalAccountIndex.Row?) -> Bool {
            row?.email_address == entry.email && row?.created_at == created
        }
    }
    public struct Offer: Encodable, Equatable {
        public let peer: Peer
        public let entry: Listing
        public init(peer: Peer, entry: Listing) { self.peer = peer; self.entry = entry }
    }
    public private(set) var peers: [Peer] = []
    public private(set) var published: [Link] = []
    public private(set) var linked: [Link] = []
    public private(set) var paused: [Link] = []
    public init() {}

    public mutating func configure(_ allowed: [Peer]) {
        peers = allowed
        if allowed.isEmpty { published = [] }
    }
    public mutating func share(_ row: LocalAccountIndex.Row) throws {
        guard !peers.isEmpty, row.is_active, !linked.contains(where: { $0.matches(row) }),
              !published.contains(where: { $0.entry.email == row.email_address }) else { throw SharedDirectory.Failure.stale }
        published.append(Link(entry: Listing(email: row.email_address, provider: row.provider),
                              peer: nil, created: row.created_at))
    }
    public mutating func withdraw(_ id: UUID) throws {
        guard published.contains(where: { $0.entry.id == id }) else { throw SharedDirectory.Failure.stale }
        published.removeAll { $0.entry.id == id }
    }
    public mutating func connect(_ offer: Offer, row: LocalAccountIndex.Row) throws {
        guard peers.contains(offer.peer), offer.entry.email == row.email_address, row.is_active,
              !published.contains(where: { $0.matches(row) }), !linked.contains(where: { $0.matches(row) })
        else { throw SharedDirectory.Failure.stale }
        linked.append(Link(entry: offer.entry, peer: offer.peer, created: row.created_at))
    }
    public mutating func prune(_ index: LocalAccountIndex) {
        published.removeAll { !$0.matches(index.find($0.entry.email)) }
        linked.removeAll { !$0.matches(index.find($0.entry.email)) }
        paused.removeAll { !$0.matches(index.find($0.entry.email)) || index.find($0.entry.email)?.is_active == true }
    }
    public func disconnected(_ offers: [Offer]) -> [Link] {
        linked.filter { link in !offers.contains { $0.peer == link.peer && $0.entry == link.entry } }
    }
    public mutating func didDisconnect(_ link: Link) {
        guard linked.contains(link) else { return }
        linked.removeAll { $0 == link }
        paused.append(link)
    }

    /// A new listing can resume only the same person's own saved connection.
    public mutating func resume(_ offer: Offer, row: LocalAccountIndex.Row) throws -> Link {
        guard peers.contains(offer.peer), !row.is_active, row.email_address == offer.entry.email,
              let previous = paused.first(where: {
                  $0.peer == offer.peer && $0.matches(row) && $0.entry.provider == offer.entry.provider
              }) else { throw SharedDirectory.Failure.stale }
        paused.removeAll { $0 == previous }
        let link = Link(entry: offer.entry, peer: offer.peer, created: row.created_at)
        linked.append(link)
        return link
    }

    public func incoming(_ directory: SharedDirectory) throws -> [Offer] {
        try peers.flatMap { peer in
            let entries = try directory.received(from: peer)?.entries ?? []
            return entries.map { Offer(peer: peer, entry: $0) }
        }
    }

    /// Build 16's account PUT persists is_active in the account store but the
    /// separate sync worker reads its database mirror. Update only that flag
    /// after confirming the same account generation is already updated on disk.
    public static func mirrorActivity(_ link: Link, data: URL, active: Bool) throws {
        guard let row = try LocalAccountIndex.load(data: data).find(link.entry.email),
              link.matches(row), row.is_active == active else { throw SharedDirectory.Failure.stale }
        var db: OpaquePointer?
        let file = data.appendingPathComponent("data/email_cache.db")
        let status = sqlite3_open_v2(file.path, &db, SQLITE_OPEN_READWRITE, nil)
        defer { sqlite3_close(db) }
        guard status == SQLITE_OK else { throw SharedDirectory.Failure.access }
        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }
        guard sqlite3_prepare_v2(db, "UPDATE accounts SET is_active=? WHERE email_address=?",
                                 -1, &statement, nil) == SQLITE_OK,
              sqlite3_bind_int(statement, 1, active ? 1 : 0) == SQLITE_OK,
              sqlite3_bind_text(statement, 2, row.email_address, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self)) == SQLITE_OK,
              sqlite3_step(statement) == SQLITE_DONE else { throw SharedDirectory.Failure.access }
    }
}
