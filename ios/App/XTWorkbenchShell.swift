import SwiftUI
import UIKit

/// Modules are injected by the composition root, so the shell neither owns
/// credentials/browser sessions nor pretends to run tools on its own.
enum XTWorkbenchDestination:String,CaseIterable,Identifiable {
    case browser,github,development,build,connections,settings,task
    static let workbenchTiles:[Self]=[.browser,.github,.development,.build,.connections,.settings]
    var id:String{rawValue}
    var title:String{
        switch self{
        case .browser:return "浏览器"
        case .github:return "GitHub 仓库"
        case .development:return "代码开发"
        case .build:return "构建任务"
        case .connections:return "模型连接"
        case .settings:return "设置"
        case .task:return "执行任务"
        }
    }
    var icon:String{
        switch self{
        case .browser:return "globe"
        case .github:return "shippingbox"
        case .development:return "chevron.left.forwardslash.chevron.right"
        case .build:return "hammer"
        case .connections:return "point.3.connected.trianglepath.dotted"
        case .settings:return "gearshape"
        case .task:return "list.bullet.clipboard"
        }
    }
    var subtitle:String{
        switch self{
        case .browser:return "网页与资料"
        case .github:return "查看授权仓库"
        case .development:return "代码与变更"
        case .build:return "运行与检查"
        case .connections:return "MCP 与 API"
        case .settings:return "偏好与版本"
        case .task:return "独立任务执行"
        }
    }
}

struct XTWorkbenchModules {
    var browser:(@MainActor ()->AnyView)?=nil
    var github:(@MainActor ()->AnyView)?=nil
    var development:(@MainActor ()->AnyView)?=nil
    var build:(@MainActor ()->AnyView)?=nil
    var task:(@MainActor ()->AnyView)?=nil

    func available(_ destination:XTWorkbenchDestination)->Bool {
        switch destination{
        case .browser:return browser != nil
        case .github:return github != nil
        case .development:return development != nil
        case .build:return build != nil
        case .task:return task != nil
        case .connections,.settings:return true
        }
    }
    @MainActor func view(for destination:XTWorkbenchDestination)->AnyView?{
        switch destination{
        case .browser:return browser?()
        case .github:return github?()
        case .development:return development?()
        case .build:return build?()
        case .task:return task?()
        case .connections,.settings:return nil
        }
    }
}

private enum XTPrimaryTab:String,CaseIterable,Identifiable {
    case home,chat,workbench
    var id:String{rawValue}
    var title:String{
        switch self{case .home:return "首页";case .chat:return "XT";case .workbench:return "工作台"}
    }
    var icon:String{
        switch self{case .home:return "house";case .chat:return "sparkle";case .workbench:return "square.grid.2x2"}
    }
}

private extension View {
    @ViewBuilder func xtWorkbenchSurface<S:Shape>(_ shape:S,interactive:Bool=false)->some View{
        if #available(iOS 26.0, *){
            if interactive{self.glassEffect(.clear.interactive(),in:shape)}
            else{self.glassEffect(.clear,in:shape)}
        }else{
            self.background(.thinMaterial,in:shape)
                .overlay(shape.stroke(Color.primary.opacity(0.10),lineWidth:0.7))
        }
    }
}

