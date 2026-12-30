#!/usr/bin/env python3
"""Deterministic Xcode project, no Ruby/XcodeGen dependencies."""
from pathlib import Path
import hashlib
from xml.etree import ElementTree as ET
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/"SolarDialogue.xcodeproj"
OUT.mkdir(exist_ok=True)
ids={}
def id(name):
    if name not in ids:ids[name]=hashlib.sha1(name.encode()).hexdigest().upper()[:24]
    return ids[name]
objects=[]
def obj(name,body):objects.append(f"\t\t{id(name)} = {{ {body} }};");return id(name)
def refs(names):return "("+", ".join(id(x) for x in names)+", )"
files={}
for group,folder in [("App","App"),("Core","Core"),("UITests","UITests")]:
    files[group]=[p.name for p in sorted((ROOT/folder).glob("*.swift"))]
    for p in files[group]:
        obj(group+"/"+p,f'isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = "{p}"; sourceTree = "<group>";')
        obj("build:"+group+"/"+p,f"isa = PBXBuildFile; fileRef = {id(group+'/'+p)};")
for f,kind in [("BreezeVoiceBridge.cpp","sourcecode.cpp.cpp"),("BreezeVoiceBridge.h","sourcecode.c.h"),("SolarVoice-Bridging-Header.h","sourcecode.c.h")]:
    obj("Native/"+f,f'isa = PBXFileReference; lastKnownFileType = {kind}; path = "{f}"; sourceTree = "<group>";')
    if f.endswith(".cpp"):obj("build:Native/"+f,f"isa = PBXBuildFile; fileRef = {id('Native/'+f)};")
for f in ["sherpa-onnx","onnxruntime"]:
    obj("runtime:"+f,f'isa = PBXFileReference; lastKnownFileType = wrapper.xcframework; path = "Vendor/{f}.xcframework"; sourceTree = SOURCE_ROOT;')
    obj("build:runtime:"+f,f'isa = PBXBuildFile; fileRef = {id("runtime:"+f)};')
obj("group:Native",f'isa = PBXGroup; children = {refs(["Native/BreezeVoiceBridge.cpp","Native/BreezeVoiceBridge.h","Native/SolarVoice-Bridging-Header.h"])}; path = Native; sourceTree = "<group>";')
obj("group:runtime",f'isa = PBXGroup; children = {refs(["runtime:sherpa-onnx","runtime:onnxruntime"])}; name = Runtime; sourceTree = "<group>";')
for f,kind in [("Assets.xcassets","folder.assetcatalog"),("Info.plist","text.plist.xml"),("PrivacyInfo.xcprivacy","text.xml"),("VoiceLicenses","folder"),("VoiceSamples","folder")]:
    obj("App/"+f,f'isa = PBXFileReference; lastKnownFileType = {kind}; path = "{f}"; sourceTree = "<group>";')
    if f!="Info.plist":obj("build:App/"+f,f"isa = PBXBuildFile; fileRef = {id('App/'+f)};")
