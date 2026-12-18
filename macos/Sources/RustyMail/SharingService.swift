// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import SwiftUI
import RustyMailShell

/// Each login is the sole writer for its own listings. The directory never
/// receives a peer's server address, passwords, tokens, or any mail content.
@MainActor
final class SharingService: ObservableObject {
    static let shared = SharingService()
    private let directory = SharedDirectory()
    private let data = AppPaths().data
    private var config: URL { data.appendingPathComponent("config/sharing-v1.json") }
    private var client: ServerClient?
    private var timer: Timer?
    private var disconnecting = false
    private var valid = true
    private var generation = 0
    private var pending: AccountSharing.Offer?
    @Published private(set) var state = AccountSharing()
    @Published private(set) var offers: [AccountSharing.Offer] = []
    @Published private(set) var problem: String?
    private var lastPublication: [SharedDirectory.Listing]?

    private init() {
        if FileManager.default.fileExists(atPath: config.path) {
            do { state = try JSONDecoder().decode(AccountSharing.self, from: Data(contentsOf: config)) }
            catch {
                valid = false
                problem = "Local sharing preferences could not be read. No accounts were changed."
            }
        }
    }

    func start(_ client: ServerClient) {
        self.client = client
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.refresh() }
        }
        refresh()
    }

    func stop() {
        timer?.invalidate()
        client = nil
    }

    private func save(_ next: AccountSharing) throws {
        guard valid else { throw SharedDirectory.Failure.invalid }
        let current = try directory.own()
        let entries = next.published.map(\.entry)
        if lastPublication == nil || entries != current?.entries || next.peers != state.peers {
            _ = try directory.publish(entries, to: next.peers, replacing: current?.revision)
            lastPublication = entries
        }
        if state != next {
            do { try JSONEncoder().encode(next).write(to: config, options: .atomic) }
            catch {
                // Restore the previous audience if committing the private preferences failed.
                lastPublication = nil
                _ = try directory.publish(state.published.map(\.entry), to: state.peers, replacing: directory.own()?.revision)
                throw error
            }
            state = next
        }
    }

    func configure(_ names: String) throws {
        guard client != nil else { throw SharedDirectory.Failure.access }
        var next = state
        next.configure(try SharedDirectory.peers(names))
        try save(next)
        refresh()
    }

    private func reconcile() throws {
        guard valid else { throw SharedDirectory.Failure.invalid }
        guard client != nil else { return }
        if state.peers.isEmpty && state.linked.isEmpty && state.published.isEmpty {
            if !offers.isEmpty { offers = [] }
            return
        }
        let index = try LocalAccountIndex.load(data: data)
        var next = state
        next.prune(index)
        try save(next)
        let incoming = try state.incoming(directory)
        if offers != incoming { offers = incoming }
        if let link = state.disconnected(incoming).first, !disconnecting, let client {
            disconnecting = true
            Task { @MainActor in
                defer { disconnecting = false }
                do {
                    guard let row = try LocalAccountIndex.load(data: data).find(link.entry.email),
                          state.disconnected(try state.incoming(directory)).contains(link),
                          link.matches(row) else { return }
                    if row.is_active { try await client.setSharedAccount(link.entry.email, active: false) }
                    try AccountSharing.mirrorActivity(link, data: data, active: false)
                    var next = state
                    next.didDisconnect(link)
                    try save(next)
                    generation += 1
                    problem = nil
                } catch { problem = "Couldn’t pause a withdrawn connection. Local Mail will retry." }
            }
        }
    }

    func refresh() {
        do {
            try reconcile()
            if !disconnecting { problem = nil }
        } catch { problem = "Sharing could not refresh. Check Sharing settings. Local Mail will retry." }
    }

    func resume(_ args: [String: Any]) async throws {
        guard let client, valid, !disconnecting,
              let id = UUID(uuidString: args["id"] as? String ?? ""),
              let offer = try state.incoming(directory).first(where: {
                  $0.entry.id == id && $0.peer.name == args["peer"] as? String && $0.entry.email == args["email"] as? String
              }),
              let row = try LocalAccountIndex.load(data: data).find(offer.entry.email) else {
            throw SharedDirectory.Failure.stale
        }
        var next = state
        let link = try next.resume(offer, row: row)
        disconnecting = true
        defer { disconnecting = false }
        // Persist the new binding before enabling sync, so a concurrent
        // withdrawal or restart can still pause the right account.
        try save(next)
        do {
            try await client.setSharedAccount(row.email_address, active: true)
            try AccountSharing.mirrorActivity(link, data: data, active: true)
            generation += 1
        } catch {
            if let current = try? LocalAccountIndex.load(data: data).find(row.email_address),
               link.matches(current), !current.is_active {
                var restored = state
                restored.didDisconnect(link)
                try save(restored)
            }
            generation += 1
            throw error
        }
    }

    /// Check the listing and absence of a local account *before* the normal
    /// sign-in. A pre-existing personal account cannot silently become managed.
    func handle(_ args: [String: Any]) throws -> Any {
        let operation = args["action"] as? String
        if operation == "settings" {
            NotificationCenter.default.post(name: .setupSharing, object: nil)
            return true
        }
        if operation == "list" {
            refresh()
            struct ViewState: Encodable {
                let peers: [String]
                let shared: [SharedDirectory.Listing]
                let incoming: [AccountSharing.Offer]
                let linked: [AccountSharing.Offer]
                let paused: [AccountSharing.Offer]
                let generation: Int
                let problem: String?
            }
            let links = state.linked.compactMap { link in
                link.peer.map { AccountSharing.Offer(peer: $0, entry: link.entry) }
            }
            let paused = state.paused.compactMap { link in
                link.peer.map { AccountSharing.Offer(peer: $0, entry: link.entry) }
            }
            let view = ViewState(peers: state.peers.map(\.name), shared: state.published.map(\.entry),
                                 incoming: offers, linked: links, paused: paused, generation: generation, problem: problem)
            return try JSONSerialization.jsonObject(with: JSONEncoder().encode(view))
        }
        guard client != nil, valid else { throw SharedDirectory.Failure.access }
        let email = args["email"] as? String ?? ""
        let id = UUID(uuidString: args["id"] as? String ?? "")
        let index = try LocalAccountIndex.load(data: data)
        var next = state
        next.prune(index)
        switch operation {
        case "share":
            guard let row = index.find(email), args["peers"] as? [String] == state.peers.map(\.name) else { throw SharedDirectory.Failure.stale }
            try next.share(row)
        case "withdraw":
            guard let id else { throw SharedDirectory.Failure.invalid }
            try next.withdraw(id)
        case "begin":
            guard !index.accounts.contains(where: { $0.email_address.lowercased() == email.lowercased() }),
                  let offer = try next.incoming(directory).first(where: {
                      $0.entry.id == id && $0.entry.email == email && $0.peer.name == args["peer"] as? String
                  }) else { throw SharedDirectory.Failure.stale }
            pending = offer
            return true
        case "connect":
            guard let offer = pending, offer.entry.id == id, offer.entry.email == email,
                  offer.peer.name == args["peer"] as? String,
                  let row = index.find(email) else { throw SharedDirectory.Failure.stale }
            try next.connect(offer, row: row)
            pending = nil
        case "removed": break // Reconcile only after a confirmed local delete.
        default: throw SharedDirectory.Failure.invalid
        }
        try save(next)
        refresh()
        return true
    }
}

