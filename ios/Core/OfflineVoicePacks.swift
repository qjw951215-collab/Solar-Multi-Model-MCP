import Foundation
import CryptoKit

enum OfflineVoicePack: String, CaseIterable, Identifiable, Sendable {
 case mandarin, taiwan
 var id:String{rawValue}
 var title:String{self == .taiwan ? "台湾国语 · 自然女声":"普通话 · 自然女声"}
 var source:String{self == .taiwan ? "BreezyVoice · female_zh":"Kokoro · zf_001"}
 var sampleRate:Double{self == .taiwan ? 22050:24000}
 var locale:String{self == .taiwan ? "zh-TW":"zh-CN"}
 var manifest:VoicePackManifest{self == .taiwan ? VoicePackCatalog.taiwan:VoicePackCatalog.mandarin}
}
struct VoicePackFile:Sendable{
 let path:String
 let bytes:Int64
 let sha256:String
 init(_ path:String,_ bytes:Int64,_ sha256:String){self.path=path;self.bytes=bytes;self.sha256=sha256}
 var isValid:Bool{
  let parts=path.split(separator:"/",omittingEmptySubsequences:false)
  let ext=(path as NSString).pathExtension.lowercased()
  return !parts.isEmpty && parts.allSatisfy{ !$0.isEmpty && $0 != "." && $0 != ".." && $0.utf8.allSatisfy{(48...57).contains($0)||(65...90).contains($0)||(97...122).contains($0)||$0==45||$0==95||$0==46} } &&
  (path=="LICENSE" || ["onnx","f16","f32","json","tiktoken","bin","fst","txt","utf8","dict","model"].contains(ext)) &&
  bytes>0 && sha256.utf8.count==64 && sha256.utf8.allSatisfy{(48...57).contains($0)||(97...102).contains($0)}
 }
}
struct VoicePackManifest:Sendable{
 let pack:OfflineVoicePack
 let repository:String
 let revision:String
 let files:[VoicePackFile]
 var bytes:Int64{files.reduce(0){$0+$1.bytes}}
 func url(for file:VoicePackFile)throws->URL{
  guard file.isValid,files.contains(where:{$0.path==file.path && $0.sha256==file.sha256 && $0.bytes==file.bytes}),
   revision.utf8.count==40,revision.utf8.allSatisfy({(48...57).contains($0)||(97...102).contains($0)}),
   let url=URL(string:"https://huggingface.co/\(repository)/resolve/\(revision)/\(file.path)"),
   url.scheme=="https",url.host=="huggingface.co",url.user==nil,url.password==nil,url.query==nil,url.fragment==nil else{throw VoicePackError.invalidManifest}
  return url
 }
}
enum VoicePackError:LocalizedError{
 case invalidManifest, invalidFile, checksum, network, storage, unsupported, engine, missing, tooLong
 var errorDescription:String?{
  switch self{
  case .invalidManifest:return "语音包清单无效。"
  case .invalidFile,.checksum:return "语音包完整性校验未通过，请重新下载。"
  case .network:return "语音包下载失败，请检查网络后手动重试。"
  case .storage:return "本机储存空间不足或不可用。"
  case .unsupported:return "此段语言或字符不支持离线朗读。"
  case .engine:return "离线语音暂不可用。"
  case .missing:return "语音包尚未下载或已删除。"
  case .tooLong:return "本次离线语音过长，无法安全地一次连续播放。"
  }
 }
}
enum VoicePackPolicy{
 // Group only the tail on a roomy, unconstrained device. Never group the first
 // clause, which has its own real PCM timing. Each group remains in source order.
 static func canGroupTaiwan(activeCores:Int,memoryBytes:UInt64,constrained:Bool)->Bool{
  !constrained && activeCores>=3 && memoryBytes>=6_000_000_000
 }
 static func synthesisGroup(start:Int,count:Int,canGroup:Bool)->Range<Int>{
  guard start>=0,start<count else{return max(0,count)..<max(0,count)}
  let size=canGroup && start>0 ? 2:1
  return start..<min(count,start+size)
 }
 // Use available CPU cores without oversubscribing, up to four threads.
 // Keep the existing conservative two-thread ceiling for hot, low-power,
 // or low-memory devices. Three-core systems should not be forced to two.
 static func inferenceThreads(activeCores:Int,memoryBytes:UInt64,constrained:Bool)->Int32{
  if constrained || memoryBytes<6_000_000_000{return 2}
  return Int32(max(2,min(4,activeCores)))
 }
 static func allowsDownloadURL(_ url:URL?)->Bool{
  guard let url,url.scheme=="https",url.user==nil,url.password==nil,(url.port==nil || url.port==443),let host=url.host?.lowercased() else{return false}
  return host=="huggingface.co" || host.hasSuffix(".huggingface.co") || host=="hf.co" || host.hasSuffix(".hf.co")
 }
 static func supports(_ text:String,pack:OfflineVoicePack)->Bool{
  var han=false
  for s in text.unicodeScalars{
   switch s.value{
   case 0x3400...0x4dbf,0x4e00...0x9fff:han=true
   case 0x20...0x7e,10,13,9,0x3000...0x303f,0xff01...0xff65,0x2010...0x2027,0x00a0:break
   default:return false
   }
  }
  return han && !text.isEmpty
 }
 static func chunks(_ text:String)->[SpeechSegment]{
  var result:[SpeechSegment]=[]
  for segment in SpeechPlanner.segments(text){
   var buf=""
   for c in segment.text{
    buf.append(c)
    if (buf.count>=32 && ("，、；：,.!?。！？".contains(c)||c.isWhitespace)) || buf.count>=64{
     result.append(.init(text:buf,pauseAfter:0.10));buf=""
    }
   }
   if !buf.isEmpty{result.append(.init(text:buf,pauseAfter:segment.pauseAfter))}
  }
  return result
 }
 // For a complete waveform, merge very short adjacent naturally punctuated
 // clauses. This avoids repeatedly opening five model sessions. Never join
 // across paragraph pauses or increase a fragment beyond the original bound.
 static func continuousChunks(_ text:String,pack:OfflineVoicePack)->[SpeechSegment]{
  let parts=chunks(text)
  var result:[SpeechSegment]=[]
  for part in parts{
   if let previous=result.last,previous.pauseAfter<=0.20,
      let end=previous.text.last,"。！？；!?!;，、,:".contains(end),
      previous.text.count+part.text.count<=32,
      supports(previous.text,pack:pack),supports(part.text,pack:pack){
    result[result.count-1] = .init(text:previous.text+part.text,pauseAfter:part.pauseAfter)
   }else{result.append(part)}
  }
  return result
 }
 // Shorten only the first naturally punctuated Taiwan clause. Never cut
 // midword or rewrite what the model says; later chunks retain full phrases.
 static func latencyChunks(_ text:String,pack:OfflineVoicePack)->[SpeechSegment]{
  var result=chunks(text)
  guard pack == .taiwan,let first=result.first,first.text.count>=18 else{return result}
  let chars=Array(first.text)
  guard let cut=chars.indices.first(where:{i in i>=6 && i<=20 && chars.count-i>=6 && "，、；：,;:".contains(chars[i])}) else{return result}
  result.replaceSubrange(0...0,with:[
   SpeechSegment(text:String(chars[...cut]),pauseAfter:0.08),
   SpeechSegment(text:String(chars[(cut+1)...]),pauseAfter:first.pauseAfter)
  ])
  return result
 }
}
/// One bounded 16-bit mono waveform, accumulated privately in memory.
/// Add only deliberate natural pause samples before actual playback starts.
struct ContinuousOfflinePCM:Sendable{
 let sampleRate:Int
 private let byteLimit:Int
 private var wave=Data(repeating:0,count:44)
 private(set) var frames=0
 init(sampleRate:Int,byteLimit:Int=64*1024*1024)throws{
  guard (8000...48000).contains(sampleRate),byteLimit>=2,byteLimit<=64*1024*1024 else{throw VoicePackError.engine}
  self.sampleRate=sampleRate;self.byteLimit=byteLimit
 }
 mutating func append(_ pcm:Data,frames count:Int,pauseAfter:Double)throws{
  guard count>0,count<=sampleRate*30,pcm.count==count*2,pauseAfter.isFinite,pauseAfter>=0 else{throw VoicePackError.engine}
  let pauseFrames=Int((Double(sampleRate)*min(2,pauseAfter)).rounded())
  let silenceBytes=pauseFrames*2
  let remaining=byteLimit-(wave.count-44)
  guard pcm.count<=remaining,silenceBytes<=remaining-pcm.count else{throw VoicePackError.tooLong}
  wave.append(pcm)
  if silenceBytes>0{wave.append(Data(repeating:0,count:silenceBytes))}
  frames+=count+pauseFrames
 }
 mutating func finish()throws->Data{
  guard frames>0,wave.count==44+frames*2 else{throw VoicePackError.engine}
  var header=Data()
  func put<T:FixedWidthInteger>(_ n:T){var x=n.littleEndian;withUnsafeBytes(of:&x){header.append(contentsOf:$0)}}
  let length=UInt32(frames*2)
  header.append(contentsOf:"RIFF".utf8);put(UInt32(36)+length);header.append(contentsOf:"WAVEfmt ".utf8)
  put(UInt32(16));put(UInt16(1));put(UInt16(1));put(UInt32(sampleRate));put(UInt32(sampleRate*2));put(UInt16(2));put(UInt16(16))
  header.append(contentsOf:"data".utf8);put(length)
  guard header.count==44 else{throw VoicePackError.engine}
  wave.replaceSubrange(0..<44,with:header)
  return wave
 }
}

