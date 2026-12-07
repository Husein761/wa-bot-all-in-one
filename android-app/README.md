# 📱 WA Bot Terminal — Android APK (Background Service)

APK ini menjalankan **bot yang sama** (Node.js + Baileys) di dalam HP,
berjalan di latar belakang lewat **Foreground Service** — bukan Termux,
bukan server VPS.

## Cara build

```bash
# Butuh: JDK 17+, Node.js+npm, curl/unzip, internet saat pertama kali
bash scripts/buat-apk.sh
adb install -r dist/wa-bot-terminal.apk   # atau salin .apk ke HP & install manual
```

> ⚠️ **Aturan wajib:** setiap tools bot di-update, APK ini **wajib ikut di-update**
> (bump `versionCode`/`versionName` di `app/build.gradle` mengikuti `package.json`,
> build ulang dengan script ini, lalu upload rilis baru). APK yang tertinggal
> versinya = bot di HP menjalankan kode lama.

Script otomatis: memasang Android SDK bila belum ada, mengunduh binary
Node.js ARM64 yang **dipin versi + SHA-256** (`lanyi233/node-android-build`,
Node 24.22.1), men-stage `node_modules` produksi ke APK, lalu
`gradle assembleDebug`. Hasil: `dist/wa-bot-terminal.apk` (±136 MB, universal multi-ABI,
debug-signed — langsung bisa diinstall, bukan untuk Play Store).

## Arsitektur

| Komponen | Fungsi |
|---|---|
| `MainActivity.java` | Layar Mulai/Stop, log terminal real-time, kolom input ke stdin bot |
| `BotService.java` | Foreground Service (`dataSync`) + notifikasi persisten + WakeLock + START_STICKY |
| `BotProcess.java` | Ekstrak assets bot ke `filesDir/bot`, jalankan `libwa_node.so terminal.js`, teruskan stdin/stdout |
| `BootReceiver.java` | Nyalakan bot lagi setelah reboot (bila terakhir ditekan Mulai) |

Binary Node dibundel sebagai `lib/arm64-v8a/libwa_node.so` dan dieksekusi
dari `nativeLibraryDir`. Sesi WA tersimpan di folder internal aplikasi
(`WA_BOT_AKUN=akun_utama`, `HOME=filesDir`) sehingga persisten antar-update;
saat APK diperbarui, `groups_config.json` & folder hasil **tidak** ditimpa.

## Pemakaian pertama

1. Buka aplikasi → **Mulai Bot**.
2. Di log akan muncul menu opsi tanpa WhatsApp (perangkat belum terhubung). Kirim lewat kolom input di bawah: `6` lalu `4` untuk menghubungkan perangkat, lalu:
   - `1` → QR code tampil di log (scan pakai WhatsApp di HP lain), atau
   - `2` → lalu kirim nomor bot (awalan 62) untuk pairing code 8 digit.
   - Setelah terhubung (ONLINE), semua opsi menu terbuka otomatis.
   - Headless env juga didukung botnya: `WA_BOT_AKUN`, `WA_BOT_METODE=1|2` (langsung menyambung di latar belakang tanpa langkah `6`→`4` di atas), `WA_BOT_PAIRING_NUMBER`.
3. Setelah terhubung, tutup aplikasi — bot tetap jalan (notifikasi "WA Bot Terminal berjalan").
   Stop dari tombol notifikasi / tombol Stop di aplikasi.

## Batasan v1 (jujur)

- **Universal multi-ABI** (arm64-v8a + armeabi-v7a + x86_64, Android 7.0/API 24+) — satu file APK untuk semua perangkat, install cukup ketuk dari file manager tanpa ADB.
- **ffmpeg & yt-dlp tidak dibundel**: fitur yang butuh ffmpeg (stiker dinamis,
  video lirik, meme/removebg/efek audio) dan downloader `!tt/!ig/!yt` akan
  membalas pesan "belum terinstall" di dalam bot — fitur teks (grup, games,
  AFK/remind, Jarvis, broadcast, AI bila API key di `.env`) tetap berjalan.
  Menambah ffmpeg Android (mis. ffmpeg-kit) adalah pekerjaan lanjutan berikut.
- Ketahanan baterai tergantung ROM: di banyak HP (Xiaomi/Oppo/Vivo/dll) akun
  harus **dikecualikan dari penghemat baterai** (Pengaturan → Baterai →
  aplikasi ini → Jangan batasi) dan diizinkan autostart, kalau tidak ROM
  akan membunuh service di latar belakang.
- APK debug-signed: update antar-build dengan signing key berbeda harus
  uninstall dulu (atau build selalu pada mesin yang sama).
- Belum diuji di perangkat fisik dari lingkungan build ini — verifikasi
  di HP target disarankan (install, login QR/pairing, matikan layar,
  reboot HP).
