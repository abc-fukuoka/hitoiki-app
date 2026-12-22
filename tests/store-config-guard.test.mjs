import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Run a build script in a throwaway copy of the layout it expects, so the
// real public/store-config.js is never touched.
function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hitoiki-guard-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  fs.copyFileSync(path.join(root, 'scripts', 'write-store-config.mjs'), path.join(dir, 'scripts', 'write-store-config.mjs'));
  fs.copyFileSync(path.join(root, 'scripts', 'prepare-android.mjs'), path.join(dir, 'scripts', 'prepare-android.mjs'));
  fs.copyFileSync(path.join(root, 'scripts', 'verify-store-config.mjs'), path.join(dir, 'scripts', 'verify-store-config.mjs'));
  return dir;
}

function run(dir, script, env, args = []) {
  return spawnSync(process.execPath, [path.join(dir, 'scripts', script), ...args], {
    cwd: dir,
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  });
}

const ANDROID_PROD = {
  ADMOB_PRODUCTION: '1',
  STORE_CONFIG_PLATFORM: 'android',
  RC_API_KEY_ANDROID: 'goog_example',
  ADMOB_ANDROID_APP_ID: 'ca-app-pub-8447046814736942~1234567890',
  ADMOB_ANDROID_BANNER: 'ca-app-pub-8447046814736942/1111111111',
  ADMOB_ANDROID_INTERSTITIAL: 'ca-app-pub-8447046814736942/2222222222',
  ADMOB_ANDROID_INTERSTITIAL_VIDEO: 'ca-app-pub-8447046814736942/3333333333',
  ADMOB_ANDROID_APPOPEN: 'ca-app-pub-8447046814736942/4444444444',
};

test('write-store-config: production build fails when required vars are missing', () => {
  const dir = sandbox();
  const result = run(dir, 'write-store-config.mjs', { ADMOB_PRODUCTION: '1', STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /RC_API_KEY_ANDROID is not set/);
  assert.match(result.stderr, /ADMOB_ANDROID_APP_ID is not set/);
  assert.equal(fs.existsSync(path.join(dir, 'public', 'store-config.js')), false, 'no config written on guard failure');
});

test('write-store-config: production build rejects Google test IDs', () => {
  const dir = sandbox();
  const result = run(dir, 'write-store-config.mjs', {
    ...ANDROID_PROD,
    ADMOB_ANDROID_BANNER: 'ca-app-pub-3940256099942544/6300978111',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ADMOB_ANDROID_BANNER is a Google test ID/);
});

test('write-store-config: production build with full Android config succeeds', () => {
  const dir = sandbox();
  const result = run(dir, 'write-store-config.mjs', ANDROID_PROD);
  assert.equal(result.status, 0, result.stderr);
  const written = fs.readFileSync(path.join(dir, 'public', 'store-config.js'), 'utf8');
  assert.match(written, /"admobProduction": true/);
  assert.match(written, /ca-app-pub-8447046814736942~1234567890/);
});

test('write-store-config: development build keeps test-ID fallback', () => {
  const dir = sandbox();
  const result = run(dir, 'write-store-config.mjs', {});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /development build, falling back to test IDs/);
  const written = fs.readFileSync(path.join(dir, 'public', 'store-config.js'), 'utf8');
  assert.match(written, /"admobProduction": false/);
  assert.match(written, /ca-app-pub-3940256099942544~3347511713/);
});

test('write-store-config: production build without platform requires both platforms', () => {
  const dir = sandbox();
  const env = { ...ANDROID_PROD };
  delete env.STORE_CONFIG_PLATFORM;
  const result = run(dir, 'write-store-config.mjs', env);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /RC_API_KEY_IOS is not set/);
});

