import Capacitor
import CoreBluetooth
import Security
import UIKit
import UniformTypeIdentifiers

private let encoreSurfaceColor = UIColor { traits in
    traits.userInterfaceStyle == .dark
        ? UIColor(red: 9.0 / 255.0, green: 9.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
        : .white
}

class EncoreBridgeViewController: CAPBridgeViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = encoreSurfaceColor
        configureWebView()
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(EncoreDevicePlugin())
        configureWebView()
    }

    private func configureWebView() {
        guard let webView else { return }
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.scrollView.isScrollEnabled = false
    }
}

@objc(EncoreDevicePlugin)
class EncoreDevicePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    private static var pendingUrls: [String] = []
    private static weak var activeInstance: EncoreDevicePlugin?
    private static var listenersReady = false

    static func handleIncomingUrl(_ url: URL) {
        let value = url.absoluteString
        guard !value.isEmpty else { return }
        DispatchQueue.main.async {
            if let plugin = activeInstance, listenersReady {
                plugin.notifyListeners("urlOpened", data: ["url": value])
            } else {
                pendingUrls.append(value)
            }
        }
    }

    let identifier = "EncoreDevicePlugin"
    let jsName = "EncoreDevice"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isHeadset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSecretKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "chooseFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveTextFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openTextFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setDaemonEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePendingUrls", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startQuestScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopQuestScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connectQuest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeQuest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readQuest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnectQuest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "findAdbConnectPort", returnType: CAPPluginReturnPromise)
    ]
    private var pickerCall: CAPPluginCall?
    private var pickerExtensions: [String] = []
    private var exportCall: CAPPluginCall?
    private var exportDirectory: URL?
    private var exportFileName: String = "encore-log.txt"
    private let maxImportBytes = 128 * 1024 * 1024
    private lazy var questBluetooth = QuestBluetooth { [weak self] devices in
        self?.notifyListeners("questBluetoothDevices", data: ["devices": devices])
    }
    private var adbLookups: [AdbConnectLookup] = []

    override func load() {
        DispatchQueue.main.async {
            Self.activeInstance = self
        }
    }

    @objc func isHeadset(_ call: CAPPluginCall) {
        call.resolve(["headset": false])
    }

    @objc func getSecretKey(_ call: CAPPluginCall) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.scoresaber.encore",
            kSecAttrAccount as String: "daemon-master",
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var existing: CFTypeRef?
        let read = SecItemCopyMatching(query as CFDictionary, &existing)
        if read == errSecSuccess, let key = existing as? Data, key.count == 32 {
            call.resolve(["key": key.base64EncodedString(), "backend": "keychain"])
            return
        }
        guard read == errSecItemNotFound else {
            call.reject("Encore could not open iOS secure storage", "mobile.secure-storage")
            return
        }
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            call.reject("Encore could not create its secure storage key", "mobile.secure-storage")
            return
        }
        let key = Data(bytes)
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.scoresaber.encore",
            kSecAttrAccount as String: "daemon-master",
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: key
        ]
        let written = SecItemAdd(item as CFDictionary, nil)
        guard written == errSecSuccess else {
            call.reject("Encore could not save its secure storage key", "mobile.secure-storage")
            return
        }
        call.resolve(["key": key.base64EncodedString(), "backend": "keychain"])
    }

    @objc func chooseFile(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pickerCall == nil && self.exportCall == nil else {
                call.reject("Finish choosing the current file first", "mobile.file-picker")
                return
            }
            self.pickerCall = call
            self.pickerExtensions = call.getArray("extensions", String.self) ?? []
            let resolvedTypes = self.pickerExtensions.compactMap { UTType(filenameExtension: $0) }
            let hasCustomExtension = resolvedTypes.count < self.pickerExtensions.count || resolvedTypes.contains(where: { $0.isDynamic })
            let contentTypes: [UTType] = (resolvedTypes.isEmpty || hasCustomExtension) ? [.item] : resolvedTypes
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: contentTypes, asCopy: true)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    @objc func saveTextFile(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("Text is required", "mobile.file-picker")
            return
        }
        let rawName = call.getString("fileName") ?? "encore-log.txt"
        let baseName = URL(fileURLWithPath: rawName).lastPathComponent
        let safeName = (baseName.isEmpty || baseName == "." || baseName == "..") ? "encore-log.txt" : baseName

        DispatchQueue.main.async {
            guard self.pickerCall == nil && self.exportCall == nil else {
                call.reject("Finish the current file action first", "mobile.file-picker")
                return
            }
            var exports: URL?
            do {
                let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                let directory = cache.appendingPathComponent("encore-exports").appendingPathComponent(UUID().uuidString)
                exports = directory
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let destination = directory.appendingPathComponent(safeName)
                try Data(text.utf8).write(to: destination, options: .atomic)
                let picker = UIDocumentPickerViewController(forExporting: [destination], asCopy: true)
                picker.delegate = self
                self.exportCall = call
                self.exportDirectory = directory
                self.exportFileName = safeName
                self.bridge?.viewController?.present(picker, animated: true)
            } catch {
                if let exports { try? FileManager.default.removeItem(at: exports) }
                call.reject("Encore could not prepare the file to save", "mobile.file-picker", error)
            }
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        if let call = exportCall {
            if let directory = exportDirectory { try? FileManager.default.removeItem(at: directory) }
            exportCall = nil
            exportDirectory = nil
            call.resolve(["status": "cancelled"])
            return
        }
        pickerCall?.resolve(["status": "cancelled"])
        pickerCall = nil
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if let call = exportCall {
            let fileName = urls.first?.lastPathComponent ?? exportFileName
            if let directory = exportDirectory { try? FileManager.default.removeItem(at: directory) }
            exportCall = nil
            exportDirectory = nil
            call.resolve(["status": "saved", "path": fileName])
            return
        }
        guard let call = pickerCall else { return }
        pickerCall = nil
        guard let source = urls.first else {
            call.resolve(["status": "cancelled"])
            return
        }
        let extensions = pickerExtensions
        let accessed = source.startAccessingSecurityScopedResource()
        defer { if accessed { source.stopAccessingSecurityScopedResource() } }
        var directory: URL?
        do {
            guard extensions.isEmpty || extensions.contains(source.pathExtension.lowercased()) else {
                call.reject("Choose a supported file", "mobile.file-picker")
                return
            }
            let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            let imports = cache.appendingPathComponent("encore-imports").appendingPathComponent(UUID().uuidString)
            directory = imports
            try FileManager.default.createDirectory(at: imports, withIntermediateDirectories: true)
            let destination = imports.appendingPathComponent(source.lastPathComponent)
            guard FileManager.default.createFile(atPath: destination.path, contents: nil) else {
                call.reject("Encore could not create the import file", "mobile.file-picker")
                try FileManager.default.removeItem(at: imports)
                return
            }
            let input = try FileHandle(forReadingFrom: source)
            defer { try? input.close() }
            let output = try FileHandle(forWritingTo: destination)
            defer { try? output.close() }
            var size = 0
            while let bytes = try input.read(upToCount: 64 * 1024), !bytes.isEmpty {
                size += bytes.count
                guard size <= maxImportBytes else {
                    call.reject("Choose a file smaller than 128 MiB", "mobile.file-picker")
                    try FileManager.default.removeItem(at: imports)
                    return
                }
                try output.write(contentsOf: bytes)
            }
            call.resolve(["status": "selected", "path": destination.path, "fileName": source.lastPathComponent])
        } catch {
            if let directory { try? FileManager.default.removeItem(at: directory) }
            call.reject("Encore could not read the selected file", "mobile.file-picker", error)
        }
    }

    @objc func openTextFile(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.resolve(["status": "failed", "detail": "Text is required"])
            return
        }
        let rawName = call.getString("fileName") ?? "encore-log.txt"
        let baseName = URL(fileURLWithPath: rawName).lastPathComponent
        let safeName = (baseName.isEmpty || baseName == "." || baseName == "..") ? "encore-log.txt" : baseName

        DispatchQueue.main.async {
            var shareDir: URL?
            do {
                let cache = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                let directory = cache.appendingPathComponent("encore-shares").appendingPathComponent(UUID().uuidString)
                shareDir = directory
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let destination = directory.appendingPathComponent(safeName)
                try Data(text.utf8).write(to: destination, options: .atomic)
                guard let presenter = self.bridge?.viewController else {
                    try? FileManager.default.removeItem(at: directory)
                    call.resolve(["status": "failed", "detail": "No view controller available"])
                    return
                }
                let activity = UIActivityViewController(activityItems: [destination], applicationActivities: nil)
                if let popover = activity.popoverPresentationController {
                    popover.sourceView = presenter.view
                    popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
                    popover.permittedArrowDirections = []
                }
                activity.completionWithItemsHandler = { _, _, _, _ in
                    try? FileManager.default.removeItem(at: directory)
                    call.resolve(["status": "opened"])
                }
                presenter.present(activity, animated: true)
            } catch {
                if let shareDir { try? FileManager.default.removeItem(at: shareDir) }
                call.resolve(["status": "failed", "detail": error.localizedDescription])
            }
        }
    }

    @objc func setDaemonEnabled(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func takePendingUrls(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            Self.activeInstance = self
            Self.listenersReady = true
            let urls = Self.pendingUrls
            Self.pendingUrls.removeAll()
            call.resolve(["urls": urls])
        }
    }

    @objc func copyText(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("Text is required")
            return
        }
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            call.resolve()
        }
    }

    @objc func openLink(_ call: CAPPluginCall) {
        guard let address = call.getString("url"), let url = URL(string: address),
              let scheme = url.scheme?.lowercased(), ["http", "https", "mailto", "steam", "beatsaver", "modelsaber", "scoresaber"].contains(scheme) else {
            call.resolve(["status": "blocked"])
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { opened in
                call.resolve(["status": opened ? "opened" : "blocked"])
            }
        }
    }

    @objc func startQuestScan(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.questBluetooth.startScan(call) }
    }

    @objc func stopQuestScan(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.questBluetooth.stopScan()
            call.resolve()
        }
    }

    @objc func connectQuest(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.questBluetooth.connect(call) }
    }

    @objc func writeQuest(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.questBluetooth.write(call) }
    }

    @objc func readQuest(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.questBluetooth.read(call) }
    }

    @objc func disconnectQuest(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.questBluetooth.disconnect()
            call.resolve()
        }
    }

    @objc func findAdbConnectPort(_ call: CAPPluginCall) {
        guard let host = call.getString("host") else {
            call.reject("Host is required")
            return
        }
        DispatchQueue.main.async {
            let lookup = AdbConnectLookup(host: host) { [weak self] lookup, port in
                self?.adbLookups.removeAll { $0 === lookup }
                if let port {
                    call.resolve(["port": port])
                } else {
                    call.reject("The headset isn't advertising wireless debugging", "mobile.wireless-debugging")
                }
            }
            self.adbLookups.append(lookup)
            lookup.start()
        }
    }
}