obj("product",'isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = SolarDialogue.app; sourceTree = BUILT_PRODUCTS_DIR;')
obj("group:App",f'isa = PBXGroup; children = {refs(["App/"+x for x in files["App"]+["Assets.xcassets","Info.plist","PrivacyInfo.xcprivacy","VoiceLicenses","VoiceSamples"]])}; path = App; sourceTree = "<group>";')
obj("group:Core",f'isa = PBXGroup; children = {refs(["Core/"+x for x in files["Core"]])}; path = Core; sourceTree = "<group>";')
obj("testproduct",'isa = PBXFileReference; explicitFileType = wrapper.cfbundle; includeInIndex = 0; path = SolarDialogueUITests.xctest; sourceTree = BUILT_PRODUCTS_DIR;')
obj("group:UITests",f'isa = PBXGroup; children = {refs(["UITests/"+x for x in files["UITests"]])}; path = UITests; sourceTree = "<group>";')
obj("group:products",f'isa = PBXGroup; children = {refs(["product","testproduct"])}; name = Products; sourceTree = "<group>";')
obj("group:main",f'isa = PBXGroup; children = {refs(["group:App","group:Core","group:UITests","group:Native","group:runtime","group:products"])}; sourceTree = "<group>";')
obj("sources",f'isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = {refs(["build:"+g+"/"+p for g in ["App","Core"] for p in files[g]]+["build:Native/BreezeVoiceBridge.cpp"])}; runOnlyForDeploymentPostprocessing = 0;')
obj("resources",f'isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = {refs(["build:App/Assets.xcassets","build:App/PrivacyInfo.xcprivacy","build:App/VoiceLicenses","build:App/VoiceSamples"])}; runOnlyForDeploymentPostprocessing = 0;')
obj("frameworks",f'isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = {refs(["build:runtime:sherpa-onnx","build:runtime:onnxruntime"])}; runOnlyForDeploymentPostprocessing = 0;')
obj("testsources",f'isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = {refs(["build:UITests/"+p for p in files["UITests"]])}; runOnlyForDeploymentPostprocessing = 0;')
obj("testresources",'isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
obj("testframeworks",'isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
obj("testproxy",f'isa = PBXContainerItemProxy; containerPortal = {id("project")}; proxyType = 1; remoteGlobalIDString = {id("target")}; remoteInfo = SolarDialogue;')
obj("testdependency",f'isa = PBXTargetDependency; target = {id("target")}; targetProxy = {id("testproxy")};')
for config in ["Debug","Release"]:
    obj("project:"+config,f'isa = XCBuildConfiguration; buildSettings = {{ SDKROOT = iphoneos; IPHONEOS_DEPLOYMENT_TARGET = 17.0; SWIFT_VERSION = 5.0; CLANG_ENABLE_MODULES = YES; }}; name = {config};')
    flags="SWIFT_OPTIMIZATION_LEVEL = \"-Onone\"; SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;" if config=="Debug" else 'SWIFT_OPTIMIZATION_LEVEL = "-O"; GCC_OPTIMIZATION_LEVEL = 3;'
    obj("target:"+config,f'isa = XCBuildConfiguration; buildSettings = {{ PRODUCT_BUNDLE_IDENTIFIER = org.solar.dialogue; PRODUCT_NAME = SolarDialogue; MARKETING_VERSION = 1.5.1; CURRENT_PROJECT_VERSION = 7; SWIFT_OBJC_BRIDGING_HEADER = Native/SolarVoice-Bridging-Header.h; CLANG_CXX_LANGUAGE_STANDARD = "c++17"; OTHER_LDFLAGS = ("$(inherited)", "-lc++", "-framework", CoreML, "-framework", Network, "-framework", CoreFoundation, "-framework", Foundation); GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = App/Info.plist; ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; TARGETED_DEVICE_FAMILY = 1; SUPPORTED_PLATFORMS = "iphoneos iphonesimulator"; SWIFT_STRICT_CONCURRENCY = minimal; {flags} }}; name = {config};')
    obj("testtarget:"+config,f'isa = XCBuildConfiguration; buildSettings = {{ PRODUCT_BUNDLE_IDENTIFIER = org.solar.dialogue.uitests; PRODUCT_NAME = SolarDialogueUITests; GENERATE_INFOPLIST_FILE = YES; CODE_SIGN_STYLE = Automatic; TEST_TARGET_NAME = SolarDialogue; TARGETED_DEVICE_FAMILY = 1; SUPPORTED_PLATFORMS = "iphoneos iphonesimulator"; SWIFT_STRICT_CONCURRENCY = minimal; {flags} }}; name = {config};')
for prefix in ["project","target","testtarget"]:
    obj("configs:"+prefix,f'isa = XCConfigurationList; buildConfigurations = {refs([prefix+":Debug",prefix+":Release"])}; defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
obj("target",f'isa = PBXNativeTarget; buildConfigurationList = {id("configs:target")}; buildPhases = {refs(["sources","frameworks","resources"])}; buildRules = (); dependencies = (); name = SolarDialogue; productName = SolarDialogue; productReference = {id("product")}; productType = "com.apple.product-type.application";')
obj("testtarget",f'isa = PBXNativeTarget; buildConfigurationList = {id("configs:testtarget")}; buildPhases = {refs(["testsources","testframeworks","testresources"])}; buildRules = (); dependencies = {refs(["testdependency"])}; name = SolarDialogueUITests; productName = SolarDialogueUITests; productReference = {id("testproduct")}; productType = "com.apple.product-type.bundle.ui-testing";')
obj("project",f'isa = PBXProject; attributes = {{ LastSwiftUpdateCheck = 2600; LastUpgradeCheck = 2600; TargetAttributes = {{ {id("testtarget")} = {{ TestTargetID = {id("target")}; }}; }}; }}; buildConfigurationList = {id("configs:project")}; compatibilityVersion = "Xcode 14.0"; developmentRegion = zh_CN; knownRegions = (en, Base, zh_CN); mainGroup = {id("group:main")}; productRefGroup = {id("group:products")}; projectDirPath = ""; projectRoot = ""; targets = {refs(["target","testtarget"])};')
(OUT/"project.pbxproj").write_text("// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {};\n\tobjectVersion = 56;\n\tobjects = {\n"+"\n".join(objects)+"\n\t};\n\trootObject = "+id("project")+";\n}\n")
scheme=OUT/"xcshareddata"/"xcschemes";scheme.mkdir(parents=True,exist_ok=True)
ref=f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{id("target")}" BuildableName="SolarDialogue.app" BlueprintName="SolarDialogue" ReferencedContainer="container:SolarDialogue.xcodeproj"/>'
testref=f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{id("testtarget")}" BuildableName="SolarDialogueUITests.xctest" BlueprintName="SolarDialogueUITests" ReferencedContainer="container:SolarDialogue.xcodeproj"/>'
xml=f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="2600" version="1.7">
<BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{ref}</BuildActionEntry><BuildActionEntry buildForTesting="YES" buildForRunning="NO" buildForProfiling="NO" buildForArchiving="NO" buildForAnalyzing="NO">{testref}</BuildActionEntry></BuildActionEntries></BuildAction>
<TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES"><Testables><TestableReference skipped="NO">{testref}</TestableReference></Testables></TestAction>
<LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">{ref}</BuildableProductRunnable></LaunchAction>
<ProfileAction buildConfiguration="Release" shouldUseLaunchSchemeArgsEnv="YES" savedToolIdentifier="" useCustomWorkingDirectory="NO" debugDocumentVersioning="YES"><BuildableProductRunnable runnableDebuggingMode="0">{ref}</BuildableProductRunnable></ProfileAction>
<AnalyzeAction buildConfiguration="Debug"/><ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
'''
ET.fromstring(xml);(scheme/"SolarDialogue.xcscheme").write_text(xml)
print("Generated Xcode project",len(objects),"objects")
