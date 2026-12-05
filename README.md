# 🤖 WhatsApp All-in-One Bot (Terminal CLI)

Bot WhatsApp berbasis Node.js (Baileys) dengan antarmuka Terminal Interaktif (CLI), Multi-Akun, Anti-Banned Engine, Stiker Bersuara, Manajemen Grup, dan Asisten J.A.R.V.I.S tanpa API Key.

## ✨ Fitur Utama
* **Opsi 1:** Kirim Pesan Berantai (Anti-Banned dengan jeda acak dan simulasi ketik).
* **Opsi 2:** Pembuat Stiker (`!s`) & Stiker Bersuara/VN (`!a`).
* **Opsi 3:** Manajemen & Moderasi Grup (Anti-Link, Anti-Virtex, Badwords, Warn, Welcome/Leave, dan Kontrol Admin).
* **Opsi 4:** J.A.R.V.I.S Assistant (`!sysinfo`, `!wiki`, `!cuaca`, `!hitung`, `!qr`, dll).
* **Opsi 5:** Multi-Akun (Scan QR & Pairing Code) dengan penyimpanan sesi terisolasi.

## 📂 Struktur Proyek
```text
wa-bot-all-in-one/
├── sessions/          # Direktori referensi sesi
├── terminal.js        # Antarmuka CLI utama & pengelola multi-akun
├── opsi1_pesan.js     # Modul pengiriman pesan aman (anti-banned)
├── opsi2_stiker.js    # Modul konversi stiker & audio FFmpeg
├── opsi3_grup.js      # Modul moderasi & pengaturan grup (JSON)
├── opsi4_jarvis.js    # Modul asisten J.A.R.V.I.S tanpa API Key
├── package.json       # Daftar dependensi Node.js
└── README.md          # Dokumentasi proyek
```
