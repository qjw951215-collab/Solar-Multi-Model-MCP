import Foundation

/// Uses XT's existing dialogue transports, not provider-native function calls.
/// One planner request = one model call. No implicit fallback, retry or replay
/// here. A provider which cannot obey strict JSON must fail closed.
actor WorkbenchModelAdapter: WorkbenchModel {
    enum Route: Sendable { case mcp(DialogueClient); case direct(DirectAPIClient) }
    let route: Route
    private var negotiatedCapabilities: DialogueCapabilities?
    init(route:Route){self.route=route}
    func plan(_ request:String) async throws -> String {
        try Task.checkCancellation()
        let reply:DialogueReply
        switch route {
        case .mcp(let client):
            // Workbench is not a Siri turn. Respect actual server capabilities.
            let capabilities:DialogueCapabilities
            if let cached=negotiatedCapabilities {capabilities=cached}
            else {capabilities=try await client.fetchCapabilities();negotiatedCapabilities=capabilities}
            try Task.checkCancellation()
            let wire=try client.request(prompt:request,capabilities:capabilities)
            reply=try await client.execute(request:wire)
        case .direct(let client):
            let wire=try client.request(prompt:request,previous:[])
            reply=try await client.execute(request:wire)
        }
        guard reply.transportTruncated != true,reply.truncated != true else {throw WorkbenchCoordinatorError.incompleteModelReply}
        return reply.reply
    }
}
