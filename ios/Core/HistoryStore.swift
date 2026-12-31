import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

actor HistoryStore {
    struct Snapshot: Codable, Sendable {
        var sessions:[Dialogue]=[]
        // Identifier tombstones contain no conversation text; prevent delayed
        // shortcuts or in-flight responses from recreating a deleted session.
        var deletedSessions:[UUID]=[]
    }
    static let shared=HistoryStore()
    private let customDirectory:URL?
    /// Every legitimate writer atomically replaces the file under the same
    /// advisory lock. Both inode identity and nanosecond change/modify times
    /// must match to reuse a decoded snapshot; other writers and corruption
    /// are re-read before any mutation. No conversation data is written here.
    private enum FileIdentity:Equatable {
        case absent
        case file(UInt64,UInt64,Int64,Int64,Int64,Int64,Int64)
    }
    private struct CachedSnapshot {
        let identity:FileIdentity
        let value:Snapshot
    }
    struct ReadResult:Sendable {
        let revision:UInt64
        let sessions:[Dialogue]?
    }
    private var cache:CachedSnapshot?
    private var revision:UInt64=0
    private(set) var decodeCount=0
    private func fileIdentity(_ file:URL)throws->FileIdentity{
        var st=stat()
        guard lstat(file.path,&st)==0 else{
            if errno==ENOENT{return .absent}
            throw DialogueError.storage
        }
        guard (st.st_mode & mode_t(S_IFMT)) == mode_t(S_IFREG) else{throw DialogueError.storage}
        #if canImport(Darwin)
        let m=st.st_mtimespec,c=st.st_ctimespec
        #else
        let m=st.st_mtim,c=st.st_ctim
        #endif
        return .file(UInt64(truncatingIfNeeded:st.st_dev),UInt64(truncatingIfNeeded:st.st_ino),
                     Int64(st.st_size),Int64(m.tv_sec),Int64(m.tv_nsec),Int64(c.tv_sec),Int64(c.tv_nsec))
    }
    init(directory:URL?=nil){customDirectory=directory}
    private func directory()throws->URL{
        var dir:URL
        if let customDirectory{dir=customDirectory}else{
            let root=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
            dir=root.appendingPathComponent("SolarDialogue-private",isDirectory:true)
        }
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:dir.path)
        var properties=URLResourceValues();properties.isExcludedFromBackup=true;try dir.setResourceValues(properties)
        #endif
        return dir
    }
    private func read(_ file:URL)throws->Snapshot{
        let identity=try fileIdentity(file)
        if let cache,cache.identity==identity{return cache.value}
        // Invalidate before reading: a failed or corrupt read must never
        // leave a usable old cache behind.
        cache=nil
        let value:Snapshot
        if identity == .absent{value=Snapshot()}
        else{
            do{
                decodeCount+=1
                value=try JSONDecoder().decode(Snapshot.self,from:Data(contentsOf:file))
            }catch{throw DialogueError.storage}
        }
        revision &+= 1
        cache=CachedSnapshot(identity:identity,value:value)
        return value
    }
    private func write(_ value:Snapshot,to file:URL)throws{
        do{
            let bytes=try JSONEncoder().encode(value)
            #if os(iOS)
            try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
            // The parent directory is already excluded. Mark the replacement too when supported.
            var f=file;var values=URLResourceValues();values.isExcludedFromBackup=true;try? f.setResourceValues(values)
            #else
            try bytes.write(to:file,options:.atomic)
            #endif
        }catch{throw DialogueError.storage}
    }
    private func transaction<T>(_ mutate:Bool,_ block:(inout Snapshot)throws->T)throws->T{
        let dir=try directory(),file=dir.appendingPathComponent("history.json"),mutex=dir.appendingPathComponent("history.lock")
        let fd=open(mutex.path,O_CREAT|O_RDWR,S_IRUSR|S_IWUSR)
        guard fd>=0 else{throw DialogueError.storage};defer{close(fd)}
        guard flock(fd,LOCK_EX)==0 else{throw DialogueError.storage};defer{flock(fd,LOCK_UN)}
        var state=try read(file)
        let output=try block(&state)
        if mutate{
            // Only cache a successful atomic write. Do not use the cache to
            // skip persistence, and don't turn metadata failures after a
            // successful write into an ambiguous user-visible failure.
            try write(state,to:file)
            revision &+= 1
            cache=nil
            if let identity=try? fileIdentity(file),identity != .absent{
                cache=CachedSnapshot(identity:identity,value:state)
            }
        }
        return output
    }
    private func ordered(_ state:Snapshot)->[Dialogue]{state.sessions.sorted{$0.updatedAt>$1.updatedAt}}
    func list()throws->[Dialogue] {
        try transaction(false){ordered($0)}
    }
    /// Check the on-disk identity under lock even when the foreground has
    /// previously loaded history. A nil sessions value means unchanged, not
    /// an empty history; avoid sorting and rebuilding the UI projection.
    func listIfChanged(after observed:UInt64?)throws->ReadResult{
        try transaction(false){state in
            ReadResult(revision:revision,sessions:observed==revision ? nil:ordered(state))
        }
    }
    /// Called on a system memory warning; next read validates and decodes
    /// from the durable file before carrying out another operation.
    func releaseCachedSnapshot(){cache=nil}
    func begin(sessionID:UUID,turnID:UUID,prompt:String,attachmentKind:String?,now:Date=Date())throws->[Dialogue]{
        try transaction(true){state in
            guard !state.deletedSessions.contains(sessionID) else{throw DialogueError.deleted}
            guard !state.sessions.contains(where:{$0.turns.contains(where:{$0.id==turnID})}) else{throw DialogueError.duplicateConflict}
            let turn=Turn(id:turnID,createdAt:now,prompt:prompt,reply:nil,model:nil,provider:nil,attachmentKind:attachmentKind,state:.pending)
            if let i=state.sessions.firstIndex(where:{$0.id==sessionID}){
                state.sessions[i].turns.append(turn);state.sessions[i].updatedAt=now
            }else{state.sessions.append(Dialogue(id:sessionID,createdAt:now,updatedAt:now,turns:[turn]))}
            return ordered(state)
        }
    }
    func complete(sessionID:UUID,turnID:UUID,reply:DialogueReply,now:Date=Date())throws->[Dialogue]{
        try transaction(true){state in
            guard !state.deletedSessions.contains(sessionID),let i=state.sessions.firstIndex(where:{$0.id==sessionID}),let j=state.sessions[i].turns.firstIndex(where:{$0.id==turnID}) else{throw DialogueError.deleted}
            guard state.sessions[i].turns[j].state == .pending else{throw DialogueError.duplicateConflict}
            state.sessions[i].turns[j].reply=reply.reply;state.sessions[i].turns[j].model=reply.model;state.sessions[i].turns[j].provider=reply.provider;state.sessions[i].turns[j].transportTruncated=reply.transportTruncated;state.sessions[i].turns[j].truncated=reply.truncated;state.sessions[i].turns[j].state = .completed
            state.sessions[i].updatedAt=now
            return ordered(state)
        }
    }
    func fail(sessionID:UUID,turnID:UUID,status:Turn.State = .failed,now:Date=Date())throws->[Dialogue]{
        guard [.failed,.cancelledBeforeSend,.unknown].contains(status) else{throw DialogueError.storage}
        return try transaction(true){state in
            guard let i=state.sessions.firstIndex(where:{$0.id==sessionID}),let j=state.sessions[i].turns.firstIndex(where:{$0.id==turnID}),state.sessions[i].turns[j].state == .pending else{return ordered(state)}
            state.sessions[i].turns[j].state = status;state.sessions[i].updatedAt=now
            return ordered(state)
        }
    }
    func delete(_ id:UUID)throws->[Dialogue]{
        try transaction(true){state in
            if !state.deletedSessions.contains(id){state.deletedSessions.append(id)}
            state.sessions.removeAll{$0.id==id}
            return ordered(state)
        }
    }
    func clear()throws->[Dialogue]{
        try transaction(true){state in
            state.deletedSessions=Array(Set(state.deletedSessions+state.sessions.map{$0.id}));state.sessions=[]
            return []
        }
    }
}
