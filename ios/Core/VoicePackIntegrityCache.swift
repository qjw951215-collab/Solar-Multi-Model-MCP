import Foundation

/// In-process memoization only. The full pinned SHA-256 is still checked on
/// first use after launch, after changes, and during every download. App-owned
/// immutable pack files are never reused if file identities/metadata change.
/// No persistent proof, credentials, prompts, or synthesized speech are stored.
actor VoicePackIntegrityCache{
    private struct Stamp:Equatable{
        let bytes:Int64
        let inode:UInt64
        let modified:Date
        let created:Date
    }
    private struct Entry{let directory:URL;let files:[Stamp]}
    private var entries:[OfflineVoicePack:Entry]=[:]
    static let shared=VoicePackIntegrityCache()
    private func signature(_ spec:VoicePackManifest,root:URL)throws->[Stamp]?{
        let dir=VoicePackDisk.directory(spec,root:root)
        let directory=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard directory.isDirectory==true,directory.isSymbolicLink != true else{throw VoicePackError.missing}
        var result:[Stamp]=[]
        for file in spec.files{
            try Task.checkCancellation()
            let url=dir.appendingPathComponent(file.path)
            let info=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey,.contentModificationDateKey,.creationDateKey])
            let attributes=try FileManager.default.attributesOfItem(atPath:url.path)
            guard info.isRegularFile==true,info.isSymbolicLink != true,Int64(info.fileSize ?? -1)==file.bytes else{throw VoicePackError.invalidFile}
            guard let inode=(attributes[.systemFileNumber] as? NSNumber)?.uint64Value,
                  let modified=info.contentModificationDate,let created=info.creationDate else{return nil}
            result.append(Stamp(bytes:file.bytes,inode:inode,modified:modified,created:created))
        }
        return result
    }
    /// Only called immediately after VoicePackDisk.install atomically activates
    /// the already fully checked pack. Cache metadata is never written to disk.
    func rememberVerifiedInstall(_ spec:VoicePackManifest,root:URL){
        let dir=VoicePackDisk.directory(spec,root:root)
        if let stamps=try? signature(spec,root:root){entries[spec.pack]=Entry(directory:dir,files:stamps)}
    }
    func invalidate(_ pack:OfflineVoicePack){entries.removeValue(forKey:pack)}
    func prepare(_ spec:VoicePackManifest,root:URL)throws->URL{
        try Task.checkCancellation()
        try VoicePackDisk.validate(spec)
        let dir=VoicePackDisk.directory(spec,root:root)
        let before=try signature(spec,root:root)
        if let before,let known=entries[spec.pack],known.directory==dir,known.files==before{return dir}
        entries.removeValue(forKey:spec.pack)
        _ = try VoicePackDisk.verifyInstalled(spec,root:root)
        try Task.checkCancellation()
        let after=try signature(spec,root:root)
        if let before,let after{
            guard before==after else{throw VoicePackError.invalidFile}
            entries[spec.pack]=Entry(directory:dir,files:after)
        }
        return dir
    }
}