@MainActor struct XTWorkbenchShell:View {
    @ObservedObject var model:DialogueModel
    let modules:XTWorkbenchModules
    @StateObject private var projects=XTProjectLibrary()
    @State private var tab:XTPrimaryTab = .home
    @State private var sidebar=false
    @State private var showingProjects=false
    @State private var selectedProjectID:UUID?
    @State private var showingHistory=false
    @State private var destination:XTWorkbenchDestination?
    @State private var activeModule:AnyView?
    @State private var keyboardVisible=false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body:some View{
        ZStack(alignment:.leading){
            VStack(spacing:0){
                screen
                if !keyboardVisible{tabBar}
            }
            if sidebar {
                Color.black.opacity(0.25).ignoresSafeArea().onTapGesture{closeSidebar()}.accessibilityHidden(true)
                GeometryReader{geometry in
                    drawer.frame(width:min(300,geometry.size.width*0.84),alignment:.leading)
                }
                .transition(.move(edge:.leading))
                .zIndex(1)
            }
        }
        .task{await projects.refresh()}
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardWillShowNotification)){_ in keyboardVisible=true}
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardWillHideNotification)){_ in keyboardVisible=false}
    }

    @ViewBuilder private var screen:some View{
        switch tab{
        case .home:
            if showingProjects{
                VStack(spacing:0){
                    strip(title:"项目",back:{showingProjects=false})
                    XTProjectsView(library:projects,model:model,selectedID:$selectedProjectID,openChat:openChat)
                }
            }else{
                home
            }
        case .chat:
            if showingHistory || model.selected==nil {
                HistoryView(model:model,onOpen:openChat,onNew:newChat,onSidebar:{openSidebar()},
                    onTask:modules.available(.task) ? {open(.task)}:nil)
            }else{
                ChatView(model:model,reader:model.reader,dictation:model.dictation,onBack:history,
                    onTask:modules.available(.task) ? {open(.task)}:nil)
            }
        case .workbench:
            if let destination{
                VStack(spacing:0){
                    strip(title:destination.title,back:clearActiveModule)
                    if destination == .settings {XTWorkbenchSettings(model:model)}
                    else if let activeModule{activeModule.frame(maxWidth:.infinity,maxHeight:.infinity)}
                    else{Text("该模块尚未接入。").foregroundStyle(.secondary).frame(maxWidth:.infinity,maxHeight:.infinity)}
                }
            }else{workbench}
        }
    }

    private func changeTab(_ next:XTPrimaryTab){
        guard !model.sending else{return}
        model.dictation.stop()
        closeSidebar()
        tab=next
        if next == .chat{showingHistory=false}
        if next == .home{showingProjects=false}
        clearActiveModule()
    }
    private func clearActiveModule(){destination=nil;activeModule=nil}
    private func openChat(_ id:UUID){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();showingHistory=false;tab = .chat
        if model.selected != id{model.open(id)}
    }
    private func newChat(){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();showingHistory=false;tab = .chat;model.newChat()
    }
    private func history(){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();model.dictation.stop();tab = .chat;showingHistory=true
        // Browsing history itself must not reset an unfinished chat/draft.
    }
    private func project(_ id:UUID?=nil){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();model.dictation.stop();tab = .home;selectedProjectID=id;showingProjects=true
    }
    private func open(_ target:XTWorkbenchDestination){
        guard !model.sending,modules.available(target) else{return}
        model.dictation.stop()
        switch target{
        case .connections:model.showConnection=true
        case .settings:tab = .workbench;destination=target;activeModule=nil
        default:
            // Only instantiate the one explicit destination and retain its
            // view across unrelated ObservableObject/draft publications.
            guard let value=modules.view(for:target) else{return}
            activeModule=value;tab = .workbench;destination=target
        }
    }
    private func openSidebar(){
        guard !model.sending else{return}
        withAnimation(reduceMotion ? nil:.easeOut(duration:0.2)){sidebar=true}
    }
    private func closeSidebar(){
        withAnimation(reduceMotion ? nil:.easeOut(duration:0.18)){sidebar=false}
    }

    private var tabBar:some View{
        HStack(spacing:3){
            ForEach(XTPrimaryTab.allCases){item in
                Button{changeTab(item)}label:{
                    VStack(spacing:4){
                        Image(systemName:item.icon).font(.system(size:20,weight:tab==item ? .semibold:.regular))
                        Text(item.title).font(.caption2.weight(tab==item ? .semibold:.medium))
                    }.frame(maxWidth:.infinity,minHeight:48)
                    .foregroundStyle(tab==item ? Color.primary:Color.secondary)
                    .background{
                        if tab==item {Capsule().fill(Color.primary.opacity(0.09))}
                    }
                }.buttonStyle(.plain).accessibilityLabel(item.title)
                    .accessibilityAddTraits(tab==item ? [.isSelected]:[])
                    .accessibilityIdentifier("xt.tab."+item.rawValue)
            }
        }
        .padding(5)
        .xtWorkbenchSurface(Capsule())
        .padding(.horizontal,20).padding(.top,5).padding(.bottom,5)
        .disabled(model.sending)
    }

    private func strip(title:String,back:(()->Void)?=nil)->some View{
        HStack(spacing:12){
            Button(action:back ?? {openSidebar()}) {
                Image(systemName:back==nil ? "sidebar.left":"chevron.left")
                    .font(.system(size:18,weight:.semibold)).frame(width:44,height:44).xtWorkbenchSurface(Circle(),interactive:true)
            }.buttonStyle(.plain).accessibilityLabel(back==nil ? "打开侧栏":"返回")
              .accessibilityIdentifier(back==nil ? "xt.sidebar.open":"xt.navigation.back")
            Spacer()
            Text(title).font(.system(size:22,weight:.semibold)).lineLimit(1)
            Spacer()
            SolarMark().scaleEffect(0.30).frame(width:44,height:44)
        }.padding(.horizontal,20).padding(.vertical,8)
    }

    private var home:some View{
        VStack(spacing:0){
            strip(title:"首页")
            ScrollView{
                VStack(alignment:.leading,spacing:18){
                    VStack(spacing:4){
                        SolarMark(prominent:true).frame(height:118).scaleEffect(0.78)
                        Text("XT").font(.system(size:37,weight:.semibold,design:.rounded))
                        Text("你的智能协作空间").font(.subheadline).foregroundStyle(.secondary)
                    }.frame(maxWidth:.infinity)
                    Button(action:newChat){
                        Label("新对话",systemImage:"plus.message")
                            .font(.headline).frame(maxWidth:.infinity).padding(15)
                            .xtWorkbenchSurface(RoundedRectangle(cornerRadius:22),interactive:true)
                    }.buttonStyle(.plain).accessibilityIdentifier("xt.home.newChat")
                    Button{open(.task)}label:{
                        Label("执行任务",systemImage:"list.bullet.clipboard")
                            .font(.headline).frame(maxWidth:.infinity).padding(13)
                            .xtWorkbenchSurface(RoundedRectangle(cornerRadius:20),interactive:true)
                    }.buttonStyle(.plain).disabled(!modules.available(.task))
                     .accessibilityIdentifier("xt.home.task")
                    if model.selected != nil{
                        Button{changeTab(.chat)}label:{Label("继续当前对话",systemImage:"arrow.uturn.forward")}
                            .buttonStyle(.plain).font(.subheadline.weight(.medium)).frame(maxWidth:.infinity)
                    }
                    Button{model.showConnection=true}label:{
                        HStack(spacing:12){
                            Image(systemName:"point.3.connected.trianglepath.dotted").font(.title3)
                            VStack(alignment:.leading,spacing:3){
                                Text("当前模型连接").font(.subheadline.weight(.semibold))
                                Text(model.configured ? model.serviceLabel:"尚未连接").font(.caption).foregroundStyle(.secondary).lineLimit(2)
                            }
                            Spacer()
                            Image(systemName:"chevron.right").font(.caption).foregroundStyle(.secondary)
                        }.padding(14).frame(maxWidth:.infinity,alignment:.leading)
                        .xtWorkbenchSurface(RoundedRectangle(cornerRadius:20),interactive:true)
                    }.buttonStyle(.plain).accessibilityIdentifier("xt.home.connection")
                    HStack(spacing:12){
                        homeLink("项目",detail:"\(projects.projects.count) 个本机项目",icon:"folder",action:{project()})
                        homeLink("历史",detail:"\(model.sessions.count) 个对话",icon:"clock",action:history)
                    }
                    if !model.sessions.isEmpty {
                        Text("最近对话").font(.headline)
                        ForEach(Array(model.sessions.prefix(3))){dialogue in
                            Button{openChat(dialogue.id)}label:{
                                HStack{
                                    Image(systemName:"bubble.left").foregroundStyle(.secondary)
                                    Text(dialogue.title).lineLimit(1)
                                    Spacer()
                                    Image(systemName:"chevron.right").font(.caption).foregroundStyle(.secondary)
                                }.padding(.vertical,7)
                            }.buttonStyle(.plain).accessibilityIdentifier("xt.home.recent."+dialogue.id.uuidString)
                        }
                    }
                }.padding(.horizontal,22).padding(.bottom,16)
            }.scrollBounceBehavior(.basedOnSize)
        }
    }

    private func homeLink(_ title:String,detail:String,icon:String,action:@escaping ()->Void)->some View{
        Button(action:action){
            VStack(alignment:.leading,spacing:7){
                Image(systemName:icon).font(.system(size:21,weight:.medium))
                Text(title).font(.headline)
                Text(detail).font(.caption).foregroundStyle(.secondary)
            }.padding(14).frame(maxWidth:.infinity,alignment:.leading)
             .xtWorkbenchSurface(RoundedRectangle(cornerRadius:20),interactive:true)
        }.buttonStyle(.plain).accessibilityIdentifier(title=="项目" ? "xt.home.projects":"xt.home.history")
    }

    private var workbench:some View{
        VStack(spacing:0){
            strip(title:"工作台")
            ScrollView{
                VStack(alignment:.leading,spacing:14){
                    Text("工具与开发").font(.title2.weight(.semibold))
                    Text("从同一个空间进入网页、仓库和开发任务。").font(.subheadline).foregroundStyle(.secondary)
                    LazyVGrid(columns:[GridItem(.flexible(),spacing:12),GridItem(.flexible(),spacing:12)],spacing:12){
                        ForEach(XTWorkbenchDestination.workbenchTiles){target in
                            Button{open(target)}label:{
                                VStack(alignment:.leading,spacing:8){
                                    Image(systemName:target.icon).font(.system(size:23,weight:.medium))
                                    Text(target.title).font(.headline).lineLimit(1)
                                    Text(modules.available(target) ? target.subtitle:"模块尚未接入")
                                        .font(.caption).foregroundStyle(.secondary).lineLimit(2)
                                }.padding(15).frame(maxWidth:.infinity,minHeight:104,alignment:.leading)
                                .xtWorkbenchSurface(RoundedRectangle(cornerRadius:24),interactive:true)
                            }.buttonStyle(.plain).disabled(!modules.available(target))
                             .accessibilityIdentifier("xt.workbench."+target.rawValue)
                        }
                    }
                }.padding(.horizontal,22).padding(.bottom,20)
            }.scrollBounceBehavior(.basedOnSize)
        }
    }

    private var drawer:some View{
        VStack(alignment:.leading,spacing:10){
            HStack{
                SolarMark().scaleEffect(0.34).frame(width:48,height:48)
                Text("XT").font(.title2.weight(.semibold))
                Spacer()
                Button(action:closeSidebar){Image(systemName:"xmark").font(.system(size:18,weight:.medium)).frame(width:42,height:42)}
                    .buttonStyle(.plain).accessibilityLabel("关闭侧栏").accessibilityIdentifier("xt.sidebar.close")
            }
            Button(action:newChat){Label("新对话",systemImage:"plus.message").frame(maxWidth:.infinity,alignment:.leading).padding(12)
                .xtWorkbenchSurface(RoundedRectangle(cornerRadius:16),interactive:true)}
                .buttonStyle(.plain).accessibilityIdentifier("xt.sidebar.newChat")
            ScrollView{
                LazyVStack(alignment:.leading,spacing:8){
                    sideRow("首页","house"){changeTab(.home)}
                    sideRow("XT 对话","sparkle"){changeTab(.chat)}
                    sideRow("项目","folder"){project()}
                    sideRow("历史","clock"){history()}
                    sideRow("工作台","square.grid.2x2"){changeTab(.workbench)}
                    Divider().padding(.vertical,5)
                    Text("本机项目").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    if projects.projects.isEmpty{Text("尚未创建项目").font(.caption).foregroundStyle(.secondary).padding(.vertical,6)}
                    ForEach(projects.projects){item in
                        Button{project(item.id)}label:{
                            Label(item.name,systemImage:"folder").font(.subheadline).lineLimit(1)
                                .frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,8)
                        }.buttonStyle(.plain)
                    }
                }.padding(.top,4)
            }
            Button{
                closeSidebar();open(.settings)
            }label:{Label("设置",systemImage:"gearshape").frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,9)}
                .buttonStyle(.plain).accessibilityIdentifier("xt.sidebar.settings")
        }
        .padding(17)
        .frame(maxHeight:.infinity)
        .background(.regularMaterial)
        .clipShape(RoundedRectangle(cornerRadius:28))
        .padding(.vertical,8).padding(.leading,8)
        .accessibilityIdentifier("xt.sidebar")
        .accessibilityAddTraits(.isModal)
    }
    private func sideRow(_ title:String,_ icon:String,action:@escaping ()->Void)->some View{
        Button(action:action){
            Label(title,systemImage:icon).font(.body).frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,10)
        }.buttonStyle(.plain).accessibilityIdentifier("xt.sidebar."+title)
    }
}

private struct XTWorkbenchSettings:View {
    @ObservedObject var model:DialogueModel
    var body:some View{
        Form{
            Section("对话"){
                Toggle("自动朗读回复",isOn:$model.autoRead)
                Button("朗读声音"){model.openSpeechSettings()}
                    .accessibilityIdentifier("xt.settings.voice")
            }
            Section("连接"){
                Button("模型连接"){model.showConnection=true}
                    .accessibilityIdentifier("xt.settings.connection")
                if model.connectionMode == .direct{
                    Button("切换 API 模型"){model.showDirectModelSwitch=true}
                        .accessibilityIdentifier("xt.settings.models")
                }
            }
            Section("应用"){
                Button("版本更新"){model.showAppUpdate=true}
                    .accessibilityIdentifier("xt.settings.update")
            }
        }.scrollContentBackground(.hidden).disabled(model.sending)
    }
}
