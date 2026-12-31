import SwiftUI
import LocalAuthentication

// Only the in-app settings sheet can configure the connection.
struct ConnectionSetupView:View {
    @ObservedObject var model:DialogueModel
    @Environment(\.dismiss) private var dismiss
    @State private var endpoint=""
    @State private var token=""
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
                } footer:{Text("API 直连仅适用于 XT APP，不更改 Siri 原生 MCP 连接。切换时开始新对话，保留未发送文字但移除附件。")}
                Section {
                    TextField("https://YOUR-SERVER/api/dialogue",text:$endpoint)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("服务器地址").accessibilityIdentifier("solar.connection.endpoint")
                    SecureField("64 位 APP 访问密钥",text:$token)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("APP 访问密钥").accessibilityIdentifier("solar.connection.token")
                } header:{Text("连接 SolarOS 服务")}
                  footer:{Text("在本机验证身份后仅检查服务连接，不调用模型。密钥只存于本机钥匙串。连接后可对 Siri 说“问问星语”。追问会携带本次对话内容发送至已连接的服务，可能产生模型费用。说“结束”可停止。")}
                Section {
                    if let failure{Text(failure).foregroundStyle(.secondary).accessibilityIdentifier("solar.connection.error")}
                    Button {
                        let url=endpoint,secret=token
                        failure=nil;busy=true
                        Task {
                            do {
                                try await ConnectionSetup.activate(endpoint:url,rawToken:secret,authenticate:{
                                    let context=LAContext()
                                    guard context.canEvaluatePolicy(.deviceOwnerAuthentication,error:nil) else{throw DialogueError.deviceAuthentication}
                                    do {
                                        guard try await context.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:"安全保存 XT 连接") else{throw DialogueError.deviceAuthentication}
                                    }catch{throw DialogueError.deviceAuthentication}
                                },save:{try Credentials.save($0)})
                                token="";endpoint="";busy=false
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
                    .disabled(busy || endpoint.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || token.isEmpty)
                    .accessibilityIdentifier("solar.connection.save")
                }
            }
            .disabled(busy)
            .tint(Color.indigo.opacity(0.85))
            .navigationTitle("连接设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.cancellationAction){Button("取消"){token="";endpoint="";dismiss()}.disabled(busy)}}
            .interactiveDismissDisabled(busy)
            .onAppear{if let existing=try? Credentials.load(){endpoint=existing.endpoint.absoluteString}}
        }
    }
}
