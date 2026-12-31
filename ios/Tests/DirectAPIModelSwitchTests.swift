import XCTest
@testable import SolarDialogueCore

final class DirectAPIModelSwitchTests:XCTestCase {
    private func profile(_ name:String,wire:DirectAPIProtocol = .openAI,
                         model:String="previous",images:Bool=true,maximum:Int?=nil)throws->DirectAPIProfile {
        let credential=try DirectAPICredential(base:"https://"+name+".example.invalid/v1",key:"fixture-"+name,
            model:model,allowsImages:images,wireProtocol:wire,nativeMaxTokens:maximum)
        return DirectAPIProfile(name:name,credential:credential)
    }

    func testSavedProfileSwitchUpdatesSelectionOnly()throws{
        let a=try profile("supplier-a"),b=try profile("supplier-b")
        let old=DirectAPIProfiles(profiles:[a,b],selectedID:a.id)
        let result=try DirectAPIModelSwitch.apply(to:old,profileID:b.id,choice:.saved)
        XCTAssertTrue(result.changed)
        XCTAssertEqual(result.selection.id,b.id)
        XCTAssertEqual(result.profiles.selectedID,b.id)
        XCTAssertEqual(result.profiles.profiles,[a,b])
        XCTAssertEqual(old.selectedID,a.id)
        let same=try DirectAPIModelSwitch.apply(to:result.profiles,profileID:b.id,choice:.saved)
        XCTAssertFalse(same.changed)
    }

    func testCatalogSwitchRetainsExactProviderAndKeyWithoutCopyingOldImageConsent()throws{
        let a=try profile("supplier-a"),b=try profile("supplier-b")
        let old=DirectAPIProfiles(profiles:[a,b],selectedID:a.id)
        let entry=DirectAPIModel(id:"new-model",ownedBy:"fixture",imageSupported:nil)
        let result=try DirectAPIModelSwitch.apply(to:old,profileID:b.id,
            choice:.catalog(id:entry.id,confirmImages:false,documentedMaximum:nil),catalog:[entry])
        let selected=try XCTUnwrap(result.profiles.selected)
        XCTAssertEqual(selected.id,b.id)
        XCTAssertEqual(selected.id,result.selection.id)
        XCTAssertEqual(selected.name,b.name)
        XCTAssertEqual(selected.credential.key,b.credential.key)
        XCTAssertEqual(selected.credential.baseURL,b.credential.baseURL)
        XCTAssertEqual(selected.credential.wireProtocol,b.credential.wireProtocol)
        XCTAssertEqual(selected.credential.model,entry.id)
        XCTAssertFalse(selected.credential.allowsImages)
        XCTAssertEqual(result.profiles.profiles.first,a)
        XCTAssertEqual(old.profiles,[a,b])
    }

    func testCatalogRejectsMissingEntryAndExplicitlyUnsupportedImage()throws{
        let a=try profile("supplier-a")
        let old=DirectAPIProfiles(profiles:[a],selectedID:a.id)
        XCTAssertThrowsError(try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.catalog(id:"missing",confirmImages:false,documentedMaximum:nil),catalog:[])){
            XCTAssertEqual($0 as? DirectAPIModelSwitch.Failure,.staleCatalog)
        }
        let entry=DirectAPIModel(id:"text-only",ownedBy:nil,imageSupported:false)
        XCTAssertThrowsError(try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.catalog(id:entry.id,confirmImages:true,documentedMaximum:nil),catalog:[entry])){
            XCTAssertEqual($0 as? DirectAPIError,.imagesNotEnabled)
        }
        XCTAssertEqual(old.selected,a)
    }

    func testClaudeUsesNewAdvertisedMaximumNotOldOrUserLowerValue()throws{
        let a=try profile("native-claude",wire:.anthropic,maximum:100_000)
        let old=DirectAPIProfiles(profiles:[a],selectedID:a.id)
        let entry=DirectAPIModel(id:"native-new",ownedBy:nil,maxTokens:256_000)
        let result=try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.catalog(id:entry.id,confirmImages:false,documentedMaximum:10),catalog:[entry])
        XCTAssertEqual(result.profiles.selected?.credential.nativeMaxTokens,256_000)
        XCTAssertEqual(old.selected?.credential.nativeMaxTokens,100_000)
        XCTAssertThrowsError(try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.manual(id:"native-manual",confirmImages:false,documentedMaximum:nil))){
            XCTAssertEqual($0 as? DirectAPIError,.missingAnthropicOutputLimit)
        }
        let manual=try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.manual(id:"native-manual",confirmImages:false,documentedMaximum:200_000))
        XCTAssertEqual(manual.profiles.selected?.credential.nativeMaxTokens,200_000)
    }

    func testManualGeminiModelValidationAndDeletedProfile()throws{
        let a=try profile("native-gemini",wire:.gemini,model:"models/gemini-old")
        let old=DirectAPIProfiles(profiles:[a],selectedID:a.id)
        XCTAssertThrowsError(try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.manual(id:"models/../escape",confirmImages:false,documentedMaximum:nil))){
            XCTAssertEqual($0 as? DirectAPIError,.invalidModel)
        }
        XCTAssertThrowsError(try DirectAPIModelSwitch.apply(to:old,profileID:UUID(),choice:.saved)){
            XCTAssertEqual($0 as? DirectAPIModelSwitch.Failure,.profileChanged)
        }
        let manual=try DirectAPIModelSwitch.apply(to:old,profileID:a.id,
            choice:.manual(id:"models/gemini-next",confirmImages:true,documentedMaximum:nil))
        XCTAssertEqual(manual.profiles.selected?.credential.model,"models/gemini-next")
        XCTAssertTrue(manual.profiles.selected?.credential.allowsImages==true)
    }
}
