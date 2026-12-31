import Foundation

/// Only generic task categories are persisted, never task text or model,
/// browser, repository, API or account identifiers.
enum WorkbenchRecentTaskKind:String,Codable,Sendable {
    case browser,github,browserAndGitHub,other
    var title:String {
        switch self {
        case .browser:return "浏览器任务"
        case .github:return "GitHub 任务"
        case .browserAndGitHub:return "浏览器与 GitHub 任务"
        case .other:return "工作台任务"
        }
    }
    init(scope:WorkbenchScope) {
        switch (!scope.hosts.isEmpty,!scope.repositories.isEmpty) {
        case (true,true):self = .browserAndGitHub
        case (true,false):self = .browser
        case (false,true):self = .github
        case (false,false):self = .other
        }
    }
}
enum WorkbenchRecentTaskPhase:String,Codable,Sendable {
    case starting,ready,planning,awaitingApproval,executing,paused,handoff,completed,cancelled,failed,interrupted
    var label:String {
        switch self {
        case .starting:return "正在建立"
        case .ready:return "准备下一步"
        case .planning:return "模型规划中"
        case .awaitingApproval:return "等待批准"
        case .executing:return "工具执行中"
        case .paused:return "等待继续确认"
        case .handoff:return "等待人工接管"
        case .completed:return "已结束"
        case .cancelled:return "已取消"
        case .failed:return "未完成"
        case .interrupted:return "已中断（未恢复）"
        }
    }
    var isTerminal:Bool {
        [.completed,.cancelled,.failed,.interrupted].contains(self)
    }
    init?(_ phase:WorkbenchPhase) {
        switch phase {
        case .idle:return nil
        case .ready:self = .ready
        case .planning:self = .planning
        case .awaitingApproval:self = .awaitingApproval
        case .executing:self = .executing
        case .paused:self = .paused
        case .handoff:self = .handoff
        case .completed:self = .completed
        case .cancelled:self = .cancelled
        case .failed:self = .failed
        }
    }
}
struct WorkbenchRecentTask:Identifiable,Codable,Equatable,Sendable {
    let id:UUID
    let kind:WorkbenchRecentTaskKind
    var phase:WorkbenchRecentTaskPhase
    let startedAt:Date
    var updatedAt:Date
    fileprivate var sequence:UInt64
    var title:String {kind.title}
}
/// App-only, actor-serialized, atomic local snapshot. The sequence assigned by
/// the presentation prevents delayed state saves from reviving a stopped task.
/// Nothing here is sent to a model, restored as a running task or replayed.
actor WorkbenchRecentTaskStore {
    static let shared=WorkbenchRecentTaskStore()
    static let didChange=Notification.Name("XTWorkbenchRecentTaskStore.didChange")
    private let customDirectory:URL?
    private var cached:[WorkbenchRecentTask]?
    // Retain only recent *display summaries*. No model or execution quota.
    private static let retainedCount=8
    init(directory:URL?=nil){customDirectory=directory}
    private func directory()throws->URL {
        var dir:URL
        if let customDirectory {dir=customDirectory}
        else {
            let root=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
            dir=root.appendingPathComponent("SolarWorkbench-private",isDirectory:true)
        }
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        let values=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard values.isDirectory==true,values.isSymbolicLink != true else{throw DialogueError.storage}
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:dir.path)
        var properties=URLResourceValues();properties.isExcludedFromBackup=true;try dir.setResourceValues(properties)
        #else
        try FileManager.default.setAttributes([.posixPermissions:0o700],ofItemAtPath:dir.path)
        #endif
        return dir
    }
    private func save(_ summaries:[WorkbenchRecentTask],to file:URL)throws {
        let bytes=try JSONEncoder().encode(summaries)
        #if os(iOS)
        try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
        var protectedFile=file;var properties=URLResourceValues();properties.isExcludedFromBackup=true
        try protectedFile.setResourceValues(properties)
        #else
        try bytes.write(to:file,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
        #endif
    }
    private static func sorted(_ items:[WorkbenchRecentTask])->[WorkbenchRecentTask] {
        Array(items.sorted {
            if $0.updatedAt != $1.updatedAt{return $0.updatedAt > $1.updatedAt}
            if $0.startedAt != $1.startedAt{return $0.startedAt > $1.startedAt}
            return $0.id.uuidString < $1.id.uuidString
        }.prefix(retainedCount))
    }
    private func readInitial(file:URL,now:Date)throws->[WorkbenchRecentTask] {
        if let cached{return cached}
        guard FileManager.default.fileExists(atPath:file.path) else {
            cached=[];return []
        }
        let values=try file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
        guard values.isRegularFile==true,values.isSymbolicLink != true,(values.fileSize ?? 0)<=64*1024 else{throw DialogueError.storage}
        var items=try JSONDecoder().decode([WorkbenchRecentTask].self,from:Data(contentsOf:file))
        guard Set(items.map(\.id)).count==items.count,items.count<=Self.retainedCount else{throw DialogueError.storage}
        var changed=false
        // The shared actor is freshly created once per app launch. Existing
        // non-terminal entries are interrupted, never resumed or reissued.
        for index in items.indices where !items[index].phase.isTerminal {
            items[index].phase = .interrupted
            items[index].updatedAt=max(items[index].updatedAt,now)
            changed=true
        }
        let result=Self.sorted(items)
        if changed {try save(result,to:file)}
        cached=result;return result
    }
    func loadRecent()throws->[WorkbenchRecentTask] {
        let file=try directory().appendingPathComponent("recent.json")
        return try readInitial(file:file,now:Date())
    }
    func record(id:UUID,kind:WorkbenchRecentTaskKind,phase:WorkbenchRecentTaskPhase,
                startedAt:Date,updatedAt:Date,sequence:UInt64)throws {
        let file=try directory().appendingPathComponent("recent.json")
        var items=try readInitial(file:file,now:updatedAt)
        let latest=WorkbenchRecentTask(id:id,kind:kind,phase:phase,startedAt:startedAt,
                                      updatedAt:max(updatedAt,startedAt),sequence:sequence)
        if let index=items.firstIndex(where:{$0.id==id}) {
            let old=items[index]
            guard old.sequence<sequence,old.kind==kind,old.startedAt==startedAt,old.phase != .interrupted,
                  !old.phase.isTerminal || phase.isTerminal else{return}
            var event=latest;event.updatedAt=max(old.updatedAt,event.updatedAt);items[index]=event
        } else {items.append(latest)}
        let next=Self.sorted(items)
        if let cached,cached==next{return}
        try save(next,to:file)
        cached=next
        NotificationCenter.default.post(name:Self.didChange,object:nil)
    }
}
