import SwiftUI
import LocalAuthentication

// 1.2 uses only an explicitly opened in-app settings sheet. The old shortcut
// activation / Siri history actions are intentionally no longer registered.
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
                    TextField("https://YOUR-SERVER/api/dialogue",text:$endpoint)
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("服务器地址").accessibilityIdentifier("solar.connection.endpoint")
                    SecureField("64 位 APP 访问密钥",text:$token)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("APP 访问密钥").accessibilityIdentifier("solar.connection.token")
                } header:{Text("连接 Solar 服务")}
                  footer:{Text("在本机验证身份后仅检查服务连接，不调用模型。APP 密钥只存于本机 Keychain，与 Siri 密钥独立。")}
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
                                        guard try await context.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:"安全保存 Solar 连接") else{throw DialogueError.deviceAuthentication}
                                    }catch{throw DialogueError.deviceAuthentication}
                                },save:{try Credentials.save($0)})
                                token="";endpoint="";busy=false
                                await model.refresh()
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
