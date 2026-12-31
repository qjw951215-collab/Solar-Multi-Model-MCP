import XCTest
@testable import SolarDialogueCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private actor GitHubMock:GitHubWorkbenchTransport {
    var seen:[URLRequest]=[]
    var logHost="https://job-logs.actions.githubusercontent.com/log?signature=synthetic"
    var failStatus:Int?
    var failMethod:String?
    var pause=false
    var offline=false
    var isPrivate=true
    var customFileText:String?
    var privateAfterFirstCheck=false
    var repositoryChecks=0
    func setPublic(){isPrivate=false}
    func setCustomFile(_ text:String){customFileText=text}
    func flipVisibility(){privateAfterFirstCheck=true;isPrivate=false}
    func setPause(){pause=true}
    func setOffline(){offline=true}
    func requests()->[URLRequest]{seen}
    func setFail(_ status:Int,_ method:String){failStatus=status;failMethod=method}
    func redirect(_ target:String){logHost=target}
    func send(_ r:URLRequest)async throws->(Data,HTTPURLResponse){
        seen.append(r);if offline{throw URLError(.notConnectedToInternet)};if pause{try await Task.sleep(nanoseconds:1_000_000_000)};let p=r.url!.path,m=r.httpMethod ?? "GET"
        var s=200,h=[String:String](),body="{}"
        if m==failMethod,let failStatus{s=failStatus}
        else if p=="/user/repos"{body=#"[{"id":42,"full_name":"test/example","default_branch":"main","private":true}]"#;h["Link"]="<https://api.github.com/user/repos?page=2>; rel=\"next\""}
        else if p=="/repos/test/example"{repositoryChecks+=1;let visible=isPrivate || (privateAfterFirstCheck && repositoryChecks>1);body=#"{"id":42,"full_name":"test/example","default_branch":"main","private":"#+String(visible)+"}"}
        else if p.hasSuffix("/git/ref/heads/main"){body=#"{"object":{"sha":"abc123"}}"#}
        else if p.hasSuffix("/contents") {body=#"[{"name":"readme.md","path":"readme.md","type":"file","sha":"file01"},{"name":".env","path":".env","type":"file","sha":"file02"}]"#}
        else if (p.hasSuffix("/contents/readme.md") || p.hasSuffix("/contents/.env")),m=="GET"{let name=p.hasSuffix("/.env") ? ".env":"readme.md";let value=Data((customFileText ?? "hello\n").utf8).base64EncodedString();let d=try JSONSerialization.data(withJSONObject:["name":name,"path":name,"type":"file","sha":"file01","encoding":"base64","content":value]);body=String(decoding:d,as:UTF8.self)}
        else if p.hasSuffix("/branches"){body=#"[{"name":"main","protected":true}]"#}
        else if p.hasSuffix("/pulls"),m=="GET"{body=#"[{"number":1,"title":"example","state":"open","html_url":"https://github.com/test/example/pull/1"}]"#}
        else if p.hasSuffix("/actions/runs"){body=#"{"workflow_runs":[{"id":9,"name":"CI","status":"completed","conclusion":"success"}]}"#}
        else if p.hasSuffix("/actions/runs/9/jobs"){body=#"{"jobs":[{"id":10,"name":"build","status":"completed","conclusion":"success"}]}"#}
        else if p.hasSuffix("/actions/jobs/10/logs"){s=302;h["Location"]=logHost}
        else if r.url!.host=="job-logs.actions.githubusercontent.com"{body="synthetic test log"}
        else if p.hasSuffix("/git/refs"),m=="POST"{s=201}
        else if p.hasSuffix("/contents/readme.md"),m=="PUT"{s=200}
        else if p.hasSuffix("/pulls"),m=="POST"{s=201;body=#"{"number":2,"title":"approved","state":"open","html_url":"https://github.com/test/example/pull/2"}"#}
        else if p.hasSuffix("/actions/workflows"){body=#"{"workflows":[{"id":88,"name":"CI","path":".github/workflows/ci.yml","state":"active"}]}"#}
        else if p.hasSuffix("/actions/workflows/88/dispatches"){s=204}
        else{s=404}
        return (Data(body.utf8),HTTPURLResponse(url:r.url!,statusCode:s,httpVersion:nil,headerFields:h)!)
    }
}
final class GitHubWorkbenchTests:XCTestCase {
    let sampleToken="github_pat_"+String(repeating:"a",count:40)
    func testReadsAndPaginationAndLogCredentialBoundary() async throws {
        let t=GitHubMock();let c=try GitHubWorkbenchClient(token:sampleToken,transport:t);let id=try GitHubRepoID(owner:"test",name:"example")
        let page=try await c.repositories();XCTAssertEqual(page.nextPage,2);XCTAssertEqual(page.items.first?.full_name,"test/example")
        guard case .directory(let d)=try await c.contents(repo:id) else{return XCTFail("directory")}
        XCTAssertEqual(d.first?.path,"readme.md")
        guard case .file(let f)=try await c.contents(repo:id,path:"readme.md") else{return XCTFail("file")}
        XCTAssertEqual(f.text,"hello\n")
        let b=try await c.branches(repo:id);XCTAssertEqual(b.items.first?.protected,true)
        let p=try await c.pullRequests(repo:id);XCTAssertEqual(p.items.first?.number,1)
        let r=try await c.workflowRuns(repo:id);XCTAssertEqual(r.items.first?.conclusion,"success")
        let j=try await c.jobs(repo:id,runID:9);XCTAssertEqual(j.items.first?.id,10)
        let log=try await c.jobLog(repo:id,jobID:10);XCTAssertEqual(log,"synthetic test log")
        let req=await t.requests();XCTAssertEqual(req.last?.value(forHTTPHeaderField:"Authorization"),nil)
        XCTAssertTrue(req.dropLast().allSatisfy{$0.url?.host=="api.github.com" && $0.httpMethod=="GET"})
    }
    func testPatchRequiresApprovalAndNeverWritesBaseBranch() async throws {
        let t=GitHubMock();let c=try GitHubWorkbenchClient(token:sampleToken,transport:t);let id=try GitHubRepoID(owner:"test",name:"example")
        let draft=try await c.preparePatch(repo:id,path:"readme.md",newText:"hello world\n")
        XCTAssertTrue(draft.diff.contains("-hello"));XCTAssertTrue(draft.diff.contains("+hello world"))
        do{_=try await c.publishPatch(draft:draft,approval:.init(draftID:draft.id,explicitlyConfirmed:false));XCTFail("unapproved write")}catch GitHubWorkbenchError.approvalRequired{}
        let pre=await t.requests();XCTAssertTrue(pre.allSatisfy{$0.httpMethod=="GET"})
        async let one=c.publishPatch(draft:draft,approval:.init(draftID:draft.id,explicitlyConfirmed:true))
        let result=try await one;XCTAssertEqual(result.branch,draft.branch);XCTAssertEqual(result.pull.number,2)
        do{_=try await c.publishPatch(draft:draft,approval:.init(draftID:draft.id,explicitlyConfirmed:true));XCTFail("duplicate")}catch GitHubWorkbenchError.alreadyAttempted{}
        let req=await t.requests();let writes=req.filter{$0.httpMethod != "GET"};XCTAssertEqual(writes.count,3)
        let put=try XCTUnwrap(writes.first{$0.httpMethod=="PUT"});let body=try JSONSerialization.jsonObject(with:XCTUnwrap(put.httpBody)) as? [String:Any];XCTAssertEqual(body?["branch"] as? String,draft.branch)
        let workflow=try await c.workflows(repo:id).items[0];let approval=UUID()
        do{try await c.dispatchWorkflow(repo:id,workflow:workflow,branch:"main",approvalID:approval,explicitApproval:true);XCTFail("main")}catch GitHubWorkbenchError.invalidInput{}
        try await c.dispatchWorkflow(repo:id,workflow:workflow,branch:draft.branch,approvalID:approval,explicitApproval:true)
        do{try await c.dispatchWorkflow(repo:id,workflow:workflow,branch:draft.branch,approvalID:approval,explicitApproval:true);XCTFail("duplicate")}catch GitHubWorkbenchError.alreadyAttempted{}
    }
    func testNon200AndUnsafeRedirectAndPath() async throws {
        let t=GitHubMock();let c=try GitHubWorkbenchClient(token:sampleToken,transport:t);let id=try GitHubRepoID(owner:"test",name:"example")
        await t.redirect("https://evil.example/log")
        do{_=try await c.jobLog(repo:id,jobID:10);XCTFail("redirect")}catch GitHubWorkbenchError.unsafeRedirect{}
        let req=await t.requests();XCTAssertEqual(req.count,1)
        do{_=try await c.contents(repo:id,path:"../secret");XCTFail("path")}catch GitHubWorkbenchError.invalidInput{}
        await t.setFail(403,"GET")
        do{_=try await c.repositories();XCTFail("403")}catch GitHubWorkbenchError.response(403){}
    }
    func testCancellationAndOfflineNeverRetry()async throws{
        let t=GitHubMock();let c=try GitHubWorkbenchClient(token:sampleToken,transport:t)
        await t.setPause()
        let operation=Task{try await c.repositories()}
        try await Task.sleep(nanoseconds:40_000_000);operation.cancel()
        do{_=try await operation.value;XCTFail("cancel")}catch is CancellationError{}
        let seen=await t.requests();XCTAssertEqual(seen.count,1)
        let t2=GitHubMock();await t2.setOffline();let c2=try GitHubWorkbenchClient(token:sampleToken,transport:t2)
        do{_=try await c2.repositories();XCTFail("offline")}catch GitHubWorkbenchError.transport{}
        let offlineRequests=await t2.requests();XCTAssertEqual(offlineRequests.count,1)
    }
    func testAllowListAndPrivateObservationAndDoubleApproval()async throws{
        let t=GitHubMock();let c=try GitHubWorkbenchClient(token:sampleToken,transport:t)
        let a=GitHubWorkbenchExecutor(client:c,allowedRepositories:["test/example"])
        do{_=try await a.execute(.init(tool:.githubRepository,arguments:["repo":"other/private"]));XCTFail("scope")}catch WorkbenchCoordinatorError.outOfScope{}
        let req=await t.requests();XCTAssertTrue(req.isEmpty)
        let file=try await a.execute(.init(tool:.githubContents,arguments:["repo":"test/example","path":"readme.md"]))
        XCTAssertFalse(file.shareWithModel);XCTAssertEqual(file.summary,"hello\n")
        do{_=try await a.publicFileForReview(repo:"test/example",path:"readme.md",explicitConsent:true);XCTFail("private source")}catch GitHubWorkbenchError.unsupported{}
        let draft=try await a.execute(.init(tool:.githubPreparePatch,arguments:["repo":"test/example","path":"readme.md","newText":"approved\n"]))
        let id=try XCTUnwrap(draft.reference.flatMap(UUID.init(uuidString:)))
        let preview=await a.patchDraft(id:id);XCTAssertTrue(preview?.diff.contains("+approved")==true)
        let proposal=WorkbenchToolProposal(tool:.githubPublishPatch,arguments:["repo":"test/example","draftID":id.uuidString])
        do{_=try await a.execute(proposal);XCTFail("unapproved")}catch GitHubWorkbenchError.approvalRequired{}
        try await a.authorizePatch(id:id,proposalID:proposal.id)
        let result=try await a.execute(proposal);XCTAssertTrue(result.summary.contains("PR #2"))
        do{_=try await a.execute(proposal);XCTFail("duplicate")}catch GitHubWorkbenchError.approvalRequired{}
    }
    func testPublicSourceOptInAndPrivateOrSensitiveExcluded()async throws{
        let mock=GitHubMock();await mock.setPublic()
        let client=try GitHubWorkbenchClient(token:sampleToken,transport:mock)
        let noConsent=GitHubWorkbenchExecutor(client:client,allowedRepositories:["test/example"])
        let withConsent=GitHubWorkbenchExecutor(client:client,allowedRepositories:["test/example"],allowPublicSourceSharing:true)
        let read=WorkbenchToolProposal(tool:.githubContents,arguments:["repo":"test/example","path":"readme.md"])
        let local=try await noConsent.execute(read);XCTAssertFalse(local.shareWithModel)
        let source=try await withConsent.execute(read);XCTAssertTrue(source.shareWithModel);XCTAssertTrue(source.containsPublicSource);XCTAssertTrue(source.summary.contains("hello"))
        let directory=try await withConsent.execute(.init(tool:.githubContents,arguments:["repo":"test/example","path":""]))
        XCTAssertTrue(directory.shareWithModel);XCTAssertFalse(directory.summary.contains(".env"));XCTAssertTrue(directory.summary.contains("readme.md"))
        let sensitivePath=try await withConsent.execute(.init(tool:.githubContents,arguments:["repo":"test/example","path":".env"]))
        XCTAssertFalse(sensitivePath.shareWithModel)
        await mock.setCustomFile("password = \"synthetic-secret-example\"")
        let sensitive=try await withConsent.execute(read);XCTAssertFalse(sensitive.shareWithModel)
        await mock.setCustomFile(String(repeating:"a",count:31*1024))
        let oversized=try await withConsent.execute(read);XCTAssertFalse(oversized.shareWithModel)
        let secretMock=GitHubMock();let secretClient=try GitHubWorkbenchClient(token:sampleToken,transport:secretMock)
        let secretAdapter=GitHubWorkbenchExecutor(client:secretClient,allowedRepositories:["test/example"],allowPublicSourceSharing:true)
        let privateResult=try await secretAdapter.execute(read);XCTAssertFalse(privateResult.shareWithModel)
        let flipMock=GitHubMock();await flipMock.flipVisibility()
        let flipClient=try GitHubWorkbenchClient(token:sampleToken,transport:flipMock)
        let flipAdapter=GitHubWorkbenchExecutor(client:flipClient,allowedRepositories:["test/example"],allowPublicSourceSharing:true)
        let changed=try await flipAdapter.execute(read);XCTAssertFalse(changed.shareWithModel)
    }
    func testPublicCIOnlyMinimalStatusNotLogs()async throws{
        let mock=GitHubMock();await mock.setPublic()
        let client=try GitHubWorkbenchClient(token:sampleToken,transport:mock)
        let a=GitHubWorkbenchExecutor(client:client,allowedRepositories:["test/example"],allowPublicSourceSharing:true)
        let runs=try await a.execute(.init(tool:.githubWorkflowRuns,arguments:["repo":"test/example"]))
        XCTAssertTrue(runs.shareWithModel);XCTAssertEqual(runs.summary,"run 9 status=completed conclusion=success")
        let jobs=try await a.execute(.init(tool:.githubJobs,arguments:["repo":"test/example","runID":"9"]))
        XCTAssertTrue(jobs.shareWithModel);XCTAssertEqual(jobs.summary,"job 10 status=completed conclusion=success")
        let logs=try await a.execute(.init(tool:.githubJobLog,arguments:["repo":"test/example","jobID":"10"]))
        XCTAssertFalse(logs.shareWithModel)
    }
    func testLocalToolContract(){
        XCTAssertEqual(GitHubWorkbenchTool.parse("/github runs test/example"),.workflowRuns("test","example"))
        XCTAssertNil(GitHubWorkbenchTool.parse("/github merge test/example"))
    }
}
