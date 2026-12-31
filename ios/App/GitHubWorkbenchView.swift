import SwiftUI

enum GitHubWorkbenchEntry:Equatable,Sendable {
    case repositories,development,build
    var title:String{switch self{case .repositories:return "GitHub 仓库";case .development:return "代码开发";case .build:return "构建任务"}}
    var defaultTab:String{switch self{case .repositories:return "分支";case .development:return "代码";case .build:return "CI"}}
}

struct GitHubWorkbenchView:View {
    @Environment(\.dismiss) private var dismiss
    @State private var token=""
    @State private var connected=false
    @State private var client:GitHubWorkbenchClient?
    @State private var repos:[GitHubRepository]=[]
    @State private var repo:GitHubRepository?
    @State private var ownerName=""
    @State private var repositoryName=""
    @State private var directory=""
    @State private var entries:[GitHubContent]=[]
    @State private var file:GitHubContent?
    @State private var editText=""
    @State private var draft:GitHubPatchDraft?
    @State private var reviewedDraftID:UUID?
    @State private var patchResult:GitHubPublishedPatch?
    @State private var branches:[GitHubBranch]=[]
    @State private var pulls:[GitHubPull]=[]
    @State private var runs:[GitHubRun]=[]
    @State private var selectedRun:GitHubRun?
    @State private var jobs:[GitHubJob]=[]
    @State private var logText:String?
    @State private var logJobID:Int64?
    @State private var loadedTabs=Set<String>()
    @State private var pages=[String:Int]()
    @State private var previewText:String?
    @State private var previewTitle=""
    @State private var showPreview=false
    @State private var workflows:[GitHubWorkflow]=[]
    @State private var selectedWorkflow:GitHubWorkflow?
    @State private var tab="代码"
    @State private var nextPage:Int?
    @State private var message=""
    @State private var busy=false
    @State private var task:Task<Void,Never>?
    @State private var confirmPublish=false
    @State private var confirmWorkflow=false
    var entry:GitHubWorkbenchEntry = .repositories
    var initialTool:GitHubWorkbenchTool?=nil
    @State private var visible=false
    var body:some View {
        NavigationStack {
            Form {
                Section("GitHub 官方连接") {
                    if connected {
                        Label("访问令牌已保存在本机钥匙串",systemImage:"checkmark.shield")
                        Button("断开连接",role:.destructive){disconnect()}
                    } else {
                        SecureField("Fine-grained personal access token",text:$token).textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button("连接并读取仓库"){connect()}.disabled(token.isEmpty || busy)
                        Link("在 GitHub 创建细粒度令牌",destination:URL(string:"https://github.com/settings/personal-access-tokens/new")!)
                        Text("在 GitHub 仅授权需要的仓库。读取权限建议 Metadata、Contents、Pull requests、Actions；写入补丁与 PR 才需 Contents、Pull requests 的写权限。触发工作流另需 Actions 写权限。").font(.footnote).foregroundStyle(.secondary)
                    }
                    Text("令牌仅发送至 api.github.com。文件、日志与补丁留在本机，不自动发送给任何模型。默认只读；写入及工作流须单独确认。").font(.footnote).foregroundStyle(.secondary)
                }
                if connected {
                    Section(entry == .repositories ? "仓库" : "选择要操作的仓库") {
                        if repo==nil && entry != .repositories {Text(entry == .development ? "选择仓库后打开源码与补丁工具。" : "选择仓库后打开构建运行、任务与日志。").font(.footnote).foregroundStyle(.secondary)}
                        TextField("所有者",text:$ownerName).textInputAutocapitalization(.never).autocorrectionDisabled()
                        TextField("仓库名",text:$repositoryName).textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button("打开指定仓库"){loadRepo(ownerName,repositoryName)}.disabled(ownerName.isEmpty || repositoryName.isEmpty || busy)
                        Button("刷新仓库列表"){loadRepos(1)}.disabled(busy)
                        ForEach(repos){r in Button {select(r)} label:{HStack{Text(r.full_name);Spacer();if r.private{Image(systemName:"lock")}}}.disabled(busy)}
                        if nextPage != nil,repo==nil {Button("更多仓库"){if let p=nextPage{loadRepos(p)}}.disabled(busy)}
                    }
                    if let repo,let id=repo.repoID {
                        Section(repo.full_name) {
                            Picker("查看",selection:$tab){ForEach(["代码","分支","PR","CI"],id:\.self){Text($0)}}.pickerStyle(.segmented).disabled(busy).onChange(of:tab){_,_ in loadTab(id,1)}
                            switch tab {
                            case "代码": codeSection(id)
                            case "分支": ForEach(branches){branch in HStack{Text(branch.name);Spacer();if branch.protected{Image(systemName:"lock")}}}
                            case "PR": ForEach(pulls){pr in VStack(alignment:.leading){Text("#\(pr.number) "+pr.title);Text(pr.state).font(.caption).foregroundStyle(.secondary)}}
                            default: ciSection(id)
                            }
                            if tab != "代码",let page=nextPage{Button("更多"){loadTab(id,page)}.disabled(busy)}
                            if tab != "代码"{Button("刷新当前列表"){loadedTabs.remove(tabKey);loadTab(id,1)}.disabled(busy)}
                        }
                    }
                }
                if busy{Section{ProgressView();Button("取消请求"){task?.cancel()}}}
                if !message.isEmpty{Section{Text(message).foregroundStyle(.secondary).textSelection(.enabled)}}
            }
            .navigationTitle(entry.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){task?.cancel();dismiss()}}}
            .task{loadSavedCredential()}
            .onDisappear{visible=false;task?.cancel()}
            .sheet(isPresented:$showPreview){NavigationStack{ScrollView{Text(previewText ?? "").font(.system(.caption,design:.monospaced)).textSelection(.enabled).frame(maxWidth:.infinity,alignment:.leading).padding()}.navigationTitle(previewTitle).navigationBarTitleDisplayMode(.inline).toolbar{ToolbarItem(placement:.confirmationAction){Button("完成"){showPreview=false;previewText=nil}}}}}
            .confirmationDialog("确认创建新分支、提交并创建草稿 PR",isPresented:$confirmPublish,titleVisibility:.visible){
                Button("批准发布本次补丁"){publish()}
                Button("取消",role:.cancel){}
            } message:{Text("不会修改主分支、发布版本或自动合并。GitHub 仓库已有的推送或 PR 工作流可能自动运行并产生费用。")}
            .confirmationDialog("确认运行 GitHub 工作流",isPresented:$confirmWorkflow,titleVisibility:.visible){
                Button("批准本次运行"){dispatch()}
                Button("取消",role:.cancel){}
            }message:{Text("请在 GitHub 检查工作流内容，运行可能使用额度、部署服务或造成外部变更。仅在已创建的 XT 分支执行。")}
        }
    }
    @ViewBuilder private func codeSection(_ id:GitHubRepoID)->some View {
        if let file {
            Text(file.path).font(.caption)
            Button("返回目录"){self.file=nil;draft=nil;editText=""}
            if let text=file.text {
                Button("查看完整源码（本机）"){preview(text,"源码")}
                TextEditor(text:$editText).font(.system(.caption,design:.monospaced)).frame(minHeight:140).autocorrectionDisabled().textInputAutocapitalization(.never)
                Button("生成本地补丁预览"){prepare(id,file.path)}.disabled(busy || editText==text)
                if let draft {
                    Button("查看完整补丁 diff"){preview(draft.diff,"补丁 diff");reviewedDraftID=draft.id}
                    Text("新分支："+draft.branch).font(.caption)
                    Button("批准写入并创建草稿 PR"){confirmPublish=true}.disabled(busy || draft.proposedText != editText || reviewedDraftID != draft.id)
                }
                if let patchResult{Text("已创建草稿 PR #\(patchResult.pull.number)\n"+patchResult.branch).font(.caption).textSelection(.enabled)}
            }else{Text("此文件不支持文本预览。").foregroundStyle(.secondary)}
        }else {
            Text(directory.isEmpty ? "/" : directory).font(.caption)
            if !directory.isEmpty{Button("上一级"){loadDirectory(id,directory.split(separator:"/").dropLast().joined(separator:"/"))}.disabled(busy)}
            ForEach(entries){entry in Button{loadDirectory(id,entry.path)}label:{Label(entry.name,systemImage:entry.type=="dir" ? "folder":"doc")}.disabled(busy)}
        }
    }
    @ViewBuilder private func ciSection(_ id:GitHubRepoID)->some View {
        if let selectedRun {
            Button("返回运行列表"){self.selectedRun=nil;jobs=[];logText=nil;logJobID=nil;loadTab(id,1)}
            Text(selectedRun.name ?? "运行")
            ForEach(jobs){job in Button{loadLog(id,job.id)}label:{VStack(alignment:.leading){Text(job.name);Text(job.conclusion ?? job.status).font(.caption)}}.disabled(busy)}
            if let logText{Button("查看完整已取得日志"){preview(logText,"CI 日志")}}
            if let job=logJobID,let run=selectedRun,let url=URL(string:"https://github.com/\(id.description)/actions/runs/\(run.id)/job/\(job)"){Link("在 GitHub 查看原始完整日志",destination:url)}
        }else {
            ForEach(runs){run in Button{loadJobs(id,run,1)}label:{VStack(alignment:.leading){Text(run.name ?? "#\(run.id)");Text(run.conclusion ?? run.status).font(.caption)}}.disabled(busy)}
        }
        if patchResult != nil {
            Button("查看可运行工作流"){if let client{start{let result=try await client.workflows(repo:id).items;try Task.checkCancellation();guard visible else{return};self.workflows=result}}}.disabled(busy)
            ForEach(workflows){workflow in Button{selectedWorkflow=workflow;confirmWorkflow=true}label:{Label(workflow.name,systemImage:"play.circle")}.disabled(busy || workflow.state != "active")}
        }
    }
    @MainActor private func start(_ action:@escaping @MainActor () async throws -> Void) {
        guard !busy else{return};busy=true;message=""
        task=Task {
            defer{busy=false}
            do{try Task.checkCancellation();try await action()}
            catch is CancellationError{if visible{message="已取消；如涉及写入，请先检查 GitHub 上的结果。"}}
            catch{if visible && !Task.isCancelled{message=error.localizedDescription}}
        }
    }
    @MainActor private func loadSavedCredential(){
        visible=true
        guard client==nil,!busy else{return}
        start{
            let value=try await Task.detached(priority:.userInitiated){try GitHubWorkbenchCredentials.load()}.value
            try Task.checkCancellation()
            guard visible else{return}
            if !value.isEmpty{
                let loaded=try GitHubWorkbenchClient(token:value);client=loaded;connected=true
                try await applyInitial(loaded)
            }
        }
    }
    @MainActor private func connect(){
        do {
            let proposed=try GitHubWorkbenchClient(token:token);let value=token;token=""
            start{
                let data=try await proposed.repositories()
                try Task.checkCancellation()
                try await Task.detached(priority:.userInitiated){try GitHubWorkbenchCredentials.save(value)}.value
                try Task.checkCancellation();guard visible else{return}
                self.client=proposed;connected=true;repos=data.items;nextPage=data.nextPage
                try await applyInitial(proposed,listAlreadyLoaded:true)
            }
        }catch{message=error.localizedDescription}
    }
    @MainActor private func disconnect(){
        guard !busy else{return}
        start{
            try await Task.detached(priority:.userInitiated){try GitHubWorkbenchCredentials.clear()}.value
            try Task.checkCancellation();guard visible else{return}
            client=nil;connected=false;repo=nil;repos=[];entries=[];file=nil;editText="";draft=nil;patchResult=nil;branches=[];pulls=[];runs=[];jobs=[];logText=nil;logJobID=nil;workflows=[];token="";loadedTabs=[];pages=[:]
        }
    }
    @MainActor private func applyInitial(_ client:GitHubWorkbenchClient,listAlreadyLoaded:Bool=false)async throws{
        tab=entry.defaultTab
        switch initialTool{
        case nil,.repositories?:
            if !listAlreadyLoaded{
                let data=try await client.repositories()
                try Task.checkCancellation();guard visible else{return}
                repos=data.items;nextPage=data.nextPage
            }
            return
        case let .repository(o,r)?:tab="代码";try await openInitial(client,o,r)
        case let .branches(o,r)?:tab="分支";try await openInitial(client,o,r)
        case let .pullRequests(o,r)?:tab="PR";try await openInitial(client,o,r)
        case let .workflowRuns(o,r)?:tab="CI";try await openInitial(client,o,r)
        }
    }
    @MainActor private func openInitial(_ client:GitHubWorkbenchClient,_ owner:String,_ name:String)async throws{
        let r=try await client.repository(owner:owner,repo:name)
        try Task.checkCancellation();guard visible else{return}
        resetRepo(r);if let id=r.repoID{try await fetchTab(client,id,1)}
    }
    @MainActor private func loadRepos(_ page:Int){
        guard let client else{return};start{let result=try await client.repositories(page:page);try Task.checkCancellation();guard visible else{return};if page==1{repo=nil;repos=result.items}else{repos+=result.items};nextPage=result.nextPage}
    }
    @MainActor private func resetRepo(_ r:GitHubRepository){
        repo=r;ownerName=r.repoID?.owner ?? "";repositoryName=r.repoID?.name ?? "";directory="";entries=[];file=nil;editText="";draft=nil;patchResult=nil;branches=[];pulls=[];runs=[];jobs=[];selectedRun=nil;logText=nil;logJobID=nil;workflows=[];nextPage=nil;loadedTabs=[];pages=[:]
    }
    @MainActor private func select(_ r:GitHubRepository){tab=entry.defaultTab;resetRepo(r);if let id=r.repoID{loadTab(id,1)}}
    @MainActor private func loadRepo(_ owner:String,_ name:String){
        guard let client else{return};start{let r=try await client.repository(owner:owner,repo:name);try Task.checkCancellation();guard visible else{return};tab=entry.defaultTab;resetRepo(r);if let id=r.repoID{try await fetchTab(client,id,1)}}
    }
    @MainActor private func loadDirectory(_ id:GitHubRepoID,_ path:String){
        guard let client else{return};start{try await fetchContents(client,id,path)}
    }
    @MainActor private func fetchContents(_ client:GitHubWorkbenchClient,_ id:GitHubRepoID,_ path:String)async throws{
        let result=try await client.contents(repo:id,path:path);try Task.checkCancellation();guard visible else{return};switch result{case .directory(let data):directory=path;entries=data;file=nil;draft=nil;editText="";case .file(let data):file=data;draft=nil;editText=data.text ?? ""}
    }
    private var tabKey:String{tab=="CI" ? "CI/"+(selectedRun?.id.description ?? "runs"):tab}
    @MainActor private func loadTab(_ id:GitHubRepoID,_ page:Int){
        guard let client else{return}
        if page==1,loadedTabs.contains(tabKey){nextPage=pages[tabKey];return}
        start{try await fetchTab(client,id,page)}
    }
    @MainActor private func fetchTab(_ client:GitHubWorkbenchClient,_ id:GitHubRepoID,_ page:Int)async throws{
        nextPage=nil;let key=tabKey
        switch tab {
        case "代码":try await fetchContents(client,id,directory)
        case "分支":let p=try await client.branches(repo:id,page:page);try Task.checkCancellation();guard visible else{return};branches=page==1 ? p.items:branches+p.items;nextPage=p.nextPage
        case "PR":let p=try await client.pullRequests(repo:id,page:page);try Task.checkCancellation();guard visible else{return};pulls=page==1 ? p.items:pulls+p.items;nextPage=p.nextPage
        default:if let selectedRun{let p=try await client.jobs(repo:id,runID:selectedRun.id,page:page);try Task.checkCancellation();guard visible else{return};jobs=page==1 ? p.items:jobs+p.items;nextPage=p.nextPage}else{let p=try await client.workflowRuns(repo:id,page:page);try Task.checkCancellation();guard visible else{return};runs=page==1 ? p.items:runs+p.items;nextPage=p.nextPage}
        }
        try Task.checkCancellation();guard visible else{return};loadedTabs.insert(key);pages[key]=nextPage
    }
    @MainActor private func loadJobs(_ id:GitHubRepoID,_ run:GitHubRun,_ page:Int){guard let client else{return};selectedRun=run;logText=nil;logJobID=nil;start{try await fetchTab(client,id,page)}}
    @MainActor private func loadLog(_ id:GitHubRepoID,_ job:Int64){guard let client else{return};logJobID=job;start{let result=try await client.jobLog(repo:id,jobID:job);try Task.checkCancellation();guard visible else{return};logText=result}}
    @MainActor private func prepare(_ id:GitHubRepoID,_ path:String){guard let client else{return};let proposed=editText;reviewedDraftID=nil;start{let result=try await client.preparePatch(repo:id,path:path,newText:proposed);try Task.checkCancellation();guard visible else{return};draft=result}}
    @MainActor private func publish(){guard let client,let draft,draft.proposedText==editText,reviewedDraftID==draft.id else{return};start{let result=try await client.publishPatch(draft:draft,approval:.init(draftID:draft.id,explicitlyConfirmed:true));try Task.checkCancellation();guard visible else{return};patchResult=result;self.draft=nil}}
    @MainActor private func preview(_ value:String,_ title:String){previewText=value;previewTitle=title;showPreview=true}
    @MainActor private func dispatch(){guard let client,let id=repo?.repoID,let workflow=selectedWorkflow,let branch=patchResult?.branch else{return};selectedWorkflow=nil;let approval=UUID();start{try await client.dispatchWorkflow(repo:id,workflow:workflow,branch:branch,approvalID:approval,explicitApproval:true);try Task.checkCancellation();guard visible else{return};message="已提交工作流运行请求，请查看 CI 状态。"}}
}
