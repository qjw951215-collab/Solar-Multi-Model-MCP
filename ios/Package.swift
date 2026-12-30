// swift-tools-version: 5.9
import PackageDescription
let package=Package(
    name:"SolarDialogueCore",
    platforms:[.macOS(.v13),.iOS(.v17)],
    products:[.library(name:"SolarDialogueCore",targets:["SolarDialogueCore"])],
    targets:[
        .target(name:"SolarDialogueCore",path:"Core"),
        .testTarget(name:"SolarDialogueCoreTests",dependencies:["SolarDialogueCore"],path:"Tests")
    ]
)
