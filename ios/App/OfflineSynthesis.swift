import Foundation
private final class VoiceCancellation:@unchecked Sendable{
 private let lock=NSLock()
 private var cancelled=false
 func cancel(){lock.lock();cancelled=true;lock.unlock()}
 var value:Bool{lock.lock();defer{lock.unlock()};return cancelled}
}
private let breezeCancel: @convention(c)(UnsafeMutableRawPointer?)->Int32 = {context in
 guard let context else{return 1}
 return Unmanaged<VoiceCancellation>.fromOpaque(context).takeUnretainedValue().value ? 1:0
}
struct OfflineAudioBuffer:Sendable{
 let pcm:Data
 let frames:Int
}
enum OfflineSynthesis{
 static func preferredThreads()->Int32{
  let info=ProcessInfo.processInfo
  return VoicePackPolicy.inferenceThreads(activeCores:info.activeProcessorCount,memoryBytes:info.physicalMemory,constrained:info.isLowPowerModeEnabled || info.thermalState == .serious || info.thermalState == .critical)
 }
 static func canGroupTaiwan()->Bool{
  let info=ProcessInfo.processInfo
  return VoicePackPolicy.canGroupTaiwan(activeCores:info.activeProcessorCount,memoryBytes:info.physicalMemory,constrained:info.isLowPowerModeEnabled || info.thermalState != .nominal)
 }
 static func buffers(pack:OfflineVoicePack,directory:URL,texts:[String],kokoro:KokoroVoiceEngine?,threads:Int32,fast:Bool)->Task<[OfflineAudioBuffer],Error>{
  Task.detached(priority:.userInitiated){
   try Task.checkCancellation()
   guard !texts.isEmpty,texts.count<=2,texts.allSatisfy({VoicePackPolicy.supports($0,pack:pack)}) else{throw VoicePackError.unsupported}
   if pack == .taiwan,texts.count==2,canGroupTaiwan(){
    let samples=try await breezePair(directory:directory,first:texts[0],second:texts[1],threads:min(threads,preferredThreads()),fast:fast)
    try Task.checkCancellation()
    return try samples.map{OfflineAudioBuffer(pcm:try encodePCM($0,sampleRate:pack.sampleRate),frames:$0.count)}
   }
   // A conservative state can arise after the UI selected a group. Preserve
   // both clauses and run serially rather than retain any extra graph state.
   var result:[OfflineAudioBuffer]=[]
   for text in texts{
    try Task.checkCancellation()
    let samples:[Float]
    if let kokoro{samples=try await kokoro.generate(text:text)}
    else{samples=try await breeze(directory:directory,text:text,threads:min(threads,preferredThreads()),fast:fast)}
    try Task.checkCancellation()
    result.append(OfflineAudioBuffer(pcm:try encodePCM(samples,sampleRate:pack.sampleRate),frames:samples.count))
   }
   return result
  }
 }
 static func buffer(pack:OfflineVoicePack,directory:URL,text:String,kokoro:KokoroVoiceEngine?,threads:Int32,fast:Bool)->Task<OfflineAudioBuffer,Error>{
  Task.detached(priority:.userInitiated){
   try Task.checkCancellation()
   guard VoicePackPolicy.supports(text,pack:pack) else{throw VoicePackError.unsupported}
   let samples:[Float]
   if let kokoro{samples=try await kokoro.generate(text:text)}
   else{samples=try await breeze(directory:directory,text:text,threads:min(threads,preferredThreads()),fast:fast)}
   try Task.checkCancellation()
   let pcm=try encodePCM(samples,sampleRate:pack.sampleRate)
   try Task.checkCancellation()
   return OfflineAudioBuffer(pcm:pcm,frames:samples.count)
  }
 }
 static func breeze(directory:URL,text:String,threads:Int32=2,fast:Bool=false)async throws->[Float]{
  let flag=VoiceCancellation()
  return try await withTaskCancellationHandler(operation:{
   try Task.checkCancellation()
   let child=Task.detached(priority:.userInitiated){()throws->[Float] in
    let context=Unmanaged.passUnretained(flag).toOpaque()
    var result=SolarBreezeAudio(samples:nil,count:0,sample_rate:0)
    let status=directory.path.withCString{path in text.withCString{words in solar_breeze_synthesize_with_options(path,words,threads,fast ? 5:10,breezeCancel,context,&result)}}
    defer{solar_breeze_free(result.samples)}
    if flag.value || status==2{throw CancellationError()}
    if status==1{throw VoicePackError.unsupported}
    guard status==0,result.sample_rate==22050,let data=result.samples,result.count>0,result.count<=22050*30 else{throw VoicePackError.engine}
    let samples=Array(UnsafeBufferPointer(start:data,count:result.count))
    guard samples.allSatisfy({$0.isFinite}),samples.contains(where:{abs($0)>0.001}) else{throw VoicePackError.engine}
    return samples
   }
   return try await child.value
  },onCancel:{flag.cancel()})
 }
 static func breezePair(directory:URL,first:String,second:String,threads:Int32,fast:Bool)async throws->[[Float]]{
  let flag=VoiceCancellation()
  return try await withTaskCancellationHandler(operation:{
   try Task.checkCancellation()
   let child=Task.detached(priority:.userInitiated){()throws->[[Float]] in
    let context=Unmanaged.passUnretained(flag).toOpaque()
    var a=SolarBreezeAudio(samples:nil,count:0,sample_rate:0)
    var b=SolarBreezeAudio(samples:nil,count:0,sample_rate:0)
    let status=directory.path.withCString{path in first.withCString{one in second.withCString{two in
     solar_breeze_synthesize_group(path,one,two,threads,fast ? 5:10,breezeCancel,context,&a,&b)
    }}}
    defer{solar_breeze_free(a.samples);solar_breeze_free(b.samples)}
    if flag.value || status==2{throw CancellationError()}
    if status==1{throw VoicePackError.unsupported}
    guard status==0 else{throw VoicePackError.engine}
    func copy(_ result:SolarBreezeAudio)throws->[Float]{
     guard result.sample_rate==22050,let data=result.samples,result.count>0,result.count<=22050*30 else{throw VoicePackError.engine}
     let samples=Array(UnsafeBufferPointer(start:data,count:result.count))
     guard samples.allSatisfy({$0.isFinite}),samples.contains(where:{abs($0)>0.001}) else{throw VoicePackError.engine}
     return samples
    }
    return try [copy(a),copy(b)]
   }
   return try await child.value
  },onCancel:{flag.cancel()})
 }
 static func encodePCM(_ samples:[Float],sampleRate:Double)throws->Data{
  guard !samples.isEmpty,samples.count<=Int(sampleRate*30),samples.allSatisfy({$0.isFinite}) else{throw VoicePackError.engine}
  let pcm=samples.map{Int16((max(-1,min(1,$0))*32767).rounded()).littleEndian}
  return pcm.withUnsafeBytes{Data($0)}
 }
}
