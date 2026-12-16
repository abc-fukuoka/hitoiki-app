package jp.abc.hitoiki;

import android.app.Activity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.appopen.AppOpenAd;

/**
 * App Open 広告のネイティブ実装（出荷経路の Capacitor ビルド用）。
 *
 * 読み込み・表示の結果はリクエストID付きで JS へ返す:
 *   window.__hitoikiAppOpenLoad(loaded, requestId)
 *   window.__hitoikiAppOpen(shown, requestId)
 * JS 側はこのコールバックでしか「読み込み完了」と判定しないため、
 * ロード失敗・期限切れ・表示失敗はすべて false になる。
 * MobileAds の初期化と同意（UMP）は AdMob プラグイン側の
 * initialize が担い、JS は初期化完了後にだけ読み込みを依頼する。
 */
@CapacitorPlugin(name = "HitoikiAppOpen")
public class HitoikiAppOpenPlugin extends Plugin {
    // App Open 広告は読み込みから4時間で期限切れになる。
    private static final long AD_EXPIRY_MS = 4L * 60 * 60 * 1000;

    private AppOpenAd appOpenAd = null;
    private long loadTimeMs = 0;
    private boolean isShowingAd = false;

    private boolean isAdAvailable() {
        return appOpenAd != null && System.currentTimeMillis() - loadTimeMs < AD_EXPIRY_MS;
    }

    private static String jsArg(String value) {
        return (value == null ? "" : value).replace("\\", "\\\\").replace("'", "\\'");
    }

    private void evaluateJs(String js) {
        Activity activity = getActivity();
        if (activity == null || getBridge() == null || getBridge().getWebView() == null) return;
        activity.runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    private void reportLoad(boolean loaded, String requestId) {
        evaluateJs("window.__hitoikiAppOpenLoad&&window.__hitoikiAppOpenLoad("
                + loaded + ",'" + jsArg(requestId) + "')");
    }

    private void reportShown(boolean shown, String requestId) {
        evaluateJs("window.__hitoikiAppOpen&&window.__hitoikiAppOpen("
                + shown + ",'" + jsArg(requestId) + "')");
    }

    @PluginMethod
    public void preloadAppOpenWithRequest(PluginCall call) {
        String adId = call.getString("adId");
        String requestId = call.getString("requestId");
        if (adId == null || adId.isEmpty() || requestId == null || requestId.isEmpty()) {
            reportLoad(false, requestId);
            call.resolve();
            return;
        }
        if (isAdAvailable()) {
            reportLoad(true, requestId);
            call.resolve();
            return;
        }
        appOpenAd = null;
        try {
            AppOpenAd.load(
                    getContext(),
                    adId,
                    new AdRequest.Builder().build(),
                    new AppOpenAd.AppOpenAdLoadCallback() {
                        @Override
                        public void onAdLoaded(AppOpenAd ad) {
                            appOpenAd = ad;
                            loadTimeMs = System.currentTimeMillis();
                            reportLoad(true, requestId);
                        }

                        @Override
                        public void onAdFailedToLoad(LoadAdError loadAdError) {
                            appOpenAd = null;
                            reportLoad(false, requestId);
                        }
                    });
        } catch (Exception e) {
            // A load failure must never take the app down with it.
            appOpenAd = null;
            reportLoad(false, requestId);
        }
        call.resolve();
    }

    @PluginMethod
    public void showAppOpenWithRequest(PluginCall call) {
        String requestId = call.getString("requestId");
        if (requestId == null || requestId.isEmpty() || isShowingAd || !isAdAvailable()) {
            // 読み込み完了が確認できない広告は表示しない。
            reportShown(false, requestId);
            call.resolve();
            return;
        }
        AppOpenAd ad = appOpenAd;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdShowedFullScreenContent() {
                isShowingAd = true;
                reportShown(true, requestId);
            }

            @Override
            public void onAdDismissedFullScreenContent() {
                isShowingAd = false;
                appOpenAd = null;
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError adError) {
                isShowingAd = false;
                appOpenAd = null;
                reportShown(false, requestId);
            }
        });
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            reportShown(false, requestId);
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (activity.isFinishing() || activity.isDestroyed()) {
                    reportShown(false, requestId);
                    return;
                }
                ad.show(activity);
            } catch (Exception e) {
                // Showing must never crash the host app.
                isShowingAd = false;
                appOpenAd = null;
                reportShown(false, requestId);
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void isAppOpenLoaded(PluginCall call) {
        JSObject result = new JSObject();
        result.put("value", isAdAvailable());
        call.resolve(result);
    }
}
