// Generates public/store-config.js from build environment variables.
// Unset values fall back to Google's public AdMob test IDs and no billing.
// Release env vars: RC_API_KEY_ANDROID, RC_API_KEY_IOS,
// ADMOB_ANDROID_APP_ID, ADMOB_ANDROID_BANNER, ADMOB_ANDROID_INTERSTITIAL,
// ADMOB_ANDROID_INTERSTITIAL_VIDEO, ADMOB_ANDROID_APPOPEN,
// ADMOB_IOS_APP_ID, ADMOB_IOS_BANNER, ADMOB_IOS_INTERSTITIAL,
// ADMOB_IOS_INTERSTITIAL_VIDEO, ADMOB_IOS_APPOPEN, ADMOB_PRODUCTION=1
//
// Production guard: in a production build, every required production ID
// and RevenueCat key for the target platform(s) must be set (and must not
// be a Google test ID); otherwise this script exits with an error before
// writing anything, so a release build can never silently ship test ads
// or missing billing. A run counts as production when ADMOB_PRODUCTION=1,
// when --release is passed, or when it runs on Codemagic (CM_BUILD_ID) —
// release pipelines force ADMOB_PRODUCTION=1 at the step level, and the
// other two signals keep manual release runs honest. Target platforms
// come from STORE_CONFIG_PLATFORM ("android", "ios", or a
// comma-separated list); when it is unset a production build requires
// both platforms. Development builds keep the test-ID fallback and only
// warn.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

const TEST_PUBLISHER = 'ca-app-pub-3940256099942544';
const REQUIRED = {
  android: [
    'RC_API_KEY_ANDROID',
    'ADMOB_ANDROID_APP_ID',
    'ADMOB_ANDROID_BANNER',
    'ADMOB_ANDROID_INTERSTITIAL',
    'ADMOB_ANDROID_INTERSTITIAL_VIDEO',
    'ADMOB_ANDROID_APPOPEN',
  ],
  ios: [
    'RC_API_KEY_IOS',
    'ADMOB_IOS_APP_ID',
    'ADMOB_IOS_BANNER',
    'ADMOB_IOS_INTERSTITIAL',
    'ADMOB_IOS_INTERSTITIAL_VIDEO',
    'ADMOB_IOS_APPOPEN',
  ],
};
const APP_ID_PATTERN = /^ca-app-pub-\d+~\d+$/;
const UNIT_ID_PATTERN = /^ca-app-pub-\d+\/\d+$/;
// RevenueCat public SDK keys carry a platform prefix (goog_ / appl_);
// anything else is almost certainly a wrong or secret key.
const RC_KEY_PATTERNS = {
  android: /^goog_[A-Za-z0-9_-]+$/,
  ios: /^appl_[A-Za-z0-9_-]+$/,
};

const production = env.ADMOB_PRODUCTION === '1' || process.argv.includes('--release') || Boolean(env.CM_BUILD_ID);
const platforms = (env.STORE_CONFIG_PLATFORM || 'all')
  .split(',')
  .map((p) => p.trim().toLowerCase())
  .flatMap((p) => (p === 'all' ? ['android', 'ios'] : [p]))
  .filter((p) => p === 'android' || p === 'ios');

function configProblems() {
  const problems = [];
  if (production && platforms.length === 0) {
    problems.push('STORE_CONFIG_PLATFORM must be "android", "ios", or "all"');
  }
  for (const platform of platforms) {
    for (const name of REQUIRED[platform]) {
      const value = (env[name] || '').trim();
      if (!value) {
        problems.push(`${name} is not set`);
        continue;
      }
      if (name.startsWith('RC_API_KEY_')) {
        if (!RC_KEY_PATTERNS[platform].test(value)) problems.push(`${name} is not a valid RevenueCat public SDK key for ${platform} (expected the ${platform === 'android' ? 'goog_' : 'appl_'} prefix)`);
      } else if (name.includes('_APP_ID')) {
        if (value.startsWith(TEST_PUBLISHER)) problems.push(`${name} is a Google test ID`);
        else if (!APP_ID_PATTERN.test(value)) problems.push(`${name} is not a valid AdMob app ID (ca-app-pub-…~…)`);
      } else if (name.startsWith('ADMOB_')) {
        if (value.startsWith(TEST_PUBLISHER)) problems.push(`${name} is a Google test ID`);
        else if (!UNIT_ID_PATTERN.test(value)) problems.push(`${name} is not a valid AdMob ad unit ID (ca-app-pub-…/…)`);
      }
    }
  }
  return problems;
}

