#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -d ios/App ]]; then
  ./node_modules/.bin/cap add ios
fi
project=ios/App/App.xcodeproj/project.pbxproj
icon=ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
cp HitoikiMedia.swift ios/App/App/HitoikiMedia.swift
node --input-type=module - "$project" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

function update(path, edit) {
  writeFileSync(path, edit(readFileSync(path, 'utf8')));
}
function insert(source, regex, line) {
  if (!regex.test(source)) throw new Error('Unexpected iOS project template: ' + regex);
  return source.replace(regex, match => match + '\n' + line);
}
const file = 'E49D9C8A00734F558C770001';
const build = 'E49D9C8A00734F558C770002';
update(process.argv[2], source => {
  source = source.replace(/MARKETING_VERSION = [^;]+;/g, 'MARKETING_VERSION = 1.00;');
  // Apple ITMS-90068: deployment target must be iOS 15.0+ from Apr 2027 (Xcode 27 floor)
  source = source.replace(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 15.0;');
  if (source.includes(file)) return source;
  source = insert(source, /^.*AppDelegate.swift in Sources.*isa = PBXBuildFile.*$/m,
    `\t\t${build} /* HitoikiMedia.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${file}; };`);
  source = insert(source, /^.*AppDelegate.swift.*isa = PBXFileReference.*$/m,
    `\t\t${file} /* HitoikiMedia.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = HitoikiMedia.swift; sourceTree = "<group>"; };`);
  source = insert(source, /^\s*\w+ \/\* AppDelegate.swift \*\/,$/m,
    `\t\t\t\t${file} /* HitoikiMedia.swift */,`);
  return insert(source, /^\s*\w+ \/\* AppDelegate.swift in Sources \*\/,$/m,
    `\t\t\t\t${build} /* HitoikiMedia.swift in Sources */,`);
});
import { existsSync } from 'node:fs';
if (existsSync('ios/App/Podfile')) update('ios/App/Podfile', source =>
  source.replace(/platform :ios, '[^']+'/, "platform :ios, '15.0'"));
// Capacitor 8's SceneDelegate creates CAPBridgeViewController()
// programmatically and ignores Main.storyboard, so patching only the
// storyboard left HitoikiMedia unregistered (share-image save dead on
// device, builds 1014-1071). Point the scene at our subclass instead.
update('ios/App/App/SceneDelegate.swift', source => {
  if (source.includes('HitoikiBridgeController()')) return source;
  if (!source.includes('CAPBridgeViewController()')) {
    throw new Error('Unexpected iOS SceneDelegate template');
  }
  return source.replace('CAPBridgeViewController()', 'HitoikiBridgeController()');
});
update('ios/App/App/Base.lproj/Main.storyboard', source => {
  if (source.includes('HitoikiBridgeController')) return source;
  const original = 'customClass="CAPBridgeViewController" customModule="Capacitor"';
  if (!source.includes(original)) throw new Error('Unexpected iOS storyboard template');
  return source.replace(original, 'customClass="HitoikiBridgeController" customModule="App" customModuleProvider="target"');
});
update('ios/App/App/Info.plist', source => {
  const additions = [];
  if (!source.includes('NSPhotoLibraryAddUsageDescription')) {
    additions.push('<key>NSPhotoLibraryAddUsageDescription</key>\n\t<string>禁煙記録や称号の画像を写真に保存するために使用します。</string>');
  }
  if (!source.includes('GADApplicationIdentifier')) {
    const appId = process.env.ADMOB_IOS_APP_ID || 'ca-app-pub-3940256099942544~1458002511';
    additions.push(`<key>GADApplicationIdentifier</key>\n\t<string>${appId}</string>`);
    additions.push('<key>NSUserTrackingUsageDescription</key>\n\t<string>より関連性の高い広告を表示するために、広告識別子の利用許可をお願いしています。</string>');
    const networks = ['22mmun2rn5','2fnua5tdw4','2u9pt9hc89','3qcr597p9d','3qy4746246','3rd42ekr43','3sh42y64q3','4468km3ulz','44jx6755aq','47vhws6wlr','4dzt52r2t5','4fzdc2evr5','578prtvx9j','7ug5zh24hu','8c4e2ghe7u','8s468mfl3y','97r2b46745','9t245vhmpl','a2p9lx4jpn','c3frkrj4fj','c6k4g5qg8m','cp8zw746q7','cstr6suwn9','e5fvkxwrpn','f38h382jlk','gta9lk7p23','hs6bdukanm','k674qkevps','kbd757ywx3','kbmxgpxpgc','klf5c3l5u5','ludvb6z3bs','mlmmfzh3r3','n38lu8286q','p78axxw29g','ppxm28t8ap','s39g8k73mm','su67r6k2v3','t38b2kh725','tl55sbb4fm','uw77j35x4d','v4nxqhlyqp','v72qych5uu','v9wttpbfk9','vutu7akeur','wg4vff78zm','wzmmz9fp6w','y5ghdn5j9k','yclnxrl5pm','ydx93a7ass'];
    additions.push('<key>SKAdNetworkItems</key>\n\t<array>\n' + networks.map(n => `\t\t<dict><key>SKAdNetworkIdentifier</key><string>${n}.skadnetwork</string></dict>`).join('\n') + '\n\t</array>');
  }
  if (!additions.length) return source;
  return source.replace(/<\/dict>\s*<\/plist>/, additions.join('\n\t') + '\n</dict>\n</plist>');
});
JS
# Fail the iOS build rather than ship a build whose share-image save plugin
# is not actually registered or lacks the photo-library usage description.
grep -q 'HitoikiBridgeController()' ios/App/App/SceneDelegate.swift
grep -q 'customClass="HitoikiBridgeController"' ios/App/App/Base.lproj/Main.storyboard
grep -q 'HitoikiMedia.swift in Sources' "$project"
grep -q 'NSPhotoLibraryAddUsageDescription' ios/App/App/Info.plist
grep -q 'registerPluginInstance(HitoikiMedia())' ios/App/App/HitoikiMedia.swift
if command -v sips >/dev/null; then
  sips -z 1024 1024 ../public/icon-512.png --out "$icon" >/dev/null
else
  convert ../public/icon-512.png -background '#f8f4eb' -alpha remove -alpha off -resize 1024x1024 "$icon"
fi
