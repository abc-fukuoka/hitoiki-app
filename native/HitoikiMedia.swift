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

    /// WKWebView state may only be touched on the main thread, and
    /// Capacitor does not guarantee plugin methods run there.
    private func checkAppPage(_ completion: @escaping (Bool) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let url = self?.bridge?.webView?.url else {
                completion(false)
                return
            }
            completion(url.scheme == "capacitor" || url.host == "localhost")
        }
    }

    /// Decode the canvas image and normalize it to the exact story size.
    /// The previous 5 MB cap rejected valid 1080x1920 PNGs (especially with
    /// a photographic/custom background), so saving silently failed on iOS.
    private func decoded(from value: String) -> (data: Data, isJPEG: Bool, source: UIImage)? {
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
        return (data, prefix.contains("jpeg"), source)
    }

    private func image(from value: String) -> UIImage? {
        guard let decoded = decoded(from: value) else { return nil }
        let source = decoded.source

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

    /// Bytes to store in Photos. The web side already sends an exact
    /// 1080x1920 JPEG on iOS, so store those bytes as-is instead of
    /// decoding, redrawing and JPEG-encoding a second time. Only an
    /// image that is not already story-size is redrawn and encoded.
    private func saveData(from value: String) -> (data: Data, filename: String)? {
        guard let decoded = decoded(from: value) else { return nil }
        if let cgImage = decoded.source.cgImage,
           cgImage.width == 1080, cgImage.height == 1920 {
            return (decoded.data, decoded.isJPEG ? "hitoiki.jpg" : "hitoiki.png")
        }
        guard let photo = image(from: value),
              let jpegData = photo.jpegData(compressionQuality: 0.92) else { return nil }
        return (jpegData, "hitoiki.jpg")
    }

    @objc func share(_ call: CAPPluginCall) {
        let text = call.getString("text")
        let imageValue = call.getString("image")
        checkAppPage { [weak self] isAppPage in
            guard isAppPage else {
                call.reject("Share sheet unavailable")
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                var items: [Any] = []
                if let text, !text.isEmpty {
                    items.append(text)
                }
                if let imageValue, !imageValue.isEmpty {
                    guard let photo = self?.image(from: imageValue) else {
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
        }
    }

    @objc func saveImage(_ call: CAPPluginCall) {
        let imageValue = call.getString("image")
        checkAppPage { [weak self] isAppPage in
            guard isAppPage else {
                call.reject("Photo library unavailable")
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                guard let imageValue,
                      let prepared = self?.saveData(from: imageValue) else {
                    call.reject("Invalid image")
                    return
                }
                let save = {
                    PHPhotoLibrary.shared().performChanges({
                        let request = PHAssetCreationRequest.forAsset()
                        let options = PHAssetResourceCreationOptions()
                        options.originalFilename = prepared.filename
                        request.addResource(with: .photo, data: prepared.data, options: options)
                    }, completionHandler: { success, error in
                        if success {
                            // The web side shows the saved check only after
                            // this resolve, so completion is never claimed early.
                            call.resolve([
                                "saved": true,
                                "width": 1080,
                                "height": 1920
                            ])
                        } else if let error = error as NSError?,
                                  error.domain == PHPhotosErrorDomain,
                                  error.code == PHPhotosError.accessUserDenied.rawValue {
                            call.reject("photoPermissionDenied")
                        } else if let error = error as NSError?,
                                  error.domain == PHPhotosErrorDomain,
                                  error.code == PHPhotosError.accessRestricted.rawValue {
                            call.reject("photoPermissionRestricted")
                        } else {
                            call.reject(error?.localizedDescription ?? "Image could not be saved")
                        }
                    })
                }

                // Permission behaviour on every save press:
                // - already authorized: save straight away, no popup/guidance
                // - not determined (first press): iOS shows the Photos
                //   permission popup; allow -> save, deny -> guidance
                // - denied: iOS will not show the popup again, so open this
                //   app's Settings page and report whether that succeeded
                // - restricted (parental controls / device management):
                //   Settings cannot change it, so say so separately
                DispatchQueue.main.async {
                    let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
                    NSLog("HITOIKI_PHOTO_STATUS %ld", status.rawValue)
                    switch status {
                    case .authorized, .limited:
                        save()
                    case .notDetermined:
                        NSLog("HITOIKI_PHOTO_PERMISSION_REQUESTED")
                        PHPhotoLibrary.requestAuthorization(for: .addOnly) { newStatus in
                            NSLog("HITOIKI_PHOTO_STATUS_AFTER %ld", newStatus.rawValue)
                            switch newStatus {
                            case .authorized, .limited:
                                save()
                            case .restricted:
                                call.reject("photoPermissionRestricted")
                            default:
                                call.reject("photoPermissionDenied")
                            }
                        }
                    case .restricted:
                        call.reject("photoPermissionRestricted")
                    default:
                        guard let url = URL(string: UIApplication.openSettingsURLString) else {
                            call.reject("photoPermissionDeniedSettingsFailed")
                            return
                        }
                        UIApplication.shared.open(url, options: [:]) { opened in
                            call.reject(opened
                                ? "photoPermissionDeniedSettingsOpened"
                                : "photoPermissionDeniedSettingsFailed")
                        }
                    }
                }
            }
        }
    }
}
