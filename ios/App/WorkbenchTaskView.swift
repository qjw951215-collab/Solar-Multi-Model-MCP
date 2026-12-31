import SwiftUI

/// Main-actor callbacks own native browser UI and the local GitHub draft
/// preview/approval capability. A model never receives these callbacks.
@MainActor struct WorkbenchTaskServices {
    let executor:any WorkbenchToolExecutor
    let approvalPreview:@MainActor (WorkbenchToolProposal) async throws -> String
    let authorize:@MainActor (WorkbenchToolProposal) async throws -> Void
    init(executor:any WorkbenchToolExecutor,
         approvalPreview:@escaping @MainActor (WorkbenchToolProposal) async throws -> String,
         authorize:@escaping @MainActor (WorkbenchToolProposal) async throws -> Void) {
        self.executor=executor;self.approvalPreview=approvalPreview;self.authorize=authorize
    }
}

@MainActor private final class WorkbenchTaskPresentation:ObservableObject {
    @Published private(set) var state=WorkbenchTaskState()
    @Published private(set) var starting=false
    @Published private(set) var approvalText=""
    @Published private(set) var approvalReadyID:UUID?
    @Published private(set) var statusMessage=""
    @Published private(set) var boundRoute=""
    private var coordinator:WorkbenchCoordinator?
    private var services:WorkbenchTaskServices?
    private var driver:Task<Void,Never>?
    private var poller:Task<Void,Never>?
    private var previewTask:Task<Void,Never>?
    private var generation=UUID()
    private var previewID:UUID?
    private var driverActive=false
    private let recentStore:WorkbenchRecentTaskStore
    private var recentID:UUID?
    private var recentKind=WorkbenchRecentTaskKind.other
    private var recentStartedAt=Date()
    private var recentSequence:UInt64=0
    private var lastRecentPhase:WorkbenchRecentTaskPhase?
    init(recentStore:WorkbenchRecentTaskStore = .shared){self.recentStore=recentStore}
    private func recordRecent(_ phase:WorkbenchRecentTaskPhase){
        guard let id=recentID,lastRecentPhase != phase else{return}
        recentSequence += 1;lastRecentPhase=phase
        let store=recentStore,kind=recentKind,startedAt=recentStartedAt,sequence=recentSequence,updatedAt=Date()
        // Persist only this non-sensitive summary off MainActor. Independent
        // of the cancelled driver so stopping cannot drop the final event.
        Task{try? await store.record(id:id,kind:kind,phase:phase,startedAt:startedAt,updatedAt:updatedAt,sequence:sequence)}
    }
    var active:Bool {starting || [.ready,.planning,.awaitingApproval,.executing,.paused,.handoff].contains(state.phase)}
    func start(task:String,scope:WorkbenchScope,routeLabel:String,
               makeModel:@escaping @MainActor () async throws -> any WorkbenchModel,
               makeTools:@escaping @MainActor (WorkbenchScope) async throws -> WorkbenchTaskServices) {
        guard !active else{return}
        generation=UUID();let run=generation
        recentID=run;recentKind=WorkbenchRecentTaskKind(scope:scope);recentStartedAt=Date();recentSequence=0;lastRecentPhase=nil
        recordRecent(.starting)
        coordinator=nil;services=nil
        starting=true;driverActive=true;state=WorkbenchTaskState();boundRoute=routeLabel;statusMessage=""
        approvalText="";approvalReadyID=nil;previewID=nil
        driver=Task{[weak self] in
            guard let self else{return}
            do {
                let model=try await makeModel()
                try Task.checkCancellation()
                guard generation==run else{return}
                let tools=try await makeTools(scope)
                try Task.checkCancellation()
                guard generation==run else{return}
                let engine=WorkbenchCoordinator(model:model,executor:tools.executor)
                try await engine.start(task:task,scope:scope,consent:true)
                guard generation==run else{await engine.cancel();return}
                coordinator=engine;services=tools;starting=false;recordRecent(.ready)
                startPolling(engine,run:run)
                await engine.runUntilPause()
                await refresh(engine,run:run)
                finishDriver(run:run)
            } catch {
                guard generation==run else{return}
                starting=false;driverActive=false;statusMessage="无法开始工作台任务，请核实当前连接、仓库授权，以及浏览器中是否已经明确授权 AI 读取公开页面。未自动重试。"
                recordRecent(.failed);poller?.cancel();poller=nil
            }
        }
    }
    private func startPolling(_ engine:WorkbenchCoordinator,run:UUID) {
        poller?.cancel()
        poller=Task{[weak self] in
            while !Task.isCancelled {
                guard let self,self.generation==run else{return}
                await self.refresh(engine,run:run)
                if !self.driverActive || [.completed,.cancelled,.failed].contains(self.state.phase) {return}
                try? await Task.sleep(nanoseconds:250_000_000)
            }
        }
    }
    private func finishDriver(run:UUID){
        guard generation==run else{return}
        driverActive=false;poller?.cancel();poller=nil
    }
    private func refresh(_ engine:WorkbenchCoordinator,run:UUID) async {
        let snapshot=await engine.state()
        guard generation==run else{return}
        if state != snapshot {state=snapshot}
        if let phase=WorkbenchRecentTaskPhase(snapshot.phase){recordRecent(phase)}
        if snapshot.phase == .awaitingApproval,let p=snapshot.proposal {
            if previewID != p.id {loadPreview(p,run:run)}
        } else if previewID != nil {
            previewTask?.cancel();previewTask=nil;previewID=nil;approvalReadyID=nil;approvalText=""
        }
    }
    private func loadPreview(_ proposal:WorkbenchToolProposal,run:UUID) {
        previewTask?.cancel();previewID=proposal.id;approvalReadyID=nil;approvalText="正在核实待批准操作…"
        let tools=services
        previewTask=Task{[weak self] in
            guard let self,let tools else{return}
            do {
                // Every risky navigation/click/fill and patch uses a live
                // verified controller preview, never a model-supplied URL or ID.
                let text=try await tools.approvalPreview(proposal)
                try Task.checkCancellation()
                guard generation==run,previewID==proposal.id,
                      !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return}
                approvalText=text;approvalReadyID=proposal.id
            }catch {
                guard generation==run,previewID==proposal.id else{return}
                approvalReadyID=nil;approvalText="无法核实完整操作内容。不能批准，请拒绝或取消。"
            }
        }
    }
    func approve(_ id:UUID) {
        guard state.phase == .awaitingApproval,state.proposal?.id==id,approvalReadyID==id,
              let engine=coordinator,let tools=services,let proposal=state.proposal else{return}
        approvalReadyID=nil
        let run=generation;driverActive=true;startPolling(engine,run:run)
        driver=Task{[weak self] in
            guard let self else{return}
            do {
                // A GitHub draft requires its exact proposal UUID approval
                // after the complete diff is visible; browser uses live target.
                try await tools.authorize(proposal)
                try Task.checkCancellation()
                guard generation==run else{return}
                await engine.approve(proposalID:id)
                await refresh(engine,run:run)
                await engine.runUntilPause()
                await refresh(engine,run:run)
                finishDriver(run:run)
            }catch {
                guard generation==run else{return}
                finishDriver(run:run);statusMessage="本地批准未成功。该工具没有自动重试；请拒绝或取消。"
            }
        }
    }
    func reject(_ id:UUID) {
        guard state.phase == .awaitingApproval,state.proposal?.id==id,let engine=coordinator else{return}
        approvalReadyID=nil;previewTask?.cancel()
        let run=generation
        Task {await engine.reject(proposalID:id);await refresh(engine,run:run)}
    }
    func resume() {
        guard state.phase == .paused,let engine=coordinator else{return}
        let run=generation;driverActive=true;startPolling(engine,run:run)
        driver=Task{await engine.resume(consent:true);await engine.runUntilPause();await refresh(engine,run:run);finishDriver(run:run)}
    }
    func resumePublicExcerpt(_ excerpt:String) {
        guard state.phase == .handoff,state.allowsPublicExcerpt,let engine=coordinator else{return}
        let run=generation;driverActive=true;startPolling(engine,run:run)
        driver=Task {
            do{
                try await engine.resumeWithPublicExcerpt(excerpt,consent:true)
                await engine.runUntilPause();await refresh(engine,run:run);finishDriver(run:run)
            }catch{
                guard generation==run else{return}
                finishDriver(run:run);statusMessage="这段内容不能继续发送，或当前不是可恢复的本地结果。任务未重发。"
            }
        }
    }
    func stop() {
        guard active else{return}
        generation=UUID();let run=generation
        starting=false;driverActive=false;driver?.cancel();poller?.cancel();previewTask?.cancel()
        driver=nil;poller=nil;previewTask=nil;approvalReadyID=nil;previewID=nil;approvalText=""
        let engine=coordinator
        // Immediate local UI feedback; the actor invalidates late replies
        // and cancels actual adapter tasks, without pretending server rollback.
        state.phase = .cancelled;state.proposal=nil;recordRecent(.cancelled)
        state.message="已停止等待。服务端已提交操作的结果可能仍未知，不会自动重试。"
        if let engine {Task{await engine.cancel();await refresh(engine,run:run)}}
    }
    func reset() {
        guard ![.planning,.executing,.awaitingApproval,.ready,.paused].contains(state.phase),!starting else{return}
        if state.phase == .handoff {recordRecent(.cancelled);if let coordinator{Task{await coordinator.cancel()}}}
        recentID=nil;lastRecentPhase=nil
        generation=UUID();driver?.cancel();poller?.cancel();previewTask?.cancel();driver=nil;poller=nil;previewTask=nil
        coordinator=nil;services=nil;driverActive=false;state=WorkbenchTaskState();approvalText="";approvalReadyID=nil;previewID=nil;statusMessage=""
    }
}

