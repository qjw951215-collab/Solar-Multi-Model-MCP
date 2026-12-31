import SwiftUI
import LocalAuthentication

// Only the in-app settings sheet can configure the connection.
struct ConnectionSetupView:View {
    @ObservedObject var model:DialogueModel
    @Environment(\.dismiss) private var dismiss
    @State private var endpoint=""
    @State private var token=""
    @State private var code=""
    @State private var manual=false
    private enum Field:Hashable {case code,endpoint,token}
    @FocusState private var focused:Field?
    @State private var busy=false
    @State private var failure:String?
    var body:some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("当前 App 连接",value:model.connectionMode.title)
                    NavigationLink {
                        DirectAPISettingsView(onActivate:{await model.useConnection(.direct);dismiss()},
                                              onClearSelection:{await model.directSelectionRemoved()})
                    } label:{Label("API 直连 / 供应商管理",systemImage:"point.3.connected.trianglepath.dotted")}
                    .accessibilityIdentifier("solar.connection.direct")
                    if model.connectionMode == .direct {
                        Button("切回原 MCP 服务"){
                            Task{await model.useConnection(.mcp);dismiss()}
                        }.accessibilityIdentifier("solar.connection.mcp")
                    }
                } footer:{Text("两种连接均支持 Siri「问问星语」。MCP 模型由控制台管理；API 模型在本机切换。切换时开始新对话，保留未发送文字但移除附件。")}
                Section {
                    if !manual {
                    SecureField("粘贴 XT 专用连接码",text:$code)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("XT 专用连接码").accessibilityIdentifier("solar.connection.code")
                        .focused($focused,equals:.code)
                    if let decoded=try? XTConnectionCode.decode(code) {
                        LabeledContent("连接服务器",value:decoded.endpoint.host ?? "")
                            .accessibilityIdentifier("solar.connection.codeHost")
                    }
                    }
                    Button {
                        focused=nil;manual.toggle();code="";token="";failure=nil
                    } label:{
                        Label(manual ? "使用 XT 专用连接码":"手动填写地址与密钥",systemImage:manual ? "chevron.up":"chevron.down")
                    }.buttonStyle(.plain).accessibilityIdentifier("solar.connection.manual")
                    if manual {
                    TextField("https://YOUR-SERVER/api/dialogue",text:$endpoint)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("服务器地址").accessibilityIdentifier("solar.connection.endpoint").focused($focused,equals:.endpoint)
                    SecureField("64 位 APP 访问密钥",text:$token)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("APP 访问密钥").accessibilityIdentifier("solar.connection.token").focused($focused,equals:.token)
                    }
                } header:{Text("MCP 连接（控制台选模）")}
                  footer:{Text("从可信的 MCP 控制台生成连接码，私下复制到这里；连接码等同密钥，勿公开。验证设备身份后仅检查服务状态，不调用模型。原地址及密钥方式仍可用。连接后对 Siri 说“问问星语”，问答可能产生供应商费用；说“结束”可停止。")}
                Section {
                    if let failure{Text(failure).foregroundStyle(.secondary).accessibilityIdentifier("solar.connection.error")}
                    Button {
                        let url=endpoint,secret=token,connectionCode=code,useManual=manual
                        focused=nil;failure=nil;busy=true
                        Task {
                            do {
                                let authenticate:() async throws -> Void = {
                                    let context=LAContext()
                                    guard context.canEvaluatePolicy(.deviceOwnerAuthentication,error:nil) else{throw DialogueError.deviceAuthentication}
                                    do {
                                        guard try await context.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:"安全保存 XT 连接") else{throw DialogueError.deviceAuthentication}
                                    }catch{throw DialogueError.deviceAuthentication}
                                }
                                if useManual {
                                    try await ConnectionSetup.activate(endpoint:url,rawToken:secret,authenticate:authenticate,save:{try Credentials.save($0)})
                                } else {
                                    try await ConnectionSetup.activate(code:connectionCode,authenticate:authenticate,save:{try Credentials.save($0)})
                                }
                                code="";token="";endpoint="";busy=false
                                await model.useConnection(.mcp)
                                dismiss()
                            } catch {
                                failure=(error as? DialogueError)?.localizedDescription ?? "无法连接服务，原有连接未修改。请检查地址和网络后手动重试。"
                                busy=false
                            }
                        }
                    } label:{
                        if busy{ProgressView("正在验证…")}
                        else{Text("验证并保存").font(.body.weight(.semibold)).frame(maxWidth:.infinity)}
                    }
                    .disabled(busy || (manual ? (endpoint.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || token.isEmpty) : code.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty))
                    .accessibilityIdentifier("solar.connection.save")
                }
            }
            .disabled(busy)
            .tint(Color.indigo.opacity(0.85))
            .navigationTitle("连接设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.cancellationAction){Button("取消"){code="";token="";endpoint="";dismiss()}.disabled(busy)}}
            .interactiveDismissDisabled(busy)
            .task{
                if let existing=try? await DialogueRequestWorker.shared.loadCredential(),
                    !Task.isCancelled,endpoint.isEmpty,!busy{
                    endpoint=existing.endpoint.absoluteString
                }
            }
        }
    }
}
