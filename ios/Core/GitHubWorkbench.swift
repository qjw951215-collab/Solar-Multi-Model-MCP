import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

enum GitHubWorkbenchError: Error, LocalizedError {
    case invalidInput, credential, transport, response(Int), malformed, unsupported, unsafeRedirect, staleDraft, approvalRequired, alreadyAttempted
    var errorDescription: String? {
        switch self {
        case .invalidInput: return "GitHub 输入无效。"
        case .credential: return "GitHub 访问令牌不可用。"
        case .transport: return "GitHub 网络请求失败；如涉及写入，请先检查远端结果，不要重复提交。"
        case .response(let status): return "GitHub 请求失败（HTTP \(status)）。请检查权限、限额、路径或分支。"
        case .malformed: return "GitHub 返回格式无法读取。"
        case .unsupported: return "当前工作台仅支持安全的文本文件及指定操作。"
        case .unsafeRedirect: return "GitHub 返回不受信任的重定向，已停止。"
        case .staleDraft: return "仓库或文件已变化，请重新预览。"
        case .approvalRequired: return "须先预览并明确批准本次操作。"
        case .alreadyAttempted: return "本次操作已尝试，请检查 GitHub 上的结果。"
        }
    }
}
struct GitHubRepoID: Hashable, Sendable {
    let owner: String
    let name: String
    init(owner: String, name: String) throws {
        let safe = "^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$"
        guard owner.range(of:safe, options:.regularExpression) != nil, name.range(of:safe,options:.regularExpression) != nil else { throw GitHubWorkbenchError.invalidInput }
        self.owner=owner;self.name=name
    }
    var description:String { "\(owner)/\(name)" }
}
struct GitHubRepository: Decodable, Identifiable, Sendable {
    let id:Int64;let full_name:String;let default_branch:String;let `private`:Bool
    var repoID:GitHubRepoID? { let a=full_name.split(separator:"/");guard a.count==2 else{return nil};return try? GitHubRepoID(owner:String(a[0]),name:String(a[1])) }
}
struct GitHubContent: Decodable, Identifiable, Sendable {
    let name:String;let path:String;let type:String;let sha:String
    let size:Int?;let text:String?
    var id:String { path }
    private enum CodingKeys:String,CodingKey {case name,path,type,sha,size,content,encoding}
    init(from decoder:Decoder)throws{
        let c=try decoder.container(keyedBy:CodingKeys.self)
        name=try c.decode(String.self,forKey:.name);path=try c.decode(String.self,forKey:.path)
        type=try c.decode(String.self,forKey:.type);sha=try c.decode(String.self,forKey:.sha)
        size=try c.decodeIfPresent(Int.self,forKey:.size)
        if type=="file",try c.decodeIfPresent(String.self,forKey:.encoding)=="base64",
           let content=try c.decodeIfPresent(String.self,forKey:.content),content.utf8.count<=1_450_000,
           let data=Data(base64Encoded:content.filter{ !$0.isWhitespace }),data.count<=1_000_000 {
            text=String(data:data,encoding:.utf8)
        } else {text=nil}
    }
}
enum GitHubContents:Sendable { case directory([GitHubContent]),file(GitHubContent) }
struct GitHubBranch: Decodable, Identifiable,Sendable {let name:String;let protected:Bool;var id:String{name}}
struct GitHubPull: Decodable, Identifiable,Sendable {let number:Int;let title:String;let state:String;let html_url:String;var id:Int{number}}
struct GitHubRun: Decodable,Identifiable,Sendable {let id:Int64;let name:String?;let status:String;let conclusion:String?;let head_branch:String?}
struct GitHubJob: Decodable,Identifiable,Sendable {let id:Int64;let name:String;let status:String;let conclusion:String?}
struct GitHubWorkflow:Decodable,Identifiable,Sendable {let id:Int64;let name:String;let path:String;let state:String}
struct GitHubPage<T:Sendable>:Sendable {let items:[T];let nextPage:Int?}
private struct GitHubRuns:Decodable {let workflow_runs:[GitHubRun]}
private struct GitHubJobs:Decodable {let jobs:[GitHubJob]}
private struct GitHubWorkflows:Decodable {let workflows:[GitHubWorkflow]}
private struct GitHubRef:Decodable {struct Object:Decodable{let sha:String};let object:Object}
struct GitHubPatchDraft:Identifiable,Sendable {
    let id:UUID;let repo:GitHubRepoID;let baseBranch:String;let baseCommit:String;let branch:String
    let path:String;let originalSHA:String;let originalText:String;let proposedText:String
    let diff:String
    init(id:UUID,repo:GitHubRepoID,baseBranch:String,baseCommit:String,branch:String,path:String,originalSHA:String,originalText:String,proposedText:String){
        self.id=id;self.repo=repo;self.baseBranch=baseBranch;self.baseCommit=baseCommit;self.branch=branch
        self.path=path;self.originalSHA=originalSHA;self.originalText=originalText;self.proposedText=proposedText
        let old=originalText.components(separatedBy:"\n");let new=proposedText.components(separatedBy:"\n")
        var prefix=0; while prefix<min(old.count,new.count),old[prefix]==new[prefix]{prefix+=1}
        var suffix=0;while suffix<min(old.count-prefix,new.count-prefix),old[old.count-1-suffix]==new[new.count-1-suffix]{suffix+=1}
        let oldEnd=old.count-suffix,newEnd=new.count-suffix
        diff=(["--- a/\(path)","+++ b/\(path)","@@ -\(prefix+1),\(oldEnd-prefix) +\(prefix+1),\(newEnd-prefix) @@"] + old[prefix..<oldEnd].map{"-"+$0} + new[prefix..<newEnd].map{"+"+$0}).joined(separator:"\n")
    }
}
struct GitHubWriteApproval:Sendable {let draftID:UUID;let explicitlyConfirmed:Bool}
struct GitHubPublishedPatch:Sendable {let branch:String;let pull:GitHubPull}
protocol GitHubWorkbenchTransport:Sendable {func send(_ request:URLRequest) async throws -> (Data,HTTPURLResponse)}
final class GitHubNoRedirect:NSObject,URLSessionTaskDelegate,@unchecked Sendable {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){completionHandler(nil)}
}
final class GitHubURLTransport:GitHubWorkbenchTransport,@unchecked Sendable {
    private let session:URLSession
    init(){
        let c=URLSessionConfiguration.ephemeral;c.urlCache=nil;c.httpCookieStorage=nil;c.urlCredentialStorage=nil
        c.httpShouldSetCookies=false;c.requestCachePolicy = .reloadIgnoringLocalCacheData
        session=URLSession(configuration:c,delegate:GitHubNoRedirect(),delegateQueue:nil)
    }
    func send(_ request:URLRequest) async throws ->(Data,HTTPURLResponse) {
        #if canImport(Darwin)
        let (bytes,response)=try await session.bytes(for:request)
        guard let response=response as? HTTPURLResponse else{throw GitHubWorkbenchError.malformed}
        let limit=8_000_000
        guard response.expectedContentLength <= Int64(limit) else{throw GitHubWorkbenchError.unsupported}
        var data=Data();if response.expectedContentLength>0{data.reserveCapacity(Int(response.expectedContentLength))}
        for try await byte in bytes {
            if data.count>=limit{throw GitHubWorkbenchError.unsupported}
            data.append(byte)
            if data.count%4096==0{try Task.checkCancellation()}
        }
        return (data,response)
        #else
        let (data,response)=try await session.data(for:request)
        guard let response=response as? HTTPURLResponse else {throw GitHubWorkbenchError.malformed}
        guard data.count<=8_000_000 else{throw GitHubWorkbenchError.unsupported}
        return (data,response)
        #endif
    }
}
actor GitHubWorkbenchClient {
    private let token:String
    private let transport:any GitHubWorkbenchTransport
    private var attempted=Set<UUID>()
    private var issuedDrafts=[UUID:GitHubPatchDraft]()
    private var publishedBranches=Set<String>()
    init(token:String,transport:any GitHubWorkbenchTransport=GitHubURLTransport()) throws {
        guard token.hasPrefix("github_pat_"),token.count>=30,token.utf8.count<=512,token.utf8.allSatisfy({(48...57).contains($0)||(65...90).contains($0)||(97...122).contains($0)||$0==95}) else{throw GitHubWorkbenchError.credential}
        self.token=token;self.transport=transport
    }
    private func request(_ segments:[String],query:[URLQueryItem]=[],method:String="GET",body:[String:Any]?=nil,accept:String="application/vnd.github+json",status:Set<Int>=[200]) async throws ->(Data,HTTPURLResponse) {
        try Task.checkCancellation()
        var c=URLComponents();c.scheme="https";c.host="api.github.com";c.path="/"+segments.joined(separator:"/");c.queryItems=query.isEmpty ? nil:query
        guard let u=c.url else{throw GitHubWorkbenchError.invalidInput}
        var req=URLRequest(url:u);req.httpMethod=method;req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization");req.setValue(accept,forHTTPHeaderField:"Accept");req.setValue("2022-11-28",forHTTPHeaderField:"X-GitHub-Api-Version");req.setValue("XT-GitHub-Workbench",forHTTPHeaderField:"User-Agent")
        if let body {req.httpBody=try JSONSerialization.data(withJSONObject:body);req.setValue("application/json",forHTTPHeaderField:"Content-Type")}
        let result:(Data,HTTPURLResponse); do {result=try await transport.send(req)} catch is CancellationError {throw CancellationError()} catch let error as GitHubWorkbenchError {throw error} catch {try Task.checkCancellation();throw GitHubWorkbenchError.transport}
        try Task.checkCancellation()
        guard status.contains(result.1.statusCode) else{throw GitHubWorkbenchError.response(result.1.statusCode)}
        return result
    }
    private func decode<T:Decodable>(_ type:T.Type,_ data:Data)throws->T {do{return try JSONDecoder().decode(type,from:data)}catch{throw GitHubWorkbenchError.malformed}}
    private func path(_ repo:GitHubRepoID,_ rest:[String]=[])->[String]{["repos",repo.owner,repo.name]+rest}
    private func validatedPath(_ value:String,allowEmpty:Bool=false)throws->[String] {
        if allowEmpty && value.isEmpty{return []}
        let list=value.split(separator:"/",omittingEmptySubsequences:false).map(String.init)
        guard value.utf8.count<=1024,list.allSatisfy({!$0.isEmpty && $0 != "." && $0 != ".." && !$0.contains("\\") && !$0.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)})}) else{throw GitHubWorkbenchError.invalidInput}
        return list
    }
    private func pagination(_ page:Int)throws->[URLQueryItem]{guard page>0 else{throw GitHubWorkbenchError.invalidInput};return [.init(name:"per_page",value:"50"),.init(name:"page",value:String(page))]}
    private func next(_ r:HTTPURLResponse,_ page:Int)->Int? {r.value(forHTTPHeaderField:"Link")?.contains("rel=\"next\"")==true && page<Int.max ? page+1:nil}
    func repository(owner:String,repo:String) async throws->GitHubRepository{
        let id=try GitHubRepoID(owner:owner,name:repo);return try decode(GitHubRepository.self,(await request(path(id))).0)
    }
    func repositories(page:Int=1)async throws->GitHubPage<GitHubRepository>{
        let (d,r)=try await request(["user","repos"],query:try pagination(page)+[.init(name:"sort",value:"updated")])
        return .init(items:try decode([GitHubRepository].self,d),nextPage:next(r,page))
    }
    func contents(repo:GitHubRepoID,path value:String="",ref:String?=nil)async throws->GitHubContents {
        let parts=try validatedPath(value,allowEmpty:true);let (d,_)=try await request(path(repo,["contents"]+parts),query:ref.map{[.init(name:"ref",value:$0)]} ?? [])
        if let array=try? JSONDecoder().decode([GitHubContent].self,from:d){return .directory(array)}
        return .file(try decode(GitHubContent.self,d))
    }
    func branches(repo:GitHubRepoID,page:Int=1)async throws->GitHubPage<GitHubBranch>{
        let (d,r)=try await request(path(repo,["branches"]),query:try pagination(page));return .init(items:try decode([GitHubBranch].self,d),nextPage:next(r,page))
    }
    func pullRequests(repo:GitHubRepoID,page:Int=1)async throws->GitHubPage<GitHubPull>{
        let(d,r)=try await request(path(repo,["pulls"]),query:try pagination(page)+[.init(name:"state",value:"all")]);return .init(items:try decode([GitHubPull].self,d),nextPage:next(r,page))
    }
    func workflowRuns(repo:GitHubRepoID,page:Int=1)async throws->GitHubPage<GitHubRun>{
        let(d,r)=try await request(path(repo,["actions","runs"]),query:try pagination(page));return .init(items:try decode(GitHubRuns.self,d).workflow_runs,nextPage:next(r,page))
    }
    func jobs(repo:GitHubRepoID,runID:Int64,page:Int=1)async throws->GitHubPage<GitHubJob>{
        guard runID>0 else{throw GitHubWorkbenchError.invalidInput};let(d,r)=try await request(path(repo,["actions","runs",String(runID),"jobs"]),query:try pagination(page));return .init(items:try decode(GitHubJobs.self,d).jobs,nextPage:next(r,page))
    }
    func workflows(repo:GitHubRepoID,page:Int=1)async throws->GitHubPage<GitHubWorkflow>{
        let(d,r)=try await request(path(repo,["actions","workflows"]),query:try pagination(page));return .init(items:try decode(GitHubWorkflows.self,d).workflows,nextPage:next(r,page))
    }
    func jobLog(repo:GitHubRepoID,jobID:Int64)async throws->String {
        guard jobID>0 else{throw GitHubWorkbenchError.invalidInput}
        var(data,r)=try await request(path(repo,["actions","jobs",String(jobID),"logs"]),status:[200,302])
        if r.statusCode==302 {
            guard let location=r.value(forHTTPHeaderField:"Location"),let url=URL(string:location),let host=url.host?.lowercased(),url.scheme=="https",url.user==nil,url.password==nil,url.port==nil || url.port==443,
                  host.hasSuffix(".githubusercontent.com") || host.hasSuffix(".blob.core.windows.net") || host.hasSuffix(".actions.githubusercontent.com") else{throw GitHubWorkbenchError.unsafeRedirect}
            var req=URLRequest(url:url);req.httpMethod="GET";(data,r)=try await transport.send(req);try Task.checkCancellation()
            guard r.statusCode==200 else{throw GitHubWorkbenchError.response(r.statusCode)}
        }
        guard data.count<=2_000_000,let result=String(data:data,encoding:.utf8) else{throw GitHubWorkbenchError.unsupported}
        return result
    }
    private func branchCommit(_ repo:GitHubRepoID,_ branch:String)async throws->String {
        let parts=try validatedPath(branch);return try decode(GitHubRef.self,(await request(path(repo,["git","ref","heads"]+parts))).0).object.sha
    }
    func preparePatch(repo:GitHubRepoID,path value:String,newText:String)async throws->GitHubPatchDraft{
        _=try validatedPath(value)
        guard !value.lowercased().hasPrefix(".github/"),!value.lowercased().contains(".env"),!value.lowercased().hasSuffix(".pem"),!value.lowercased().hasSuffix(".key"),newText.utf8.count<=1_000_000 else{throw GitHubWorkbenchError.unsupported}
        let repository=try await self.repository(owner:repo.owner,repo:repo.name)
        let commit=try await branchCommit(repo,repository.default_branch)
        guard case .file(let f)=try await contents(repo:repo,path:value,ref:commit),let original=f.text,original != newText else{throw GitHubWorkbenchError.unsupported}
        let id=UUID();let draft=GitHubPatchDraft(id:id,repo:repo,baseBranch:repository.default_branch,baseCommit:commit,branch:"xt-workbench/"+id.uuidString.lowercased(),path:value,originalSHA:f.sha,originalText:original,proposedText:newText);issuedDrafts[id]=draft;return draft
    }
    func publishPatch(draft:GitHubPatchDraft,approval:GitHubWriteApproval)async throws->GitHubPublishedPatch {
        guard approval.explicitlyConfirmed,approval.draftID==draft.id else{throw GitHubWorkbenchError.approvalRequired}
        guard !attempted.contains(draft.id) else{throw GitHubWorkbenchError.alreadyAttempted}
        guard let local=issuedDrafts[draft.id],local.repo==draft.repo,local.path==draft.path,local.proposedText==draft.proposedText,local.originalText==draft.originalText,local.originalSHA==draft.originalSHA,local.baseBranch==draft.baseBranch,local.baseCommit==draft.baseCommit,local.branch==draft.branch,draft.branch=="xt-workbench/"+draft.id.uuidString.lowercased(),draft.baseBranch != draft.branch else{throw GitHubWorkbenchError.invalidInput}
        attempted.insert(draft.id)
        let repo=draft.repo
        guard try await branchCommit(repo,draft.baseBranch)==draft.baseCommit,
              case .file(let current)=try await contents(repo:repo,path:draft.path,ref:draft.baseCommit),current.sha==draft.originalSHA,current.text==draft.originalText else{throw GitHubWorkbenchError.staleDraft}
        // A uniquely named new branch is created once. A failure or cancellation after dispatch
        // is intentionally not retried; inspect GitHub for any partial branch/PR.
        _=try await request(path(repo,["git","refs"]),method:"POST",body:["ref":"refs/heads/"+draft.branch,"sha":draft.baseCommit],status:[201])
        _=try await request(path(repo,["contents"]+(try validatedPath(draft.path))),method:"PUT",body:["message":"XT reviewed patch: "+draft.path,"content":Data(draft.proposedText.utf8).base64EncodedString(),"sha":draft.originalSHA,"branch":draft.branch],status:[200,201])
        let (d,_)=try await request(path(repo,["pulls"]),method:"POST",body:["title":"XT reviewed patch: "+draft.path,"head":draft.branch,"base":draft.baseBranch,"draft":true,"body":"Prepared locally and explicitly approved in XT. Review before merging."],status:[201])
        let pull=try decode(GitHubPull.self,d);publishedBranches.insert(repo.description+"/"+draft.branch);return .init(branch:draft.branch,pull:pull)
    }
    // Workflow dispatch is a separate explicit action and only for a reviewed XT branch.
    func dispatchWorkflow(repo:GitHubRepoID,workflow:GitHubWorkflow,branch:String,approvalID:UUID,explicitApproval:Bool)async throws{
        guard explicitApproval else{throw GitHubWorkbenchError.approvalRequired}
        guard publishedBranches.contains(repo.description+"/"+branch),branch.hasPrefix("xt-workbench/"),UUID(uuidString:String(branch.dropFirst(13))) != nil,workflow.id>0,workflow.state=="active" else{throw GitHubWorkbenchError.invalidInput}
        guard !attempted.contains(approvalID) else{throw GitHubWorkbenchError.alreadyAttempted}
        attempted.insert(approvalID)
        _=try await request(path(repo,["actions","workflows",String(workflow.id),"dispatches"]),method:"POST",body:["ref":branch],status:[200,204])
    }
}

/// Explicit, local-only user commands. No model receives credentials, files, logs or tool results.
/// UI dispatch only; unsupported phrasing remains ordinary dialogue.
enum GitHubWorkbenchTool: Equatable, Sendable {
    case repositories,repository(String,String),branches(String,String),pullRequests(String,String),workflowRuns(String,String)
    static func parse(_ text:String)->Self? {
        let input=text.trimmingCharacters(in:.whitespacesAndNewlines)
        if input=="GitHub 仓库" || input=="/github repos"{return .repositories}
        let parts=input.split(separator:" ").map(String.init)
        guard parts.count==3,parts[0].lowercased()=="/github" else{return nil}
        let pair=parts[2].split(separator:"/").map(String.init)
        guard pair.count==2,(try? GitHubRepoID(owner:pair[0],name:pair[1])) != nil else{return nil}
        switch parts[1].lowercased(){case "repo":return .repository(pair[0],pair[1]);case "branches":return .branches(pair[0],pair[1]);case "prs":return .pullRequests(pair[0],pair[1]);case "runs":return .workflowRuns(pair[0],pair[1]);default:return nil}
    }
}
