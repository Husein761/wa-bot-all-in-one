package id.husein761.wabotterminal;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Menyalakan bot otomatis setelah HP reboot — hanya bila user terakhir
 * menekan Mulai Bot di aplikasi (preferensi diinginkanBerjalan = true).
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String aksi = intent != null ? intent.getAction() : null;
        if (!Intent.ACTION_BOOT_COMPLETED.equals(aksi) && !"android.intent.action.QUICKBOOT_POWERON".equals(aksi)) {
            return;
        }
        if (BotProcess.diinginkanBerjalan(context) && !BotProcess.sedangBerjalan()) {
            BotService.mulaiDariBoot(context);
        }
    }
}
