import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// All potentially blocking preparation happens on a dedicated actor, never
/// on the UI actor. The network request remains explicitly separated from
/// preparation: DialogueModel must durably record the pending turn first.
actor DialogueRequestWorker {
    static let shared=DialogueRequestWorker()
    struct Prepared: Sendable {
        let client:Client
        let request:URLRequest
        let original:String
        let capabilities:DialogueCapabilities
        let omittedTurns:Int
    }
    enum Client: Sendable {
        case mcp(DialogueClient)
        case direct(DirectAPIClient)
    }
    func directSelection() throws -> DirectAPISelection? {
        try DirectAPICredentials.load().selected.map(DirectAPISelection.init)
    }
    func removeDirectSelection() throws {
        var profiles = try DirectAPICredentials.load()
        if let id = profiles.selectedID { profiles.remove(id); try DirectAPICredentials.save(profiles) }
    }
    func loadCredential()throws->DialogueCredential?{try Credentials.load()}
    func capabilities(for credential:DialogueCredential)async throws->DialogueCapabilities{
        try Task.checkCancellation()
        return try await DialogueClient(credential:credential).fetchCapabilities()
    }
    func prepare(original:String,previous:[Turn],attachment:Attachment?,consent:Bool,
                 loadCredential:@Sendable ()throws->DialogueCredential?={try Credentials.load()},
                 transport:DialogueClient.Transport?=nil)async throws->Prepared {
        try Task.checkCancellation()
        guard let credential=try loadCredential() else{throw DialogueError.notConfigured}
        let client=DialogueClient(credential:credential,transport:transport)
        let negotiated=try await client.fetchTransportCapabilities()
        try Task.checkCancellation()
        let trimmed=original.trimmingCharacters(in:.whitespacesAndNewlines)
        let question=trimmed.isEmpty && attachment != nil ? "请分析附件。" : trimmed
        let context=try PromptContext.prepare(question,previous:previous,capabilities:negotiated)
        let request=try client.request(prompt:context.prompt,attachment:attachment,consent:consent,capabilities:negotiated)
        try Task.checkCancellation()
        return Prepared(client:.mcp(client),request:request,original:question,capabilities:negotiated,omittedTurns:context.omittedTurns)
    }
    func prepareDirect(original:String,previous:[Turn],attachment:Attachment?,consent:Bool,
                       profileID:UUID?, loadProfile:@Sendable ()throws->DirectAPIProfile?={try DirectAPICredentials.load().selected},
                       transport:DirectAPIClient.Transport?=nil)async throws->Prepared {
        try Task.checkCancellation()
        guard let profile=try loadProfile(), profile.id==profileID else{throw DialogueError.notConfigured}
        let client=DirectAPIClient(credential:profile.credential,transport:transport)
        let trimmed=original.trimmingCharacters(in:.whitespacesAndNewlines)
        let question=trimmed.isEmpty && attachment != nil ? "请分析附件。" : trimmed
        let request=try client.request(prompt:question,previous:previous,attachment:attachment,consent:consent)
        try Task.checkCancellation()
        return Prepared(client:.direct(client),request:request,original:question,
                        capabilities:profile.credential.localCapabilities,omittedTurns:0)
    }
    func execute(_ prepared:Prepared)async throws->DialogueReply {
        // Do not create an unstructured task that could outlive a cancellation.
        switch prepared.client {
        case .mcp(let client): return try await client.execute(request:prepared.request)
        case .direct(let client): return try await client.execute(request:prepared.request)
        }
    }
}