test('prepare-android: production guard fails before touching the native project', () => {
  const dir = sandbox();
  const result = run(dir, 'prepare-android.mjs', { ADMOB_PRODUCTION: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ADMOB_ANDROID_APP_ID is not set/);
  assert.equal(fs.existsSync(path.join(dir, 'native')), false, 'guard runs before cap add android');
});

test('prepare-android: production guard rejects a test-ID store config', () => {
  const dir = sandbox();
  const dev = run(dir, 'write-store-config.mjs', {});
  assert.equal(dev.status, 0, dev.stderr);
  const result = run(dir, 'prepare-android.mjs', {
    ADMOB_PRODUCTION: '1',
    ADMOB_ANDROID_APP_ID: ANDROID_PROD.ADMOB_ANDROID_APP_ID,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /still contains the Android test app ID/);
});

test('prepare-android: production guard passes with matching production config', () => {
  const dir = sandbox();
  const cfg = run(dir, 'write-store-config.mjs', ANDROID_PROD);
  assert.equal(cfg.status, 0, cfg.stderr);
  // Provide the minimal native project the rest of the script expects so it
  // can run to completion without cap add / Gradle.
  const appDir = path.join(dir, 'native', 'android', 'app');
  fs.mkdirSync(path.join(appDir, 'src', 'main'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'native', 'android-custom'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'native', 'android', 'gradlew'), '');
  fs.writeFileSync(path.join(dir, 'native', 'android-custom', 'HitoikiMediaPlugin.java'), 'class HitoikiMediaPlugin {}');
  fs.writeFileSync(path.join(dir, 'native', 'android-custom', 'HitoikiAppOpenPlugin.java'), 'class HitoikiAppOpenPlugin {}');
  fs.copyFileSync(path.join(root,'native','android-custom','HitoikiInvitePlugin.java'),path.join(dir,'native','android-custom','HitoikiInvitePlugin.java'));
  fs.writeFileSync(path.join(appDir, 'src', 'main', 'AndroidManifest.xml'), '<manifest><application android:allowBackup="true"></application></manifest>');
  fs.writeFileSync(path.join(appDir, 'build.gradle'), 'android {\n    defaultConfig { versionCode 12 }\n    buildTypes {\n        release {\n            minifyEnabled false\n        }\n    }\n}\n');
  const result = run(dir, 'prepare-android.mjs', {
    ADMOB_PRODUCTION: '1',
    ADMOB_ANDROID_APP_ID: ANDROID_PROD.ADMOB_ANDROID_APP_ID,
  });
  assert.equal(result.status, 0, result.stderr);
  const manifest = fs.readFileSync(path.join(appDir, 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /ca-app-pub-8447046814736942~1234567890/);
  const javaDir = path.join(appDir, 'src', 'main', 'java', 'jp', 'abc', 'hitoiki');
  assert.equal(fs.existsSync(path.join(javaDir, 'HitoikiAppOpenPlugin.java')), true, 'App Open plugin is copied into the Android project');
  assert.match(fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8'), /registerPlugin\(HitoikiAppOpenPlugin\.class\)/, 'App Open plugin is registered');
  assert.ok(fs.existsSync(path.join(javaDir,'HitoikiInvitePlugin.java')));
  assert.match(fs.readFileSync(path.join(javaDir,'MainActivity.java'),'utf8'),/registerPlugin\(HitoikiInvitePlugin\.class\)/);
  assert.match(fs.readFileSync(path.join(appDir,'build.gradle'),'utf8'),/versionCode 13/);
  assert.match(manifest,/android:allowBackup="false"/);
  assert.match(fs.readFileSync(path.join(appDir, 'build.gradle'), 'utf8'), /play-services-ads/, 'the Ads SDK dependency is declared for the App Open plugin');
});

test('verify-store-config: development config fails the release check', () => {
  const dir = sandbox();
  const dev = run(dir, 'write-store-config.mjs', {});
  assert.equal(dev.status, 0, dev.stderr);
  const result = run(dir, 'verify-store-config.mjs', { ADMOB_PRODUCTION: '1', STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0, 'dev config must fail the release verification step');
  assert.match(result.stderr, /admobProduction is not true/);
  assert.match(result.stderr, /Google test ID/);
});

test('verify-store-config: production config passes the release check', () => {
  const dir = sandbox();
  const cfg = run(dir, 'write-store-config.mjs', ANDROID_PROD);
  assert.equal(cfg.status, 0, cfg.stderr);
  const result = run(dir, 'verify-store-config.mjs', { ADMOB_PRODUCTION: '1', STORE_CONFIG_PLATFORM: 'android' });
  assert.equal(result.status, 0, result.stderr);
});

test('verify-store-config: absent required fields fail even when present values are valid', () => {
  const dir = sandbox();
  const cfg = run(dir, 'write-store-config.mjs', ANDROID_PROD);
  assert.equal(cfg.status, 0, cfg.stderr);
  const configPath = path.join(dir, 'public', 'store-config.js');
  const generated = fs.readFileSync(configPath, 'utf8');
  // Drop the appOpen unit entirely: presence itself is required.
  const withoutAppOpen = generated.replace(/\s*"appOpen": "[^"]*",?/, '');
  assert.notEqual(withoutAppOpen, generated, 'appOpen line removed for the test');
  fs.writeFileSync(configPath, withoutAppOpen);
  let result = run(dir, 'verify-store-config.mjs', { STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /AdMob android\.appOpen is missing/);
  // Drop the RevenueCat key object entirely.
  const withoutRc = generated.replace(/"revenueCatApiKey": \{[^}]*\},/, '');
  assert.notEqual(withoutRc, generated, 'revenueCatApiKey removed for the test');
  fs.writeFileSync(configPath, withoutRc);
  result = run(dir, 'verify-store-config.mjs', { STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /RevenueCat key for android is missing/);
  // Drop a unit ID value but keep the key present-but-empty.
  const emptyBanner = generated.replace(/"banner": "[^"]*"/, '"banner": ""');
  fs.writeFileSync(configPath, emptyBanner);
  result = run(dir, 'verify-store-config.mjs', { STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /AdMob android\.banner is missing/);
});

test('write-store-config: Codemagic run without ADMOB_PRODUCTION is forced to production', () => {
  const dir = sandbox();
  const result = run(dir, 'write-store-config.mjs', { CM_BUILD_ID: 'build-123', STORE_CONFIG_PLATFORM: 'android' });
  assert.notEqual(result.status, 0, 'release execution must not fall back to test IDs');
  assert.match(result.stderr, /RC_API_KEY_ANDROID is not set/);
  assert.equal(fs.existsSync(path.join(dir, 'public', 'store-config.js')), false);
});

test('prepare-android: --release without ADMOB_PRODUCTION still runs the production guard', () => {
  const dir = sandbox();
  const result = run(dir, 'prepare-android.mjs', {}, ['--release']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ADMOB_ANDROID_APP_ID is not set/);
  assert.equal(fs.existsSync(path.join(dir, 'native')), false, 'guard runs before cap add android');
});
