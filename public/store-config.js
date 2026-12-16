'use strict';
/* Store and ads configuration.
   Defaults are Google's public AdMob test IDs and an empty RevenueCat key
   (billing unavailable). Release builds overwrite this file from build
   environment variables via scripts/write-store-config.mjs. */
globalThis.HitoikiStoreConfig = {
  revenueCatApiKey: { android: '', ios: '' },
  entitlementId: 'premium',
  admobProduction: false,
  buildId: '',
  admob: {
    android: {
      appId: 'ca-app-pub-3940256099942544~3347511713',
      banner: 'ca-app-pub-3940256099942544/6300978111',
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
      interstitialVideo: 'ca-app-pub-3940256099942544/1033173712',
      appOpen: 'ca-app-pub-3940256099942544/9257395921'
    },
    ios: {
      appId: 'ca-app-pub-3940256099942544~1458002511',
      banner: 'ca-app-pub-3940256099942544/2934735716',
      interstitial: 'ca-app-pub-3940256099942544/4411468910',
      interstitialVideo: 'ca-app-pub-3940256099942544/4411468910',
      appOpen: 'ca-app-pub-3940256099942544/5575463023'
    }
  },
  products: {
    monthly: 'hitoiki_monthly_100',
    lifetime: 'hitoiki_lifetime_500',
    support: [100, 300, 500, 1000, 3000, 5000, 10000].map(v => 'hitoiki_support_' + v)
  }
};
