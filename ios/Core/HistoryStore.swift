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
        guard FileManager.default.fileExists(atPath:file.path) else{return Snapshot()}
        do{return try JSONDecoder().decode(Snapshot.self,from:Data(contentsOf:file))}
        catch{throw DialogueError.storage}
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
        if mutate{try write(state,to:file)}
        return output
    }
    private func ordered(_ state:Snapshot)->[Dialogue]{state.sessions.sorted{$0.updatedAt>$1.updatedAt}}
    func list()throws->[Dialogue] {
        try transaction(false){ordered($0)}
    }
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
