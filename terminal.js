// Muat .env PALING PERTAMA — modul lain (mis. opsi3_grup membaca
// WA_GROUPS_CONFIG) membaca process.env saat dimuat.
require('./env').muatEnv();
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { kirimPesanAman } = require('./opsi1_pesan');
const { cekFFmpeg } = require('./opsi2_stiker');
// Routing pesan WA kini di handler.js — terminal hanya memakai yang ini:
const { loadG, getG, updG, prosesMemberGrup, prosesPesanDihapus, prosesPermintaanGabung, invalidasiMetadataGrup, botAdalahAdmin, prosesGrupKedaluwarsa, prosesIntroKedaluwarsa } = require('./opsi3_grup');
const { getSystemStatus, getPublicIP, getWikipedia, getCuaca, hitungMatematika, getWaktu, encodeBase64, decodeBase64, konversiSatuan, translateText, getFakta, getQuote, getIpInfo } = require('./opsi4_jarvis');
const { prosesAgenCerdas, modelOllama } = require('./jarvis_agent');
const { daftarTool } = require('./jarvis_tools');
const { jalankanTuiJarvis, teksEntriAwal, teksBantuanTui, uraikanPerintahTui } = require('./tui_jarvis');
const { pasangTuiAplikasi, bisaPakaiTuiAplikasi } = require('./tui_aplikasi');
const { version: VERSI_BOT } = require('./package.json');
const { kirimSpam, hentikanSemuaSpam, adaSpamAktif } = require('./opsi5_spam');
const { cekAdb, daftarPerangkat, ambilInfoPerangkat, screenshot, installApk, pushFile, pullFile, shellPerangkat, rebootPerangkat, uninstallPaket, namaPaketValid } = require('./opsi9_adb');
const { buatVideoLirik, cekFFmpegVideo, cekWhisper, transkripOtomatis, uraiLrc, uraiSrt, bagiWaktuRata, durasiAudioFile, slugJudul } = require('./opsi10_video');
const { buatBackup } = require('./opsi11_backup');
const { cekYtDlp } = require('./opsi12_downloader');
const { aiTerkonfigurasi } = require('./opsi13_ai');
const { kirimLogKeOwner, logPerubahanKeanggotaanBot } = require('./opsi16_broadcast');
const { prosesBatchPesan } = require('./handler');
const { buatServerDashboard } = require('./dashboard');
const { buatTokoChatWa } = require('./web_wa');
const { jalankanMonitor } = require('./opsi19_monitor');
const { execFile } = require('child_process');
const { cekUserScanner, jalankanScanOsint, formatHasilOsint, validasiUsername, validasiEmail, TEKS_TANPA_SCANNER } = require('./opsi20_osint');
const { normalisasiNomor, normJid, jidDariTarget, spinTeks, pasangFilterLogLibsignal, pasangAntrianLogPrompt, tentukanDirSesi, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin, sudahTerhubungWA, ambilStatistik, ambilHttp, tanggalYmdValid, renderQrBraille } = require('./util');

// Redam log rutin libsignal ("Closing session" per sesi Signal) yang mengotori terminal.
pasangFilterLogLibsignal();

let rl = null;
let tuiApp = null;
let modeAplikasi = 'menu';
let jarvisKonfirmasiAktif = false;
let tuiAktif = false;
let pemulihTui = null;
let penangkapLogTui = null;
// Panel Docker (KiosPanel/Pterodactyl/PM2 non-TTY) menjalankan bot tanpa TTY
// interaktif dan stdin bisa langsung EOF. Dalam mode ini bot:
//  - tidak menunggu prompt akun/metode login (auto QR / WA_BOT_METODE),
//  - tidak exit saat stdin EOF (hanya berhenti lewat SIGTERM/SIGINT/menu 0),
//  - tetap menerima baris perintah via stdin bila panel menyediakannya.
const modeHeadless = process.env.WA_BOT_HEADLESS === '1' || !process.stdin.isTTY;
// Antrian baris manual: rl.question membuang baris yang tiba di antara dua prompt
// (mis. saat input dipipe sekaligus). Di sini baris di-buffer sampai ditanya.
const antrianBaris = [];
const antrianPenanya = [];
let masukanTutup = false;
let promptAktif = false;
const antrianLogPrompt = pasangAntrianLogPrompt(
  () => Boolean(penangkapLogTui) || tuiAktif || (promptAktif && process.stdin.isTTY),
  {
    tangkap: (metode, args) => {
      if (typeof penangkapLogTui !== 'function') return false;
      penangkapLogTui(metode, args);
      return true;
    }
  }
);
function pasangRl() {
  masukanTutup = false;
  rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('line', (line) => {
    promptAktif = false;
    antrianLogPrompt.flush();
    if (antrianPenanya.length) antrianPenanya.shift()(line);
    else antrianBaris.push(line);
  });
  rl.on('close', () => {
    masukanTutup = true;
    promptAktif = false;
    antrianLogPrompt.flush();
    if (tuiAktif) return;
    // Headless/panel: EOF stdin BUKAN alasan mematikan bot 24 jam. Selesaikan
    // prompt yang sedang menunggu dengan baris kosong agar loop menu berhenti
    // rapi; proses tetap hidup selama soket WA/dashboard berjalan.
    if (modeHeadless) {
      while (antrianPenanya.length) {
        const jawab = antrianPenanya.shift();
        try { jawab(''); } catch (_) {}
      }
      return;
    }
    // Jangan potong aksi async yang sedang berjalan bila masih ada baris
    // ter-buffer yang menunggu giliran prompt berikutnya (mis. input dipipe).
    if (!sedangKeluar && !antrianBaris.length) { sedangKeluar = true; process.exit(0); }
  });
  try { process.stdin.resume(); } catch (_) {}
}
function tutupRlSementara() {
  if (!rl) return;
  const lama = rl;
  rl = null;
  try {
    lama.removeAllListeners('line');
    lama.removeAllListeners('close');
    lama.close();
  } catch (_) {}
}
const tanya = (q) => {
  if (tuiApp) {
    return tuiApp.tanya(q).then((v) => (v == null ? '' : v));
  }
  return new Promise((res) => {
    process.stdout.write(q);
    promptAktif = true;
    const jawab = (line) => { promptAktif = false; res(line); };
    if (antrianBaris.length) jawab(antrianBaris.shift());
    else if (masukanTutup) {
      if (modeHeadless) { promptAktif = false; res(''); }
      else process.exit(0);
    }
    else antrianPenanya.push(jawab);
  });
};

// WA_SESSION_DIR didahulukan; fallback otomatis bila HOME read-only (panel).
const SESSIONS_DIR = tentukanDirSesi({
  onFallback: (dipilih, diminta) => console.log('[SESI] ⚠️ Folder sesi ' + diminta + ' tidak bisa ditulis — memakai ' + dipilih + '. Set WA_SESSION_DIR untuk lokasi persisten.')
});

let sock = null;
let apiConfig = null;
let akunAktif = null;
let statusBot = 'Menghubungkan di latar belakang...';
let menuSudahJalan = false;
let metodeLogin = null;
let nomorPairing = null;
let sudahMintaKode = false;
let sedangGantiAkun = false;
let perluLoginBaru = false;
let generasiSoket = 0;
let percobaanSambung = 0;
let sedangKeluar = false;
let timerSambungUlang = null;
let sudahBackupOtomatis = false;
let sudahPasangTimerExpired = false;
let sudahPasangMonitor = false;
let qrTerbaru = null;
let kodePairingTerbaru = null;
let generasiMenu = 0;
let aksiAkunDashboardBerjalan = false;
let serverDashboard = null;
// Dipasang menu [6] "Hubungkan perangkat" agar start() langsung menjalankan
// alur tautan (pilih metode + buat soket), bukan menunda ke menu tanpa WA.
let paksaHubungkan = false;
// Riwayat obrolan ringan untuk website WhatsApp Web lokal (/wa) — hanya di
// memori proses, diisi dari event messages.upsert/messaging-history.set.
const tokoChatWa = buatTokoChatWa();

function initTuiAplikasi() {
  if (modeHeadless || !bisaPakaiTuiAplikasi()) {
    pasangRl();
    return;
  }
  tuiApp = pasangTuiAplikasi({
    header: () => headerTuiAplikasi(),
    onCtrlC: () => {
      // Di mode J.A.R.V.I.S: Ctrl+C membatalkan konfirmasi / membersihkan
      // input lebih dulu, persis seperti TUI J.A.R.V.I.S mandiri.
      if (modeAplikasi === 'jarvis' && tuiApp) {
        if (jarvisKonfirmasiAktif && tuiApp.batalkanPrompt('')) return;
        if (tuiApp.kosongkanBuffer()) return;
      }
      tutupBersih('SIGINT');
    },
    onEOF: () => { tutupBersih('EOF'); }
  });
}
initTuiAplikasi();

// Ctrl+C pertama saat spam berjalan = hentikan spam saja; tanpa spam = keluar bersih.
async function tutupBersih(sinyal) {
  if (adaSpamAktif()) {
    const n = hentikanSemuaSpam();
    console.log('\n🛑 Spam dihentikan (' + n + ' target). Tekan Ctrl+C lagi untuk keluar.');
    antrianLogPrompt.flush();
    return;
  }
  if (sedangKeluar) return;
  sedangKeluar = true;
  if (tuiApp) {
    const app = tuiApp;
    tuiApp = null;
    try { app.tutup(); } catch (_) {}
  }
  if (typeof pemulihTui === 'function') {
    const pulihkan = pemulihTui;
    pemulihTui = null;
    try { pulihkan(); } catch (_) {}
  }
  console.log('\n👋 Menutup bot (' + sinyal + ')...');
  if (timerSambungUlang) { clearTimeout(timerSambungUlang); timerSambungUlang = null; }
  try { if (serverDashboard) serverDashboard.close(); } catch (_) {}
  try { if (rl) rl.close(); } catch (_) {}
  try { if (sock) sock.end(undefined); } catch (_) {}
  antrianLogPrompt.flush();
  process.exit(0);
}
process.on('SIGINT', () => tutupBersih('SIGINT'));
process.on('SIGTERM', () => tutupBersih('SIGTERM'));

// Bersihkan berkas temp basi (QR/stiker yang tertinggal lebih dari 1 jam).
function hapusTempLama() {
  try {
    const dir = path.join(__dirname, 'temp');
    if (!fs.existsSync(dir)) return;
    const batas = Date.now() - 60 * 60 * 1000;
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      try { if (fs.statSync(p).mtimeMs < batas) fs.unlinkSync(p); } catch (_) {}
    }
  } catch (_) {}
}

// Lewat ambilHttp bersama: kini ada timeout (dulu koneksi macet menggantung
// pengiriman selamanya), batas ukuran respons, dan JSON.parse yang aman —
// dulu respons 2xx non-JSON melempar di dalam event 'end' dan menjatuhkan
// seluruh proses bot.
async function kirimViaCloudAPI(phoneId, token, target, teks) {
  const nomorTujuan = String(target).replace(/[^0-9]/g, '');
  const payload = JSON.stringify({
    messaging_product: 'whatsapp',
    to: nomorTujuan,
    type: 'text',
    text: { body: teks }
  });
  const versiApi = /^[a-zA-Z0-9.]+$/.test(process.env.WA_CLOUD_API_VERSION || '') ? process.env.WA_CLOUD_API_VERSION : 'v21.0';
  const url = 'https://graph.facebook.com/' + versiApi + '/' + encodeURIComponent(String(phoneId)) + '/messages';
  const res = await ambilHttp(url, {
    metode: 'POST',
    body: payload,
    timeoutMs: 20000,
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json'
    }
  });
  const data = res.body.toString('utf8');
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status + ': ' + data.slice(0, 300));
  try { return JSON.parse(data); } catch (_) { return { status: res.status, data: data.slice(0, 300) }; }
}