const problems = configProblems();
if (production && problems.length > 0) {
  console.error('store-config: production build (ADMOB_PRODUCTION=1) is missing required configuration:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Set the variables above (or STORE_CONFIG_PLATFORM to the platform being built) and rebuild. Refusing to write a test-ID store config for a production build.');
  process.exit(1);
}
if (!production) {
  const unset = [...new Set(platforms.flatMap((p) => REQUIRED[p]))].filter((name) => !(env[name] || '').trim());
  if (unset.length > 0) {
    console.warn(`store-config: development build, falling back to test IDs / no billing for: ${unset.join(', ')}`);
  }
  for (const problem of problems) {
    if (problem.includes('RevenueCat')) console.warn(`store-config: warning: ${problem} (a production build would fail)`);
  }
}

const cfg = {
  revenueCatApiKey: {
    android: env.RC_API_KEY_ANDROID || '',
    ios: env.RC_API_KEY_IOS || ''
  },
  entitlementId: 'premium',
  admobProduction: production,
  // Identifies this exact build for the ad crash guards: a crash
  // marker written by another build must not suppress ads in this
  // one. Codemagic provides CM_BUILD_ID (unique per build).
  buildId: env.CM_BUILD_ID || env.CM_COMMIT || '',
  admob: {
    android: {
      appId: env.ADMOB_ANDROID_APP_ID || 'ca-app-pub-3940256099942544~3347511713',
      banner: env.ADMOB_ANDROID_BANNER || 'ca-app-pub-3940256099942544/6300978111',
      interstitial: env.ADMOB_ANDROID_INTERSTITIAL || 'ca-app-pub-3940256099942544/1033173712',
      interstitialVideo: env.ADMOB_ANDROID_INTERSTITIAL_VIDEO || 'ca-app-pub-3940256099942544/1033173712',
      appOpen: env.ADMOB_ANDROID_APPOPEN || 'ca-app-pub-3940256099942544/9257395921'
    },
    ios: {
      appId: env.ADMOB_IOS_APP_ID || 'ca-app-pub-3940256099942544~1458002511',
      banner: env.ADMOB_IOS_BANNER || 'ca-app-pub-3940256099942544/2934735716',
      interstitial: env.ADMOB_IOS_INTERSTITIAL || 'ca-app-pub-3940256099942544/4411468910',
      interstitialVideo: env.ADMOB_IOS_INTERSTITIAL_VIDEO || 'ca-app-pub-3940256099942544/4411468910',
      appOpen: env.ADMOB_IOS_APPOPEN || 'ca-app-pub-3940256099942544/5575463023'
    }
  },
  products: {
    monthly: 'hitoiki_monthly_100',
    lifetime: 'hitoiki_lifetime_500',
    support: [100, 300, 500, 1000, 3000, 5000, 10000].map(v => 'hitoiki_support_' + v)
  }
};
const out = `'use strict';\n/* Generated by scripts/write-store-config.mjs. Do not edit by hand. */\nglobalThis.HitoikiStoreConfig = ${JSON.stringify(cfg, null, 2)};\n`;
// Final verification of the generated config itself: a production build
// must never ship a test ID or an empty/malformed RevenueCat key, even
// if the environment checks above were bypassed.
if (production) {
  const genProblems = [];
  // The generated file always carries both platforms; test IDs are a
  // hard failure for every platform being built (and for the whole
  // file when building all platforms).
  if (platforms.length >= 2 && out.includes(TEST_PUBLISHER)) genProblems.push('generated store-config.js contains a Google test ID');
  if (!cfg.admobProduction) genProblems.push('generated store-config.js is not marked as production (admobProduction is not true)');
  for (const platform of platforms) {
    const key = cfg.revenueCatApiKey[platform] || '';
    if (!key) genProblems.push(`generated store-config.js has an empty RevenueCat key for ${platform}`);
    else if (!RC_KEY_PATTERNS[platform].test(key)) genProblems.push(`generated store-config.js has a malformed RevenueCat key for ${platform}`);
    for (const [field, value] of Object.entries(cfg.admob[platform])) {
      if (typeof value === 'string' && value.startsWith(TEST_PUBLISHER)) genProblems.push(`generated store-config.js has a test AdMob ID for ${platform}.${field}`);
    }
  }
  if (genProblems.length > 0) {
    console.error('store-config: generated production config failed verification:');
    for (const problem of genProblems) console.error(`  - ${problem}`);
    console.error('Refusing to write the config. Fix the environment variables and rebuild.');
    process.exit(1);
  }
}
fs.writeFileSync(path.join(root, 'public', 'store-config.js'), out);
console.log('store-config.js written (production ads:', cfg.admobProduction, ', billing keys:', Boolean(cfg.revenueCatApiKey.android || cfg.revenueCatApiKey.ios), ')');
