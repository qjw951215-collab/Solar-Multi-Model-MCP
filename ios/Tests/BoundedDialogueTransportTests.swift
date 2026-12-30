import XCTest
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import SolarDialogueCore

private final class BoundedFixtureProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    private static var starts: [String: Int] = [:]
    private static var stops: [String: Int] = [:]
    static func count(_ path: String, stopped: Bool = false) -> Int {
        lock.lock(); defer { lock.unlock() }
        return (stopped ? stops : starts)[path, default: 0]
    }

    override class func canInit(with request: URLRequest) -> Bool {
        request.url?.host == "bounded-fixture.invalid"
    }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let url = request.url else { return }
        let path = url.path
        Self.lock.lock()
        Self.starts[path, default: 0] += 1
        Self.lock.unlock()
        let streamingOver = path.contains("/stream-over/")
        let declaredOver = path.contains("/declared-over/")
        let waiting = path.contains("/waiting/")
        let headers = declaredOver ? ["Content-Length": "131073"] : [:]
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        if declaredOver {
            // Foundation's custom-protocol bridge may not deliver the header
            // callback until its first body event. Provide exactly one byte,
            // then withhold the rest forever; the declaration must still
            // cancel before transfer completion or the byte-cap is reached.
            client?.urlProtocol(self, didLoad: Data([1]))
            return
        }
        if waiting { return }
        if streamingOver {
            // No Content-Length: cap must be enforced incrementally rather
            // than waiting for response completion.
            client?.urlProtocol(self, didLoad: Data(repeating: 1, count: 64 * 1024))
            client?.urlProtocol(self, didLoad: Data(repeating: 2, count: 64 * 1024 + 1))
            return
        }
        client?.urlProtocol(self, didLoad: Data(repeating: 3, count: 64 * 1024))
        client?.urlProtocol(self, didLoad: Data(repeating: 4, count: 64 * 1024))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {
        guard let path = request.url?.path else { return }
        Self.lock.lock()
        Self.stops[path, default: 0] += 1
        Self.lock.unlock()
    }
}

final class BoundedDialogueTransportTests: XCTestCase {
    private func fixture(_ mode: String) -> (URLRequest, URLSessionConfiguration, String) {
        let path = "/" + mode + "/" + UUID().uuidString
        let req = URLRequest(url: URL(string: "https://bounded-fixture.invalid" + path)!,
                             timeoutInterval: 30)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [BoundedFixtureProtocol.self]
        // A broken cap must fail the test promptly instead of hanging CI.
        config.timeoutIntervalForRequest = 3
        config.timeoutIntervalForResource = 3
        return (req, config, path)
    }

    private func waitFor(_ path: String, stopped: Bool = false) async -> Bool {
        for _ in 0..<150 {
            if BoundedFixtureProtocol.count(path, stopped: stopped) > 0 { return true }
            try? await Task.sleep(nanoseconds: 10_000_000)
        }
        return false
    }

    func testExactCapAllowed() async throws {
        let (req, config, path) = fixture("exact")
        let (data, response) = try await BoundedDialogueTransport.send(req, testConfiguration: config)
        XCTAssertEqual(data.count, 128 * 1024)
        XCTAssertEqual(data.first, 3)
        XCTAssertEqual(data.last, 4)
        XCTAssertEqual(response.statusCode, 200)
        XCTAssertEqual(BoundedFixtureProtocol.count(path), 1)
    }

