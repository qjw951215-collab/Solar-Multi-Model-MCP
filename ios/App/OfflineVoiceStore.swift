import Foundation
import SwiftUI

private final class PackDownloadDelegate:NSObject,URLSessionDownloadDelegate,@unchecked Sendable{
 let maxBytes:Int64
 let report:@Sendable(Int64)->Void
 private var lastReported:Int64=0
 init(maxBytes:Int64,report:@escaping @Sendable(Int64)->Void){self.maxBytes=maxBytes;self.report=report}
 func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didFinishDownloadingTo location:URL){}
 func urlSession(_ session:URLSession,downloadTask:URLSessionDownloadTask,didWriteData bytesWritten:Int64,totalBytesWritten:Int64,totalBytesExpectedToWrite:Int64){
  if totalBytesWritten>maxBytes || totalBytesExpectedToWrite>maxBytes{downloadTask.cancel();return}
  if totalBytesWritten-lastReported>=1_048_576 || totalBytesWritten==maxBytes{lastReported=totalBytesWritten;report(totalBytesWritten)}
 }
 func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping(URLRequest?)->Void){
  guard VoicePackPolicy.allowsDownloadURL(request.url) else{completionHandler(nil);return}
  var clean=request;clean.setValue(nil,forHTTPHeaderField:"Authorization");clean.setValue(nil,forHTTPHeaderField:"Cookie")
  completionHandler(clean)
 }
}
private func fetchVoicePack(_ spec:VoicePackManifest,_ file:VoicePackFile,_ progress:@escaping @Sendable(Int64)->Void)async throws->URL{
 let url=try spec.url(for:file)
 guard VoicePackPolicy.allowsDownloadURL(url) else{throw VoicePackError.invalidManifest}
 let config=URLSessionConfiguration.ephemeral
 config.httpShouldSetCookies=false;config.httpCookieStorage=nil;config.urlCredentialStorage=nil;config.urlCache=nil
 config.requestCachePolicy = .reloadIgnoringLocalCacheData
 config.timeoutIntervalForRequest=45;config.timeoutIntervalForResource=1800
 let delegate=PackDownloadDelegate(maxBytes:file.bytes,report:progress)
 let session=URLSession(configuration:config,delegate:delegate,delegateQueue:nil)
 defer{session.finishTasksAndInvalidate()}
 let (tmp,response)=try await session.download(for:URLRequest(url:url),delegate:delegate)
 guard let http=response as? HTTPURLResponse,http.statusCode==200,VoicePackPolicy.allowsDownloadURL(http.url) else{
  try? FileManager.default.removeItem(at:tmp);throw VoicePackError.network
 }
 if Task.isCancelled{try? FileManager.default.removeItem(at:tmp);throw CancellationError()}
 let held=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
 do{try FileManager.default.moveItem(at:tmp,to:held)}catch{try? FileManager.default.removeItem(at:tmp);throw VoicePackError.storage}
 return held
}
@MainActor final class OfflineVoiceStore:ObservableObject{
 enum State:Equatable{case missing,downloading(Double),ready,failed(String)}
 @Published private(set) var states:[OfflineVoicePack:State]=[:]
 @Published private(set) var currentDownload:OfflineVoicePack?
 @Published private(set) var deleting:OfflineVoicePack?
 @Published private(set) var selected:OfflineVoicePack?=UserDefaults.standard.string(forKey:"solar.reader.offlinePack").flatMap(OfflineVoicePack.init(rawValue:))
 @Published private(set) var fastTaiwan=UserDefaults.standard.bool(forKey:"solar.reader.taiwanFast")
 private var task:Task<Void,Never>?
 private var token=UUID()
 var busy:Bool{currentDownload != nil || deleting != nil}
 init(){refresh()}
 func refresh(){
  guard let root=try? VoicePackDisk.root() else{for p in OfflineVoicePack.allCases{states[p] = .failed("本机储存暂不可用。")};return}
  for pack in OfflineVoicePack.allCases where pack != currentDownload && pack != deleting{
   states[pack]=VoicePackDisk.installed(pack.manifest,root:root) ? .ready:.missing
  }
 }
 func state(_ pack:OfflineVoicePack)->State{states[pack] ?? .missing}
 func choose(_ pack:OfflineVoicePack?){
  if let pack, state(pack) != .ready{return}
  selected=pack
  if let pack{UserDefaults.standard.set(pack.rawValue,forKey:"solar.reader.offlinePack")}
  else{UserDefaults.standard.removeObject(forKey:"solar.reader.offlinePack")}
 }
 func chooseTaiwanFast(_ fast:Bool){fastTaiwan=fast;UserDefaults.standard.set(fast,forKey:"solar.reader.taiwanFast")}
 func download(_ pack:OfflineVoicePack){
  guard !busy,state(pack) != .ready else{return}
  let id=UUID();token=id;currentDownload=pack;states[pack] = .downloading(0)
  let spec=pack.manifest
  task=Task.detached(priority:.utility){[weak self] in
   guard let owner=self else{return}
   do{
    let root=try VoicePackDisk.root()
    try await VoicePackDisk.install(spec,root:root,fetch:{spec,file,report in try await fetchVoicePack(spec,file,report)}){value in
     Task{@MainActor in
      guard owner.token==id,owner.currentDownload==pack else{return}
      if case .downloading(let old)=owner.state(pack),value<old{return}
      owner.states[pack] = .downloading(value)
     }
    }
    await VoicePackIntegrityCache.shared.rememberVerifiedInstall(spec,root:root)
    await owner.finish(pack,id:id,result:.ready)
   }catch{
    let cancelled=Task.isCancelled || error is CancellationError
    let message=(error as? VoicePackError)?.errorDescription ?? "语音包下载失败，请检查网络后重试。"
    await owner.finish(pack,id:id,result:cancelled ? .missing:.failed(message))
   }
  }
 }
 private func finish(_ pack:OfflineVoicePack,id:UUID,result:State){
  guard token==id else{return}
  currentDownload=nil;task=nil;states[pack]=result
  if let root=try? VoicePackDisk.root(),VoicePackDisk.installed(pack.manifest,root:root){states[pack] = .ready}
 }
 func cancel(){task?.cancel()}
 func beginRemoval(_ pack:OfflineVoicePack)->Bool{
  guard !busy,state(pack) == .ready else{return false}
  deleting=pack;states[pack] = .missing
  if selected==pack{choose(nil)}
  return true
 }
 func remove(_ pack:OfflineVoicePack){
  guard deleting==pack else{return}
  defer{deleting=nil}
  do{try VoicePackDisk.remove(pack.manifest,root:VoicePackDisk.root());states[pack] = .missing;Task{await VoicePackIntegrityCache.shared.invalidate(pack)}}
  catch{states[pack] = .failed("语音包删除失败，请重试。")}
 }
}
