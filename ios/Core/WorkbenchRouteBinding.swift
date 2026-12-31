import Foundation

/// A workbench task binds to the selected route at start. It must not carry
/// an existing tool/observation context into a different provider or key.
actor WorkbenchRouteBinding: WorkbenchModel {
    private let model: any WorkbenchModel
    private let current: @Sendable () throws -> Bool
    init(model: any WorkbenchModel, current: @escaping @Sendable () throws -> Bool) {
        self.model = model; self.current = current
    }
    func plan(_ request: String) async throws -> String {
        try Task.checkCancellation()
        guard try current() else { throw DialogueError.notConfigured }
        let response = try await model.plan(request)
        try Task.checkCancellation()
        guard try current() else { throw DialogueError.notConfigured }
        return response
    }
    /// Runs on the actor / detached executor, not the UI actor. No model
    /// request or API discovery is made while selecting the route.
    static func selected(mode: AppConnectionMode, expectedProfileID: UUID?) throws -> WorkbenchRouteBinding {
        let generation = VoiceConnectionGeneration.current()
        let sameSelection: @Sendable () -> Bool = {
            let selected: AppConnectionMode?
            if let raw = UserDefaults.standard.string(forKey: "XT.connectionMode") {
                selected = AppConnectionMode(rawValue: raw)
            } else { selected = .mcp }
            return selected == mode && VoiceConnectionGeneration.current() == generation
        }
        guard sameSelection() else { throw DialogueError.notConfigured }
        switch mode {
        case .mcp:
            guard let credential = try Credentials.load(), sameSelection() else { throw DialogueError.notConfigured }
            let base = WorkbenchModelAdapter(route: .mcp(.init(credential: credential)))
            return .init(model: base) {
                guard sameSelection(), let now = try Credentials.load() else { return false }
                return now.endpoint == credential.endpoint && now.token == credential.token && sameSelection()
            }
        case .direct:
            guard let profile = try DirectAPICredentials.load().selected,
                  profile.id == expectedProfileID, sameSelection() else { throw DialogueError.notConfigured }
            let base = WorkbenchModelAdapter(route: .direct(.init(credential: profile.credential)))
            return .init(model: base) {
                guard sameSelection(), let now = try DirectAPICredentials.load().selected else { return false }
                return now == profile && sameSelection()
            }
        }
    }
}
