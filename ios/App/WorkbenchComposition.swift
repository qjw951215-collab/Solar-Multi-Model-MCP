import SwiftUI
import Foundation

/// Explicit composition of the native tool services. The planner only obtains
/// a typed executor, never credentials, approval callbacks, or a WebView object.
@MainActor final class XTWorkbenchExecutor: WorkbenchToolExecutor {
    private let scope: WorkbenchScope
    private let browser: WorkbenchBrowserTaskBridge
    private let github: GitHubWorkbenchExecutor?
    private let generation: String?
    init(scope: WorkbenchScope, browser: WorkbenchBrowserTaskBridge, github: GitHubWorkbenchExecutor?, generation: String?) {
        self.scope=scope;self.browser=browser;self.github=github;self.generation=generation
    }
    private func check(_ proposal: WorkbenchToolProposal) throws {
        try Task.checkCancellation()
        guard generation==VoiceConnectionGeneration.current(),scope.tools.contains(proposal.tool),
              Set(proposal.arguments.keys)==proposal.tool.required else {throw WorkbenchCoordinatorError.outOfScope}
    }
    private func browserRequest(_ proposal: WorkbenchToolProposal) throws -> (WorkbenchBrowserToolRequest,String) {
        let args=proposal.arguments
        let request:WorkbenchBrowserToolRequest
        let host:String
        if proposal.tool == .browserNavigate {
            guard let url=args["url"] else{throw WorkbenchCoordinatorError.invalidProposal}
            host=try WorkbenchHTTPSOrigin.parse(url).origin.host;request = .navigate(url:url)
        }else{
            guard let current=browser.controller.approvedOrigin?.host else{throw WorkbenchCoordinatorError.outOfScope}
            host=current
            switch proposal.tool {
            case .browserRead: request = .readVisibleText
            case .browserClick,.browserFill:
                guard let target=args["targetID"],let raw=args["observationID"],let id=UUID(uuidString:raw) else{throw WorkbenchCoordinatorError.invalidProposal}
                if proposal.tool == .browserClick {request = .click(targetID:target,observationID:id)}
                else {guard let text=args["text"] else{throw WorkbenchCoordinatorError.invalidProposal};request = .fill(targetID:target,observationID:id,text:text)}
            default:throw WorkbenchCoordinatorError.outOfScope
            }
        }
        guard scope.hosts.contains(host) else{throw WorkbenchCoordinatorError.outOfScope}
        return(request,host)
    }
    func preview(_ proposal: WorkbenchToolProposal) async throws -> String {
        try check(proposal)
        switch proposal.tool {
        case .browserNavigate,.browserClick,.browserFill:
            let (request,host)=try browserRequest(proposal)
            let p=try await browser.prepare(proposalID:proposal.id,request:request,scopeHost:host)
            try check(proposal)
            return ([p.summary,"站点："+p.actualOrigin]+(p.actualDestination.map{["实际目标："+$0]} ?? [])+(p.inputPreview.map{["要填写的文本："+$0]} ?? [])).joined(separator:"\n")
        case .githubPublishPatch:
            guard let raw=proposal.arguments["draftID"],let id=UUID(uuidString:raw),let github,
                  let draft=await github.patchDraft(id:id),draft.repo.description.lowercased()==proposal.arguments["repo"]?.lowercased() else{throw WorkbenchCoordinatorError.outOfScope}
            try check(proposal)
            return "仓库：\(draft.repo.description)\n仅专用分支：\(draft.branch)\n将创建草稿 PR，不会合并。\n\n"+draft.diff
        default:throw WorkbenchCoordinatorError.outOfScope
        }
    }
    func authorize(_ proposal: WorkbenchToolProposal) async throws {
        try check(proposal)
        switch proposal.tool {
        case .browserNavigate,.browserClick,.browserFill:try browser.authorize(proposalID:proposal.id)
        case .githubPublishPatch:
            guard let raw=proposal.arguments["draftID"],let id=UUID(uuidString:raw),let github else{throw WorkbenchCoordinatorError.invalidProposal}
            try await github.authorizePatch(id:id,proposalID:proposal.id)
        default:throw WorkbenchCoordinatorError.outOfScope
        }
    }
    func execute(_ proposal: WorkbenchToolProposal) async throws -> WorkbenchToolObservation {
        try check(proposal)
        switch proposal.tool {
        case .browserNavigate,.browserClick,.browserFill:
            _=try browserRequest(proposal)
            let result=try await browser.executeAuthorized(proposalID:proposal.id)
            try check(proposal)
            return .init(summary:result.message,shareWithModel:true)
        case .browserRead:
            let (_,host)=try browserRequest(proposal)
            let snapshot=try await browser.localObservation(scopeHost:host)
            try check(proposal)
            // This is a separate, restricted session and the controller has
            // rejected sensitive inputs/pages. Default stays local. The model
            // receives only deliberately opted-in public observations.
            let data=try await Task.detached(priority:.utility){try JSONEncoder().encode(snapshot)}.value
            let text=String(data:data,encoding:.utf8) ?? ""
            return .init(summary:text,reference:snapshot.id.uuidString,shareWithModel:scope.sharePublicBrowserContent,containsPublicBrowserContent:true)
        default:
            guard let github else{throw WorkbenchCoordinatorError.outOfScope}
            let observation=try await github.execute(proposal)
            try check(proposal)
            return observation
        }
    }
}

/// Only created on opening the explicit task module. No WebKit or network
/// session starts from ordinary chat, Siri, or a tab switch.
@MainActor struct XTConnectedTaskView: View {
    @ObservedObject var model:DialogueModel
    @StateObject private var browser=WorkbenchBrowserController()
    @State private var bridge:WorkbenchBrowserTaskBridge?
    let routeGeneration:String? = VoiceConnectionGeneration.current()
    var body: some View {
        WorkbenchTaskView(routeLabel:model.serviceLabel,makeModel:{
            guard model.configured,!model.sending else{throw DialogueError.notConfigured}
            let mode=model.connectionMode,id=model.directSelection?.id
            return try await Task.detached(priority:.userInitiated){try WorkbenchRouteBinding.selected(mode:mode,expectedProfileID:id)}.value
        },makeTools:{ scope in
            try Task.checkCancellation()
            if !scope.hosts.isEmpty {
                guard browser.assistantAllowed,browser.mode == .assistant else{throw WorkbenchBrowserError.manualControl}
            }
            let git:GitHubWorkbenchExecutor?
            if scope.repositories.isEmpty{git=nil}
            else{
                git=try await Task.detached(priority:.userInitiated){
                    let token=try GitHubWorkbenchCredentials.load()
                    let client=try GitHubWorkbenchClient(token:token)
                    return GitHubWorkbenchExecutor(client:client,allowedRepositories:scope.repositories,allowPublicSourceSharing:scope.sharePublicRepositorySource)
                }.value
            }
            try Task.checkCancellation()
            guard routeGeneration==VoiceConnectionGeneration.current() else{throw DialogueError.notConfigured}
            let browserBridge=WorkbenchBrowserTaskBridge(controller:browser)
            bridge=browserBridge
            let executor=XTWorkbenchExecutor(scope:scope,browser:browserBridge,github:git,generation:routeGeneration)
            return WorkbenchTaskServices(executor:executor,approvalPreview:{try await executor.preview($0)},authorize:{try await executor.authorize($0)})
        },browserSurface:{AnyView(WorkbenchBrowserTaskSurface(controller:browser))},browserRelease:{bridge?.cancel();bridge=nil;browser.leaveForeground()})
        .onDisappear{bridge?.cancel();bridge=nil;browser.leaveForeground()}
    }
}
