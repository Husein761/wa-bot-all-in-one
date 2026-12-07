package id.husein761.wabotterminal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

/**
 * Foreground Service yang menjalankan bot Node.js di latar belakang.
 * - startForeground dengan notifikasi persisten (syarat Android 12+).
 * - PARTIAL_WAKE_LOCK agar proses tidak dibekukan CPU saat layar mati.
 * - START_STICKY: sistem boleh memulai ulang service setelah di-kill;
 *   onStartCommand dengan intent null hanya meneruskan bila user memang
 *   terakhir menekan Mulai (preferensi diinginkanBerjalan).
 */
public class BotService extends Service {

    private static final String TAG = "WaBotService";
    private static final String CHANNEL_ID = "wa_bot_terminal";
    private static final int NOTIF_ID = 1;
    public static final String ACTION_START = "id.husein761.wabotterminal.START";
    public static final String ACTION_STOP = "id.husein761.wabotterminal.STOP";

    private PowerManager.WakeLock wakeLock;

    public static void mulaiDariUi(Context ctx) {
        BotProcess.setDiinginkan(ctx, true);
        Intent intent = new Intent(ctx, BotService.class).setAction(ACTION_START);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(intent);
        else ctx.startService(intent);
    }

    public static void mulaiDariBoot(Context ctx) {
        Intent intent = new Intent(ctx, BotService.class).setAction(ACTION_START);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(intent);
        else ctx.startService(intent);
    }

    public static void berhentiDariUi(Context ctx) {
        BotProcess.setDiinginkan(ctx, false);
        ctx.stopService(new Intent(ctx, BotService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        buatChannelNotifikasi();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "WA Bot Terminal::BotLock");
        wakeLock.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String aksi = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(aksi)) {
            BotProcess.setDiinginkan(this, false);
            stopSelf();
            return START_NOT_STICKY;
        }
        boolean dimintaUser = intent != null || BotProcess.diinginkanBerjalan(this);
        if (!dimintaUser && !BotProcess.sedangBerjalan()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        BotProcess.setDiinginkan(this, true);
        mulaiForeground();
        if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();

        new Thread(() -> {
            try {
                BotProcess.mulai(getApplicationContext());
            } catch (Exception e) {
                Log.e(TAG, "Gagal memulai bot: " + e.getMessage(), e);
                BotProcess.tambahLog("[APK] ERROR memulai bot: " + e.getMessage());
            }
        }, "wa-bot-starter").start();

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        BotProcess.berhenti();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void buatChannelNotifikasi() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "WA Bot Terminal", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Notifikasi bahwa bot WhatsApp berjalan di latar belakang");
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
    }

    private void mulaiForeground() {
        Intent bukaUi = new Intent(this, MainActivity.class);
        PendingIntent piBuka = PendingIntent.getActivity(this, 0, bukaUi,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent intentStop = new Intent(this, BotService.class).setAction(ACTION_STOP);
        PendingIntent piStop = PendingIntent.getService(this, 1, intentStop,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder builder = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        Notification notif = builder
                .setContentTitle("WA Bot Terminal berjalan")
                .setContentText("Bot WhatsApp aktif di latar belakang. Ketuk untuk membuka, atau Stop untuk berhenti.")
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentIntent(piBuka)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(R.drawable.ic_launcher, "STOP BOT", piStop).build())
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, notif);
        }
    }
}
