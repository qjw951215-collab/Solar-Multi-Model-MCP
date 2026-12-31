import SwiftUI
import LocalAuthentication

/// An instance is scoped to one picker sheet. Only nonsecret rows/catalog
/// reach SwiftUI. Both catalog and activation verify the original saved
/// profile is unchanged, so a stale picker cannot reuse a key for a new URL.
private actor DirectModelSwitchWorker {
    private var original:[UUID:DirectAPIProfile]=[:]
    private var catalogs:[UUID:[DirectAPIModel]]=[:]
    #if DEBUG
    private var fixture:DirectAPIProfiles?=DirectModelSwitchFixture.enabled ? DirectModelSwitchFixture.profiles:nil
    #endif
    private func load()throws->DirectAPIProfiles {
        #if DEBUG
        if let fixture{return fixture}
        #endif
        return try DirectAPICredentials.load()
    }
    private func save(_ value:DirectAPIProfiles)throws{
        #if DEBUG
        if fixture != nil{fixture=value;return}
        #endif
        try DirectAPICredentials.save(value)
    }
    func rows()throws->[DirectAPIProfileRow] {
        let value=try load()
        original.removeAll()
        for profile in value.profiles{original[profile.id]=profile}
        catalogs.removeAll()
        return value.profiles.map{DirectAPIProfileRow($0,selected:value.selectedID)}
    }
    private func verifiedProfile(_ id:UUID,in value:DirectAPIProfiles)throws->DirectAPIProfile {
        guard let profile=value.profiles.first(where:{$0.id==id}),profile==original[id] else {
            throw DirectAPIModelSwitch.Failure.profileChanged
        }
        return profile
    }
    func discover(_ id:UUID)async throws->[DirectAPIModel] {
        let profile=try verifiedProfile(id,in:load())
        catalogs[id]=nil
        let found:[DirectAPIModel]
        #if DEBUG
        if fixture != nil{found=DirectModelSwitchFixture.catalog(id)}
        else{found=try await DirectAPIClient.discover(base:profile.credential.baseURL.absoluteString,
            key:profile.credential.key,wireProtocol:profile.credential.wireProtocol)}
        #else
        found=try await DirectAPIClient.discover(base:profile.credential.baseURL.absoluteString,
            key:profile.credential.key,wireProtocol:profile.credential.wireProtocol)
        #endif
        try Task.checkCancellation()
        _=try verifiedProfile(id,in:load())
        let ordered=found.sorted{$0.id.localizedStandardCompare($1.id) == .orderedAscending}
        catalogs[id]=ordered
        return ordered
    }
    func activate(_ id:UUID,choice:DirectAPIModelSwitch.Choice)throws->DirectAPISelection {
        let latest=try load()
        _=try verifiedProfile(id,in:latest)
        let result=try DirectAPIModelSwitch.apply(to:latest,profileID:id,choice:choice,catalog:catalogs[id])
        if result.changed{try save(result.profiles)}
        return result.selection
    }
}

/// One-tap access to saved model/profile choices, with explicit opt-in for
/// directory lookup. The sheet doesn't issue inference or reveal API keys.
struct DirectAPIModelSwitchView:View {
    @ObservedObject var model:DialogueModel
    @Environment(\.dismiss) private var dismiss
    @State private var worker=DirectModelSwitchWorker()
    @State private var profiles:[DirectAPIProfileRow]=[]
    @State private var profileID:UUID?
    @State private var catalog:[DirectAPIModel]=[]
    @State private var filtered:[DirectAPIModel]=[]
    @State private var search=""
    @State private var modelID=""
    @State private var manual=false
    @State private var images=false
    @State private var maximum=""
    @State private var busy=false
    @State private var failure:String?
    private var profile:DirectAPIProfileRow?{profiles.first{$0.id==profileID}}
    private var chosen:DirectAPIModel?{manual ? nil:catalog.first{$0.id==modelID}}
    private var publishedMaximum:Int?{chosen?.maxTokens.flatMap{$0>0 ? $0:nil}}
    private var canApply:Bool {
        guard let profile,!busy,DirectAPICredential.validModelID(modelID),
              manual || chosen != nil else{return false}
        return profile.wire != .anthropic || publishedMaximum != nil || (Int(maximum).map{$0>0} ?? false)
    }

