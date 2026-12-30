import SwiftUI
import UIKit
import ImageIO
import UniformTypeIdentifiers
import CoreTransferable

enum MediaPicker {
    static let inputLimit=BoundedMediaFileReader.imageInputLimit

    // A picker transfer's file may only exist while its importing closure
    // runs. Process there; retain only the small re-encoded attachment.
    static func photoFile(_ url:URL)throws->Attachment{
        try Task.checkCancellation()
        let data=try BoundedMediaFileReader.read(url,maxBytes:inputLimit)
        return try image(data)
    }
    static func image(_ data:Data,name:String="照片",capabilities:DialogueCapabilities = .localMaximum)throws->Attachment{
        try Task.checkCancellation()
        guard data.count<=inputLimit,let source=CGImageSourceCreateWithData(data as CFData,[kCGImageSourceShouldCache:false] as CFDictionary),
              let picture=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:thumbnailDimension(source,capabilities),kCGImageSourceShouldCacheImmediately:true] as CFDictionary) else{throw DialogueError.mediaInvalid}
        try Task.checkCancellation()
        return try image(UIImage(cgImage:picture),name:name,capabilities:capabilities)
    }
    private static func thumbnailDimension(_ source:CGImageSource,_ caps:DialogueCapabilities)->Int {
        guard let info=CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [CFString:Any],
              let w=info[kCGImagePropertyPixelWidth] as? Int,let h=info[kCGImagePropertyPixelHeight] as? Int,w>0,h>0 else{
            return min(caps.maxImageDimension,Int(sqrt(Double(caps.maxImagePixels))))
        }
        let longest=Double(max(w,h)),shortest=Double(min(w,h))
        return max(1,Int(min(longest,Double(caps.maxImageDimension),floor(sqrt(Double(caps.maxImagePixels)*longest/shortest)))))
    }
    static func image(_ original:UIImage,name:String,capabilities:DialogueCapabilities = .localMaximum)throws->Attachment{
        let longest=max(original.size.width*original.scale,original.size.height*original.scale)
        guard longest>0 else{throw DialogueError.mediaInvalid}
        let shortest=min(original.size.width*original.scale,original.size.height*original.scale)
        var dimension=min(longest,CGFloat(capabilities.maxImageDimension),floor(sqrt(CGFloat(capabilities.maxImagePixels)*longest/shortest)))
        for _ in 0..<5{
            try Task.checkCancellation()
            // Drain each resized bitmap and failed JPEG attempt before trying
            // another size; retain only the first acceptable compressed image.
            let accepted:Attachment?=try autoreleasepool{
                let ratio=dimension/max(original.size.width,original.size.height)
                let size=CGSize(width:max(1,original.size.width*ratio),height:max(1,original.size.height*ratio))
                let fmt=UIGraphicsImageRendererFormat();fmt.scale=1;fmt.opaque=true
                let clean=UIGraphicsImageRenderer(size:size,format:fmt).image{context in
                    UIColor.white.setFill();context.cgContext.fill(CGRect(origin:.zero,size:size));original.draw(in:CGRect(origin:.zero,size:size))
                }
                for quality in [1.0,0.90,0.82,0.70,0.60,0.50,0.40,0.30,0.25]{
                    try Task.checkCancellation()
                    let result:Attachment?=try autoreleasepool{
                        guard let bytes=clean.jpegData(compressionQuality:quality),bytes.count<=capabilities.maxMediaBytes else{return nil}
                        try Task.checkCancellation()
                        return try Attachment(mimeType:"image/jpeg",data:bytes,name:name,capabilities:capabilities)
                    }
                    if let result{return result}
                }
                return nil
            }
            if let accepted{return accepted}
            dimension *= 0.7
        }
        throw DialogueError.mediaInvalid
    }
    static func file(_ url:URL,capabilities:DialogueCapabilities = .localMaximum)throws->Attachment{
        try Task.checkCancellation()
        let scoped=url.startAccessingSecurityScopedResource();defer{if scoped{url.stopAccessingSecurityScopedResource()}}
        let type=url.pathExtension.lowercased()
        if ["jpg","jpeg","png","heic","heif","webp","gif"].contains(type){
            let bytes=try BoundedMediaFileReader.read(url,maxBytes:inputLimit)
            return try image(bytes,name:url.lastPathComponent,capabilities:capabilities)
        }
        let mime=["pdf":"application/pdf","mp3":"audio/mpeg","m4a":"audio/mp4","wav":"audio/wav","mp4":"video/mp4"][type]
        guard let mime else{throw DialogueError.mediaInvalid}
        let data=try BoundedMediaFileReader.read(url,maxBytes:capabilities.maxMediaBytes)
        try Task.checkCancellation()
        return try Attachment(mimeType:mime,data:data,name:url.lastPathComponent,capabilities:capabilities)
    }
}
/// Serializes all local image and file decoding away from the main actor.
/// Cancellation stays on the caller's Task, including the checks inside
/// MediaPicker. Rapid changes do not launch a second bitmap transform while
/// ImageIO is finishing a previous, non-interruptible call.
actor MediaImportWorker{
    static let shared=MediaImportWorker()
    func run<T:Sendable>(_ operation:@Sendable ()throws->T)throws->T{
        try Task.checkCancellation()
        let result=try operation()
        try Task.checkCancellation()
        return result
    }
}
/// Files supplied by PhotosUI stay owned by the OS. No app-side temporary
/// duplicate is created and the returned value retains only the small JPEG.
struct PhotoTransfer:Transferable,Sendable{
    let attachment:Attachment
    static var transferRepresentation:some TransferRepresentation{
        FileRepresentation(importedContentType:.image,shouldAttemptToOpenInPlace:false){received in
            let url=received.file
            // Await the serial worker within this closure, so the provider's
            // temporary URL stays valid throughout the bounded read.
            let item=try await MediaImportWorker.shared.run{try MediaPicker.photoFile(url)}
            try Task.checkCancellation()
            return PhotoTransfer(attachment:item)
        }
    }
}
/// UIImagePickerController already gives us the original immutable image.
/// Carry that one image to the caller's cancellable worker; no JPEG round trip.
struct ImmutableCameraImage:@unchecked Sendable{let image:UIImage}
struct CameraCapture:UIViewControllerRepresentable {
    @Environment(\.dismiss) private var dismiss
    let completed:(Result<ImmutableCameraImage,Error>)->Void
    func makeCoordinator()->Coordinator{Coordinator(self)}
    func makeUIViewController(context:Context)->UIImagePickerController{
        let camera=UIImagePickerController();camera.sourceType = .camera;camera.cameraCaptureMode = .photo;camera.delegate=context.coordinator;return camera
    }
    func updateUIViewController(_ uiViewController:UIImagePickerController,context:Context){}
    final class Coordinator:NSObject,UIImagePickerControllerDelegate,UINavigationControllerDelegate{
        var owner:CameraCapture
        init(_ owner:CameraCapture){self.owner=owner}
        func imagePickerControllerDidCancel(_ picker:UIImagePickerController){owner.dismiss()}
        func imagePickerController(_ picker:UIImagePickerController,didFinishPickingMediaWithInfo info:[UIImagePickerController.InfoKey:Any]){
            if let image=info[.originalImage] as? UIImage{
                owner.completed(.success(ImmutableCameraImage(image:image)))
            }else{owner.completed(.failure(DialogueError.mediaInvalid))}
            owner.dismiss()
        }
    }
}
