import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

struct DialogueReply: Codable, Equatable, Sendable {
    let ok: Bool
    let reply: String
    let model: String?
    let provider: String?
    let capabilities: DialogueCapabilities?
    let transportTruncated: Bool?
    let truncated: Bool?
    enum CodingKeys: String, CodingKey {
        case ok, reply, model, provider, capabilities, truncated
        case transportTruncated = "transport_truncated"
    }
    init(ok: Bool, reply: String, model: String?, provider: String?, capabilities: DialogueCapabilities? = nil, transportTruncated: Bool? = nil, truncated: Bool? = nil) {
        self.ok = ok; self.reply = reply; self.model = model; self.provider = provider
        self.capabilities = capabilities; self.transportTruncated = transportTruncated; self.truncated = truncated
    }
}
/// URLSession's data(for:) buffers entire responses before the caller can
/// inspect them. This delegate enforces a decompressed-body cap as data arrives.
final class BoundedDialogueTransport: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    static let statusResponseBytes = 128 * 1024
    static let maximumResponseBytes = 64 * 1024 * 1024
    private let responseLimit: Int
    private var overflowError: DialogueError { responseLimit == Self.statusResponseBytes ? .invalidResponse : .responseTooLarge }
    init(responseLimit: Int = BoundedDialogueTransport.statusResponseBytes) { self.responseLimit = responseLimit; super.init() }
    private typealias Output = (Data, HTTPURLResponse)
    private let lock = NSLock()
    private var continuation: CheckedContinuation<Output, Error>?
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var response: HTTPURLResponse?
    private var bytes = Data()
    private var finished = false

    struct Timing: Equatable {
        let request: TimeInterval
        let resource: TimeInterval
        // Match the URLSession resource default rather than impose an inference deadline.
        static let ask = Self(request: 7 * 24 * 60 * 60, resource: 7 * 24 * 60 * 60)
        static let media = ask
        static let status = Self(request: 30, resource: 30)
        // The trusted request builders set these exact timeout values. Do not
        // allow arbitrary request timeout values to increase the resource cap.
        static func forRequest(_ request: URLRequest) -> Self {
            switch request.timeoutInterval {
            case ask.request: return .ask
            case status.request: return .status
            default: return .media
            }
        }
    }

    /// A fresh ephemeral session per operation, with no app-managed replay.
    static func configuration(_ timing: Timing) -> URLSessionConfiguration {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.httpShouldSetCookies = false
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = timing.request
        config.timeoutIntervalForResource = timing.resource
        config.httpMaximumConnectionsPerHost = 1
        return config
    }

    static func send(_ request: URLRequest, testConfiguration: URLSessionConfiguration? = nil) async throws -> (Data, HTTPURLResponse) {
        let timing = Timing.forRequest(request)
        var bounded = request
        bounded.timeoutInterval = timing.request
        let delegate = BoundedDialogueTransport(responseLimit: timing == .status ? statusResponseBytes : maximumResponseBytes)
        return try await delegate.perform(bounded, configuration: testConfiguration ?? configuration(timing))
    }

    private func perform(_ request: URLRequest, configuration: URLSessionConfiguration) async throws -> Output {
        try Task.checkCancellation()
        return try await withTaskCancellationHandler(operation: {
            try await withCheckedThrowingContinuation { completion in
                let queue = OperationQueue()
                queue.maxConcurrentOperationCount = 1
                let session = URLSession(configuration: configuration, delegate: self, delegateQueue: queue)
                let task = session.dataTask(with: request)
                self.lock.lock()
                if self.finished {
                    self.lock.unlock()
                    session.invalidateAndCancel()
                    completion.resume(throwing: CancellationError())
                    return
                }
                self.continuation = completion
                self.session = session
                self.task = task
                task.resume()
                self.lock.unlock()
            }
        }, onCancel: { self.finish(.failure(CancellationError()), cancel: true) })
    }

    /// Exactly one completion wins among cancellation, response cap, redirect
    /// and normal completion. Release the session/delegate retention cycle.
    private func finish(_ result: Result<Output, Error>, cancel: Bool) {
        lock.lock()
        guard !finished else { lock.unlock(); return }
        finished = true
        let continuation = self.continuation
        let task = self.task
        let session = self.session
        self.continuation = nil
        self.task = nil
        self.session = nil
        self.response = nil
        self.bytes = Data()
        lock.unlock()
        if cancel {
            task?.cancel()
            session?.invalidateAndCancel()
        } else {
            session?.finishTasksAndInvalidate()
        }
        continuation?.resume(with: result)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
        finish(.failure(DialogueError.redirect), cancel: true)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask,
                    didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse else {
            completionHandler(.cancel)
            finish(.failure(DialogueError.invalidResponse), cancel: true)
            return
        }
        if (300..<400).contains(http.statusCode) {
            completionHandler(.cancel)
            finish(.failure(DialogueError.redirect), cancel: true)
            return
        }
        // Custom protocols and some responses report -1 even with an
        // explicit Content-Length; reject oversized declarations as well as
        // enforcing the actual received-byte cap below.
        let headerLength = http.value(forHTTPHeaderField:"Content-Length").flatMap{Int64($0.trimmingCharacters(in:.whitespaces))}
        let declared = max(response.expectedContentLength, headerLength ?? -1)
        guard declared <= Int64(responseLimit) else {
            completionHandler(.cancel)
            finish(.failure(overflowError), cancel: true)
            return
        }
        lock.lock()
        let accept = !finished
        if accept { self.response = http }
        lock.unlock()
        completionHandler(accept ? .allow : .cancel)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        guard !finished else { lock.unlock(); return }
        // Avoid overflow and never append bytes past the retained limit.
        guard data.count <= responseLimit - bytes.count else {
            lock.unlock()
            finish(.failure(overflowError), cancel: true)
            return
        }
        bytes.append(data)
        lock.unlock()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error {
            finish(.failure(error), cancel: true)
            return
        }
        lock.lock()
        let result: Result<Output, Error>
        if let response {
            result = .success((bytes, response))
        } else {
            result = .failure(DialogueError.invalidResponse)
        }
        lock.unlock()
        finish(result, cancel: false)
    }
}

