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
 *   window.__hitoikiAppOpenLoad(loaded, requestId, code, message)
 *   window.__hitoikiAppOpen(shown, requestId, code, message)
 * JS 側はこのコールバックでしか「読み込み完了」と判定しないため、
 * ロード失敗・期限切れ・表示失敗はすべて false になる。失敗時は
 * LoadAdError / AdError のコード（配信なし=3、リクエスト不正=1、
 * ネットワーク=2 等）と短いメッセージも渡し、実機のデバッグ表示で
 * 原因が分かるようにする。ネイティブ側で起きた失敗（引数不正・
 * 例外・未読み込み等）はコード -1 と理由文字列で返す。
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

    // Error messages go into a JS string literal on the debug line:
    // flatten whitespace, keep them short, then escape.
    private static String jsMessage(String value) {
        if (value == null) return "";
        String cleaned = value.replaceAll("[\\r\\n\\t]+", " ").trim();
        if (cleaned.length() > 80) cleaned = cleaned.substring(0, 80);
        return jsArg(cleaned);
    }

    private void evaluateJs(String js) {
        Activity activity = getActivity();
        if (activity == null || getBridge() == null || getBridge().getWebView() == null) return;
        activity.runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    private void reportLoad(boolean loaded, String requestId, int code, String message) {
        evaluateJs("window.__hitoikiAppOpenLoad&&window.__hitoikiAppOpenLoad("
                + loaded + ",'" + jsArg(requestId) + "'," + code + ",'" + jsMessage(message) + "')");
    }

    private void reportLoad(boolean loaded, String requestId) {
        reportLoad(loaded, requestId, 0, "");
    }

    private void reportShown(boolean shown, String requestId, int code, String message) {
        evaluateJs("window.__hitoikiAppOpen&&window.__hitoikiAppOpen("
                + shown + ",'" + jsArg(requestId) + "'," + code + ",'" + jsMessage(message) + "')");
    }

    private void reportShown(boolean shown, String requestId) {
        reportShown(shown, requestId, 0, "");
    }

    @PluginMethod
    public void preloadAppOpenWithRequest(PluginCall call) {
        String adId = call.getString("adId");
        String requestId = call.getString("requestId");
        if (adId == null || adId.isEmpty() || requestId == null || requestId.isEmpty()) {
            reportLoad(false, requestId, -1, "invalid-args");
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
                            // Keep the SDK error code/message: no-fill (3),
                            // invalid request (1) and network (2) need
                            // different fixes, and false alone hides which.
                            reportLoad(false, requestId, loadAdError.getCode(), loadAdError.getMessage());
                        }
                    });
        } catch (Exception e) {
            // A load failure must never take the app down with it.
            appOpenAd = null;
            reportLoad(false, requestId, -1, "exception:" + e.getClass().getSimpleName());
        }
        call.resolve();
    }

    @PluginMethod
    public void showAppOpenWithRequest(PluginCall call) {
        String requestId = call.getString("requestId");
        if (requestId == null || requestId.isEmpty() || isShowingAd || !isAdAvailable()) {
            // 読み込み完了が確認できない広告は表示しない。理由は
            // デバッグ表示で区別できるようコード -1 で残す。
            String reason = (requestId == null || requestId.isEmpty()) ? "invalid-args"
                    : isShowingAd ? "already-showing" : "not-loaded";
            reportShown(false, requestId, -1, reason);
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
                reportShown(false, requestId, adError.getCode(), adError.getMessage());
            }
        });
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            reportShown(false, requestId, -1, "activity-finishing");
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (activity.isFinishing() || activity.isDestroyed()) {
                    reportShown(false, requestId, -1, "activity-finishing");
                    return;
                }
                ad.show(activity);
            } catch (Exception e) {
                // Showing must never crash the host app.
                isShowingAd = false;
                appOpenAd = null;
                reportShown(false, requestId, -1, "exception:" + e.getClass().getSimpleName());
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