function cetakHeader() {
  console.log('\n====================================================');
  console.log('       🤖 WA BOT TERMINAL - ALL-IN-ONE (JSON)       ');
  console.log('====================================================');
  console.log(' Akun Aktif     : ' + (akunAktif || '-'));
  console.log(' Status Koneksi : ' + statusBot);
  const stDasbor = ambilStatistik();
  let jmlGrupCfg = 0;
  try { jmlGrupCfg = Object.keys(loadG()).length; } catch (_) {}
  console.log(' Statistik      : pesan ' + stDasbor.pesan + ' • stiker ' + stDasbor.stiker + ' • video lirik ' + stDasbor.videoLirik + ' • downloader ' + stDasbor.downloader + ' • AI ' + stDasbor.ai + ' • games ' + stDasbor.games + ' • efek ' + stDasbor.mediaEfek + ' • broadcast ' + stDasbor.broadcast + ' • osint ' + stDasbor.osint + ' • error ' + stDasbor.error + ' (sejak start)');
  console.log(' Sistem         : grup terconfig ' + jmlGrupCfg + ' • RAM proses ' + (process.memoryUsage().rss / 1048576).toFixed(0) + ' MB • RAM sistem ' + ((os.totalmem() - os.freemem()) / 1073741824).toFixed(1) + '/' + (os.totalmem() / 1073741824).toFixed(1) + ' GB • loadavg ' + os.loadavg()[0].toFixed(2) + ' • uptime bot ' + Math.round(process.uptime()) + ' dtk');
  console.log(' Pembuat        : Husein761');
  console.log(' Instagram      : https://www.instagram.com/hsnn.2014/');
  console.log('----------------------------------------------------');
  if (!sudahTerhubungWA(statusBot)) {
    // Belum menghubungkan perangkat: hanya opsi yang tidak butuh WhatsApp.
    // Nomor menu tetap sama seperti tampilan penuh agar tidak berubah posisi
    // begitu semua opsi terbuka otomatis setelah ONLINE.
    console.log(' 📴 BELUM TERHUBUNG KE WHATSAPP — hanya opsi tanpa WA:');
    console.log(' [2] Opsi 2 : Info & Status Stiker (!s & !a)');
    console.log(' [4] Opsi 4 : J.A.R.V.I.S Agent — TUI layar penuh (diagnosa, perbaiki, kelola bot/WA)');
    console.log(' [6] Hubungkan Perangkat / Ganti Akun WhatsApp');
    console.log(' [8] Opsi 8 : Tools Bonus (Waktu, Terjemahan, Konversi, Base64, dll)');
    console.log(' [9] Opsi 9 : ADB Console — perangkat sendiri via USB/WiFi debugging (lokal terminal)');
    console.log(' [10] Opsi 10: Video Lirik Otomatis (OLED Code 9:16) — audio + LRC/teks -> MP4 (file lokal, tanpa WA)');
    console.log(' [11] Opsi 11: Backup Sesi & Konfigurasi ke .zip (folder backup/)');
    console.log(' [12] Opsi 12: Web Dashboard (browser) — nyala/matikan (WA_DASHBOARD_PORT/PORT, default 3000)');
    console.log(' [13] Opsi 13: OSINT Scanner (username/email, 2.500+ platform via user-scanner)');
    console.log(' 🔒 [1] Kirim Pesan, [3] Manajemen Grup, [5] Spam terbuka otomatis');
    console.log('    setelah perangkat terhubung (ONLINE) — pilih [6] untuk menghubungkan.');
  } else {
    console.log(' [1] Opsi 1 : Kirim Pesan Berantai (Anti-Banned)');
    console.log(' [2] Opsi 2 : Info & Status Stiker (!s & !a)');
    console.log(' [3] Opsi 3 : Manajemen Grup Custom (Per-Grup)');
    console.log(' [4] Opsi 4 : J.A.R.V.I.S Agent — TUI layar penuh (diagnosa, perbaiki, kelola bot/WA)');
    console.log(' [5] Opsi 5 : Spam Pesan Terkontrol (Delay Anti-Banned)');
    console.log(' [6] Opsi 6 : Ganti / Tambah / Hapus Akun WhatsApp');
    console.log(' [7] Refresh Status Koneksi');
    console.log(' [8] Opsi 8 : Tools Bonus (Waktu, Terjemahan, Konversi, Base64, dll)');
    console.log(' [9] Opsi 9 : ADB Console — perangkat sendiri via USB/WiFi debugging (lokal terminal)');
    console.log(' [10] Opsi 10: Video Lirik Otomatis (OLED Code 9:16) — audio + LRC/teks -> MP4 (juga via WA: !vl)');
    console.log(' [11] Opsi 11: Backup Sesi & Konfigurasi ke .zip (folder backup/)');
    console.log(' [12] Opsi 12: Web Dashboard (browser) — nyala/matikan (WA_DASHBOARD_PORT/PORT, default 3000)');
    console.log(' [13] Opsi 13: OSINT Scanner (username/email, 2.500+ platform via user-scanner)');
  }
  console.log(' [0] Keluar');
  console.log('====================================================');
}

async function pilihAkunYangAda() {
  const daftarAkun = daftarAkunSesi(SESSIONS_DIR);
  if (!daftarAkun.length) {
    console.log('ℹ️ Belum ada akun tersimpan.');
    return null;
  }
  daftarAkun.forEach((nama, i) => {
    console.log(' [' + (i + 1) + '] ' + nama + (nama === akunAktif ? ' (Aktif)' : ''));
  });
  const input = (await tanya('Pilih nomor akun (0 batal): ')).trim();
  const idx = parseInt(input, 10);
  if (isNaN(idx) || idx < 1 || idx > daftarAkun.length) return null;
  return daftarAkun[idx - 1];
}

async function pilihAtauBuatAkun() {
  // Mode headless/APK: akun dipilih lewat env WA_BOT_AKUN tanpa prompt.
  if (process.env.WA_BOT_AKUN) return String(process.env.WA_BOT_AKUN).trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'akun_utama';
  const daftarAkun = daftarAkunSesi(SESSIONS_DIR);
  if (modeHeadless) {
    if (daftarAkun.length) {
      console.log('ℹ️ Mode panel/headless: memakai akun sesi pertama [' + daftarAkun[0] + ']' + (daftarAkun.length > 1 ? ' (set WA_BOT_AKUN untuk memilih akun lain)' : '') + '.');
      return daftarAkun[0];
    }
    console.log('ℹ️ Mode panel/headless: membuat akun sesi baru [akun_utama] (set WA_BOT_AKUN untuk nama lain).');
    return 'akun_utama';
  }
  if (daftarAkun.length === 1 && !akunAktif) return daftarAkun[0];

  console.log('\n====================================================');
  console.log('         👥 PILIH ATAU TAMBAH AKUN WHATSAPP         ');
  console.log('====================================================');
  daftarAkun.forEach((nama, i) => {
    console.log(' [' + (i + 1) + '] ' + nama + (nama === akunAktif ? ' (Aktif)' : ''));
  });
  console.log(' [+] Ketik NAMA BARU untuk menambah akun baru');
  console.log('====================================================');

  const input = (await tanya('Pilih nomor akun atau ketik nama baru: ')).trim();
  const idx = parseInt(input, 10);
  if (!isNaN(idx) && idx >= 1 && idx <= daftarAkun.length) return daftarAkun[idx - 1];
  return input.replace(/[^a-zA-Z0-9_-]/g, '_') || 'akun_' + Date.now();
}

async function menuOpsi1() {
  if (!sudahTerhubungWA(statusBot)) return console.log('\n⚠️ Butuh WhatsApp terhubung (ONLINE) — pilih [6] untuk menghubungkan perangkat dulu.');
  console.log('\n--- [OPSI 1: KIRIM PESAN AMAN] ---');
  const target = await tanya('Nomor Tujuan (628xxx) / ID Grup : ');
  const pesan = await tanya('Isi Pesan (dukungan {a|b} acak)  : ');
  const jml = Math.min(Math.max(parseInt(await tanya('Jumlah Kirim (default 1)        : '), 10) || 1, 1), 50);
  if (!target || !pesan) return;
  if (!jidDariTarget(target)) return console.log('⚠️ Nomor tujuan tidak valid (perlu 9-15 digit, contoh 628123456789; awalan 08 otomatis jadi 62).');

  if (apiConfig) {
    console.log('⏳ Mengirim via WhatsApp Cloud API...');
    let sukses = 0;
    let gagalBeruntun = 0;
    for (let i = 1; i <= jml; i++) {
      try {
        await kirimViaCloudAPI(apiConfig.phoneId, apiConfig.token, target.trim(), spinTeks(pesan.trim()));
        sukses++;
        gagalBeruntun = 0;
        console.log('[CLOUD API] (' + i + '/' + jml + ') Terkirim ke ' + target.trim());
      } catch (e) {
        gagalBeruntun++;
        console.log('❌ Gagal kirim API (' + i + '/' + jml + '):', e.message);
        if (gagalBeruntun >= 3) { console.log('⏹️ Berhenti setelah 3 kegagalan berturut-turut.'); break; }
      }
      if (i < jml) await new Promise(r => setTimeout(r, 3000));
    }
    console.log('✅ Selesai! ' + sukses + '/' + jml + ' pesan terkirim.');
  } else if (sock) {
    console.log('⏳ Mengirim...');
    await kirimPesanAman(sock, target.trim(), pesan.trim(), jml, console.log);
    console.log('✅ Selesai!');
  }
}

async function menuOpsi2() {
  console.log('\n--- [OPSI 2: STIKER & STIKER BERSUARA] ---');
  console.log(' • Balas / kirim FOTO dengan caption : !s (alias .s, !stiker, .sticker)');
  console.log(' • Balas / kirim VIDEO/GIF (5–60 dtk): !a (alias .a, !sa) — min 5 dtk, maks 1 menit; tanpa audio tetap jadi stiker');
  console.log(' • ffmpeg + libwebp                  : ' + ((await cekFFmpeg()) ? '✅ terinstall' : '❌ TIDAK ditemukan — install: sudo apt install -y ffmpeg'));
  console.log(' • Downloader WA (!tt/!ig/!yt)     : yt-dlp ' + ((await cekYtDlp()) ? '✅ terinstall' : '❌ tidak ada — install: pip install yt-dlp (atau set YTDLP_PATH di .env)'));
  console.log(' • AI Chatbot WA (.ai/.gpt/.gemini): ' + (() => { const k = aiTerkonfigurasi(); return k.gemini || k.openai ? '✅ key ' + [k.gemini ? 'Gemini' : '', k.openai ? 'OpenAI' : ''].filter(Boolean).join(' + ') + ' terisi di .env' : 'ℹ️ opsional, belum ada API key di .env (isi GEMINI_API_KEY / OPENAI_API_KEY)'; })());
}

