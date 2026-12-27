const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const swift = fs.readFileSync(path.join(root, 'native/HitoikiMedia.swift'), 'utf8');
const prepare = fs.readFileSync(path.join(root, 'native/prepare-ios.sh'), 'utf8');
const life = fs.readFileSync(path.join(root, 'public/life.js'), 'utf8');

// iPhone-only native save path: no Android files are involved in this fix.
assert.match(swift, /registerPluginInstance\(HitoikiMedia\(\)\)/);
assert.match(swift, /CAPPluginMethod\(name: "saveImage", returnType: CAPPluginReturnPromise\)/);

// A valid story PNG must not be rejected by the old 5 MB ceiling.
assert.doesNotMatch(swift, /5_242_880|7_000_000/);
assert.match(swift, /data\.count <= 25_000_000/);
assert.match(swift, /data:image\/png;base64,/);
assert.match(swift, /data:image\/jpeg;base64,/);

// Saved/shared image is normalized to exact story 9:16, contained (no crop).
assert.match(swift, /CGSize\(width: 1080, height: 1920\)/);
assert.match(swift, /format\.scale = 1/);
assert.match(swift, /let scale = min\(storySize\.width \/ source\.size\.width/);
assert.match(life, /pad\.width=1080;pad\.height=1920/);

// Save uses Photos add-only authorization and resolves only in the
// performChanges completion handler; the web side then shows saved feedback.
assert.match(swift, /authorizationStatus\(for: \.addOnly\)/);
assert.match(swift, /requestAuthorization\(for: \.addOnly\)/);
assert.match(swift, /PHAssetCreationRequest\.forAsset\(\)/);
assert.match(swift, /addResource\(with: \.photo, data: prepared\.data/);
assert.match(swift, /"saved": true/);
assert.match(swift, /call\.reject\("photoPermissionDenied"\)/);
assert.match(swift, /call\.reject\("photoPermissionRestricted"\)/);
assert.match(swift, /photoPermissionDeniedSettingsOpened/);
assert.match(swift, /photoPermissionDeniedSettingsFailed/);
assert.match(swift, /UIApplication\.shared\.open\(url, options: \[:\]\) \{ opened in/);
// WKWebView URL is read on the main thread only.
assert.match(swift, /private func checkAppPage[\s\S]*DispatchQueue\.main\.async[\s\S]*bridge\?\.webView\?\.url/);
assert.doesNotMatch(swift, /private var isAppPage/);
// Exact story-size bytes are stored as-is: no second JPEG encode.
assert.match(swift, /cgImage\.width == 1080, cgImage\.height == 1920[\s\S]*return \(decoded\.data/);
// Missing/unimplemented iPhone plugin is an explicit error, not a
// silent browser-download fallback.
assert.match(life, /isIOS&&typeof nativeMedia\?\.saveImage!=='function'[\s\S]*imagePluginUnavailable/);
assert.match(life, /not implemented\|plugin\.\*unavailable\|HitoikiMedia/);
assert.match(life, /photoPermissionRestricted'\?'imagePermissionRestricted'/);
assert.match(life, /photoPermissionDeniedSettingsFailed'\?'imagePermissionSettingsFailed'/);
// First press (not determined) requests authorization -> system popup;
// already denied opens Settings guidance; authorized saves directly.
assert.match(swift, /case \.notDetermined:/);
assert.match(swift, /HITOIKI_PHOTO_PERMISSION_REQUESTED/);
assert.match(swift, /UIApplication\.openSettingsURLString/);
assert.match(swift, /DispatchQueue\.main\.async \{[\s\S]*authorizationStatus\(for: \.addOnly\)/);
// iOS sends a JPEG across the bridge (same 1080x1920, far smaller than
// PNG); Android keeps its existing PNG path untouched.
assert.match(life, /isIOS\?frozen\.toDataURL\('image\/jpeg',0\.92\):preview\.src/);
assert.match(life, /getPlatform\?\.\(\)==='ios'/);
// Saved state stays on the button with a check mark (no 3s revert on
// iOS) and the button cannot be pressed again for a duplicate save.
assert.match(life, /imageSaved=isIOS/);
assert.match(life, /dl\.textContent='✓ '\+tr\(c,'imageSaved'\)/);
assert.match(life, /if\(!isIOS\)setTimeout/);
assert.match(life, /finally\{dl\.disabled=imageSaved\}/);
// While permission is off, every press shows the guidance on the
// button itself (the toast can hide behind the sheet).
assert.match(life, /dl\.textContent='⚠ '\+tr\(c,errorKey\)/);
assert.match(life, /message\.startsWith\('photoPermission'\)\?'imagePermission'/);

// iOS build preparation must prove registration + permission description.
assert.match(prepare, /customClass="HitoikiBridgeController"/);
assert.match(prepare, /HitoikiMedia\.swift in Sources/);
assert.match(prepare, /NSPhotoLibraryAddUsageDescription/);
assert.match(prepare, /registerPluginInstance\(HitoikiMedia\(\)\)/);

// Capacitor 8 SceneDelegate ignores the storyboard and creates
// CAPBridgeViewController() directly; prepare must repoint it at our
// subclass or the plugin is never registered on device.
assert.match(prepare, /SceneDelegate\.swift/);
assert.match(prepare, /replace\('CAPBridgeViewController\(\)', 'HitoikiBridgeController\(\)'\)/);
assert.match(prepare, /grep -q 'HitoikiBridgeController\(\)' ios\/App\/App\/SceneDelegate\.swift/);

console.log('ios-share-save: ok');
