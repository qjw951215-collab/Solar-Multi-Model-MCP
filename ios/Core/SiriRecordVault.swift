import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

struct SiriRecordTurn:Codable,Identifiable,Equatable,Sendable {
    let id:UUID
    let generatedAt:Date
    let question:String
    let answer:String
}
struct SiriRecordSession:Codable,Identifiable,Equatable,Sendable {
    let id:UUID
    let startedAt:Date
    var updatedAt:Date
    var turns:[SiriRecordTurn]
    var title:String {String((turns.first?.question ?? "Siri 对话").prefix(40)).replacingOccurrences(of:"\n",with:" ")}
}
struct SiriRecordSnapshot:Sendable {
    let enabled:Bool
    let sessions:[SiriRecordSession]
    let writeFailed:Bool
}
/// Deliberately separate from normal chat. Explicit opt-in is durable across
/// app and intent hosts; a generation revokes in-flight permits on disable,
/// deletion or clearing. Complete generated turns only, no model credentials,
/// no pending/failed answer placeholders, no replay, no cloud backup.
actor SiriRecordVault {
    struct Permit:Sendable,Equatable {
        fileprivate let generation:UUID
        let sessionID:UUID
    }
    enum AppendResult:Equatable,Sendable {case saved,notRecorded,failed}
    private struct Configuration:Codable {
        var enabled=false
        var generation=UUID()
    }
    static let shared=SiriRecordVault()
    private let customDirectory:URL?
    private var localFailure=false
    private static let failureKey="XT.siriRecordWriteFailed"
    init(directory:URL?=nil){customDirectory=directory}
    private var writeFailed:Bool {
        localFailure || (customDirectory==nil && UserDefaults.standard.bool(forKey:Self.failureKey))
    }
    private func noteFailure(){
        localFailure=true
        if customDirectory==nil {UserDefaults.standard.set(true,forKey:Self.failureKey)}
    }
    func acknowledgeFailure(){
        localFailure=false
        if customDirectory==nil {UserDefaults.standard.removeObject(forKey:Self.failureKey)}
    }
    private func path()throws->URL {
        if let customDirectory{return customDirectory}
        guard let root=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first else{throw DialogueError.storage}
        return root.appendingPathComponent("SolarSiriRecords-private",isDirectory:true)
    }
    private func protectDirectory(_ location:URL)throws {
        var dir=location
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        let values=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard values.isDirectory==true,values.isSymbolicLink != true else{throw DialogueError.storage}
        #if os(iOS)
        try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:dir.path)
        var properties=URLResourceValues();properties.isExcludedFromBackup=true;try dir.setResourceValues(properties)
        #else
        try FileManager.default.setAttributes([.posixPermissions:0o700],ofItemAtPath:dir.path)
        #endif
    }
    private func locked<T>(_ dir:URL,_ action:()throws->T)throws->T {
        let metadata=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard metadata.isDirectory==true,metadata.isSymbolicLink != true else{throw DialogueError.storage}
        let lock=dir.appendingPathComponent("records.lock")
        let fd=open(lock.path,O_CREAT|O_RDWR|O_NOFOLLOW,S_IRUSR|S_IWUSR)
        guard fd>=0 else{throw DialogueError.storage}
        defer{close(fd)}
        guard flock(fd,LOCK_EX)==0 else{throw DialogueError.storage}
        defer{flock(fd,LOCK_UN)}
        return try action()
    }
    private func read<T:Decodable>(_ type:T.Type,at file:URL)throws->T? {
        guard FileManager.default.fileExists(atPath:file.path) else{return nil}
        let values=try file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey])
        guard values.isRegularFile==true,values.isSymbolicLink != true else{throw DialogueError.storage}
        return try JSONDecoder().decode(type,from:Data(contentsOf:file))
    }
    private func write<T:Encodable>(_ data:T,to file:URL)throws {
        let bytes=try JSONEncoder().encode(data)
        #if os(iOS)
        try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
        // The containing directory is already excluded from backup. Do not
        // report a successful atomic write as failed due to redundant metadata.
        var protectedFile=file;var properties=URLResourceValues();properties.isExcludedFromBackup=true
        try? protectedFile.setResourceValues(properties)
        #else
        try bytes.write(to:file,options:.atomic)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
        #endif
    }
    private func configFile(_ dir:URL)->URL{dir.appendingPathComponent("configuration.json")}
    private func recordsDir(_ dir:URL)->URL{dir.appendingPathComponent("sessions",isDirectory:true)}
    private func sessionFile(_ dir:URL,_ id:UUID)->URL{recordsDir(dir).appendingPathComponent(id.uuidString+".json")}
    private func config(_ dir:URL)throws->Configuration {try read(Configuration.self,at:configFile(dir)) ?? Configuration()}
    /// Called once per new invocation. An absent setting defaults OFF, does
    /// not create files, and cannot be silently enabled by a model or intent.
    func begin()->Permit? {
        do {
            let dir=try path()
            guard FileManager.default.fileExists(atPath:configFile(dir).path) else{return nil}
            return try locked(dir){
                let cfg=try config(dir)
                guard cfg.enabled,!Task.isCancelled else{return nil}
                return Permit(generation:cfg.generation,sessionID:UUID())
            }
        }catch{noteFailure();return nil}
    }
    /// Receives a complete, authorized model result BEFORE asking for the
    /// next value, so a later Siri dismissal does not discard that result.
    /// "Generated" is accurate; Siri alone controls display/spoken history.
    func append(permit:Permit,turn:SiriRecordTurn,expectedVoiceGeneration:String?) -> AppendResult {
        guard !Task.isCancelled,!turn.question.isEmpty,!turn.answer.isEmpty else{return .notRecorded}
        do {
            let dir=try path()
            guard FileManager.default.fileExists(atPath:configFile(dir).path) else{return .notRecorded}
            return try locked(dir){
                let cfg=try config(dir)
                guard cfg.enabled,cfg.generation==permit.generation,!Task.isCancelled else{return .notRecorded}
                // Real intent and foreground route changes share the same
                // generation. Test fixtures use independent temporary vaults.
                guard customDirectory != nil || VoiceConnectionGeneration.current()==expectedVoiceGeneration else{return .notRecorded}
                try protectDirectory(recordsDir(dir))
                let file=sessionFile(dir,permit.sessionID)
                var session=try read(SiriRecordSession.self,at:file) ??
                    SiriRecordSession(id:permit.sessionID,startedAt:turn.generatedAt,updatedAt:turn.generatedAt,turns:[])
                guard session.id==permit.sessionID else{throw DialogueError.storage}
                if let duplicate=session.turns.first(where:{$0.id==turn.id}) {
                    guard duplicate==turn else{throw DialogueError.duplicateConflict}
                    return .saved
                }
                guard !Task.isCancelled,customDirectory != nil || VoiceConnectionGeneration.current()==expectedVoiceGeneration else{return .notRecorded}
                session.turns.append(turn);session.updatedAt=max(session.updatedAt,turn.generatedAt)
                try write(session,to:file)
                return .saved
            }
        }catch{noteFailure();return .failed}
    }
    func setEnabled(_ enabled:Bool)throws {
        do {
            let dir=try path();try protectDirectory(dir)
            try locked(dir){
                var cfg=try config(dir)
                guard cfg.enabled != enabled else{return}
                cfg.enabled=enabled;cfg.generation=UUID()
                try write(cfg,to:configFile(dir))
            }
        }catch{throw error}
    }
    private func sessionFiles(_ dir:URL)throws->[URL] {
        let records=recordsDir(dir)
        guard FileManager.default.fileExists(atPath:records.path) else{return []}
        let metadata=try records.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard metadata.isDirectory==true,metadata.isSymbolicLink != true else{throw DialogueError.storage}
        return try FileManager.default.contentsOfDirectory(at:records,includingPropertiesForKeys:nil).filter{
            $0.pathExtension=="json" && UUID(uuidString:$0.deletingPathExtension().lastPathComponent) != nil
        }
    }
    func snapshot()throws->SiriRecordSnapshot {
        do {
            let dir=try path()
            guard FileManager.default.fileExists(atPath:configFile(dir).path) else {
                guard !FileManager.default.fileExists(atPath:recordsDir(dir).path) else{throw DialogueError.storage}
                return .init(enabled:false,sessions:[],writeFailed:writeFailed)
            }
            return try locked(dir){
                let cfg=try config(dir)
                let sessions=try sessionFiles(dir).map { file -> SiriRecordSession in
                    guard let session=try read(SiriRecordSession.self,at:file),
                          session.id.uuidString==file.deletingPathExtension().lastPathComponent else{throw DialogueError.storage}
                    return session
                }.sorted{$0.updatedAt>$1.updatedAt}
                return .init(enabled:cfg.enabled,sessions:sessions,writeFailed:writeFailed)
            }
        }catch{throw error}
    }
    /// Delete invalidates all currently live permits. Even if Siri is still
    /// running, an old result cannot re-create deleted record files.
    func delete(_ id:UUID)throws {try removeSessions(only:id)}
    func clear()throws {try removeSessions(only:nil)}
    private func removeSessions(only id:UUID?)throws {
        do {
            let dir=try path()
            guard FileManager.default.fileExists(atPath:dir.path) else{return}
            try locked(dir){
                // Explicit clearing can recover from a damaged preference,
                // restoring the safe default (off), never an enabled guess.
                var cfg=(try? config(dir)) ?? Configuration();cfg.generation=UUID()
                try write(cfg,to:configFile(dir))
                for file in try sessionFiles(dir) {
                    if let id,file.deletingPathExtension().lastPathComponent != id.uuidString {continue}
                    try FileManager.default.removeItem(at:file)
                }
            }
        }catch{throw error}
    }
}