    var body:some View {
        NavigationStack {
            Form {
                Section("当前模型"){
                    Text(model.serviceLabel).font(.body.weight(.medium)).accessibilityIdentifier("solar.direct.quick.current")
                    Text("切换 XT 当前 API 模型，下一次 Siri 调用也使用此连接。切换本身不会调用模型。").font(.caption).foregroundStyle(.secondary)
                }
                Section("已保存的 API 供应商"){
                    if profiles.isEmpty{Text(busy ? "正在读取…" : "还没有 API 供应商，请在连接设置中添加。").foregroundStyle(.secondary)}
                    ForEach(profiles){row in
                        Button{
                            chooseProfile(row.id)
                        }label:{
                            HStack{
                                VStack(alignment:.leading,spacing:4){
                                    Text(row.name).foregroundStyle(.primary)
                                    Text(row.model).foregroundStyle(.secondary).font(.caption).lineLimit(2)
                                }
                                Spacer()
                                if profileID==row.id{Image(systemName:"checkmark.circle.fill")}
                            }
                        }.accessibilityIdentifier("solar.direct.quick.profile."+row.id.uuidString)
                    }
                }
                if let profile{
                    Section("快速启用"){
                        Button("启用已保存模型： "+profile.model){apply(.saved)}
                            .accessibilityIdentifier("solar.direct.quick.saved")
                        Button{
                            let id=profile.id
                            run{
                                try await authenticate()
                                let found=try await worker.discover(id)
                                guard profileID==id else{return}
                                catalog=found;filtered=found;search="";manual=false;clearModel()
                            }
                        }label:{Label("读取该供应商模型列表",systemImage:"arrow.clockwise")}
                        .accessibilityIdentifier("solar.direct.quick.discover")
                        Text("目录只代表供应商提供的模型列表，不验证实际推理、余额或权限。").font(.caption).foregroundStyle(.secondary)
                    }
                    if !catalog.isEmpty && !manual {
                        Section("模型目录（\(catalog.count)）"){
                            TextField("搜索模型",text:$search).accessibilityIdentifier("solar.direct.quick.search")
                            if filtered.isEmpty {Text("没有匹配的模型").foregroundStyle(.secondary)}
                            ForEach(filtered){entry in
                                Button{
                                    modelID=entry.id;images=false;maximum=entry.maxTokens.flatMap{$0>0 ? String($0):nil} ?? ""
                                }label:{
                                    HStack{
                                        Text(entry.id).foregroundStyle(.primary)
                                        Spacer()
                                        if modelID==entry.id{Image(systemName:"checkmark.circle.fill")}
                                    }
                                }.accessibilityIdentifier("solar.direct.quick.model."+entry.id)
                            }
                        }
                    }
                    Section {
                        Toggle("手动输入模型 ID",isOn:$manual)
                            .accessibilityIdentifier("solar.direct.quick.manualToggle")
                            .onChange(of:manual){_,_ in clearModel()}
                        if manual {
                            TextField("模型 ID",text:$modelID)
                                .textInputAutocapitalization(.never).autocorrectionDisabled()
                                .accessibilityIdentifier("solar.direct.quick.manualID")
                                .onChange(of:modelID){_,_ in images=false;maximum=""}
                            Text("供未提供模型目录的供应商使用，手动模型未验证。").font(.caption).foregroundStyle(.secondary)
                        }
                        if !modelID.isEmpty {
                            if profile.wire == .anthropic {
                                TextField("该模型公布的最大输出 Token",text:$maximum)
                                    .keyboardType(.numberPad).disabled(publishedMaximum != nil)
                                Text("Claude 原生 API 要求实际模型上限，不使用固定小额度。").font(.caption).foregroundStyle(.secondary)
                            }
                            Toggle("已确认该模型支持图片",isOn:$images)
                                .disabled(chosen?.imageSupported==false)
                            Button("切换至 "+modelID){
                                let choice:DirectAPIModelSwitch.Choice = manual
                                    ? .manual(id:modelID,confirmImages:images,documentedMaximum:Int(maximum))
                                    : .catalog(id:modelID,confirmImages:images,documentedMaximum:Int(maximum))
                                apply(choice)
                            }
                            .disabled(!canApply)
                            .accessibilityIdentifier("solar.direct.quick.apply")
                        }
                    }footer:{
                        Text("更换模型会开始新对话，保留原历史及未发送文字。原附件不会转送；手动打开旧对话继续提问时，旧文字会发给当前供应商。")
                    }
                }
                if let failure{
                    Text(failure).foregroundStyle(.red).font(.caption).accessibilityIdentifier("solar.direct.quick.error")
                }
                if busy{ProgressView("正在处理…")}
            }
            .disabled(busy)
            .navigationTitle("切换 API 模型").navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.cancellationAction){Button("取消"){dismiss()}.disabled(busy)}}
            .interactiveDismissDisabled(busy)
            .task{loadProfiles()}
            .task(id:search){
                let query=search,source=catalog
                if query.isEmpty{filtered=source;return}
                // Debounce typing, then abandon stale catalog scans promptly.
                // The complete model list remains local and untruncated.
                try? await Task.sleep(nanoseconds:180_000_000)
                guard !Task.isCancelled,search==query else{return}
                let task=Task.detached(priority:.userInitiated){()->[DirectAPIModel] in
                    var result:[DirectAPIModel]=[]
                    for entry in source{
                        if Task.isCancelled{return []}
                        if entry.id.localizedStandardContains(query){result.append(entry)}
                    }
                    return result
                }
                let result=await withTaskCancellationHandler(operation:{await task.value},onCancel:{task.cancel()})
                guard !Task.isCancelled,search==query else{return}
                filtered=result
            }
        }
    }

    private func chooseProfile(_ id:UUID){
        profileID=id;catalog=[];filtered=[];search="";manual=false;clearModel();failure=nil
    }
    private func clearModel(){modelID="";images=false;maximum=""}
    private func loadProfiles(){
        run{
            let value=try await worker.rows()
            profiles=value
            if let id=value.first(where:{$0.selected})?.id ?? value.first?.id{chooseProfile(id)}
        }
    }
    private func apply(_ choice:DirectAPIModelSwitch.Choice){
        guard let id=profileID,!model.sending else{return}
        run{
            let selected=try await worker.activate(id,choice:choice)
            model.applyQuickDirectSelection(selected)
            // Dismiss the exact root sheet, even after switching the conversation ID.
            model.showDirectModelSwitch=false
        }
    }
    private func authenticate()async throws{
        #if DEBUG
        if DirectModelSwitchFixture.enabled{return}
        #endif
        let context=LAContext()
        do{
            guard context.canEvaluatePolicy(.deviceOwnerAuthentication,error:nil),
                  try await context.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:"读取已保存 API 的模型列表") else{throw DialogueError.deviceAuthentication}
        }catch{throw DialogueError.deviceAuthentication}
    }
    private func run(_ operation:@escaping @MainActor ()async throws->Void){
        guard !busy else{return}
        busy=true;failure=nil
        Task{
            defer{busy=false}
            do{try await operation()}
            catch let error as DirectAPIModelSwitch.Failure{failure=error.localizedDescription}
            catch let error as DirectAPIError{failure=error.localizedDescription}
            catch let error as DialogueError{failure=error == .authentication ? "供应商未接受此 API Key，现有配置未修改。":error.localizedDescription}
            catch{failure="模型操作未完成，请检查网络和供应商配置；未自动重试。"}
        }
    }
}
