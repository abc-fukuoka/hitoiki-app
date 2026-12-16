package jp.abc.hitoiki;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.appopen.AppOpenAd;

import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/** App Open only. Never substitutes an interstitial. All ad state and SDK
 * load/show operations are serialized on Android's main thread. */
@CapacitorPlugin(name = "HitoikiAppOpen")
public class HitoikiAppOpenPlugin extends Plugin {
    private static final String TAG = "HitoikiAppOpen";
    private static final long AD_EXPIRY_MS = 4L * 60 * 60 * 1000;
    private static final long LOAD_TIMEOUT_MS = 40000L;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private AppOpenAd appOpenAd;
    private long loadTimeMs;
    private String loadedUnit = "";
    private String loadingUnit = "";
    private boolean isLoadingAd;
    private boolean isShowingAd;
    private boolean destroyed;
    private boolean sdkReady;
    private long loadGeneration;
    private final List<String> loadRequests = new ArrayList<>();
    private Runnable loadTimeout;

    private boolean isAdAvailable() {
        return appOpenAd != null && SystemClock.elapsedRealtime() - loadTimeMs < AD_EXPIRY_MS;
    }

    private static String jsString(String value) {
        String safe = value == null ? "" : value;
        return JSONObject.quote(safe.replace("\u2028", " ").replace("\u2029", " "));
    }

    private static String shortMessage(String value) {
        String message = value == null ? "" : value.replaceAll("[\\r\\n\\t]+", " ").trim();
        return message.length() > 240 ? message.substring(0, 240) : message;
    }

    private void evaluateJs(String js) {
        // Check again on the main thread: the Activity or WebView can be
        // destroyed while a request is in flight.
        ui.post(() -> {
            Activity activity = getActivity();
            if (destroyed || activity == null || activity.isDestroyed() ||
                    getBridge() == null || getBridge().getWebView() == null) return;
            try {
                getBridge().getWebView().evaluateJavascript(js, null);
            } catch (RuntimeException e) {
                Log.w(TAG, "WebView callback unavailable", e);
            }
        });
    }

    private void reportLoad(boolean loaded, String requestId, int code, String message) {
        evaluateJs("window.__hitoikiAppOpenLoad&&window.__hitoikiAppOpenLoad("
                + loaded + "," + jsString(requestId) + "," + code + "," + jsString(shortMessage(message)) + ")");
    }

    private void reportShown(boolean shown, String requestId, int code, String message) {
        evaluateJs("window.__hitoikiAppOpen&&window.__hitoikiAppOpen("
                + shown + "," + jsString(requestId) + "," + code + "," + jsString(shortMessage(message)) + ")");
    }

    private void finishLoad(long generation, AppOpenAd ad, int code, String message) {
        if (destroyed || generation != loadGeneration || !isLoadingAd) return;
        if (loadTimeout != null) ui.removeCallbacks(loadTimeout);
        loadTimeout = null;
        isLoadingAd = false;
        appOpenAd = ad;
        loadedUnit = ad == null ? "" : loadingUnit;
        if (ad == null) loadTimeMs = 0;
        loadingUnit = "";
        List<String> ids = new ArrayList<>(loadRequests);
        loadRequests.clear();
        for (String id : ids) reportLoad(ad != null, id, code, message);
    }

    private void startSdkLoad(long generation, String adId) {
        if (destroyed || !isLoadingAd || generation != loadGeneration) return;
        try {
            // AppOpenAd.load must run on the UI thread, not on Capacitor's
            // plugin worker. Time expiry from the request, conservatively.
            loadTimeMs = SystemClock.elapsedRealtime();
            Log.i(TAG, "load start mainThread=" + (Looper.myLooper() == Looper.getMainLooper()) + " unit=" + adId);
            AppOpenAd.load(getContext().getApplicationContext(), adId,
                    new AdRequest.Builder().build(), new AppOpenAd.AppOpenAdLoadCallback() {
                @Override public void onAdLoaded(AppOpenAd ad) {
                    ui.post(() -> {
                        Log.i(TAG, "load success unit=" + adId);
                        finishLoad(generation, ad, 0, "");
                    });
                }

                @Override public void onAdFailedToLoad(LoadAdError error) {
                    ui.post(() -> {
                        // Full SDK diagnostics (domain, cause, response info)
                        // remain in logcat, with compact detail in JS.
                        Log.w(TAG, "load failed unit=" + adId + " " + error);
                        finishLoad(generation, null, error.getCode(), error.getDomain() + ": " + error.getMessage());
                    });
                }
            });
        } catch (RuntimeException e) {
            Log.e(TAG, "AppOpenAd.load exception", e);
            finishLoad(generation, null, -1, "load-exception:" + e.getClass().getSimpleName() + ": " + e.getMessage());
        }
    }

    private void preloadOnUi(String adId, String requestId) {
        if (destroyed) return;
        if (adId == null || !adId.matches("^ca-app-pub-[0-9]+/[0-9]+$") ||
                requestId == null || requestId.isEmpty()) {
            reportLoad(false, requestId, -1, "invalid-args-or-unit");
            return;
        }
        if (isAdAvailable() && adId.equals(loadedUnit)) {
            reportLoad(true, requestId, 0, "");
            return;
        }
        if (isLoadingAd) {
            if (adId.equals(loadingUnit)) loadRequests.add(requestId);
            else reportLoad(false, requestId, -1, "different-unit-loading");
            return;
        }
        appOpenAd = null;
        loadedUnit = "";
        loadingUnit = adId;
        loadRequests.add(requestId);
        isLoadingAd = true;
        long generation = ++loadGeneration;
        loadTimeout = () -> {
            Log.w(TAG, "load/initialization timed out unit=" + adId);
            finishLoad(generation, null, -1, "native-load-timeout");
        };
        ui.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);

