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
 let data:Data
 let frames:Int
}
enum OfflineSynthesis{
 static func preferredThreads()->Int32{
  let info=ProcessInfo.processInfo
  // Give capable, cool devices the measured 4-thread speedup. Never
  // intensify CPU work when power saving, thermally constrained, or RAM low.
  if info.isLowPowerModeEnabled || info.thermalState == .serious || info.thermalState == .critical || info.activeProcessorCount<4 || info.physicalMemory<6_000_000_000{return 2}
  return 4
 }
 static func buffer(pack:OfflineVoicePack,directory:URL,text:String,kokoro:KokoroVoiceEngine?,threads:Int32,fast:Bool)->Task<OfflineAudioBuffer,Error>{
  Task.detached(priority:.userInitiated){
   try Task.checkCancellation()
   guard VoicePackPolicy.supports(text,pack:pack) else{throw VoicePackError.unsupported}
   let samples:[Float]
   if let kokoro{samples=try await kokoro.generate(text:text)}
   else{samples=try await breeze(directory:directory,text:text,threads:min(threads,preferredThreads()),fast:fast)}
   try Task.checkCancellation()
   let data=try wav(samples,sampleRate:pack.sampleRate)
   try Task.checkCancellation()
   return OfflineAudioBuffer(data:data,frames:samples.count)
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
 static func wav(_ samples:[Float],sampleRate:Double)throws->Data{
  guard !samples.isEmpty,samples.count<=Int(sampleRate*30),samples.allSatisfy({$0.isFinite}) else{throw VoicePackError.engine}
  var result=Data()
  func put<T:FixedWidthInteger>(_ n:T){var x=n.littleEndian;withUnsafeBytes(of:&x){result.append(contentsOf:$0)}}
  let length=UInt32(samples.count*2)
  result.append(contentsOf:"RIFF".utf8);put(UInt32(36)+length);result.append(contentsOf:"WAVEfmt ".utf8)
  put(UInt32(16));put(UInt16(1));put(UInt16(1));put(UInt32(sampleRate));put(UInt32(sampleRate*2));put(UInt16(2));put(UInt16(16))
  result.append(contentsOf:"data".utf8);put(length)
  let pcm=samples.map{Int16((max(-1,min(1,$0))*32767).rounded()).littleEndian}
  pcm.withUnsafeBytes{result.append(contentsOf:$0)}
  return result
 }
}