async function menuOpsi3() {
  if (apiConfig) return console.log('\nℹ️ Fitur manajemen grup otomatis khusus untuk login mode QR / Pairing Code.');
  if (!sudahTerhubungWA(statusBot)) return console.log('\n⚠️ Butuh WhatsApp terhubung (ONLINE) — pilih [6] untuk menghubungkan perangkat dulu.');
  console.log('\n--- [OPSI 3: MANAJEMEN GRUP CUSTOM] ---');
  console.log('⏳ Mengambil daftar grup...');
  const gs = await Promise.race([
    sock.groupFetchAllParticipating().catch(() => ({})),
    new Promise(r => setTimeout(() => r({}), 4000))
  ]);
  Object.values(gs).forEach((g) => getG(g.id, g.subject));

  // Manajemen grup hanya bisa diakses untuk grup tempat bot sudah jadi admin —
  // di grup lain bot tidak bisa menghapus pesan/kick, jadi pengaturannya tak berfungsi.
  const semuaGrup = Object.values(loadG());
  const daftar = semuaGrup.filter((g) => botAdalahAdmin(gs[g.group_jid], sock) === true);
  if (!daftar.length) {
    if (!Object.keys(gs).length) return console.log('Belum ada grup terdeteksi / data grup dari WhatsApp masih kosong — coba lagi sebentar.');
    console.log('ℹ️ Tidak ada grup di mana bot sudah jadi admin' + (Object.keys(gs).length ? ' (' + Object.keys(gs).length + ' grup terdeteksi dari WhatsApp, bot di semuanya bukan admin)' : '') + '.');
    return console.log('   Jadikan bot admin di grup tsb dulu (WhatsApp: Info Grup > Anggota > nama bot), lalu buka menu 3 lagi.');
  }
  console.log('ℹ️ Hanya grup tempat bot sudah ADMIN yang ditampilkan (' + daftar.length + ' grup):');

  daftar.forEach((g, idx) => {
    console.log(' [' + (idx + 1) + '] ' + (g.group_name || g.group_jid) + ' | Bot:ADMIN | Aktif:' + (g.is_allowed ? 'YA' : 'TIDAK') + ' | Link:' + (g.anti_link ? 'ON' : 'OFF') + ' | Channel:' + (g.anti_channel ? 'ON' : 'OFF') + ' | Fwd:' + (g.anti_forward ? 'ON' : 'OFF') + ' | Virtex:' + (g.anti_virtex ? 'ON' : 'OFF') + ' | Spam:' + (g.anti_spam ? 'ON' : 'OFF') + ' | Delete:' + (g.anti_delete ? 'ON' : 'OFF') + ' | Toxic:' + (g.anti_toxic ? 'ON' : 'OFF') + ' | MaxWarn:' + g.max_warns);
    const kickAktif = [['kick_link', 'link'], ['kick_channel', 'channel'], ['kick_forward', 'forward'], ['kick_virtex', 'virtex'], ['kick_spam', 'spam'], ['kick_toxic', 'toxic'], ['kick_sticker', 'sticker'], ['kick_media', 'media'], ['kick_mention', 'mention'], ['kick_telp', 'telepon'], ['kick_emoji', 'emoji']].filter(([f]) => g[f]).map(([, n]) => n).join(', ') || '-';
    const antiBaru = [['anti_sticker', 'sticker'], ['anti_media', 'media'], ['anti_mention', 'mention'], ['anti_telp', 'telepon'], ['anti_emoji', 'emoji']].filter(([f]) => g[f]).map(([, n]) => n).join(', ') || '-';
    const waGrup = gs[g.group_jid];
    const waTxt = waGrup
      ? 'WA[pesan:' + (waGrup.announce ? 'admin' : 'semua') + ' info:' + (waGrup.restrict ? 'admin' : 'semua') + ' tambah:' + (waGrup.memberAddMode ? 'semua' : 'admin') + (waGrup.joinApprovalMode ? ' +persetujuan' : '') + ']'
      : 'WA[-]';
    console.log('     ↳ AutoTerima:' + (g.auto_approve ? 'ON' : 'OFF') + ' | Expired:' + (g.expired_date || 'permanen') + ' | KickLangsung: ' + kickAktif + ' | AntiBaru: ' + antiBaru + ' | ' + waTxt + ' | (atur via .panel/.setinfoadmin dkk di chat grup; .penel = alias lama)');
  });

  const pilih = parseInt(await tanya('\nPilih nomor grup (0 batal): '), 10);
  if (!pilih || pilih < 1 || pilih > daftar.length) return;

  const g = daftar[pilih - 1];
  const yn = (v, cur) => (v ? v === 'y' : cur);
  const aktif = (await tanya('Aktifkan Bot? (y/n) [' + (g.is_allowed ? 'y' : 'n') + ']: ')).toLowerCase();
  const link = (await tanya('Anti-Link? (y/n) [' + (g.anti_link ? 'y' : 'n') + ']: ')).toLowerCase();
  const channel = (await tanya('Anti-Channel? (y/n) [' + (g.anti_channel ? 'y' : 'n') + ']: ')).toLowerCase();
  const fwd = (await tanya('Anti-Forward? (y/n) [' + (g.anti_forward ? 'y' : 'n') + ']: ')).toLowerCase();
  const vtx = (await tanya('Anti-Virtex? (y/n) [' + (g.anti_virtex ? 'y' : 'n') + ']: ')).toLowerCase();
  const spam = (await tanya('Anti-Spam? (y/n) [' + (g.anti_spam ? 'y' : 'n') + ']: ')).toLowerCase();
  const del = (await tanya('Anti-Delete? (y/n) [' + (g.anti_delete ? 'y' : 'n') + ']: ')).toLowerCase();
  const toxic = (await tanya('Anti-Toxic? (y/n) [' + (g.anti_toxic ? 'y' : 'n') + ']: ')).toLowerCase();
  const autoTerima = (await tanya('Auto-Terima Permintaan Gabung? (y/n) [' + (g.auto_approve ? 'y' : 'n') + ']: ')).toLowerCase();
  const warn = await tanya('Max Warn [' + g.max_warns + ']: ');
  const bad = await tanya('Badwords (kosongkan utk tetap) [' + (g.badwords || '-') + ']: ');
  const wel = await tanya('Welcome (Enter utk tetap) [' + g.welcome_msg + ']: ');
  const leave = await tanya('Leave (Enter utk tetap) [' + (g.leave_msg || '') + ']: ');
  const expiredInput = (await tanya('Masa Aktif/Expired (YYYY-MM-DD, "off" = permanen, Enter = tetap) [' + (g.expired_date || 'permanen') + ']: ')).trim();
  // tanggalYmdValid menolak tanggal tak nyata (2026-02-31) — regex lama
  // menerimanya lalu "tersimpan" diam-diam jadi tanggal yang salah.
  const expiredBaru = expiredInput === '' ? (g.expired_date || '') : (/^(off|permanen)$/i.test(expiredInput) ? '' : (tanggalYmdValid(expiredInput) ? expiredInput : (g.expired_date || '')));

  const badwordsBaru = bad !== '' ? bad : g.badwords;
  updG(g.group_jid, {
    is_allowed: yn(aktif, g.is_allowed),
    anti_link: yn(link, g.anti_link),
    anti_channel: yn(channel, g.anti_channel),
    anti_forward: yn(fwd, g.anti_forward),
    anti_virtex: yn(vtx, g.anti_virtex),
    anti_spam: yn(spam, g.anti_spam),
    anti_delete: yn(del, g.anti_delete),
    anti_toxic: yn(toxic, g.anti_toxic),
    auto_approve: yn(autoTerima, g.auto_approve),
    max_warns: (() => { const n = parseInt(warn, 10); return warn && Number.isFinite(n) && n > 0 ? Math.min(n, 100) : g.max_warns; })(),
    badwords: yn(toxic, g.anti_toxic) && !badwordsBaru ? 'anjing, babi, bangsat, kontol, memek, tolol, goblok' : badwordsBaru,
    welcome_msg: wel !== '' ? wel : g.welcome_msg,
    leave_msg: leave !== '' ? leave : g.leave_msg,
    expired_date: expiredBaru
  });
  console.log('✅ Pengaturan grup tersimpan!');
}

async function jalankanTranslateTerminal() {
  const tujuan = ((await tanya('Bahasa tujuan [id]: ')).trim() || 'id').toLowerCase();
  const teks = await tanya('Teks yang akan diterjemahkan: ');
  if (teks) console.log('\n' + (await translateText(teks, tujuan)));
}

function konteksTerminalAgen() {
  return {
    sock,
    log: console.log,
    rootDir: __dirname,
    dariWA: false,
    izinkanInstal: true,
    getStatus: () => ({
      status: statusBot,
      akun: sock && sock.user && sock.user.id ? String(sock.user.id).split(':')[0] : '-'
    })
  };
}

function statusTuiJarvis() {
  let koneksi = 'Belum terhubung';
  if (sudahTerhubungWA(statusBot)) koneksi = 'ONLINE';
  else if (/Terputus/i.test(statusBot)) koneksi = 'Terputus';
  else if (/SESI BERAKHIR|logout/i.test(statusBot)) koneksi = 'Logout';
  else if (/menunggu/i.test(statusBot)) koneksi = 'Menunggu login';
  else if (/Menghubungkan/i.test(statusBot)) koneksi = 'Menghubungkan';
  const akun = akunAktif || (sock && sock.user && sock.user.id ? String(sock.user.id).split(':')[0] : '-');
  const nativeSaja = String(process.env.JARVIS_LLM || '').toLowerCase() === 'native';
  return {
    koneksi,
    akun,
    mesin: nativeSaja ? 'Native' : 'Native+Ollama ' + modelOllama(),
    tool: daftarTool().length,
    versi: VERSI_BOT
  };
}

function headerTuiAplikasi() {
  const st = statusTuiJarvis();
  if (modeAplikasi === 'jarvis') {
    return {
      judulKiri: ' 🤖 J.A.R.V.I.S · AGEN AI LOKAL ',
      judulKanan: ' WA BOT TERMINAL v' + VERSI_BOT + ' ',
      koneksi: st.koneksi,
      akun: st.akun,
      mesin: st.mesin,
      tool: st.tool,
      mode: 'Mode J.A.R.V.I.S',
      versi: VERSI_BOT
    };
  }
  return {
    judulKiri: ' 🤖 WA BOT TERMINAL · ALL-IN-ONE ',
    judulKanan: ' v' + VERSI_BOT + ' ',
    koneksi: st.koneksi,
    akun: st.akun,
    mode: 'Menu Utama',
    tool: st.tool,
    versi: VERSI_BOT
  };
}

// Mode J.A.R.V.I.S saat aplikasi sudah berada di layar penuh: berbagi bingkai,
// status bar, gulir transkrip, dan input dengan menu utama (tanpa masuk/keluar
// buffer layar alternatif kedua).
async function jalankanJarvisTuiAplikasi() {
  const riwayatLlm = [];
  const riwayatInput = [];
  modeAplikasi = 'jarvis';
  tuiApp.bersihkan();
  tuiApp.tambahEntri('assistant', teksEntriAwal());
  try {
    for (;;) {
      if (!tuiApp || !tuiApp.aktif) break;
      const baris = await tuiApp.tanya('JARVIS ❯ ', { catat: false, riwayat: riwayatInput });
      if (baris == null || !tuiApp || !tuiApp.aktif) break;
      const cmd = uraikanPerintahTui(baris);
      if (cmd.aksi === 'kosong') continue;
      if (cmd.aksi === 'keluar') break;
      if (cmd.aksi === 'bersih') {
        tuiApp.bersihkan();
        continue;
      }
      if (cmd.aksi === 'riwayat') {
        tuiApp.tambahEntri('sistem', riwayatInput.length
          ? '🕘 Riwayat input:\n' + riwayatInput.map((x, i) => (i + 1) + '. ' + x).join('\n')
          : '🕘 Riwayat input masih kosong.');
        continue;
      }
      if (cmd.aksi === 'bantuan') {
        tuiApp.tambahEntri('assistant', teksBantuanTui());
        continue;
      }
      if (cmd.aksi === 'pesan') {
        tuiApp.tambahEntri('sistem', cmd.teks);
        continue;
      }

      tuiApp.tambahEntri('user', cmd.tampilan || String(baris).trim());
      tuiApp.setSibuk(true, 'J.A.R.V.I.S sedang memproses…');
      let hasil = null;
      try {
        const konfirmasi = async (deskripsi) => {
          if (!tuiApp || !tuiApp.aktif) return false;
          tuiApp.tambahEntri('assistant', '⚠️ Aksi butuh konfirmasi:\n' + deskripsi);
          jarvisKonfirmasiAktif = true;
          let jawab = null;
          try {
            jawab = await tuiApp.tanya('Lanjutkan? [y/N] ❯ ', { riwayat: false });
          } finally {
            jarvisKonfirmasiAktif = false;
          }
          const setuju = jawab != null && /^(y|ya|yes)$/i.test(String(jawab).trim());
          if (tuiApp && tuiApp.aktif) {
            tuiApp.tambahEntri('sistem', setuju ? '✔ Disetujui — menjalankan aksi…' : '✖ Dibatalkan oleh pengguna.');
          }
          return setuju;
        };
        const ctx = Object.assign({}, konteksTerminalAgen(), { konfirmasi });
        const opsiAgen = Object.assign({ riwayat: riwayatLlm.slice(), log: () => {} }, cmd.opsi || {});
        hasil = await prosesAgenCerdas(cmd.teks, ctx, opsiAgen);
      } catch (e) {
        hasil = { ok: false, teks: '❌ Terjadi kesalahan: ' + (e && e.message ? e.message : String(e)) };
      }
      if (!tuiApp || !tuiApp.aktif) break;
      tuiApp.setSibuk(false);
      const teksHasil = hasil && typeof hasil === 'object' && hasil.teks
        ? String(hasil.teks)
        : (hasil && typeof hasil === 'object' ? '✅ Selesai.' : String(hasil || '✅ Selesai.'));
      const jenisHasil = hasil && typeof hasil === 'object' && hasil.ok === false && !hasil.teks ? 'error' : 'assistant';
      tuiApp.tambahEntri(jenisHasil, teksHasil);
      if (hasil && typeof hasil === 'object' && hasil.teks && !hasil.tertunda) {
        riwayatLlm.push({ role: 'user', content: cmd.teks }, { role: 'assistant', content: teksHasil.slice(0, 1500) });
        if (riwayatLlm.length > 8) riwayatLlm.splice(0, riwayatLlm.length - 8);
      }
    }
  } finally {
    modeAplikasi = 'menu';
    if (tuiApp) {
      tuiApp.setSibuk(false);
      tuiApp.bersihkan();
    }
  }
}

