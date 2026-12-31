import Foundation

/// Changing a model never changes its saved account, endpoint, protocol or
/// secret. The caller must supply the fresh catalog for this exact profile.
enum DirectAPIModelSwitch {
    enum Choice: Sendable {
        case saved
        case catalog(id:String,confirmImages:Bool,documentedMaximum:Int?)
        case manual(id:String,confirmImages:Bool,documentedMaximum:Int?)
    }
    enum Failure: LocalizedError, Equatable {
        case profileChanged, staleCatalog
        var errorDescription:String? {
            switch self {
            case .profileChanged:return "供应商配置已经变化，请关闭后重新打开模型切换。"
            case .staleCatalog:return "模型目录已失效，请重新读取该供应商的模型列表。"
            }
        }
    }
    struct Result: Sendable {
        let profiles:DirectAPIProfiles
        let selection:DirectAPISelection
        let changed:Bool
    }

    static func apply(to source:DirectAPIProfiles,profileID:UUID,choice:Choice,
                      catalog:[DirectAPIModel]?=nil)throws->Result {
        guard let profile=source.profiles.first(where:{$0.id==profileID}) else{throw Failure.profileChanged}
        var updated=source
        switch choice {
        case .saved:
            try updated.select(profileID)
        case .catalog(let id,let images,let maximum):
            guard let entry=catalog?.first(where:{$0.id==id}) else{throw Failure.staleCatalog}
            if images && entry.imageSupported==false{throw DirectAPIError.imagesNotEnabled}
            let credential=try replacement(profile.credential,model:id,images:images,maximum:entry.maxTokens.flatMap{$0>0 ? $0:nil} ?? maximum)
            updated.save(DirectAPIProfile(id:profile.id,name:profile.name,credential:credential))
        case .manual(let id,let images,let maximum):
            let credential=try replacement(profile.credential,model:id,images:images,maximum:maximum)
            updated.save(DirectAPIProfile(id:profile.id,name:profile.name,credential:credential))
        }
        guard let selected=updated.selected else{throw Failure.profileChanged}
        return Result(profiles:updated,selection:DirectAPISelection(selected),changed:updated != source)
    }

    private static func replacement(_ previous:DirectAPICredential,model:String,images:Bool,maximum:Int?)throws->DirectAPICredential {
        // Claude requires the model's real documented output capacity. Never
        // borrow a prior model's upper bound or invent a fixed smaller limit.
        if previous.wireProtocol == .anthropic, !(maximum.map{$0>0} ?? false) {
            throw DirectAPIError.missingAnthropicOutputLimit
        }
        return try DirectAPICredential(base:previous.baseURL.absoluteString,key:previous.key,model:model,
            allowsImages:images,wireProtocol:previous.wireProtocol,
            nativeMaxTokens:previous.wireProtocol == .anthropic ? maximum:nil)
    }
}

#if DEBUG
/// Synthetic native UI test data. The model picker uses only in-memory state
/// with this launch argument and never calls a real endpoint or Keychain.
enum DirectModelSwitchFixture {
    static let firstID=UUID(uuidString:"00000000-0000-0000-0000-000000000031")!
    static let secondID=UUID(uuidString:"00000000-0000-0000-0000-000000000032")!
    static let dialogueID=UUID(uuidString:"00000000-0000-0000-0000-000000000033")!
    static var enabled:Bool { ProcessInfo.processInfo.environment["SOLAR_UI_TEST_MODEL_SWITCH"]=="1" }
    static var profiles:DirectAPIProfiles {
        let a=try! DirectAPICredential(base:"https://a.example.invalid/v1",key:"fixture-key-A",model:"mock-a")
        let b=try! DirectAPICredential(base:"https://b.example.invalid/v1",key:"fixture-key-B",model:"mock-b")
        return DirectAPIProfiles(profiles:[
            DirectAPIProfile(id:firstID,name:"模拟供应商 A",credential:a),
            DirectAPIProfile(id:secondID,name:"模拟供应商 B",credential:b)
        ],selectedID:firstID)
    }
    static func catalog(_ id:UUID)->[DirectAPIModel] {
        [DirectAPIModel(id:id==firstID ? "mock-a-next":"mock-b-next",ownedBy:"fixture",imageSupported:true)]
    }
}
#endif
