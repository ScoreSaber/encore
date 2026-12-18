// swift-tools-version: 5.9
import PackageDescription

// DO NOT MODIFY THIS FILE - managed by Capacitor CLI commands
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "symlinks/capacitor-ios"),
        .package(name: "CapawesomeCapacitorNodejs", path: "../../../../../node_modules/.pnpm/@capawesome+capacitor-nodejs@0.3.1_@capacitor+core@9.1.1/node_modules/@capawesome/capacitor-nodejs")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "CapawesomeCapacitorNodejs", package: "CapawesomeCapacitorNodejs")
            ]
        )
    ]
)