async function menuOpsi4Jarvis() {
  // Di layar penuh aplikasi: J.A.R.V.I.S menjadi mode di dalam bingkai yang sama.
  if (tuiApp) return jalankanJarvisTuiAplikasi();
  // Fallback (non-TTY atau WA_TUI=0): TUI J.A.R.V.I.S mandiri / mode baris.
  const interaktif = !modeHeadless && bisaPakaiTuiAplikasi();
  promptAktif = false;
  antrianLogPrompt.flush();
  tuiAktif = interaktif;
  tutupRlSementara();
  try {
    await jalankanTuiJarvis({
      konteks: () => konteksTerminalAgen(),
      status: () => statusTuiJarvis(),
      jalankan: (teks, ctx, opsi) => prosesAgenCerdas(teks, ctx, opsi),
      tangkapLog: (cb) => { penangkapLogTui = cb; },
      daftarPemulih: (fn) => { pemulihTui = fn; }
    });
  } finally {
    penangkapLogTui = null;
    pemulihTui = null;
    tuiAktif = false;
    promptAktif = false;
    try { process.stdin.setRawMode(false); } catch (_) {}
    try { process.stdin.resume(); } catch (_) {}
    pasangRl();
    antrianLogPrompt.flush();
  }
}

async function menuOpsi5Spam() {
  if (apiConfig) return console.log('\nℹ️ Fitur spam hanya untuk login mode QR / Pairing Code, bukan Cloud API.');
  if (!sudahTerhubungWA(statusBot)) return console.log('\n⚠️ Butuh WhatsApp terhubung (ONLINE) — pilih [6] untuk menghubungkan perangkat dulu.');
  console.log('\n--- [OPSI 5: SPAM PESAN TERKONTROL] ---');
  console.log('Tips: gunakan format {halo|hai|hei} agar isi pesan bervariasi acak. Tekan Ctrl+C sekali untuk menghentikan spam (bot tetap jalan), Ctrl+C lagi untuk keluar. Di grup: .stopspam');
  const target = (await tanya('Nomor Tujuan (628xxx) / ID Grup : ')).trim();
  if (!target) return;

  const mode = (await tanya('Mode [1=satu pesan sama, 2=bergilir dari daftar] (default 1): ')).trim();
  const daftarPesan = [];
  if (mode === '2') {
    console.log('Masukkan pesan satu per baris, baris kosong untuk selesai:');
    for (let i = 1; i <= 20; i++) {
      const baris = (await tanya(`  Pesan ${i}: `)).trim();
      if (!baris) break;
      daftarPesan.push(baris);
    }
  } else {
    const satu = (await tanya('Isi Pesan : ')).trim();
    if (satu) daftarPesan.push(satu);
  }
  if (!daftarPesan.length) return console.log('⚠️ Tidak ada pesan, dibatalkan.');

  const jumlah = parseInt(await tanya('Jumlah Kirim (default 10, maks 100): '), 10) || 10;
  const delayMin = parseInt(await tanya('Delay Min antar pesan (dtk, default 3): '), 10) || 3;
  const delayMax = parseInt(await tanya('Delay Max antar pesan (dtk, default 8): '), 10) || 8;
  const dMin = Math.min(Math.max(delayMin, 2), 60);
  const dMax = Math.min(Math.max(delayMax, dMin), 120);
  const jmlTotal = Math.min(Math.max(jumlah, 1), 100);
  const estimasi = Math.round(jmlTotal * ((dMin + dMax) / 2));

  console.log(`\n🎯 Target: ${target} | Jumlah: ${jmlTotal}x | Mode pesan: ${daftarPesan.length} bergilir | Delay: ${dMin}–${dMax} dtk | Estimasi: ±${estimasi} detik`);
  const yakin = (await tanya('Ketik YA untuk mulai spam: ')).trim().toUpperCase();
  if (yakin !== 'YA') return console.log('ℹ️ Dibatalkan.');

  const terkirim = await kirimSpam(sock, target, daftarPesan, { jumlah: jmlTotal, delayMin: dMin, delayMax: dMax, log: console.log });
  console.log(`✅ Selesai! ${terkirim}/${jmlTotal} pesan terkirim.`);
}

async function menuOpsi8Bonus() {
  console.log('\n--- [OPSI 8: TOOLS BONUS] ---');
  console.log(' [1] Waktu Sekarang (WIB/WITA/WIT)');
  console.log(' [2] Ping Internet (ukur kecepatan respons API IP)');
  console.log(' [3] Base64 Encode');
  console.log(' [4] Base64 Decode');
  console.log(' [5] Terjemahan Teks');
  console.log(' [6] Konversi Satuan / Suhu');
  console.log(' [7] Fakta Acak');
  console.log(' [8] Quote Inspiratif Acak');
  console.log(' [9] Info IP (ISP/Kota/Negara) — kosong = IP server ini');
  console.log(' [0] Kembali');

  const sub = (await tanya('Pilih tools bonus [0-9]: ')).trim();
  if (sub === '1') console.log('\n' + getWaktu());
  else if (sub === '2') {
    const t0 = Date.now();
    console.log('\n' + (await getPublicIP()) + '\n⏱️ Respons dalam ' + (Date.now() - t0) + ' ms');
  } else if (sub === '3') {
    const t = await tanya('Teks untuk di-encode: ');
    if (t) console.log('\n' + encodeBase64(t));
  } else if (sub === '4') {
    const t = await tanya('Kode Base64 untuk di-decode: ');
    if (t) console.log('\n' + decodeBase64(t));
  } else if (sub === '5') {
    await jalankanTranslateTerminal();
  } else if (sub === '6') {
    const k = await tanya('Konversi (contoh 10 km m / 100 c f / 2 kg g): ');
    if (k) console.log('\n' + konversiSatuan(k));
  } else if (sub === '7') console.log('\n' + getFakta());
  else if (sub === '8') console.log('\n' + getQuote());
  else if (sub === '9') {
    const t = await tanya('IP/domain (Enter = IP server ini): ');
    console.log('\n' + (await getIpInfo(t.trim())));
  }
}

async function menuOpsi9Adb() {
  console.log('\n--- [OPSI 9: ADB CONSOLE (PERANGKAT SENDIRI)] ---');
  console.log('ℹ️ Hanya lewat terminal lokal ini (tidak tersedia via chat WhatsApp),');
  console.log('   untuk perangkat yang USB/WiFi debugging-nya diizinkan di perangkat itu sendiri.');
  const cek = await cekAdb();
  if (!cek.ada) {
    console.log('❌ adb tidak ditemukan: ' + cek.pesan);
    console.log('   Install — Linux: sudo apt install -y adb | Termux: pkg install android-tools');
    console.log('   atau taruh platform-tools di PATH / set env ADB_PATH ke binary adb.');
    return;
  }
  console.log('✅ ' + cek.versi);

  let daftar;
  try { daftar = await daftarPerangkat(); }
  catch (e) { return console.log('❌ Gagal menjalankan adb devices: ' + e.message); }
  const siap = daftar.filter((p) => p.state === 'device');
  if (!siap.length) {
    console.log('⚠️ Belum ada perangkat authorized.');
    console.log('   Hubungkan via USB, aktifkan "USB debugging" di opsi developer, lalu ketuk Izinkan di perangkat.');
    console.log('   (Alternatif WiFi: nyalakan WiFi debugging di HP/OS yang mendukung, atau `adb tcpip 5555` via USB sekali.)');
    daftar.forEach((p) => console.log('   • ' + p.serial + ' — ' + p.state + (p.model ? ' (' + p.model + ')' : '')));
    return;
  }
  siap.forEach((p, i) => console.log(' [' + (i + 1) + '] ' + p.serial + (p.model ? ' — ' + p.model : '') + (p.product ? ' (' + p.product + ')' : '')));
  const pilih = parseInt(await tanya('Pilih perangkat [0 batal]: '), 10);
  if (!pilih || pilih < 1 || pilih > siap.length) return;
  const serial = siap[pilih - 1].serial;

  console.log('\nPerangkat: ' + serial);
  console.log(' [1] Info perangkat (model, Android, baterai)');
  console.log(' [2] Screenshot layar (simpan ke hasil_adb/)');
  console.log(' [3] Install APK dari file lokal');
  console.log(' [4] Push file ke perangkat');
  console.log(' [5] Pull file dari perangkat');
  console.log(' [6] Jalankan perintah shell di perangkat');
  console.log(' [7] Uninstall aplikasi (nama paket)');
  console.log(' [8] Reboot perangkat');
  console.log(' [0] Kembali');
  const sub = (await tanya('Pilih aksi ADB [0-8]: ')).trim();

  const konfirmasi = async (label) => (await tanya(label + ' — ketik YA untuk lanjut: ')).trim().toUpperCase() === 'YA';
  const jalankanAksi = async (label, fn) => {
    try { console.log('\n' + (await fn())); }
    catch (e) { console.log('❌ ' + label + ' gagal: ' + String(e.stderr || e.message || e).trim().split('\n')[0]); }
  };

  if (sub === '1') {
    await jalankanAksi('Info perangkat', async () => {
      const i = await ambilInfoPerangkat(serial);
      return [
        '📱 *Info Perangkat*',
        '• Model   : ' + (i.model || '-'),
        '• Android : ' + (i.android || '-') + (i.sdk ? ' (SDK ' + i.sdk + ')' : ''),
        '• Serial  : ' + (i.serialNo || serial),
        '• Baterai : ' + (i.baterai || '-')
      ].join('\n');
    });
  } else if (sub === '2') {
    await jalankanAksi('Screenshot', async () => {
      const f = await screenshot(serial, path.join(__dirname, 'hasil_adb'));
      return '✅ Screenshot tersimpan: ' + f + ' (' + Math.round(fs.statSync(f).size / 1024) + ' KB)';
    });
  } else if (sub === '3') {
    const apk = (await tanya('Path file .apk lokal: ')).trim();
    if (apk && (await konfirmasi('Install ' + path.basename(apk) + ' ke ' + serial + '?'))) {
      await jalankanAksi('Install APK', async () => '✅ ' + (await installApk(serial, apk)));
    }
  } else if (sub === '4') {
    const lokal = (await tanya('Path file lokal: ')).trim();
    const remote = (await tanya('Path tujuan di perangkat [/sdcard/Download/]: ')).trim() || '/sdcard/Download/';
    const tujuan = remote.endsWith('/') && lokal ? remote + path.basename(lokal) : remote;
    if (lokal && (await konfirmasi('Push ke ' + tujuan + '?'))) {
      await jalankanAksi('Push file', async () => '✅ ' + (await pushFile(serial, lokal, tujuan)));
    }
  } else if (sub === '5') {
    const remote = (await tanya('Path file di perangkat: ')).trim();
    const lokal = (await tanya('Path tujuan lokal [hasil_adb/]: ')).trim() || path.join(__dirname, 'hasil_adb', path.basename(remote));
    if (remote && (await konfirmasi('Pull ' + remote + ' ke ' + lokal + '?'))) {
      await jalankanAksi('Pull file', async () => '✅ ' + (await pullFile(serial, remote, lokal)));
    }
  } else if (sub === '6') {
    const cmd = (await tanya('Perintah shell (maks 500 karakter): ')).trim();
    if (cmd && (await konfirmasi('Jalankan di perangkat: ' + cmd))) {
      await jalankanAksi('Shell', async () => '🖥️ Hasil:\n' + ((await shellPerangkat(serial, cmd)) || '(tanpa output)'));
    }
  } else if (sub === '7') {
    const paket = (await tanya('Nama paket aplikasi (contoh com.example.app): ')).trim();
    if (!namaPaketValid(paket)) return console.log('⚠️ Nama paket tidak valid.');
    if (await konfirmasi('Uninstall paket ' + paket + ' dari ' + serial + '?')) {
      await jalankanAksi('Uninstall', async () => '✅ ' + (await uninstallPaket(serial, paket)));
    }
  } else if (sub === '8') {
    if (await konfirmasi('Reboot perangkat ' + serial + '?')) {
      await jalankanAksi('Reboot', async () => { await rebootPerangkat(serial); return '✅ Perangkat direboot.'; });
    }
  }
}

