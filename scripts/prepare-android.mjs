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

// Production guard: in a release execution the Android AdMob app ID must
// be a real production ID, and the generated store config must not still
// carry the Android test app ID. A run counts as a release execution when
// ADMOB_PRODUCTION=1, when --release is passed, or when it runs on
// Codemagic (CM_BUILD_ID), so manual release runs are verified the same
// way as CI. Fail before touching the native project so a release build
// can never silently ship test ads. Development builds keep the test-ID
// fallback. (Release signing is not checked here: CI decodes the keystore
// after this script runs.)
const TEST_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const releaseExecution = process.env.ADMOB_PRODUCTION === '1' || process.argv.includes('--release') || Boolean(process.env.CM_BUILD_ID);
if (releaseExecution) {
  const problems = [];
  const appId = (process.env.ADMOB_ANDROID_APP_ID || '').trim();
  if (!appId) problems.push('ADMOB_ANDROID_APP_ID is not set');
  else if (appId === TEST_ANDROID_APP_ID) problems.push('ADMOB_ANDROID_APP_ID is the Google test app ID');
  else if (!/^ca-app-pub-\d+~\d+$/.test(appId)) problems.push('ADMOB_ANDROID_APP_ID is not a valid AdMob app ID (ca-app-pub-…~…)');
  const storeConfigPath = join(root, 'public', 'store-config.js');
  if (!existsSync(storeConfigPath)) {
    problems.push('public/store-config.js is missing (run scripts/write-store-config.mjs first)');
  } else {
    const generated = readFileSync(storeConfigPath, 'utf8');
    const androidAppId = generated.match(/"appId":\s*"([^"]*)"/)?.[1];
    if (!androidAppId) problems.push('public/store-config.js has no Android appId (run scripts/write-store-config.mjs first)');
    else if (androidAppId === TEST_ANDROID_APP_ID) problems.push('public/store-config.js still contains the Android test app ID (run scripts/write-store-config.mjs with production variables)');
    else if (appId && androidAppId !== appId) problems.push('public/store-config.js Android appId does not match ADMOB_ANDROID_APP_ID (rerun scripts/write-store-config.mjs)');
    if (!/"admobProduction":\s*true/.test(generated)) problems.push('public/store-config.js was not generated as a production config (admobProduction is not true)');
    // The generated config must not carry any Android test ad unit or an
    // empty/malformed RevenueCat Android key into a release build.
    const androidBlock = generated.match(/"android":\s*\{([^}]*)\}/)?.[1] || '';
    if (androidBlock.includes('ca-app-pub-3940256099942544')) problems.push('public/store-config.js Android block still contains a Google test ad ID (run scripts/write-store-config.mjs with production variables)');
    const rcKey = generated.match(/"revenueCatApiKey":\s*\{[^}]*"android":\s*"([^"]*)"/)?.[1];
    if (!rcKey) problems.push('public/store-config.js has an empty RevenueCat Android key (set RC_API_KEY_ANDROID and rerun scripts/write-store-config.mjs)');
    else if (!/^goog_[A-Za-z0-9_-]+$/.test(rcKey)) problems.push('public/store-config.js RevenueCat Android key is malformed (expected the goog_ public SDK key prefix)');
  }
  if (problems.length > 0) {
    console.error('prepare-android: release execution is missing required production configuration:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
}

if (!existsSync(join(androidDir, 'gradlew'))) {
  console.log('android project missing or incomplete; running cap add android');
  execSync('rm -rf android', { cwd: nativeDir, stdio: 'inherit' });
  execSync('npx cap add android', { cwd: nativeDir, stdio: 'inherit' });
}

// 1. Custom plugins (media + App Open ads) + MainActivity registration
mkdirSync(javaDir, { recursive: true });
copyFileSync(join(nativeDir, 'android-custom/HitoikiMediaPlugin.java'), join(javaDir, 'HitoikiMediaPlugin.java'));
copyFileSync(join(nativeDir, 'android-custom/HitoikiAppOpenPlugin.java'), join(javaDir, 'HitoikiAppOpenPlugin.java'));
copyFileSync(join(nativeDir, 'android-custom/HitoikiInvitePlugin.java'), join(javaDir, 'HitoikiInvitePlugin.java'));
writeFileSync(join(javaDir, 'MainActivity.java'), `package jp.abc.hitoiki;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HitoikiMediaPlugin.class);
        registerPlugin(HitoikiInvitePlugin.class);
        registerPlugin(HitoikiAppOpenPlugin.class);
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
for (const perm of ['android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS', 'com.google.android.gms.permission.AD_ID']) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`);
  }
}
writeFileSync(manifestPath, manifest);

// 3. Google Mobile Ads SDK for the App Open plugin. The community
// AdMob plugin brings the SDK transitively at runtime, but its
// `implementation` dependency is not on the app module's compile
// classpath, so the app declares it explicitly. Gradle conflict
// resolution picks the newest version if the plugin requires one.
const gradlePath = join(appDir, 'build.gradle');
let gradle = readFileSync(gradlePath, 'utf8');
if (!gradle.includes('play-services-ads')) {
  const adsDep = "    implementation 'com.google.android.gms:play-services-ads:24.4.0'";
  if (gradle.includes("implementation project(':capacitor-android')")) {
    gradle = gradle.replace("    implementation project(':capacitor-android')",
      `    implementation project(':capacitor-android')\n${adsDep}`);
  } else if (gradle.includes('dependencies {')) {
    gradle = gradle.replace('dependencies {', `dependencies {\n${adsDep}`);
  } else {
    gradle += `\ndependencies {\n${adsDep}\n}\n`;
  }
  writeFileSync(gradlePath, gradle);
}

// 4. Release signing from environment
gradle = readFileSync(gradlePath, 'utf8');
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

// 5. Launcher icons from public/icon-512.png (macOS sips; skip elsewhere)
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
  // CI recreates native/android from scratch, so the launcher
  // icons live in android-custom/icons and are copied in here;
  // resizing from icon-512 below is only a refresh when tools exist.
  for (const [dir] of densities) {
    const out = join(resDir, dir);
    mkdirSync(out, { recursive: true });
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const custom = join(nativeDir, 'android-custom/icons', dir, name);
      if (existsSync(custom)) copyFileSync(custom, join(out, name));
    }
  }
  for (const [dir, size, fgSize] of densities) {
    const out = join(resDir, dir);
    mkdirSync(out, { recursive: true });
    const resize = (px, name) => {
      try {
        execSync(`sips -z ${px} ${px} "${iconSrc}" --out "${join(out, name)}"`, { stdio: 'pipe' });
      } catch {
        // Linux CI has no sips: fall back to Python PIL so the
        // launcher icon never silently stays the Capacitor default.
        execSync(`python3 -c "from PIL import Image; Image.open('${iconSrc}').convert('RGBA').resize((${px},${px}), Image.LANCZOS).save('${join(out, name)}')"`, { stdio: 'pipe' });
      }
    };
    resize(size, 'ic_launcher.png');
    resize(size, 'ic_launcher_round.png');
    resize(fgSize, 'ic_launcher_foreground.png');
  }
  const bgPath = join(resDir, 'values/ic_launcher_background.xml');
  if (existsSync(bgPath)) {
    writeFileSync(bgPath, readFileSync(bgPath, 'utf8').replace(/#[0-9A-Fa-f]{6}/, '#20A796'));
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
  bg = bg.replace(/versionCode\s+\d+/, "versionCode 14");
  writeFileSync(bgPath, bg);
}
