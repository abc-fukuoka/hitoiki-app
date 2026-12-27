import Capacitor
import Photos
import UIKit

final class HitoikiBridgeController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HitoikiMedia())
        bridge?.registerPluginInstance(HitoikiIOSBilling())
        bridge?.registerPluginInstance(HitoikiIOSInvite())
        bridge?.registerPluginInstance(HitoikiIOSOpen())
    }
}

@objc(HitoikiMedia)
final class HitoikiMedia: CAPPlugin, CAPBridgedPlugin {
    let identifier = "HitoikiMedia"
    let jsName = "HitoikiMedia"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)!,
        CAPPluginMethod(name: "saveImage", returnType: CAPPluginReturnPromise)!
    ]

    private var isAppPage: Bool {
        guard let url = bridge?.webView?.url else { return false }
        return url.scheme == "capacitor" || url.host == "localhost"
    }

    private func pngData(from value: String) -> Data? {
        let prefix = "data:image/png;base64,"
        guard value.hasPrefix(prefix), value.utf8.count <= 16_777_240,
              let data = Data(base64Encoded: String(value.dropFirst(prefix.count))),
              data.count <= 12_582_912 else { return nil }
        guard data.starts(with: [137,80,78,71,13,10,26,10]), UIImage(data: data) != nil else { return nil }
        return data
    }

    @objc func share(_ call: CAPPluginCall) {
        if !Thread.isMainThread {
            DispatchQueue.main.async { self.share(call) }
            return
        }
        guard isAppPage else {
            call.reject("Share sheet unavailable")
            return
        }
        var items: [Any] = []
        if let text = call.getString("text"), !text.isEmpty {
            items.append(text)
        }
        if let value = call.getString("image"), !value.isEmpty {
            guard let data = pngData(from: value), let photo = UIImage(data: data) else {
                call.reject("Invalid image")
                return
            }
            items.append(photo)
        }
        guard !items.isEmpty else {
            call.reject("Nothing to share")
            return
        }
        let activityItems = items
        DispatchQueue.main.async { [weak self] in
            guard let controller = self?.bridge?.viewController,
                  controller.presentedViewController == nil else {
                call.reject("Share sheet unavailable")
                return
            }
            let sheet = UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = controller.view
            sheet.popoverPresentationController?.sourceRect = controller.view.bounds
            sheet.completionWithItemsHandler = { _, completed, _, error in
                if let error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }
            controller.present(sheet, animated: true)
        }
    }

    @objc func saveImage(_ call: CAPPluginCall) {
        if !Thread.isMainThread {
            DispatchQueue.main.async { self.saveImage(call) }
            return
        }
        guard isAppPage else {
            call.reject("Photo library unavailable")
            return
        }
        guard let value = call.getString("image"), let data = pngData(from: value) else {
            call.reject("Invalid image")
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("photoPermission")
                return
            }
            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetCreationRequest.forAsset()
                request.addResource(with: .photo, data: data, options: nil)
            }, completionHandler: { success, error in
                if success { call.resolve() }
                else { call.reject(error?.localizedDescription ?? "Image could not be saved") }
            })
        }
    }
}