/// Durable turn classification deliberately errs on the side of unknown after
/// dispatch. A timeout, oversized response, invalid JSON or server rejection
/// may follow an already billed inference; no automatic replay is permitted.
enum SendOutcome {
    static func failure(dispatched: Bool, cancelled: Bool, error: Error) -> Turn.State {
        if !dispatched { return cancelled ? .cancelledBeforeSend : .failed }
        if !cancelled, let error = error as? DialogueError, error == .authentication {
            return .failed
        }
        return .unknown
    }
}

struct DialogueClient: Sendable {
    typealias Transport = @Sendable (URLRequest) async throws -> (Data, HTTPURLResponse)
    let credential:DialogueCredential
    let transport:Transport
    init(credential:DialogueCredential,transport:Transport?=nil){
        self.credential=credential
        self.transport=transport ?? {request in
            try await BoundedDialogueTransport.send(request)
        }
    }
    static let protocolHeader = "X-Solar-Dialogue-Protocol"
    func request(prompt:String,attachment:Attachment?=nil,consent:Bool=false,capabilities:DialogueCapabilities = .localMaximum)throws->URLRequest{
        guard !prompt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,capabilities.permitsText(prompt) else{throw DialogueError.invalidPrompt}
        var body:[String:Any]=["mode":"ask","model":"auto","prompt":prompt]
        if let a=attachment{
            guard consent else{throw DialogueError.consentRequired}
            guard capabilities.permits(a) else { throw DialogueError.mediaInvalid }
            body=["mode":"media","model":capabilities.activeProtocol == 1 && !a.isImage ? "gemini":"auto","prompt":prompt,"consent":true,"media":["mime_type":a.mimeType,"data":a.data.base64EncodedString()]]
        }
        var request=URLRequest(url:credential.endpoint,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:attachment == nil ? BoundedDialogueTransport.Timing.ask.request : BoundedDialogueTransport.Timing.media.request)
        request.httpMethod="POST"
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.setValue("Bearer "+credential.token,forHTTPHeaderField:"Authorization")
        request.setValue("2",forHTTPHeaderField:Self.protocolHeader)
        let bytes=try JSONSerialization.data(withJSONObject:body,options:[.withoutEscapingSlashes])
        if bytes.count > capabilities.maxRequestBytes || (attachment == nil && bytes.count > capabilities.maxTextBytes) { throw DialogueError.invalidPrompt }
        request.httpBody=bytes
        return request
    }
    func fetchCapabilities()async throws -> DialogueCapabilities {
        var req=URLRequest(url:credential.endpoint,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:30)
        req.httpMethod="POST";req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.setValue("Bearer "+credential.token,forHTTPHeaderField:"Authorization")
        req.setValue("2",forHTTPHeaderField:Self.protocolHeader)
        req.httpBody=try JSONSerialization.data(withJSONObject:["mode":"status"])
        try Task.checkCancellation()
        let(data,http)=try await transport(req)
        try Task.checkCancellation()
        if (300..<400).contains(http.statusCode){throw DialogueError.redirect}
        if http.statusCode==401 || http.statusCode==403{throw DialogueError.authentication}
        if http.statusCode==503{throw DialogueError.serviceNotConfigured}
        guard (200..<300).contains(http.statusCode),data.count<=BoundedDialogueTransport.statusResponseBytes,
              let result=try? JSONDecoder().decode(DialogueReply.self,from:data),result.ok else{throw DialogueError.rejected}
        return try result.capabilities?.negotiated() ?? .legacy
    }
    func verifyStatus()async throws { _ = try await fetchCapabilities() }
    func ask(prompt:String,attachment:Attachment?=nil,consent:Bool=false)async throws->DialogueReply{
        try await execute(request:request(prompt:prompt,attachment:attachment,consent:consent))
    }
    func execute(request req:URLRequest)async throws->DialogueReply{
        guard req.url==credential.endpoint,req.httpMethod=="POST",req.value(forHTTPHeaderField:"Authorization")=="Bearer "+credential.token else{throw DialogueError.invalidEndpoint}
        try Task.checkCancellation()
        let(data,http)=try await transport(req)
        try Task.checkCancellation()
        if (300..<400).contains(http.statusCode){throw DialogueError.redirect}
        if http.statusCode==401 || http.statusCode==403{throw DialogueError.authentication}
        guard (200..<300).contains(http.statusCode) else{throw DialogueError.rejected}
        guard data.count<=BoundedDialogueTransport.maximumResponseBytes else { throw DialogueError.responseTooLarge }
        guard let r=try? JSONDecoder().decode(DialogueReply.self,from:data),r.ok,!r.reply.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{throw DialogueError.invalidResponse}
        return r
    }
}

enum ConnectionSetup {
    // Accept a pasted Bearer token or whitespace-separated hex; the credential
    // constructor still enforces exactly 64 ASCII hexadecimal bytes.
    static func normalizedToken(_ raw:String)->String{
        var words=raw.split(whereSeparator:{$0.isWhitespace}).map(String.init)
        if words.first?.lowercased()=="bearer"{words.removeFirst()}
        return words.joined()
    }
    static func activate(endpoint:String,rawToken:String,authenticate:()async throws->Void,
                         transport:DialogueClient.Transport?=nil,save:(DialogueCredential)throws->Void)async throws{
        let value=try DialogueCredential(endpoint:endpoint,token:normalizedToken(rawToken))
        try await authenticate()
        try Task.checkCancellation()
        try await DialogueClient(credential:value,transport:transport).verifyStatus()
        try Task.checkCancellation()
        try save(value)
    }
}