    func testDeclaredOversizeDelegateRejectsBeforeBody() throws {
        // URLProtocol's synthetic HTTP response bridge on macOS strips the
        // declared length and withholds the response callback before EOF.
        // Exercise the exact production delegate callback directly with a
        // real HTTPURLResponse. The separate incomplete-stream test verifies
        // actual URLSession cancellation and no second upstream request.
        let endpoint = URL(string:"https://bounded-fixture.invalid/declared")!
        let session = URLSession(configuration:.ephemeral)
        defer { session.invalidateAndCancel() }
        let task = session.dataTask(with:URLRequest(url:endpoint))
        let response = try XCTUnwrap(HTTPURLResponse(url:endpoint,statusCode:200,httpVersion:"HTTP/1.1",headerFields:["Content-Length":"131073"]))
        XCTAssertEqual(response.value(forHTTPHeaderField:"Content-Length"),"131073")
        let callback=expectation(description:"Reject declared over-size before any request data")
        let delegate=BoundedDialogueTransport()
        delegate.urlSession(session,dataTask:task,didReceive:response){disposition in
            XCTAssertEqual(disposition,.cancel)
            callback.fulfill()
        }
        wait(for:[callback],timeout:1)
        // The task is never resumed, so no external request is made.
    }

    func testStreamingOversizeCancelsWithoutWaitingForEOF() async throws {
        let (req, config, path) = fixture("stream-over")
        do {
            _ = try await BoundedDialogueTransport.send(req, testConfiguration: config)
            XCTFail("accepted oversized streamed data")
        } catch {
            // Fixture never finishes normally. A resource timeout instead of
            // invalidResponse indicates streaming cap did not act.
            XCTAssertEqual(error as? DialogueError, .invalidResponse)
        }
        let stopped = await waitFor(path, stopped: true)
        XCTAssertTrue(stopped)
        XCTAssertEqual(BoundedFixtureProtocol.count(path), 1)
    }

    func testCancellationStopsSingleTransfer() async throws {
        let (req, config, path) = fixture("waiting")
        let task = Task { try await BoundedDialogueTransport.send(req, testConfiguration: config) }
        let started = await waitFor(path)
        XCTAssertTrue(started)
        task.cancel()
        do {
            _ = try await task.value
            XCTFail("cancelled operation returned a result")
        } catch {
            XCTAssertTrue(error is CancellationError)
        }
        let stopped = await waitFor(path, stopped: true)
        XCTAssertTrue(stopped)
        XCTAssertEqual(BoundedFixtureProtocol.count(path), 1)
    }

