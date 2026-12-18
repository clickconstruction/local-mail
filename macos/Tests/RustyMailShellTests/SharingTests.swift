// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import XCTest
import SQLite3
@testable import RustyMailShell

final class SharingTests: XCTestCase {
    typealias Entry = SharedDirectory.Listing
    let email = "crew@example.test"
    let campaign = UUID()
    var folder: URL!
    var directory: SharedDirectory!
    override func setUpWithError() throws {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        directory = SharedDirectory(directory: folder, testID: campaign)
    }
    override func tearDownWithError() throws { try FileManager.default.removeItem(at: folder) }

    func peer() throws -> SharedDirectory.Peer {
        try JSONDecoder().decode(SharedDirectory.Peer.self, from: Data(#"{"name":"examplepeer","uid":555}"#.utf8))
    }
    func local(_ created: String = "first", active: Bool = true) throws -> LocalAccountIndex {
        try JSONDecoder().decode(LocalAccountIndex.self, from: Data("""
        {"accounts":[{"email_address":"crew@example.test","created_at":"\(created)","is_active":\(active),
          "imap":{"password":"never-publish"},"oauth_refresh_token":"private-value","oauth_provider":"google"}]}
        """.utf8))
    }
    func testOnlyOptedInMetadataLeavesLogin() throws {
        var state = AccountSharing()
        let account = try local().accounts[0]
        XCTAssertThrowsError(try state.share(account))
        state.configure([try peer()])
        XCTAssertTrue(state.published.isEmpty)
        try state.share(account)
        XCTAssertThrowsError(try state.share(account))
        let snapshot = SharedDirectory.Snapshot(state.published.map(\.entry))
        let json = try JSONEncoder().encode(snapshot)
        let row = try XCTUnwrap((JSONSerialization.jsonObject(with: json) as? [String:Any])?["entries"] as? [[String:Any]])
        XCTAssertEqual(Set(row[0].keys), Set(["id","email","provider"]))
        XCTAssertEqual(row[0]["provider"] as? String, "google")
        XCTAssertFalse(String(decoding: json, as: UTF8.self).contains("private-value"))
        let restored = try JSONDecoder().decode(AccountSharing.self, from: JSONEncoder().encode(state))
        XCTAssertEqual(state,restored)
    }

    func testNoPersonalAdoptionOrResurrection() throws {
        var localState = AccountSharing()
        let peer = try peer()
        localState.configure([peer])
        let account = try local().accounts[0]
        let offer = AccountSharing.Offer(peer: peer, entry: Entry(email: email, provider: .imap))
        XCTAssertTrue(localState.disconnected([]).isEmpty)
        try localState.connect(offer, row: account)
        XCTAssertThrowsError(try localState.share(account))
        XCTAssertTrue(localState.disconnected([offer]).isEmpty)
        let fresh = AccountSharing.Offer(peer: peer, entry: Entry(email: email, provider: .imap))
        XCTAssertEqual(localState.disconnected([fresh]).count,1)
        localState.prune(try local("re-added"))
        XCTAssertTrue(localState.disconnected([]).isEmpty)
    }

    func testResumeRequiresOriginalLoginProviderAndAccountGeneration() throws {
        var state = AccountSharing()
        let original = try peer()
        let other = try JSONDecoder().decode(SharedDirectory.Peer.self, from: Data(#"{"name":"different","uid":556}"#.utf8))
        state.configure([original, other])
        let offer = AccountSharing.Offer(peer:original, entry:Entry(email:email,provider:.google))
        try state.connect(offer, row: local().accounts[0])
        let paused = try local(active:false).accounts[0]
        state.didDisconnect(state.linked[0])
        XCTAssertThrowsError(try state.resume(.init(peer:other,entry:offer.entry), row:paused))
        XCTAssertThrowsError(try state.resume(.init(peer:original,entry:Entry(email:email,provider:.imap)), row:paused))
        XCTAssertThrowsError(try state.resume(offer, row:local("different",active:false).accounts[0]))
        XCTAssertThrowsError(try state.resume(offer, row:local().accounts[0]))
        let again = AccountSharing.Offer(peer:original, entry:Entry(email:email,provider:.google))
        let link = try state.resume(again, row:paused)
        XCTAssertEqual(link.entry,again.entry)
        XCTAssertTrue(state.paused.isEmpty)
        XCTAssertEqual(state.disconnected([offer]),[link])
    }

    func testWithdrawalIsScopedToListingID() throws {
        var state = AccountSharing()
        state.configure([try peer()])
        let account = try local().accounts[0]
        try state.share(account)
        let oldID = state.published[0].entry.id
        try state.withdraw(oldID)
        try state.share(account)
        XCTAssertThrowsError(try state.withdraw(oldID))
        XCTAssertEqual(state.published.count,1)
        state.prune(try local("second"))
        XCTAssertTrue(state.published.isEmpty)
        try state.share(account)
        state.configure([])
        XCTAssertTrue(state.published.isEmpty)
    }

    func testDirectoryRevisionsAndMode() throws {
        XCTAssertNil(try directory.own())
        let current = try directory.publish([], to: [], replacing: nil)
        XCTAssertEqual(try directory.own(),current)
        XCTAssertThrowsError(try directory.publish([], to: [], replacing: nil))
        let fresh = try directory.publish([], to: [], replacing: current.revision)
        XCTAssertNotEqual(current.revision,fresh.revision)
        XCTAssertThrowsError(try directory.publish([Entry(email:email,provider:.imap)], to:[], replacing:fresh.revision))
        let url = directory.file(getuid())
        XCTAssertEqual(chmod(url.path,0o644),0)
        XCTAssertThrowsError(try directory.own())
    }

    func testRejectsLinksAndInvalidEntries() throws {
        let target = folder.appendingPathComponent("unchanged")
        try Data("sample".utf8).write(to:target)
        try FileManager.default.createSymbolicLink(at:directory.file(getuid()),withDestinationURL:target)
        XCTAssertThrowsError(try directory.own())
        XCTAssertThrowsError(try directory.publish([],to:[],replacing:nil))
        XCTAssertEqual(try String(contentsOf:target,encoding:.utf8),"sample")
        let entry = Entry(email:email,provider:.imap)
        XCTAssertThrowsError(try SharedDirectory.Snapshot([entry,entry]).validate())
        XCTAssertThrowsError(try SharedDirectory.Snapshot([Entry(email:"bad\naddress@mail.test",provider:.imap)]).validate())
        XCTAssertThrowsError(try SharedDirectory.peers("../"))
        XCTAssertThrowsError(try SharedDirectory.peers(NSUserName()))
    }

    func testDeactivationOnlyTouchesOnePreviouslyLinkedInactiveAccount() throws {
        let file = folder.appendingPathComponent("config/accounts.json")
        let cache = folder.appendingPathComponent("data/email_cache.db")
        for url in [file,cache] {
            try FileManager.default.createDirectory(at:url.deletingLastPathComponent(),withIntermediateDirectories:true)
        }
        var db: OpaquePointer?
        XCTAssertEqual(sqlite3_open(cache.path,&db), SQLITE_OK)
        defer { sqlite3_close(db) }
        XCTAssertEqual(sqlite3_exec(db,"""
        CREATE TABLE accounts(email_address TEXT PRIMARY KEY, is_active INTEGER);
        INSERT INTO accounts VALUES('crew@example.test',1),('personal@example.test',1);
        CREATE TABLE emails(body TEXT);
        INSERT INTO emails VALUES('untouched');
        """, nil,nil,nil), SQLITE_OK)
        var state = AccountSharing()
        let peer = try peer()
        state.configure([peer])
        try state.connect(.init(peer:peer,entry:Entry(email:email,provider:.imap)),row:local().accounts[0])
        let link = try XCTUnwrap(state.disconnected([]).first)
        func persist(_ stamp: String, active: Bool) throws {
            try Data("""
            {"accounts":[{"email_address":"crew@example.test","created_at":"\(stamp)","is_active":\(active)}]}
            """.utf8).write(to:file)
        }
        try persist("new",active:false)
        XCTAssertThrowsError(try AccountSharing.mirrorActivity(link,data:folder,active:false))
        try persist("first",active:true)
        XCTAssertThrowsError(try AccountSharing.mirrorActivity(link,data:folder,active:false))
        try persist("first",active:false)
        try AccountSharing.mirrorActivity(link,data:folder,active:false)
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        XCTAssertEqual(sqlite3_prepare_v2(db,"SELECT (SELECT COUNT(*) FROM emails), (SELECT is_active FROM accounts WHERE email_address='crew@example.test'), (SELECT is_active FROM accounts WHERE email_address='personal@example.test')",-1,&stmt,nil),SQLITE_OK)
        XCTAssertEqual(sqlite3_step(stmt),SQLITE_ROW)
        XCTAssertEqual([0,1,2].map{sqlite3_column_int(stmt,$0)},[1,0,1])
    }
}
