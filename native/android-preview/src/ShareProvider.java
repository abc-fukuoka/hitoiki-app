package site.hitoiki.devicepreview;

import android.content.ContentProvider;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public final class ShareProvider extends ContentProvider {
    public static final class Choice extends BroadcastReceiver {
        private static String selected;
        @Override public void onReceive(Context context, Intent intent) {
            Uri data = intent.getData();
            if (data != null && intent.hasExtra(Intent.EXTRA_CHOSEN_COMPONENT)) selected = data.getSchemeSpecificPart();
        }
        static boolean consume(String token) {
            if (!token.equals(selected)) return false;
            selected = null;
            return true;
        }
    }

    @Override public boolean onCreate() { return true; }

    private File file(Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (uri.getPathSegments().size() != 1 || name == null || !name.matches("[0-9a-f-]{36}\\.png"))
            throw new FileNotFoundException();
        File file = new File(new File(getContext().getCacheDir(), "shared-images"), name);
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri, String[] projection, String where, String[] args, String sort) {
        String[] columns = projection != null ? projection : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor result = new MatrixCursor(columns);
        try {
            File file = file(uri);
            Object[] values = new Object[columns.length];
            for (int index = 0; index < columns.length; index++) {
                if (OpenableColumns.DISPLAY_NAME.equals(columns[index])) values[index] = "Hitoiki.png";
                if (OpenableColumns.SIZE.equals(columns[index])) values[index] = file.length();
            }
            result.addRow(values);
        } catch (FileNotFoundException ignored) { }
        return result;
    }
    @Override public String getType(Uri uri) { return "image/png"; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
}