enum VoicePackDisk{
 typealias Fetch = @Sendable (VoicePackManifest,VoicePackFile,@escaping @Sendable(Int64)->Void)async throws->URL
 static func root()throws->URL{
  let base=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
  let root=base.appendingPathComponent("SolarVoicePacks",isDirectory:true)
  try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
  try protect(root)
  return root
 }
 static func protect(_ url:URL)throws{
  #if os(iOS)
  try FileManager.default.setAttributes([.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication],ofItemAtPath:url.path)
  #endif
  var u=url;var values=URLResourceValues();values.isExcludedFromBackup=true
  try u.setResourceValues(values)
 }
 static func directory(_ spec:VoicePackManifest,root:URL)->URL{root.appendingPathComponent(spec.pack.rawValue+"-"+spec.revision,isDirectory:true)}
 static func validate(_ spec:VoicePackManifest)throws{
  guard !spec.files.isEmpty,Set(spec.files.map(\.path)).count==spec.files.count,spec.bytes>0,spec.bytes<1_000_000_000 else{throw VoicePackError.invalidManifest}
  for file in spec.files{_ = try spec.url(for:file)}
 }
 static func verify(_ file:VoicePackFile,at url:URL)throws{
  try Task.checkCancellation()
  let values=try url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
  guard values.isRegularFile==true,values.isSymbolicLink != true,Int64(values.fileSize ?? -1)==file.bytes else{throw VoicePackError.invalidFile}
  let handle=try FileHandle(forReadingFrom:url);defer{try? handle.close()}
  var sha=SHA256();var count:Int64=0
  while let data=try handle.read(upToCount:1_048_576),!data.isEmpty{
   try Task.checkCancellation();count+=Int64(data.count)
   guard count<=file.bytes else{throw VoicePackError.invalidFile}
   sha.update(data:data)
  }
  let digest=sha.finalize().map{String(format:"%02x",$0)}.joined()
  guard count==file.bytes,digest==file.sha256 else{throw VoicePackError.checksum}
 }
 static func installed(_ spec:VoicePackManifest,root:URL)->Bool{
  guard (try? validate(spec)) != nil else{return false}
  let dst=directory(spec,root:root)
  return spec.files.allSatisfy{file in
   guard let v=try? dst.appendingPathComponent(file.path).resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]) else{return false}
   return v.isRegularFile==true && v.isSymbolicLink != true && Int64(v.fileSize ?? -1)==file.bytes
  }
 }
 static func verifyInstalled(_ spec:VoicePackManifest,root:URL)throws->URL{
  guard installed(spec,root:root) else{throw VoicePackError.missing}
  let dst=directory(spec,root:root)
  for file in spec.files{try verify(file,at:dst.appendingPathComponent(file.path))}
  return dst
 }
 static func install(_ spec:VoicePackManifest,root:URL,fetch:Fetch,progress:@escaping @Sendable(Double)->Void)async throws{
  try validate(spec)
  let fm=FileManager.default
  let capacity=(try? root.resourceValues(forKeys:[.volumeAvailableCapacityKey]))?.volumeAvailableCapacity
  if let capacity,Int64(capacity)<spec.bytes+96_000_000{throw VoicePackError.storage}
  let staging=root.appendingPathComponent(".partial-"+UUID().uuidString,isDirectory:true)
  try fm.createDirectory(at:staging,withIntermediateDirectories:false);defer{try? fm.removeItem(at:staging)}
  try protect(staging)
  var completed:Int64=0
  for file in spec.files{
   try Task.checkCancellation()
   let previous=completed,total=spec.bytes
   let tmp=try await fetch(spec,file){n in progress(min(0.999,Double(previous+max(0,min(n,file.bytes)))/Double(total)))}
   defer{try? fm.removeItem(at:tmp)}
   try verify(file,at:tmp);try Task.checkCancellation()
   let dst=staging.appendingPathComponent(file.path)
   try fm.createDirectory(at:dst.deletingLastPathComponent(),withIntermediateDirectories:true)
   try fm.moveItem(at:tmp,to:dst)
   try protect(dst)
   completed+=file.bytes
  }
  try Task.checkCancellation()
  let verified=directory(spec,root:root)
  if fm.fileExists(atPath:verified.path){try fm.removeItem(at:verified)}
  try fm.moveItem(at:staging,to:verified)
  progress(1)
 }
 static func remove(_ spec:VoicePackManifest,root:URL)throws{
  let dst=directory(spec,root:root)
  if FileManager.default.fileExists(atPath:dst.path){try FileManager.default.removeItem(at:dst)}
 }
}
