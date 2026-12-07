package id.husein761.wabotterminal;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.util.Log;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

/**
 * Pengelola proses bot: mengekstrak berkas bot dari assets ke filesDir,
 * menjalankan binary Node.js (libwa_node.so di nativeLibraryDir) sebagai
 * proses anak, mengalirkan stdin/stdout ke log in-memory untuk UI.
 * stdin proses DITAHAN tetap terbuka (tidak pernah di-EOF) karena menu
 * terminal.js memblokir di prompt — itulah yang membuatnya bisa menunggu
 * di latar belakang sambil tetap terhubung ke WhatsApp.
 */
public final class BotProcess {

    private static final String TAG = "WaBotProcess";
    private static final String PREFS = "wa_bot_apk";
    private static final String KEY_DESIRED = "desired_running";
    private static final int MAX_BARIS_LOG = 400;

    private static Process proses;
    private static BufferedWriter stdinWriter;
    private static Thread threadPembaca;
    private static final Deque<String> LOG = new ArrayDeque<>();

    private BotProcess() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean diinginkanBerjalan(Context ctx) {
        return prefs(ctx).getBoolean(KEY_DESIRED, false);
    }

    public static void setDiinginkan(Context ctx, boolean nilai) {
        prefs(ctx).edit().putBoolean(KEY_DESIRED, nilai).apply();
    }

    public static synchronized boolean sedangBerjalan() {
        return proses != null && proses.isAlive();
    }

    static synchronized void tambahLog(String baris) {
        LOG.addLast(baris);
        while (LOG.size() > MAX_BARIS_LOG) LOG.removeFirst();
    }

    public static synchronized String teksLog() {
        StringBuilder sb = new StringBuilder();
        for (String baris : LOG) sb.append(baris).append('\n');
        return sb.toString();
    }

    public static synchronized void kirimInput(String baris) {
        if (stdinWriter == null) {
            tambahLog("[APK] Bot belum berjalan — tekan Mulai Bot dulu.");
            return;
        }
        try {
            stdinWriter.write(baris);
            stdinWriter.newLine();
            stdinWriter.flush();
            tambahLog("> " + baris);
        } catch (IOException e) {
            tambahLog("[APK] Gagal mengirim input: " + e.getMessage());
        }
    }

    private static String bacaAssetTeks(Context ctx, String path) {
        try (InputStream in = ctx.getAssets().open(path);
             BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String baris;
            while ((baris = r.readLine()) != null) sb.append(baris).append('\n');
            return sb.toString().trim();
        } catch (IOException e) {
            return "";
        }
    }

    private static void salinRekursif(Context ctx, String asetPath, File tujuan,
                                        List<String> dilewatiBilaAda) throws IOException {
        AssetManager am = ctx.getAssets();
        String[] anak = am.list(asetPath);
        if (anak == null || anak.length == 0) {
            // Berkas daun
            if (!tujuan.getParentFile().exists()) tujuan.getParentFile().mkdirs();
            try (InputStream in = am.open(asetPath);
                 FileOutputStream out = new FileOutputStream(tujuan)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            }
            return;
        }
        if (!tujuan.exists()) tujuan.mkdirs();
        for (String nama : anak) {
            String pathAnak = asetPath.isEmpty() ? nama : asetPath + "/" + nama;
            File fileTujuan = new File(tujuan, nama);
            String relatif = pathAnak.substring("bot/".length());
            boolean folderDilindungi = relatif.equals("backup") || relatif.equals("temp")
                    || relatif.equals("hasil_video") || relatif.equals("hasil_adb");
            if (folderDilindungi && fileTujuan.exists()) continue;
            if (relatif.equals("groups_config.json") && fileTujuan.exists()) continue;
            salinRekursif(ctx, pathAnak, fileTujuan, dilewatiBilaAda);
        }
    }

    /** Ekstrak assets/bot ke filesDir/bot bila versi berubah. groups_config.json & folder hasil TIDAK ditimpa. */
    public static File siapkanFolderBot(Context ctx) throws IOException {
        File botDir = new File(ctx.getFilesDir(), "bot");
        String versiAset = bacaAssetTeks(ctx, "bot/VERSI_APK.txt");
        File marker = new File(botDir, ".versi-apk");
        String versiTersimpan = "";
        if (marker.exists()) {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(
                    new java.io.FileInputStream(marker), StandardCharsets.UTF_8))) {
                versiTersimpan = r.readLine();
                if (versiTersimpan == null) versiTersimpan = "";
            } catch (IOException ignored) {}
        }
        versiTersimpan = versiTersimpan.trim();
        if (!versiAset.equals(versiTersimpan)) {
            Log.i(TAG, "Mengekstrak bot versi " + versiAset + " (tersimpan: '" + versiTersimpan + "')");
            salinRekursif(ctx, "bot", botDir, new ArrayList<>());
            try (FileOutputStream out = new FileOutputStream(marker)) {
                out.write(versiAset.getBytes(StandardCharsets.UTF_8));
            }
        }
        return botDir;
    }

    public static synchronized boolean mulai(Context ctx) throws Exception {
        if (sedangBerjalan()) return true;
        File botDir = siapkanFolderBot(ctx);
        File binaryNode = new File(ctx.getApplicationInfo().nativeLibraryDir, "libwa_node.so");
        if (!binaryNode.exists()) {
            throw new IOException("Binary Node.js (libwa_node.so) tidak ditemukan di APK — build ulang dengan scripts/buat-apk.sh.");
        }
        tambahLog("[APK] Memulai bot… (node: " + binaryNode.getAbsolutePath() + ")");

        ProcessBuilder pb = new ProcessBuilder(binaryNode.getAbsolutePath(), "terminal.js")
                .directory(botDir)
                .redirectErrorStream(true);
        pb.environment().put("HOME", ctx.getFilesDir().getAbsolutePath());
        pb.environment().put("WA_BOT_HEADLESS", "1");
        pb.environment().put("WA_BOT_AKUN", "akun_utama");
        pb.environment().put("NODE_ENV", "production");
        pb.environment().put("TERM", "dumb");

        proses = pb.start();
        stdinWriter = new BufferedWriter(new OutputStreamWriter(proses.getOutputStream(), StandardCharsets.UTF_8));

        final Process p = proses;
        threadPembaca = new Thread(() -> {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                String baris;
                while ((baris = r.readLine()) != null) {
                    synchronized (BotProcess.class) { tambahLog(baris); }
                }
            } catch (IOException ignored) {
            } finally {
                synchronized (BotProcess.class) {
                    tambahLog("[APK] Proses bot berhenti.");
                    if (proses == p) { proses = null; stdinWriter = null; }
                }
            }
        }, "wa-bot-log-reader");
        threadPembaca.setDaemon(true);
        threadPembaca.start();
        return true;
    }

    public static synchronized void berhenti() {
        try {
            if (stdinWriter != null) stdinWriter.close();
        } catch (IOException ignored) {}
        stdinWriter = null;
        if (proses != null) {
            proses.destroy();
            try {
                if (!proses.waitFor(3, java.util.concurrent.TimeUnit.SECONDS)) proses.destroyForcibly();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                proses.destroyForcibly();
            }
            proses = null;
        }
        tambahLog("[APK] Bot dihentikan.");
    }
}
