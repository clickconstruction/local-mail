// Compile with SharedDirectory.swift. Only synthetic addresses and a unique test namespace.
import Foundation
import Darwin

func verify(_ condition: Bool, _ label: String) throws {
    guard condition else { throw NSError(domain: label, code: 1) }
    print("PASS", label)
    fflush(stdout)
}

func exercise() throws {
    let args = CommandLine.arguments
    guard args.count == 4, let token = UUID(uuidString: args[1]) else { exit(2) }
    let left = try SharedDirectory.Peer(args[2])
    let right = try SharedDirectory.Peer(args[3])
    let first = getuid() == left.uid
    guard first || getuid() == right.uid, left.uid != right.uid else { exit(2) }
    let peer = first ? right : left
    let root = URL(fileURLWithPath: "/Users/Shared", isDirectory: true)
    let directory = SharedDirectory(directory: root, testID: token)
    let outbound = first ? "from-a@example.test" : "from-b@example.test"
    let inbound = first ? "from-b@example.test" : "from-a@example.test"
    let entry = SharedDirectory.Listing(email: outbound, provider: .imap)
    print("Local Mail sharing test, uid", getuid(), "peer uid", peer.uid)
    fflush(stdout)
    func waitFor(_ condition: (SharedDirectory.Snapshot) -> Bool) throws -> SharedDirectory.Snapshot {
        let deadline = Date().addingTimeInterval(first ? 1800 : 90)
        while Date() < deadline {
            if let snapshot = try directory.received(from: peer), condition(snapshot) { return snapshot }
            Thread.sleep(forTimeInterval: 0.5)
        }
        throw NSError(domain: "Timed out waiting for the other login", code: 2)
    }
    var last = try directory.own()?.revision
    func write(_ entries: [SharedDirectory.Listing]) throws {
        last = try directory.publish(entries, to: [peer], replacing: last).revision
    }
    if first { try write([entry]); print("Waiting for the other login…"); fflush(stdout) }
    let seen = try waitFor { $0.entries.first?.email == inbound }
    try verify(seen.entries.count == 1, "received the other login's sample address")
    let fd = open(directory.file(peer.uid).path, O_WRONLY | O_NOFOLLOW)
    guard fd == -1 else { close(fd); throw NSError(domain: "Unexpected peer write permission", code: 3) }
    try verify(errno == EACCES || errno == EPERM, "peer cannot write the owner's list")
    if first { try write([]) } else { try write([entry]) }
    let removed = try waitFor { $0.revision != seen.revision && $0.entries.isEmpty }
    try verify(removed.entries.isEmpty, "saw the other login withdraw its sample")
    if !first { try write([]) }
    // The first login acknowledges both directions. Each user cleans up only their own test file.
    if first { try write([.init(email: "ack@example.test", provider: .imap)]) }
    else { _ = try waitFor { $0.entries.first?.email == "ack@example.test" } }
    if first {
        for _ in 0..<60 {
            if try directory.received(from: peer) == nil { break }
            Thread.sleep(forTimeInterval: 0.5)
        }
    }
    try FileManager.default.removeItem(at: directory.file(getuid()))
    print("Sharing test complete for uid", getuid())
}

do { try exercise() } catch { print("Stopped:",error);exit(1) }
