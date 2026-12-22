package jp.abc.hitoiki;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "HitoikiInvite")
public class HitoikiInvitePlugin extends Plugin {
    private static final String ALIAS = "hitoiki.invite.preimage.v1";
    private static final String FIELD = "encryptedCode";
    private static final int MAX = 262144;
    private static final String URL_BASE = "https://abc-fukuoka.github.io/invite-codes.json";
    private final ExecutorService network = Executors.newSingleThreadExecutor();

    private SharedPreferences prefs() { return getContext().getSharedPreferences("hitoiki.invite.secure.v1", Context.MODE_PRIVATE); }
    private SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        if (!create) throw new SecurityException("missing key");
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }
    private boolean valid(String code) { return code != null && code.matches("MUSE-[A-F0-9]{32}"); }
    @PluginMethod
    public synchronized void loadCode(PluginCall call) {
        try {
            String encrypted = prefs().getString(FIELD, null), code = "";
            if (encrypted != null) {
                byte[] data = Base64.decode(encrypted, Base64.NO_WRAP);
                if (data.length != 12 + 37 + 16) throw new SecurityException("invalid length");
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, data, 0, 12));
                code = new String(c.doFinal(data, 12, data.length - 12), StandardCharsets.UTF_8);
                if (!valid(code)) throw new SecurityException("invalid code");
            }
            JSObject result = new JSObject(); result.put("code", code); call.resolve(result);
        } catch (Exception e) { call.reject("secure storage unavailable"); }
    }
    @PluginMethod
    public synchronized void storeCode(PluginCall call) {
        try {
            String code = call.getString("code");
            if (!valid(code)) throw new SecurityException("invalid code");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] iv = c.getIV(), encrypted = c.doFinal(code.getBytes(StandardCharsets.UTF_8));
            if (iv.length != 12) throw new SecurityException("invalid IV");
            byte[] data = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, data, 0, iv.length);
            System.arraycopy(encrypted, 0, data, iv.length, encrypted.length);
            if (!prefs().edit().putString(FIELD, Base64.encodeToString(data, Base64.NO_WRAP)).commit()) throw new SecurityException("write failed");
            JSObject result = new JSObject(); result.put("ok", true); call.resolve(result);
        } catch (Exception e) { call.reject("secure storage unavailable"); }
    }
    @PluginMethod
    public synchronized void clearCode(PluginCall call) {
        try {
            if (!prefs().edit().remove(FIELD).commit()) throw new SecurityException("delete failed");
            // Deleting the key prevents an old encrypted file from being replayed.
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null); ks.deleteEntry(ALIAS);
            JSObject result = new JSObject(); result.put("ok", true); call.resolve(result);
        } catch (Exception e) { call.reject("secure storage unavailable"); }
    }
    @Override
    protected void handleOnDestroy() {
        network.shutdownNow();
        super.handleOnDestroy();
    }
    @PluginMethod
    public void readRegistry(PluginCall call) {
        network.execute(() -> {
            HttpsURLConnection conn = null;
            try {
                long started = SystemClock.elapsedRealtime();
                conn = (HttpsURLConnection) new URL(URL_BASE + "?v=" + UUID.randomUUID()).openConnection();
                conn.setInstanceFollowRedirects(false); conn.setUseCaches(false);
                conn.setConnectTimeout(3500); conn.setReadTimeout(3500);
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0");
                conn.setRequestProperty("Accept", "application/json");
                if (conn.getResponseCode() != 200) throw new SecurityException("registry unavailable");
                long serverDate = conn.getDate();
                String age = conn.getHeaderField("Age");
                if (serverDate <= 0 || (age != null && Long.parseLong(age) > 0)) throw new SecurityException("stale registry");
                if (conn.getContentLength() > MAX) throw new SecurityException("registry too large");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                try (InputStream in = conn.getInputStream()) {
                    byte[] buf = new byte[4096]; int n;
                    while ((n = in.read(buf)) != -1) {
                        if (out.size() + n > MAX || SystemClock.elapsedRealtime() - started > 8000) throw new SecurityException("registry too large or slow");
                        out.write(buf, 0, n);
                    }
                }
                // HTTP Date is second-resolution. Add elapsed time and one second,
                // so the local wall clock is never used to extend a deadline.
                long elapsed = SystemClock.elapsedRealtime() - started;
                if (elapsed > 8000) throw new SecurityException("slow registry");
                JSObject result = new JSObject();
                result.put("json", new String(out.toByteArray(), StandardCharsets.UTF_8));
                result.put("serverTime", serverDate + elapsed + 1000);
                call.resolve(result);
            } catch (Exception e) { call.reject("registry unavailable"); }
            finally { if (conn != null) conn.disconnect(); }
        });
    }
}
