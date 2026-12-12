package site.hitoiki.devicepreview;

import android.app.Activity;
import android.app.PendingIntent;
import android.Manifest;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.provider.MediaStore;
import android.os.Environment;
import android.media.MediaScannerConnection;
import java.io.File;
import java.io.FileOutputStream;
import java.util.UUID;
import android.util.Base64;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import org.json.JSONException;
import org.json.JSONObject;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.graphics.Color;
import android.graphics.Insets;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public final class PreviewActivity extends Activity {
    private static final String APP_HOST = BuildConfig.APP_HOST;
    private static final int PICK_FILE = 10;
    private static final int SAVE_FILE = 11;
    private static final int PHOTO_PERMISSION = 12;
    private static final int SHARE_CHOOSER = 13;
    private static final int MAX_DOWNLOAD_BYTES = 5_000_000;
    private WebMessagePort downloadPort;
    private byte[] pendingDownload;
    private byte[] pendingPhoto;
    private String pendingPhotoId;
    private String pendingShareId;
    private String pendingShareToken;
    private ValueCallback<Uri[]> fileResult;
    private WebView web;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (isAppOrigin(Uri.parse(url))) connectDownloads(view);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && openOutsidePreview(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openOutsidePreview(Uri.parse(url));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileResult != null) fileResult.onReceiveValue(null);
                fileResult = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException error) {
                    fileResult.onReceiveValue(null);
                    fileResult = null;
                }
                return true;
            }
        });
        mountWebView();
        if (saved == null || web.restoreState(saved) == null) web.loadUrl("https://" + APP_HOST + "/");
    }

    private void mountWebView() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(248, 244, 235));
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            // Size the WebView itself inside the system UI. Padding WebView does not resize its viewport.
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                    Insets safe = insets.getInsetsIgnoringVisibility(
                            WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                    view.setPadding(safe.left, safe.top, safe.right, Math.max(safe.bottom, keyboard.bottom));
                    return WindowInsets.CONSUMED;
                }
            });
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int contrast = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(contrast, contrast);
            }
        } else {
            getWindow().setStatusBarColor(Color.rgb(248, 244, 235));
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        setContentView(root);
        root.requestApplyInsets();
    }

    private boolean isAppOrigin(Uri url) {
        return "https".equalsIgnoreCase(url.getScheme()) && APP_HOST.equalsIgnoreCase(url.getHost())
                && (url.getPort() == -1 || url.getPort() == 443);
    }

    private void connectDownloads(WebView view) {
        if (downloadPort != null) downloadPort.close();
        WebMessagePort[] ports = view.createWebMessageChannel();
        downloadPort = ports[0];
        downloadPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (port == downloadPort && view.getUrl() != null && isAppOrigin(Uri.parse(view.getUrl()))) handleMedia(message.getData());
            }
        });
        // A port sent to the exact app origin avoids exposing Java methods to other frames.
        view.evaluateJavascript(
            "(()=>{if(window.hitoikiDownloadListener)return;window.hitoikiDownloadListener=true;"
            + "let port,seq=0;const pending=new Map();"
            + "addEventListener('message',e=>{if(e.data!=='hitoiki-download-port'||!e.ports[0])return;port=e.ports[0];"
            + "port.onmessage=r=>{let x;try{x=JSON.parse(r.data)}catch{return}const p=pending.get(x.id);"
            + "if(p){pending.delete(x.id);x.ok?p.resolve({completed:x.completed}):p.reject(new Error(x.error))}};"
            + "const ask=(action,data)=>new Promise((resolve,reject)=>{const id=String(++seq);pending.set(id,{resolve,reject});"
            + "port.postMessage(JSON.stringify({action,id,...data}));setTimeout(()=>{if(pending.delete(id))reject(new Error('timeout'))},90000)});"
            + "window.hitoikiNative={share:d=>ask('share',d),saveImage:d=>ask('saveImage',d)};});"
            + "const canSave=a=>port&&a?.download&&(a.href.startsWith('blob:'+location.origin+'/')||a.href.startsWith('data:image/png;base64,'));"
            + "async function save(a){try{const file=await(await fetch(a.href)).blob();if(file.size>5000000)return;"
            + "const reader=new FileReader();reader.onload=()=>port.postMessage(JSON.stringify({name:a.download,data:reader.result}));"
            + "reader.readAsDataURL(file)}catch{port.postMessage('{}')}}"
            + "const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){"
            + "if(canSave(this))save(this);else click.call(this)};"
            + "document.addEventListener('click',e=>{const a=e.target.closest('a[download]');"
            + "if(canSave(a)){e.preventDefault();save(a)}},true)})()",
            new ValueCallback<String>() {
                @Override public void onReceiveValue(String ignored) {
                    view.postWebMessage(new WebMessage("hitoiki-download-port", new WebMessagePort[]{ports[1]}),
                            Uri.parse("https://" + APP_HOST));
                }
            });
    }

    private void reply(String id, boolean ok, boolean completed, String error) {
        if (downloadPort == null) return;
        try {
            JSONObject result = new JSONObject();
            result.put("id", id).put("ok", ok).put("completed", completed).put("error", error);
            downloadPort.postMessage(new WebMessage(result.toString()));
        } catch (JSONException | IllegalStateException ignored) { }
    }

    private void handleMedia(String message) {
        if (message == null || message.length() > 6_670_000) return;
        String id = "";
        try {
            JSONObject data = new JSONObject(message);
            String action = data.optString("action");
            if (action.isEmpty()) { saveDownload(message); return; }
            id = data.getString("id");
            if (!id.matches("[0-9]{1,10}")) return;
            String png = data.optString("image");
            byte[] bytes = png.isEmpty() ? null : decodePng(png);
            if (action.equals("share")) {
                String text = data.optString("text");
                if (text.length() > 12000 || (text.isEmpty() && bytes == null)) throw new IOException("Invalid share");
                if (pendingShareId != null) throw new IOException("Share already open");
                shareMedia(id, text, bytes);
            } else if (action.equals("saveImage") && bytes != null) {
                if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    if (pendingPhoto != null) throw new IOException("Busy");
                    pendingPhoto = bytes;
                    pendingPhotoId = id;
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, PHOTO_PERMISSION);
                    return;
                }
                savePhoto(bytes);
                reply(id, true, true, "");
            }
        } catch (IOException | JSONException | RuntimeException error) {
            reply(id, false, false, "mediaFailed");
        }
    }

    private byte[] decodePng(String image) throws IOException {
        final String prefix = "data:image/png;base64,";
        if (!image.startsWith(prefix)) throw new IOException("Invalid image");
        byte[] bytes = Base64.decode(image.substring(prefix.length()), Base64.DEFAULT);
        if (bytes.length < 8 || bytes.length > MAX_DOWNLOAD_BYTES || bytes[0] != (byte) 0x89
                || bytes[1] != 'P' || bytes[2] != 'N' || bytes[3] != 'G') throw new IOException("Invalid image");
        return bytes;
    }

    private void shareMedia(String id, String text, byte[] bytes) throws IOException {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType(bytes == null ? "text/plain" : "image/png");
        if (!text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
        if (bytes != null) {
            File dir = new File(getCacheDir(), "shared-images");
            if (!dir.mkdirs() && !dir.isDirectory()) throw new IOException("Share cache unavailable");
            File[] files = dir.listFiles();
            if (files != null) for (File file : files) {
                if (System.currentTimeMillis() - file.lastModified() > 86400000L) file.delete();
            }
            File file = new File(dir, UUID.randomUUID() + ".png");
            try (OutputStream out = new FileOutputStream(file)) { out.write(bytes); }
            Uri uri = new Uri.Builder().scheme("content").authority(getPackageName() + ".share")
                    .appendPath(file.getName()).build();
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.setClipData(ClipData.newRawUri("ひと息貯金", uri));
        }
        String token = UUID.randomUUID().toString();
        Intent chosen = new Intent(this, ShareProvider.Choice.class);
        chosen.setData(Uri.parse("hitoiki-share:" + token));
        int flags = PendingIntent.FLAG_ONE_SHOT;
        if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
        PendingIntent callback = PendingIntent.getBroadcast(this, 0, chosen, flags);
        try {
            startActivityForResult(Intent.createChooser(intent, null, callback.getIntentSender()), SHARE_CHOOSER);
            pendingShareId = id;
            pendingShareToken = token;
        } catch (RuntimeException error) {
            callback.cancel();
            throw error;
        }
    }

    private void savePhoto(byte[] bytes) throws IOException {
        String name = "Hitoiki-" + UUID.randomUUID() + ".png";
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Hitoiki");
            values.put(MediaStore.Images.Media.IS_PENDING, 1);
            Uri image = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (image == null) throw new IOException("Gallery unavailable");
            try {
                try (OutputStream out = getContentResolver().openOutputStream(image)) {
                    if (out == null) throw new IOException("Gallery unavailable");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (getContentResolver().update(image, values, null, null) != 1) throw new IOException("Gallery update failed");
            } catch (IOException | RuntimeException error) {
                getContentResolver().delete(image, null, null);
                throw error;
            }
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Hitoiki");
            if (!dir.mkdirs() && !dir.isDirectory()) throw new IOException("Gallery unavailable");
            File image = new File(dir, name);
            try (OutputStream out = new FileOutputStream(image)) { out.write(bytes); }
            catch (IOException error) { image.delete(); throw error; }
            MediaScannerConnection.scanFile(this, new String[]{image.getAbsolutePath()}, new String[]{"image/png"}, null);
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != PHOTO_PERMISSION || pendingPhoto == null) return;
        byte[] bytes = pendingPhoto;
        String id = pendingPhotoId;
        pendingPhoto = null;
        pendingPhotoId = null;
        if (results.length == 0 || results[0] != PackageManager.PERMISSION_GRANTED) {
            reply(id, false, false, "photoPermission");
            return;
        }
        try { savePhoto(bytes); reply(id, true, true, ""); }
        catch (IOException | RuntimeException error) { reply(id, false, false, "mediaFailed"); }
    }

    private void saveDownload(String message) {
        if (pendingDownload != null || message == null || message.length() > 6_670_000) return;
        try {
            JSONObject document = new JSONObject(message);
            String name = document.getString("name");
            String data = document.getString("data");
            boolean json = name.matches("hitoiki-[0-9-]+\\.json") && data.startsWith("data:application/json;base64,");
            boolean png = name.equals("hitoiki.png") && data.startsWith("data:image/png;base64,");
            if (!json && !png) return;
            byte[] bytes = Base64.decode(data.substring(data.indexOf(',') + 1), Base64.DEFAULT);
            if (bytes.length > MAX_DOWNLOAD_BYTES) return;
            pendingDownload = bytes;
            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(json ? "application/json" : "image/png").putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(save, SAVE_FILE);
        } catch (JSONException | IllegalArgumentException | ActivityNotFoundException error) {
            pendingDownload = null;
            Toast.makeText(this, "ファイルを保存できませんでした", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean openOutsidePreview(Uri url) {
        if (!"https".equalsIgnoreCase(url.getScheme())) return true;
        if (isAppOrigin(url) && !url.getPath().startsWith("/operator")) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
        catch (ActivityNotFoundException ignored) { }
        return true;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == SHARE_CHOOSER && pendingShareId != null) {
            final String id = pendingShareId, token = pendingShareToken;
            pendingShareId = null;
            pendingShareToken = null;
            web.postDelayed(new Runnable() {
                @Override public void run() {
                    reply(id, true, ShareProvider.Choice.consume(token), "");
                }
            }, 250);
        }
        if (request == PICK_FILE && fileResult != null) {
            fileResult.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileResult = null;
        }
        if (request == SAVE_FILE) {
            byte[] bytes = pendingDownload;
            pendingDownload = null;
            if (result != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            try (OutputStream stream = getContentResolver().openOutputStream(data.getData())) {
                if (stream == null) throw new IOException("No output stream");
                stream.write(bytes);
            } catch (IOException | SecurityException error) {
                Toast.makeText(this, "ファイルを保存できませんでした", Toast.LENGTH_SHORT).show();
            }
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