    func testRequestTimingPolicies() async throws {
        let credential = try DialogueCredential(endpoint: "https://example.invalid/api/dialogue", token: String(repeating: "a", count: 64))
        let client = DialogueClient(credential: credential) { request in
            XCTAssertEqual(request.timeoutInterval, 30)
            XCTAssertEqual(BoundedDialogueTransport.Timing.forRequest(request), .status)
            let body = try JSONSerialization.jsonObject(with: XCTUnwrap(request.httpBody)) as? [String: String]
            XCTAssertEqual(body, ["mode": "status"])
            let response = HTTPURLResponse(url: credential.endpoint, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (Data(#"{"ok":true,"reply":"status"}"#.utf8), response)
        }
        let ask = try client.request(prompt: "hello")
        XCTAssertEqual(ask.timeoutInterval, 7 * 24 * 60 * 60)
        XCTAssertEqual(BoundedDialogueTransport.Timing.forRequest(ask), .ask)
        let askConfig = BoundedDialogueTransport.configuration(.ask)
        XCTAssertEqual(askConfig.timeoutIntervalForRequest, 7 * 24 * 60 * 60)
        XCTAssertEqual(askConfig.timeoutIntervalForResource, 7 * 24 * 60 * 60)
        let pdf = try Attachment(mimeType: "application/pdf", data: Data("%PDF-1.7\n".utf8), name: "fixture.pdf")
        let media = try client.request(prompt: "test", attachment: pdf, consent: true)
        XCTAssertEqual(media.timeoutInterval, 7 * 24 * 60 * 60)
        XCTAssertEqual(BoundedDialogueTransport.Timing.forRequest(media), .media)
        let mediaConfig = BoundedDialogueTransport.configuration(.media)
        XCTAssertEqual(mediaConfig.timeoutIntervalForRequest, 7 * 24 * 60 * 60)
        XCTAssertEqual(mediaConfig.timeoutIntervalForResource, 7 * 24 * 60 * 60)
        let statusConfig = BoundedDialogueTransport.configuration(.status)
        XCTAssertEqual(statusConfig.timeoutIntervalForRequest, 30)
        XCTAssertEqual(statusConfig.timeoutIntervalForResource, 30)
        try await client.verifyStatus()
    }

    func testUnknownDurableTerminalAndNoReplay() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = HistoryStore(directory: dir)
        let sessionID = UUID(), turnID = UUID()
        _ = try await store.begin(sessionID: sessionID, turnID: turnID, prompt: "synthetic", attachmentKind: nil)
        let classification = SendOutcome.failure(dispatched: true, cancelled: false, error: URLError(.timedOut))
        XCTAssertEqual(classification, .unknown)
        XCTAssertEqual(SendOutcome.failure(dispatched: true, cancelled: false, error: DialogueError.invalidResponse), .unknown)
        XCTAssertEqual(SendOutcome.failure(dispatched: true, cancelled: true, error: CancellationError()), .unknown)
        XCTAssertEqual(SendOutcome.failure(dispatched: false, cancelled: true, error: CancellationError()), .cancelledBeforeSend)
        XCTAssertEqual(SendOutcome.failure(dispatched: true, cancelled: false, error: DialogueError.authentication), .failed)
        _ = try await store.fail(sessionID: sessionID, turnID: turnID, status: classification)
        let recovered = try await HistoryStore(directory: dir).list()
        XCTAssertEqual(recovered.first?.turns.first?.state, .unknown)
        XCTAssertEqual(recovered.first?.turns.count, 1)
    }

    func testKnownReplyPersistsAfterCancellation() async throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = HistoryStore(directory: dir)
        let sid = UUID(), tid = UUID()
        _ = try await store.begin(sessionID: sid, turnID: tid, prompt: "synthetic", attachmentKind: nil)
        let task = Task {
            // This models the point after a validated reply has arrived.
            try? await Task.sleep(nanoseconds: 100_000_000)
            return try await store.complete(sessionID: sid, turnID: tid,
                                            reply: DialogueReply(ok: true, reply: "known response", model: nil, provider: nil))
        }
        task.cancel()
        _ = try await task.value
        let recovered = try await HistoryStore(directory: dir).list()
        XCTAssertEqual(recovered.first?.turns.first?.state, .completed)
        XCTAssertEqual(recovered.first?.turns.first?.reply, "known response")
    }
}

extension BoundedDialogueTransportTests {
    func testVoiceSessionCanServeSequentialAsksAfterTaskCancellation() async throws {
        let (first,config,firstPath) = fixture("exact")
        let (waiting,_,waitingPath) = fixture("waiting")
        let (next,_,nextPath) = fixture("exact")
        let shared = VoiceDialogueSession(configuration:config)
        defer { shared.close() }
        func askRequest(_ original:URLRequest) -> URLRequest {
            var value=original
            value.timeoutInterval=BoundedDialogueTransport.Timing.ask.request
            return value
        }
        let (data,_) = try await BoundedDialogueTransport.send(askRequest(first),shared:shared)
        XCTAssertEqual(data.count,128*1024)
        let active = Task { try await BoundedDialogueTransport.send(askRequest(waiting),shared:shared) }
        let started=await waitFor(waitingPath)
        XCTAssertTrue(started)
        active.cancel()
        do { _ = try await active.value; XCTFail("Cancelled ask unexpectedly completed") }
        catch { XCTAssertTrue(error is CancellationError) }
        let (last,_) = try await BoundedDialogueTransport.send(askRequest(next),shared:shared)
        XCTAssertEqual(last.count,128*1024)
        XCTAssertEqual(BoundedFixtureProtocol.count(firstPath),1)
        XCTAssertEqual(BoundedFixtureProtocol.count(waitingPath),1)
        XCTAssertEqual(BoundedFixtureProtocol.count(nextPath),1)
    }
}