@MainActor struct WorkbenchTaskView: View {
    let routeLabel:String
    let makeModel:@MainActor () async throws -> any WorkbenchModel
    let makeTools:@MainActor (WorkbenchScope) async throws -> WorkbenchTaskServices
    var browserSurface:(() -> AnyView)? = nil
    var browserRelease:(() -> Void)? = nil
    init(routeLabel:String,makeModel:@escaping @MainActor () async throws -> any WorkbenchModel,
         makeTools:@escaping @MainActor (WorkbenchScope) async throws -> WorkbenchTaskServices,
         browserSurface:(() -> AnyView)?=nil,browserRelease:(() -> Void)?=nil,
         recentStore:WorkbenchRecentTaskStore = .shared) {
        self.routeLabel=routeLabel;self.makeModel=makeModel;self.makeTools=makeTools
        self.browserSurface=browserSurface;self.browserRelease=browserRelease
        _presentation=StateObject(wrappedValue:WorkbenchTaskPresentation(recentStore:recentStore))
    }
    @StateObject private var presentation:WorkbenchTaskPresentation
    @Environment(\.scenePhase) private var scenePhase
    @State private var task=""
    @State private var hosts=""
    @State private var repos=""
    @State private var browserRead=false
    @State private var browserWrite=false
    @State private var publicBrowserShare=false
    @State private var showBrowserSurface=false
    @State private var githubRead=false
    @State private var githubWrite=false
    @State private var publicSourceShare=false
    @State private var consent=false
    private enum InputField:Hashable {case task,hosts,repositories}
    @FocusState private var inputFocus:InputField?
    @State private var reviewedID:UUID?
    @State private var publicExcerpt=""
    @State private var publicConsent=false
    private var scope:WorkbenchScope? {
        let hostList=split(hosts),repoList=split(repos)
        let validHost=hostList.allSatisfy{
            $0.range(of:"^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$",options:.regularExpression) != nil &&
            !$0.contains("..") && $0.contains(".")
        }
        let validRepo=repoList.allSatisfy{$0.range(of:"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$",options:.regularExpression) != nil}
        guard (!browserRead || (validHost && !hostList.isEmpty)),(!githubRead || (validRepo && !repoList.isEmpty)),
              browserRead || githubRead else{return nil}
        var tools=Set<WorkbenchTool>()
        if browserRead {tools.formUnion([.browserNavigate,.browserRead])}
        if browserRead && browserWrite {tools.formUnion([.browserClick,.browserFill])}
        if githubRead {tools.formUnion([.githubRepository,.githubContents,.githubBranches,.githubPullRequests,.githubWorkflowRuns,.githubJobs,.githubJobLog])}
        if githubRead && githubWrite {tools.formUnion([.githubPreparePatch,.githubPublishPatch])}
        return WorkbenchScope(hosts:browserRead ? Set(hostList):[],repositories:githubRead ? Set(repoList):[],tools:tools,sharePublicRepositorySource:githubRead && publicSourceShare, sharePublicBrowserContent:browserRead && publicBrowserShare)
    }
    private func split(_ text:String)->[String] {
        text.split{ $0.isWhitespace || $0=="," || $0=="，" }.map(String.init)
    }
    var body:some View {
        VStack(spacing:0) {
            // Keep the page in a visible, stable native region, independent of
            // Form's lazy row lifecycle and setup-to-progress changes.
            if showBrowserSurface,let surface=browserSurface {browserPanel(surface)}
            Form {
                Section("当前模型连接") {
                    LabeledContent("本次任务",value:presentation.boundRoute.isEmpty ? routeLabel:presentation.boundRoute)
                    Text("仅使用当前选定的 MCP 或 API 接入。切换连接或离开工作台会停止本次任务；不把上下文转给新供应商。")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if presentation.state.phase == .idle && !presentation.starting {setup;setupConfirm}
                else {progress}
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .navigationTitle("对话工作台")
        .toolbar{
            ToolbarItemGroup(placement:.keyboard){
                Spacer()
                Button("完成输入"){inputFocus=nil}.accessibilityIdentifier("workbench-keyboard-done")
            }
        }
        .onDisappear{presentation.stop();releaseBrowser()}
        .onChange(of:scenePhase){_,phase in
            if phase == .background {presentation.stop();releaseBrowser();browserRead=false;publicBrowserShare=false}
        }
        .onChange(of:routeLabel){_,_ in presentation.stop();releaseBrowser();browserRead=false;publicBrowserShare=false}
        .onChange(of:browserRead){_,enabled in
            if enabled {showBrowserSurface=browserSurface != nil}
            else {releaseBrowser()}
        }
        .onChange(of:presentation.state.proposal?.id){_,_ in reviewedID=nil}
        .onChange(of:presentation.state.phase){_,phase in
            if phase != .handoff {publicExcerpt="";publicConsent=false}
        }
    }
    @ViewBuilder private var setup:some View {
        Section("任务要求") {
            TextEditor(text:$task).frame(minHeight:125)
                .focused($inputFocus,equals:.task)
                .accessibilityIdentifier("workbench-task-input")
            Text("请用自然语言描述目标。不要输入密码、API 密钥、私人内容或验证码。")
                .font(.footnote).foregroundStyle(.secondary)
        }
        Section("本次授权范围") {
            Toggle("浏览公开网页",isOn:$browserRead).accessibilityIdentifier("workbench-browser-read")
            if browserRead {
                TextField("允许的域名，例如 example.com",text:$hosts).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($inputFocus,equals:.hosts)
                    .accessibilityIdentifier("workbench-hosts")
                Toggle("允许提出点击／填写请求",isOn:$browserWrite)
                Toggle("允许将授权域名的公开非敏感网页内容发给当前模型",isOn:$publicBrowserShare)
                    .accessibilityIdentifier("workbench-public-browser-consent")
                Text("默认关闭。仅公开网页中已核实的可见文字、非敏感目标编号；不发送登录后页面、密码或私人数据。")
                    .font(.footnote).foregroundStyle(.secondary)
                Text("只作用于列出的准确域名；每次打开新网页、点击和填写都需要确认。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Toggle("读取 GitHub 仓库及构建状态",isOn:$githubRead).accessibilityIdentifier("workbench-github-read")
            if githubRead {
                TextField("允许的仓库：owner/repository",text:$repos).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($inputFocus,equals:.repositories)
                    .accessibilityIdentifier("workbench-repos")
                Toggle("允许提出修改草稿／发布补丁",isOn:$githubWrite).accessibilityIdentifier("workbench-github-write")
                Toggle("允许将授权仓库的公开非敏感源码发给当前模型",isOn:$publicSourceShare)
                    .accessibilityIdentifier("workbench-public-source-consent")
                Text("此项默认关闭。仅公开仓库中已核实不含敏感内容的源码；私有仓库、密钥与日志不会自动上传。")
                    .font(.footnote).foregroundStyle(.secondary)
                Text("仅限列出的仓库。发布必须逐次审核完整差异并批准。不会执行任意命令或自动部署。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Text("多个目标用空格或逗号分隔。")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }
    @ViewBuilder private var setupConfirm:some View {
        Section("确认发送") {
            Toggle("同意将本次非敏感任务发送至上方模型",isOn:$consent)
                .accessibilityIdentifier("workbench-consent")
            Text("模型可以提出工具操作，但不能自己授予权限。网页、源码与日志仅当不可信数据；默认不发送私有工具结果。可能产生已配置模型的费用。")
                .font(.footnote).foregroundStyle(.secondary)
            Button("开始任务") {
                guard let scope,consent else{return}
                showBrowserSurface=browserRead && browserSurface != nil
                presentation.start(task:task,scope:scope,routeLabel:routeLabel,makeModel:makeModel,makeTools:makeTools)
                consent=false
            }
            .disabled(task.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || scope == nil || !consent)
            .accessibilityIdentifier("workbench-start")
        }
        if !presentation.statusMessage.isEmpty {Section{Text(presentation.statusMessage).foregroundStyle(.orange)}}
    }
    @ViewBuilder private var progress:some View {
        Section("任务进度") {
            LabeledContent("状态",value:phaseLabel)
                .accessibilityIdentifier("workbench-phase")
            if [.planning,.executing,.ready].contains(presentation.state.phase)||presentation.starting {ProgressView()}
            LabeledContent("已提交模型规划请求",value:"\(presentation.state.modelCalls)")
            if !presentation.statusMessage.isEmpty {Text(presentation.statusMessage).foregroundStyle(.orange)}
            if !presentation.state.task.isEmpty {Text(presentation.state.task).font(.subheadline)}
        }
        if let p=presentation.state.proposal {
            Section(presentation.state.phase == .awaitingApproval ? "需要人工确认":"正在执行的提案") {
                Text(toolLabel(p.tool)).font(.headline)
                ForEach(p.arguments.keys.sorted(),id:\.self){key in
                    VStack(alignment:.leading,spacing:4) {
                        Text(key).font(.caption).foregroundStyle(.secondary)
                        // Source/diff display is provided by the verified local
                        // preview for publish, not a model's text.
                        if key=="newText" {Text("本地修改草稿；发布时必须审核完整差异").font(.subheadline)}
                        else {Text(p.arguments[key] ?? "").font(.subheadline).textSelection(.enabled)}
                    }
                }
                if presentation.state.phase == .awaitingApproval {
                    ScrollView {Text(presentation.approvalText).font(.system(.footnote,design:p.tool == .githubPublishPatch ? .monospaced:.default))
                        .frame(maxWidth:.infinity,alignment:.leading).textSelection(.enabled)}
                        .frame(minHeight:120,maxHeight:420)
                        .accessibilityIdentifier("workbench-approval-preview")
                    if presentation.approvalReadyID==p.id {
                        Toggle(p.tool == .githubPublishPatch ? "我已核阅全部差异，批准此次发布":"我已核实目标与内容，批准此次操作",
                               isOn:Binding(get:{reviewedID==p.id},set:{reviewedID=$0 ? p.id:nil}))
                            .accessibilityIdentifier("workbench-review-confirmed")
                    }
                    Button("批准此操作") {if reviewedID==p.id{presentation.approve(p.id);reviewedID=nil}}
                        .disabled(reviewedID != p.id || presentation.approvalReadyID != p.id)
                        .accessibilityIdentifier("workbench-approve")
                    Button("拒绝并停止",role:.destructive){presentation.reject(p.id)}
                        .accessibilityIdentifier("workbench-reject")
                }
            }
        }
        if !presentation.state.observations.isEmpty {
            Section("实际工具结果（本机）") {
                ForEach(presentation.state.observations.indices,id:\.self){index in
                    let observation=presentation.state.observations[index]
                    VStack(alignment:.leading,spacing:4){
                        Text("步骤 \(index+1)").font(.caption).foregroundStyle(.secondary)
                        if observation.summary.count>800 {
                            DisclosureGroup("查看完整工具结果") {Text(observation.summary).font(.footnote).textSelection(.enabled)}
                        } else {Text(observation.summary).textSelection(.enabled)}
                        if !observation.shareWithModel {Label("仅本机显示",systemImage:"lock").font(.caption)}
                    }
                }
            }
        }
        if !presentation.state.message.isEmpty {
            Section(presentation.state.phase == .completed ? "模型总结（不代表实际执行证明）":"任务提示") {
                Text(presentation.state.message).textSelection(.enabled)
            }
        }
        if presentation.state.phase == .paused {
            Section {
                Button("确认继续执行"){presentation.resume()}
                    .accessibilityIdentifier("workbench-resume")
                Text("交互检查防止循环，不限制模型思考或总次数；不会重发已完成的操作。")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        if presentation.state.phase == .handoff && presentation.state.allowsPublicExcerpt {
            Section("人工接管") {
                Text("若必须审查公开源码或网页片段，请自行选取并粘贴需要的公开内容。不要发送私人内容、密钥或账号。")
                    .font(.footnote).foregroundStyle(.secondary)
                TextEditor(text:$publicExcerpt).frame(minHeight:90).accessibilityIdentifier("workbench-public-excerpt")
                Toggle("确认片段公开、无敏感内容，并同意发送",isOn:$publicConsent)
                Button("仅发送此公开片段并继续"){
                    guard publicConsent else{return}
                    let excerpt=publicExcerpt;publicConsent=false;publicExcerpt=""
                    presentation.resumePublicExcerpt(excerpt)
                }.disabled(!publicConsent || publicExcerpt.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
                    .accessibilityIdentifier("workbench-send-excerpt")
            }
        }
        Section {
            if presentation.active {
                Button("取消任务",role:.destructive){presentation.stop();releaseBrowser()}.accessibilityIdentifier("workbench-cancel")
            }
            if [.completed,.failed,.cancelled,.handoff].contains(presentation.state.phase) {
                Button("新任务"){presentation.reset();releaseBrowser();browserRead=false;publicBrowserShare=false;consent=false;reviewedID=nil}
                    .accessibilityIdentifier("workbench-new")
            }
        }
    }
    @ViewBuilder private func browserPanel(_ surface:() -> AnyView)->some View {
        VStack(alignment:.leading,spacing:4) {
            surface().frame(height:230).clipped().allowsHitTesting(!presentation.active)
                .accessibilityIdentifier("workbench-browser-surface")
            if presentation.state.phase == .idle && !presentation.starting {
                Text("在浏览器中明确授权 AI 读取公开页面后再开始任务。未授权时不会自动浏览。")
                    .font(.footnote).foregroundStyle(.secondary)
            } else {
                Button("接管浏览器（停止自动任务）"){presentation.stop()}
                    .disabled(!presentation.active)
                    .accessibilityIdentifier("workbench-browser-takeover")
                Button("关闭浏览器并停止任务",role:.destructive){presentation.stop();releaseBrowser()}
                    .accessibilityIdentifier("workbench-browser-stop")
            }
        }.padding(.horizontal,12)
    }
    private func releaseBrowser(){
        guard showBrowserSurface else{return}
        showBrowserSurface=false;browserRelease?()
    }
    private var phaseLabel:String {
        if presentation.starting{return "正在建立任务"}
        switch presentation.state.phase {
        case .idle:return "未开始"
        case .ready:return "准备下一步"
        case .planning:return "模型规划中"
        case .awaitingApproval:return "等待你的批准"
        case .executing:return "工具执行中"
        case .paused:return "等待继续确认"
        case .completed:return "完成"
        case .handoff:return "等待人工接管"
        case .cancelled:return "已取消"
        case .failed:return "未完成（不自动重试）"
        }
    }
    private func toolLabel(_ tool:WorkbenchTool)->String {
        switch tool {
        case .browserNavigate:return "打开网页"
        case .browserRead:return "读取可见网页"
        case .browserClick:return "点击网页元素"
        case .browserFill:return "填写网页内容"
        case .githubRepository:return "读取仓库信息"
        case .githubContents:return "查看仓库文件"
        case .githubBranches:return "查看分支"
        case .githubPullRequests:return "查看合并请求"
        case .githubWorkflowRuns:return "查看构建工作流"
        case .githubJobs:return "查看构建任务"
        case .githubJobLog:return "查看构建日志"
        case .githubPreparePatch:return "创建本地修改草稿"
        case .githubPublishPatch:return "发布已审核补丁"
        }
    }
}

#if DEBUG
private actor WorkbenchTaskFixtureModel:WorkbenchModel {
    private var step=0
    func plan(_ request:String) async throws -> String {
        step += 1
        switch step {
        case 1:return #"{"kind":"tool","tool":"githubPreparePatch","arguments":{"repo":"fixture/repo","path":"README.md","newText":"Fixture change"}}"#
        case 2:return #"{"kind":"tool","tool":"githubPublishPatch","arguments":{"repo":"fixture/repo","draftID":"fixture-draft"}}"#
        default:return #"{"kind":"finish","message":"Fixture model summary"}"#
        }
    }
}
private actor WorkbenchTaskFixtureExecutor:WorkbenchToolExecutor {
    private var approved=Set<UUID>()
    func authorize(_ proposal:WorkbenchToolProposal) {approved.insert(proposal.id)}
    func execute(_ proposal:WorkbenchToolProposal) async throws -> WorkbenchToolObservation {
        switch proposal.tool {
        case .githubPreparePatch:return .init(summary:"Fixture local draft created",reference:"fixture-draft",shareWithModel:true)
        case .githubPublishPatch:
            guard approved.remove(proposal.id) != nil else{throw WorkbenchCoordinatorError.invalidTransition}
            return .init(summary:"Fixture patch applied (mock only)",shareWithModel:true)
        default:throw WorkbenchCoordinatorError.outOfScope
        }
    }
}
extension WorkbenchTaskView {
    /// Root debug launch fixture: no Keychain, external network or paid model.
    static func fixture()->WorkbenchTaskView {
        .init(routeLabel:"模拟 API · fixture-model",makeModel:{WorkbenchTaskFixtureModel()},makeTools:{_ in
            let executor=WorkbenchTaskFixtureExecutor()
            return WorkbenchTaskServices(executor:executor,approvalPreview:{p in
                guard p.tool == .githubPublishPatch else{throw WorkbenchCoordinatorError.invalidProposal}
                return "--- README.md\n+++ README.md\n-Old line\n+Fixture change"
            },authorize:{p in await executor.authorize(p)})
        },recentStore:WorkbenchRecentTaskStore(directory:FileManager.default.temporaryDirectory.appendingPathComponent("XTWorkbenchFixture-"+UUID().uuidString,isDirectory:true)))
    }
}
#endif
