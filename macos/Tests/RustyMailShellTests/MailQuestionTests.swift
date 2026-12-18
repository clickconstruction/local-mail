import XCTest
@testable import RustyMailShell

final class MailQuestionTests: XCTestCase {
    func testRequiresConfiguredLocalModelAndBoundedQuestion() {
        var settings = ShellSettings()
        XCTAssertFalse(MailQuestion.configured(settings))
        settings.chatModel = "example"
        XCTAssertNil(MailQuestion(settings: settings, prompt: " "))
        XCTAssertNil(MailQuestion(settings: settings, prompt: String(repeating: "é", count: 32001)))
        settings.modelServerURL = "https://example.org"
        XCTAssertNil(MailQuestion(settings: settings, prompt: "Summarize"))
    }

    func testOllamaReadOnly() throws {
        let request = try XCTUnwrap(MailQuestion(settings: ShellSettings(chatModel: "example"), prompt: "My question"))
        XCTAssertEqual(request.url.absoluteString, "http://127.0.0.1:11434/api/chat")
        XCTAssertNil(request.body["tools"])
        let messages = try XCTUnwrap(request.body["messages"] as? [[String: String]])
        XCTAssertEqual(messages.map { $0["role"] }, ["system","user"])
        XCTAssertEqual(messages.last?["content"], "My question")
        XCTAssertEqual(request.answer(["message":["content":" Time [1] "]]), "Time [1]")
        XCTAssertNil(request.answer(["message":["content":""]]))
    }

    func testModelServe() throws {
        let settings = ShellSettings(modelBackend: .modelServe, chatModel: "example")
        let request = try XCTUnwrap(MailQuestion(settings: settings, prompt: "Question"))
        XCTAssertEqual(request.url.absoluteString, "http://127.0.0.1:5846/v1/chat/completions")
        XCTAssertEqual(request.answer(["choices":[["message":["content":"Answer"]]]]), "Answer")
        XCTAssertNil(request.answer(["choices":[]]))
    }
}