async function menuOpsi10Video() {
  console.log('\n--- [OPSI 10: VIDEO LIRIK OTOMATIS (OLED CODE)] ---');
  console.log('Gaya tutorial reel: lirik menjadi baris kode TypeScript (coral/amber) di latar hitam OLED, vertikal 9:16, muncul sinkron waktu lirik.');
  console.log('📱 Juga bisa lewat WA, tanpa file lokal — di chat pribadi bot ini atau di grup, ketik `.menu` untuk melihatnya:');
  console.log(' • Kirim audio/video dengan caption: !vl Judul Lagu, lalu baris-baris lirik di baris berikutnya');
  console.log(' • Balas pesan audio/video dengan caption yang sama');
  console.log(' • Dua langkah: ketik !vl Judul dulu, lalu kirim lirik multi-baris / file .lrc/.srt (dibalas !vl) & audionya dalam 5 menit (!vl batal = batal)');
  console.log(' (Alur terminal di bawah memakai file lokal di server — tidak perlu login WA.)');
  if (!(await cekFFmpegVideo())) {
    console.log('❌ ffmpeg dengan libx264/aac tidak ditemukan. Install: sudo apt install -y ffmpeg (Termux: pkg install ffmpeg)');
    return;
  }
  console.log('✅ ffmpeg (libx264/aac) terinstall • whisper (transkrip otomatis): ' + ((await cekWhisper()) ? '✅ ada' : '❌ tidak ada — pakai file LRC/SRT/teks'));

  const audioPath = (await tanya('Path file audio lokal (mp3/wav/ogg/m4a): ')).trim();
  if (!audioPath) return;
  if (!fs.existsSync(audioPath)) return console.log('⚠️ File audio tidak ditemukan: ' + audioPath);
  let durasi;
  try { durasi = await durasiAudioFile(audioPath); }
  catch (e) { return console.log('❌ ' + e.message); }
  const namaBerkas = path.basename(audioPath, path.extname(audioPath)).replace(/[_-]+/g, ' ').trim();
  const judul = (await tanya('Judul lagu [' + namaBerkas + ']: ')).trim() || namaBerkas || 'video lirik';
  console.log('ℹ️ Durasi audio: ' + Math.round(durasi) + ' detik');

  console.log('Sumber lirik: [1] file .lrc (bertimestamp) [2] file .srt [3] file teks polos [4] ketik di terminal [5] transkrip otomatis (whisper)');
  const sumber = (await tanya('Pilih sumber lirik [1-5] (default 1): ')).trim() || '1';
  let barisWaktu = null;
  let perluJeda = false;
  try {
    if (sumber === '1' || sumber === '2' || sumber === '3') {
      const pathLirik = (await tanya('Path file lirik: ')).trim();
      if (!pathLirik || !fs.existsSync(pathLirik)) return console.log('⚠️ File lirik tidak ditemukan: ' + pathLirik);
      const isi = fs.readFileSync(pathLirik, 'utf8');
      if (sumber === '1') barisWaktu = uraiLrc(isi);
      else if (sumber === '2') barisWaktu = uraiSrt(isi);
      else { perluJeda = true; barisWaktu = isi; }
    } else if (sumber === '4') {
      perluJeda = true;
      const daftar = [];
      console.log('Ketik baris lirik satu per baris, baris kosong untuk selesai:');
      for (let i = 1; i <= 200; i++) {
        const baris = (await tanya('  Lirik ' + i + ': ')).trim();
        if (!baris) break;
        daftar.push(baris);
      }
      barisWaktu = daftar.join('\n');
    } else if (sumber === '5') {
      if (!(await cekWhisper())) {
        return console.log('❌ Binary whisper tidak ditemukan. Install: pip install openai-whisper — atau pakai sumber [1] LRC / [3] teks. Transkrip model ' + (process.env.WHISPER_MODEL || 'small') + ' bisa beberapa menit.');
      }
      console.log('🎧 Mentranskrip vokal dengan whisper (model ' + (process.env.WHISPER_MODEL || 'small') + '), tunggu…');
      barisWaktu = uraiSrt(await transkripOtomatis(audioPath, path.join(__dirname, 'temp')));
    } else {
      return console.log('⚠️ Pilihan sumber tidak dikenal.');
    }
  } catch (e) {
    return console.log('❌ Gagal membaca/menyiapkan lirik: ' + String(e.message || e).trim().split('\n')[0]);
  }
  if (perluJeda) {
    const jeda = Math.max(0, parseFloat(((await tanya('Jeda awal sebelum lirik pertama (detik, default 0): ')).trim().replace(',', '.') || '0')) || 0);
    try { barisWaktu = bagiWaktuRata(barisWaktu, durasi, jeda); }
    catch (e) { return console.log('❌ ' + e.message); }
  }
  if (!Array.isArray(barisWaktu) || !barisWaktu.length) return console.log('⚠️ Tidak ada baris lirik yang terbaca — periksa format file liriknya.');

  const gaya = ((await tanya('Gaya tampil lirik [kata|baris] (kata): ')).trim().toLowerCase());
  console.log('Ukuran: [1] 1080x1920 30fps [2] 720x1280 30fps [3] 1080x1920 60fps [4] 2160x3840 60fps (4K seperti tutorial — berat & lambat)');
  const ukuran = (await tanya('Pilih ukuran [1-4] (default 1): ')).trim() || '1';
  const presetUkuran = { '2': { lebar: 720, tinggi: 1280, fps: 30 }, '3': { lebar: 1080, tinggi: 1920, fps: 60 }, '4': { lebar: 2160, tinggi: 3840, fps: 60 } }[ukuran] || { lebar: 1080, tinggi: 1920, fps: 30 };
  const outPath = path.join(__dirname, 'hasil_video', slugJudul(judul) + '_lirik.mp4');
  console.log('\n🎯 Judul: ' + judul + ' | Baris lirik: ' + barisWaktu.length + ' | Output: ' + outPath);
  const yakin = (await tanya('Ketik YA untuk mulai render: ')).trim().toUpperCase();
  if (yakin !== 'YA') return console.log('ℹ️ Dibatalkan.');
  try {
    const hasil = await buatVideoLirik(Object.assign({ audioPath, baris: barisWaktu, judul, outPath, gaya: gaya === 'baris' ? 'baris' : 'kata', log: console.log }, presetUkuran));
    console.log('✅ Video lirik selesai: ' + hasil.outPath + ' (' + (hasil.ukuranByte / 1048576).toFixed(2) + ' MB, ' + hasil.jumlahBaris + ' baris, render ' + Math.round(hasil.renderMs / 1000) + ' dtk)');
  } catch (e) {
    console.log('❌ Render gagal: ' + String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop());
  }
}

// Batalkan prompt menu yang sedang menunggu (dipakai saat aksi akun dari
// dashboard mengambil alih sesi) agar loop menu lama langsung berhenti.
function batalkanPromptAktif() {
  if (tuiApp) {
    try { return tuiApp.batalkanPrompt(''); } catch (_) { return false; }
  }
  if (antrianPenanya.length) {
    const jawab = antrianPenanya.shift();
    promptAktif = false;
    try { jawab(''); } catch (_) {}
    return true;
  }
  return false;
}

// Tutup soket & reset state login agar start() berikutnya yang mengambil alih.
function resetKeLoginBaru() {
  sedangGantiAkun = true;
  generasiSoket++;
  generasiMenu++;
  qrTerbaru = null;
  kodePairingTerbaru = null;
  menuSudahJalan = false;
  metodeLogin = null;
  nomorPairing = null;
  sudahMintaKode = false;
  apiConfig = null;
  percobaanSambung = 0;
  // Riwayat obrolan Web WA terikat ke akun yang sedang aktif — jangan
  // sampai isi chat akun lama terbaca setelah beralih/menghubungkan ulang.
  try { tokoChatWa.bersihkan(); } catch (_) {}
  statusBot = 'Menghubungkan...';
  if (adaSpamAktif()) {
    const n = hentikanSemuaSpam();
    if (n) console.log('🛑 Spam dihentikan (' + n + ' target) karena sesi akun direset.');
  }
  batalkanPromptAktif();
  if (timerSambungUlang) { clearTimeout(timerSambungUlang); timerSambungUlang = null; }
  if (sock) {
    try { sock.end(undefined); } catch (_) {}
    sock = null;
  }
}

async function beralihAkun(akunTujuan) {
  console.log('\n🔄 Beralih ke akun "' + akunTujuan + '"...');
  resetKeLoginBaru();
  akunAktif = akunTujuan;
  await start();
  sedangGantiAkun = false;
}

// Mengembalikan true bila loop menu lama harus berhenti (start() sudah
// menjalankan loop baru); false bila cukup kembali ke menu yang sama.
async function menuHapusAkun() {
  console.log('\n--- [OPSI 6: HAPUS AKUN] ---');
  const target = await pilihAkunYangAda();
  if (!target) return false;

  const aktif = target === akunAktif;
  console.log('⚠️ Folder sesi "' + target + '" akan dihapus PERMANEN' + (aktif ? ' dan akun ini sedang aktif (bot akan beralih ke akun lain / login baru)' : '') + '.');
  const konfirmasi = (await tanya('Ketik nama akun "' + target + '" untuk konfirmasi hapus: ')).trim();
  if (konfirmasi !== target) {
    console.log('ℹ️ Konfirmasi tidak cocok, penghapusan dibatalkan.');
    return false;
  }

  if (aktif) {
    resetKeLoginBaru();
    akunAktif = null;
    try {
      hapusAkunSesi(SESSIONS_DIR, target);
      console.log('🗑️ Akun "' + target + '" terhapus. Pilih akun lain atau buat baru:');
    } catch (e) {
      console.log('❌ Gagal menghapus akun "' + target + '": ' + e.message);
    }
    await start();
    sedangGantiAkun = false;
    return true;
  }

  try {
    hapusAkunSesi(SESSIONS_DIR, target);
    console.log('🗑️ Akun "' + target + '" terhapus permanen.');
  } catch (e) {
    console.log('❌ Gagal menghapus akun "' + target + '": ' + e.message);
  }
  return false;
}

