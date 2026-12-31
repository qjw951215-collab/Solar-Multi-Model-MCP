import Foundation

/// Projects organize local conversation identifiers only. They never copy
/// message bodies, credentials, browser data or submit extra model context.
struct XTLocalProject: Codable, Identifiable, Equatable, Sendable {
    let id:UUID
    var name:String
    let createdAt:Date
    var conversationIDs:[UUID]
}

actor XTProjectStore {
    enum Failure: LocalizedError {
        case emptyName, missing, storage
        var errorDescription:String? {
            switch self {
            case .emptyName:return "请输入项目名称。"
            case .missing:return "该项目已经不存在。"
            case .storage:return "无法安全读取或保存本机项目，原有记录未被覆盖。"
            }
        }
    }
    static let shared=XTProjectStore()
    private let customDirectory:URL?
    init(directory:URL?=nil){customDirectory=directory}

    func list()throws->[XTLocalProject]{
        try read(at:location())
    }
    func create(name:String)throws->[XTLocalProject]{
        let clean=try validatedName(name)
        return try mutate{projects in
            projects.insert(XTLocalProject(id:UUID(),name:clean,createdAt:Date(),conversationIDs:[]),at:0)
        }
    }
    func rename(_ id:UUID,name:String)throws->[XTLocalProject]{
        let clean=try validatedName(name)
        return try mutate{projects in
            guard let index=projects.firstIndex(where:{$0.id==id}) else{throw Failure.missing}
            projects[index].name=clean
        }
    }
    func addConversation(_ conversation:UUID,to id:UUID)throws->[XTLocalProject]{
        try mutate{projects in
            guard let index=projects.firstIndex(where:{$0.id==id}) else{throw Failure.missing}
            if !projects[index].conversationIDs.contains(conversation){
                projects[index].conversationIDs.append(conversation)
            }
        }
    }
    func removeConversation(_ conversation:UUID,from id:UUID)throws->[XTLocalProject]{
        try mutate{projects in
            guard let index=projects.firstIndex(where:{$0.id==id}) else{throw Failure.missing}
            projects[index].conversationIDs.removeAll{$0==conversation}
        }
    }
    /// Delete the organizer only; linked conversations and history remain intact.
    func remove(_ id:UUID)throws->[XTLocalProject]{
        try mutate{projects in projects.removeAll{$0.id==id}}
    }
    private func validatedName(_ name:String)throws->String{
        let clean=name.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !clean.isEmpty else{throw Failure.emptyName}
        return String(clean.prefix(100))
    }
    private func location()throws->URL{
        var directory:URL
        if let customDirectory{directory=customDirectory}
        else{
            let root=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
            directory=root.appendingPathComponent("SolarDialogue-private",isDirectory:true)
        }
        try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:directory.path)
        var values=URLResourceValues();values.isExcludedFromBackup=true;try directory.setResourceValues(values)
        #endif
        return directory.appendingPathComponent("workbench-projects.json")
    }
    private func read(at file:URL)throws->[XTLocalProject]{
        guard FileManager.default.fileExists(atPath:file.path) else{return []}
        do{
            let result=try JSONDecoder().decode([XTLocalProject].self,from:Data(contentsOf:file))
            guard Set(result.map(\.id)).count==result.count else{throw Failure.storage}
            return result
        }catch{throw Failure.storage}
    }
    private func mutate(_ body:(inout [XTLocalProject])throws->Void)throws->[XTLocalProject]{
        let file=try location()
        var value=try read(at:file)
        try body(&value)
        do{
            let bytes=try JSONEncoder().encode(value)
            #if os(iOS)
            try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
            var target=file,properties=URLResourceValues();properties.isExcludedFromBackup=true;try? target.setResourceValues(properties)
            #else
            try bytes.write(to:file,options:.atomic)
            #endif
        }catch{throw Failure.storage}
        return value
    }
}

/// Project UI projection performs history membership scans once per input
/// revision away from MainActor. The lazy UI receives only IDs and titles.
struct XTProjectDialogueRow:Identifiable,Equatable,Sendable {
    let id:UUID
    let title:String
}
struct XTProjectProjection:Sendable {
    let counts:[UUID:Int]
    let projectID:UUID?
    let linked:[XTProjectDialogueRow]
    let choices:[XTProjectDialogueRow]
    static let empty=Self(counts:[:],projectID:nil,linked:[],choices:[])
    static func make(projects:[XTLocalProject],sessions:[Dialogue],selectedID:UUID?)->Self{
        let present=Set(sessions.map(\.id))
        var counts:[UUID:Int]=[:]
        var selectedSet:Set<UUID>?
        for project in projects{
            if Task.isCancelled{return .empty}
            let ids=Set(project.conversationIDs)
            counts[project.id]=ids.intersection(present).count
            if project.id==selectedID{selectedSet=ids}
        }
        guard let selectedSet else{return Self(counts:counts,projectID:nil,linked:[],choices:[])}
        var linked:[XTProjectDialogueRow]=[],choices:[XTProjectDialogueRow]=[]
        for session in sessions{
            if Task.isCancelled{return .empty}
            let row=XTProjectDialogueRow(id:session.id,title:session.title)
            if selectedSet.contains(session.id){linked.append(row)}else{choices.append(row)}
        }
        return Self(counts:counts,projectID:selectedID,linked:linked,choices:choices)
    }
}