struct SharingSettings: View {
    @ObservedObject private var service = SharingService.shared
    @State private var names = ""
    @State private var error: String?
    @State private var confirming = false
    private var savedNames: String { service.state.peers.map(\.name).joined(separator: ", ") }

    var body: some View {
        Form {
            Section {
                TextField("Mac logins", text: $names, prompt: Text("Other login names, separated by commas"))
                HStack {
                    Text("Your login is " + NSUserName()).foregroundStyle(.secondary)
                    Spacer()
                    Button("Save changes") { confirming = true }.disabled(names == savedNames)
                }
                if let issue = error ?? service.problem { Text(issue).foregroundStyle(.red) }
            } header: { Text("Sharing on this Mac") } footer: {
                Text("Enter each other’s login names in both accounts. Leave this field empty to turn off sharing. Only share with people you trust.")
            }
            Section {
                Text("Choose Shared on this Mac when adding an account, or use Share beside an existing account under Accounts. Existing accounts start personal.")
                Text("Approved logins can see shared addresses and provider types. Everyone signs in separately. Passwords, tokens and mail stay in each login.")
                Text("Stopping sharing pauses linked connections and keeps cached mail. It doesn’t revoke provider access or affect independently added accounts.")
            } header: { Text("How it works") }
        }
        .formStyle(.grouped)
        .onAppear { names = savedNames }
        .alert("Change who can see your shared accounts?", isPresented: $confirming) {
            Button("Cancel", role: .cancel) {}
            Button("Save") {
                do { try service.configure(names); names = savedNames; error = nil }
                catch let failure { error = failure.localizedDescription }
            }
        } message: {
            Text("Your \(service.state.published.count) shared listings will be visible to \(names.isEmpty ? "no other logins" : names). Removed logins lose their listings and linked connections pause.")
        }
    }
}
