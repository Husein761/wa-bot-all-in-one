# 🤖 WA Bot Terminal — All-in-One

Bot WhatsApp berbasis Node.js + [Baileys](https://github.com/WhiskeySockets/Baileys) dengan menu interaktif di terminal: kirim pesan berantai, stiker, manajemen grup per-grup, tools J.A.R.V.I.S, dan video lirik otomatis — tanpa API key.

## 👨‍💻 Pembuat
- **Pembuat tools:** Husein761 — [github.com/Husein761](https://github.com/Husein761)
- **Instagram:** [@hsnn.2014](https://www.instagram.com/hsnn.2014/) — https://www.instagram.com/hsnn.2014/

## ✨ Fitur

### Menu Terminal (`node terminal.js`)
| Menu | Fungsi |
|---|---|
| **[1] Kirim Pesan** | Kirim pesan ke nomor/grup (delay acak 1–8 dtk antar pesan, maks 50×) — via Baileys atau WhatsApp Cloud API |
| **[2] Stiker** | Info perintah stiker (`!s`/`.s`/`!stiker`/`.sticker` untuk foto & GIF, `!a`/`.a`/`!sa` untuk video/GIF **5–60 dtk (min 5 detik, maks 1 menit)** — video tanpa audio tetap jadi stiker animasi, voice note hanya bila ada audio) |
| **[3] Manajemen Grup** | Atur per-grup: aktif/nonaktif, anti-link/channel/forward/virtex/spam/delete/toxic, batas warn, badwords, welcome & leave message, auto-terima permintaan gabung. Semua fitur detail (termasuk auto-kick per aturan) diatur lengkap lewat panel **`.penel`** di chat grup. Pengaturan grup WhatsApp ala [whatsapp-web.js](https://github.com/wwebjs/whatsapp-web.js) (padanan Baileys-nya): `.setmsgadmin/.setinfoadmin/.setaddadmin`, foto grup, `.creategroup/.joingroup/.listgroups`, multi-tambah/kick/promote/demote anggota — lihat tabel pemetaan di bawah. **Manajemen grup hanya bisa diakses untuk grup tempat bot sudah jadi admin**: menu terminal `[3]` hanya menampilkan grup bot-admin, dan di grup lain panel `.penel`, perintah manajemen, serta moderasi otomatis (hapus/warn/kick) nonaktif — bot tidak menumpuk warn yang tak bisa dieksekusi. Jadikan bot admin dulu (Info Grup → Anggota) agar grupnya muncul. Tool non-manajemen (`!s`/`!a`, Jarvis, `.spam`) tetap jalan di semua grup |
| **[4] J.A.R.V.I.S** | Cek sistem, IP publik, Wikipedia (fallback pencarian), cuaca detail, kalkulator aman, QR code, waktu, terjemahan, konversi satuan |
| **[5] Spam** | Spam pesan terkontrol ke nomor/grup: mode 1 pesan sama atau mode 2 bergilir dari daftar, dukungan variasi acak `{halo|hai|hei}`, delay acak anti-banned (min 2 dtk), maks 100×, wajib konfirmasi ketik `YA`. Hanya mode QR/Pairing (bukan Cloud API); `Ctrl+C` sekali menghentikan spam tanpa mematikan bot, `Ctrl+C` lagi keluar bersih |
| **[6] Ganti/Tambah/Hapus Akun** | Sub-menu multi-akun: `[1]` ganti ke akun yang sudah ada, `[2]` tambah akun baru, `[3]` **hapus akun permanen** (wajib ketik nama akun untuk konfirmasi; menghapus akun aktif otomatis menutup sesi lalu meminta pilih akun lain/buat baru) |
| **[7]/[0]** | Refresh status / keluar |
| **[8] Tools Bonus** | Waktu WIB/WITA/WIT, ping internet, Base64 encode/decode, terjemahan, konversi satuan/suhu, fakta acak, quote, info IP (ISP/kota/negara) — semua tanpa API key |
| **[9] ADB Console** | Kontrol perangkat **milik sendiri** lewat ADB resmi (`adb`): daftar perangkat authorized, info, screenshot, install APK, push/pull file, shell, uninstall paket, reboot. **Hanya dari terminal lokal** (tidak bisa dipicu lewat chat WA), perangkat harus mengaktifkan USB/WiFi debugging & mengetuk "Izinkan" di perangkat itu. Ini **bukan** RAT/APK implant — tidak ada APK yang dibuat/disuntikkan |
| **[10] Video Lirik Otomatis** | Buat MP4 vertikal 9:16 bergaya "code lyric OLED" dari file audio lokal + lirik: latar hitam editor kode, header `async function Judul() {`, tiap baris lirik jadi panggilan kode `kata("…");` dengan keyword coral `#FF5C77` & string amber `#FFD166`, nomor baris, dan kursor ketik yang muncul sinkron waktu lirik (per kata atau per baris). Sumber lirik: file **.lrc**/.srt bertimestamp, file teks polos (dibagi rata berbobot panjang baris, bisa diberi jeda awal), ketik langsung di terminal, atau **transkrip otomatis whisper** bila binary `whisper` terinstall. Preset ukuran 720p/1080p (30/60 fps) sampai 2160×3840 60 fps ala tutorial. Hasil di `hasil_video/`. Render lokal via ffmpeg — tidak butuh API key/Gemini; dari WA pakai **`!vl`** ala stiker (caption/balas audio-video, atau dua langkah 5 menit) |

### Perintah di Chat WhatsApp
Ketik **`.menu`** di grup atau di chat pribadi ke nomor bot untuk daftar lengkap. Ringkasnya:
- **Grup (admin):** `.penel` (panel admin — lihat & atur semua fitur di bawah ini), `.antilink/.antichannel/.antiforward/.antivirtex/.antispam/.antidelete/.antitoxic/.antisticker/.antimedia/.antimention/.antitelepon/.antiemoji/.welcome on|off`, `.setwelcome/.setleave`, `.setwarn`, `.addbadword/.delbadword`, `.warn/.resetwarn/.cekwarn @user`, `.listwarn`, `.tagall`, `.hidetag`, `.group open|close`, `.setmsgadmin/.setinfoadmin/.setaddadmin on|off`, `.gcname/.gcdesk`, `.setgcpic` (balas foto)`/.delgcpic/.gcpic`, `.add 628xxx,628yyy`, `.kick/.promote/.demote @user @user2` (banyak sekaligus), `.linkgc/.resetlink`, `.ownergc`, `.requests/.approverequest/.rejectrequest`, `.creategroup Nama | 628xxx,628yyy`, `.joingroup <link/kode>`, `.listgroups`, `.vote`, `.infogrup`, `.leave`, `.spam <jumlah> [@user] <pesan>` (khusus admin grup, maks 25×, delay 3–8 dtk — spam ke user yang ditag, atau ke grup bila tanpa tag), `.stopspam` (hentikan spam yang berjalan — oleh pengirimnya atau admin)
- **Grup (semua anggota):** `!s` (alias `.s`, `!stiker`, `.sticker` — foto/ViewOnce/dokumen gambar/GIF→stiker), `!a` (alias `.a`, `!sa` — video/GIF/ViewOnce→stiker animasi, + voice note bila ada audio; video bisu tetap jadi stiker tanpa voice note), `.rvo` (buka ViewOnce). Stiker animasi dari video/GIF wajib **5–60 detik** — di bawah 5 dtk atau di atas 1 menit ditolak dengan pesan alasannya
- **J.A.R.V.I.S & Bonus:** `!sysinfo`, `!ip`, `!ping`, `!wiki <topik>`, `!cuaca <kota>`, `!hitung <rumus>`, `!joke`, `!qr <teks/link>`, `!waktu`, `!tr <kode> <teks>` (tanpa kode = ke Indonesia), `!konversi <angka> <dari> <ke>` (panjang/berat/waktu/data/suhu — contoh `!konversi 10 km m`), `!base64 <teks>`, `!unbase64 <kode>`, `!ipinfo [ip/domain]`, `!fakta`, `!quote`
- **Video Lirik Otomatis (Opsi 10) — ala stiker:** `!vl Judul Lagu` (alias `!videolirik`, `.vidlirik`, `!lirikvideo`, `!lirik`) — kirim audio/video dengan caption perintah + lirik di baris berikutnya, **atau balas pesan audio/video** dengan perintah yang sama, **atau dua langkah**: ketik `!vl Judul` dulu lalu kirim lirik multi-baris / file **.lrc/.srt** yang dibalas `!vl` & audionya dalam 5 menit (`!vl batal` membatalkan) — bot membalas MP4 9:16 "OLED code lyric" (maks media 25 MB). Lirik polos dibagi rata mengikuti durasi audio; LRC/SRT bertimestamp tersinkron tepat. Tanpa lirik, bot mentranskrip vokal otomatis bila `whisper` terinstall di server. Juga terdaftar di menu `.menu` grup dan dikecualikan dari moderasi grup

## 📋 Persyaratan
- Node.js 18+
- **ffmpeg** terinstall (untuk stiker) — Linux: `sudo apt install -y ffmpeg`, Termux: `pkg install -y ffmpeg`
- **adb** (opsional, hanya untuk menu **[9] ADB Console**) — Linux: `sudo apt install -y adb`, Termux: `pkg install android-tools`, atau pakai platform-tools resmi & set env `ADB_PATH`
- **whisper** (opsional, hanya untuk sumber lirik "transkrip otomatis" di menu **[10]** / chat `!videolirik` tanpa lirik) — `pip install openai-whisper`; model default `small` (ganti via env `WHISPER_MODEL`, binary lain via `WHISPER_PATH`). Tanpa whisper tetap bisa memakai file LRC/SRT/teks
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
1. Pilih/buat profil sesi (nama tanpa spasi, misal `akun_utama`), lalu pilih metode tautan:
   - **`1`** — Scan QR code di terminal
   - **`2`** — Pairing code: masukkan nomor (awalan `62…`), lalu input 8 digit kode di WA → *Perangkat Tertaut → Tautkan dengan nomor telepon saja*
   - **`3`** — WhatsApp Business Cloud API: masukkan Phone Number ID & Access Token dari Meta Developer
2. Setelah terhubung status berubah menjadi **`ONLINE ✅`** dan menu 1–6 aktif (menu **[8] Tools Bonus**, **[9] ADB Console** & **[10] Video Lirik** juga bisa dipakai sebelum/sesudah login WA — render video bersifat lokal, hasilnya di folder `hasil_video/`).

> Versi Graph API Cloud bisa diganti lewat env `WA_CLOUD_API_VERSION` (default `v21.0`), mis. `WA_CLOUD_API_VERSION=v23.0 npm start`. Nomor pairing & tujuan pesan dinormalisasi otomatis (awalan `08…` → `62…`) dan divalidasi 9–15 digit.
3. **Auto-login:** sesi tersimpan di `~/wa-sesi-pribadi/<nama-profil>/` — jalankan berikutnya cukup `node terminal.js` dan pilih profil yang sama. Bila profil itu sesinya sudah tertaut (tersimpan `creds.me`), tampilan pilih metode / scan QR / pairing **tidak muncul lagi** — bot langsung masuk menu dan menyambung di latar belakang; tampilan hubungkan perangkat hanya untuk akun baru atau pairing yang belum selesai. Token Cloud API disimpan sebagai `api_config.json` di folder sesi tersebut; **jaga kerahasiaannya**.

## ⚙️ Konfigurasi Grup
Pengaturan per-grup tersimpan di `groups_config.json` (dibuat otomatis). Bisa diubah dari menu terminal **[3]** atau lewat perintah `.`-di chat.

### 🖥️ Panel Admin (`.penel`)
Ketik **`.penel`** (alias `.panel`) di grup — khusus admin. Panel menampilkan status semua fitur dan cara mengubahnya, misalnya `.penel antilink on`, `.penel kicklink on`, `.penel autoapprove on`, `.penel welcome off`; `.penel reset` mematikan semua fitur panel. Daftar pilihan aturan yang bisa diaktifkan satu per satu:
- **Anti pelanggaran** (hapus pesan + beri warn, kick saat batas warn tercapai): `antilink`, `antichannel`, `antiforward`, `antivirtex`, `antispam`, `antitoxic`, `antisticker`, `antimedia`, `antimention` (tag ≥5 orang/`@all`), `antitelepon` (nomor HP), `antiemoji` (emoji >10).
- **Kick langsung** (auto-keluarkan dari grup tanpa warn saat melanggar): `kicklink`, `kickchannel`, `kickforward`, `kickvirtex`, `kickspam`, `kicktoxic`, `kicksticker`, `kickmedia`, `kickmention`, `kicktelepon`, `kickemoji`. Kick langsung tetap aktif walau anti pasangannya off.
- **Auto-terima gabung** (`autoapprove`): menyalakan mode *Persetujuan Bergabung* WhatsApp dan otomatis menyetujui setiap permintaan gabung yang masuk. Tanpa mengaktifkan ini, permintaan pending bisa dikelola manual lewat `.penel requests` / `.penel approve [@user]` / `.penel reject @user`.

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
| `getGroupMembershipRequests()` / `approve…` / `reject…` | `.requests`, `.approverequest [@user\|semua]`, `.rejectrequest @user` (juga via `.penel`) |
| `owner` / `createdAt` / `description` / `participants` | `.ownergc`, dan `.infogrup` kini menampilkan tanggal dibuat, deskripsi, jumlah admin, serta status pesan/info/tambah-anggota/persetujuan-gabung WhatsApp (juga terlihat di ringkasan terminal menu **[3]**) |
| `leave()` | `.leave` |
| `client.createGroup()` | `.creategroup Nama \| 628xxx,628yyy` — bot menyapa grup baru & membagikan linknya di chat asal |
| `client.acceptInvite()` (`joinGroupByInviteCode`) | `.joingroup <link/kode>` |
| `client.getChats()` (grup) | `.listgroups` — nama, jumlah anggota & ID tiap grup bot |

Bot yang diaktifkan per-grup (`is_allowed`) akan: memoderasi pelanggaran yang aktif (dengan sistem warn → kick saat mencapai batas, atau langsung kick untuk aturan `kick*` yang aktif), menampilkan pesan yang dihapus (anti-delete), menyambut anggota baru, dan — bila `autoapprove` aktif — menerima permintaan gabung secara otomatis.

> **Semua fitur panel default `OFF`** untuk grup baru — tidak ada moderasi/kick/sambutan yang berjalan sebelum admin menyalakannya manual lewat `.penel`, dan semuanya bisa dimatikan lagi kapan saja (`.penel <fitur> off` atau `.penel reset`). Pengaturan grup lama yang sudah tersimpan tidak diubah — panel hanya menambah field baru yang default-nya `OFF`.

## 🛠️ Pengembangan
```bash
npm run check   # validasi sintaks semua file JS
npm test        # unit test (node --test) + npm run check
```

## 📝 Changelog — v1.6.1
- **Perbaikan login berulang:** akun yang sudah login tidak lagi diminta login kembali setiap start (tampilan pilih metode / scan QR / pairing code tidak muncul). Penyebabnya `creds.registered` Baileys 7 tetap `false` di disk meski penautan selesai, sehingga sesi lama terdeteksi sebagai sesi baru. Status login kini ditentukan dari `creds.me`/`account` tersimpan (`sesiSudahLogin` di `util.js`); pairing yang baru diminta tapi belum ditautkan (placeholder `me.name '~'`) tetap dianggap belum login dan tetap menampilkan cara menghubungkan perangkat.

## 📝 Changelog — v1.6.0
- **Opsi [10] Video Lirik kini bisa diakses lewat WA seperti stiker (`opsi10_video.js`):** alias pendek **`!vl`**/`.vl`/`!lirik` (selain `!videolirik`/`.vidlirik`/`!lirikvideo`/`!vlyric`); sumber media kini juga **pesan video** & dokumen video (stream audionya diambil saat render, dicek dulu ada audionya via ffprobe) selain audio/dokumen audio; **alur dua langkah tanpa wajib quoted** — ketik `!vl Judul` dulu, bot mengingat judul/lirik per (chat, pengirim) selama 5 menit, lalu lirik multi-baris susulan, file **.lrc/.srt/.txt** yang dibalas `!vl`, dan audio/video susulan langsung dirender (`!vl batal` membatalkan; pesan obrolan satu baris tidak tertelan pending); parser lirik menyatu (`uraiLirik`: LRC → SRT → teks polos); cek ffmpeg & kunci render kini diperiksa **sebelum** mengunduh media (ala stiker), ukuran `fileLength` Long-like dibaca benar. Di grup: `!vl` dkk. terdaftar di menu **`.menu`** dan di `RE_PERINTAH_BOT` sehingga lirik panjang tidak kena anti-virtex/moderasi, dan caption audio/dokumen ikut terbaca.

## 📝 Changelog — v1.5.0
- **Baru: Opsi [10] Video Lirik Otomatis (`opsi10_video.js`)** — versi lokal dari alur tutorial reel "code-lyric-oled" oleh [@zackyarta](https://www.instagram.com/reel/Dgl0NL_Ctx1/) (lirik sebagai kode TypeScript di latar OLED, tersinkron vokal), diimplementasikan langsung di bot ini dengan ffmpeg **tanpa API key/Gemini**: menu terminal `[10]` (audio lokal + sumber lirik file `.lrc`/`.srt`/teks polos/ketik langsung/transkrip `whisper` opsional, gaya ketik per kata/per baris, preset 720p–4K 60 fps, konfirmasi `YA`, hasil ke `hasil_video/`) dan perintah chat `!videolirik` (alias `.vidlirik`/`!vlyric`/`.lirikvideo` — kirim/balas audio maks 25 MB, judul di baris perintah, lirik di baris berikutnya; tanpa lirik dicoba transkrip whisper). Renderer menggambar jendela editor OLED (tab `<judul>.ts`, header `async function Judul() {`, nomor baris, kursor coral) dengan keyword coral `#FF5C77`, string amber `#FFD166`, teks putih `#F8FAFC`; kata-kata muncul mengikuti waktu lirik (LRC/whisper akurat per baris, kata di dalam baris dibagi proporsional; teks polos dibagi rata berbobot panjang baris). Filter drawtext diturunkan bertahap (tanpa kursor → per baris) bila lirik sangat panjang, render dikunci satu per proses, dan lirik `%` aman tampil literal (`expansion=none`). Perbedaan dari tutorial: ini implementasi lokal (bukan skill Gemini di HP), dengan tampilan editor datar — efek tilt 3D/refleksi cermin/bloom/scanlines dari prompt tutorial tidak ditiru persis.

## 📝 Changelog — v1.4.0
- **Manajemen grup ala whatsapp-web.js** (padanan Baileys di `opsi3_grup.js`, lihat tabel pemetaan): `.add/.kick/.promote/.demote` kini massal dengan laporan status server per peserta (200/403/404/408/409/419, bot & owner grup tidak bisa dikeluarkan); trio pengaturan WhatsApp `.setmsgadmin` (=`.group`), `.setinfoadmin` (locked/unlocked), `.setaddadmin` (`groupMemberAddMode`); foto grup `.setgcpic/.delgcpic/.gcpic`; `.creategroup/.joingroup/.listgroups`; alias permintaan gabung `.requests/.approverequest/.rejectrequest` di luar `.penel`; `.resetlink` kini menampilkan link baru dan melaporkan error (dulu selalu diklaim berhasil); `.infogrup` menampilkan dibuat/deskripsi/jumlah admin/pengaturan WA, dan ringkasan setting WA juga muncul di terminal menu **[3]**.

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
terminal.js       Entry point, menu CLI 1-10, login QR/pairing/Cloud API, graceful shutdown
util.js           Normalisasi nomor/JID, spin teks, stream->buffer, delay yang bisa di-abort
opsi1_pesan.js    Kirim pesan berantai (delay anti-banned, spin, retry)
opsi2_stiker.js   Foto/GIF/video (animasi 5–60 dtk)/ViewOnce/dokumen/ephemeral -> stiker WhatsApp (ffmpeg + timeout, animasi dikompresi ≤1 MB, audio opsional)
opsi3_grup.js     Moderasi & perintah grup ala whatsapp-web.js (multi-peserta massal, setting WA, foto/buat/gabung grup), anti-delete, cache config atomik + cache metadata
opsi4_jarvis.js   Tools: sysinfo, IP/IP info, Wikipedia, cuaca, kalkulator aman, QR, bonus tools
opsi5_spam.js     Spam terkontrol: spin teks, rotasi pesan, lock anti-double-spam, .stopspam
opsi9_adb.js      ADB Console lokal (menu 9): perangkat sendiri via USB/WiFi debugging
opsi10_video.js   Video Lirik Otomatis (menu 10 + WA !vl ala stiker: caption/balas audio-video, dua langkah 5 menit, dokumen .lrc/.srt): parser LRC/SRT/teks, transkrip whisper opsional, render MP4 OLED code 9:16 via ffmpeg ke hasil_video/
groups_config.json  Konfigurasi per-grup (otomatis, gitignored)
test/bot.test.js  Unit test pure functions & fake-sock integration (npm test)
```

## 💡 Tips
- Berhenti: `Ctrl + C` (saat spam berjalan dari terminal/grup: tekan sekali untuk menghentikan spamnya saja, tekan lagi untuk keluar bersih)
- Ganti nomor: menu **[6] → [3] Hapus akun**, atau hapus manual folder profil di `~/wa-sesi-pribadi/<nama-profil>` lalu jalankan ulang.
- Folder `auth_info/` & `sesi_wa/` adalah sisa sesi lama yang sudah tidak dipakai versi ini.