// Hubungkan perangkat akun aktif sekarang: paksa start() menjalankan alur
// tautan (pilih metode QR/Pairing/Cloud API + buat soket) alih-alih menunda
// ke menu tanpa WA. Mengembalikan true agar loopMenu lama berhenti dan loop
// baru dari start() yang mengambil alih (pola yang sama seperti ganti akun).
async function menuHubungkanPerangkat() {
  console.log('\n--- [OPSI 6: HUBUNGKAN PERANGKAT] ---');
  console.log('Akun aktif: ' + (akunAktif || '-'));
  console.log('Setelah terhubung (ONLINE), semua opsi menu terbuka otomatis.');
  console.log('Sambil menunggu scan/pairing, opsi tanpa WA tetap bisa dipakai.');
  paksaHubungkan = true;
  resetKeLoginBaru();
  await start();
  sedangGantiAkun = false;
  return true;
}

// Mengembalikan true bila akun berganti (loopMenu lama berhenti, loop baru
// dijalankan start()); false bila batal/tidak berubah (menu lanjut seperti biasa).
async function menuOpsi6GantiAkun() {
  const terhubung = sudahTerhubungWA(statusBot);
  console.log('\n--- [OPSI 6: GANTI / TAMBAH / HAPUS AKUN] ---');
  if (!terhubung) console.log(' [4] Hubungkan perangkat akun ini (QR / Pairing Code / Cloud API)');
  console.log(' [1] Ganti ke akun lain (yang sudah ada)');
  console.log(' [2] Tambah akun baru');
  console.log(' [3] Hapus akun (permanen)');
  console.log(' [0] Kembali');

  const sub = (await tanya('Pilih sub-menu akun [' + (terhubung ? '0-3' : '0-4') + ']: ')).trim();
  if (sub === '4' && !terhubung) return menuHubungkanPerangkat();
  if (sub === '1') {
    const akunTujuan = await pilihAkunYangAda();
    if (!akunTujuan) return false;
    if (akunTujuan === akunAktif) {
      console.log('ℹ️ Akun "' + akunTujuan + '" sudah aktif.');
      return false;
    }
    await beralihAkun(akunTujuan);
    return true;
  }
  if (sub === '2') {
    const input = (await tanya('Nama akun baru: ')).trim();
    const akunTujuan = input.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!akunTujuan) {
      console.log('ℹ️ Nama akun kosong, dibatalkan.');
      return false;
    }
    if (akunTujuan === akunAktif) {
      console.log('ℹ️ Akun "' + akunTujuan + '" sudah aktif.');
      return false;
    }
    if (daftarAkunSesi(SESSIONS_DIR).includes(akunTujuan)) console.log('ℹ️ Akun "' + akunTujuan + '" sudah ada, beralih ke akun tersebut.');
    await beralihAkun(akunTujuan);
    return true;
  }
  if (sub === '3') return menuHapusAkun();
  return false;
}

async function menuOpsi11Backup() {
  console.log('\n--- [OPSI 11: BACKUP SESI & KONFIGURASI KE .ZIP] ---');
  console.log('Isi backup: folder sesi ' + SESSIONS_DIR + ' + groups_config.json (+ .env bila ada).');
  console.log('⚠️ Berkas .zip berisi kredensial sesi yang bisa dipakai orang lain masuk sebagai bot — simpan privat, jangan dibagikan/diunggah ke repo.');
  console.log('Pulihkan: ekstrak zip di folder tujuan, lalu jalankan bot seperti biasa.');
  const yakin = (await tanya('Ketik YA untuk membuat backup sekarang: ')).trim().toUpperCase();
  if (yakin !== 'YA') return console.log('ℹ️ Dibatalkan.');
  try {
    const hasil = await buatBackup({ dirSesi: SESSIONS_DIR });
    console.log('✅ Backup selesai: ' + hasil.filePath + ' (' + hasil.jumlahBerkas + ' berkas, ' + (hasil.ukuranByte / 1048576).toFixed(2) + ' MB)');
  } catch (e) {
    console.log('❌ Backup gagal: ' + e.message);
  }
}

function daftarAkunDashboard() {
  const daftar = daftarAkunSesi(SESSIONS_DIR).map((nama) => {
    let login = false;
    try {
      const creds = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, nama, 'creds.json'), 'utf8'));
      login = sesiSudahLogin(creds);
    } catch (_) {}
    return { nama, aktif: nama === akunAktif, login };
  });
  return { aktif: akunAktif, terhubung: sudahTerhubungWA(statusBot), daftar };
}

async function jalankanAksiAkunDashboard(label, fn) {
  if (aksiAkunDashboardBerjalan) {
    const e = new Error('Aksi akun lain masih berjalan — tunggu sebentar');
    e.statusCode = 409;
    throw e;
  }
  aksiAkunDashboardBerjalan = true;
  try { return await fn(); }
  finally { aksiAkunDashboardBerjalan = false; }
}

