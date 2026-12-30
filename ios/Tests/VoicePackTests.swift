import XCTest
import Foundation
import CryptoKit
@testable import SolarDialogueCore
final class VoicePackTests:XCTestCase{
 func makeSpec(_ data:Data=Data("model fixture".utf8))->VoicePackManifest{
  let sha=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
  return .init(pack:.mandarin,repository:"example/fixture",revision:String(repeating:"a",count:40),files:[.init("model.onnx",Int64(data.count),sha)])
 }
 func fixtureRoot()throws->URL{
  let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString,isDirectory:true)
  try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true);return root
 }
 func fakeFile(_ data:Data)throws->URL{
  let url=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString);try data.write(to:url);return url
 }
 func testCatalogSafetyAndActualByteCounts()throws{
  XCTAssertEqual(VoicePackCatalog.taiwan.bytes,522_572_942)
  XCTAssertEqual(VoicePackCatalog.mandarin.bytes,387_655_961)
  for pack in OfflineVoicePack.allCases{try VoicePackDisk.validate(pack.manifest)}
  XCTAssertFalse(VoicePackFile("../x.onnx",10,String(repeating:"a",count:64)).isValid)
  XCTAssertFalse(VoicePackFile("evil.dylib",10,String(repeating:"a",count:64)).isValid)
  XCTAssertFalse(VoicePackPolicy.allowsDownloadURL(URL(string:"http://huggingface.co/x")))
  XCTAssertFalse(VoicePackPolicy.allowsDownloadURL(URL(string:"https://huggingface.co.example.invalid/x")))
  XCTAssertFalse(VoicePackPolicy.allowsDownloadURL(URL(string:"https://private@huggingface.co/x")))
  XCTAssertTrue(VoicePackPolicy.allowsDownloadURL(URL(string:"https://cas-bridge.xethub.hf.co/x")))
 }
 func testInstallAndRemoval()async throws{
  let root=try fixtureRoot();defer{try? FileManager.default.removeItem(at:root)}
  let data=Data("model fixture".utf8),spec=makeSpec(data),tmp=try fakeFile(data)
  try await VoicePackDisk.install(spec,root:root,fetch:{_,_,report in report(Int64(data.count));return tmp},progress:{_ in})
  XCTAssertTrue(VoicePackDisk.installed(spec,root:root));XCTAssertNoThrow(try VoicePackDisk.verifyInstalled(spec,root:root))
  try VoicePackDisk.remove(spec,root:root)
  XCTAssertFalse(VoicePackDisk.installed(spec,root:root))
  XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath:root.path).isEmpty)
 }
 func testBadChecksumCancelAndNetworkFailureCannotActivate()async throws{
  let root=try fixtureRoot();defer{try? FileManager.default.removeItem(at:root)}
  let spec=makeSpec(),tmp=try fakeFile(Data("model FIxture".utf8))
  do{try await VoicePackDisk.install(spec,root:root,fetch:{_,_,_ in tmp},progress:{_ in});XCTFail("corrupt data installed")}catch{}
  XCTAssertFalse(VoicePackDisk.installed(spec,root:root))
  XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath:root.path).isEmpty)
  do{try await VoicePackDisk.install(spec,root:root,fetch:{_,_,_ in throw CancellationError()},progress:{_ in});XCTFail("cancelled data installed")}catch is CancellationError{}
  XCTAssertFalse(VoicePackDisk.installed(spec,root:root))
  XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath:root.path).isEmpty)
  do{try await VoicePackDisk.install(spec,root:root,fetch:{_,_,_ in throw VoicePackError.network},progress:{_ in});XCTFail("network failure installed")}catch{}
  XCTAssertFalse(VoicePackDisk.installed(spec,root:root))
 }
 func testContinuousChunksGroupShortNaturalSentencesWithoutChangingText(){
  let text="哈囉，很高興見到你呀！今天想聊些什麼呢？"
  let original=VoicePackPolicy.chunks(text)
  let combined=VoicePackPolicy.continuousChunks(text,pack:.taiwan)
  XCTAssertLessThan(combined.count,original.count)
  XCTAssertEqual(combined.map(\.text).joined(),original.map(\.text).joined())
  XCTAssertTrue(combined.allSatisfy{$0.text.count<=64})
  let separate=VoicePackPolicy.continuousChunks("你好\n這是另一段",pack:.taiwan)
  XCTAssertEqual(separate.count,2,"Do not merge paragraph pauses.")
 }
 func testTailSynthesisGroupsKeepFirstStandaloneAndOrder(){
  XCTAssertTrue(VoicePackPolicy.canGroupTaiwan(activeCores:4,memoryBytes:8_000_000_000,constrained:false))
  XCTAssertFalse(VoicePackPolicy.canGroupTaiwan(activeCores:4,memoryBytes:4_000_000_000,constrained:false))
  XCTAssertFalse(VoicePackPolicy.canGroupTaiwan(activeCores:4,memoryBytes:8_000_000_000,constrained:true))
  var order:[Int]=[],groups:[Range<Int>]=[],start=0
  while start<6{
   let group=VoicePackPolicy.synthesisGroup(start:start,count:6,canGroup:true)
   groups.append(group);order.append(contentsOf:group);start=group.upperBound
  }
  XCTAssertEqual(groups,[0..<1,1..<3,3..<5,5..<6])
  XCTAssertEqual(order,Array(0..<6))
  XCTAssertEqual(VoicePackPolicy.synthesisGroup(start:1,count:6,canGroup:false),1..<2)
  XCTAssertTrue(VoicePackPolicy.synthesisGroup(start:6,count:6,canGroup:true).isEmpty)
 }
 func testContinuousPCMEncodesOneWaveWithOnlyNaturalSilence()throws{
  var accumulator=try ContinuousOfflinePCM(sampleRate:8000,byteLimit:64)
  let a=Data([1,0,2,0]),b=Data([3,0,4,0])
  try accumulator.append(a,frames:2,pauseAfter:0.00025)
  try accumulator.append(b,frames:2,pauseAfter:0)
  let wav=try accumulator.finish()
  XCTAssertEqual(accumulator.frames,6)
  XCTAssertEqual(wav.count,56)
  XCTAssertEqual(String(data:wav[0..<4],encoding:.utf8),"RIFF")
  XCTAssertEqual(Array(wav[40..<44]),[12,0,0,0])
  XCTAssertEqual(Array(wav[44...]),[1,0,2,0,0,0,0,0,3,0,4,0])
  var bound=try ContinuousOfflinePCM(sampleRate:8000,byteLimit:6)
  try bound.append(a,frames:2,pauseAfter:0)
  XCTAssertThrowsError(try bound.append(b,frames:2,pauseAfter:0))
  XCTAssertThrowsError(try bound.append(a,frames:3,pauseAfter:0))
  var empty=try ContinuousOfflinePCM(sampleRate:8000)
  XCTAssertThrowsError(try empty.finish())
 }
 func testVoiceCPUThreadPolicy(){
  XCTAssertEqual(VoicePackPolicy.inferenceThreads(activeCores:3,memoryBytes:7_500_000_000,constrained:false),3)
  XCTAssertEqual(VoicePackPolicy.inferenceThreads(activeCores:6,memoryBytes:8_000_000_000,constrained:false),4)
  XCTAssertEqual(VoicePackPolicy.inferenceThreads(activeCores:2,memoryBytes:8_000_000_000,constrained:false),2)
  XCTAssertEqual(VoicePackPolicy.inferenceThreads(activeCores:6,memoryBytes:4_000_000_000,constrained:false),2)
  XCTAssertEqual(VoicePackPolicy.inferenceThreads(activeCores:6,memoryBytes:8_000_000_000,constrained:true),2)
 }
 func testChunkAndFallbackPolicy(){
  let text=String(repeating:"你好，我們來聊聊今天的新發現。",count:30)
  let parts=VoicePackPolicy.chunks(text)
  XCTAssertGreaterThan(parts.count,10)
  XCTAssertEqual(parts.map(\.text).joined(),text)
  XCTAssertTrue(parts.allSatisfy{$0.text.count<=64})
  XCTAssertTrue(VoicePackPolicy.supports("今天要做些什麼呢？",pack:.taiwan))
  XCTAssertFalse(VoicePackPolicy.supports("こんにちは。",pack:.taiwan))
  XCTAssertFalse(VoicePackPolicy.supports("안녕하세요",pack:.mandarin))
  XCTAssertFalse(VoicePackPolicy.supports("Hello there",pack:.mandarin))
 }

 func testLatencyFirstNaturalClauseKeepsReplyText(){
  let text="你好，很高興你今天來到這裡，我們一起看看有什麼新的發現。"
  let parts=VoicePackPolicy.latencyChunks(text,pack:.taiwan)
  XCTAssertEqual(parts.map(\.text).joined(),text)
  XCTAssertGreaterThan(parts.count,1)
  XCTAssertLessThan(parts[0].text.count,VoicePackPolicy.chunks(text)[0].text.count)
  XCTAssertTrue("，、；：,;:".contains(parts[0].text.last!))
  XCTAssertEqual(VoicePackPolicy.latencyChunks("你好！",pack:.taiwan),VoicePackPolicy.chunks("你好！"))
  XCTAssertEqual(VoicePackPolicy.latencyChunks(text,pack:.mandarin),VoicePackPolicy.chunks(text))
 }
 func testIntegrityCacheRechecksAfterFileMutation()async throws{
  let root=try fixtureRoot();defer{try? FileManager.default.removeItem(at:root)}
  let data=Data("model fixture".utf8),spec=makeSpec(data),tmp=try fakeFile(data)
  try await VoicePackDisk.install(spec,root:root,fetch:{_,_,_ in tmp},progress:{_ in})
  let cache=VoicePackIntegrityCache()
  let verified=try await cache.prepare(spec,root:root)
  let repeated=try await cache.prepare(spec,root:root)
  XCTAssertEqual(verified,repeated)
  let file=verified.appendingPathComponent("model.onnx")
  try Data("model FIxture".utf8).write(to:file)
  try FileManager.default.setAttributes([.modificationDate:Date().addingTimeInterval(60)],ofItemAtPath:file.path)
  do{_ = try await cache.prepare(spec,root:root);XCTFail("same-size changed model was accepted")}
  catch{}
  try VoicePackDisk.remove(spec,root:root)
  await cache.invalidate(spec.pack)
  do{_ = try await cache.prepare(spec,root:root);XCTFail("removed model was accepted")}catch{}
 }
}
