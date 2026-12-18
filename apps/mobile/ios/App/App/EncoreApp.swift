import Capacitor
import SwiftUI

@main
struct EncoreApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            EncoreView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                    EncoreDevicePlugin.handleIncomingUrl(url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}

private struct EncoreView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> EncoreBridgeViewController {
        EncoreBridgeViewController()
    }

    func updateUIViewController(_ controller: EncoreBridgeViewController, context: Context) {}
}
