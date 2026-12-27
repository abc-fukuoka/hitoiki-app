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
assert.match(swift, /addResource\(with: \.photo, data: pngData/);
assert.match(swift, /"saved": true/);
assert.match(swift, /call\.reject\("photoPermission"\)/);
assert.match(life, /await nativeMedia\.saveImage\(\{image:preview\.src\}\);dl\.textContent='✓ '\+tr\(c,'imageSaved'\)/);
assert.match(life, /e\.message==='photoPermission'\?'imagePermission':'imageFailed'/);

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
