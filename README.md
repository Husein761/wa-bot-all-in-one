# 🤖 WA-Bot All-in-One

Bot WhatsApp serbaguna berbasis Node.js dengan sistem **Multi-Session** dan menu interaktif langsung dari terminal. Mendukung koneksi via WhatsApp Web (QR/Pairing Code) maupun **WhatsApp Official Cloud API**, serta dilengkapi berbagai fitur otomatisasi untuk kebutuhan pribadi, grup, hingga bisnis.

---

## ✨ Daftar Fitur Utama

* **🧠 Artificial Intelligence (AI):** Tanya jawab cerdas (`.ai`), pembuat gambar dari teks (`.imagine`), dan transkrip *voice note* ke teks (`.transcribe`).
* **📥 Media Downloader:** Unduh video TikTok tanpa *watermark* (`.tt`), Instagram Reels/Post (`.ig`), serta video & musik YouTube (`.ytmp4` / `.ytmp3`).
* **🎨 Sticker & Editor:** Ubah foto, GIF, atau video pendek menjadi stiker WhatsApp (`.s`), hapus latar belakang foto (`.nobg`), dan ubah stiker menjadi gambar (`.toimg`).
* **🛡️ Manajemen Grup:** Pesan sambutan otomatis (`.welcome`), blokir tautan promosi (`.antilink`), *tag* semua anggota (`.hidetag`), serta kelola anggota grup (`.kick` / `.promote`).
* **🎮 Mini Games & Utilitas:** Kuis interaktif (`.tebakgambar`, `.family100`), cek jadwal sholat (`.jadwalsholat`), kalkulator, dan informasi cuaca terkini.

---

## 📋 Persiapan Awal

Pastikan perangkat yang kamu gunakan sudah memenuhi syarat berikut sebelum memulai:
* Koneksi internet yang stabil.
* Ruang penyimpanan kosong minimal **500 MB** untuk mengunduh *package* dan file sesi.
* Nomor WhatsApp aktif (atau akun **Meta for Developers** jika memilih metode WhatsApp API).

---

## 🚀 Panduan Instalasi

Pilih panduan instalasi sesuai dengan perangkat yang kamu gunakan (**Linux/VPS** atau **HP Android/Termux**).

### Opsi A: Pengguna Ubuntu / Debian / VPS
Buka terminal server kamu, lalu salin dan jalankan perintah berikut untuk memasang komponen utama (Node.js, Git, dan FFmpeg):

```bash
sudo apt update && sudo apt install -y nodejs npm git ffmpeg
```

### Opsi B: Pengguna Android (Termux)
Buka aplikasi **Termux**, lalu jalankan perintah berikut untuk memperbarui sistem dan memasang komponen yang dibutuhkan:

```bash
pkg update && pkg upgrade -y && pkg install -y nodejs git ffmpeg
```

---

## 📥 Unduh Script & Pasang Dependensi

Setelah komponen utama terpasang, lanjutkan dengan mengunduh *source code* bot dan memasang *library* pendukungnya:

1. **Clone (unduh) repository bot:**
   ```bash
   git clone https://github.com/Husein761/wa-bot-all-in-one.git
   ```

2. **Masuk ke dalam folder proyek:**
   ```bash
   cd wa-bot-all-in-one
   ```

3. **Install seluruh package yang dibutuhkan:**
   ```bash
   npm install
   ```
   > **Catatan:** Tunggu hingga proses pengunduhan selesai dan muncul kembali baris perintah terminal. Jika terjadi *error* di Termux, coba jalankan `npm install --no-bin-links`.

---

## ▶️ Cara Menjalankan & Login Bot

Jalankan script utama bot menggunakan perintah:

```bash
node terminal.js
```

Setelah script berjalan, ikuti **3 langkah mudah** berikut untuk menautkan akun WhatsApp kamu:

### 1. Buat Profil Sesi
Ketik nama profil sesi baru (bebas tanpa spasi, contoh: `akun_utama`), lalu tekan **Enter**.

### 2. Pilih Metode Tautan Perangkat
Pilih salah satu dari **3 metode** berikut untuk menghubungkan bot ke WhatsApp:

* **Ketik `1` — Scan QR Code (WhatsApp Web)**
  1. Kode QR akan muncul langsung di layar terminal.
  2. Buka **WhatsApp** di HP > **Perangkat Tertaut** > **Tautkan Perangkat**, lalu pindai kode QR tersebut.

* **Ketik `2` — Pairing Code / Nomor HP (WhatsApp Web)**
  1. Masukkan nomor WhatsApp bot diawali dengan kode negara `62` (contoh: `6281234567890`), lalu tekan **Enter**.
  2. Terminal akan memunculkan **8 digit kode unik**.
  3. Buka **WhatsApp** di HP > **Perangkat Tertaut** > **Tautkan Perangkat** > pilih **Tautkan dengan nomor telepon saja**, lalu masukkan 8 digit kode tersebut.

* **Ketik `3` — WhatsApp Cloud API (Official Meta API)**
  *(Cocok untuk kebutuhan bisnis/skala besar agar lebih stabil dan anti-banned)*
  1. Masukkan **Access Token** (Permanent/Temporary Token dari dashboard Meta for Developers).
  2. Masukkan **Phone Number ID** dan **WhatsApp Business Account ID (WABA ID)**.
  3. Masukkan **Verify Token** (jika menggunakan Webhook untuk menerima pesan masuk), lalu tekan **Enter**.

### 3. Bot Siap Digunakan! 🎉
* Setelah berhasil terhubung, status di terminal akan berubah menjadi **`ONLINE ✅`**.
* Seluruh menu dan fitur (**Opsi 1 sampai Opsi 5**) kini sudah aktif dan siap digunakan.
* **Auto-Login:** Data sesi dan kredensial tersimpan otomatis di folder proyek. Pada pemakaian berikutnya, kamu tidak perlu melakukan login atau input ulang—cukup jalankan `node terminal.js` dan pilih profil sesi yang sudah dibuat.

---

## 💡 Tips Tambahan
* **Menghentikan Bot:** Tekan tombol `Ctrl + C` pada keyboard (atau tombol `CTRL` + `C` di Termux) untuk mematikan bot dengan aman.
* **Menghapus / Ganti Sesi:** Jika ingin mengganti nomor atau kredensial API, cukup hapus folder sesi yang bernama sesuai profilmu (misalnya folder `akun_utama`), lalu jalankan ulang `node terminal.js`.
* **Cara Mendapatkan Kredensial WhatsApp API:** Daftar gratis di [Meta for Developers](https://facebook.com), buat aplikasi baru bertipe **Business**, lalu tambahkan produk **WhatsApp** untuk menyalin *Phone Number ID* dan *Access Token*.
