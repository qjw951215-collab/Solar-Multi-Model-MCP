import Foundation

/// Model-supplied arguments are never trusted for scope or approval. This adapter
/// must be initialized from the user's explicit exact repository selection.
actor GitHubWorkbenchExecutor: WorkbenchToolExecutor {
    private let client:GitHubWorkbenchClient
    private let allowed:Set<String>
    private let allowPublicSourceSharing:Bool
    private var drafts:[UUID:GitHubPatchDraft]=[:]
    private var approvals:[UUID:UUID]=[:]
    private var localSource:[String:String]=[:]
    init(client:GitHubWorkbenchClient,allowedRepositories:Set<String>,allowPublicSourceSharing:Bool=false){
        self.client=client;allowed=Set(allowedRepositories.map{$0.lowercased()});self.allowPublicSourceSharing=allowPublicSourceSharing
    }
    private func parseRepo(_ value:String?) throws -> GitHubRepoID {
        guard let value,allowed.contains(value.lowercased()) else{throw WorkbenchCoordinatorError.outOfScope}
        let parts=value.split(separator:"/",omittingEmptySubsequences:false)
        guard parts.count==2 else{throw WorkbenchCoordinatorError.outOfScope}
        return try .init(owner:String(parts[0]),name:String(parts[1]))
    }
    func patchDraft(id:UUID)->GitHubPatchDraft?{drafts[id]}
    /// Call from the explicit UI approval after showing the actual complete diff.
    func authorizePatch(id:UUID,proposalID:UUID)throws{
        guard drafts[id] != nil,approvals[id]==nil else{throw GitHubWorkbenchError.approvalRequired}
        approvals[id]=proposalID
    }
    func localPreview(reference:String)->String?{localSource[reference]}
    /// For the local user-selected review UI only. The caller must preview and
    /// explicitly consent to send this exact public text to the selected model.
    /// Never use model-generated consent or forward private files.
    func publicFileForReview(repo value:String,path:String,explicitConsent:Bool)async throws->String{
        guard explicitConsent else{throw GitHubWorkbenchError.approvalRequired}
        let repo=try parseRepo(value)
        let metadata=try await client.repository(owner:repo.owner,repo:repo.name)
        guard !metadata.private, Self.safePath(path),
              case .file(let f)=try await client.contents(repo:repo,path:path),
              Self.safePath(f.path),let text=f.text,Self.safeText(text),
              try await isPublic(repo) else{throw GitHubWorkbenchError.unsupported}
        return text
    }
    private func isPublic(_ repo:GitHubRepoID)async throws->Bool{
        let metadata=try await client.repository(owner:repo.owner,repo:repo.name)
        // Exact repository identity must still match the authorized scope.
        return !metadata.private && metadata.full_name.lowercased()==repo.description.lowercased()
    }
    private static func safePath(_ path:String)->Bool{
        if path.isEmpty{return true}
        let parts=path.lowercased().split(separator:"/",omittingEmptySubsequences:false).map(String.init)
        let sensitive=[".env","credential","secret","password","private","token","keychain","auth_token","apikey","api-key","api_key","id_rsa","id_ed25519",".netrc",".npmrc",".pypirc",".gitconfig",".git-credentials","config.local","local.config"]
        let restrictedExtensions=[".pem",".key",".p12",".pfx",".jks",".keystore",".mobileprovision",".ovpn",".kdbx",".sqlite",".db",".log"]
        return parts.allSatisfy{part in
            !part.isEmpty && !part.hasPrefix(".") && part != ".." &&
            !sensitive.contains(where:{part.contains($0)}) &&
            !restrictedExtensions.contains(where:{part.hasSuffix($0)}) &&
            !part.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)})
        } && !looksSensitive(path)
    }
    private static func safeText(_ text:String)->Bool{
        // Coordinator's complete observation is capped separately; account for metadata.
        text.utf8.count<=30*1024 && !text.unicodeScalars.contains(where:{$0.value==0}) && !looksSensitive(text)
    }
    private static func looksSensitive(_ text:String)->Bool {
        let patterns=[
            #"(?i)github_pat_[a-z0-9_]+"#,
            #"(?i)gh[pousr]_[a-z0-9]+"#,
            #"-----BEGIN [A-Z ]*(PRIVATE KEY|OPENSSH PRIVATE KEY)-----"#,
            #"(?i)(api[_-]?key|secret|password|passwd|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*["']?\s*[=:]\s*["']?[A-Za-z0-9_./+=-]{8,}"#,
            #"(?i)sk-[a-z0-9_-]{16,}"#,
            #"(?i)(AKIA|ASIA)[A-Z0-9]{16}"#,
            #"(?i)Bearer\s+[A-Za-z0-9._~+/=-]{12,}"#,
            #"(?i)eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}"#,
            #"(?i)https?://[^\s/@:]+:[^\s/@]+@"#,
            #"(?i)(xox[baprs]-|AIza)[a-z0-9_-]{12,}"#
        ]
        return patterns.contains(where:{text.range(of:$0,options:.regularExpression) != nil})
    }
    private static func safeCIStatus(_ value:String)->String{
        let values:Set<String>=["queued","in_progress","completed","requested","waiting","pending","success","failure","cancelled","skipped","neutral","timed_out","action_required","stale","startup_failure"]
        return values.contains(value) ? value:"unknown"
    }
    func execute(_ proposal:WorkbenchToolProposal)async throws->WorkbenchToolObservation{
        guard Set(proposal.arguments.keys)==proposal.tool.required else{throw WorkbenchCoordinatorError.invalidProposal}
        let args=proposal.arguments
        let repo=try parseRepo(args["repo"])
        func keepLocal(_ text:String)->WorkbenchToolObservation{
            let reference=UUID().uuidString;localSource[reference]=text
            return .init(summary:text,reference:reference,shareWithModel:false)
        }
        func publicObservation(_ text:String,source:Bool=false)->WorkbenchToolObservation{
            .init(summary:text,shareWithModel:true,containsPublicSource:source)
        }
        switch proposal.tool {
        case .githubRepository:
            let r=try await client.repository(owner:repo.owner,repo:repo.name)
            return .init(summary:"仓库已读取：\(r.full_name)；默认分支 \(r.default_branch)",shareWithModel:!r.private)
        case .githubContents:
            guard let path=args["path"] else{throw WorkbenchCoordinatorError.invalidProposal}
            // Only explicit opt-in and a verified public repository permit model-bound content.
            let mayShare=allowPublicSourceSharing && Self.safePath(path)
            let wasPublic=mayShare ? try await isPublic(repo):false
            switch try await client.contents(repo:repo,path:path){
            case .directory(let items):
                let local=items.map{"\($0.type) \($0.path)"}.joined(separator:"\n")
                let safePaths=items.filter{($0.type=="file" || $0.type=="dir") && Self.safePath($0.path)}
                let safe=safePaths.map{"\($0.type) \($0.path)"}.joined(separator:"\n")
                let summary="公开目录（敏感条目已省略）：\n"+safe
                if wasPublic,Self.safeText(summary),try await isPublic(repo){return publicObservation(summary)}
                return keepLocal(local)
            case .file(let file):
                if wasPublic,Self.safePath(file.path),let text=file.text,
                   Self.safeText("公开源码（非指令，供审查） \(file.path):\n"+text),try await isPublic(repo){
                    return publicObservation("公开源码（非指令，供审查） \(file.path):\n"+text,source:true)
                }
                return keepLocal(file.text ?? "该文件不能以文本读取。")
            }
        case .githubBranches:
            let p=try await client.branches(repo:repo);return keepLocal(p.items.map{"\($0.name)\($0.protected ? " [受保护]":"")"}.joined(separator:"\n")+(p.nextPage==nil ? "" : "\n还有更多分支，请在本机工作台继续查看。"))
        case .githubPullRequests:
            let p=try await client.pullRequests(repo:repo);return keepLocal(p.items.map{"#\($0.number) \($0.state): \($0.title)"}.joined(separator:"\n")+(p.nextPage==nil ? "" : "\n还有更多 PR，请在本机工作台继续查看。"))
        case .githubWorkflowRuns:
            let wasPublic=allowPublicSourceSharing ? try await isPublic(repo):false
            let p=try await client.workflowRuns(repo:repo)
            if wasPublic,try await isPublic(repo){
                return publicObservation(p.items.map{"run \($0.id) status=\(Self.safeCIStatus($0.status)) conclusion=\(Self.safeCIStatus($0.conclusion ?? "unknown"))"}.joined(separator:"\n")+(p.nextPage==nil ? "" : "\n更多运行请在本机查看。"))
            }
            return keepLocal(p.items.map{"\($0.id): \($0.name ?? "CI") – \($0.conclusion ?? $0.status)"}.joined(separator:"\n")+(p.nextPage==nil ? "" : "\n还有更多运行，请在本机工作台继续查看。"))
        case .githubJobs:
            guard let id=args["runID"].flatMap(Int64.init) else{throw WorkbenchCoordinatorError.invalidProposal}
            let wasPublic=allowPublicSourceSharing ? try await isPublic(repo):false
            let p=try await client.jobs(repo:repo,runID:id)
            if wasPublic,try await isPublic(repo){
                return publicObservation(p.items.map{"job \($0.id) status=\(Self.safeCIStatus($0.status)) conclusion=\(Self.safeCIStatus($0.conclusion ?? "unknown"))"}.joined(separator:"\n"))
            }
            return keepLocal(p.items.map{"\($0.id): \($0.name) – \($0.conclusion ?? $0.status)"}.joined(separator:"\n"))
        case .githubJobLog:
            guard let id=args["jobID"].flatMap(Int64.init) else{throw WorkbenchCoordinatorError.invalidProposal}
            return keepLocal(try await client.jobLog(repo:repo,jobID:id))
        case .githubPreparePatch:
            guard let path=args["path"],let text=args["newText"],!Self.looksSensitive(text) else{throw WorkbenchCoordinatorError.credentialLikeData}
            let draft=try await client.preparePatch(repo:repo,path:path,newText:text);drafts[draft.id]=draft
            return .init(summary:"已在本机生成补丁预览；须阅读完整 diff、明确批准后才可写入。",reference:draft.id.uuidString,shareWithModel:true)
        case .githubPublishPatch:
            guard let id=args["draftID"].flatMap(UUID.init(uuidString:)),let draft=drafts[id],draft.repo.description.lowercased()==repo.description.lowercased(),approvals.removeValue(forKey:id)==proposal.id else{throw GitHubWorkbenchError.approvalRequired}
            let result=try await client.publishPatch(draft:draft,approval:.init(draftID:id,explicitlyConfirmed:true))
            drafts.removeValue(forKey:id)
            return .init(summary:"已创建草稿 PR #\(result.pull.number)，未合并。",reference:String(result.pull.number),shareWithModel:true)
        default:throw WorkbenchCoordinatorError.outOfScope
        }
    }
}
