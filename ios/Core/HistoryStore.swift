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
    private struct EncodedSessions {
        let fragments:[UUID:Data]
        let bytes:Int
    }
    private struct CachedSnapshot {
        let identity:FileIdentity
        let value:Snapshot
        let encoded:EncodedSessions?
    }
    private enum Mutation {
        case read,session(UUID),delete(UUID),clear
        var writes:Bool { if case .read=self{return false};return true }
        var changedSession:UUID? { if case let .session(id)=self{return id};return nil }
    }
    // Optional in-memory optimization only. Large snapshots above this cache
    // budget continue to use the same unrestricted atomic JSONEncoder path.
    // This is not a file, history, model-token or response limit.
    private static let maximumEncodedCacheBytes=48*1024*1024
    private static let minimumEncodedCacheSessions=128
    private let encodedCacheEnabled:Bool
    private let encodedCacheBudget:Int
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
    init(directory:URL?=nil,encodedCacheEnabled:Bool=true,encodedCacheByteBudget:Int=48*1024*1024){
        customDirectory=directory;self.encodedCacheEnabled=encodedCacheEnabled
        encodedCacheBudget=max(0,min(encodedCacheByteBudget,Self.maximumEncodedCacheBytes))
    }
    var encodedCacheBytes:Int{cache?.encoded?.bytes ?? 0}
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
        cache=CachedSnapshot(identity:identity,value:value,encoded:nil)
        return value
    }
    /// Reuse only encoding of unchanged sessions from the validated on-disk
    /// cache. Each fragment is encoded by Foundation's same default JSONEncoder;
    /// the resulting file is still exactly Snapshot's ordinary JSON shape.
    /// Duplicate legacy IDs or a cache-budget overflow fall back to encoding the
    /// entire Snapshot, never skip or truncate a session.
    private func encodeFragments(_ state:Snapshot,prior:EncodedSessions?,changed:UUID?)throws->(Data,EncodedSessions)?{
        guard encodedCacheEnabled,state.sessions.count>=Self.minimumEncodedCacheSessions else{return nil}
        let encoder=JSONEncoder(),budget=encodedCacheBudget
        var fragments:[UUID:Data]=[:];fragments.reserveCapacity(state.sessions.count)
        var bytes=0
        for session in state.sessions{
            guard fragments[session.id]==nil else{return nil}
            let fragment:Data
            if session.id != changed,let previous=prior?.fragments[session.id]{fragment=previous}
            else{fragment=try encoder.encode(session)}
            guard fragment.count<=budget-bytes else{return nil}
            bytes+=fragment.count;fragments[session.id]=fragment
        }
        let deleted=try encoder.encode(state.deletedSessions)
        let prefix=Data("{\"sessions\":[".utf8),middle=Data("],\"deletedSessions\":".utf8),suffix=Data("}".utf8)
        var data=Data(capacity:bytes+max(0,state.sessions.count-1)+prefix.count+middle.count+deleted.count+suffix.count)
        data.append(prefix)
        for (i,session) in state.sessions.enumerated(){
            if i>0{data.append(0x2c)}
            guard let fragment=fragments[session.id] else{return nil}
            data.append(fragment)
        }
        data.append(middle);data.append(deleted);data.append(suffix)
        return (data,EncodedSessions(fragments:fragments,bytes:bytes))
    }
    private func shouldTryFragments(identity:FileIdentity)->Bool{
        guard encodedCacheEnabled else{return false}
        if case let .file(_,_,size,_,_,_,_)=identity{return size>=0&&size<=Int64(encodedCacheBudget)}
        return true
    }
    private func write(_ value:Snapshot,to file:URL,prior:CachedSnapshot,mutation:Mutation)throws->EncodedSessions?{
        do{
            let bytes:Data,encoded:EncodedSessions?
            if shouldTryFragments(identity:prior.identity),
               let result=try encodeFragments(value,prior:prior.encoded,changed:mutation.changedSession){
                bytes=result.0;encoded=result.1
            }else{
                bytes=try JSONEncoder().encode(value);encoded=nil
            }
            // Revalidate again after encoding while the shared lock is held.
            // Cooperating writers cannot race; an observed out-of-band change
            // must fail closed rather than overwrite the newer/corrupt bytes.
            guard try fileIdentity(file)==prior.identity else{cache=nil;throw DialogueError.storage}
            #if os(iOS)
            try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
            // The parent directory is already excluded. Mark the replacement too when supported.
            var f=file;var values=URLResourceValues();values.isExcludedFromBackup=true;try? f.setResourceValues(values)
            #else
            try bytes.write(to:file,options:.atomic)
            #endif
            return encoded
        }catch{throw DialogueError.storage}
    }
    private func transaction<T>(_ mutation:Mutation,_ block:(inout Snapshot,inout Bool)throws->T)throws->T{
        let dir=try directory(),file=dir.appendingPathComponent("history.json"),mutex=dir.appendingPathComponent("history.lock")
        let fd=open(mutex.path,O_CREAT|O_RDWR,S_IRUSR|S_IWUSR)
        guard fd>=0 else{throw DialogueError.storage};defer{close(fd)}
        guard flock(fd,LOCK_EX)==0 else{throw DialogueError.storage};defer{flock(fd,LOCK_UN)}
        var state=try read(file),shouldWrite=mutation.writes
        let output=try block(&state,&shouldWrite)
        if shouldWrite{
            // Same atomic durable write and protection; no-op transitions
            // may skip replacement only after the validated locked read.
            guard let prior=cache else{throw DialogueError.storage}
            let encoded=try write(state,to:file,prior:prior,mutation:mutation)
            revision &+= 1
            cache=nil
            if let identity=try? fileIdentity(file),identity != .absent{
                cache=CachedSnapshot(identity:identity,value:state,encoded:encoded)
            }
        }
        return output
    }
    private func ordered(_ state:Snapshot)->[Dialogue]{state.sessions.sorted{$0.updatedAt>$1.updatedAt}}
    func list()throws->[Dialogue] {
        try transaction(.read){state,_ in ordered(state)}
    }
    /// Check the on-disk identity under lock even when the foreground has
    /// previously loaded history. A nil sessions value means unchanged, not
    /// an empty history; avoid sorting and rebuilding the UI projection.
    func listIfChanged(after observed:UInt64?)throws->ReadResult{
        try transaction(.read){state,_ in
            ReadResult(revision:revision,sessions:observed==revision ? nil:ordered(state))
        }
    }
    /// Called on a system memory warning; next read validates and decodes
    /// from the durable file before carrying out another operation.
    func releaseCachedSnapshot(){cache=nil}
    func begin(sessionID:UUID,turnID:UUID,prompt:String,attachmentKind:String?,now:Date=Date())throws->[Dialogue]{
        try transaction(.session(sessionID)){state,_ in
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
        try transaction(.session(sessionID)){state,_ in
            guard !state.deletedSessions.contains(sessionID),let i=state.sessions.firstIndex(where:{$0.id==sessionID}),let j=state.sessions[i].turns.firstIndex(where:{$0.id==turnID}) else{throw DialogueError.deleted}
            guard state.sessions[i].turns[j].state == .pending else{throw DialogueError.duplicateConflict}
            state.sessions[i].turns[j].reply=reply.reply;state.sessions[i].turns[j].model=reply.model;state.sessions[i].turns[j].provider=reply.provider;state.sessions[i].turns[j].transportTruncated=reply.transportTruncated;state.sessions[i].turns[j].truncated=reply.truncated;state.sessions[i].turns[j].state = .completed
            state.sessions[i].updatedAt=now
            return ordered(state)
        }
    }
    func fail(sessionID:UUID,turnID:UUID,status:Turn.State = .failed,now:Date=Date())throws->[Dialogue]{
        guard [.failed,.cancelledBeforeSend,.unknown].contains(status) else{throw DialogueError.storage}
        return try transaction(.session(sessionID)){state,shouldWrite in
            guard let i=state.sessions.firstIndex(where:{$0.id==sessionID}),let j=state.sessions[i].turns.firstIndex(where:{$0.id==turnID}),state.sessions[i].turns[j].state == .pending else{shouldWrite=false;return ordered(state)}
            state.sessions[i].turns[j].state = status;state.sessions[i].updatedAt=now
            return ordered(state)
        }
    }
    func delete(_ id:UUID)throws->[Dialogue]{
        try transaction(.delete(id)){state,shouldWrite in
            if state.deletedSessions.contains(id) && !state.sessions.contains(where:{$0.id==id}){shouldWrite=false;return ordered(state)}
            if !state.deletedSessions.contains(id){state.deletedSessions.append(id)}
            state.sessions.removeAll{$0.id==id}
            return ordered(state)
        }
    }
    func clear()throws->[Dialogue]{
        try transaction(.clear){state,shouldWrite in
            if state.sessions.isEmpty&&Set(state.deletedSessions).count==state.deletedSessions.count{shouldWrite=false;return []}
            state.deletedSessions=Array(Set(state.deletedSessions+state.sessions.map{$0.id}));state.sessions=[]
            return []
        }
    }
}