private final class AdbConnectLookup: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
    private let host: String
    private let finish: (AdbConnectLookup, Int?) -> Void
    private let browser = NetServiceBrowser()
    private var services: [NetService] = []
    private var settled = false

    init(host: String, finish: @escaping (AdbConnectLookup, Int?) -> Void) {
        self.host = host
        self.finish = finish
    }

    func start() {
        browser.delegate = self
        browser.searchForServices(ofType: "_adb-tls-connect._tcp.", inDomain: "local.")
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { self.settle(nil) }
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        services.append(service)
        service.delegate = self
        service.resolve(withTimeout: 5)
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String: NSNumber]) {
        settle(nil)
    }

    func netServiceDidResolveAddress(_ sender: NetService) {
        if sender.port > 0, (sender.addresses ?? []).contains(where: { numericHost($0) == host }) {
            settle(sender.port)
        }
    }

    private func settle(_ port: Int?) {
        guard !settled else { return }
        settled = true
        browser.stop()
        services.forEach { $0.stop() }
        finish(self, port)
    }
}

private func numericHost(_ address: Data) -> String? {
    address.withUnsafeBytes { raw -> String? in
        guard let socketAddress = raw.baseAddress?.assumingMemoryBound(to: sockaddr.self) else { return nil }
        var name = [CChar](repeating: 0, count: Int(NI_MAXHOST))
        guard getnameinfo(socketAddress, socklen_t(address.count), &name, socklen_t(name.count), nil, 0, NI_NUMERICHOST) == 0 else { return nil }
        return String(cString: name)
    }
}

