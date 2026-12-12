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
update('ios/App/App/Base.lproj/Main.storyboard', source => {
  if (source.includes('HitoikiBridgeController')) return source;
  const original = 'customClass="CAPBridgeViewController" customModule="Capacitor"';
  if (!source.includes(original)) throw new Error('Unexpected iOS storyboard template');
  return source.replace(original, 'customClass="HitoikiBridgeController" customModule="App" customModuleProvider="target"');
});
update('ios/App/App/Info.plist', source => {
  if (source.includes('NSPhotoLibraryAddUsageDescription')) return source;
  return source.replace(/<\/dict>\s*<\/plist>/,
    '<key>NSPhotoLibraryAddUsageDescription</key>\n\t<string>禁煙記録や称号の画像を写真に保存するために使用します。</string>\n</dict>\n</plist>');
});
JS
if command -v sips >/dev/null; then
  sips -z 1024 1024 ../public/icon-512.png --out "$icon" >/dev/null
else
  convert ../public/icon-512.png -background '#f8f4eb' -alpha remove -alpha off -resize 1024x1024 "$icon"
fi
