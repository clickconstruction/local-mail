import XCTest
@testable import RustyMailShell

final class NewMailTests: XCTestCase {
    private func mail(_ uid: Int, sender: String = "Jo Park", subject: String = "Lunch on Friday?") -> MailAnnouncement {
        MailAnnouncement(account: "me@example.test", folder: "INBOX", uid: uid, sender: sender, subject: subject)
    }

    func testANotificationShowsTheSenderAndTheSubjectOnly() throws {
        let answer = #"{"latest":12,"mails":[{"account":"me@example.test","folder":"INBOX","uid":7,"# +
            #""sender":"Jo Park","subject":"Lunch on Friday?","body_text":"never shown"}]}"#
        let decoded = try JSONDecoder().decode(NewMail.self, from: Data(answer.utf8))
        XCTAssertEqual(decoded, NewMail(latest: 12, mails: [mail(7)]))
        XCTAssertEqual(decoded.mails[0].title, "Jo Park")
        XCTAssertEqual(decoded.mails[0].text, "Lunch on Friday?")
        let blank = mail(8, sender: " ", subject: "\n")
        XCTAssertEqual(blank.title, MailAnnouncement.unknownSender)
        XCTAssertEqual(blank.text, MailAnnouncement.noSubject)
    }

    func testTheFirstAnswerOnlySaysWhereToStart() {
        var watch = NewMailWatch()
        XCTAssertNil(watch.after)
        // Whatever the first answer holds was on this Mac before the app looked.
        XCTAssertEqual(watch.take(NewMail(latest: 40, mails: [mail(1)])), [])
        XCTAssertEqual(watch.after, 40)
        XCTAssertEqual(watch.take(NewMail(latest: 42, mails: [mail(2), mail(3)])), [mail(2), mail(3)])
        XCTAssertEqual(watch.after, 42)
        XCTAssertEqual(watch.take(NewMail(latest: 42, mails: [])), [])
        // A cache that was emptied starts counting again; the watch follows it down.
        XCTAssertEqual(watch.take(NewMail(latest: 3, mails: [])), [])
        XCTAssertEqual(watch.after, 3)
    }

    func testAClickedNotificationNamesItsMail() {
        let announced = mail(7)
        XCTAssertEqual(MailAnnouncement.reference(in: announced.userInfo), announced.reference)
        XCTAssertEqual(announced.reference, MailReference(account: "me@example.test", folder: "INBOX", uid: 7))
        XCTAssertNotEqual(announced.identifier, mail(8).identifier)
        XCTAssertNil(MailAnnouncement.reference(in: [:]))
        XCTAssertNil(MailAnnouncement.reference(in: ["account": "me@example.test", "folder": "INBOX", "uid": "7"]))
        XCTAssertNil(MailAnnouncement.reference(in: ["account": "me@example.test", "folder": "INBOX", "uid": 0]))
        XCTAssertNil(MailAnnouncement.reference(in: ["account": "", "folder": "INBOX", "uid": 7]))
    }

    func testNewMailIsAReadOnlyLocalRequestAndAFailureIsNotAnEmptyAnswer() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [NewMailStub.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel() }
        let server = ServerClient(baseURL: URL(string: "http://127.0.0.1:9743")!, apiKey: "fixture")
        let first = try await server.newMail(after: nil, session: session)
        XCTAssertEqual(first, NewMail(latest: 41, mails: []))
        let next = try await server.newMail(after: first.latest, session: session)
        XCTAssertEqual(next.mails.map(\.uid), [7])
        let missing = ServerClient(baseURL: URL(string: "http://127.0.0.1:9744")!, apiKey: "fixture")
        do {
            _ = try await missing.newMail(after: 41, session: session)
            XCTFail("A failed answer must not move the watch")
        } catch is ServerClient.Failure {}
    }
}

private final class NewMailStub: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let url = request.url!
        XCTAssertEqual(url.path, "/api/dashboard/inbox/new-mail")
        XCTAssertEqual(request.httpMethod, "GET")
        XCTAssertEqual(request.value(forHTTPHeaderField: ServerClient.apiKeyHeader), "fixture")
        XCTAssertNil(request.httpBody)
        // Only a number is ever in the address: no account, sender or subject.
        XCTAssertTrue(url.query == nil || url.query == "after=41")
        let response = HTTPURLResponse(url: url, statusCode: url.port == 9743 ? 200 : 503,
                                       httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        let mails = url.query == nil ? "" :
            #"{"account":"me@example.test","folder":"INBOX","uid":7,"sender":"Jo Park","subject":"Lunch on Friday?"}"#
        client?.urlProtocol(self, didLoad: Data(#"{"latest":41,"mails":[\#(mails)]}"#.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}
