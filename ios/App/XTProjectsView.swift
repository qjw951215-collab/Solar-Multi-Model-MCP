import SwiftUI

struct XTProjectsView:View{
    @ObservedObject var library:XTProjectLibrary
    @ObservedObject var model:DialogueModel
    @Binding var selectedID:UUID?
    let openChat:(UUID)->Void
    @State private var editingName=""
    @State private var creating=false
    @State private var renaming:XTLocalProject?
    @State private var deleting:XTLocalProject?
    @State private var linking=false
    @State private var projection=XTProjectProjection.empty
    @ScaledMetric(relativeTo:.body) private var rowIconBox:CGFloat=36
    private struct ProjectionKey:Equatable{
        let projects:Int
        let history:Int
        let selected:UUID?
    }
    private var projectionKey:ProjectionKey{ProjectionKey(projects:library.revision,history:model.historyRevision,selected:selectedID)}
    private var selected:XTLocalProject?{library.projects.first{$0.id==selectedID}}
    var body:some View{
        List{
            if let item=selected {
                Section {
                    Button{
                        linking=true
                    }label:{
                        Label("关联已有对话",systemImage:"link").font(.headline)
                            .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).contentShape(Rectangle())
                    }.disabled(model.sessions.isEmpty || library.busy).accessibilityIdentifier("xt.projects.link")
                    if projection.projectID==item.id {
                        if projection.linked.isEmpty{
                            Label("尚未关联对话",systemImage:"bubble.left").font(.subheadline).foregroundStyle(.secondary)
                                .padding(.vertical,6)
                        }
                        ForEach(projection.linked){dialogue in
                            Button{openChat(dialogue.id)}label:{
                                HStack(alignment:.center,spacing:10){
                                    Image(systemName:"bubble.left").foregroundStyle(.secondary)
                                    Text(dialogue.title).font(.body).lineLimit(3)
                                    Spacer(minLength:4)
                                    Image(systemName:"chevron.right").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                                }.frame(maxWidth:.infinity,minHeight:44,alignment:.leading).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                                .swipeActions{Button("取消关联",role:.destructive){library.unlink(dialogue.id,from:item.id)}}
                        }
                    }else{ProgressView("正在读取…")}
                } header:{Text("已关联对话")} footer:{Text("项目只组织本机对话，不会自动向模型或第三方发送其他会话内容。")}
            }else{
                Section {
                    Button{
                        editingName="";creating=true
                    }label:{
                        Label("新建项目",systemImage:"plus").font(.headline)
                            .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).contentShape(Rectangle())
                    }.accessibilityIdentifier("xt.projects.create").disabled(library.busy)
                    if library.projects.isEmpty{
                        VStack(alignment:.leading,spacing:5){
                            Label("尚未创建项目",systemImage:"folder").font(.subheadline.weight(.medium))
                            Text("创建项目后可关联本机对话，方便再次打开。").font(.caption)
                        }.foregroundStyle(.secondary).padding(.vertical,6)
                    }
                    ForEach(library.projects){item in
                        Button{selectedID=item.id}label:{
                            HStack(spacing:12){
                                Image(systemName:"folder").foregroundStyle(.secondary).font(.body)
                                    .frame(width:rowIconBox,height:rowIconBox)
                                    .background(Color.primary.opacity(0.06),in:RoundedRectangle(cornerRadius:11))
                                VStack(alignment:.leading,spacing:4){
                                    Text(item.name).font(.body.weight(.medium)).lineLimit(3)
                                    Text(projection.counts[item.id].map{"\($0) 个关联对话"} ?? "正在读取…").font(.caption).foregroundStyle(.secondary)
                                }.frame(maxWidth:.infinity,alignment:.leading)
                                Image(systemName:"chevron.right").font(.caption.weight(.medium)).foregroundStyle(.secondary)
                            }.frame(minHeight:44).contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityIdentifier("xt.projects.item."+item.id.uuidString)
                        .contextMenu{
                            Button("重命名",systemImage:"pencil"){editingName=item.name;renaming=item}
                            Button("删除项目",systemImage:"trash",role:.destructive){deleting=item}
                        }
                        .swipeActions{
                            Button("删除",role:.destructive){deleting=item}
                        }
                    }
                }header:{Text("本机项目")} footer:{Text("项目仅保存在本机；删除项目不会删除对话历史。")}
            }
            if let failure=library.failure{
                Text(failure).foregroundStyle(.red).font(.caption)
            }
            if library.busy{ProgressView()}
        }
        .listStyle(.insetGrouped).scrollContentBackground(.hidden)
        .task(id:projectionKey){
            let key=projectionKey,items=library.projects,sessions=model.sessions,selected=selectedID
            let worker=Task.detached(priority:.userInitiated){XTProjectProjection.make(projects:items,sessions:sessions,selectedID:selected)}
            let result=await withTaskCancellationHandler(operation:{await worker.value},onCancel:{worker.cancel()})
            guard !Task.isCancelled,key==projectionKey else{return}
            projection=result
        }
        .alert("新建项目",isPresented:$creating){
            TextField("项目名称",text:$editingName).accessibilityIdentifier("xt.projects.name")
            Button("创建"){library.create(editingName)}.disabled(editingName.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            Button("取消",role:.cancel){}
        }
        .alert("重命名项目",isPresented:Binding(get:{renaming != nil},set:{if !$0{renaming=nil}})){
            TextField("项目名称",text:$editingName)
            Button("保存"){if let item=renaming{library.rename(item.id,name:editingName)};renaming=nil}
            Button("取消",role:.cancel){renaming=nil}
        }
        .confirmationDialog("删除这个项目？",isPresented:Binding(get:{deleting != nil},set:{if !$0{deleting=nil}}),titleVisibility:.visible){
            Button("删除项目",role:.destructive){
                if let item=deleting{library.delete(item.id);if selectedID==item.id{selectedID=nil}}
                deleting=nil
            }
        }message:{Text("保留所有历史对话。")}
        .sheet(isPresented:$linking){
            NavigationStack{
                List{
                    if let item=selected{
                        if projection.projectID==item.id{
                            if projection.choices.isEmpty{Text("所有可用对话均已关联").foregroundStyle(.secondary)}
                            ForEach(projection.choices){dialogue in
                                Button{library.link(dialogue.id,to:item.id);linking=false}label:{
                                    Text(dialogue.title).font(.body).lineLimit(3)
                                        .frame(maxWidth:.infinity,minHeight:44,alignment:.leading).contentShape(Rectangle())
                                }
                            }
                        }else{ProgressView("正在读取…")}
                    }
                }.navigationTitle("关联对话")
                 .toolbar{ToolbarItem(placement:.cancellationAction){Button("取消"){linking=false}}}
            }
        }
    }
}
