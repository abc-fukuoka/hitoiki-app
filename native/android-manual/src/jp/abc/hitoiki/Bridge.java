package jp.abc.hitoiki;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class Bridge {
    private static final String PREFIX = "data:image/png;base64,";
    private static final int MAX_BYTES = 5_242_880;

    private final MainActivity activity;

    Bridge(MainActivity activity) {
        this.activity = activity;
    }

    // --- JSON helpers (values are app-generated; minimal escaping) ---
    private static String jsonGet(String json, String key) {
        if (json == null) return null;
        String needle = "\"" + key + "\"";
        int i = json.indexOf(needle);
        if (i < 0) return null;
        i = json.indexOf(':', i + needle.length());
        if (i < 0) return null;
        i++;
        while (i < json.length() && json.charAt(i) == ' ') i++;
        if (i >= json.length() || json.charAt(i) != '"') return null;
        StringBuilder out = new StringBuilder();
        for (int j = i + 1; j < json.length(); j++) {
            char c = json.charAt(j);
            if (c == '\\' && j + 1 < json.length()) {
                char n = json.charAt(++j);
                switch (n) {
                    case 'n': out.append('\n'); break;
                    case 't': out.append('\t'); break;
                    case 'r': out.append('\r'); break;
                    case 'u':
                        if (j + 4 < json.length()) {
                            out.append((char) Integer.parseInt(json.substring(j + 1, j + 5), 16));
                            j += 4;
                        }
                        break;
                    default: out.append(n); break;
                }
            } else if (c == '"') {
                return out.toString();
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }

    private static String jsonEscape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private byte[] decodeImage(String value) {
        if (value == null || !value.startsWith(PREFIX)) return null;
        try {
            byte[] bytes = Base64.decode(value.substring(PREFIX.length()), Base64.DEFAULT);
            return bytes.length <= MAX_BYTES ? bytes : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private Uri cacheUri(String kind, String name) {
        return new Uri.Builder()
                .scheme("content")
                .authority(activity.getPackageName() + ".share")
                .appendPath(kind)
                .appendPath(name)
                .build();
    }

    @JavascriptInterface
    public String share(String json) {
        String text = jsonGet(json, "text");
        String image = jsonGet(json, "image");
        byte[] bytes = decodeImage(image);
        if (image != null && !image.isEmpty() && bytes == null) {
            return "{\"error\":\"Invalid image\"}";
        }
        if ((text == null || text.isEmpty()) && bytes == null) {
            return "{\"error\":\"Nothing to share\"}";
        }
        try {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(bytes != null ? "image/png" : "text/plain");
            if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
            if (bytes != null) {
                File dir = new File(activity.getCacheDir(), "shared-images");
                if (!dir.exists()) dir.mkdirs();
                String name = "hitoiki-" + System.currentTimeMillis() + ".png";
                File file = new File(dir, name);
                try (OutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                intent.putExtra(Intent.EXTRA_STREAM, cacheUri("images", name));
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            activity.startActivity(Intent.createChooser(intent, null));
            return "{\"completed\":true}";
        } catch (Exception e) {
            return "{\"error\":\"Share sheet unavailable\"}";
        }
    }

    @JavascriptInterface
    public String saveImage(String json) {
        byte[] bytes = decodeImage(jsonGet(json, "image"));
        if (bytes == null) return "{\"error\":\"Invalid image\"}";
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && activity.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 2001);
            return "{\"error\":\"photoPermission\"}";
        }
        try {
            String name = "hitoiki-" + System.currentTimeMillis() + ".png";
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Hitoiki");
            }
            Uri uri = activity.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return "{\"error\":\"photoPermission\"}";
            try (OutputStream out = activity.getContentResolver().openOutputStream(uri)) {
                if (out == null) return "{\"error\":\"photoPermission\"}";
                out.write(bytes);
            }
            return "{}";
        } catch (SecurityException e) {
            return "{\"error\":\"photoPermission\"}";
        } catch (Exception e) {
            return "{\"error\":\"Image unavailable\"}";
        }
    }

    private SharedPreferences prefs() {
        return activity.getSharedPreferences("hitoiki", Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String prefsGet(String key) {
        return prefs().getString(key, null);
    }

    @JavascriptInterface
    public void prefsSet(String key, String value) {
        // commit() so a verified restore write survives process death.
        prefs().edit().putString(key, value).commit();
    }

    @JavascriptInterface
    public void prefsRemove(String key) {
        prefs().edit().remove(key).commit();
    }

    // --- Billing (manual build) ---
    // The manual build ships without a Play Billing/RevenueCat SDK, so
    // every billing call is an explicit error — never a fake success.
    // Purchase requests still carry their request ID end to end: the ID
    // is stored while the request is pending and echoed back in the
    // result callback so JS can match (and reject stale) results.

    private static final String BILLING_PREFS = "hitoiki.billing";

    private SharedPreferences billingPrefs() {
        return activity.getSharedPreferences(BILLING_PREFS, Context.MODE_PRIVATE);
    }

    // Results are dispatched by request ID: the JS side keeps a
    // per-request-ID registry behind window.__hitoikiPurchase, so a
    // late result for an earlier purchase reaches that purchase's
    // entry even after a later purchase has finished.
    private void purchaseCallback(String json, String requestId) {
        String js = "window.__hitoikiPurchase&&window.__hitoikiPurchase.resolve('"
                + jsonEscape(json).replace("'", "\\'") + "','" + jsonEscape(requestId) + "')";
        activity.evaluateJs(js);
    }

    @JavascriptInterface
    public String billingEntitlement() {
        return "{\"error\":\"billing-unavailable\"}";
    }

    @JavascriptInterface
    public String billingProducts() {
        return "{\"error\":\"billing-unavailable\"}";
    }

    @JavascriptInterface
    public void billingPurchaseWithRequest(String productId, String requestId) {
        String rid = requestId == null ? "" : requestId;
        billingPrefs().edit()
                .putString("pendingProductId", productId == null ? "" : productId)
                .putString("pendingRequestId", rid)
                .commit();
        purchaseCallback("{\"error\":\"billing-unavailable\",\"requestId\":\"" + jsonEscape(rid) + "\"}", rid);
        billingPrefs().edit().remove("pendingProductId").remove("pendingRequestId").commit();
    }

    @JavascriptInterface
    public void billingPurchase(String productId) {
        String rid = billingPrefs().getString("pendingRequestId", "");
        billingPurchaseWithRequest(productId, rid == null ? "" : rid);
    }

    @JavascriptInterface
    public String billingRestoreWithRequest(String requestId) {
        String rid = requestId == null ? "" : requestId;
        return "{\"error\":\"billing-unavailable\",\"requestId\":\"" + jsonEscape(rid) + "\"}";
    }

    @JavascriptInterface
    public String billingRestore() {
        return "{\"error\":\"billing-unavailable\"}";
    }

    @JavascriptInterface
    public String notifyPermissionStatus() {
        if (Build.VERSION.SDK_INT < 33) return "granted";
        return activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
                ? "granted" : "prompt";
    }

    @JavascriptInterface
    public String requestNotifyPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2002);
            return "prompt";
        }
        return "granted";
    }

    @JavascriptInterface
    public String notify(String title, String body) {
        boolean shown = NotifyReceiver.show(activity, title, body, (int) (System.currentTimeMillis() % Integer.MAX_VALUE));
        return shown ? "true" : "false";
    }

    /** ID付き即時通知。同一IDの通知は上書きされ、二重表示を防げる。表示できた場合のみ "true"。 */
    @JavascriptInterface
    public String notifyWithId(String title, String body, int id) {
        return NotifyReceiver.show(activity, title, body, id) ? "true" : "false";
    }

    /** 予約中通知の登録簿（notifyPending の確認元）。発火・取り消しで消える。 */
    static final String PENDING_PREFS = "hitoiki.notif.pending";

    private SharedPreferences pendingPrefs() {
        return activity.getSharedPreferences(PENDING_PREFS, Context.MODE_PRIVATE);
    }

    /**
     * 指定時刻（epochミリ秒）に通知を予約する。同一IDの再予約は上書きする。
     * Android 12+ で正確なアラーム権限（SCHEDULE_EXACT_ALARM）が無い場合は
     * 不正確なアラームにフォールバックし、落ちないようにする。
     * 端末再起動後の再予約は行わない（アプリ起動時に JS 側が再予約する）。
     * 予約が実際に登録できたことを確認できた場合に限り "true" を返し、
     * JS 側は "true" のIDだけを予約表に記録する。
     */
    @JavascriptInterface
    public String notifyAt(String title, String body, double atMs, int id) {
        long triggerAtMs = (long) atMs;
        if (triggerAtMs <= System.currentTimeMillis()) {
            return notifyWithId(title, body, id);
        }
        AlarmManager alarm = (AlarmManager) activity.getSystemService(Context.ALARM_SERVICE);
        if (alarm == null) return "false";
        PendingIntent pendingIntent = notifyPendingIntent(title, body, id,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (pendingIntent == null) return "false";
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarm.canScheduleExactAlarms()) {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent);
            } else {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent);
            }
        } catch (SecurityException e) {
            // 権限確認後に取り消された場合など。落ちないよう不正確なアラームで再試行する。
            try {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent);
            } catch (Exception retryFailed) {
                return "false";
            }
        } catch (Exception e) {
            return "false";
        }
        // 登録できたかを確認する: PendingIntent が取得できなければ予約は存在しない。
        PendingIntent registered = notifyPendingIntent(null, null, id,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (registered == null) return "false";
        pendingPrefs().edit().putLong("id_" + id, triggerAtMs).commit();
        return "true";
    }

    /**
     * 予約中の通知の一覧（[{"id":..,"at":..},...]）。
     * 登録簿にあり、かつ PendingIntent が実在するIDだけを返す。
     * JS 側は予約・取り消しの確認にこれを使う。
     */
    @JavascriptInterface
    public String notifyPending() {
        SharedPreferences pending = pendingPrefs();
        StringBuilder out = new StringBuilder("[");
        boolean first = true;
        for (java.util.Map.Entry<String, ?> entry : pending.getAll().entrySet()) {
            String key = entry.getKey();
            if (key == null || !key.startsWith("id_")) continue;
            Object value = entry.getValue();
            if (!(value instanceof Number)) continue;
            int id;
            try {
                id = Integer.parseInt(key.substring(3));
            } catch (NumberFormatException e) {
                continue;
            }
            PendingIntent existing = notifyPendingIntent(null, null, id,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (existing == null) {
                // 発火済み・取り消し済みの残骸は登録簿からも消す。
                pending.edit().remove(key).apply();
                continue;
            }
            if (!first) out.append(',');
            first = false;
            out.append("{\"id\":").append(id)
                    .append(",\"at\":").append(((Number) value).longValue()).append('}');
        }
        return out.append(']').toString();
    }

    /**
     * 指定IDの予約を取り消し、表示済みの通知も消す。
     * AlarmManager と NotificationManager の両方が取得でき、
     * 取り消し後に PendingIntent が残っていないことを確認できた
     * 場合に限り "true" を返す。どちらか取得できない場合は
     * 取り消しを確認できないため "false"。
     */
    @JavascriptInterface
    public String notifyCancel(int id) {
        try {
            AlarmManager alarm = (AlarmManager) activity.getSystemService(Context.ALARM_SERVICE);
            if (alarm == null) return "false";
            NotificationManager manager = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return "false";
            PendingIntent pendingIntent = notifyPendingIntent(null, null, id,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pendingIntent != null) {
                alarm.cancel(pendingIntent);
                pendingIntent.cancel();
            }
            PendingIntent remaining = notifyPendingIntent(null, null, id,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (remaining != null) return "false";
            manager.cancel(id);
            pendingPrefs().edit().remove("id_" + id).commit();
            return "true";
        } catch (Exception e) {
            return "false";
        }
    }

    /**
     * 実際に表示された通知の一覧（[{"id":..,"at":..},...]）。
     * NotifyReceiver.show が表示のたびに記録する。JS 側はこれと
     * 予約表を突き合わせ、届いた通知を再通知しない。
     */
    @JavascriptInterface
    public String notifySent() {
        SharedPreferences sent = activity.getSharedPreferences(NotifyReceiver.SENT_PREFS, Context.MODE_PRIVATE);
        StringBuilder out = new StringBuilder("[");
        boolean first = true;
        for (java.util.Map.Entry<String, ?> entry : sent.getAll().entrySet()) {
            String key = entry.getKey();
            if (key == null || !key.startsWith("id_")) continue;
            Object value = entry.getValue();
            if (!(value instanceof Number)) continue;
            if (!first) out.append(',');
            first = false;
            out.append("{\"id\":").append(key.substring(3))
                    .append(",\"at\":").append(((Number) value).longValue()).append('}');
        }
        return out.append(']').toString();
    }

    private PendingIntent notifyPendingIntent(String title, String body, int id, int flags) {
        Intent intent = new Intent(activity, NotifyReceiver.class);
        intent.setAction(NotifyReceiver.ACTION);
        if (title != null) intent.putExtra(NotifyReceiver.EXTRA_TITLE, title);
        if (body != null) intent.putExtra(NotifyReceiver.EXTRA_BODY, body);
        intent.putExtra(NotifyReceiver.EXTRA_ID, id);
        return PendingIntent.getBroadcast(activity, id, intent, flags);
    }

    /**
     * 広告リクエスト許可状態（"true"/"false"）。
     * 手動ビルドには広告SDK（AdMob/UMP）が含まれていないため常に "false"。
     * 将来SDKを組み込む場合は同意状態を返すよう差し替える。
     */
    @JavascriptInterface
    public String adsCanRequestAds() {
        return "false";
    }

    // --- Ads (manual build) ---
    // The manual build ships without an AdMob SDK, so every ad call
    // reports an explicit failure through the same request-ID
    // callbacks the SDK build would use — never a fake "loaded" or
    // "shown". JS treats anything but a confirmed load as not ready.

    @JavascriptInterface
    public void adsInit() {
    }

    @JavascriptInterface
    public void adsShowBanner() {
    }

    @JavascriptInterface
    public void adsHideBanner() {
    }

    private String jsArg(String value) {
        return jsonEscape(value == null ? "" : value).replace("'", "\\'");
    }

    @JavascriptInterface
    public void adsShowInterstitialWithRequest(String kind, String requestId) {
        activity.evaluateJs("window.__hitoikiAd&&window.__hitoikiAd(false,'" + jsArg(requestId) + "')");
    }

    /**
     * App Open の事前読み込み。結果は必ず
     * window.__hitoikiAppOpenLoad(loaded, requestId) で返す。
     * SDKが無い手動ビルドでは読み込み失敗（false）を返す。
     */
    @JavascriptInterface
    public void adsPreloadAppOpenWithRequest(String requestId) {
        activity.evaluateJs("window.__hitoikiAppOpenLoad&&window.__hitoikiAppOpenLoad(false,'" + jsArg(requestId) + "')");
    }

    @JavascriptInterface
    public void adsShowAppOpenWithRequest(String requestId) {
        activity.evaluateJs("window.__hitoikiAppOpen&&window.__hitoikiAppOpen(false,'" + jsArg(requestId) + "')");
    }

    @JavascriptInterface
    public void adsShowPrivacyOptions() {
    }

    @JavascriptInterface
    public String adsPrivacyRequired() {
        return "false";
    }

    @JavascriptInterface
    public String writeCacheFile(String name, String data) {
        try {
            String safeName = name.replaceAll("[^A-Za-z0-9._-]", "_");
            File dir = new File(activity.getCacheDir(), "shared-files");
            if (!dir.exists()) dir.mkdirs();
            File file = new File(dir, safeName);
            try (OutputStream out = new FileOutputStream(file)) {
                out.write(data.getBytes(StandardCharsets.UTF_8));
            }
            return "{\"uri\":\"" + jsonEscape(cacheUri("files", safeName).toString()) + "\"}";
        } catch (Exception e) {
            return "{\"error\":\"write failed\"}";
        }
    }

    @JavascriptInterface
    public void shareFiles(String uri, String text) {
        try {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("application/json");
            if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
            if (uri != null && !uri.isEmpty()) {
                intent.putExtra(Intent.EXTRA_STREAM, Uri.parse(uri));
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            activity.startActivity(Intent.createChooser(intent, null));
        } catch (Exception ignored) {
        }
    }
}