function sanitasiNamaAkunDashboard(nama) {
  const target = String(nama || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  if (!target) throw Object.assign(new Error('Nama akun tidak valid'), { statusCode: 400 });
  return target;
}

async function gantiAkunDashboard(nama) {
  return jalankanAksiAkunDashboard('ganti', async () => {
    const target = sanitasiNamaAkunDashboard(nama);
    if (target === akunAktif && sudahTerhubungWA(statusBot)) {
      return { pesan: 'Akun "' + target + '" sudah aktif.', akun: target };
    }
    console.log('\n🌐 [DASHBOARD] Beralih ke akun "' + target + '"...');
    resetKeLoginBaru();
    akunAktif = target;
    metodeLogin = '1';
    paksaHubungkan = false;
    try {
      await start();
    } finally {
      sedangGantiAkun = false;
    }
    return { pesan: 'Akun "' + target + '" aktif — status: ' + statusBot, akun: target };
  });
}

async function hapusAkunDashboard(nama) {
  return jalankanAksiAkunDashboard('hapus', async () => {
    const target = sanitasiNamaAkunDashboard(nama);
    const daftar = daftarAkunSesi(SESSIONS_DIR);
    if (!daftar.includes(target)) throw Object.assign(new Error('Akun "' + target + '" tidak ditemukan'), { statusCode: 404 });
    const aktif = target === akunAktif;
    if (aktif) {
      const sisa = daftar.filter((n) => n !== target);
      const berikut = sisa[0] || 'akun_utama';
      resetKeLoginBaru();
      hapusAkunSesi(SESSIONS_DIR, target);
      akunAktif = berikut;
      metodeLogin = '1';
      paksaHubungkan = false;
      try {
        await start();
      } finally {
        sedangGantiAkun = false;
      }
      return { pesan: 'Akun aktif "' + target + '" dihapus. Sekarang aktif "' + berikut + '" — pindai QR bila perlu.', akun: berikut };
    }
    hapusAkunSesi(SESSIONS_DIR, target);
    return { pesan: 'Akun "' + target + '" dihapus permanen.', akun: akunAktif };
  });
}

async function hubungkanAkunDashboard(param = {}) {
  return jalankanAksiAkunDashboard('hubungkan', async () => {
    const metode = String(param.metode || 'qr').toLowerCase();
    if (!akunAktif) akunAktif = 'akun_utama';
    if (metode === 'cloud') {
      resetKeLoginBaru();
      const sessionPath = path.join(SESSIONS_DIR, akunAktif);
      fs.mkdirSync(sessionPath, { recursive: true });
      apiConfig = { phoneId: String(param.phoneId || ''), token: String(param.token || '') };
      const cfgPath = path.join(sessionPath, 'api_config.json');
      fs.writeFileSync(cfgPath, JSON.stringify(apiConfig, null, 2), { mode: 0o600 });
      try { fs.chmodSync(cfgPath, 0o600); } catch (_) {}
      statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
      try {
        await start();
      } finally {
        sedangGantiAkun = false;
      }
      return { pesan: 'Kredensial Cloud API tersimpan (mode privat 0600). Status: ' + statusBot, metode };
    }
    resetKeLoginBaru();
    // Akun ini mungkin sebelumnya tersimpan dalam mode Cloud API; memilih
    // QR/Pairing harus benar-benar berpindah metode, bukan memuat ulang
    // api_config.json lama di start().
    const cfgLama = path.join(SESSIONS_DIR, akunAktif, 'api_config.json');
    if (fs.existsSync(cfgLama)) {
      try {
        fs.unlinkSync(cfgLama);
        console.log('ℹ️ [DASHBOARD] Kredensial Cloud API lama akun "' + akunAktif + '" dihapus karena beralih ke ' + (metode === 'pairing' ? 'Pairing' : 'QR') + '.');
      } catch (e) {
        throw Object.assign(new Error('Gagal menghapus kredensial Cloud API lama: ' + e.message), { statusCode: 500 });
      }
    }
    metodeLogin = metode === 'pairing' ? '2' : '1';
    nomorPairing = metode === 'pairing' ? String(param.nomor || '') : null;
    sudahMintaKode = false;
    paksaHubungkan = false;
    try {
      await start();
    } finally {
      sedangGantiAkun = false;
    }
    return {
      pesan: metode === 'pairing'
        ? 'Menunggu kode pairing untuk nomor ' + nomorPairing + ' — kode akan tampil di panel QR/Status.'
        : 'Menunggu scan QR — QR login akan tampil di panel QR Login.',
      metode
    };
  });
}

function opsiDashboard() {
  return {
    getState: () => ({ akun: akunAktif, status: statusBot, qr: qrTerbaru, kodePairing: kodePairingTerbaru }),
    getSock: () => sock,
    log: console.log,
    buatBackup: () => buatBackup({ dirSesi: SESSIONS_DIR }),
    konteksJarvis: () => konteksTerminalAgen(),
    daftarAkun: () => daftarAkunDashboard(),
    gantiAkun: (nama) => gantiAkunDashboard(nama),
    tambahAkun: (nama) => gantiAkunDashboard(nama),
    hapusAkun: (nama) => hapusAkunDashboard(nama),
    hubungkanAkun: (param) => hubungkanAkunDashboard(param),
    webWa: {
      toko: tokoChatWa,
      terhubung: () => sudahTerhubungWA(statusBot),
      namaChat: (jid) => {
        try {
          const g = loadG();
          const data = g[jid] || g[normJid ? normJid(jid) : jid];
          if (data && data.group_name) return data.group_name;
        } catch (_) {}
        return null;
      },
      kirimChat: async ({ jid, teks }) => {
        if (apiConfig) {
          if (String(jid || '').endsWith('@g.us')) {
            throw new Error('Mode Cloud API hanya mendukung chat pribadi (bukan grup).');
          }
          const nomor = String(jid || '').split('@')[0].split(':')[0];
          return kirimViaCloudAPI(apiConfig.phoneId, apiConfig.token, nomor, teks);
        }
        if (!sock || typeof sock.sendMessage !== 'function') throw new Error('Bot belum terhubung ke WhatsApp');
        return sock.sendMessage(jid, { text: teks });
      }
    },
    matikanDashboard: () => {
      if (!serverDashboard) return;
      try { serverDashboard.close(); serverDashboard = null; console.log('🛑 Web dashboard dimatikan dari browser.'); } catch (_) {}
    },
    kirimPesan: async ({ target, pesan, jumlah, log }) => {
      if (apiConfig) {
        let sukses = 0;
        for (let i = 1; i <= jumlah; i++) {
          await kirimViaCloudAPI(apiConfig.phoneId, apiConfig.token, target.trim(), spinTeks(pesan.trim()));
          sukses++;
          log('[DASHBOARD] Terkirim ke ' + target.trim() + ' (' + i + '/' + jumlah + ')');
          if (i < jumlah) await new Promise((r) => setTimeout(r, 3000));
        }
        return sukses;
      }
      if (!sock) throw new Error('Bot belum terhubung ke WhatsApp');
      return kirimPesanAman(sock, target, pesan, jumlah, log);
    }
  };
}

async function menuOpsi12Dashboard() {
  console.log('\n--- [OPSI 12: WEB DASHBOARD] ---');
  if (serverDashboard) {
    serverDashboard.close();
    serverDashboard = null;
    console.log('🛑 Web dashboard dimatikan.');
    return;
  }
  try {
    const hasil = await buatServerDashboard(opsiDashboard());
    serverDashboard = hasil.server;
    console.log('🌐 Dashboard: ' + hasil.url + ' (bind ' + hasil.host + ':' + hasil.port + ')');
    console.log('   Kelola dari browser: statistik, QR login, kirim pesan, pengaturan grup, broadcast + jadwal, backup, J.A.R.V.I.S, spam, akun, tools bonus, ADB, video lirik, OSINT.');
    // Bind terbuka tanpa token kini ditolak buatServerDashboard saat menyala.
  } catch (e) {
    console.log('❌ Gagal menyalakan dashboard: ' + e.message + ' (port sudah dipakai?)');
  }
}

async function menuOpsi13Osint() {
  console.log('\n--- [OPSI 13: OSINT SCANNER (USERNAME/EMAIL)] ---');
  const deteksi = await cekUserScanner({ lewatiCache: true });
  if (!deteksi.ada) {
    console.log('ℹ️ user-scanner (Python) tidak terinstall — scan memakai mode bawaan JS (±45 platform utama, berfungsi juga di APK).');
    console.log('   Untuk cakupan 2.500+ platform: pip install user-scanner (Python 3.10+), lalu ulangi.');
  } else {
  console.log('✅ user-scanner terdeteksi via ' + deteksi.cara + ': ' + deteksi.perintah.join(' '));
  }
  console.log('Sumber: kaifcodec/user-scanner (MIT) — scan data profil publik lintas 2.500+ platform.');
  console.log(' [1] Scan username');
  console.log(' [2] Scan email');
  console.log(' [3] Daftar modul/platform tersedia');
  console.log(' [0] Kembali');
  const sub = (await tanya('Pilih sub-menu OSINT [0-3]: ')).trim();
  if (sub === '3') {
    if (!deteksi.ada) { console.log('\n' + TEKS_TANPA_SCANNER); return; }
    const jenisList = (await tanya('Daftar modul [username|email] (username): ')).trim().toLowerCase() === 'email' ? '-le' : '-lu';
    console.log('⏳ Mengambil daftar modul ' + jenisList + '…');
    try {
      const out = await new Promise((res, rej) => execFile(deteksi.perintah[0], [...deteksi.perintah.slice(1), jenisList], { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }, (e, so, se) => (e ? rej(Object.assign(e, { stderr: se })) : res(so))));
      console.log('\n' + String(out).slice(0, 12000));
    } catch (e) {
      console.log('❌ Gagal mengambil daftar modul: ' + String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop());
    }
    return;
  }
  if (sub !== '1' && sub !== '2') return;
  const jenis = sub === '1' ? 'username' : 'email';
  const mentah = (await tanya(jenis === 'username' ? 'Username yang discan (tanpa @): ' : 'Email yang discan: ')).trim();
  const target = jenis === 'username' ? validasiUsername(mentah) : validasiEmail(mentah);
  if (!target) {
    console.log('⚠️ Target tidak valid' + (jenis === 'username' ? ' (2-64 karakter huruf/angka/._-).' : ' (format email tidak benar).'));
    return;
  }
  const kategoriMentah = (await tanya('Kategori (Enter = semua platform, atau pisah koma mis. social,dev): ')).trim();
  const kategori = /^[a-z]+(,[a-z]+)*$/i.test(kategoriMentah) ? kategoriMentah : null;
  console.log('🎯 Target: ' + target + ' | Jenis: ' + jenis + ' | Kategori: ' + (kategori || 'semua'));
  const yakin = (await tanya('Ketik YA untuk mulai scan (bisa beberapa menit): ')).trim().toUpperCase();
  if (yakin !== 'YA') return console.log('ℹ️ Dibatalkan.');
  const t0 = Date.now();
  try {
    const scan = await jalankanScanOsint(target, jenis, { category: kategori, deteksi });
    console.log('\n' + formatHasilOsint(scan.hasil, target, { maksBaris: 150 }));
    console.log('\n✅ Scan selesai dalam ' + Math.round((Date.now() - t0) / 1000) + ' dtk.' + (scan.modeBawaan ? ' (mode bawaan JS)' : ' JSON lengkap: ' + scan.fileJson));
  } catch (e) {
    console.log('❌ Scan gagal: ' + String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop());
  }
}

async function loopMenu() {
  if (menuSudahJalan) return;
  menuSudahJalan = true;
  const genMenu = ++generasiMenu;
  while (menuSudahJalan && genMenu === generasiMenu) {
    cetakHeader();
    if (modeHeadless && masukanTutup) {
      console.log('ℹ️ Mode panel/headless: input menu tidak tersedia — bot tetap berjalan, QR login tampil di log, kelola lewat Web Dashboard (/wa).');
      return;
    }
    const pilihan = (await tanya('Pilih menu [0-13]: ')).trim();
    if (modeHeadless && masukanTutup) return;
    const perluSibuk = Boolean(tuiApp) &&
      ['1', '2', '3', '5', '6', '8', '9', '10', '11', '12', '13'].includes(pilihan) &&
      !(!sudahTerhubungWA(statusBot) && ['1', '3', '5'].includes(pilihan));
    if (perluSibuk) tuiApp.setSibuk(true, 'Menjalankan menu [' + pilihan + ']…');
    try {
    if (!sudahTerhubungWA(statusBot) && (pilihan === '1' || pilihan === '3' || pilihan === '5')) {
      // Belum terhubung: opsi WA disembunyikan dari header — bila tetap
      // diketik, arahkan ke [6] tanpa masuk ke fungsi menunya.
      console.log('\n🔒 Opsi [' + pilihan + '] butuh WhatsApp terhubung. Pilih [6] untuk menghubungkan perangkat dulu.');
      console.log('   Opsi tanpa WA yang bisa dipakai sekarang: [2] [4] [6] [8] [9] [10] [11] [12] [13].');
    }
    else if (pilihan === '1') await menuOpsi1();
    else if (pilihan === '2') await menuOpsi2();
    else if (pilihan === '3') await menuOpsi3();
    else if (pilihan === '4') await menuOpsi4Jarvis();
    else if (pilihan === '5') await menuOpsi5Spam();
    else if (pilihan === '6') {
      // Hanya berhenti bila akun benar-benar berganti (loop baru jalan via
      // start()); bila batal/sama/hapus akun non-aktif, menu lama lanjut.
      if (await menuOpsi6GantiAkun()) break;
    }     else if (pilihan === '7') continue;
    else if (pilihan === '8') await menuOpsi8Bonus();
    else if (pilihan === '9') await menuOpsi9Adb();
    else if (pilihan === '10') await menuOpsi10Video();
    else if (pilihan === '11') await menuOpsi11Backup();
    else if (pilihan === '12') await menuOpsi12Dashboard();
    else if (pilihan === '13') await menuOpsi13Osint();
    else if (pilihan === '0') await tutupBersih('menu keluar');
    } catch (e) {
      console.log('❌ Menu gagal dijalankan:', e.message);
    } finally {
      if (perluSibuk && tuiApp) {
        try { tuiApp.setSibuk(false); } catch (_) {}
      }
    }
}
}
async function start() {
hapusTempLama();
// Backup otomatis sekali per proses bila WA_BACKUP_OTOMATIS=1 di .env/shell.
if (process.env.WA_BACKUP_OTOMATIS === '1' && !sudahBackupOtomatis) {
sudahBackupOtomatis = true;
buatBackup({ dirSesi: SESSIONS_DIR }).then((h) => console.log('[BACKUP] Otomatis: ' + h.filePath + ' (' + h.jumlahBerkas + ' berkas)')).catch((e) => console.log('[BACKUP] Otomatis gagal (dilewati): ' + e.message));
}
// Pindai grup expired tiap jam: bot keluar otomatis dari grup yang masa
// aktifnya habis (pesan pertama di grup tsb juga langsung ditangani).
if (!sudahPasangTimerExpired) {
sudahPasangTimerExpired = true;
const pindaiExpired = () => {
  if (!sock || apiConfig || !sudahTerhubungWA(statusBot)) return;
  prosesGrupKedaluwarsa(sock, console.log).catch((e) => console.log('[OPSI 3] Gagal pindai expired:', e.message));
  prosesIntroKedaluwarsa(sock, console.log).catch((e) => console.log('[OPSI 3] Gagal pindai intro pending:', e.message));
};
setTimeout(pindaiExpired, 15000).unref?.();
setInterval(pindaiExpired, 60 * 60 * 1000).unref?.();
// Bersihkan sisa file temp tiap jam agar disk 3 GB panel tidak penuh bila
// ada operasi yang terputus sebelum sempat menghapus berkasnya.
setInterval(hapusTempLama, 60 * 60 * 1000).unref?.();
}
// Health monitor: jaring pengaman reconnect bila sesi macet (di luar jalur
// backoff reconnect biasa di connection.update). Hanya menyentuh sesi aktif
// (generasi soket berjalan); sesi tersimpan lain tidak diganggu. Status
// "menunggu login" diperlakukan sehat agar tidak restart saat user belum scan.
if (!sudahPasangMonitor) {
sudahPasangMonitor = true;
jalankanMonitor({
akun: () => akunAktif,
statusBot: () => (statusBot.includes('ONLINE') || statusBot.includes('Terputus') ? statusBot : 'ONLINE (menunggu login)'),
log: console.log,
intervalMs: 60000,
restart: async () => {
try { if (sock) sock.end(undefined); } catch (_) {}
await start().catch((e) => console.log('[MONITOR] Restart sesi gagal:', e.message));
}
});
console.log('[MONITOR] Health monitor sesi aktif (cek tiap 60 dtk).');
}
// Web dashboard browser NYALA OTOMATIS tiap bot start di 127.0.0.1:3000
// (WA_DASHBOARD_PORT/HOST/TOKEN di .env) — matikan dengan WA_DASHBOARD=0,
// atau nyala/matikan manual kapan pun dari menu [12].
if (process.env.WA_DASHBOARD !== '0' && !serverDashboard) {
buatServerDashboard(opsiDashboard())
.then((h) => { serverDashboard = h.server; console.log('[DASHBOARD] 🌐 Kelola bot di browser: ' + h.url + (process.env.WA_DASHBOARD_TOKEN ? ' (pakai ?token=...)' : '')); })
.catch((e) => console.log('[DASHBOARD] Gagal menyala otomatis (port sudah dipakai?):', e.message));
}
const gen = ++generasiSoket;
if (!akunAktif) akunAktif = await pilihAtauBuatAkun();
if (gen !== generasiSoket) return;
const sessionPath = path.join(SESSIONS_DIR, akunAktif);
if (!fs.existsSync(sessionPath)) fs.mkdirSync(sessionPath, { recursive: true });
const apiConfigPath = path.join(sessionPath, 'api_config.json');
// Kredensial Cloud API dari .env/shell (WA_CLOUD_PHONE_ID + WA_CLOUD_TOKEN)
// didahulukan atas api_config.json per-akun — tanpa menulis token ke disk.
const envPhoneId = String(process.env.WA_CLOUD_PHONE_ID || '').trim();
const envToken = String(process.env.WA_CLOUD_TOKEN || '').trim();
if (envPhoneId && envToken) {
apiConfig = { phoneId: envPhoneId, token: envToken };
statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
loopMenu();
return;
}
if (fs.existsSync(apiConfigPath)) {
try {
apiConfig = JSON.parse(fs.readFileSync(apiConfigPath, 'utf8'));
if (!apiConfig.phoneId || !apiConfig.token) throw new Error('phoneId/token kosong');
} catch (e) {
console.log('⚠️ api_config.json untuk akun [' + akunAktif + '] rusak/kosong (' + e.message + '), diabaikan. Login ulang dengan QR/Pairing.');
try { fs.unlinkSync(apiConfigPath); } catch (_) {}
apiConfig = null;
}
if (apiConfig) {
statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
loopMenu();
return;
}
}
const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
if (gen !== generasiSoket) return;
perluLoginBaru = !sesiSudahLogin(state.creds);
// Belum menghubungkan perangkat: jangan paksa pilih metode login di awal.
// Tunda pembuatan soket dan tampilkan menu opsi tanpa WA dulu — user bisa
// memakai opsi lokal ([2][4][8][9][10][11][12][13]) dan menghubungkan
// perangkat kapan pun lewat [6]. Pengecualian: WA_BOT_METODE=1|2 di env
// (headless/APK) tetap menyambung otomatis di latar belakang seperti semula,
// dan paksaHubungkan dari menu [6] langsung masuk alur tautan di bawah.
const paksa = paksaHubungkan;
paksaHubungkan = false;
const envMetode = ['1', '2'].includes(String(process.env.WA_BOT_METODE || '').trim()) || modeHeadless;
if (perluLoginBaru && !metodeLogin && !paksa && !envMetode) {
statusBot = 'BELUM TERHUBUNG (perangkat belum ditautkan)';
console.log('\nℹ️ Perangkat akun [' + akunAktif + '] belum terhubung — ditampilkan opsi tanpa WhatsApp.');
console.log('   Pilih [6] → Hubungkan perangkat untuk scan QR / pairing / Cloud API; setelah ONLINE semua opsi terbuka otomatis.');
loopMenu();
return;
}
if (perluLoginBaru && !metodeLogin) {
if (modeHeadless) {
// Headless/panel: jangan menunggu prompt — langsung QR (atau pairing bila
// WA_BOT_METODE=2 + WA_BOT_PAIRING_NUMBER diisi). QR tampil di log panel.
metodeLogin = ['1', '2'].includes(String(process.env.WA_BOT_METODE || '').trim())
? String(process.env.WA_BOT_METODE).trim()
: '1';
console.log('\n🔐 Mode panel/headless: login otomatis lewat ' + (metodeLogin === '2' ? 'Pairing Code (WA_BOT_PAIRING_NUMBER)' : 'Scan QR') + ' untuk akun [' + akunAktif + ']. QR/kode tampil di log console panel.');
} else {
console.log('\n====================================================');
console.log('   🔐 TAUTKAN AKUN BARU: ' + akunAktif.toUpperCase());
console.log('====================================================');
console.log(' [1] Scan QR Code');
console.log(' [2] Pairing Code (Nomor HP)');
console.log(' [3] WhatsApp Business Cloud API (Token & Phone ID)');
console.log('====================================================');
// Headless/APK: WA_BOT_METODE=1|2 memilih tanpa prompt (3 hanya lewat
// WA_CLOUD_PHONE_ID/WA_CLOUD_TOKEN di env, yang dicek lebih awal di start()).
metodeLogin = ['1', '2'].includes(String(process.env.WA_BOT_METODE || '').trim())
? String(process.env.WA_BOT_METODE).trim()
: (await tanya('Pilih metode [1, 2, atau 3]: ')).trim();
}
if (metodeLogin === '3') {
const phoneId = (await tanya('Masukkan Phone Number ID (dari Meta Developer) : ')).trim();
const token = (await tanya('Masukkan Access Token WhatsApp API              : ')).trim();
if (gen !== generasiSoket) return;
if (!phoneId || !token) {
console.log('❌ Phone Number ID / Token kosong. Setup Cloud API dibatalkan — ulangi dengan memilih media QR/Pairing atau jalankan lagi.');
metodeLogin = null;
loopMenu();
return;
}
apiConfig = { phoneId, token };
// Token Cloud API adalah kredensial sensitif: buat file hanya bisa dibaca pemilik.
fs.writeFileSync(apiConfigPath, JSON.stringify(apiConfig, null, 2), { mode: 0o600 });
try { fs.chmodSync(apiConfigPath, 0o600); } catch (_) {}
statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
console.log('\n✅ Kredensial WhatsApp Cloud API berhasil disimpan!');
loopMenu();
return;
} else if (metodeLogin === '2') {
const inputNo = process.env.WA_BOT_PAIRING_NUMBER || (modeHeadless ? '' : await tanya('Masukkan Nomor WA Bot (awalan 62, contoh 628123456789): '));
nomorPairing = normalisasiNomor(inputNo);
if (nomorPairing.length < 9 || nomorPairing.length > 15) {
if (!String(inputNo || '').trim() && modeHeadless) console.log('⚠️ WA_BOT_METODE=2 butuh WA_BOT_PAIRING_NUMBER (628xxx) — beralih ke Scan QR Code.');
else console.log('⚠️ Nomor pairing tidak valid (' + String(inputNo || '').trim() + ') — beralih ke Scan QR Code. Nomor harus 9-15 digit.');
nomorPairing = null;
metodeLogin = '1';
}
} else {
metodeLogin = '1';
}
}
if (gen !== generasiSoket) return;
sock = makeWASocket({
auth: state,
logger: pino({ level: 'silent' }),
browser: Browsers.ubuntu('Chrome'),
printQRInTerminal: false,
syncFullHistory: false,
markOnlineOnConnect: false,
connectTimeoutMs: 20000
});
sock.ev.on('creds.update', saveCreds);
if (!perluLoginBaru && !menuSudahJalan) console.log('\n✅ Sesi akun [' + akunAktif + '] sudah login (tersimpan) — langsung masuk, tidak perlu scan QR/pairing lagi.');
// Menu selalu jalan begitu soket dibuat: sesi tersimpan langsung penuh,
// sesi baru menunggu scan/pairing menampilkan opsi tanpa WA dulu dan
// terbuka semua otomatis pada tampilan berikutnya setelah connection 'open'.
loopMenu();
const soketIni = sock;
sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
if (gen !== generasiSoket || sedangGantiAkun) return;
if (qr) qrTerbaru = qr;
if (qr && perluLoginBaru) {
if (metodeLogin === '1') {
console.log('\n📷 Scan QR Code untuk akun [' + akunAktif + ']:\n');
console.log(renderQrBraille(qr));
} else if (metodeLogin === '2' && nomorPairing && !sudahMintaKode) {
sudahMintaKode = true;
setTimeout(async () => {
try {
const code = await soketIni.requestPairingCode(nomorPairing);
const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
kodePairingTerbaru = formatted || null;
console.log('\n====================================================');
console.log(' 🔑 KODE PAIRING (' + akunAktif + ') : ' + formatted);
console.log('====================================================\n');
} catch (err) {
console.log('❌ Gagal meminta kode pairing:', err.message);
sudahMintaKode = false;
}
}, 1500);
}
}
if (connection === 'close') {
if (gen !== generasiSoket || sedangGantiAkun) return;
sudahMintaKode = false;
kodePairingTerbaru = null;
if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut) {
statusBot = 'SESI BERAKHIR (logout) — pilih [6] Ganti/Tambah Akun untuk login ulang';
console.log('\n⚠️ Sesi akun [' + akunAktif + '] sudah logout dari WhatsApp. Pilih menu [6] untuk menghubungkan lagi — sementara itu hanya opsi tanpa WA yang tampil. (Folder sesi tidak dihapus otomatis.)');
kirimLogKeOwner(soketIni, '⚠️ Sesi akun [' + akunAktif + '] LOGOUT dari WhatsApp — bot berhenti melayani sampai login ulang lewat terminal (menu [6]).', console.log).catch(() => {});
loopMenu();
} else {
percobaanSambung++;
const jedaSambung = Math.min(2000 * 2 ** (percobaanSambung - 1), 30000);
statusBot = 'Terputus (menyambung ulang dalam ' + Math.round(jedaSambung / 1000) + ' dtk...)';
console.log('🔌 Koneksi terputus, menyambung ulang dalam ' + Math.round(jedaSambung / 1000) + ' detik (percobaan ' + percobaanSambung + ')...');
if (timerSambungUlang) clearTimeout(timerSambungUlang);
timerSambungUlang = setTimeout(() => {
timerSambungUlang = null;
if (gen !== generasiSoket || sedangGantiAkun) return;
try { soketIni.end(undefined); } catch (_) {}
start().catch((e) => console.log('❌ Gagal menyambung ulang:', e.message));
}, jedaSambung);
}
} else if (connection === 'open') {
if (timerSambungUlang) { clearTimeout(timerSambungUlang); timerSambungUlang = null; }
percobaanSambung = 0;
qrTerbaru = null;
kodePairingTerbaru = null;
const sebelumnyaOnline = sudahTerhubungWA(statusBot);
statusBot = 'ONLINE ✅';
if (perluLoginBaru) {
perluLoginBaru = false;
console.log('\n✅ Berhasil terhubung dengan akun [' + akunAktif + ']!');
}
if (!sebelumnyaOnline) console.log('✅ Terhubung ke WhatsApp — semua opsi menu kini terbuka otomatis pada tampilan menu berikutnya.');
loopMenu();
}
});
sock.ev.on('group-participants.update', (u) => {
if (gen !== generasiSoket) return;
invalidasiMetadataGrup(u.id);
// Laporkan ke chat pribadi owner bila bot dimasukkan/dikeluarkan/dijadikan admin.
logPerubahanKeanggotaanBot(soketIni, u, console.log).catch((e) => console.log('[OPSI 16] Gagal log owner:', e.message));
prosesMemberGrup(soketIni, u).catch((e) => console.log('[OPSI 3] Gagal proses member grup:', e.message));
});
sock.ev.on('groups.update', (updates) => {
if (gen !== generasiSoket) return;
// Nama/deskripsi grup berubah di WA: segarkan config & cache metadata agar
// nama grup di terminal/dashboard/panel tidak basi (atau kosong).
for (const u of updates || []) {
if (u?.id && u.subject) { getG(u.id, u.subject); invalidasiMetadataGrup(u.id); }
}
});
sock.ev.on('group.join-request', (u) => {
if (gen !== generasiSoket) return;
prosesPermintaanGabung(soketIni, u).catch((e) => console.log('[OPSI 3] Gagal proses permintaan gabung:', e.message));
});
sock.ev.on('messages.update', (u) => {
if (gen !== generasiSoket) return;
prosesPesanDihapus(soketIni, u).catch((e) => console.log('[OPSI 3] Gagal proses anti-delete:', e.message));
});
sock.ev.on('messages.upsert', async ({ messages }) => {
if (gen !== generasiSoket) return;
try { tokoChatWa.catatBatch(messages); } catch (_) {}
// Routing pesan tinggal di handler.js (terminal hanya memasang guard generasi).
await prosesBatchPesan(soketIni, messages, console.log, { abaikan: () => gen !== generasiSoket || sedangGantiAkun });
});
sock.ev.on('messaging-history.set', ({ messages, contacts }) => {
if (gen !== generasiSoket) return;
try { tokoChatWa.catatBatch(messages || []); } catch (_) {}
try {
for (const c of Array.isArray(contacts) ? contacts : []) {
if (c && c.id && (c.name || c.notify)) tokoChatWa.aturNama(c.id, c.name || c.notify);
}
} catch (_) {}
});
}
start().catch((e) => { console.error('❌ Gagal memulai bot:', e.message); process.exitCode = 1; });
