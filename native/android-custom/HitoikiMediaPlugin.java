package jp.abc.hitoiki;

import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "HitoikiMedia")
public class HitoikiMediaPlugin extends Plugin {
    private static final String PREFIX = "data:image/png;base64,";
    private static final int MAX_BYTES = 5_242_880;

    private byte[] decodeImage(String value) {
        if (value == null || !value.startsWith(PREFIX)) return null;
        try {
            byte[] bytes = Base64.decode(value.substring(PREFIX.length()), Base64.DEFAULT);
            return bytes.length <= MAX_BYTES ? bytes : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text");
        String image = call.getString("image");
        byte[] bytes = decodeImage(image);
        if (image != null && !image.isEmpty() && bytes == null) {
            call.reject("Invalid image");
            return;
        }
        if ((text == null || text.isEmpty()) && bytes == null) {
            call.reject("Nothing to share");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(bytes != null ? "image/png" : "text/plain");
            if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
            if (bytes != null) {
                File dir = new File(getContext().getCacheDir(), "shared-images");
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, "hitoiki-" + System.currentTimeMillis() + ".png");
                try (OutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                intent.putExtra(Intent.EXTRA_STREAM, uri);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            Intent chooser = Intent.createChooser(intent, null);
            getActivity().startActivity(chooser);
            JSObject result = new JSObject();
            result.put("completed", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Share sheet unavailable");
        }
    }

    @PluginMethod
    public void saveImage(PluginCall call) {
        byte[] bytes = decodeImage(call.getString("image"));
        if (bytes == null) {
            call.reject("Invalid image");
            return;
        }
        try {
            String name = "hitoiki-" + System.currentTimeMillis() + ".png";
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Hitoiki");
            }
            Uri uri = getContext().getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                call.reject("photoPermission");
                return;
            }
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri)) {
                if (out == null) {
                    call.reject("photoPermission");
                    return;
                }
                out.write(bytes);
            }
            call.resolve();
        } catch (SecurityException e) {
            call.reject("photoPermission");
        } catch (Exception e) {
            call.reject("Image unavailable");
        }
    }
}
