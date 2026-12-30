import Foundation
import XCTest
@testable import SolarDialogueCore

final class MediaTests:XCTestCase{
    private func temporaryDirectory()throws->URL{
        let url=FileManager.default.temporaryDirectory.appendingPathComponent("solar-media-test-"+UUID().uuidString,isDirectory:true)
        try FileManager.default.createDirectory(at:url,withIntermediateDirectories:true)
        return url
    }
    func testOversizedPhotoRejectedBeforeReading()throws{
        let directory=try temporaryDirectory()
        defer{try? FileManager.default.removeItem(at:directory)}
        let file=directory.appendingPathComponent("oversize.heic")
        XCTAssertTrue(FileManager.default.createFile(atPath:file.path,contents:nil))
        // Sparse fixture: no huge private media allocation, and the metadata
        // exceeds the image limit. Parser must never be called for this file.
        let handle=try FileHandle(forWritingTo:file)
        try handle.truncate(atOffset:UInt64(BoundedMediaFileReader.imageInputLimit+1))
        try handle.close()
        XCTAssertEqual(try file.resourceValues(forKeys:[.fileSizeKey]).fileSize,BoundedMediaFileReader.imageInputLimit+1)
        XCTAssertThrowsError(try BoundedMediaFileReader.read(file,maxBytes:BoundedMediaFileReader.imageInputLimit)){
            XCTAssertEqual($0 as? DialogueError,.mediaInvalid)
        }
    }
    func testBoundedMultiChunkReadAtLimitAndRejectBeyond()throws{
        let directory=try temporaryDirectory()
        defer{try? FileManager.default.removeItem(at:directory)}
        let file=directory.appendingPathComponent("fixture.pdf")
        let data=Data(repeating:0x2A,count:Attachment.maxBytes)
        try data.write(to:file)
        XCTAssertEqual(try BoundedMediaFileReader.read(file,maxBytes:Attachment.maxBytes),data)
        XCTAssertThrowsError(try BoundedMediaFileReader.read(file,maxBytes:Attachment.maxBytes-1)){
            XCTAssertEqual($0 as? DialogueError,.mediaInvalid)
        }
    }
    func testInvalidLimitEmptyAndSymbolicLinkRejected()throws{
        let directory=try temporaryDirectory()
        defer{try? FileManager.default.removeItem(at:directory)}
        let source=directory.appendingPathComponent("fixture.png")
        try Data([1,2,3]).write(to:source)
        for bound in [0,-1,Int.max]{
            XCTAssertThrowsError(try BoundedMediaFileReader.read(source,maxBytes:bound)){
                XCTAssertEqual($0 as? DialogueError,.mediaInvalid)
            }
        }
        let empty=directory.appendingPathComponent("empty")
        try Data().write(to:empty)
        XCTAssertThrowsError(try BoundedMediaFileReader.read(empty,maxBytes:512)){
            XCTAssertEqual($0 as? DialogueError,.mediaInvalid)
        }
        let link=directory.appendingPathComponent("redirect.png")
        try FileManager.default.createSymbolicLink(at:link,withDestinationURL:source)
        XCTAssertThrowsError(try BoundedMediaFileReader.read(link,maxBytes:512)){
            XCTAssertEqual($0 as? DialogueError,.mediaInvalid)
        }
    }
    func testCancelledTaskRejectsBeforeAccessingFile()async throws{
        let absent=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let task=Task{
            while !Task.isCancelled{await Task.yield()}
            return try BoundedMediaFileReader.read(absent,maxBytes:Attachment.maxBytes)
        }
        task.cancel()
        do{
            _=try await task.value
            XCTFail("A cancelled import must never return data")
        }catch is CancellationError{
            // Cancellation wins before opening the nonexistent fixture.
        }catch{
            XCTFail("Expected CancellationError before file I/O, got \(error)")
        }
    }
}
