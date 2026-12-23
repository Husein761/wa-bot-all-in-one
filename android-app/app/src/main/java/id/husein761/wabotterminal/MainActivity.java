package id.husein761.wabotterminal;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Layar utama APK: Mulai/Stop bot (background via BotService), log terminal
 * bot secara real-time, dan kolom input yang meneruskan baris ke stdin bot
 * (dipakai untuk setup pertama: pilih metode, nomor pairing, menu, dll).
 */
public class MainActivity extends Activity {

    private TextView tvStatus;
    private TextView tvLog;
    private ScrollView scrollLog;
    private EditText etInput;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable runnablePola;
    private String logTerakhir = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 42);
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (16 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);

        TextView judul = new TextView(this);
        judul.setText("🤖 WA Bot Terminal — Android");
        judul.setTextSize(20);
        judul.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(judul);

        tvStatus = new TextView(this);
        tvStatus.setText("Status: …");
        tvStatus.setTextSize(14);
        root.addView(tvStatus);

        LinearLayout barisTombol = new LinearLayout(this);
        barisTombol.setOrientation(LinearLayout.HORIZONTAL);
        Button btnMulai = new Button(this);
        btnMulai.setText("▶ Mulai Bot");
        btnMulai.setOnClickListener(v -> BotService.mulaiDariUi(this));
        Button btnStop = new Button(this);
        btnStop.setText("■ Stop Bot");
        btnStop.setOnClickListener(v -> BotService.berhentiDariUi(this));
        barisTombol.addView(btnMulai, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        barisTombol.addView(btnStop, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        root.addView(barisTombol);

        TextView petunjuk = new TextView(this);
        petunjuk.setText("Setup pertama: tekan Mulai Bot, lalu di log pilih metode "
                + "(kirim 1 = QR / 2 = pairing via kolom bawah). Bot tetap berjalan "
                + "di latar belakang setelah aplikasi ditutup, dan menyala lagi setelah reboot. "
                + "Agar tidak dibunuh baterai agresif, matikan penghemat baterai untuk aplikasi ini (Pengaturan → Baterai). ");
        petunjuk.setTextSize(12);
        root.addView(petunjuk);

        tvLog = new TextView(this);
        tvLog.setTypeface(Typeface.MONOSPACE);
        tvLog.setTextSize(11);
        scrollLog = new ScrollView(this);
        scrollLog.addView(tvLog, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        root.addView(scrollLog, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

        LinearLayout barisInput = new LinearLayout(this);
        barisInput.setOrientation(LinearLayout.HORIZONTAL);
        etInput = new EditText(this);
        etInput.setHint("Ketik perintah/input untuk bot…");
        etInput.setSingleLine(true);
        Button btnKirim = new Button(this);
        btnKirim.setText("Kirim");
        btnKirim.setOnClickListener(v -> {
            String teks = etInput.getText().toString();
            if (!teks.isEmpty()) {
                BotProcess.kirimInput(teks);
                etInput.setText("");
                perbaruiTampilan();
            }
        });
        barisInput.addView(etInput, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        barisInput.addView(btnKirim);
        root.addView(barisInput);

        setContentView(root);

        runnablePola = () -> {
            perbaruiTampilan();
            handler.postDelayed(runnablePola, 800);
        };
    }

    @Override
    protected void onResume() {
        super.onResume();
        perbaruiTampilan();
        handler.post(runnablePola);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(runnablePola);
    }

    private void perbaruiTampilan() {
        boolean jalan = BotProcess.sedangBerjalan();
        tvStatus.setText("Status: " + (jalan ? "🟢 Bot berjalan (background)" : "⚪ Bot berhenti")
                + (BotProcess.diinginkanBerjalan(this) ? " • auto-start setelah reboot: AKTIF" : " • auto-start: nonaktif"));
        String log = BotProcess.teksLog();
        if (!log.equals(logTerakhir)) {
            logTerakhir = log;
            tvLog.setText(log.isEmpty() ? "(log bot akan muncul di sini setelah Mulai Bot ditekan)" : log);
            scrollLog.post(() -> scrollLog.fullScroll(ScrollView.FOCUS_DOWN));
        }
    }
}
