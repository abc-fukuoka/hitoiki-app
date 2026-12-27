import Capacitor
import Photos
import UIKit

public final class HitoikiBridgeController: CAPBridgeViewController {
    override public func capacitorDidLoad() {
        bridge?.registerPluginInstance(HitoikiMedia())
        NSLog("HITOIKI_MEDIA_REGISTERED")
        #if DEBUG
        runSaveSelfTest()
        #endif
    }

    #if DEBUG
    /// Simulator smoke test (CI only, never in Release/TestFlight):
    /// call saveImage through the real JS bridge exactly like the web
    /// side does, so a missing plugin registration fails the build.
    private func runSaveSelfTest() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
            guard let webView = self?.bridge?.webView else {
                NSLog("HITOIKI_SAVE_TEST_FAIL no-webview")
                return
            }
            let size = CGSize(width: 1080, height: 1920)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = true
            // Noisy photographic-like content, not a flat colour: the
            // real share image is a detailed 1080x1920 picture, and a
            // tiny flat PNG would not exercise the bridge payload.
            let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
                var seed: UInt64 = 0x9E3779B97F4A7C15
                func next() -> CGFloat {
                    seed = seed &* 6364136223846793005 &+ 1442695040888963407
                    return CGFloat((seed >> 33) & 0xff) / 255
                }
                for y in stride(from: 0, to: Int(size.height), by: 8) {
                    for x in stride(from: 0, to: Int(size.width), by: 8) {
                        UIColor(red: next(), green: next(), blue: next(), alpha: 1).setFill()
                        ctx.fill(CGRect(x: x, y: y, width: 8, height: 8))
                    }
                }
            }
            guard let jpeg = image.jpegData(compressionQuality: 0.92) else {
                NSLog("HITOIKI_SAVE_TEST_FAIL jpeg")
                return
            }
            NSLog("HITOIKI_SAVE_TEST_BYTES %d", jpeg.count)
            let dataUrl = "data:image/jpeg;base64," + jpeg.base64EncodedString()
            webView.callAsyncJavaScript(
                "return await window.Capacitor.Plugins.HitoikiMedia.saveImage({image: img})",
                arguments: ["img": dataUrl],
                in: nil,
                in: .page
            ) { result in
                switch result {
                case .success:
                    NSLog("HITOIKI_SAVE_TEST_OK")
                case .failure(let error):
                    NSLog("HITOIKI_SAVE_TEST_FAIL %@", String(describing: error))
                }
            }
        }
    }
    #endif
}

@objc(HitoikiMedia)
public final class HitoikiMedia: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HitoikiMedia"
    public let jsName = "HitoikiMedia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveImage", returnType: CAPPluginReturnPromise)
    ]

    private var isAppPage: Bool {
        guard let url = bridge?.webView?.url else { return false }
        return url.scheme == "capacitor" || url.host == "localhost"
    }

    /// Decode the canvas image and normalize it to the exact story size.
    /// The previous 5 MB cap rejected valid 1080x1920 PNGs (especially with
    /// a photographic/custom background), so saving silently failed on iOS.
    private func image(from value: String) -> UIImage? {
        let prefixes = ["data:image/png;base64,", "data:image/jpeg;base64,"]
        guard let prefix = prefixes.first(where: { value.hasPrefix($0) }),
              value.utf8.count <= 34_000_000,
              let data = Data(
                base64Encoded: String(value.dropFirst(prefix.count)),
                options: [.ignoreUnknownCharacters]
              ),
              data.count <= 25_000_000,
              let source = UIImage(data: data),
              source.size.width > 0,
              source.size.height > 0 else { return nil }

        let storySize = CGSize(width: 1080, height: 1920)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: storySize, format: format).image { context in
            UIColor(red: 252 / 255, green: 249 / 255, blue: 240 / 255, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: storySize))
            let scale = min(storySize.width / source.size.width,
                            storySize.height / source.size.height)
            let drawnSize = CGSize(width: source.size.width * scale,
                                   height: source.size.height * scale)
            let origin = CGPoint(x: (storySize.width - drawnSize.width) / 2,
                                 y: (storySize.height - drawnSize.height) / 2)
            source.draw(in: CGRect(origin: origin, size: drawnSize))
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        guard isAppPage else {
            call.reject("Share sheet unavailable")
            return
        }
        var items: [Any] = []
        if let text = call.getString("text"), !text.isEmpty {
            items.append(text)
        }
        if let value = call.getString("image"), !value.isEmpty {
            guard let photo = image(from: value) else {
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
        guard isAppPage else {
            call.reject("Photo library unavailable")
            return
        }
        guard let value = call.getString("image"),
              let photo = image(from: value),
              let jpegData = photo.jpegData(compressionQuality: 0.92) else {
            call.reject("Invalid image")
            return
        }

        let save = {
            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetCreationRequest.forAsset()
                let options = PHAssetResourceCreationOptions()
                options.originalFilename = "hitoiki.jpg"
                request.addResource(with: .photo, data: jpegData, options: options)
            }, completionHandler: { success, error in
                if success {
                    // The web side shows 「✓ 画像を保存しました」 only after
                    // this resolve, so completion is never claimed early.
                    call.resolve([
                        "saved": true,
                        "width": 1080,
                        "height": 1920
                    ])
                } else if let error = error as NSError?,
                          error.domain == PHPhotosErrorDomain,
                          error.code == PHPhotosError.accessUserDenied.rawValue
                            || error.code == PHPhotosError.accessRestricted.rawValue {
                    // Existing web code maps this exact message to the
                    // photo-permission guidance.
                    call.reject("photoPermission")
                } else {
                    call.reject(error?.localizedDescription ?? "Image could not be saved")
                }
            })
        }

        // Permission behaviour on every save press:
        // - already authorized: save straight away, no popup/guidance
        // - not determined (first press): iOS shows the Photos
        //   permission popup; allow -> save, deny -> guidance
        // - denied/restricted: iOS will not show the popup again, so
        //   open this app's Settings page as the guidance instead
        DispatchQueue.main.async {
            let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
            NSLog("HITOIKI_PHOTO_STATUS %ld", status.rawValue)
            if status == .authorized || status == .limited {
                save()
                return
            }
            guard status == .notDetermined else {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(url)
                }
                call.reject("photoPermission")
                return
            }
            NSLog("HITOIKI_PHOTO_PERMISSION_REQUESTED")
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { newStatus in
                NSLog("HITOIKI_PHOTO_STATUS_AFTER %ld", newStatus.rawValue)
                if newStatus == .authorized || newStatus == .limited {
                    save()
                } else {
                    call.reject("photoPermission")
                }
            }
        }
    }
}