        if (sdkReady) {
            startSdkLoad(generation, adId);
            return;
        }

        // The community plugin initializes first. Wait for the actual
        // SDK completion callback as an additional barrier after JS's
        // consent gate. Repeated initialization on the same SDK is safe;
        // keep its potentially blocking work off the UI thread.
        try {
            final android.content.Context context = getContext().getApplicationContext();
            new Thread(() -> {
                try {
                    MobileAds.initialize(context, status -> ui.post(() -> {
                        if (destroyed) return;
                        sdkReady = true;
                        Log.i(TAG, "MobileAds initialization callback received");
                        startSdkLoad(generation, adId);
                    }));
                } catch (RuntimeException e) {
                    ui.post(() -> {
                        Log.e(TAG, "MobileAds initialization exception", e);
                        finishLoad(generation, null, -1, "init-exception:" + e.getClass().getSimpleName() + ": " + e.getMessage());
                    });
                }
            }, "hitoiki-appopen-init").start();
        } catch (RuntimeException e) {
            Log.e(TAG, "Unable to start initialization", e);
            finishLoad(generation, null, -1, "init-start-exception:" + e.getClass().getSimpleName());
        }
    }

    @PluginMethod
    public void preloadAppOpenWithRequest(PluginCall call) {
        String adId = call.getString("adId");
        String requestId = call.getString("requestId");
        ui.post(() -> preloadOnUi(adId, requestId));
        call.resolve(); // JS waits for the request-ID callback, not this ack.
    }

    @PluginMethod
    public void showAppOpenWithRequest(PluginCall call) {
        String requestId = call.getString("requestId");
        // Pass the JS deadline as a decimal string to avoid JSON number
        // coercion; also accept an integral value from older callers.
        Long deadline = call.getLong("deadlineMs");
        if (deadline == null) {
            try { deadline = Long.valueOf(call.getString("deadlineMs")); }
            catch (RuntimeException ignored) { /* invalid/missing: fail closed */ }
        }
        final Long showDeadline = deadline;
        ui.post(() -> showOnUi(requestId, showDeadline));
        call.resolve();
    }

    private void showOnUi(String requestId, Long deadline) {
        if (destroyed) return;
        Activity activity = getActivity();
        String reason = requestId == null || requestId.isEmpty() ? "invalid-args"
                : deadline == null || deadline <= 0 ? "missing-deadline"
                : System.currentTimeMillis() >= deadline ? "window-expired"
                : isShowingAd ? "already-showing"
                : !isAdAvailable() ? "not-loaded-or-expired"
                : activity == null || activity.isFinishing() || activity.isDestroyed() || !activity.hasWindowFocus()
                    ? "activity-not-foreground" : "";
        if (!reason.isEmpty()) {
            if (!isAdAvailable()) appOpenAd = null;
            reportShown(false, requestId, -1, reason);
            return;
        }
        AppOpenAd ad = appOpenAd;
        // Consume before show. A preload after onAdShowed may cache a
        // different ad; dismissal of this one must NOT erase that cache.
        appOpenAd = null;
        loadedUnit = "";
        isShowingAd = true;
        try {
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override public void onAdShowedFullScreenContent() {
                    ui.post(() -> {
                        if (!destroyed) {
                            Log.i(TAG, "show success request=" + requestId);
                            reportShown(true, requestId, 0, "");
                        }
                    });
                }

                @Override public void onAdDismissedFullScreenContent() {
                    ui.post(() -> {
                        isShowingAd = false;
                        evaluateJs("window.__hitoikiAppOpenDismissed&&window.__hitoikiAppOpenDismissed(" + jsString(requestId) + ")");
                    });
                }

                @Override public void onAdFailedToShowFullScreenContent(AdError error) {
                    ui.post(() -> {
                        isShowingAd = false;
                        Log.w(TAG, "show failed " + error);
                        reportShown(false, requestId, error.getCode(), error.getDomain() + ": " + error.getMessage());
                    });
                }
            });
            ad.show(activity);
        } catch (RuntimeException e) {
            isShowingAd = false;
            Log.e(TAG, "AppOpenAd.show exception", e);
            reportShown(false, requestId, -1, "show-exception:" + e.getClass().getSimpleName() + ": " + e.getMessage());
        }
    }

    @PluginMethod
    public void isAppOpenLoaded(PluginCall call) {
        ui.post(() -> {
            JSObject result = new JSObject();
            result.put("value", !destroyed && isAdAvailable() && !isShowingAd);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void isAppOpenShowing(PluginCall call) {
        ui.post(() -> {
            JSObject result = new JSObject();
            result.put("value", !destroyed && isShowingAd);
            call.resolve(result);
        });
    }

    @Override
    protected void handleOnDestroy() {
        ui.post(() -> {
            destroyed = true;
            ++loadGeneration;
            if (loadTimeout != null) ui.removeCallbacks(loadTimeout);
            loadTimeout = null;
            isLoadingAd = false;
            isShowingAd = false;
            loadRequests.clear();
            appOpenAd = null;
        });
        super.handleOnDestroy();
    }
}
