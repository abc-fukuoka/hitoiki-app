// Prepare the Capacitor Android project for release builds.
// The generated native/android folder is not committed; CI recreates it with
// `cap add android`, then this script applies our customizations.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const nativeDir = join(root, 'native');
const androidDir = join(nativeDir, 'android');
const appDir = join(androidDir, 'app');
const javaDir = join(appDir, 'src/main/java/jp/abc/hitoiki');

if (!existsSync(join(androidDir, 'gradlew'))) {
  console.log('android project missing or incomplete; running cap add android');
  execSync('rm -rf android', { cwd: nativeDir, stdio: 'inherit' });
  execSync('npx cap add android', { cwd: nativeDir, stdio: 'inherit' });
}

// 1. Media plugin + MainActivity registration
mkdirSync(javaDir, { recursive: true });
copyFileSync(join(nativeDir, 'android-custom/HitoikiMediaPlugin.java'), join(javaDir, 'HitoikiMediaPlugin.java'));
writeFileSync(join(javaDir, 'MainActivity.java'), `package jp.abc.hitoiki;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HitoikiMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);

// 2. AndroidManifest: no backup, AdMob app ID (test default), permissions
const manifestPath = join(appDir, 'src/main/AndroidManifest.xml');
let manifest = readFileSync(manifestPath, 'utf8');
manifest = manifest.replace('android:allowBackup="true"', 'android:allowBackup="false"');
const admobAppId = process.env.ADMOB_ANDROID_APP_ID || 'ca-app-pub-3940256099942544~3347511713';
if (!manifest.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  manifest = manifest.replace('</application>', `        <!-- AdMob app ID: test ID by default; release builds set ADMOB_ANDROID_APP_ID -->
        <meta-data
            android:name="com.google.android.gms.ads.APPLICATION_ID"
            android:value="${admobAppId}" />
    </application>`);
} else {
  manifest = manifest.replace(/android:value="ca-app-pub-[^"]*"/, `android:value="${admobAppId}"`);
}
for (const perm of ['android.permission.POST_NOTIFICATIONS', 'com.google.android.gms.permission.AD_ID']) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`);
  }
}
writeFileSync(manifestPath, manifest);

// 3. Release signing from environment
const gradlePath = join(appDir, 'build.gradle');
let gradle = readFileSync(gradlePath, 'utf8');
if (!gradle.includes('CM_KEYSTORE_PATH')) {
  gradle = gradle.replace('    buildTypes {', `    signingConfigs {
        release {
            def keystorePath = System.getenv("CM_KEYSTORE_PATH")
            if (keystorePath) {
                storeFile file(keystorePath)
                storePassword System.getenv("CM_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CM_KEY_ALIAS")
                keyPassword System.getenv("CM_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {`);
  gradle = gradle.replace('            minifyEnabled false', `            minifyEnabled false
            if (System.getenv("CM_KEYSTORE_PATH")) {
                signingConfig signingConfigs.release
            }`);
  writeFileSync(gradlePath, gradle);
}

// 4. Launcher icons from public/icon-512.png (macOS sips; skip elsewhere)
const iconSrc = join(root, 'public/icon-512.png');
const resDir = join(appDir, 'src/main/res');
const densities = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432],
];
try {
  for (const [dir, size, fgSize] of densities) {
    const out = join(resDir, dir);
    mkdirSync(out, { recursive: true });
    execSync(`sips -z ${size} ${size} "${iconSrc}" --out "${join(out, 'ic_launcher.png')}"`, { stdio: 'pipe' });
    execSync(`sips -z ${size} ${size} "${iconSrc}" --out "${join(out, 'ic_launcher_round.png')}"`, { stdio: 'pipe' });
    execSync(`sips -z ${fgSize} ${fgSize} "${iconSrc}" --out "${join(out, 'ic_launcher_foreground.png')}"`, { stdio: 'pipe' });
  }
  const bgPath = join(resDir, 'values/ic_launcher_background.xml');
  if (existsSync(bgPath)) {
    writeFileSync(bgPath, readFileSync(bgPath, 'utf8').replace(/#[0-9A-Fa-f]{6}/, '#0B5E34'));
  }
  console.log('launcher icons regenerated');
} catch (e) {
  console.log('icon regeneration skipped:', e.message);
}

console.log('android project prepared');

// Play automatic protection requires minSdk >= 24
const varsPath = join(androidDir, "variables.gradle");
if (existsSync(varsPath)) {
  let vars = readFileSync(varsPath, "utf8");
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/, "minSdkVersion = 24");
  vars = vars.replace(/compileSdkVersion\s*=\s*\d+/, "compileSdkVersion = 36");
  vars = vars.replace(/targetSdkVersion\s*=\s*\d+/, "targetSdkVersion = 36");
  writeFileSync(varsPath, vars);
}

// Bump versionCode for re-uploads
const bgPath = join(androidDir, "app", "build.gradle");
if (existsSync(bgPath)) {
  let bg = readFileSync(bgPath, "utf8");
  bg = bg.replace(/versionCode\s+\d+/, "versionCode 3");
  writeFileSync(bgPath, bg);
}
