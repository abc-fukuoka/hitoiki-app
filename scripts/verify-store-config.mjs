// Verifies the generated public/store-config.js is a production
// config. Release pipelines run this as its own step (with
// ADMOB_PRODUCTION=1 forced at the step level) so a development
// config — admobProduction:false, Google test IDs, or a missing /
// malformed RevenueCat key — fails the release instead of shipping.
// Target platforms come from STORE_CONFIG_PLATFORM ("android", "ios",
// or "all"); unset means both platforms.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(root, 'public', 'store-config.js');

const TEST_PUBLISHER = 'ca-app-pub-3940256099942544';
const APP_ID_PATTERN = /^ca-app-pub-\d+~\d+$/;
const UNIT_ID_PATTERN = /^ca-app-pub-\d+\/\d+$/;
const RC_KEY_PATTERNS = {
  android: /^goog_[A-Za-z0-9_-]+$/,
  ios: /^appl_[A-Za-z0-9_-]+$/,
};
const platforms = (process.env.STORE_CONFIG_PLATFORM || 'all')
  .split(',')
  .map((p) => p.trim().toLowerCase())
  .flatMap((p) => (p === 'all' ? ['android', 'ios'] : [p]))
  .filter((p) => p === 'android' || p === 'ios');

const problems = [];
if (platforms.length === 0) problems.push('STORE_CONFIG_PLATFORM must be "android", "ios", or "all"');

let cfg = null;
if (!fs.existsSync(configPath)) {
  problems.push('public/store-config.js is missing (run scripts/write-store-config.mjs first)');
} else {
  try {
    const code = fs.readFileSync(configPath, 'utf8');
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { filename: 'store-config.js' });
    cfg = sandbox.HitoikiStoreConfig;
    if (!cfg || typeof cfg !== 'object') problems.push('public/store-config.js does not define HitoikiStoreConfig');
  } catch (error) {
    problems.push(`public/store-config.js could not be evaluated: ${error.message}`);
  }
}

const REQUIRED_ADMOB_FIELDS = ['appId', 'banner', 'interstitial', 'interstitialVideo', 'appOpen'];

if (cfg) {
  if (cfg.admobProduction !== true) problems.push('store-config is a development config (admobProduction is not true)');
  for (const platform of platforms) {
    // Presence is required, not just validity of whatever happens to
    // be there: a field absent from the generated config fails here.
    if (!cfg.revenueCatApiKey || typeof cfg.revenueCatApiKey !== 'object') {
      problems.push(`RevenueCat key for ${platform} is missing (revenueCatApiKey is absent)`);
    } else {
      const key = cfg.revenueCatApiKey[platform] || '';
      if (!key) problems.push(`RevenueCat key for ${platform} is missing`);
      else if (!RC_KEY_PATTERNS[platform].test(key)) problems.push(`RevenueCat key for ${platform} is malformed (expected the ${platform === 'android' ? 'goog_' : 'appl_'} prefix)`);
    }
    const admob = cfg.admob?.[platform];
    if (!admob || typeof admob !== 'object') {
      problems.push(`AdMob ${platform} config is missing`);
      continue;
    }
    for (const field of REQUIRED_ADMOB_FIELDS) {
      const value = admob[field];
      if (typeof value !== 'string' || !value) {
        problems.push(`AdMob ${platform}.${field} is missing`);
        continue;
      }
      if (value.startsWith(TEST_PUBLISHER)) problems.push(`AdMob ${platform}.${field} is a Google test ID`);
      else if (field === 'appId' ? !APP_ID_PATTERN.test(value) : !UNIT_ID_PATTERN.test(value)) problems.push(`AdMob ${platform}.${field} is not a valid ${field === 'appId' ? 'app' : 'ad unit'} ID`);
    }
  }
}

if (problems.length > 0) {
  console.error('verify-store-config: generated store config is not releasable:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Regenerate it with production variables (ADMOB_PRODUCTION=1 node scripts/write-store-config.mjs) and rebuild.');
  process.exit(1);
}
console.log(`verify-store-config: production store config verified for ${platforms.join(', ')}`);
