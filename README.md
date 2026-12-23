# 🤖 WA Bot Terminal — All-in-One

Bot WhatsApp berbasis Node.js + [Baileys](https://github.com/WhiskeySockets/Baileys) dengan menu interaktif di terminal: kirim pesan berantai, stiker, manajemen grup per-grup, agen AI lokal J.A.R.V.I.S (diagnosa, perbaiki bug, kelola fitur WA), video lirik otomatis, mini-games grup, meme/efek media, dan broadcast owner — inti tanpa API key (AI chatbot opsional via `.env`).

<p align="center">
  <img src="docs/gambar/banner.png" alt="WA Bot Terminal — All-in-One" width="100%">
</p>

## 👨‍💻 Pembuat
- **Pembuat tools:** Husein761 — [github.com/Husein761](https://github.com/Husein761)
- **Instagram:** [@hsnn.2014](https://www.instagram.com/hsnn.2014/) — https://www.instagram.com/hsnn.2014/

## ✨ Fitur

### Menu Terminal (`node terminal.js`)
Saat dijalankan di terminal interaktif (TTY), `node terminal.js` **otomatis masuk layar penuh ala nano/htop** (`tui_aplikasi.js`): buffer layar alternatif, header/status bar live (koneksi WA, akun, jumlah tool, jam), transkrip log & QR login yang bisa digulir dengan `PgUp`/`PgDn`, riwayat input `↑`/`↓`, edit baris (Ctrl+A/E/U/K/W, Home/End, Delete), log latar masuk rapi ke transkrip, dan pemulihan terminal otomatis saat keluar/SIGTERM. Menu `[4]` berbagi bingkai layar penuh yang sama dengan J.A.R.V.I.S. Pada input/output non-TTY/pipa atau `TERM=dumb` memakai mode baris; di panel/headless bot memilih akun dan meminta QR otomatis, lalu tetap hidup saat stdin EOF. `WA_TUI=0` mematikan TUI otomatis aplikasi sehingga menu utama kembali ke mode baris (menu `[4]` masih bisa menampilkan TUI J.A.R.V.I.S mandiri di TTY).

| Menu | Fungsi |
|---|---|
| **[1] Kirim Pesan** | Kirim pesan ke nomor/grup (delay acak 1–8 dtk antar pesan, maks 50×) — via Baileys atau WhatsApp Cloud API |
| **[2] Stiker** | Info perintah stiker (`!s`/`.s`/`!stiker`/`.sticker` untuk foto & GIF, `!a`/`.a`/`!sa` untuk video/GIF **5–60 dtk (min 5 detik, maks 1 menit)** — video tanpa audio tetap jadi stiker animasi, voice note hanya bila ada audio) |
| **[3] Manajemen Grup** | Atur per-grup: aktif/nonaktif, anti-link/channel/forward/virtex/spam/delete/toxic, batas warn, badwords, welcome & leave message, auto-terima permintaan gabung. Semua fitur detail (termasuk auto-kick per aturan) diatur lengkap lewat panel **`.panel`** di chat grup. Pengaturan grup WhatsApp ala [whatsapp-web.js](https://github.com/wwebjs/whatsapp-web.js) (padanan Baileys-nya): `.setmsgadmin/.setinfoadmin/.setaddadmin`, foto grup, `.creategroup/.joingroup/.listgroups`, multi-tambah/kick/promote/demote anggota — lihat tabel pemetaan di bawah. **Manajemen grup hanya bisa diakses untuk grup tempat bot sudah jadi admin**: menu terminal `[3]` hanya menampilkan grup bot-admin, dan di grup lain panel `.panel`, perintah manajemen, serta moderasi otomatis (hapus/warn/kick) nonaktif — bot tidak menumpuk warn yang tak bisa dieksekusi. Jadikan bot admin dulu (Info Grup → Anggota) agar grupnya muncul. **Di grup tempat bot terverifikasi bukan admin, bot kini diam total** (semua handler ditahan di `prosesGrup` — termasuk `!s`/`!a`, Jarvis, game, RPG/XP, AI, downloader `.spam`; admin yang mencoba `.panel`/perintah manajemen tetap dibalas penjelasan). Hal yang sama berlaku untuk grup yang dinonaktifkan owner (`is_allowed=false` via menu `[3]`/dashboard): bot tidak merespons apa pun di grup tsb (kecuali `.menu`/`.rvo`/`.panel` untuk melihat bantuan & mengatur dari chat). Bila status admin bot tidak bisa dipastikan (metadata gagal dimuat), moderasi tetap mati dan tool lain diperbolehkan sebagai fallback |
| **[4] J.A.R.V.I.S** | **Agen AI lokal layar penuh** (gaya OpenJarvis, tanpa cloud, tanpa dependensi baru): menyatu di TUI aplikasi (fallback TUI mandiri `tui_jarvis.js` saat `WA_TUI=0` di TTY, atau mode baris sederhana saat non-TTY) dengan banner, warna ANSI, header/status bar (koneksi, akun, mesin native/Ollama, jumlah tool, jam), transkrip bisa digulir (PgUp/PgDn), riwayat perintah (↑/↓), konfirmasi aksi di layar, dan log latar yang tertangkap rapi. Chat bebas Bahasa Indonesia untuk diagnosis & perbaikan instalasi/bug, baca–cari–ganti kode dengan backup + rollback sintaks, manajemen grup, kirim pesan, spam terkontrol, broadcast/jadwal, backup, dan tool pengetahuan. Mesin native selalu jalan offline; Ollama lokal opsional untuk teks bebas. Semua tool lama lewat slash: `/doctor`, `/fix`, `/status`, `/tools`, `/ai <teks>`, `/sysinfo`, `/ip`, `/wiki`, `/cuaca`, `/hitung`, `/qr`, `/waktu`, `/tr`, `/konversi`, dll. Non-TTY otomatis memakai mode baris sederhana |
| **[5] Spam** | Spam pesan terkontrol ke nomor/grup: mode 1 pesan sama atau mode 2 bergilir dari daftar, dukungan variasi acak `{halo|hai|hei}`, delay acak anti-banned (min 2 dtk), maks 100×, wajib konfirmasi ketik `YA`. Hanya mode QR/Pairing (bukan Cloud API); `Ctrl+C` sekali menghentikan spam tanpa mematikan bot, `Ctrl+C` lagi keluar bersih |
| **[6] Ganti/Tambah/Hapus Akun** | Sub-menu multi-akun: `[1]` ganti ke akun yang sudah ada, `[2]` tambah akun baru, `[3]` **hapus akun permanen** (wajib ketik nama akun untuk konfirmasi; menghapus akun aktif otomatis menutup sesi lalu meminta pilih akun lain/buat baru), `[4]` **hubungkan perangkat** akun aktif (QR/Pairing/Cloud API — hanya tampil saat belum terhubung). Sebelum perangkat terhubung, menu terminal otomatis hanya menampilkan opsi tanpa WhatsApp (`[2][4][6][8][9][10][11][12][13]`); begitu ONLINE semua opsi terbuka otomatis |
| **[7]/[0]** | Refresh status / keluar |
| **[8] Tools Bonus** | Waktu WIB/WITA/WIT, ping internet, Base64 encode/decode, terjemahan, konversi satuan/suhu, fakta acak, quote, info IP (ISP/kota/negara) — semua tanpa API key |
| **[9] ADB Console** | Kontrol perangkat **milik sendiri** lewat ADB resmi (`adb`): daftar perangkat authorized, info, screenshot, install APK, push/pull file, shell, uninstall paket, reboot. **Hanya dari terminal lokal** (tidak bisa dipicu lewat chat WA), perangkat harus mengaktifkan USB/WiFi debugging & mengetuk "Izinkan" di perangkat itu. Ini **bukan** RAT/APK implant — tidak ada APK yang dibuat/disuntikkan |
| **[10] Video Lirik Otomatis** | Buat MP4 vertikal 9:16 bergaya "code lyric OLED" dari file audio lokal + lirik: latar hitam editor kode, header `async function Judul() {`, tiap baris lirik jadi panggilan kode `kata("…");` dengan keyword coral `#FF5C77` & string amber `#FFD166`, nomor baris, dan kursor ketik yang muncul sinkron waktu lirik (per kata atau per baris). Sumber lirik: file **.lrc**/.srt bertimestamp, file teks polos (dibagi rata berbobot panjang baris, bisa diberi jeda awal), ketik langsung di terminal, atau **transkrip otomatis whisper** bila binary `whisper` terinstall. Preset ukuran 720p/1080p (30/60 fps) sampai 2160×3840 60 fps ala tutorial. Hasil di `hasil_video/`. Render lokal via ffmpeg — tidak butuh API key/Gemini; dari WA pakai **`!vl`** ala stiker (caption/balas audio-video, atau dua langkah 5 menit). Render lewat **antrean FIFO** (satu per satu, tidak ditolak saat sibuk; maks 5 menunggu) |
| **[11] Backup** | Ekspor folder sesi (`WA_SESSION_DIR`, default `~/wa-sesi-pribadi`) + `groups_config.json` (+ `.env` bila ada) ke satu `.zip` di `backup/` (wajib ketik `YA`; zip berisi kredensial sesi — simpan privat). Bisa juga `npm run backup`, atau otomatis saat start dengan `WA_BACKUP_OTOMATIS=1` di `.env` |
| **[12] Web Dashboard** | Kelola bot dari browser — **nyala otomatis tiap bot start** di port `WA_DASHBOARD_PORT`, atau `PORT`/`SERVER_PORT` (default 3000; menu [12] untuk nyala/matikan); `WA_DASHBOARD=0` di `.env` untuk mematikannya permanen, `npm run web` untuk dashboard standalone): **semua fitur menu terminal [1]–[13] tersedia di browser** — statistik & QR/pairing login (auto-refresh), kirim pesan (Baileys/Cloud API), pengaturan grup lengkap (toggle anti-/kick, max warn, badwords, welcome/leave, masa expired, auto-approve, AI auto) dengan pencarian/filter & simpan tanpa reload, broadcast + jadwal harian, backup + unduh `.zip`, **J.A.R.V.I.S** dengan konfirmasi aksi, **spam terkontrol** + stop, **manajemen akun** (daftar/ganti/tambah/hapus/hubungkan QR/Pairing/Cloud API), **tools bonus**, **ADB console** (dengan unggah APK/file dari browser), **video lirik** (cukup unggah lagu — lirik ditranskripsi otomatis via whisper — render latar + unduh MP4), **OSINT scanner** (scan latar, daftar modul, unduh JSON), status fitur & tombol matikan dashboard. Unggahan berkas via `/api/upload` (streaming, batas `WA_DASHBOARD_UPLOAD_MB` default 200 MB / maks 512 MB), tema terang/gelap, navigasi cepat, toast, dan dialog konfirmasi. Termasuk **Web WA (`/wa`)** — antarmuka obrolan bergaya WhatsApp (daftar chat, gelembung pesan, cari, chat baru, balas/kirim) yang hanya terbuka setelah WhatsApp benar-benar ONLINE |
| **[13] OSINT Scanner** | Scan username/email di 2.500+ platform via `user-scanner` (Python, opsional); tanpa itu memakai scanner bawaan JS ±45 platform utama (jalan juga di APK) |

### Perintah di Chat WhatsApp
Ketik **`.menu`** di grup atau di chat pribadi ke nomor bot untuk daftar lengkap. Ringkasnya:
- **Grup (admin):** `.panel` (panel admin — lihat & atur semua fitur di bawah ini), `.antilink/.antichannel/.antiforward/.antivirtex/.antispam/.antidelete/.antitoxic/.antisticker/.antimedia/.antimention/.antitelepon/.antiemoji/.welcome on|off`, `.intro on|off|list`, `.intro done @user`, `.setwelcome/.setleave`, `.setwarn`, `.addbadword/.delbadword`, `.warn/.resetwarn/.cekwarn @user`, `.listwarn`, `.tagall`, `.hidetag`, `.group open|close`, `.setmsgadmin/.setinfoadmin/.setaddadmin on|off`, `.gcname/.gcdesk`, `.setgcpic` (balas foto)`/.delgcpic/.gcpic`, `.add 628xxx,628yyy`, `.kick/.promote/.demote @user @user2` (banyak sekaligus), `.linkgc/.resetlink`, `.ownergc`, `.requests/.approverequest/.rejectrequest`, `.creategroup Nama | 628xxx,628yyy`, `.joingroup <link/kode>`, `.listgroups`, `.vote`, `.infogrup`, `.leave`, `.spam <jumlah> [@user] <pesan>` (khusus admin grup, maks 25×, delay 3–8 dtk — spam ke user yang ditag, atau ke grup bila tanpa tag), `.stopspam` (hentikan spam yang berjalan — oleh pengirimnya atau admin)
- **Grup (semua anggota):** `!s` (alias `.s`, `!stiker`, `.sticker` — foto/ViewOnce/dokumen gambar/GIF→stiker), `!a` (alias `.a`, `!sa` — video/GIF/ViewOnce→stiker animasi, + voice note bila ada audio; video bisu tetap jadi stiker tanpa voice note), `.rvo` (buka ViewOnce). Stiker animasi dari video/GIF wajib **5–60 detik** — di bawah 5 dtk atau di atas 1 menit ditolak dengan pesan alasannya
- **J.A.R.V.I.S Agen Lokal (khusus owner; admin grup untuk atur/info grup):** `.jarvis <perintah>` — agen AI lokal di perangkat, mis. `.jarvis diagnosa`, `.jarvis perbaiki`, `.jarvis aktifkan antilink dan antitoxic di grup ini`, `.jarvis info grup`, `.jarvis kirim pesan ke 628xxx: halo`, `.jarvis spam 5x ke 628xxx: tes`, `.jarvis broadcast: info penting`, `.jarvis backup`, `.jarvis baca file package.json`, `.jarvis cari kode diagnosa`, `.jarvis ganti_kode file=... cari="..." ganti="..."`; `.diagnosa`/`.doctor` dan `.perbaiki`/`.fix` sebagai pintasan; `.jarvis ai <teks>` memaksa Ollama lokal bila aktif. Aksi berisiko (kirim/spam/broadcast/kick/ubah file) minta konfirmasi balas **YA**/**BATAL** (berlaku 2 menit)
- **J.A.R.V.I.S & Bonus:** `!sysinfo`, `!ip`, `!ping`, `!wiki <topik>`, `!cuaca <kota>`, `!hitung <rumus>`, `!joke`, `!qr <teks/link>`, `!waktu`, `!tr <kode> <teks>` (tanpa kode = ke Indonesia), `!konversi <angka> <dari> <ke>` (panjang/berat/waktu/data/suhu — contoh `!konversi 10 km m`), `!base64 <teks>`, `!unbase64 <kode>`, `!ipinfo [ip/domain]`, `!fakta`, `!quote`
- **Video Lirik Otomatis (Opsi 10) — ala stiker:** `!vl Judul Lagu` (alias `!videolirik`, `.vidlirik`, `!lirikvideo`, `!lirik`) — kirim audio/video dengan caption perintah + lirik di baris berikutnya, **atau balas pesan audio/video** dengan perintah yang sama, **atau dua langkah**: ketik `!vl Judul` dulu lalu kirim lirik multi-baris / file **.lrc/.srt** yang dibalas `!vl` & audionya dalam 5 menit (`!vl batal` membatalkan) — bot membalas MP4 9:16 "OLED code lyric" (maks media 25 MB). Lirik polos dibagi rata mengikuti durasi audio; LRC/SRT bertimestamp tersinkron tepat. Tanpa lirik, bot mentranskrip vokal otomatis bila `whisper` terinstall di server. Juga terdaftar di menu `.menu` grup dan dikecualikan dari moderasi grup. Permintaan yang datang selagi render berjalan masuk **antrean** (bot memberitahu nomor posisinya) dan diproses bergiliran — tidak lagi ditolak
- **Media Downloader (Opsi 12, butuh `yt-dlp` di server):** `!tt <link TikTok>`, `!ig <link Instagram Reels>`, `!yt <link YouTube>` (MP4 maks 720p), `!ytmp3 <link YouTube>` (MP3) — batas unduhan default 50 MB (`DOWNLOADER_MAKS_MB`). Tanpa yt-dlp bot membalas cara installnya; fitur lain tidak terpengaruh
- **AI Chatbot (Opsi 13, opsional):** `.ai <pertanyaan>`, `.gemini <pertanyaan>`, `.gpt <pertanyaan>` — panggil Gemini/OpenAI lewat HTTP langsung (tanpa SDK). Tanpa API key di `.env` bot membalas cara mengaktifkannya dan tetap berjalan normal. `.ai` memilih Gemini dulu lalu OpenAI
- **OSINT Scanner (Menu [13] / Opsi 20):** `.osint <username>` & `.osintemail <email>` — memindai akun di 2.500+ platform via tool eksternal `user-scanner` (kaifcodec, MIT) bila terinstall di server (`pip install user-scanner`); **tanpa itu bot memakai scanner bawaan JS ±45 platform utama** yang tetap berfungsi di mana pun termasuk APK Android
- **AI Vision, OCR, Suara & Auto-Reply (Opsi 13):** balas foto dengan `.ai` (model multimodal) / `.ocr` (ekstrak teks struk), `.transkrip` balas voice note → teks (whisper lokal), `.tts <teks>` teks → voice note, `.aiauto on/off` auto-reply AI per grup/chat (admin grup; default mati)
- **Leveling & Ekonomi RPG Grup (Opsi 17):** chat aktif dapat XP (cooldown 60 dtk) & naik level/pangkat otomatis, `.profile`/`.rank` kartu gambar, `.daily`/`.work` cari koin, `.slot <taruhan>` judi virtual, `.transfer @user <jml>`, `.saldo`, `.topkoin` — progres tersimpan per grup di `groups_config.json`
- **Dokumen & Stiker Teks (Opsi 15+18):** `.img2pdf`, `.mergepdf` (kumpulkan lalu `.mergepdf selesai`), `.komprespdf` (ghostscript), `.kompres` (video), `!brat <teks>` stiker teks minimalis, `.qc` balas pesan jadi stiker quoted-chat
- **Mini-Games Grup (Opsi 14):** `.tebakkata`/`.susunkata`/`.math`/`.family100` — jawaban diketik sebagai pesan biasa, skor tersimpan per grup (`skor_game` di `groups_config.json`); `.hint`, `.stopgame`, `.leaderboard`/`.topskor`, `.skorku`
- **AFK, Pengingat & Salat (Opsi 14):** `.afk [alasan]`/`.afk off` (bot membalas bila AFK di-mention), `.remind 30m <teks>` (satuan dtk/menit/jam/hari; `.remindlist`, `.cancelremind <id>`; timer in-memory), `.salat <kota>` (jadwal salat Kemenag via Aladhan)
- **Efek Media (Opsi 15):** `!meme Teks Atas | Teks Bawah` (balas foto), `!removebg` (hapus latar solid → transparan), `!nightcore`/`!bass`/`!chipmunk` (balas audio/video)
- **Broadcast Owner (Opsi 16):** `.bcgc <pesan>` ke semua grup dengan jeda aman, `.jadwalbc HH:MM <pesan>` harian — khusus `OWNER_NUMBER`; bot juga melapor ke owner saat masuk/keluar grup atau sesi logout
- **Masa Aktif Grup:** `.setexpired YYYY-MM-DD`/`off`, `.cehexpired` — lewat tanggal itu bot pamit lalu keluar otomatis

## 📸 Tampilan & Tools

<p align="center">
  <img src="docs/gambar/fitur-tools.png" alt="20 modul tools WA Bot Terminal" width="100%">
</p>

**Terminal interaktif** — menu 0–13, status sesi, statistik, dan tools bonus:

<p align="center">
  <img src="docs/gambar/terminal-menu.png" alt="Menu utama terminal WA Bot" width="100%">
  <img src="docs/gambar/terminal-tools.png" alt="Tools bonus terminal WA Bot" width="100%">
</p>

**Dashboard web** (`http://127.0.0.1:3000`) — statistik, kirim pesan, broadcast/jadwal, pengaturan grup lengkap, akun, J.A.R.V.I.S, spam, tools bonus, ADB, video lirik (cukup unggah lagu, lirik otomatis via whisper), OSINT, dan backup:

<table>
<tr>
<td width="50%"><img src="docs/gambar/dashboard.png" alt="Dashboard web WA Bot"></td>
<td width="50%"><img src="docs/gambar/dashboard-grup.png" alt="Pengaturan grup di dashboard"></td>
</tr>
</table>

**Fitur dashboard lengkap:** panel Akun (ganti/tambah/hapus/hubungkan perangkat via QR, pairing code, atau Cloud API), Spam terkontrol (mulai latar belakang, status live, tombol stop), J.A.R.V.I.S (chat + dialog persetujuan aksi berisiko), Tools Bonus, ADB Console (info/screenshot/install APK/push/pull/shell/uninstall/reboot; APK & file diunggah dari browser), Video Lirik (cukup unggah audio/video, lirik ditranskripsi otomatis via whisper; render di latar belakang + progres + unduh MP4), OSINT (scan username/email di latar belakang, daftar modul, unduh JSON), Status Fitur + tombol matikan dashboard. Navigasi cepat di atas halaman memudahkan lompat antar-panel.

**Web WA (`/wa`) — antarmuka kirim pesan bergaya WhatsApp:** buka `http://127.0.0.1:3000/wa` (token dashboard tetap dipakai bila `WA_DASHBOARD_TOKEN` diisi, tombol **💬 Web WA** juga ada di dashboard). Gerbang login diperiksa **di server** pada setiap halaman/API: tanpa sesi cookie HttpOnly bertanda tangan HMAC atau selama WhatsApp belum ONLINE (`sudahTerhubungWA`), `/wa` dialihkan ke `/wa/login` dan `/api/wa/*` ditolak. Halaman login menyediakan QR, pairing code, dan Cloud API (lewat `/api/akun/hubungkan`) sekaligus status live; setelah ONLINE, tombol/form masuk membuat sesi dan redirect `303` ke `/wa` membawa `Set-Cookie` sehingga muat pertama langsung menampilkan daftar chat tanpa diminta login ulang. Sesi berlaku 12 jam (in-memory; restart proses = masuk ulang) dan tombol keluar membersihkan cookie tanpa langsung auto-masuk lagi. Daftar chat menggabungkan riwayat `messages.upsert`/`messaging-history.set` (masuk & keluar) dengan grup bot-admin di config; chat baru bisa dimulai dari nomor (9–15 digit) atau JID grup (`…@g.us`), dengan dedupe pesan, penanda belum dibaca, batas riwayat di memori, validasi target `jidDariTarget`, dan pengiriman langsung via Baileys/Cloud API. Semua data dari server dirender dengan `textContent` (escape XSS), proteksi token, origin/CSRF, serta batas body tetap sama seperti dashboard.

**Menu WhatsApp** — balasan `.menu` asli, dibagi per kategori:

<table>
<tr>
<td width="33%"><img src="docs/gambar/menu-wa-admin.png" alt="Menu admin grup"></td>
<td width="33%"><img src="docs/gambar/menu-wa-fitur.png" alt="Menu stiker, AI, games"></td>
<td width="33%"><img src="docs/gambar/menu-wa-lanjutan.png" alt="Menu owner, RPG, utilitas"></td>
</tr>
</table>

> Tangkapan layar memakai data contoh (akun, grup, dan statistik demo) — bukan nomor/grup asli.

## 📋 Persyaratan
- Node.js 20+ (Baileys 7.x mensyaratkan Node 20+)
- **ffmpeg** terinstall (untuk stiker) — Linux: `sudo apt install -y ffmpeg`, Termux: `pkg install -y ffmpeg`
- **adb** (opsional, hanya untuk menu **[9] ADB Console**) — Linux: `sudo apt install -y adb`, Termux: `pkg install android-tools`, atau pakai platform-tools resmi & set env `ADB_PATH`
- **whisper** (wajib untuk transkripsi lirik otomatis di dashboard Video Lirik — cukup unggah lagu — serta opsional untuk menu **[10]** / chat `!videolirik` tanpa lirik) — `pip install openai-whisper`; model default `small` (ganti via env `WHISPER_MODEL`, binary lain via `WHISPER_PATH`). Di menu terminal/chat tetap bisa memakai file LRC/SRT/teks manual
- **yt-dlp** (opsional, hanya untuk downloader `!tt`/`!ig`/`!yt`) — `pip install yt-dlp` atau binary resmi di PATH (ganti via env `YTDLP_PATH`)
- **user-scanner** (opsional untuk cakupan penuh menu **[13] OSINT**) — `pip install user-scanner` (butuh Python 3.10+); atau set env `USER_SCANNER_PATH`. Tanpa tool ini bot memakai scanner bawaan JS ±45 platform utama
- **API key AI** (opsional, hanya `.ai`/`.gpt`/`.gemini`) — isi `GEMINI_API_KEY` dan/atau `OPENAI_API_KEY` di file `.env` (lihat `.env.example`); tanpa key fitur AI nonaktif, bot tetap normal
- Koneksi internet & nomor WhatsApp aktif (disarankan nomor cadangan)

## 🚀 Instalasi & Menjalankan
Pasang komponen sistem dulu sesuai perangkat (Node.js, Git, ffmpeg), lalu clone & install dependensi:
```bash
# Ubuntu / Debian / VPS:
sudo apt update && sudo apt install -y nodejs npm git ffmpeg
# Android (Termux):
pkg update && pkg upgrade -y && pkg install -y nodejs git ffmpeg
```
> Butuh ruang kosong minimal ±500 MB untuk dependensi. **Repo ini hanya berisi tools/source — tidak ada sesi/perangkat yang sudah login**; login dilakukan sendiri setelah `npm install` (folder sesi otomatis diabaikan Git).
```bash
git clone https://github.com/Husein761/wa-bot-all-in-one.git
cd wa-bot-all-in-one
npm install
npm start          # atau: node terminal.js
```

### 🌐 Penyedia WhatsApp API (untuk metode 3)
Token Cloud API bisa didapat dari: [Meta for Developers — WhatsApp Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started) (resmi), atau gateway pihak ketiga [Fonnte](https://fonnte.com/) / [Wablas](https://wablas.com/).

### Login (3 metode)
1. Pilih/buat profil sesi (nama tanpa spasi, misal `akun_utama`). Bila perangkat belum terhubung, terminal **langsung menampilkan menu opsi tanpa WhatsApp** (`[2][4][6][8][9][10][11][12][13]` — opsi WA `[1][3][5]` tersembunyi) dan soket WA belum dibuat. Hubungkan perangkat kapan pun lewat **[6] → [4] Hubungkan perangkat**, lalu pilih metode tautan:
   - **`1`** — Scan QR code di terminal
   - **`2`** — Pairing code: masukkan nomor (awalan `62…`), lalu input 8 digit kode di WA → *Perangkat Tertaut → Tautkan dengan nomor telepon saja*
   - **`3`** — WhatsApp Business Cloud API: masukkan Phone Number ID & Access Token dari Meta Developer
2. Setelah terhubung status berubah menjadi **`ONLINE ✅`** dan **semua opsi menu terbuka otomatis** pada tampilan berikutnya (`[1][3][5]` ikut tampil; nomor menu tidak berubah). Menu **[8] Tools Bonus**, **[9] ADB Console** & **[10] Video Lirik** bisa dipakai sebelum/sesudah login WA — render video bersifat lokal, hasilnya di folder `hasil_video/`. Selagi menunggu scan/pairing selesai pun menu tanpa WA tetap bisa dipakai. (Pengecualian: `WA_BOT_METODE=1|2` di env membuat bot langsung menyambung di latar belakang tanpa langkah [6] — tampilan menu tetap terbatas sampai ONLINE.)

> Versi Graph API Cloud bisa diganti lewat env `WA_CLOUD_API_VERSION` (default `v21.0`), mis. `WA_CLOUD_API_VERSION=v23.0 npm start`. Nomor pairing & tujuan pesan dinormalisasi otomatis (awalan `08…` → `62…`) dan divalidasi 9–15 digit.
3. **Auto-login:** sesi tersimpan di `~/wa-sesi-pribadi/<nama-profil>/` secara default; `WA_SESSION_DIR` dapat menunjuk folder persisten lain. Di mode non-TTY/panel, akun pertama dipilih otomatis (`WA_BOT_AKUN` untuk memilih profil tertentu) dan akun baru langsung meminta QR di log; `WA_BOT_METODE=2` + `WA_BOT_PAIRING_NUMBER=628…` memilih pairing. Di terminal interaktif, pilih profil/metode seperti biasa. Bila sesi sudah tertaut (tersimpan `creds.me`), QR tidak diminta lagi. Token Cloud API disimpan sebagai `api_config.json` di folder sesi tersebut; **jaga kerahasiaannya**.

## 🔐 Konfigurasi `.env`
Konfigurasi sensitif (token Cloud API, API key AI, nomor owner, batas rate-limit, dll) bisa ditaruh di file **`.env`** — bot memuatnya otomatis saat start via `env.js` (tanpa paket dotenv), dan variabel yang sudah ter-set di shell/PM2/Docker selalu menang. Salin contohnya lalu isi:

```bash
cp .env.example .env
```

`.env` sudah masuk `.gitignore` dan tidak pernah ter-commit. Variabel penting: `WA_CLOUD_PHONE_ID` + `WA_CLOUD_TOKEN` (Cloud API), `OWNER_NUMBER`, `WA_RATE_LIMIT_MS`, `GEMINI_API_KEY`/`OPENAI_API_KEY`, `YTDLP_PATH`, `WA_BACKUP_OTOMATIS`, `MODERATOR_NUMBERS`, `WA_SESSION_DIR` (folder sesi persisten), `WA_BOT_AKUN`, `WA_BOT_METODE`/`WA_BOT_PAIRING_NUMBER` (login headless), serta `WA_DASHBOARD`/`WA_DASHBOARD_PORT`/`PORT`/`WA_DASHBOARD_HOST`/`WA_DASHBOARD_TOKEN`/`WA_DASHBOARD_ORIGIN`/`WA_DASHBOARD_UPLOAD_MB`. Dashboard nyala otomatis (isi `WA_DASHBOARD=0` untuk mematikannya); `npm run web` menjalankan dashboard standalone. Untuk akses publik, isi token: tanpa host eksplisit dashboard otomatis bind ke `0.0.0.0`, sementara tanpa token tetap hanya di `127.0.0.1`. Buka port/domain yang sesuai dan gunakan `?token=…`; Web WA ada di `/wa`. TUI layar penuh dapat dimatikan dengan `WA_TUI=0`.

## 📱 APK Android (background service)

Bot yang sama bisa berjalan **di dalam HP Android** lewat APK — bukan lewat Termux/server. Di dalam APK sudah terbundel runtime Node.js, lalu bot dijalankan oleh **Foreground Service**: bot tetap hidup di latar belakang (termasuk saat layar mati dan setelah aplikasi ditutup), ada notifikasi “WA Bot Terminal berjalan” selama bot aktif, dan bot menyala lagi **otomatis setelah HP reboot** bila terakhir ditekan **Mulai Bot**.

> Catatan soal source: folder `android-app/` & `scripts/` **sengaja tidak disimpan di repo** (sudah dihapus dari `main` sesuai permintaan pemilik). Snapshot source yang dipakai membangun APK ini ada di tag [`v1.12.9-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.9-android1).

### Unduh & install (cara paling mudah, tanpa build)

1. Buka halaman **[Releases](https://github.com/Husein761/wa-bot-all-in-one/releases)**.
2. Unduh **`wa-bot-terminal.apk`** dari rilis terbaru — saat ini [`v1.12.9-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.9-android1) (±133 MB).
3. Ketuk file APK dari file manager → **Install**. Bila Android meminta izin “install dari sumber tak dikenal”, izinkan sekali untuk aplikasi file manager kamu (ini pengaturan standar Android untuk semua APK di luar Play Store).

APK ini **universal — satu file untuk semua perangkat**:

- Semua jenis CPU: **ARM64** (HP modern), **ARM 32-bit** (HP lama), **x86_64** (emulator) — Android memilih binary yang cocok sendiri saat install, jadi tidak ada lagi error “tidak cocok dengan perangkat”.
- **Android 7.0 ke atas** (API 24+).
- Ditandatangani debug key, jadi bisa langsung diinstall (bukan dari Play Store).

Via USB bila perlu:

```bash
adb install -r wa-bot-terminal.apk
```

### Cara pakai pertama kali

1. Buka aplikasi **WA Bot Terminal** → tekan **Mulai Bot**.
2. APK berjalan dalam mode headless dan otomatis memilih sesi `akun_utama`; bila belum tertaut, QR langsung muncul di log—scan dengan WhatsApp di HP lain. Jika sesi sudah tertaut, bot menyambung otomatis tanpa QR. Setelah ONLINE, fitur WhatsApp siap dipakai; menu/input aplikasi tetap tersedia untuk operasi lain.
3. Setelah terhubung, tutup aplikasi — **bot tetap berjalan di latar belakang**. Berhentikan dari tombol **Stop** di aplikasi atau dari notifikasi yang sedang tampil.
4. **Update ke versi baru cukup install menimpa** file APK baru — sesi WhatsApp & konfigurasi bot tidak hilang.

APK **v1.12.9-android1** membundel bot v1.12.9 lengkap: J.A.R.V.I.S agen AI lokal, TUI terminal (desktop), serta dashboard web semua fitur terminal `[1]`–`[13]` + unggah/unduh berkas dan Web WA bergaya WhatsApp di `/wa`. Di HP, buka `http://127.0.0.1:3000` (dashboard) atau `http://127.0.0.1:3000/wa` (Web WA) di browser saat bot berjalan.

### Batasan v1

- **ffmpeg, yt-dlp, whisper & ghostscript tidak ikut dibundel.** Akibatnya fitur yang membutuhkannya — stiker animasi & video lirik, downloader `!tt/!ig/!yt`, meme/removebg/efek audio, kartu profil bergambar, `.transkrip`, `.komprespdf` — akan membalas pesan “belum terinstall” atau memakai versi teks di dalam bot. Semua fitur teks & grup (panel, games, RPG, AI chat, broadcast, jadwal, dll) berjalan normal.
- Di beberapa merek HP (Xiaomi/Oppo/Vivo/dll) aplikasi harus **dikecualikan dari penghemat baterai** dan **diizinkan autostart** di Pengaturan, kalau tidak sistem akan mematikan bot di latar belakang.

> ⚠️ **Aturan wajib:** **APK selalu mengikuti versi tools.** Setiap update bot wajib disertai build APK baru + rilis GitHub baru — APK yang tertinggal versinya berarti bot di HP menjalankan kode lama.

## 🐳 Deployment 24/7 (PM2 / Docker)
- **PM2:** `npm i -g pm2 && pm2 start ecosystem.config.js && pm2 save` — autorestart dengan backoff anti-loop crash; log via `pm2 logs wa-bot-terminal`.
- **Docker:** `docker build -t wa-bot-terminal .` lalu `docker run -d --name wa-bot-terminal -v wa-sesi:/home/bot/wa-sesi-pribadi -v ./backup:/app/backup wa-bot-terminal` (folder sesi & backup persisten sebagai volume; login QR/pairing terlihat di `docker logs -f`). Menu CLI terminal tetap untuk TTY lokal — di container tanpa TTY bot tetap login & melayani chat WA.

### KiosPanel (Docker panel tanpa SSH)

KiosPanel menjalankan project Node.js di container dan menyediakan Start/Stop, console/log, file manager, variabel environment, port/domain, serta HTTPS dari panel. Bot ini mendukung mode non-TTY: saat belum login, QR langsung muncul di console; stdin EOF tidak mematikan proses.

1. Unduh ZIP source dari GitHub (pastikan `package.json` **dan `package-lock.json`** ada di root), lalu upload dan ekstrak ke file manager panel.
2. Pilih runtime Node.js 20 atau lebih baru. Jalankan sekali dari console `npm ci --omit=dev`, lalu atur Startup Command ke `node terminal.js` (atau `npm start`). Jika panel perlu bootstrap otomatis setelah setiap instalasi ulang container, gunakan `npm ci --omit=dev && node terminal.js`.
3. Di variabel panel, set `WA_SESSION_DIR=./wa-sesi-pribadi` agar sesi login berada dalam folder project yang ikut tersimpan; bila folder persisten panel khusus tersedia, arahkan variabel ini ke folder tersebut. Set `WA_DASHBOARD_TOKEN` ke rahasia acak yang panjang. Opsional: set `WA_DASHBOARD_PORT` ke **port internal** yang dibuka di tab Network; jika kosong, bot memakai `PORT`, lalu `SERVER_PORT`, lalu `3000`.
4. Bila token tersedia dan `WA_DASHBOARD_HOST` tidak diatur, dashboard otomatis bind ke `0.0.0.0` agar bisa dicapai melalui port/domain panel. Tanpa token dashboard hanya bind ke `127.0.0.1`; server menolak bind publik tanpa token. Buka URL port/domain yang ditampilkan panel dan tambahkan `?token=<WA_DASHBOARD_TOKEN>`; Web WA tersedia di `/wa`. HTTPS/domain tetap diatur oleh panel, bukan oleh bot.
5. Klik **Start**, buka console/log dan scan QR dari WhatsApp. Jika memilih Pairing Code, set `WA_BOT_METODE=2` dan `WA_BOT_PAIRING_NUMBER=628…`; akun default `akun_utama`, atau set `WA_BOT_AKUN` untuk nama sesi lain.
6. Untuk wajib intro di grup, admin jalankan `.intro on` (atau `.panel intro on`). Bot mendeteksi perkenalan berlabel seperti `Nama`, `Umur`, `Domisili`, `Hobi`; anggota yang belum terdeteksi akan dikeluarkan setelah 24 jam jika bot masih admin. Daftar pending: `.intro list`; admin bisa menandai manual dengan `.intro done @user`.
7. Status intro, konfigurasi grup, warn, skor/game, dan progres RPG disimpan di `groups_config.json` pada folder project. Jangan hapus/overwrite file ini saat update. File tersebut sengaja diabaikan Git (`.gitignore`), jadi backup GitHub biasa mungkin tidak menyertakannya; buat dan unduh ZIP lewat Dashboard/Menu [11], lalu simpan privat agar data dapat dipulihkan setelah file/container diganti.

Untuk paket kecil **100% vCPU / 1 GB RAM / 3 GB storage**, jangan memasang Whisper/Ollama kecuali benar-benar dibutuhkan. Dashboard menghentikan polling saat tab browser tersembunyi; unggahan/media punya batas ukuran, dan file sementara lama dibersihkan berkala. `npm ci` cukup dijalankan sekali bila `node_modules` tersimpan antar-restart.

## ⚙️ Konfigurasi Grup
Pengaturan per-grup tersimpan di `groups_config.json` (dibuat otomatis dan dipertahankan setelah restart). File yang sama menyimpan daftar anggota pending intro, warn, skor game, dan progres RPG. Bisa diubah dari menu terminal **[3]**, dashboard, atau lewat perintah `.` di chat.

### Intro Wajib yang Persisten

Aktifkan oleh admin grup dengan **`.intro on`** atau **`.panel intro on`**. Anggota baru masuk ke daftar pending di `groups_config.json`; format intro dikenali otomatis dari awalan `Intro/Perkenalan` atau minimal dua label data (mis. `Nama:`, `Umur:`, `Domisili:`, `Hobi:`). Saat terdeteksi, status pending dihapus dan bot memberi konfirmasi. Jika belum intro setelah 24 jam, bot mengeluarkan anggota pada pemindaian berkala—hanya saat bot benar-benar admin. Gunakan **`.intro list`** untuk melihat yang belum intro, **`.intro done @user`** untuk menandai manual, dan **`.intro off`** untuk menghentikan pencatatan anggota baru/auto-kick tanpa menghapus daftar pending; anggota pending masih bisa menyelesaikan intro. Semua status bertahan saat bot/container restart selama `groups_config.json` tetap disimpan.

### 🖥️ Panel Admin (`.panel`)
Ketik **`.panel`** di grup — khusus admin. Alias lama **`.penel`** tetap diterima agar kebiasaan lama tidak rusak. Panel menampilkan status semua fitur dan cara mengubahnya, misalnya `.panel antilink on`, `.panel kicklink on`, `.panel autoapprove on`, `.panel welcome off`; `.panel reset` mematikan semua fitur panel. Daftar pilihan aturan yang bisa diaktifkan satu per satu:
- **Anti pelanggaran** (hapus pesan + beri warn, kick saat batas warn tercapai): `antilink`, `antichannel`, `antiforward`, `antivirtex`, `antispam`, `antitoxic`, `antisticker`, `antimedia`, `antimention` (tag ≥5 orang/`@all`), `antitelepon` (nomor HP), `antiemoji` (emoji >10).
- **Kick langsung** (auto-keluarkan dari grup tanpa warn saat melanggar): `kicklink`, `kickchannel`, `kickforward`, `kickvirtex`, `kickspam`, `kicktoxic`, `kicksticker`, `kickmedia`, `kickmention`, `kicktelepon`, `kickemoji`. Kick langsung tetap aktif walau anti pasangannya off.
- **Auto-terima gabung** (`autoapprove`): menyalakan mode *Persetujuan Bergabung* WhatsApp dan otomatis menyetujui setiap permintaan gabung yang masuk. Tanpa mengaktifkan ini, permintaan pending bisa dikelola manual lewat `.panel requests` / `.panel approve [@user]` / `.panel reject @user`.

### 🧩 Pemetaan whatsapp-web.js ↔ Perintah Bot (implementasi Baileys)
Bot tetap memakai **Baileys** (tanpa browser/Puppeteer seperti [whatsapp-web.js](https://github.com/wwebjs/whatsapp-web.js)); fitur `GroupChat`/`Client`-nya dipetakan ke perintah chat admin berikut, dijalankan lewat API `sock.*` Baileys yang setara:
| Fitur whatsapp-web.js | Perintah bot |
|---|---|
| `addParticipants(ids)` | `.add 628xxx,628yyy` — satu panggilan massal, laporan status 403 (invite privat)/404/409/419 per nomor |
| `removeParticipants(ids)` | `.kick @user @user2` (bot & owner grup dilindungi) |
| `promoteParticipants(ids)` / `demoteParticipants(ids)` | `.promote @user…` / `.demote @user…` |
| `setSubject()` / `setDescription()` | `.gcname` / `.gcdesk` |
| `setMessagesAdminsOnly()` | `.setmsgadmin on\|off` (= `.group close\|open`) |
| `setInfoAdminsOnly()` | `.setinfoadmin on\|off` (Baileys: `locked`/`unlocked`) |
| `setAddMembersAdminsOnly()` | `.setaddadmin on\|off` (Baileys: `groupMemberAddMode` `admin_add`/`all_member_add`) |
| `setPicture()` / `deletePicture()` / `getProfilePicUrl()` | `.setgcpic` (balas foto) / `.delgcpic` / `.gcpic` |
| `getInviteCode()` / `revokeInvite()` | `.linkgc` / `.resetlink` (reset menampilkan link baru) |
| `getGroupMembershipRequests()` / `approve…` / `reject…` | `.requests`, `.approverequest [@user\|semua]`, `.rejectrequest @user` (juga via `.panel`) |
| `owner` / `createdAt` / `description` / `participants` | `.ownergc`, dan `.infogrup` kini menampilkan tanggal dibuat, deskripsi, jumlah admin, serta status pesan/info/tambah-anggota/persetujuan-gabung WhatsApp (juga terlihat di ringkasan terminal menu **[3]**) |
| `leave()` | `.leave` |
| `client.createGroup()` | `.creategroup Nama \| 628xxx,628yyy` — bot menyapa grup baru & membagikan linknya di chat asal |
| `client.acceptInvite()` (`joinGroupByInviteCode`) | `.joingroup <link/kode>` |
| `client.getChats()` (grup) | `.listgroups` — nama, jumlah anggota & ID tiap grup bot |

Bot yang diaktifkan per-grup (`is_allowed`) akan: memoderasi pelanggaran yang aktif (dengan sistem warn → kick saat mencapai batas, atau langsung kick untuk aturan `kick*` yang aktif), menampilkan pesan yang dihapus (anti-delete), menyambut anggota baru, dan — bila `autoapprove` aktif — menerima permintaan gabung secara otomatis.

> **Semua fitur panel default `OFF`** untuk grup baru — tidak ada moderasi/kick/sambutan yang berjalan sebelum admin menyalakannya manual lewat `.panel`, dan semuanya bisa dimatikan lagi kapan saja (`.panel <fitur> off` atau `.panel reset`). Pengaturan grup lama yang sudah tersimpan tidak diubah — panel hanya menambah field baru yang default-nya `OFF`.

## 🤖 J.A.R.V.I.S — Agen AI Lokal (di Perangkat)
Terinspirasi [OpenJarvis](https://github.com/open-jarvis/OpenJarvis): **lokal dulu, tanpa cloud** — seluruh aksi berjalan di perangkat lewat tool registry bertingkat risiko, dan mesin native Bahasa Indonesia selalu tersedia tanpa API key. Ollama lokal bersifat opsional: bila `ollama serve` aktif di `http://127.0.0.1:11434` (atau `JARVIS_OLLAMA_URL`), perintah bebas yang tidak dikenali perencana native diteruskan ke model lokal dengan *tool-calling*; tanpa itu tetap berfungsi penuh.

- **Menu [4] di terminal — TUI layar penuh (`tui_jarvis.js` / `tui_aplikasi.js`):** di TTY, seluruh aplikasi otomatis memakai TUI layar penuh (`tui_aplikasi.js`), dan menu `[4]` menjadi mode J.A.R.V.I.S di dalam bingkai yang sama (header berubah menjadi `J.A.R.V.I.S · AGEN AI LOKAL`; `/quit` kembali ke menu utama). Saat non-TTY atau `WA_TUI=0`, menu `[4]` memakai TUI mandiri `tui_jarvis.js` atau mode baris sederhana. Antarmuka memakai buffer layar alternatif + ANSI murni (tanpa dependensi baru): banner & bingkai judul, header/status bar live (koneksi WA, akun, mesin native/Ollama, jumlah tool, jam), transkrip berwarna yang bisa digulir dengan `PgUp`/`PgDn`, riwayat input `↑`/`↓`, edit baris (Ctrl+A/E/U/K/W, Home/End, Delete), konfirmasi aksi `y/N` di dalam layar, log latar belakang yang masuk ke transkrip tanpa merusak prompt, `/clear`, `/history`, `/help`, `/quit`, Ctrl+C (di J.A.R.V.I.S: batalkan konfirmasi / bersihkan input / keluar; di menu utama: keluar bersih atau hentikan spam dulu), dan pemulihan terminal saat keluar atau SIGTERM. Perintah: teks bebas (`diagnosa`, `perbaiki`, `aktifkan antilink di grup ini`, `kirim pesan ke 628xxx: halo`) atau slash: `/doctor`, `/fix`, `/status`, `/tools`, `/ai <teks>`, `/sysinfo`, `/ip`, `/wiki <topik>`, `/cuaca <kota>`, `/hitung <rumus>`, `/qr <teks>`, `/waktu`, `/tr <teks>`, `/konversi <angka> <dari> <ke>`, `/base64 <teks>`, `/fakta`, `/quote`, dan `/joke`. Pada input/output non-TTY otomatis jatuh ke mode baris sederhana. Bila `JARVIS_LLM=native`, status mesin menampilkan `Native`; selain itu `Native+Ollama <model>`.
- **Tool bawaan:** `diagnosa`, `perbaiki`, `cek_sintaks`, `jalankan_tes`, `pasang_dependensi`, `status_bot`, `statistik`, `daftar_grup`, `info_grup`, `atur_grup`, `tindakan_grup` (kick/promote/demote), `kirim_pesan`, `kirim_spam`, `hentikan_spam`, `broadcast`, `jadwal_broadcast`, `backup`, `baca_file`, `cari_kode`, `ganti_kode`, `bersihkan_temp`, `bantuan`, serta pembungkus wiki/cuaca/hitung/waktu/terjemah/ipinfo/fakta/quote/base64.
- **Tingkat risiko & guardrail:** `baca` (langsung), `tulis` (konfirmasi; sebagian langsung seperti atur grup oleh admin), `bahaya` (konfirmasi + khusus owner). Di WhatsApp, semua perintah agen khusus owner kecuali `info_grup`/`atur_grup` yang juga boleh admin grup. Akses file dibatasi di root proyek (menolak `..`, `node_modules`, `.git`, sesi, backup, temp, hasil_*); `ganti_kode` selalu backup dulu dan otomatis rollback bila `node --check` gagal; spam agen dibatasi 20×; broadcast memakai kunci anti-dobel yang sama.
- **Konfigurasi opsional (`.env`):** `JARVIS_OLLAMA_URL`, `JARVIS_OLLAMA_MODEL` (default `llama3.1`), `JARVIS_LLM=native` untuk memaksa mesin native saja.
- **Format eksplisit:** `<tool> key=value ...`, mis. `kirim_pesan target=628123456789 pesan="halo" jumlah=2` atau `ganti_kode file=opsi4_jarvis.js cari="lama" ganti="baru"`. Ketik `bantuan` untuk daftar lengkap.

## 🛠️ Pengembangan
```bash
npm run check   # validasi sintaks semua file JS
npm test        # unit test (node --test) + npm run check
```

## 📝 Changelog — v1.12.9
- **Wajib intro persisten (`opsi3_grup.js`, `groups_config.json`):** `.intro on` / `.panel intro on` mengingat anggota baru yang belum intro, mendeteksi format perkenalan (awalan Intro/Perkenalan atau minimal dua label seperti Nama/Umur/Domisili/Hobi), menghapus status pending setelah terdeteksi, dan auto-kick setelah 24 jam jika bot admin. `.intro list` melihat daftar, `.intro done @user` menandai manual, `.intro off` menghentikan pencatatan anggota baru/auto-kick tanpa menghapus pending; intro anggota pending tetap dikenali. `.welcome on` pada template bawaan ikut mengaktifkan wajib intro; config lama dengan template bawaan dimigrasikan. Data tersimpan atomik dan bertahan setelah restart.
- **KiosPanel & backup:** dokumentasi GitHub menjelaskan agar `groups_config.json` tetap berada di folder project dan dicadangkan lewat GitHub/dashboard. Backup kini mengikuti `WA_GROUPS_CONFIG` bila path itu dikonfigurasi.
- **Bug sesi grup:** cache metadata kini terkait socket aktif; ganti akun/reconnect tidak menggunakan status admin dari koneksi lama.
- **Verifikasi:** 163 test lulus, 0 gagal/skip; `npm run check` lulus. APK Android `v1.12.9-android1` (versionCode 17) dibangun ulang sesuai aturan repo: [rilis dan snapshot source](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.9-android1).

## 📝 Changelog — v1.12.8
- **KiosPanel/container headless:** startup non-TTY otomatis memakai `akun_utama`/sesi pertama (`WA_BOT_AKUN` untuk memilih), meminta QR tanpa prompt, dan tidak berhenti saat stdin EOF; Pairing Code dapat dikonfigurasi via env. `WA_SESSION_DIR` kini konsisten untuk runtime, backup, dan diagnosa, dengan fallback aman bila HOME default tidak bisa ditulis.
- **Dashboard untuk Docker panel:** port mengikuti `WA_DASHBOARD_PORT` → `PORT` → `SERVER_PORT` → 3000. Host tetap localhost tanpa token; bila token disediakan dan host tidak ditetapkan, bind `0.0.0.0` agar bisa lewat port/domain panel. Pemeriksaan token dan perlindungan origin tetap berlaku. Polling browser berhenti saat tab tersembunyi.
- **Resource & bugfix:** batas byte diterapkan saat stream media dibaca (bukan sesudah semua masuk RAM); riwayat Web WA dibatasi 100 chat × 100 pesan × 4.000 karakter. Perbaikan nyata pada eviction chat baru yang sebelumnya dapat membuat jumlah chat melampaui batas, batas antrean/ukuran sementara merge PDF, serta pembersihan file temp berkala.
- **Deploy:** `package-lock.json` kini disertakan dan diselaraskan dengan versi/engine proyek agar `npm ci` di Docker bersih dapat berjalan.
- **Verifikasi:** 155 test lulus, 0 gagal/skip; `npm run check` lulus. APK Android `v1.12.8-android1` (versionCode 16) dibangun ulang sesuai aturan versi repo: [rilis dan snapshot source](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.8-android1).

## 📝 Changelog — v1.12.7
- **Template Pesan Welcome & Leave baru (`opsi3_grup.js`, `jarvis_tools.js`, `dashboard.js`):** default saat mengaktifkan `.welcome on` / `.panel welcome on` / J.A.R.V.I.S `welcome on` kini memakai template lengkap bergaya border:
  - **Welcome:** `╭── • 𝐖𝐄𝐋𝐂𝐎𝐌𝐄 & 𝐈𝐍𝐓𝐑𝐎 • ──╮` berisi `Halo @user, selamat datang di [Nama Grup]!`, aturan WAJIB INTRO, format perkenalan, dan aturan utama.
  - **Leave:** `╭── • 𝐌𝐄𝐌𝐁𝐄𝐑 𝐊𝐄𝐋𝐔𝐀𝐑 • ──╮` berisi `@user telah meninggalkan grup [Nama Grup].` dan ucapan terima kasih.
  Placeholder `@user`/`{user}` otomatis diganti mention `@nomor` (masuk `mentions` WhatsApp) dan `[Nama Grup]`/`{group}` diganti nama grup asli saat anggota bergabung/keluar. Config grup yang masih menyimpan template lama (`Selamat datang @{user} di {group}!` / `Sampai jumpa @{user}.`) otomatis dimigrasikan saat dimuat tanpa menimpa pesan custom. Placeholder field dashboard ikut menjelaskan token otomatis ini.
- **APK Android `v1.12.7-android1`:** `versionCode` 15, `versionName` `1.12.7-android1`, dibangun ulang dengan perubahan di atas (rilis: [`v1.12.7-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.7-android1), snapshot source build di tag tersebut). Tes: 151 test.

## 📝 Changelog — v1.12.6
- **Dashboard Video Lirik kini cukup unggah lagu (`dashboard.js`, `test/dashboard-lengkap.test.js`):** panel **Buat Video Lirik** tidak lagi menampilkan pilihan **Sumber Lirik**, input berkas `.lrc`/`.srt`/`.txt`, textarea lirik, atau kolom jeda. Pengguna cukup memilih berkas audio/video, judul opsional, gaya, dan ukuran; UI mengunggah audio saja lalu server otomatis mentranskripsi lirik memakai `whisper` (`transkripOtomatis`) sebelum render MP4 9:16. `POST /api/video/render` kini memakai `sumber: 'whisper'` sebagai default bila field `sumber` tidak dikirim, dengan pesan jelas (503) bila binary `whisper` belum terinstall. Mode manual lama (`lrc`/`srt`/`teks`/`ketik`) tetap didukung di API untuk kompatibilitas.
- **Tes & rilis:** total 150 test (140 pass, 10 skip butuh ffmpeg asli), termasuk tes render dashboard yang hanya mengirim `uploadIdAudio` dan memverifikasi transkripsi whisper palsu menghasilkan 2 baris lirik. Versi `1.12.6`.
- **APK Android `v1.12.6-android1`:** `versionCode` 14, `versionName` `1.12.6-android1`, dibangun ulang dengan perubahan di atas (rilis: [`v1.12.6-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.6-android1), snapshot source build di tag tersebut).

## 📝 Changelog — v1.12.5
- **Perbaikan `403 Origin tidak dikenal` pada Cloud Shell/proxy sandbox (`dashboard.js`):** sebagian proxy (mis. Google Cloud Shell Web Preview) membuat browser mengirim `Origin: null` pada POST form meski request berasal dari halaman sendiri (`Sec-Fetch-Site: same-origin`). Penanganan `same-origin` kini dilakukan sebelum validasi `Origin`, sehingga `Origin: null` + `Sec-Fetch-Site: same-origin` diterima dan login Web WA/POST dashboard tidak lagi 403. `Origin: null` tanpa `Sec-Fetch-Site: same-origin`, `cross-site`, `same-site` lintas origin, dan origin asing tetap ditolak 403.
- **APK Android `v1.12.5-android1`:** `versionCode` 13, `versionName` `1.12.5-android1`, dibangun ulang dengan perbaikan di atas (rilis: [`v1.12.5-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.5-android1), snapshot source build di tag tersebut). Tes: 150 test, 140 pass, 10 skip (butuh ffmpeg asli).

## 📝 Changelog — v1.12.4
- **Perbaikan `403 Origin tidak dikenal (tolak POST lintas situs)` di Web WA/dashboard (`dashboard.js`):** browser modern selalu mengirim `Sec-Fetch-Site: same-origin` untuk form/fetch dari halaman sendiri, dan header itu tidak bisa dipalsukan oleh situs lintas asal. Sekarang request `same-origin` diterima walau reverse proxy/tunnel port-forwarding menulis ulang header `Host` dan tidak meneruskan `X-Forwarded-Host`/`Forwarded` — sehingga login Web WA, tombol hubungkan QR/Pairing/Cloud API, kirim pesan, dan POST dashboard kembali berfungsi. `Sec-Fetch-Site: cross-site`, `same-site` lintas origin, `Origin: null`, dan origin asing tetap ditolak 403; fallback `WA_DASHBOARD_ORIGIN` tetap tersedia untuk browser lama yang tidak mengirim `Sec-Fetch-Site`. Penolakan 403 kini juga mencatat origin/host/header terkait ke log untuk diagnosis.
- **APK Android `v1.12.4-android1`:** `versionCode` 12, `versionName` `1.12.4-android1`, dibangun ulang dengan perbaikan 403 di atas (rilis: [`v1.12.4-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.4-android1), snapshot source build di tag tersebut). Tes: 150 test, 140 pass, 10 skip (butuh ffmpeg asli).

## 📝 Changelog — v1.12.3
- **Website Web WA bergaya WhatsApp (`web_wa.js`, `dashboard.js`, `terminal.js`):** antarmuka obrolan lokal di `/wa` (daftar chat dengan pencarian/avatar/waktu/belum dibaca, gelembung pesan masuk/keluar dengan pemisah tanggal, composer Enter/Shift+Enter, dialog chat baru untuk nomor atau JID grup, indikator koneksi) yang **hanya terbuka setelah WhatsApp benar-benar ONLINE**. Gerbang diperiksa di server pada tiap `/wa` dan `/api/wa/*`: sesi cookie `wa_web_sesi` HttpOnly + SameSite=Lax bertanda tangan HMAC-SHA256 (TTL 12 jam, in-memory) dan pengecekan live `sudahTerhubungWA`/Web WA callback; tanpa sesi atau saat WA terputus/berganti akun, `/wa` dialihkan ke `/wa/login` dan API chat ditolak 401/409. Token dashboard, cek origin/CSRF, batas body, dan escape XSS tetap berlaku; semua data server dirender via `textContent`.
- **Perbaikan bug login pertama selalu diminta login ulang:** `POST /wa/login` kini memvalidasi koneksi WA live, membuat sesi, mengirim `Set-Cookie` pada respons redirect `303` ke `/wa`, dan `GET /wa` berikutnya langsung merender aplikasi chat (tanpa refresh). Bila sesi sah + WA ONLINE, `/wa/login` langsung dialihkan ke `/wa`; tombol keluar menghapus cookie/sesi dan mencegah auto-masuk kembali lewat `?keluar=1`. Halaman login menampilkan QR, pairing code, dan Cloud API (pakai `/api/akun/hubungkan` + `/api/qr`/status polling) serta masuk otomatis begitu online.
- **Riwayat & kirim chat (`terminal.js`, `web_wa.js`):** pesan `messages.upsert` (termasuk `fromMe`) dan `messaging-history.set` direkam ke toko in-memory dengan dedupe id, pemisahan per akun (dibersihkan saat ganti/hubungkan ulang akun), batas 300 pesan/chat & 300 chat, nama kontak/grup dari `pushName`, config grup, dan metadata; `GET /api/wa/chats`, `GET /api/wa/pesan` (dukung `target` untuk chat baru), `POST /api/wa/kirim` (validasi `jidDariTarget`, maks 4096 karakter, kirim langsung via `sock.sendMessage` atau Cloud API tanpa jeda acak; Cloud API menolak target grup), dan `POST /api/wa/baca`.
- **Tes & rilis:** total 150 test (140 pass, 10 skip karena ffmpeg tidak tersedia di environment ini), termasuk `test/web-wa.test.js` untuk gerbang login, redirect pertama, cookie/sesi/logout, integrasi token+origin, validasi target, kirim/error/gagal, XSS, dan helper URL. Versi `1.12.3`; `npm run check` mencakup `web_wa.js`.
- **APK Android `v1.12.3-android1`:** `versionCode` 11, `versionName` `1.12.3-android1`, dibangun ulang dengan modul `web_wa.js` ikut dibundel (rilis: [`v1.12.3-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.3-android1), snapshot source build di tag tersebut).

## 📝 Changelog — v1.12.2
- **Perbaikan `403 Origin tidak dikenal (tolak POST lintas situs)` di dashboard (`dashboard.js`):** validasi origin kini mengenali `X-Forwarded-Host` dan header `Forwarded` (`host=...`) sehingga POST dari dashboard di balik reverse proxy/port forwarding (Host ditulis ulang) tidak lagi ditolak. Origin tetap harus cocok dengan Host/X-Forwarded-Host atau origin yang didaftarkan lewat `WA_DASHBOARD_ORIGIN` (pisah koma, mis. `https://domain-anda.example`); `Origin: null`, `Sec-Fetch-Site: cross-site`, dan origin asing tetap ditolak 403. Perlindungan token waktu-konstan, CSRF, batas body, dan escape XSS tidak berubah.
- **APK Android `v1.12.2-android1`:** `versionCode` 10, `versionName` `1.12.2-android1`, dibangun ulang dengan perbaikan dashboard di atas (rilis: [`v1.12.2-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.2-android1), snapshot source build di tag tersebut). Tes: 143 test, 133 pass, 10 skip (butuh ffmpeg asli).

## 📝 Changelog — v1.12.1
- **QR login WhatsApp diperkecil di terminal/TUI/APK log (`util.js`, `terminal.js`, `tui_aplikasi.js`):** render QR memakai karakter Braille 2×4 modul per sel (`renderQrBraille`) sehingga QR login hanya ±31 kolom × 16 baris (sekitar separuh lebar/tinggi dan seperempat luas tampilan lama ±63×33) — mendekati ukuran 5×5 cm di terminal standar dan langsung muat di layar penuh TUI. Mode TTY memakai ANSI latar putih + titik hitam agar kontras dan tetap mudah dipindai di tema gelap/terang; mode polos untuk log APK non-TTY memakai titik terang di latar gelap. Matriks QR diverifikasi ulang oleh tes terhadap `qrcode` sehingga tetap cocok dengan QR asli. QR login di dashboard web kini 5×5 cm.
- **Link Instagram** di `README.md`, `package.json`, `terminal.js`, dan `dashboard.js` diperbarui ke **https://www.instagram.com/hsnn.2014/** (`@hsnn.2014`).
- **Perbaikan race pembersihan unggahan gagal (`dashboard_fitur.js`):** unlink berkas temp menunggu stream tertutup sehingga unggahan chunked yang melebihi batas tidak meninggalkan berkas kosong.
- **APK Android `v1.12.1-android1`:** `versionCode` 9, `versionName` `1.12.1-android1`, dibangun ulang dengan seluruh perubahan di atas (rilis: [`v1.12.1-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.1-android1), snapshot source build di tag tersebut). Tes: 142 test, 132 pass, 10 skip (butuh ffmpeg asli).

## 📝 Changelog — v1.12.0
- **Semua fitur terminal kini tersedia di browser (`dashboard.js`, `dashboard_fitur.js`, `terminal.js`):** dashboard web memuat panel lengkap untuk seluruh menu `[1]`–`[13]` — kirim pesan (Baileys/Cloud API), status & info stiker/ffmpeg/yt-dlp/AI, manajemen grup bot-admin seperti sebelumnya, **J.A.R.V.I.S** (chat agen lokal + dialog persetujuan aksi berisiko yang dijalankan penuh setelah disetujui), **spam terkontrol** (mulai di latar belakang, status live tiap 5 dtk, tombol stop semua), **manajemen akun WhatsApp** (daftar akun + status login, ganti, tambah/beralih, hapus dengan konfirmasi nama, hubungkan perangkat via QR / pairing code / Cloud API; kode pairing ikut tampil di panel QR), **tools bonus** (waktu, ping, Base64, terjemahan, konversi, fakta, quote, info IP, wiki, cuaca, hitung, joke), **ADB console** (status perangkat, info, screenshot, install APK, push/pull, shell, uninstall, reboot), **video lirik** (unggah audio + sumber lirik LRC/SRT/teks/ketik/whisper, gaya & preset ukuran, render latar + log progres + unduh MP4), **OSINT scanner** (scan username/email latar belakang, daftar modul, unduh JSON), **backup** dengan tautan unduh `.zip`, **status fitur**, dan tombol **matikan dashboard** dari browser. Navigasi cepat antar-panel, tema terang/gelap tetap ada.
- **Unggah & unduh berkas aman (`dashboard_fitur.js`):** modul baru tanpa dependensi untuk unggahan streaming `POST /api/upload?jenis=audio|lirik|apk|file|stiker&nama=…` ke folder temp dashboard (id acak, nama berkas disanitasi, ekstensi divalidasi per jenis, batas ukuran `WA_DASHBOARD_UPLOAD_MB` default 200 MB maks 512 MB, sisa berkas gagal dihapus, pembersihan otomatis berkas >24 jam termasuk sisa proses sebelumnya). Unduhan hasil memakai `GET /api/unduh/:id` dengan id opaque (`h_…` untuk backup/screenshot/pull/video/OSINT), `Content-Disposition: attachment`, `Cache-Control: no-store`, dan `X-Content-Type-Options: nosniff`. UI memakai `XMLHttpRequest` dengan progress bar untuk unggahan, polling job `/api/job/:id` untuk render video & OSINT, serta pengelola job yang tidak memangkas job aktif.
- **Sinkronisasi sesi akun dari browser (`terminal.js`):** aksi akun dari dashboard memakai guard anti-tumpang-tindih (409 bila aksi lain berjalan), membatalkan prompt menu terminal yang sedang menunggu dan mengakhiri loop menu lama lewat penomoran generasi, menghentikan spam aktif sebelum reset sesi, membersihkan QR/pairing lama, serta menghapus `api_config.json` lama saat pengguna memilih QR/Pairing agar benar-benar berpindah dari mode Cloud API (kredensial Cloud baru tetap ditulis mode `0600` dan tidak pernah dikembalikan ke browser).
- **Perbaikan bug:** `pullFile()` di `opsi9_adb.js` kini memakai parameter `tujuanLokal` (sebelumnya variabel `pathLokal` yang tidak ada sehingga pull file gagal); unggahan chunked melewati batas kini dibalas 413 dengan bersih alih-alih memutus koneksi.
- **Paket & tes:** versi `1.12.0`; `npm run check` mencakup `dashboard_fitur.js`; tes regresi baru `test/dashboard-lengkap.test.js` (panel & endpoint fitur, unggah streaming/validasi/batas/unduh aman, tools bonus + konfirmasi & persetujuan J.A.R.V.I.S, spam + stop, callback akun, backup + matikan dashboard, ADB dengan `adb` palsu, render video dengan `ffmpeg` palsu, OSINT dengan `user-scanner` palsu) dan `test/dashboard-fitur.test.js` (sanitasi nama, batas unggah, pembersihan berkas lama, pemangkasan job) — total 140 test: 130 pass, 10 skip (butuh ffmpeg asli).

- **APK Android `v1.12.0-android1`:** source `android-app/` + `scripts/buat-apk.sh` dipulihkan dari snapshot rilis sebelumnya dan diperbarui — `versionCode` 8, `versionName` `1.12.0-android1`, staging script kini menyalin semua modul bot baru (`dashboard_fitur.js`, `jarvis_*.js`, `tui_*.js`) sehingga fitur v1.11.0–v1.12.0 ikut terbundel di APK universal multi-ABI. Rilis GitHub: [`v1.12.0-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.12.0-android1) (snapshot source build ada di tag tersebut).

## 📝 Changelog — v1.11.0
- **TUI layar penuh otomatis untuk seluruh aplikasi (`tui_aplikasi.js`, `terminal.js`):** `node terminal.js` di terminal interaktif (TTY) kini langsung membuka buffer layar alternatif layar penuh ala nano/htop — bukan hanya saat memilih menu `[4]` — dengan header/status bar live (koneksi WA, akun, jumlah tool, jam), transkrip log/QR yang bisa digulir `PgUp`/`PgDn`, riwayat input `↑`/`↓`, editor baris, penangkapan `console.log/info/warn/error/debug` ke transkrip, dan pemulihan terminal saat keluar/SIGTERM. Menu `[4]` J.A.R.V.I.S berbagi bingkai yang sama (tanpa buffer alternatif bersarang) dengan konfirmasi `y/N` di layar, Ctrl+C membatalkan konfirmasi/mengosongkan input lalu keluar, dan `/quit` kembali ke menu utama. Input/output non-TTY/pipa atau `TERM=dumb` tetap memakai mode baris biasa; `WA_TUI=0` mematikan TUI otomatis aplikasi (menu utama kembali mode baris, menu `[4]` tetap bisa membuka TUI J.A.R.V.I.S mandiri di TTY).
- **J.A.R.V.I.S menjadi agen AI lokal di perangkat (`jarvis_tools.js`, `jarvis_agent.js`, `tui_jarvis.js`, `opsi4_jarvis.js`, `terminal.js`):** terinspirasi OpenJarvis, dengan arsitektur *tool registry* + perencana native Bahasa Indonesia yang selalu jalan offline dan mesin Ollama lokal opsional (tool-calling via `http://127.0.0.1:11434/api/chat`, fallback otomatis ke native; `JARVIS_OLLAMA_URL`/`JARVIS_OLLAMA_MODEL`/`JARVIS_LLM=native`). Perintah `.jarvis <teks>`, `.diagnosa`/`.doctor`, `.perbaiki`/`.fix`, dan `.jarvis ai <teks>`; menu terminal **[4]** kini langsung membuka **TUI layar penuh** (layar alternatif, banner, warna ANSI, status bar live, transkrip bergulir PgUp/PgDn, riwayat ↑/↓, konfirmasi y/N di layar, penangkapan log latar, `/help`, `/quit`, fallback non-TTY) — semua tools lama tetap tersedia lewat slash. Perencana mendukung multi-langkah (mis. "perbaiki lalu jalankan tes"), banyak field grup sekaligus ("aktifkan antilink dan antitoxic"), sinonim on/off, dan format eksplisit `tool key=value`.
- **Tool lengkap untuk pemasangan, perbaikan bug, dan seluruh fitur bot/WA:** `diagnosa`, `perbaiki`, `cek_sintaks`, `jalankan_tes`, `pasang_dependensi`, `status_bot`, `statistik`, `daftar_grup`, `info_grup`, `atur_grup` (semua field panel + `welcome`, `max_warns`, `expired_date`, `badwords`, `welcome_msg`/`leave_msg`, `is_allowed`, `ai_auto`), `tindakan_grup` (kick/promote/demote), `kirim_pesan` (maks 20), `kirim_spam` (maks 20, delay 3–8 dtk, bisa dihentikan), `hentikan_spam`, `broadcast` (kunci anti-dobel), `jadwal_broadcast`, `backup`, `baca_file`, `cari_kode`, `ganti_kode`, `bersihkan_temp`, `bantuan`, dan pembungkus tool pengetahuan lama.
- **Guardrail keamanan:** tiap tool bertingkat risiko `baca` (langsung), `tulis` (konfirmasi; `atur_grup` oleh admin grup langsung), `bahaya` (konfirmasi + khusus owner). Di WhatsApp seluruh perintah agen khusus owner kecuali info/atur grup yang juga boleh admin grup; konfirmasi aksi berisiko lewat balasan **YA**/**BATAL** (kedaluwarsa 2 menit). Akses file dibatasi ke root proyek (menolak path traversal, `node_modules`, `.git`, sesi, backup, temp, hasil_*), `ganti_kode` membackup ke `temp/backup-jarvis/` dan rollback otomatis bila sintaks JS jadi rusak, spam dibatasi 20×, tanpa shell bebas.
- **Doctor & perbaikan otomatis (`jarvis_dokter.js`):** `diagnosa` memeriksa Node 20+, package.json, dependensi inti, `groups_config.json` hilang/rusak, `.env`/`OWNER_NUMBER`/izin 600, sesi WA, `api_config.json`, folder penting & izin tulis, ruang disk, serta binary opsional (ffmpeg/yt-dlp/whisper/adb) dengan skor & saran. `perbaiki` membuat folder/config, merapikan izin file, me-reset config rusak dengan backup `.korup-*.bak`, dan opsional `npm install`; `cek_sintaks` dan `jalankan_tes` tersedia sebagai tool.
- **Kompatibilitas:** semua perintah pengetahuan JARVIS lama (`!base64`, `!konversi`, `!fakta`, `!wiki`, `!cuaca`, dll.) dan seluruh fitur bot tetap; `!jarvis` kini menjadi pintasan agen (status sistem pindah ke `!sysinfo` / menu [4]). `RE_PERINTAH_BOT` grup ikut mengecualikan `.diagnosa`/`.perbaiki` dari moderasi; menu `.menu` menambahkan perintah agen.
- **Paket & tes:** versi `1.11.0`; `npm run check` mencakup lima modul JARVIS + TUI baru termasuk `tui_jarvis.js` dan `tui_aplikasi.js`; tes regresi `test/jarvis-agent.test.js` untuk registry tool, perencana native, pengaturan grup, guardrail owner/konfirmasi, injeksi spam/broadcast, keamanan file + rollback, dokter, serta alur konfirmasi YA/BATAL di WhatsApp, `test/jarvis-tui.test.js` untuk utilitas ANSI, layout/status/scroll TUI, parser slash, serta fallback non-TTY + konfirmasi, dan `test/tui-aplikasi.test.js` untuk deteksi TTY/opt-out, pembungkusan log/QR, layout/scroll layar penuh, penangkapan console, input/riwayat/editor, serta pemulihan terminal — total 128 test: 118 pass, 10 skip (butuh ffmpeg).

## 📝 Changelog — v1.10.8
- **Tampilan dashboard diperbarui (`dashboard.js`):** mempertahankan redesain topbar/kartu/panel existing, lalu ditambah tombol **Segarkan**, **tema terang/gelap** (tersimpan di `localStorage`, tanpa flash saat load), **QR auto-refresh 30 dtk** lewat endpoint baru `GET /api/qr` (sebelumnya harus muat ulang manual), status + statistik + Loadavg diperbarui otomatis tiap 15 dtk, notifikasi **toast**, **dialog konfirmasi** untuk broadcast & hapus jadwal, tombol dinonaktifkan saat proses berjalan, pencarian/filter grup (Semua/Aktif/Nonaktif), buka/tutup semua pengaturan grup, serta toggle cepat & simpan pengaturan grup lewat API tanpa reload halaman (form POST tetap tersedia sebagai fallback tanpa JS). Markup memakai landmark semantik, `role="status"`/`aria-live`, `:focus-visible`, dan ikon SVG inline — tanpa CDN/dependensi front-end. Tangkapan layar README (`docs/gambar/dashboard.png` & `dashboard-grup.png`) ikut diperbarui dengan data demo.
- **Perbaikan bug dashboard:** favicon tidak lagi memicu error 401 di konsol browser (`/favicon.ico` → 204 + ikon inline); daftar jadwal tidak lagi hilang setelah ditambah/hapus dari UI; statistik dan Loadavg ikut terbarui (dulu hanya sebagian baris status); endpoint grup kini hanya menerima JID `@g.us` (menolak `@lid`/JID asal-asalan masuk `groups_config.json`); cek CSRF menolak `Origin: null` dan `Sec-Fetch-Site: cross-site`; halaman mengirim `Referrer-Policy: no-referrer` agar token di URL tidak bocor lewat Referer. Semua perlindungan lama (token waktu-konstan, escape token di `<script>`, batas body 413, kunci kirim/broadcast ganda, verifikasi admin grup) tetap.
- **Keamanan kredensial (`terminal.js`):** `api_config.json` untuk WhatsApp Cloud API kini ditulis dengan mode `0600` (hanya pemilik dapat membaca) dan izin file lama dirapikan saat disimpan ulang — token tidak lagi dunia-baca dengan umask default.
- **Paket & persyaratan:** versi `1.10.8`; `engines.node` dan README diselaraskan ke Node 20+ sesuai kebutuhan Baileys 7.2.4. Tes regresi baru untuk favicon, `/api/qr`, metadata/filter kartu grup, validasi JID, simpan-penuh via API, dan jadwal (`test/dashboard-ui.test.js`) — total 112 test: 102 pass, 10 skip (butuh ffmpeg yang tidak tersedia di environment ini).

## 📝 Changelog — v1.10.7
- **Banjir log "Bad MAC" diredam (`util.js`):** bila kunci sesi Signal satu pengirim tidak sinkron dengan kunci di HP-nya (mis. WA pengirim diinstall ulang/ganti perangkat), pesan masuknya gagal didekripsi dan libsignal menumpahkan `Failed to decrypt message with any known session...` + `Session error: ... Bad MAC` beserta stack trace ke `console.error` untuk SETIAP pesan — menenggelamkan menu & tools terminal. Kini baris Bad MAC disaring `hasilSaringBadMac()` di filter log libsignal maupun antrian log prompt: maks 1 baris peringatan per 5 menit berisi cara memperbaikinya (hentikan bot, hapus file `session-<id>_*.json`/`identity-key-<id>_*.json`/`sender-key-*--<id>_*.json` pengirim tsb dari folder sesi akun, jalankan lagi — `creds.json` tidak disentuh sehingga tidak perlu pairing ulang), sisanya ditelan termasuk argumen stack trace-nya. Filter log kini juga mencakup `console.error`.
- Test regresi baru saring Bad MAC (total 108 test: 98 pass, 10 skip butuh ffmpeg yang tidak ada di environment ini).

## 📝 Changelog — v1.10.6
- **Audit & perbaikan bug sampai ke akar + perapihan (`util.js`, semua opsi):** satu helper HTTP bersama `ambilHttp()` (batas redirect/byte/timeout selalu dipasang) menggantikan salinan fetch di opsi4/13/14/20 & Cloud API terminal — redirect-loop tak berujung di TTS/OSINT/salat kini ditolak, `kirimViaCloudAPI` tidak lagi bisa menggantung selamanya atau menjatuhkan proses lewat `JSON.parse` di event 'end', dan race settle `end`-vs-`error` yang membuat batas ukuran tak pernah menolak diperbaiki. Helper binary bersama `jalankanBinary()/probeBinary()` menggantikan salinan promisified `execFile` di opsi2/9/10/12/15/18; `ADB_PATH` & `WA_GROUPS_CONFIG` kini dibaca saat dipakai (bukan sekali saat modul dimuat).
- **Identitas pengguna (`util.js`):** suffix device Baileys (`62812:4@…`) dulu menempel ke nomor saat dinormalisasi sehingga owner/moderator pada perangkat tertaut kedua tidak dikenali dan kunci cooldown terbelah — kini `normJid()/nomorDariJid()` satu-satunya jalur. `jidDariTarget()` menolak JID tak valid (`62812@evil.com`, `@g.us`, `a@b@c`) yang dulu diteruskan apa adanya.
- **Config grup (`opsi3_grup.js`):** objek default `skor_game`/`progres_pengguna` kini disalin per grup (dulu semua grup berbagi referensi yang sama di memori); berkas tmp penulisan config per-proses (proses bot + dashboard standalone tak lagi bisa saling menimpa); tanggal expired tak nyata (2026-02-31) ditolak di semua jalur lewat validator tunggal `tanggalYmdValid()` di util (sebelumnya rollover jadi Maret di pengecekan, tapi ditolak di `.setexpired` & dashboard — perilaku beda-beda per pintu); anti-delete memakai `peekG` (event hapus di grup tak terconfig tidak lagi membuat entri config); pesan ephemeral/ViewOnce/edit kini dibuka wrapper-nya di pintu `prosesGrup`/`prosesMenuPrivat` (panel & moderasi di pesan berbungkus dulu lolos tanpa terdeteksi) — pola yang sama diterapkan di games/spam/broadcast/auto-AI; dua blok cek `botAdmin===false` yang tak terjangkau dihapus.
- **Dashboard (`dashboard.js`):** XSS ditutup — baris status memakai `textContent` (bukan `innerHTML` dengan akun/status), dan token di-embed ke `<script>` dengan escape `</script>`; CSRF lintas situs dari browser ditolak via Origin (POST dari origin lain 403); klik dua kali pada Kirim Pesan dibalas 409 dan broadcast kedua ditolak 409 (kunci juga ada di `kirimBroadcast`); token dibandingkan waktu-konstan (SHA-256 + `timingSafeEqual`); body limit dihitung byte sungguhan dengan respons 413 yang benar-benar sampai ke client; default badwords kini hanya diisi bila daftar tersimpan memang kosong — menyalakan anti-toxic lewat API tidak lagi menimpa badwords custom grup.
- **Broadcast & jadwal (`opsi16_broadcast.js`):** satu broadcast per proses (panggilan bersamaan dibalas `sibuk`, termasuk dari `.bcgc`/dashboard/jadwal); jadwal harian menandai terkirim sebelum kirim tapi mengembalikannya bila kirim gagal/sibuk (dulu satu kegagalan jaringan menghapus jadwal itu seharian); timer jadwal memperbarui soket/log/deps pada panggilan terbaru (dulu hanya pemanggil pertama); `.jadwalbc` memakai `tambahJadwal()` yang sama dengan dashboard.
- **AI (`opsi13_ai.js`):** `.ai` kini benar-benar fallback Gemini→OpenAI bila penyedia pertama terkonfigurasi tapi gagal dipanggil (sebelumnya error dilempar langsung); cek admin `.aiauto` memakai cache metadata opsi3 (bukan panggil `groupMetadata` mentah tiap pesan); blok cek OCR ganda yang tak terjangkau dihapus.
- **OSINT (`opsi20_osint.js`):** hasil deteksi negatif tidak lagi di-cache permanen (install `user-scanner` selagi bot jalan kini terdeteksi dari chat WA tanpa restart); platform Wikipedia bawaan tak lagi melaporkan semua username sebagai Found (entri `missing` dari API kini diperiksa); kategori diparsing posisional dari parser (`sisa`) — bukan `indexOf` dari awal teks yang salah potong bila username sama dengan kata perintah.
- **Lain-lain:** backup tidak lagi saling menimpa pada nama detik yang sama (sufiks `_2`, `_3`, …); health monitor tidak membuat catatan sampah berkunci `undefined` saat belum ada akun aktif.
- Test regresi baru untuk semua poin di atas (total 107 test: 97 pass, 10 skip butuh ffmpeg yang tidak ada di environment ini).

## 📝 Changelog — v1.10.5
- **Kelola bot penuh dari browser (`dashboard.js`, `terminal.js`):** web dashboard kini **nyala otomatis tiap bot start** di `http://127.0.0.1:3000` (sebelumnya harus menu [12] manual setiap start) — matikan permanen dengan `WA_DASHBOARD=0` di `.env`, nyala/matikan manual tetap dari menu [12], atau jalankan `npm run web` sebagai dashboard standalone (atur grup/backup langsung bekerja dari `groups_config.json`; kirim pesan/broadcast butuh proses bot yang jalan). Halaman dashboard kini bisa: **kirim pesan** ke nomor/grup (spin `{a|b}`, maks 50×, mode Cloud API ikut didukung), **atur lengkap semua grup bot-admin** — bukan hanya `is_allowed`/`ai_auto`, tapi seluruh toggle panel (anti-link/channel/forward/virtex/spam/toxic/sticker/media/mention/telepon/emoji/delete, kick langsung per fitur, auto-approve), max warn, badwords, pesan welcome/leave, dan masa expired — tersimpan ke `groups_config.json` dan langsung dipakai bot tanpa restart, **broadcast ke semua grup + jadwal broadcast harian** (tambah/hapus dari browser), dan **buat backup** `.zip`. API JSON baru: `POST /api/grup`, `POST /api/kirim-pesan`, `POST /api/broadcast`, `POST /api/jadwal` (+`/hapus`), `POST /api/backup`, `GET /api/jadwal`; `/api/groups` kini mengembalikan semua field grup. Keamanan: bind terbuka (`0.0.0.0`/`::`) sekarang **ditolak menyala tanpa `WA_DASHBOARD_TOKEN`**.

## 📝 Changelog — v1.10.4
- **Perbaikan nama grup selalu "Grup" (`opsi3_grup.js`, `terminal.js`, `dashboard.js`):** akar bugnya default `getG(jid, name='Grup')` — setiap `updG()` (XP RPG, skor game, toggle panel/dashboard/menu terminal) memanggil `getG` tanpa nama dan menimpa nama asli grup kembali jadi teks placeholder "Grup". Sekarang nama hanya disimpan dari subject asli WA (`namaGrupBermakna`), `updG` mempertahankan nama yang ada, ada helper read-only `peekG()` (jalur baca seperti cek `is_allowed`/auto-AI tidak lagi membuat entri config `@lid`/`@newsletter`/`status@broadcast` yang tampil sebagai grup), dashboard hanya mendaftar grup `@g.us`, listener baru `groups.update` menyegarkan nama saat grup diganti namanya di WA, dan menu terminal `[3]` menghitung grup terdeteksi dari data WA asli. Nama lama yang sudah terlanjur "Grup" di `groups_config.json` (file lokal, tidak ikut repo) pulih otomatis begitu subject asli terbaca lagi (pesan masuk/menu `[3]`/`.listgroups`).
- **Bot kini diam total di grup bukan-admin & grup nonaktif (`opsi3_grup.js`, `opsi17_rpg.js`, `handler.js`):** sebelumnya di grup tempat akun bot bukan admin, moderasi/panel memang mati tetapi tool non-manajemen (`!s`/`!a`, Jarvis, game, RPG/XP, AI auto-reply, downloader) tetap berjalan — dan hal yang sama terjadi di grup yang sudah dimatikan owner (`is_allowed=false` hanya mematikan Opsi 3). Sekarang `prosesGrup` mengonsumsi pesan di grup tsb (admin yang mencoba `.panel`/perintah manajemen tetap dibalas penjelasan), XP chat ikut ditahan (async + gate `is_allowed`/status admin, tidak ada lagi progres palsu berkunci JID grup), welcome/leave & auto-approve juga dilewati, dan moderasi hanya jalan bila bot **terbukti** admin (status tak diketahui tidak lagi menumpuk warn). `!ping`/`.menu` di grup tsb tidak dibalas.
- **Perbaikan kecil hasil audit:** `.spam`/`.stopspam` memakai pencocokan pengguna bersama (`sameUser`/`normJid` di Opsi 3) sehingga admin dengan suffix device (`628xxx:4@…`) atau LID/Pn tetap dikenali; sender game/RPG tidak lagi jatuh ke JID grup (@g.us) sebagai pengguna palsu bila participant kosong.

## 📝 Changelog — v1.10.3
- **Log latar kini tidak mengotori prompt terminal (`terminal.js`, helper `pasangAntrianLogPrompt` di `util.js`):** selama terminal menunggu input (prompt menu / pertanyaan), log yang datang dari latar belakang (mis. dari handler WA / libsignal) ditahan dalam antrean (maks 500 baris) lalu dikuras sekaligus begitu input diterima / prompt selesai — baris prompt tidak lagi tertimpa log di tengah ketikan. Baris rutin libsignal `Decrypted message with closed session.` kini juga disaring dari log. APK-nya sudah dirilis mengikuti aturan versi repo: [`v1.10.3-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.10.3-android1) (snapshot source build ada di tag tersebut).

## 📝 Changelog — v1.10.2
- **Menu terminal kini sadar status koneksi (`terminal.js`, helper `sudahTerhubungWA` di `util.js`):** sebelum perangkat terhubung — termasuk saat menunggu scan/pairing, saat terputus, atau sesi berakhir — header menu otomatis hanya menampilkan opsi tanpa WA (`[2]` info stiker, `[4]` Jarvis, `[8]` Tools Bonus, `[9]` ADB, `[10]` Video Lirik, `[11]` Backup, `[12]` Dashboard, `[13]` OSINT, plus `[6]`), sedangkan opsi WA (`[1]` Kirim Pesan, `[3]` Manajemen Grup, `[5]` Spam) disembunyikan dan **terbuka otomatis** begitu `ONLINE` (nomor menu tidak berubah). Soket WA untuk akun yang belum tertaut kini **ditunda** sampai user memilih **[6] → [4] Hubungkan perangkat** (QR / Pairing / Cloud API) — tidak lagi memaksa pilih metode login di awal start — dan menu tanpa WA tetap bisa dipakai selagi menunggu scan/pairing; mengetik `[1]/[3]/[5]` selagi belum terhubung dibalas penunjuk ke `[6]`. `WA_BOT_METODE=1|2` di env tetap menyambung otomatis di latar belakang (headless/APK). APK-nya sudah dirilis mengikuti aturan versi repo: [`v1.10.2-android1`](https://github.com/Husein761/wa-bot-all-in-one/releases/tag/v1.10.2-android1) (snapshot source build ada di tag tersebut).

## 📝 Changelog — v1.10.1
- **OSINT kini jalan di mana pun, termasuk APK (`opsi20_osint.js`):** ditambahkan *scanner bawaan JS* (±45 platform utama — GitHub/GitLab/npm/PyPI/Reddit/Mastodon/Bluesky/YouTube/TikTok/Twitch/Steam/dll, dengan validator per-situs: API JSON 404, HTTP 404, penanda “tidak ditemukan” khas, dan status Error untuk situs yang memblokir bot) sebagai fallback otomatis bila binary Python `user-scanner` tidak terinstall. Di server yang memasang `user-scanner`, cakupan penuh 2.500+ platform tetap dipakai. Email pada mode bawaan diperiksa lewat Gravatar. APK v1.10.1 ikut diperbarui agar fitur ini ada di HP.

## 📝 Changelog — v1.10.0
- **Baru: Opsi 13 OSINT Scanner (`opsi20_osint.js`)** — integrasi tool Python eksternal [`user-scanner`](https://github.com/kaifcodec/user-scanner) (kaifcodec, MIT; pola opsional yang sama seperti whisper/yt-dlp/adb): deteksi binary `user-scanner` di PATH (env `USER_SCANNER_PATH`) lalu fallback `python3 -m user_scanner`. Menu terminal **[13]**: scan username, scan email, daftar modul — hasil JSON user-scanner diringkas (platform Found/Registered + total diperiksa/error) dan disimpan di `hasil_osint/`. Di WA: **`.osint <username>`**, **`.osintemail <email>`** (alias `.cekuser`), kategori opsional (`.osint nama social,dev`), `--no-nsfw` selalu aktif & modul "loud" (bisa memicu notifikasi ke akun) dilewati secara default. Batas waktu scan via `OSINT_TIMEOUT_DETIK` (default 600 dtk). Tanpa scanner terinstall bot membalas cara installnya dan fitur lain tetap jalan.

## 📝 Changelog — v1.9.0
- **AI Vision & OCR (`opsi13_ai.js`):** balas foto dengan `.ai` (Gemini/OpenAI multimodal, `inlineData`/`image_url`) atau `.ocr` untuk ekstrak teks foto/struk.
- **Voice-to-Text & TTS:** `.transkrip` balas voice note → teks memakai whisper lokal (opsi 10); `.tts <teks>` (`.tts en: …` untuk bahasa lain) → voice note via Google Translate TTS, teks panjang dipotong & digabung ffmpeg.
- **Auto-Reply AI per chat:** `.aiauto on/off` (admin grup / pemilik chat pribadi, tersimpan di `ai_auto` per grup) — bot membalas chat biasa tanpa awalan `.ai`, diam bila tidak ada API key, dan tidak menelan jawaban game yang sedang aktif.
- **Leveling XP & Ekonomi RPG (`opsi17_rpg.js`, upgrade games):** XP otomatis dari chat grup (cooldown 60 dtk, notif naik level), pangkat Newbie→Legenda Grup, kartu profil gambar `.profile`/`.rank` (ffmpeg; fallback teks), mata uang koin persisten dengan `.daily` (20 jam), `.work` (1 jam), `.slot` (x5/x2/zonk), `.transfer`, `.saldo`, `.topkoin`.
- **Konverter Dokumen (`opsi18_dokumen.js`):** `.img2pdf`, `.mergepdf` dua tahap (kirim PDF ber-caption berulang → `.mergepdf selesai`), `.komprespdf` via ghostscript bila terinstall, `.kompres` video 640p CRF 32.
- **Stiker teks tren (`opsi15_media_efek.js`):** `!brat <teks>` dan `.qc` (balas pesan → stiker quoted-chat bergaya bubble WA).
- **Web Dashboard (`dashboard.js`):** server HTTP bawaan Node di menu terminal **[12]** (atau `WA_DASHBOARD=1`): statistik live, QR login terakhir, daftar grup **hanya tempat bot sudah ADMIN** (sama seperti menu terminal `[3]` — grup bukan-admin tidak ditampilkan & toggle POST-nya ditolak 403; verifikasi via `groupFetchAllParticipating()` + `botAdalahAdmin()`, cache 30 dtk) + toggle `is_allowed`/`ai_auto`, JSON API `/api/status` & `/api/groups`. Default bind `127.0.0.1:3000`; token opsional `WA_DASHBOARD_TOKEN` (wajib bila bind dibuka).
- **Role bertingkat (`util.js`):** Owner (`OWNER_NUMBER`) > Moderator (`MODERATOR_NUMBERS`, staff: akses premium **tanpa rate limit** untuk perintah berat) > User. Broadcast tetap khusus owner.
- **Health Monitor sesi (`opsi19_monitor.js`):** jaring pengaman auto-reconnect — bila sesi macet tak ONLINE >5 menit, bot restart sesi aktifnya saja (jeda anti-loop 2 menit); sesi tersimpan lain tidak disentuh. Catatan: bot tetap melayani satu akun aktif per proses (ganti akun menu [6]).

## 📝 Changelog — v1.8.0
- **Baru: Mini-Games Grup (`opsi14_games.js`)** — `.tebakkata` (90 dtk, +15), `.susunkata` (+15), `.math` (60 dtk, +10), `.family100` (120 dtk, +5/jawaban unik) dengan `.hint`/`.stopgame`; jawaban diketik pesan biasa, satu game per grup. **Skor persisten** per grup di `groups_config.json` (`skor_game`) + `.leaderboard`/`.topskor`/`.skorku`.
- **Baru: AFK, Pengingat & Salat (`opsi14_games.js`)** — `.afk [alasan]`/`.afk off` (bot membalas bila di-mention, throttle 60 dtk, batal otomatis saat orangnya aktif), `.remind 30m <teks>` (+`.remindlist`/`.cancelremind`, timer in-memory), `.salat <kota>` jadwal salat Kemenag via API Aladhan (method=20, tanpa key).
- **Baru: Manipulasi Media (`opsi15_media_efek.js`, ffmpeg lokal)** — `!meme Teks Atas | Teks Bawah` (balas foto), `!removebg` (hapus latar **solid** dari warna sudut foto jadi transparan via chromakey — bukan AI segmentasi), `!nightcore`/`!bass`/`!chipmunk` (balas audio/video → OGG berefek). Semua kena rate limiter yang sama.
- **Baru: Broadcast Owner & Jadwal (`opsi16_broadcast.js`)** — `.bcgc <pesan>` ke semua grup (jeda aman acak 3–8 dtk) dan `.jadwalbc HH:MM <pesan>` harian in-memory (+list/hapus), **khusus** `OWNER_NUMBER` di `.env`. **Log owner:** bot dimasukkan/dikeluarkan/dijadikan admin/dicabut adminnya dari grup, dan sesi logout, dilaporkan ke chat pribadi owner.
- **Baru: Masa Sewa Grup (`expired_date` di `groups_config.json`)** — `.setexpired YYYY-MM-DD`/`off` + `.cehexpired` (admin grup / menu terminal [3]); lewat tanggal itu bot memberitahu lalu **keluar otomatis** (dicek per pesan & berkala tiap jam). Status tampil di `.infogrup`, `.panel`, dan ringkasan terminal.
- **Refactor: `handler.js`** — routing pesan chat (`messages.upsert`) dipindah dari `terminal.js` ke `handler.js` dengan urutan tahap eksplisit (grup → menu privat → stiker → video → downloader → AI → media efek → broadcast → AFK-mention → games → Jarvis → spam); `terminal.js` hanya memasang guard generasi soket.
- **Dashboard terminal**: header menu kini menampilkan statistik sejak start (pesan/stiker/video/downloader/AI/games/efek/broadcast/error — dicatat di `util.js`), jumlah grup terconfig, RAM proses & sistem, loadavg, uptime.

## 📝 Changelog — v1.7.0
- **Baru: Media Downloader (`opsi12_downloader.js`)** — `!tt`/`!ig`/`!yt`/`!ytmp3` via binary opsional `yt-dlp` (pola sama seperti whisper; tanpa yt-dlp bot membalas cara install). URL divalidasi per platform, batas ukuran default 50 MB (`DOWNLOADER_MAKS_MB`), unduh dibatasi timeout, berkas temp dibersihkan.
- **Baru: AI Chatbot opsional (`opsi13_ai.js`)** — `.ai`/`.gemini`/`.gpt` lewat HTTP langsung ke Gemini/OpenAI tanpa SDK npm; tanpa API key di `.env` fitur nonaktif dengan penjelasan dan bot tetap berjalan.
- **Antrean render video lirik (`opsi10_video.js`):** render kini diproses satu per satu lewat antrean FIFO (maks 5 menunggu) — permintaan selagi sibuk tidak lagi ditolak, bot memberitahu nomor posisinya.
- **Rate limiter per pengguna** (`util.js`): jeda antar-perintah berat yang valid (`!s`/`!a`/`!vl`/downloader/AI), default 4 detik via `WA_RATE_LIMIT_MS` (`0` = mati).
- **`.env` (+ `.env.example`, loader `env.js` tanpa dependensi):** token Cloud API (`WA_CLOUD_PHONE_ID`/`WA_CLOUD_TOKEN`), API key AI, `OWNER_NUMBER`, dll. Variabel shell/PM2/Docker menang atas `.env`.
- **Backup (`opsi11_backup.js`, menu terminal [11] / `npm run backup`):** sesi `wa-sesi-pribadi` + `groups_config.json` (+ `.env`) menjadi satu `.zip` di `backup/` (ZIP STORE + CRC32 ditulis langsung, tanpa paket `zip`); `WA_BACKUP_OTOMATIS=1` = backup sekali saat start.
- **Deployment:** `ecosystem.config.js` (PM2, restart backoff) + `Dockerfile`/`.dockerignore` (Node 20 + ffmpeg + yt-dlp).
- **`.panel` kini perintah utama panel admin** (alias lama `.penel` tetap diterima di kode & semua teks bantuan).

## 📝 Changelog — v1.6.1
- **Perbaikan login berulang:** akun yang sudah login tidak lagi diminta login kembali setiap start (tampilan pilih metode / scan QR / pairing code tidak muncul). Penyebabnya `creds.registered` Baileys 7 tetap `false` di disk meski penautan selesai, sehingga sesi lama terdeteksi sebagai sesi baru. Status login kini ditentukan dari `creds.me`/`account` tersimpan (`sesiSudahLogin` di `util.js`); pairing yang baru diminta tapi belum ditautkan (placeholder `me.name '~'`) tetap dianggap belum login dan tetap menampilkan cara menghubungkan perangkat.

## 📝 Changelog — v1.6.0
- **Opsi [10] Video Lirik kini bisa diakses lewat WA seperti stiker (`opsi10_video.js`):** alias pendek **`!vl`**/`.vl`/`!lirik` (selain `!videolirik`/`.vidlirik`/`!lirikvideo`/`!vlyric`); sumber media kini juga **pesan video** & dokumen video (stream audionya diambil saat render, dicek dulu ada audionya via ffprobe) selain audio/dokumen audio; **alur dua langkah tanpa wajib quoted** — ketik `!vl Judul` dulu, bot mengingat judul/lirik per (chat, pengirim) selama 5 menit, lalu lirik multi-baris susulan, file **.lrc/.srt/.txt** yang dibalas `!vl`, dan audio/video susulan langsung dirender (`!vl batal` membatalkan; pesan obrolan satu baris tidak tertelan pending); parser lirik menyatu (`uraiLirik`: LRC → SRT → teks polos); cek ffmpeg & kunci render kini diperiksa **sebelum** mengunduh media (ala stiker), ukuran `fileLength` Long-like dibaca benar. Di grup: `!vl` dkk. terdaftar di menu **`.menu`** dan di `RE_PERINTAH_BOT` sehingga lirik panjang tidak kena anti-virtex/moderasi, dan caption audio/dokumen ikut terbaca.

## 📝 Changelog — v1.5.0
- **Baru: Opsi [10] Video Lirik Otomatis (`opsi10_video.js`)** — versi lokal dari alur tutorial reel "code-lyric-oled" oleh [@zackyarta](https://www.instagram.com/reel/Dgl0NL_Ctx1/) (lirik sebagai kode TypeScript di latar OLED, tersinkron vokal), diimplementasikan langsung di bot ini dengan ffmpeg **tanpa API key/Gemini**: menu terminal `[10]` (audio lokal + sumber lirik file `.lrc`/`.srt`/teks polos/ketik langsung/transkrip `whisper` opsional, gaya ketik per kata/per baris, preset 720p–4K 60 fps, konfirmasi `YA`, hasil ke `hasil_video/`) dan perintah chat `!videolirik` (alias `.vidlirik`/`!vlyric`/`.lirikvideo` — kirim/balas audio maks 25 MB, judul di baris perintah, lirik di baris berikutnya; tanpa lirik dicoba transkrip whisper). Renderer menggambar jendela editor OLED (tab `<judul>.ts`, header `async function Judul() {`, nomor baris, kursor coral) dengan keyword coral `#FF5C77`, string amber `#FFD166`, teks putih `#F8FAFC`; kata-kata muncul mengikuti waktu lirik (LRC/whisper akurat per baris, kata di dalam baris dibagi proporsional; teks polos dibagi rata berbobot panjang baris). Filter drawtext diturunkan bertahap (tanpa kursor → per baris) bila lirik sangat panjang, render dikunci satu per proses, dan lirik `%` aman tampil literal (`expansion=none`). Perbedaan dari tutorial: ini implementasi lokal (bukan skill Gemini di HP), dengan tampilan editor datar — efek tilt 3D/refleksi cermin/bloom/scanlines dari prompt tutorial tidak ditiru persis.

## 📝 Changelog — v1.4.0
- **Manajemen grup ala whatsapp-web.js** (padanan Baileys di `opsi3_grup.js`, lihat tabel pemetaan): `.add/.kick/.promote/.demote` kini massal dengan laporan status server per peserta (200/403/404/408/409/419, bot & owner grup tidak bisa dikeluarkan); trio pengaturan WhatsApp `.setmsgadmin` (=`.group`), `.setinfoadmin` (locked/unlocked), `.setaddadmin` (`groupMemberAddMode`); foto grup `.setgcpic/.delgcpic/.gcpic`; `.creategroup/.joingroup/.listgroups`; alias permintaan gabung `.requests/.approverequest/.rejectrequest` di luar `.panel`; `.resetlink` kini menampilkan link baru dan melaporkan error (dulu selalu diklaim berhasil); `.infogrup` menampilkan dibuat/deskripsi/jumlah admin/pengaturan WA, dan ringkasan setting WA juga muncul di terminal menu **[3]**.

## 📝 Changelog — v1.3.1
- **Durasi stiker animasi kini minimal 5 detik, maksimal 1 menit (60 detik)** — sebelumnya maksimal 25 detik tanpa batas bawah. Video/GIF yang di luar rentang ditolak dengan pesan jelas berisi durasi terbaca; durasi dibaca dari metadata WA, dan untuk dokumen/GIF tanpa metadata dari probe ffprobe (`durasiDariBuffer`). Tangga kompresi animasi disesuaikan: durasi penuh sampai 60 dtk dipertahankan selama fps/kualitas yang diturunkan masih membuat webp ≤ 1 MB.

## 📝 Changelog — v1.3.0
**Perbaikan stiker (`opsi2_stiker.js`):**
- **Bug fatal `!a` diperbaiki:** dulu stiker video baru dikirim *setelah* konversi audio selesai, sehingga video tanpa audio/GIF (ffmpeg: `Output file does not contain any stream`) selalu gagal total. Sekarang stiker animasi dikirim duluan; voice note menyusul hanya bila memang ada stream audio (dicek via ffprobe).
- Media dari pesan langsung tidak lagi tertimpa media kutipan yang tidak terkait (foto baru ber-caption `!s` sambil me-reply chat lain); kutipan tetap dipakai untuk mode balas-perintah.
- Wrapper pesan Baileys dibuka rekursif (ephemeral, ViewOnce V2/V2Extension, document-with-caption, edited) — stiker dari pesan sekali-lihat/pesan hilang kini terdeteksi.
- GIF (termasuk `gifPlayback` & dokumen `.gif`) bisa diproses dengan `!s` maupun `!a` sebagai stiker animasi.
- Kompresi animasi bertangga (fps/kualitas/durasi diturunkan otomatis sampai webp ≤ 1 MB); output foto memakai `format=rgba,setsar=1` agar transparansi terjaga.
- Alias perintah baru: `.s`, `!stiker`, `.sticker`, `.a`, `!sa` (dengan batas kata, jadi `!surprise` tidak tertangkap). Pesan error kini menyertakan baris error ffmpeg terakhir di log terminal dan membedakan "ffmpeg tanpa libwebp" dari media rusak.

## 📝 Changelog — v1.2.0
- **Baru: Opsi [9] ADB Console** (`opsi9_adb.js`) — kontrol perangkat sendiri via ADB resmi dari terminal lokal: info perangkat & baterai, screenshot (tersimpan di `hasil_adb/`), install APK, push/pull file, shell (wajib ketik `YA`), uninstall paket, reboot. Perangkat wajib dalam status `device` (authorized); yang `unauthorized`/`offline` ditolak. Menu ini sengaja **tidak** terhubung ke handler chat WhatsApp dan tidak membuat APK apa pun.

## 📝 Changelog — v1.1.0
**Perbaikan:**
- Config grup kini di-cache di memori & ditulis atomik (tmp+rename): dulu file `groups_config.json` dibaca/ditulis ulang pada *setiap* pesan masuk — lambat dan rawan korup. File korup sekarang dicadangkan ke `groups_config.json.korup-*.bak`, bukan langsung ditimpa.
- Metadata grup di-cache 60 detik (sebelumnya `groupMetadata()` = panggilan jaringan berat pada setiap pesan); cache di-invalidate saat anggota grup berubah.
- Kalkulator `!hitung` ditulis ulang sebagai parser aman — tidak lagi memakai `Function()`/eval; mendukung `**`, `sqrt/abs/floor/ceil/round`, dan desimal koma.
- Badwords anti-toxic memakai batas kata (word-boundary) agar tidak false-positive; tracker anti-spam dibersihkan berkala dan di-reset setelah kena warn agar tidak membanjiri warn.
- Anti-delete kini juga melaporkan pesan media yang dihapus (label + caption); perintah bot tidak lagi masuk cache anti-delete.
- Stiker: proses ffmpeg diberi timeout 60 dtk (tidak bisa menggantung selamanya), batas ukuran media 25 MB, format lossy `quality 80` (hasil jauh lebih kecil dari lossless), dukungan ViewOnce & dokumen gambar/video.
- Kirim pesan: validasi nomor 9–15 digit, dukungan spin `{a|b}`, dan retry sekali sebelum berhenti; jalur Cloud API berhenti setelah 3 kegagalan berturut-turut.
- Reconnect memakai backoff eksponensial (2 dtk → maks 30 dtk) alih-alih retry tetap setiap 2 detik; berkas `temp/` basi (>1 jam) dibersihkan otomatis saat start.
- Nomor pairing divalidasi (invalid → fallback QR) dan handler pesan kini mencatat error ke log terminal, bukan diam.
- Input terminal memakai antrian baris sendiri: baris yang diketik/dipipe di antara dua prompt tidak lagi hilang, dan EOF (mis. `Ctrl+D`/pipe habis) keluar dengan bersih alih-alih menggantung.

**Fitur bonus baru:**
- Menu terminal **[8] Tools Bonus** + sub-menu baru di J.A.R.V.I.S: waktu WIB/WITA/WIT, ping, Base64 encode/decode, terjemahan (Google endpoint + fallback MyMemory bila dibatasi), konversi satuan & suhu, fakta/quote acak, info IP detail, cuaca dengan suhu/kelembapan/angin, Wikipedia dengan fallback pencarian.
- Perintah grup: `.cekwarn @user`, `.listwarn`, dan **`.stopspam`** untuk menghentikan spam grup yang sedang berjalan (pengirim spam atau admin). Di terminal, `Ctrl+C` pertama menghentikan spam saja, `Ctrl+C` berikutnya keluar bersih.
- Grup nonaktif tetap bisa memakai J.A.R.V.I.S/stiker seperti sebelumnya; semua fitur panel tetap default `OFF`.

> Catatan perilaku: cache config memuat ulang dari disk otomatis bila `groups_config.json` diubah manual selagi bot berjalan (terdeteksi dari perubahan mtime).

## 📁 Struktur
```
terminal.js       Entry point, menu CLI 1-13 (+dashboard statistik, menu 4 membuka TUI JARVIS), login QR/pairing/Cloud API, graceful shutdown
handler.js        Routing pesan chat WA (urutan tahap handler, dipisah dari terminal.js)
env.js            Loader .env tanpa dependensi (variabel luar menang)
util.js           Normalisasi nomor/JID, spin teks, stream->buffer, delay yang bisa di-abort, rate limiter per pengguna, HTTP bersama ambilHttp (redirect/byte/timeout), exec binary bersama
opsi1_pesan.js    Kirim pesan berantai (delay anti-banned, spin, retry)
opsi2_stiker.js   Foto/GIF/video (animasi 5–60 dtk)/ViewOnce/dokumen/ephemeral -> stiker WhatsApp (ffmpeg + timeout, animasi dikompresi ≤1 MB, audio opsional)
opsi3_grup.js     Moderasi & perintah grup ala whatsapp-web.js (multi-peserta massal, setting WA, foto/buat/gabung grup), anti-delete, cache config atomik + cache metadata
opsi4_jarvis.js   Tools: sysinfo, IP/IP info, Wikipedia, cuaca, kalkulator aman, QR, bonus tools + pintu masuk agen JARVIS di WA
jarvis_dokter.js  Doctor instalasi: diagnosa kesehatan bot, perbaikan aman, cek sintaks, jalankan tes
jarvis_tools.js   Registry tool agen JARVIS bertingkat risiko (baca/tulis/bahaya) untuk grup, WA, file, backup
jarvis_agent.js   Otak agen lokal: perencana native Bahasa Indonesia multi-langkah + mesin Ollama lokal opsional
tui_aplikasi.js   TUI layar penuh otomatis seluruh aplikasi (layar alternatif, header/status, transkrip gulir, input/riwayat, tangkap console.log)
tui_jarvis.js     TUI layar penuh J.A.R.V.I.S (menu 4): banner, ANSI, status bar, riwayat, gulir transkrip, log capture, fallback non-TTY
opsi5_spam.js     Spam terkontrol: spin teks, rotasi pesan, lock anti-double-spam, .stopspam
opsi9_adb.js      ADB Console lokal (menu 9): perangkat sendiri via USB/WiFi debugging
opsi10_video.js   Video Lirik Otomatis (menu 10 + WA !vl ala stiker: caption/balas audio-video, dua langkah 5 menit, dokumen .lrc/.srt): parser LRC/SRT/teks, transkrip whisper opsional, render MP4 OLED code 9:16 via ffmpeg ke hasil_video/, antrean FIFO render
opsi11_backup.js  Backup sesi + groups_config.json (+ .env) -> backup/*.zip (ZIP STORE manual, menu 11)
opsi12_downloader.js Media Downloader WA !tt/!ig/!yt/!ytmp3 via yt-dlp opsional
opsi13_ai.js      AI Chatbot opsional .ai/.gpt/.gemini via HTTP Gemini/OpenAI (API key di .env)
opsi14_games.js   Mini-games grup + skor/leaderboard, AFK, remind, jadwal salat
opsi15_media_efek.js Meme teks, removebg chroma, efek audio nightcore/bass/chipmunk (ffmpeg)
opsi16_broadcast.js Broadcast owner ke semua grup + jadwal harian + log aktivitas ke owner
opsi17_rpg.js     Leveling XP/pangkat + ekonomi koin RPG grup (.daily/.work/.slot/.transfer/.profile)
opsi18_dokumen.js Konverter dokumen: img2pdf, gabung PDF, kompres PDF/video
opsi19_monitor.js Health monitor reconnect sesi macet (jaring pengaman)
dashboard.js      Web dashboard browser (HTTP bawaan Node, nyala otomatis di 127.0.0.1:3000 / menu 12 / npm run web: semua fitur terminal [1]–[13], unggah berkas, unduh hasil, job latar)
dashboard_fitur.js Helper dashboard tanpa dependensi: pengelola unggahan streaming + sanitasi nama/ekstensi, pengelola job latar (video lirik/OSINT)
web_wa.js         Web WA bergaya WhatsApp (/wa): gerbang sesi cookie HMAC + cek WA ONLINE, halaman login QR/pairing/Cloud API, UI chat, API, riwayat chat in-memory
opsi20_osint.js   OSINT scanner username/email via binary eksternal user-scanner (menu 13 + WA .osint)
ecosystem.config.js Konfigurasi PM2 (24/7, restart backoff) | Dockerfile: image Docker (Node 20 + ffmpeg + yt-dlp)
android-app/      Proyek Android (Java): MainActivity + Foreground Service + boot autostart | scripts/buat-apk.sh: build APK universal multi-ABI (snapshot di tag rilis)
.env.example      Contoh konfigurasi .env (salin menjadi .env)
groups_config.json  Konfigurasi per-grup (otomatis, gitignored)
test/bot.test.js  Unit test pure functions & fake-sock integration (npm test)
test/jarvis-agent.test.js  Tes agen JARVIS, dokter, guardrail, dan alur WA
test/jarvis-tui.test.js    Tes utilitas & fallback TUI JARVIS
test/tui-aplikasi.test.js  Tes TUI layar penuh aplikasi: layout, QR, console capture, input/riwayat, opt-out
test/dashboard-lengkap.test.js Tes dashboard fitur penuh: upload/download aman, JARVIS, spam, akun, ADB, video, OSINT, backup
test/dashboard-fitur.test.js  Tes helper dashboard: sanitasi nama berkas, batas unggah, pembersihan, pemangkasan job
test/web-wa.test.js        Tes Web WA: gerbang login/WA ONLINE, cookie sesi & redirect pertama, riwayat/kirim chat, validasi target, token/CSRF, XSS
docs/gambar/      Banner & tangkapan layar README (data demo)
```

## 💡 Tips
- Tampilan layar penuh: `PgUp`/`PgDn` gulir transkrip, `↑`/`↓` riwayat input, `Ctrl+L` gambar ulang; nonaktifkan TUI otomatis aplikasi dengan `WA_TUI=0` bila perlu mode baris biasa.
- Berhenti: `Ctrl + C` (saat spam berjalan dari terminal/grup: tekan sekali untuk menghentikan spamnya saja, tekan lagi untuk keluar bersih; di mode J.A.R.V.I.S membatalkan konfirmasi/mengosongkan input lebih dulu)
- Ganti nomor: menu **[6] → [3] Hapus akun**, atau hapus manual folder profil di `~/wa-sesi-pribadi/<nama-profil>` lalu jalankan ulang.
- Folder `auth_info/` & `sesi_wa/` adalah sisa sesi lama yang sudah tidak dipakai versi ini.
