<div align="center">

# 🤖 WhatsApp All-in-One Bot (Terminal CLI)

**Bot WhatsApp multifungsi berbasis Node.js (Baileys) dengan tampilan Terminal Interaktif (CLI), dukungan Multi-Akun, Anti-Banned Engine, Stiker Bersuara, dan Manajemen Grup Custom tanpa database MySQL.**

![Node.js](https://shields.io)
![WhatsApp](https://shields.io)
![Storage](https://shields.io)

</div>

---

## ✨ Fitur Utama

1. **👥 Multi-Akun & Login Fleksibel**
   * Mendukung **Pairing Code (Nomor HP)** dan **Scan QR Code**.
   * Kelola banyak akun WhatsApp sekaligus dan berpindah antar-akun tanpa perlu *logout*.
   * Sesi tersimpan terpisah di luar direktori proyek (`~/wa-sesi-pribadi`) sehingga aman dari kebocoran saat *push* ke GitHub.

2. **📨 Opsi 1 — Kirim Pesan Berantai (Anti-Banned)**
   * Pengiriman pesan satu per satu (*serialized queue*) dengan jeda acak (*jitter delay*) dan simulasi mengetik (*composing*) untuk meminimalkan risiko pemblokiran.

3. **🎨 Opsi 2 — Pembuat Stiker & Stiker Bersuara**
   * **`!s`** — Mengubah gambar/foto menjadi stiker statis WebP.
   * **`!a`** — Mengubah video (maksimal 25 detik) menjadi **stiker animasi + pesan suara (VN/PTT)** secara otomatis.

4. **🛡️ Opsi 3 — Manajemen & Moderasi Grup Custom (Per-Grup)**
   * Pengaturan mandiri untuk setiap grup yang tersimpan otomatis dalam file JSON lokal (`groups_config.json`):
     * **Strict Anti-Link**, **Anti-Forward**, dan **Anti-Virtex / Bug Text**.
     * **Filter Kata Terlarang** (*custom badwords*).
     * **Sistem Peringatan (Warn) hingga Auto-Kick**.
     * **Welcome & Leave Message** otomatis dengan variabel `{user}` dan `{group}`.

---

## 📋 Persyaratan Sistem

Sebelum memulai instalasi, pastikan perangkat Anda sudah terpasang:
* **Node.js** versi `18.0.0` atau lebih baru
* **Git**
* **FFmpeg** *(wajib untuk fitur pembuat stiker & ekstraksi audio)*

---

## 🚀 Cara Penginstalan

### 1. Instal Paket Pendukung (OS)

* **Ubuntu / Debian / Cloud Shell:**
  ```bash
  sudo apt update && sudo apt install -y nodejs npm git ffmpeg
  ```

* **Termux (Android):**
  ```bash
  pkg update && pkg upgrade -y && pkg install -y nodejs git ffmpeg
  ```

### 2. Unduh Repositori & Pasang Dependensi

```bash
git clone https://github.com
cd wa-bot-all-in-one
npm install
```

---

## ⚙️ Cara Pemasangan & Menjalankan

### 1. Jalankan Program Utama
```bash
node terminal.js
```

### 2. Tautkan Akun WhatsApp
1. Masukkan nama profil sesi saat pertama kali dijalankan (contoh: `akun_utama`).
2. Pilih metode login yang diinginkan:
   * **`[1]` Scan QR Code** — Pindai kode QR yang muncul di layar terminal.
   * **`[2]` Pairing Code** — Masukkan nomor WhatsApp dengan awalan `62` (contoh: `6281234567890`), lalu masukkan 8 digit kode ke menu **WhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon saja**.
3. Setelah terhubung (`ONLINE ✅`), sesi otomatis tersimpan dan login tidak akan diminta ulang pada pemakaian berikutnya.

---

## 📖 Daftar Perintah Chat WhatsApp

### 🎨 Perintah Stiker (Chat Pribadi & Grup)

| Perintah | Fungsi |
| :--- | :--- |
| **`!s`** | Kirim atau balas gambar untuk membuat stiker biasa. |
| **`!a`** | Kirim atau balas video (maks. 25 detik) untuk membuat stiker bersuara. |

### 🛡️ Perintah Moderasi Grup (Khusus Admin Grup)

| Perintah | Fungsi |
| :--- | :--- |
| **`!antilink on/off`** | Mengaktifkan atau mematikan blokir tautan/link. |
| **`!antiforward on/off`** | Mengaktifkan atau mematikan blokir pesan terusan. |
| **`!antivirtex on/off`** | Mengaktifkan atau mematikan filter teks panjang/bug. |
| **`!setwarn <angka>`** | Mengatur batas maksimal peringatan sebelum *auto-kick* (contoh: `!setwarn 3`). |
| **`!addbadword <kata>`** | Menambahkan kata terlarang khusus grup tersebut. |
| **`!setwelcome <teks>`** | Mengatur pesan sambutan anggota baru (`{user}`, `{group}`). |
| **`!setleave <teks>`** | Mengatur pesan anggota keluar (`{user}`, `{group}`). |
| **`!kick @user`** | Mengeluarkan anggota grup secara langsung. |
| **`!infogrup`** | Menampilkan status pengaturan grup saat ini. |

---

## 📂 Struktur Proyek

```text
wa-bot-all-in-one/
├── sessions/          # Direktori referensi sesi
├── terminal.js        # Antarmuka CLI utama & pengelola multi-akun
├── opsi1_pesan.js     # Modul pengiriman pesan aman (anti-banned)
├── opsi2_stiker.js    # Modul konversi stiker & audio FFmpeg
├── opsi3_grup.js      # Modul moderasi & pengaturan grup (JSON)
├── package.json       # Daftar dependensi Node.js
└── README.md          # Dokumentasi proyek
```
