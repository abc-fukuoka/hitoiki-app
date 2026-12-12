package jp.abc.hitoiki;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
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
    private static final String CHANNEL_ID = "hitoiki";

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
        prefs().edit().putString(key, value).apply();
    }

    @JavascriptInterface
    public void prefsRemove(String key) {
        prefs().edit().remove(key).apply();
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
    public void notify(String title, String body) {
        if (Build.VERSION.SDK_INT >= 33
                && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManager manager = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "ひと息貯金", NotificationManager.IMPORTANCE_DEFAULT);
            manager.createNotificationChannel(channel);
        }
        int icon = activity.getResources().getIdentifier("ic_launcher", "mipmap", activity.getPackageName());
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(activity, CHANNEL_ID)
                : new Notification.Builder(activity);
        Notification notification = builder
                .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .build();
        manager.notify((int) (System.currentTimeMillis() % Integer.MAX_VALUE), notification);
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
