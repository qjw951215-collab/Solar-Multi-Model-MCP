import SwiftUI
import UIKit
import Combine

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
        switch self{case .home:return "house";case .chat:return "bubble.left";case .workbench:return "square.stack"}
    }
}

private extension View {
    @ViewBuilder func xtWorkbenchSurface<S:Shape>(_ shape:S,interactive:Bool=false)->some View{
        if #available(iOS 26.0, *){
            if interactive{
                self.glassEffect(.clear.interactive(),in:shape)
                    .overlay(shape.stroke(Color.primary.opacity(0.10),lineWidth:0.7))
            }else{
                self.glassEffect(.clear,in:shape)
                    .overlay(shape.stroke(Color.primary.opacity(0.10),lineWidth:0.7))
            }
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
    @State private var drawerSearch=""
    @FocusState private var drawerSearchFocused:Bool
    @State private var showingProjects=false
    @State private var selectedProjectID:UUID?
    @State private var showingHistory=false
    private struct SidebarDeletion{let id:UUID;let title:String}
    @State private var pendingSidebarDeletion:SidebarDeletion?
    @State private var sidebarDeleting=false
    private enum ChatTransition {case new,existing(UUID)}
    @State private var pendingChatTransition:ChatTransition?
    @State private var destination:XTWorkbenchDestination?
    // The selected external module owns the full screen and its lifecycle.
    // GitHub already provides a NavigationStack; Browser and Task do not.
    private struct ExpandedModule:Identifiable{
        let route:XTWorkbenchDestination
        let content:AnyView
        var id:String{route.id}
        var ownsNavigation:Bool{[.github,.development,.build].contains(route)}
    }
    @State private var expanded:ExpandedModule?
    @State private var keyboardVisible=false
    // Read only the coordinator's actual local lifecycle summaries; the
    // shell never invents a task record or persists a second task database.
    @State private var recentTasks:[WorkbenchRecentTask]=[]
    @State private var recentTaskError=false
    @State private var recentTasksLoaded=false
    @State private var recentTaskGeneration=UUID()
    @State private var refreshRecentOnDismiss=false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicType
    @Environment(\.colorScheme) private var colorScheme
    @ScaledMetric(relativeTo:.body) private var cardMinimum:CGFloat=118
    @ScaledMetric(relativeTo:.title3) private var cardIconBox:CGFloat=38
    @ScaledMetric(relativeTo:.body) private var rowIconBox:CGFloat=36
    @ScaledMetric(relativeTo:.caption) private var tabIcon:CGFloat=20
    private var grids:[GridItem]{Array(repeating:GridItem(.flexible(minimum:0),spacing:12,alignment:.top),
        count:dynamicType.isAccessibilitySize ? 1:2)}

    var body:some View{
        ZStack(alignment:.leading){
            VStack(spacing:0){
                screen
                if !keyboardVisible{tabBar}
            }
            .allowsHitTesting(!sidebar && !sidebarDeleting).accessibilityHidden(sidebar)
            if sidebar {
                Color.black.opacity(colorScheme == .dark ? 0.40:0.28)
                    .ignoresSafeArea().contentShape(Rectangle()).onTapGesture{if !sidebarDeleting{closeSidebar()}}.accessibilityHidden(true)
                GeometryReader{geometry in
                    drawer.frame(width:min(dynamicType.isAccessibilitySize ? 360:312,geometry.size.width*0.89),alignment:.leading)
                        .disabled(sidebarDeleting)
                }
                .transition(.move(edge:.leading))
                .zIndex(1)
            }
        }
        .task{await projects.refresh()}
        .fullScreenCover(item:$expanded,onDismiss:{
            if refreshRecentOnDismiss{
                refreshRecentOnDismiss=false
                Task{await loadRecentTasks()}
            }
        }){module in
            if module.ownsNavigation{
                // Its own Done action can now dismiss the actual presentation.
                module.content
            }else{
                NavigationStack{
                    module.content.frame(maxWidth:.infinity,maxHeight:.infinity)
                        .navigationTitle(module.route.title)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar{
                            ToolbarItem(placement:.cancellationAction){
                                Button("返回"){expanded=nil}
                                    .accessibilityIdentifier("xt.navigation.back")
                            }
                        }
                }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:WorkbenchRecentTaskStore.didChange).receive(on:RunLoop.main)){_ in
            #if DEBUG
            if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_WORKBENCH"]=="1"{return}
            #endif
            // Coalesce via generation guard and don't reread while a module
            // owns the screen; Home refreshes after real task dismissal.
            guard tab == .home,!showingProjects,expanded==nil else{return}
            Task{await loadRecentTasks()}
        }
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardWillShowNotification)){_ in keyboardVisible=true}
        .onReceive(NotificationCenter.default.publisher(for:UIResponder.keyboardWillHideNotification)){_ in keyboardVisible=false}
        // Use a native alert, not a popover-style confirmation dialog. On
        // iPhone/iOS 26 the latter can omit its cancel button; explicit Cancel
        // must remain reachable before any unsent content is discarded.
        .alert("放弃未发送的内容？",isPresented:Binding(get:{pendingChatTransition != nil},set:{if !$0{pendingChatTransition=nil}}),presenting:pendingChatTransition){target in
            switch target{
            case .new:Button("开始新对话",role:.destructive){pendingChatTransition=nil;newChat()}
            case .existing(let id):Button("切换对话",role:.destructive){pendingChatTransition=nil;activateChat(id)}
            }
            Button("取消",role:.cancel){pendingChatTransition=nil}
        }message:{_ in Text("已保存的对话不受影响。")}
    }

    @ViewBuilder private var screen:some View{
        switch tab{
        case .home:
            if showingProjects{
                VStack(spacing:0){
                    strip(title:projects.projects.first{$0.id==selectedProjectID}?.name ?? "项目",back:{
                        if selectedProjectID != nil{selectedProjectID=nil}else{showingProjects=false}
                    })
                    XTProjectsView(library:projects,model:model,selectedID:$selectedProjectID,openChat:openChat)
                }
            }else{
                home
            }
        case .chat:
            if showingHistory || model.selected==nil {
                HistoryView(model:model,onOpen:openChat,onSidebar:{openSidebar()})
            }else{
                ChatView(model:model,reader:model.reader,dictation:model.dictation,onBack:history,onSidebar:{openSidebar()})
            }
        case .workbench:
            if let destination{
                VStack(spacing:0){
                    strip(title:destination.title,back:clearActiveModule)
                    // Only settings remains inline; other modules use one full-screen navigation owner.
                    XTWorkbenchSettings(model:model)
                }
            }else{workbench}
        }
    }

    private func changeTab(_ next:XTPrimaryTab){
        guard !model.sending else{return}
        model.dictation.stop()
        closeSidebar()
        tab=next
        if next == .chat{
            // The central XT tab is a chat, not a history landing page.
            // Resume an open conversation, otherwise start an empty one
            // without creating a durable record or making a model request.
            showingHistory=false
            if model.selected==nil{model.newChat()}
        }
        if next == .home{showingProjects=false}
        clearActiveModule()
    }
    private func clearActiveModule(){destination=nil;expanded=nil}
    private func openChat(_ id:UUID){
        guard !model.sending else{return}
        if model.selected != id && (model.draftHasQuestion || model.attachment != nil){
            closeSidebar();pendingChatTransition = .existing(id);return
        }
        activateChat(id)
    }
    private func activateChat(_ id:UUID){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();showingHistory=false;tab = .chat
        if model.selected != id{model.open(id)}
    }
    private func newChat(){
        guard !model.sending else{return}
        closeSidebar();clearActiveModule();showingHistory=false;tab = .chat;model.newChat()
    }
    private func requestNewChat(){
        guard !model.sending else{return}
        if model.draftHasQuestion || model.attachment != nil{
            closeSidebar();pendingChatTransition = .new
        }else{newChat()}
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
        case .settings:tab = .workbench;destination=target;expanded=nil
        default:
            // Instantiate once on explicit open. Full screen provides room
            // for browser/code tools and restores the originating tab on exit.
            guard let value=modules.view(for:target) else{return}
            refreshRecentOnDismiss=target == .task
            expanded=ExpandedModule(route:target,content:value)
        }
    }
    private func loadRecentTasks()async{
        #if DEBUG
        // Mock shell screenshots do not read actual user task metadata.
        if ProcessInfo.processInfo.environment["SOLAR_UI_TEST_WORKBENCH"]=="1"{recentTasks=[];recentTaskError=false;recentTasksLoaded=true;return}
        #endif
        let generation=UUID();recentTaskGeneration=generation
        do{
            let loaded=try await WorkbenchRecentTaskStore.shared.loadRecent()
            guard !Task.isCancelled,recentTaskGeneration==generation else{return}
            recentTasks=Array(loaded.prefix(3));recentTaskError=false;recentTasksLoaded=true
        }catch{
            guard !Task.isCancelled,recentTaskGeneration==generation else{return}
            recentTaskError=true;recentTasksLoaded=true
        }
    }
    private func openSidebar(){
        guard !model.sending else{return}
        drawerSearch=""
        withAnimation(reduceMotion ? nil:.easeOut(duration:0.2)){sidebar=true}
    }
    private func closeSidebar(){
        drawerSearchFocused=false
        withAnimation(reduceMotion ? nil:.easeOut(duration:0.18)){sidebar=false}
    }
    private func requestSidebarDeletion(_ dialogue:Dialogue){
        guard !model.sending,!sidebarDeleting else{return}
        drawerSearchFocused=false
        pendingSidebarDeletion=SidebarDeletion(id:dialogue.id,title:dialogue.title)
    }
    private func confirmSidebarDeletion(_ target:SidebarDeletion){
        pendingSidebarDeletion=nil
        guard !model.sending,!sidebarDeleting,model.sessions.contains(where:{$0.id==target.id}) else{return}
        sidebarDeleting=true
        Task{await model.delete(target.id);sidebarDeleting=false}
    }
    private var sidebarMatches:[Dialogue]{
        let query=drawerSearch.trimmingCharacters(in:.whitespacesAndNewlines)
        return query.isEmpty ? model.sessions:model.sessions.filter{$0.title.localizedCaseInsensitiveContains(query)}
    }

    private var tabBar:some View{
        HStack(spacing:4){
            ForEach(XTPrimaryTab.allCases){item in
                Button{changeTab(item)}label:{
                    VStack(spacing:4){
                        Image(systemName:item.icon).font(.system(size:tabIcon,weight:tab==item ? .semibold:.regular))
                        Text(item.title).font(.caption.weight(tab==item ? .semibold:.medium))
                            .lineLimit(1).minimumScaleFactor(0.8)
                    }.frame(maxWidth:.infinity,minHeight:48).padding(.vertical,3)
                    .foregroundStyle(tab==item ? XTVisual.accent(colorScheme):Color.secondary)
                    .overlay(alignment:.bottom){
                        if tab==item{
                            Capsule().fill(LinearGradient(colors:[.clear,XTVisual.accent(colorScheme),.clear],startPoint:.leading,endPoint:.trailing))
                                .frame(width:34,height:2).allowsHitTesting(false).accessibilityHidden(true)
                        }
                    }
                    .contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(item.title)
                    .accessibilityAddTraits(tab==item ? [.isSelected]:[])
                    .accessibilityIdentifier("xt.tab."+item.rawValue)
            }
        }
        .padding(5)
        .background(XTVisual.surface(colorScheme).opacity(0.72),in:Capsule())
        .xtWorkbenchSurface(Capsule())
        .shadow(color:.black.opacity(colorScheme == .dark ? 0.20:0.07),radius:10,y:3)
        .padding(.horizontal,16).padding(.top,5).padding(.bottom,5)
        .disabled(model.sending)
    }

    private func strip(title:String,back:(()->Void)?=nil,showBrand:Bool=true)->some View{
        HStack(spacing:8){
            Button(action:back ?? {openSidebar()}) {
                Image(systemName:back==nil ? "sidebar.left":"chevron.left")
                    .font(.body.weight(.semibold)).frame(width:44,height:44)
                    .xtWorkbenchSurface(Circle(),interactive:true).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel(back==nil ? "打开侧栏":"返回")
              .accessibilityIdentifier(back==nil ? "xt.sidebar.open":"xt.navigation.back")
            Text(title).font(.title2.weight(.semibold)).lineLimit(2)
                .multilineTextAlignment(.leading).frame(maxWidth:.infinity,alignment:.leading)
            if showBrand{
                SolarMark().scaleEffect(0.22).frame(width:38,height:44)
            }else{Color.clear.frame(width:44,height:44)}
        }.padding(.horizontal,18).padding(.vertical,3)
    }

    private var home:some View{
        VStack(spacing:0){
            strip(title:"工作概览")
            ScrollView{
                LazyVStack(alignment:.leading,spacing:16){
                    Button{model.showConnection=true}label:{
                        HStack(spacing:12){
                            Circle().fill(model.configured ? Color.green:Color.secondary)
                                .frame(width:8,height:8).accessibilityHidden(true)
                            VStack(alignment:.leading,spacing:4){
                                Text(model.configured ? model.serviceLabel:"尚未连接").font(.subheadline.weight(.semibold)).lineLimit(2)
                                Text(model.configured ? "当前模型 · 已配置":"当前模型 · 连接设置")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer(minLength:4)
                            Image(systemName:"chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        }.padding(14).frame(maxWidth:.infinity,minHeight:60,alignment:.leading)
                        .background(RoundedRectangle(cornerRadius:16).fill(XTVisual.surface(colorScheme)))
                        .overlay{XTLightTrace().clipShape(RoundedRectangle(cornerRadius:16))}
                        .overlay(RoundedRectangle(cornerRadius:16).strokeBorder(XTVisual.border(colorScheme),lineWidth:0.8))
                        .contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityIdentifier("xt.home.connection")

                    overviewPanel{
                        HStack{
                            Text("最近任务").font(.headline).accessibilityAddTraits(.isHeader)
                            Text("\(recentTasks.count)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                            Spacer()
                        }.frame(minHeight:28)
                        if !recentTasksLoaded{
                            ProgressView("正在读取本机任务…").font(.caption)
                        }else if recentTaskError{
                            Text("暂时无法读取本机任务摘要。").font(.caption).foregroundStyle(.secondary)
                        }else if recentTasks.isEmpty{
                            Text("当前没有本机任务记录。").font(.caption).foregroundStyle(.secondary)
                        }else{
                            ForEach(recentTasks,id:\.id){task in
                                HStack(spacing:11){
                                    Image(systemName:"list.bullet.clipboard").font(.body.weight(.medium))
                                        .frame(width:rowIconBox,height:rowIconBox).background(Color.primary.opacity(0.06),in:RoundedRectangle(cornerRadius:12))
                                    VStack(alignment:.leading,spacing:4){
                                        Text(task.title).font(.subheadline.weight(.medium)).lineLimit(2)
                                        Text(task.updatedAt,style:.relative).font(.caption2).foregroundStyle(.secondary)
                                    }.frame(maxWidth:.infinity,alignment:.leading)
                                    Text(task.phase.label).font(.caption.weight(.medium))
                                        .multilineTextAlignment(.trailing).foregroundStyle(.secondary)
                                }.padding(.vertical,6).frame(minHeight:44)
                                 .accessibilityElement(children:.combine)
                                 .accessibilityIdentifier("xt.home.recentTask."+task.id.uuidString)
                            }
                            Text("本机任务摘要仅供回顾，不自动恢复旧任务。").font(.caption2).foregroundStyle(.secondary)
                        }
                        Button{open(.task)}label:{
                            HStack(spacing:9){
                                Image(systemName:"play.fill").font(.caption.weight(.semibold)).foregroundStyle(XTVisual.accent(colorScheme))
                                Text("执行任务").font(.subheadline.weight(.semibold))
                                Spacer(minLength:4)
                                Image(systemName:"chevron.right").font(.caption).foregroundStyle(.secondary)
                            }.padding(.horizontal,13).frame(minHeight:48)
                                .background(XTVisual.raised(colorScheme),in:Capsule())
                                .overlay(Capsule().strokeBorder(XTVisual.border(colorScheme),lineWidth:0.7))
                                .contentShape(Capsule())
                        }.buttonStyle(.plain).disabled(!modules.available(.task)).accessibilityIdentifier("xt.home.task")
                            .padding(.vertical,6)
                    }

                    overviewPanel{
                        sectionHeading("最近项目",count:projects.projects.count,actionTitle:"全部项目",identifier:"xt.home.projects"){project()}
                        if projects.projects.isEmpty{
                            rowButton(title:"尚未创建项目",detail:"进入项目管理",icon:"folder.badge.plus"){project()}
                        }else{
                            ForEach(Array(projects.projects.prefix(2))){item in
                                rowButton(title:item.name,detail:"本机项目",icon:"folder"){project(item.id)}
                                    .accessibilityIdentifier("xt.home.recentProject."+item.id.uuidString)
                            }
                        }
                    }
                    overviewPanel{
                        sectionHeading("最近对话",count:model.sessions.count,actionTitle:"全部历史",identifier:"xt.home.history",action:history)
                        if model.sessions.isEmpty{
                            Text("没有历史对话。").font(.caption).foregroundStyle(.secondary)
                        }else{
                            ForEach(Array(model.sessions.prefix(3))){dialogue in
                                rowButton(title:dialogue.title,detail:nil,icon:"bubble.left"){openChat(dialogue.id)}
                                    .accessibilityIdentifier("xt.home.recent."+dialogue.id.uuidString)
                            }
                        }
                    }
                }.padding(.horizontal,20).padding(.bottom,16)
            }.scrollBounceBehavior(.basedOnSize)
        }
        .task{await loadRecentTasks()}
    }

    private func overviewPanel<Content:View>(@ViewBuilder content:()->Content)->some View{
        VStack(alignment:.leading,spacing:6,content:content)
            .padding(.vertical,3).frame(maxWidth:.infinity,alignment:.leading)
            .overlay(alignment:.bottom){Rectangle().fill(XTVisual.border(colorScheme)).frame(height:0.6)}
    }

    private func sectionHeading(_ title:String,count:Int,actionTitle:String,identifier:String,enabled:Bool=true,action:@escaping ()->Void)->some View{
        HStack(alignment:.center,spacing:8){
            VStack(alignment:.leading,spacing:1){
                Text(title).font(.headline).accessibilityAddTraits(.isHeader)
                Text("\(count) 项").font(.caption2).foregroundStyle(.secondary)
            }
            Spacer(minLength:4)
            Button(action:action){
                Label(actionTitle,systemImage:"chevron.right").labelStyle(.titleAndIcon)
                    .font(.caption.weight(.semibold)).multilineTextAlignment(.trailing)
                    .foregroundStyle(XTVisual.accent(colorScheme))
                    .frame(minHeight:44).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(!enabled).accessibilityIdentifier(identifier)
        }
    }

    private func rowButton(title:String,detail:String?,icon:String,action:@escaping ()->Void)->some View{
        Button(action:action){
            HStack(spacing:12){
                Image(systemName:icon).font(.body.weight(.medium)).frame(width:rowIconBox,height:rowIconBox)
                    .background(Color.primary.opacity(0.06),in:RoundedRectangle(cornerRadius:12))
                VStack(alignment:.leading,spacing:3){
                    Text(title).font(.subheadline.weight(.medium)).lineLimit(2)
                    if let detail{Text(detail).font(.caption2).foregroundStyle(.secondary)}
                }.frame(maxWidth:.infinity,alignment:.leading)
                Image(systemName:"chevron.right").font(.caption.weight(.medium)).foregroundStyle(.secondary)
            }.padding(.vertical,5).frame(minHeight:44).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private var workbench:some View{
        VStack(spacing:0){
            strip(title:"工作台")
            ScrollView{
                VStack(alignment:.leading,spacing:12){
                    LazyVGrid(columns:grids,spacing:12){
                        ForEach(XTWorkbenchDestination.workbenchTiles){target in
                            Button{open(target)}label:{
                                VStack(alignment:.leading,spacing:6){
                                    Image(systemName:target.icon).font(.title3.weight(.medium))
                                        .frame(width:cardIconBox,height:cardIconBox)
                                        .foregroundStyle(XTVisual.accent(colorScheme))
                                        .background(XTVisual.selected(colorScheme),in:RoundedRectangle(cornerRadius:11))
                                    Text(target.title).font(.headline).lineLimit(2,reservesSpace:true)
                                    Text(modules.available(target) ? target.subtitle:"模块尚未接入")
                                        .font(.caption).foregroundStyle(.secondary).lineLimit(2,reservesSpace:true)
                                }.padding(14).frame(maxWidth:.infinity,minHeight:cardMinimum,alignment:.leading)
                                .background(XTVisual.surface(colorScheme),in:RoundedRectangle(cornerRadius:19))
                                .overlay{XTLightTrace().clipShape(RoundedRectangle(cornerRadius:19))}
                                .overlay(RoundedRectangle(cornerRadius:19).strokeBorder(XTVisual.border(colorScheme),lineWidth:0.75))
                                .contentShape(Rectangle())
                            }.buttonStyle(.plain).disabled(!modules.available(target))
                             .accessibilityIdentifier("xt.workbench."+target.rawValue)
                             .accessibilityHint(modules.available(target) ? "打开"+target.title:"模块尚未接入")
                        }
                    }
                }.padding(.horizontal,20).padding(.bottom,16)
            }.scrollBounceBehavior(.basedOnSize)
        }
    }

    private var drawer:some View{
        VStack(alignment:.leading,spacing:10){
            HStack{
                if tab != .chat{SolarMark().scaleEffect(0.30).frame(width:44,height:44)}
                Text(tab == .chat ? "对话":"XT").font(.title2.weight(.semibold))
                Spacer(minLength:6)
                Button(action:closeSidebar){Image(systemName:"xmark").font(.body.weight(.medium))
                    .frame(width:44,height:44).contentShape(Rectangle())}
                    .buttonStyle(.plain).accessibilityLabel("关闭侧栏").accessibilityIdentifier("xt.sidebar.close")
            }
            if tab == .chat{
                Button(action:requestNewChat){Label("新对话",systemImage:"square.and.pencil").font(.headline)
                    .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).padding(.horizontal,12).contentShape(Rectangle())
                    .background(XTVisual.raised(colorScheme),in:RoundedRectangle(cornerRadius:13))
                    .overlay(RoundedRectangle(cornerRadius:13).strokeBorder(XTVisual.border(colorScheme),lineWidth:0.65))}
                    .buttonStyle(.plain).accessibilityIdentifier("xt.sidebar.newChat")
                HStack(spacing:8){
                    Image(systemName:"magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
                    TextField("搜索对话标题",text:$drawerSearch).font(.subheadline).focused($drawerSearchFocused)
                        .accessibilityIdentifier("xt.sidebar.search")
                    if !drawerSearch.isEmpty{
                        Button{drawerSearch=""}label:{Image(systemName:"xmark.circle.fill").frame(width:44,height:44)}
                            .buttonStyle(.plain).accessibilityLabel("清除搜索")
                    }
                }.padding(.leading,11).padding(.trailing,5).frame(minHeight:44)
                    .background(XTVisual.raised(colorScheme),in:RoundedRectangle(cornerRadius:13))
            }
            ScrollView{
                LazyVStack(alignment:.leading,spacing:3){
                    if tab == .chat{
                        sideRow("历史","clock",selected:showingHistory){history()}
                        Divider().padding(.vertical,5)
                        Text("历史对话").font(.caption.weight(.semibold)).foregroundStyle(.secondary).accessibilityAddTraits(.isHeader)
                        if sidebarMatches.isEmpty{
                            Text(drawerSearch.isEmpty ? "还没有历史对话":"未找到匹配标题").font(.caption).foregroundStyle(.secondary).padding(.vertical,6)
                        }
                        ForEach(sidebarMatches){dialogue in
                            HStack(spacing:0){
                                Button{openChat(dialogue.id)}label:{
                                    VStack(alignment:.leading,spacing:4){
                                        Text(dialogue.title).font(.subheadline.weight(.medium)).lineLimit(2)
                                        Text(dialogue.updatedAt,style:.relative).font(.caption2).foregroundStyle(.secondary)
                                    }.frame(maxWidth:.infinity,minHeight:44,alignment:.leading)
                                        .padding(.horizontal,9).padding(.vertical,3)
                                        .contentShape(Rectangle())
                                }.buttonStyle(.plain).accessibilityAddTraits(model.selected==dialogue.id && !showingHistory ? [.isSelected]:[])
                                    .accessibilityIdentifier("xt.sidebar.chat."+dialogue.id.uuidString)
                                    .contextMenu{
                                        Button("删除",systemImage:"trash",role:.destructive){requestSidebarDeletion(dialogue)}
                                            .disabled(model.sending || sidebarDeleting)
                                    }
                                Button{requestSidebarDeletion(dialogue)}label:{
                                    Image(systemName:"trash").font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                                        .frame(width:44,height:44).contentShape(Rectangle())
                                }.buttonStyle(.plain).disabled(model.sending || sidebarDeleting)
                                    .accessibilityLabel("删除对话："+dialogue.title)
                                    .accessibilityIdentifier("xt.sidebar.delete."+dialogue.id.uuidString)
                            }
                            .background(RoundedRectangle(cornerRadius:12).fill(model.selected==dialogue.id && !showingHistory ? XTVisual.selected(colorScheme):Color.clear))
                        }
                    }else{
                        sideRow("首页","house",selected:tab == .home && !showingProjects){changeTab(.home)}
                        sideRow("XT 对话","sparkle"){changeTab(.chat)}
                        sideRow("项目","folder",selected:tab == .home && showingProjects){project()}
                        sideRow("历史","clock"){history()}
                        sideRow("工作台","square.grid.2x2",selected:tab == .workbench){changeTab(.workbench)}
                        Divider().padding(.vertical,5)
                        Text("本机项目").font(.caption.weight(.semibold)).foregroundStyle(.secondary).accessibilityAddTraits(.isHeader)
                        if projects.projects.isEmpty{Text("尚未创建项目").font(.caption).foregroundStyle(.secondary).padding(.vertical,6)}
                        ForEach(projects.projects){item in
                            Button{project(item.id)}label:{
                                Label(item.name,systemImage:"folder").font(.subheadline).lineLimit(2)
                                    .frame(maxWidth:.infinity,minHeight:44,alignment:.leading)
                                    .padding(.horizontal,9).contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityIdentifier("xt.sidebar.project."+item.id.uuidString)
                        }
                    }
                }.padding(.top,4)
            }
            Button{
                closeSidebar();open(.settings)
            }label:{Label("设置",systemImage:"gearshape")
                .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).padding(.horizontal,9).contentShape(Rectangle())}
                .buttonStyle(.plain).accessibilityIdentifier("xt.sidebar.settings")
        }
        .padding(17)
        .frame(maxHeight:.infinity)
        .background(XTVisual.surface(colorScheme))
        .clipShape(RoundedRectangle(cornerRadius:24))
        .overlay(RoundedRectangle(cornerRadius:24).strokeBorder(XTVisual.border(colorScheme),lineWidth:0.8))
        .padding(.vertical,8).padding(.leading,8)
        // Avoid inheriting a container identifier into the close/new/settings
        // buttons on iOS 26+, which obscures their distinct accessibility IDs.
        .accessibilityElement(children:.contain)
        .accessibilityAddTraits(.isModal)
        .alert("删除这条对话？",isPresented:Binding(get:{pendingSidebarDeletion != nil},set:{if !$0{pendingSidebarDeletion=nil}}),presenting:pendingSidebarDeletion){target in
            Button("删除",role:.destructive){confirmSidebarDeletion(target)}
            Button("取消",role:.cancel){pendingSidebarDeletion=nil}
        }message:{target in
            Text("「\(target.title)」的本机历史将删除，服务器数据不受影响。" +
                (model.selected==target.id && (model.draftHasQuestion || model.attachment != nil) ? " 当前未发送内容和附件也会被丢弃。":""))
        }
    }
    private func sideRow(_ title:String,_ icon:String,selected:Bool=false,action:@escaping ()->Void)->some View{
        Button(action:action){
            Label(title,systemImage:icon).font(.body.weight(selected ? .semibold:.regular))
                .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).padding(.horizontal,9)
                .background{
                    if selected{RoundedRectangle(cornerRadius:12).fill(XTVisual.selected(colorScheme))}
                }
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier("xt.sidebar."+title)
         .accessibilityAddTraits(selected ? [.isSelected]:[])
    }
}

private struct XTWorkbenchSettings:View {
    @ObservedObject var model:DialogueModel
    @State private var showSiriRecords=false
    var body:some View{
        Form{
            Section("对话"){
                Toggle("自动朗读回复",isOn:$model.autoRead)
                Button("朗读声音"){model.openSpeechSettings()}
                    .accessibilityIdentifier("xt.settings.voice")
            }
            Section("Siri"){
                Button("Siri 记录（仅本机）"){showSiriRecords=true}
                    .accessibilityIdentifier("xt.settings.siriRecords")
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
            .sheet(isPresented:$showSiriRecords){SiriRecordSettingsView()}
    }
}