private let questCompanionService = CBUUID(string: "FEB8")
private let questCompanionCharacteristic = CBUUID(string: "7A442881-509C-47FA-AC02-B06A37D9EB76")

private final class QuestBluetooth: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let onDevices: ([[String: String]]) -> Void
    private var central: CBCentralManager?
    private var waitingForState: [CAPPluginCall] = []
    private var found: [(peripheral: CBPeripheral, name: String)] = []
    private var peripheral: CBPeripheral?
    private var characteristic: CBCharacteristic?
    private var connectCall: CAPPluginCall?
    private var connectDeadline: DispatchWorkItem?
    private var writeCall: CAPPluginCall?
    private var readCall: CAPPluginCall?

    init(onDevices: @escaping ([[String: String]]) -> Void) {
        self.onDevices = onDevices
    }

    func startScan(_ call: CAPPluginCall) {
        guard let central else {
            waitingForState.append(call)
            central = CBCentralManager(delegate: self, queue: .main)
            return
        }
        if central.state == .unknown || central.state == .resetting {
            waitingForState.append(call)
            return
        }
        scan(call, central)
    }

    func stopScan() {
        if central?.isScanning == true { central?.stopScan() }
    }

    func connect(_ call: CAPPluginCall) {
        guard let central, central.state == .poweredOn else {
            call.reject("Bluetooth is not ready", "unavailable")
            return
        }
        guard let id = call.getString("deviceId").flatMap(UUID.init(uuidString:)),
              let target = found.first(where: { $0.peripheral.identifier == id }) else {
            call.reject("That headset is no longer nearby", "unavailable")
            return
        }
        stopScan()
        disconnect()
        connectCall = call
        peripheral = target.peripheral
        target.peripheral.delegate = self
        let deadline = DispatchWorkItem { [weak self] in self?.failConnect("The headset did not answer over Bluetooth") }
        connectDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: deadline)
        central.connect(target.peripheral)
    }

    func write(_ call: CAPPluginCall) {
        guard let peripheral, let characteristic, writeCall == nil else {
            call.reject("The headset is not connected", "unavailable")
            return
        }
        guard let bytes = call.getArray("data", Int.self), bytes.allSatisfy({ (0...255).contains($0) }) else {
            call.reject("Bytes are required", "unavailable")
            return
        }
        writeCall = call
        peripheral.writeValue(Data(bytes.map(UInt8.init)), for: characteristic, type: .withResponse)
    }

    func read(_ call: CAPPluginCall) {
        guard let peripheral, let characteristic, readCall == nil else {
            call.reject("The headset is not connected", "unavailable")
            return
        }
        readCall = call
        peripheral.readValue(for: characteristic)
    }

    func disconnect() {
        guard let current = peripheral else { return }
        central?.cancelPeripheralConnection(current)
        reset("The headset disconnected")
    }

    private func scan(_ call: CAPPluginCall, _ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            found.removeAll()
            onDevices([])
            central.scanForPeripherals(withServices: [questCompanionService])
            call.resolve()
        case .poweredOff:
            call.reject("Bluetooth is off", "off")
        case .unauthorized:
            call.reject("Encore is not allowed to use Bluetooth", "denied")
        default:
            call.reject("Bluetooth is unavailable", "unavailable")
        }
    }

    private func failConnect(_ message: String) {
        guard connectCall != nil else { return }
        if let current = peripheral { central?.cancelPeripheralConnection(current) }
        reset(message)
    }

    private func reset(_ message: String) {
        connectDeadline?.cancel()
        connectDeadline = nil
        peripheral = nil
        characteristic = nil
        for call in [connectCall, writeCall, readCall].compactMap({ $0 }) { call.reject(message, "unavailable") }
        connectCall = nil
        writeCall = nil
        readCall = nil
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .unknown || central.state == .resetting { return }
        let waiting = waitingForState
        waitingForState.removeAll()
        for call in waiting { scan(call, central) }
        if central.state != .poweredOn { reset("Bluetooth turned off") }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        guard !found.contains(where: { $0.peripheral.identifier == peripheral.identifier }) else { return }
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? "Meta Quest"
        found.append((peripheral, name))
        onDevices(found.map { ["deviceId": $0.peripheral.identifier.uuidString, "name": $0.name] })
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral == self.peripheral else { return }
        peripheral.discoverServices([questCompanionService])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        guard peripheral == self.peripheral else { return }
        failConnect(error?.localizedDescription ?? "The headset refused the Bluetooth connection")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        guard peripheral == self.peripheral else { return }
        reset(error?.localizedDescription ?? "The headset disconnected")
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let service = peripheral.services?.first(where: { $0.uuid == questCompanionService }) else {
            failConnect(error?.localizedDescription ?? "The headset has no setup service")
            return
        }
        peripheral.discoverCharacteristics([questCompanionCharacteristic], for: service)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let match = service.characteristics?.first(where: { $0.uuid == questCompanionCharacteristic }) else {
            failConnect(error?.localizedDescription ?? "The headset has no setup characteristic")
            return
        }
        connectDeadline?.cancel()
        connectDeadline = nil
        characteristic = match
        let name = found.first(where: { $0.peripheral == peripheral })?.name ?? peripheral.name ?? "Meta Quest"
        connectCall?.resolve(["name": name])
        connectCall = nil
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let call = writeCall else { return }
        writeCall = nil
        if let error { call.reject(error.localizedDescription, "unavailable") } else { call.resolve() }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let call = readCall else { return }
        readCall = nil
        if let error {
            call.reject(error.localizedDescription, "unavailable")
            return
        }
        call.resolve(["data": (characteristic.value ?? Data()).map { Int($0) }])
    }
}
