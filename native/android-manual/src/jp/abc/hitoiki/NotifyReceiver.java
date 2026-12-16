package jp.abc.hitoiki;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/**
 * 指定時刻通知（Bridge.notifyAt）の発火先。
 * AlarmManager から起動され、即時通知と同じチャンネル・アイコンで通知を表示する。
 * 端末再起動後の再予約は行わない（アプリ起動時に JS 側が再予約する）。
 */
public final class NotifyReceiver extends BroadcastReceiver {
    static final String ACTION = "jp.abc.hitoiki.action.NOTIFY";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_BODY = "body";
    static final String EXTRA_ID = "id";

    private static final String CHANNEL_ID = "hitoiki";

    /** 表示済み通知の記録先（Bridge.notifySent が読み取る）。 */
    static final String SENT_PREFS = "hitoiki.notif.sent";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        int id = intent.getIntExtra(EXTRA_ID, 0);
        // 発火した予約は登録簿から外す（Bridge.notifyPending の確認対象から除く）。
        context.getSharedPreferences(Bridge.PENDING_PREFS, Context.MODE_PRIVATE)
                .edit().remove("id_" + id).apply();
        show(context, title, body, id);
    }

    /** Bridge.notify()/notifyWithId() と共通の通知表示（同じチャンネル・アイコン）。表示できた場合のみ true。 */
    static boolean show(Context context, String title, String body, int id) {
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "ひと息貯金", NotificationManager.IMPORTANCE_DEFAULT);
            manager.createNotificationChannel(channel);
        }
        int icon = context.getResources().getIdentifier("ic_launcher", "mipmap", context.getPackageName());
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                context, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);
        Notification notification = builder
                .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_dialog_info)
                .setContentTitle(title != null ? title : "")
                .setContentText(body != null ? body : "")
                .setStyle(new Notification.BigTextStyle().bigText(body != null ? body : ""))
                .setContentIntent(contentIntent)
                .setAutoCancel(true)
                .build();
        try {
            manager.notify(id, notification);
        } catch (Exception e) {
            return false;
        }
        // Record the delivery so the JS side can sync on next launch and
        // never re-announce an award the OS already notified.
        context.getSharedPreferences(SENT_PREFS, Context.MODE_PRIVATE)
                .edit().putLong("id_" + id, System.currentTimeMillis()).apply();
        return true;
    }
}
