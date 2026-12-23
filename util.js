// Utilitas bersama semua opsi: normalisasi nomor, spin teks, stream, id unik.
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');

// 0812-3456-789 / +62 812... / 812345... -> 628123456789
function normalisasiNomor(input) {
  let d = String(input || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}

// Domain JID WhatsApp yang dikenal. Target ber-'@' di luar daftar ini
// (mis. "62812@evil", "@g.us", "a@b@c") ditolak — sebelumnya string apa pun
// yang mengandung '@' diteruskan apa adanya ke sendMessage.
const DOMAIN_JID_WA = new Set(['s.whatsapp.net', 'c.us', 'lid', 'g.us', 'broadcast', 'newsletter']);

// Target dengan '@' (grup/LID/dsb) diteruskan apa adanya bila format JID-nya
// valid (bagian lokal digit/status + suffix device opsional, domain WA dikenal).
// Nomor polos divalidasi 9-15 digit setelah normalisasi, selain itu null.
function jidDariTarget(target) {
  const t = String(target || '').trim();
  if (!t) return null;
  if (t.includes('@')) {
    const m = /^([\w.-]+(?::\d+)?)@([a-z0-9.-]+)$/i.exec(t);
    if (!m || !DOMAIN_JID_WA.has(m[2].toLowerCase())) return null;
    return t;
  }
  const d = normalisasiNomor(t);
  if (d.length < 9 || d.length > 15) return null;
  return d + '@s.whatsapp.net';
}

// Buang suffix device Baileys ("62812:4@s.whatsapp.net" -> "62812@s.whatsapp.net")
// dan ambil digit bagian lokalnya. Satu-satunya tempat logika ini — dulu
// normalisasiNomor() dipakai langsung pada JID sehingga digit device ikut
// menempel ("62812" + "4" = nomor owner tidak dikenali lagi).
function normJid(v) {
  return typeof v === 'string' ? v.replace(/:\d+@/, '@') : v;
}
function nomorDariJid(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

// Tanggal YYYY-MM-DD yang benar-benar ada di kalender (menolak rollover
// seperti 2026-02-31 yang oleh Date() biasa berubah jadi 3 Maret).
// Satu-satunya validator tanggal — dulu ada salinan terpisah di opsi3,
// dashboard, dan prompt terminal dengan perilaku berbeda-beda.
function tanggalYmdValid(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// {halo|hai|hei} -> pilih acak satu, mendukung beberapa blok & bersarang sederhana.
function spinTeks(teks) {
  let out = String(teks);
  const re = /\{([^{}]+)\}/;
  let m;
  let guard = 0;
  while ((m = re.exec(out)) && guard++ < 50) {
    const opsi = m[1].split('|');
    const pilih = opsi[Math.floor(Math.random() * opsi.length)];
    out = out.slice(0, m.index) + pilih + out.slice(m.index + m[0].length);
  }
  return out;
}

async function streamKeBuffer(stream, maksByte = Infinity) {
  const batas = Number(maksByte);
  if (!(batas > 0) && batas !== Infinity) throw new TypeError('maksByte harus lebih besar dari 0');
  const chunks = [];
  let total = 0;
  for await (const c of stream) {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
    total += buf.length;
    if (total > batas) {
      const mb = Number.isFinite(batas) ? Math.max(1, Math.ceil(batas / 1048576)) : 0;
      throw new Error('unduhan media melebihi batas ukuran yang diizinkan' + (mb ? ' (maks ' + mb + ' MB)' : ''));
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

function idUnik() {
  return Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Delay yang bisa dibatalkan lewat AbortSignal (spam stop / Ctrl+C).
function tunggu(ms, signal) {
  return new Promise((res) => {
    if (signal?.aborted) return res(false);
    const t = setTimeout(() => { cleanup(); res(true); }, ms);
    const onAbort = () => { clearTimeout(t); res(false); };
    const cleanup = () => signal?.removeEventListener?.('abort', onAbort);
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

// libsignal (dipakai Baileys) menulis log rutin langsung ke console, melewati
// logger pino yang sudah silent — mis. "Closing session" sekali per sesi Signal
// setiap soket ditutup, mengotori terminal. Baris rutin itu disaring di sini;
// error & peringatan lain tetap diteruskan.
const LOG_LIBSIGNAL_RUTIN = [
  'Closing session',
  'Opening session',
  'Session already closed',
  'Session already open',
  'Removing old closed session',
  'Closing open session in favor of incoming prekey bundle',
  'Closing stale open session for new outgoing prekey bundle',
  'Decrypted message with closed session.'
];

function logLibsignalRutin(teks) {
  const t = String(teks || '');
  return LOG_LIBSIGNAL_RUTIN.some((p) => t === p || t.startsWith(p + ' ') || t.startsWith(p + ':'));
}

// "Bad MAC" libsignal: kunci sesi Signal satu pengirim sudah tidak sinkron
// dengan kuncinya saat ini (mis. WA pengirim diinstall ulang / ganti
// perangkat / identitasnya berubah) — pesan masuknya gagal didekripsi.
// Untuk SETIAP pesan seperti itu libsignal menumpahkan 2 baris console.error
// ("Failed to decrypt message with any known session..." + "Session error:"
// beserta stack trace), yang menenggelamkan menu & tools terminal. Baris
// Bad MAC karena itu tidak diteruskan apa adanya: satu baris peringatan
// berisi cara memperbaikinya (maks 1x per 5 menit), sisanya ditelan —
// termasuk argumen stack trace pada panggilan "Session error:". Peringatan
// diawali "[SESI WA]" agar tidak ikut tersaring saat antrian prompt dikuras.
// null = bukan Bad MAC (teruskan), '' = telan, string = tampilkan ini saja.
let _badMacTerakhirDicatat = 0;
const _JEDA_PERINGATAN_BAD_MAC_MS = 300000;
function hasilSaringBadMac(args, kiniMs) {
  const teks = typeof args?.[0] === 'string' ? args[0] : '';
  const badMac = teks.startsWith('Failed to decrypt message with any known session')
    || (teks.startsWith('Session error:') && teks.includes('Bad MAC'));
  if (!badMac) return null;
  const kini = kiniMs === undefined ? Date.now() : kiniMs;
  if (kini - _badMacTerakhirDicatat < _JEDA_PERINGATAN_BAD_MAC_MS) return '';
  _badMacTerakhirDicatat = kini;
  return '[SESI WA] ⚠️ Bad MAC: kunci Signal sesi seorang pengirim sudah tidak sinkron — pesan masuknya gagal dibuka bot (tools dari chat orang itu tidak jalan). Perbaikan: hentikan bot, hapus file sesi pengirim tsb dari folder sesi akun (session-<id>_*.json, identity-key-<id>_*.json, sender-key-*--<id>_*.json), lalu jalankan bot lagi. Pengulangan log Bad MAC disembunyikan sementara.';
}
function resetPeringatanBadMac() { _badMacTerakhirDicatat = 0; }

function pasangFilterLogLibsignal() {
  if (console.__filterLibsignalDipasang) return;
  console.__filterLibsignalDipasang = true;
  for (const metode of ['info', 'warn', 'log', 'error']) {
    const asli = console[metode].bind(console);
    console[metode] = (...args) => {
      const saring = hasilSaringBadMac(args);
      if (saring === '') return;
      if (saring) return asli(saring);
      if (typeof args[0] === 'string' && logLibsignalRutin(args[0])) return;
      asli(...args);
    };
  }
}

function pasangAntrianLogPrompt(promptAktif, opsi = {}) {
  const metodeDaftar = ['log', 'info', 'warn', 'error'];
  const asli = {};
  const antrean = [];
  const tangkap = (metode, args) => {
    if (typeof opsi.tangkap === 'function') {
      try { if (opsi.tangkap(metode, args)) return; } catch (_) {}
    }
    if (antrean.length < 500) antrean.push({ metode, args });
  };
  const flush = () => {
    const item = antrean.splice(0, antrean.length);
    for (const it of item) asli[it.metode](...it.args);
  };
  for (const metode of metodeDaftar) {
    asli[metode] = console[metode].bind(console);
    console[metode] = (...args) => {
      const aktif = typeof promptAktif === 'function' ? promptAktif() : promptAktif;
      if (!aktif) return asli[metode](...args);
      const saring = hasilSaringBadMac(args);
      if (saring === '') return;
      if (saring) {
        tangkap('warn', [saring]);
        return;
      }
      if (typeof args[0] === 'string' && logLibsignalRutin(args[0])) return;
      tangkap(metode, args);
    };
  }
  const lepas = () => {
    for (const metode of metodeDaftar) console[metode] = asli[metode];
    antrean.length = 0;
  };
  return { flush, lepas };
}

// --- Folder sesi WhatsApp ----------------------------------------------------
// Default lama: ~/wa-sesi-pribadi. Di panel Docker (KiosPanel) HOME bisa
// read-only atau berbeda dari volume persisten, jadi WA_SESSION_DIR didahulukan
// dan bila folder default tidak bisa ditulis bot mencoba folder proyek lalu
// tmpdir agar tidak gagal start. Semua modul memakai resolver yang sama.
function buatDirTertulis(dir) {
  const abs = path.resolve(String(dir || ''));
  if (!dir) throw new Error('path kosong');
  fs.mkdirSync(abs, { recursive: true });
  fs.accessSync(abs, fs.constants.W_OK);
  return abs;
}

function kandidatDirSesi(opsi = {}) {
  const opts = typeof opsi === 'string' ? { dir: opsi } : (opsi || {});
  const daftar = [];
  const tambah = (p) => {
    if (p === undefined || p === null || String(p).trim() === '') return;
    const abs = path.resolve(String(p));
    if (!daftar.includes(abs)) daftar.push(abs);
  };
  if (opts.dir) tambah(opts.dir);
  if (!opts.abaikanEnv) tambah(process.env.WA_SESSION_DIR);
  const home = opts.homeDir !== undefined
    ? opts.homeDir
    : (() => { try { return os.homedir(); } catch (_) { return ''; } })();
  if (home) tambah(path.join(home, 'wa-sesi-pribadi'));
  tambah(path.join(opts.rootDir !== undefined ? opts.rootDir : __dirname, 'wa-sesi-pribadi'));
  tambah(path.join(opts.tmpDir !== undefined ? opts.tmpDir : os.tmpdir(), 'wa-sesi-pribadi'));
  return daftar;
}

// Pilih & pastikan folder sesi bisa ditulis. WA_SESSION_DIR eksplisit yang
// gagal ditulis melempar error (jangan diam-diam pindah agar sesi tidak
// hilang saat redeploy); kandidat default boleh jatuh ke folder berikutnya.
function tentukanDirSesi(opsi = {}) {
  const opts = typeof opsi === 'string' ? { dir: opsi } : (opsi || {});
  const eksplisit = String(opts.dir || (!opts.abaikanEnv ? (process.env.WA_SESSION_DIR || '') : '')).trim();
  if (eksplisit) {
    try { return buatDirTertulis(eksplisit); }
    catch (e) { throw new Error('Folder sesi WA_SESSION_DIR tidak bisa ditulis (' + path.resolve(eksplisit) + '): ' + e.message); }
  }
  const kandidat = kandidatDirSesi(opts);
  let galatTerakhir = null;
  for (const dir of kandidat) {
    try {
      buatDirTertulis(dir);
      if (typeof opts.onFallback === 'function' && kandidat[0] && dir !== kandidat[0]) opts.onFallback(dir, kandidat[0]);
      return dir;
    } catch (e) { galatTerakhir = e; }
  }
  throw new Error('Tidak ada folder sesi yang bisa ditulis (dicoba: ' + kandidat.join(', ') + ')' + (galatTerakhir ? ': ' + galatTerakhir.message : ''));
}

// Untuk diagnostik (tanpa membuat folder): pilih kandidat yang sudah ada,
// atau kandidat default pertama bila belum ada satu pun.
function dirSesiEfektif(opsi = {}) {
  const opts = typeof opsi === 'string' ? { dir: opsi } : (opsi || {});
  const eksplisit = String(opts.dir || (!opts.abaikanEnv ? (process.env.WA_SESSION_DIR || '') : '')).trim();
  if (eksplisit) return path.resolve(eksplisit);
  const kandidat = kandidatDirSesi(opts);
  for (const dir of kandidat) {
    try { if (fs.existsSync(dir)) return dir; } catch (_) {}
  }
  return kandidat[0] || path.join(os.tmpdir(), 'wa-sesi-pribadi');
}

// Nama-nama subfolder akun di dirSesi (folder lain/file diabaikan), urut nama.
function daftarAkunSesi(dirSesi) {
  try {
    return fs.readdirSync(dirSesi)
      .filter((f) => { try { return fs.statSync(path.join(dirSesi, f)).isDirectory(); } catch (_) { return false; } })
      .sort();
  } catch (_) {
    return [];
  }
}

// Hapus folder satu akun secara permanen. Nama harus satu komponen path yang
// persis berada di dalam dirSesi — traversal ('../x', 'a/b') ditolak.
function hapusAkunSesi(dirSesi, nama) {
  const target = String(nama || '');
  const root = path.resolve(dirSesi);
  const tujuan = path.resolve(root, target);
  if (!target || target !== path.basename(target) || path.dirname(tujuan) !== root) {
    throw new Error('nama akun tidak valid: ' + (target || '(kosong)'));
  }
  let st;
  try { st = fs.statSync(tujuan); } catch (_) { throw new Error('akun "' + target + '" tidak ditemukan'); }
  if (!st.isDirectory()) throw new Error('akun "' + target + '" bukan folder sesi');
  fs.rmSync(tujuan, { recursive: true, force: true });
  return true;
}

// Sesi dianggap sudah login bila penautan perangkat pernah selesai.
// Jangan hanya mengandalkan creds.registered: di Baileys 7 flag itu hanya
// diset true pada jalur pairing-code tertentu — setelah tautan QR/pairing
// selesai dan tersimpan di disk isinya tetap false, padahal creds.me.id dan
// creds.account sudah terisi. Kalau hanya `registered` yang dicek, bot
// mengira sesi baru di setiap start dan menampilkan QR/pairing terus.
// Sebaliknya me.name '~' adalah placeholder Baileys saat pairing code baru
// diminta tapi belum ditautkan — itu belum login.
function sesiSudahLogin(creds) {
  if (!creds || typeof creds !== 'object') return false;
  if (creds.registered) return true;
  const me = creds.me;
  if (!me?.id) return false;
  if (creds.account) return true;
  return Boolean(me.name && me.name !== '~');
}

// Perangkat dianggap terhubung bila status koneksi terminal ONLINE —
// termasuk jalur WhatsApp Cloud API ('ONLINE (WhatsApp Cloud API) ✅').
// Selama belum ONLINE (belum ditautkan / menunggu scan / terputus / sesi
// berakhir) menu terminal hanya menampilkan opsi yang tidak butuh WA;
// begitu ONLINE semua opsi terbuka otomatis pada tampilan menu berikutnya.
function sudahTerhubungWA(statusBot) {
  return String(statusBot || '').includes('ONLINE');
}

// --- Rate limiter per pengguna untuk perintah berat (!s/!a/!vl/downloader/AI)
// Jeda dibaca dari WA_RATE_LIMIT_MS di process.env (default 4000 ms; 0 = mati)
// — diisi dari .env/shell saat start, dan bisa dimatikan total di test (0).
// Hanya aksi yang LOLOS validasi yang dicatat — perintah yang ditolak karena
// format/durasi tidak ikut menghanguskan jatah cooldown pengguna.
const _cooldownTerakhir = new Map();
function jedaRateLimitMs(depsMs) {
  if (depsMs !== undefined && depsMs !== null) {
    const n = Number(depsMs);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  const n = parseInt(process.env.WA_RATE_LIMIT_MS || '4000', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 60000) : 0;
}
function kunciPenggunaDariPesan(msg) {
  const jid = msg?.key?.remoteJid || '';
  const sender = normJid(msg?.key?.participant || msg?.key?.participantPn || jid);
  return jid + '|' + sender;
}
// Coba ambil giliran: { boleh:true } bila lewat atau limiter mati; bila belum
// lewat jeda, { boleh:false, sisaMs } dan waktu terakhir TIDAK diperbarui.
function cobaAmbilGiliran(kunci, jedaMs) {
  const jeda = jedaRateLimitMs(jedaMs);
  if (!jeda) return { boleh: true, sisaMs: 0 };
  const kini = Date.now();
  const terakhir = _cooldownTerakhir.get(kunci) || 0;
  const sisa = terakhir + jeda - kini;
  if (sisa > 0) return { boleh: false, sisaMs: sisa };
  if (_cooldownTerakhir.size > 500) {
    for (const [k, v] of _cooldownTerakhir) if (kini - v > jeda) _cooldownTerakhir.delete(k);
  }
  _cooldownTerakhir.set(kunci, kini);
  return { boleh: true, sisaMs: 0 };
}
function resetRateLimit() { _cooldownTerakhir.clear(); }
function pesanCooldown(sisaMs) {
  const dtk = Math.max(1, Math.ceil((Number(sisaMs) || 0) / 1000));
  return '⏳ Pelan-pelan ya — tunggu ' + dtk + ' detik sebelum memakai perintah berat lagi (anti-spam per pengguna).';
}

// --- Statistik sesi berjalan (dashboard terminal) ---------------------------
// Counter in-memory sejak bot start — dicatat handler & tiap opsi yang sukses.
const _statistik = { pesan: 0, stiker: 0, videoLirik: 0, downloader: 0, ai: 0, games: 0, mediaEfek: 0, broadcast: 0, dokumen: 0, rpg: 0, osint: 0, error: 0 };
function catatStatistik(jenis) {
  if (Object.prototype.hasOwnProperty.call(_statistik, jenis)) _statistik[jenis]++;
}
function ambilStatistik() { return { ..._statistik }; }
function resetStatistik() { for (const k of Object.keys(_statistik)) _statistik[k] = 0; }

// --- Owner bot (dari .env OWNER_NUMBER) -------------------------------------
function nomorOwner() {
  return normalisasiNomor(process.env.OWNER_NUMBER || '');
}
function jidOwner() {
  const n = nomorOwner();
  return n ? n + '@s.whatsapp.net' : null;
}
// Apakah pengirim pesan adalah owner bot? Nomor dibandingkan sebagai digit
// ternormalisasi (device suffix & format +62/08 diabaikan). Tanpa
// OWNER_NUMBER di .env, tidak ada yang dianggap owner.
function pengirimAdalahOwner(msg) {
  const owner = nomorOwner();
  if (!owner) return false;
  const jid = msg?.key?.participant || msg?.key?.participantPn || msg?.key?.remoteJid || '';
  return normalisasiNomor(nomorDariJid(jid)) === owner;
}

// --- Role & hak akses bertingkat ---------------------------------------------
// Owner Utama   : OWNER_NUMBER — semua akses (broadcast, jadwal, sistem).
// Moderator     : MODERATOR_NUMBERS (pisah koma di .env) — staff bot: akses
//                 premium (AI/downloader/media tanpa rate limit) TANPA hak
//                 mengubah pengaturan sistem (broadcast tetap owner-only).
// User Biasa    : semua nomor lain — fitur publik + rate limiter normal.
function daftarModerator() {
  return String(process.env.MODERATOR_NUMBERS || '')
    .split(',')
    .map((n) => normalisasiNomor(n))
    .filter((n) => n.length >= 9 && n.length <= 15);
}
function nomorPengirim(msg) {
  const jid = msg?.key?.participant || msg?.key?.participantPn || msg?.key?.remoteJid || '';
  return normalisasiNomor(nomorDariJid(jid));
}
function peranPengguna(msg) {
  if (pengirimAdalahOwner(msg)) return 'owner';
  if (daftarModerator().includes(nomorPengirim(msg))) return 'moderator';
  return 'user';
}
// Akses premium = bisa memakai perintah berat tanpa cooldown rate limiter.
function punyaAksesPremium(msg) {
  const peran = peranPengguna(msg);
  return peran === 'owner' || peran === 'moderator';
}

// --- HTTP bersama (satu-satunya client HTTP mentah) -------------------------
// Dulu tiap opsi menulis fetch sendiri: opsi4 membatasi redirect (5), opsi13
// (TTS) & opsi14 & opsi20 TIDAK — redirect-loop (A->B->A) menggantung command
// selamanya; kirimViaCloudAPI di terminal bahkan tanpa timeout dan
// JSON.parse tanpa try/catch bisa menjatuhkan proses. Semua kini lewat sini:
// batas redirect, batas byte, dan timeout selalu dipasang.
// Mengembalikan { status, headers, body:Buffer } untuk status berapa pun
// (403/404 BUKAN error di sini — pemanggil yang memutuskan); yang melempar
// hanya kegagalan jaringan/timeout/ukuran/redirect berlebih.
function ambilHttp(url, opsi = {}) {
  const timeoutMs = opsi.timeoutMs || 10000;
  const maksByte = opsi.maksByte || 2000000;
  const maksRedirect = opsi.redirects !== undefined ? opsi.redirects : 5;
  const jalan = (urlTujuan, metode, body, sisaRedirect) => new Promise((resolveOuter, rejectOuter) => {
    // Settle-once: req.destroy(error) memicu 'error' DAN 'end' pada respons —
    // tanpa guard ini 'end' bisa resolve(body kosong) lebih dulu daripada
    // reject(error)-nya (bug yang membuat batas ukuran tidak pernah menolak).
    let selesai = false;
    const resolve = (v) => { if (!selesai) { selesai = true; resolveOuter(v); } };
    const reject = (e) => { if (!selesai) { selesai = true; rejectOuter(e); } };
    let u;
    try { u = new URL(urlTujuan); } catch (e) { return reject(e); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('protokol tidak didukung: ' + u.protocol));
    const lib = u.protocol === 'http:' ? http : https;
    const headers = { ...(opsi.headers || {}) };
    if (body !== undefined && body !== null && headers['Content-Length'] === undefined) {
      headers['Content-Length'] = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(String(body));
    }
    const req = lib.request(u, { method: metode, headers, timeout: timeoutMs }, (res) => {
      const status = res.statusCode || 0;
      const isRedirect = [301, 302, 303, 307, 308].includes(status) && res.headers.location;
      if (isRedirect) {
        res.resume(); // buang body redirect sambil mengikuti Location
        if (sisaRedirect <= 0) return reject(new Error('Too many redirects'));
        const tujuan = new URL(res.headers.location, u).href;
        // 303 selalu jadi GET tanpa body; metode lain dipertahankan apa adanya.
        const lanjutMetode = status === 303 ? 'GET' : metode;
        const lanjutBody = status === 303 ? undefined : body;
        return resolve(jalan(tujuan, lanjutMetode, lanjutBody, sisaRedirect - 1));
      }
      // JANGAN res.resume() sebelum listener 'data' terpasang — data bisa
      // mengalir hilang lebih dulu (body kosong) pada respons kecil.
      const chunks = [];
      let total = 0;
      res.on('data', (c) => {
        total += c.length;
        if (total > maksByte) { reject(new Error('Response too large')); req.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
    if (body !== undefined && body !== null) req.write(body);
    req.end();
  });
  return jalan(url, opsi.metode || 'GET', opsi.body, maksRedirect);
}

// --- Binary eksternal bersama ------------------------------------------------
// Pengganti puluhan salinan promisified execFile di tiap opsi (timeout,
// maxBuffer, error.stderr). Resolve ke stdout (string, atau Buffer bila
// opsi.encoding='buffer'); error membawa .stdout/.stderr mentah.
function jalankanBinary(file, args, opsi = {}) {
  const o = typeof opsi === 'number' ? { timeout: opsi } : (opsi || {});
  return new Promise((resolve, reject) => {
    execFile(file, args, {
      timeout: o.timeout || 60000,
      maxBuffer: o.maxBuffer || 4 * 1024 * 1024,
      encoding: o.encoding || 'utf8'
    }, (e, stdout, stderr) => {
      if (e) { e.stdout = stdout; e.stderr = stderr ? String(stderr) : ''; return reject(e); }
      return resolve(stdout);
    });
  });
}
// Probe binary: stdout bila sukses, null bila gagal (pola cek ffmpeg/whisper/yt-dlp).
async function probeBinary(file, args = ['--version'], opsi = {}) {
  try { return await jalankanBinary(file, args, opsi); } catch (_) { return null; }
}

// --- QR terminal ringkas (Braille 2x4 modul per sel) ------------------------
// qrcode-terminal "small" masih memakai 1 modul per kolom / 2 baris per baris
// teks sehingga QR login WhatsApp besar (~63 kolom x 33 baris). Dengan
// Braille, satu sel menampung 2x4 modul: QR jadi ~31 kolom x 16 baris
// (sekitar separuh lebar & tinggi, dekat 5x5 cm di terminal standar).
// Mode ANSI memaksa latar putih + titik hitam (aman untuk tema gelap/terang);
// mode polos (mis. log APK non-TTY) memakai titik terang untuk modul terang
// di atas latar gelap.
function renderQrBraille(teks, opsi = {}) {
  const QRCode = require('qrcode');
  const qr = QRCode.create(String(teks == null ? '' : teks), { errorCorrectionLevel: 'L' });
  const ukuran = qr.modules.size;
  const margin = Number.isFinite(Number(opsi.margin)) ? Math.max(0, Math.floor(Number(opsi.margin))) : 4;
  const total = ukuran + margin * 2;
  const ansi = opsi.ansi !== undefined
    ? Boolean(opsi.ansi)
    : Boolean(process.stdout.isTTY && process.env.TERM !== 'dumb' && process.env.WA_BOT_HEADLESS !== '1');
  // Urutan bit Braille: kiri atas ke bawah lalu kanan atas ke bawah.
  const posisi = [
    [0, 0, 0x01], [0, 1, 0x02], [0, 2, 0x04], [0, 3, 0x40],
    [1, 0, 0x08], [1, 1, 0x10], [1, 2, 0x20], [1, 3, 0x80]
  ];
  const gelap = (r, c) => {
    const rr = r - margin;
    const cc = c - margin;
    if (rr < 0 || cc < 0 || rr >= ukuran || cc >= ukuran) return false;
    return Boolean(qr.modules.get(rr, cc));
  };
  const baris = [];
  for (let y = 0; y < Math.ceil(total / 4); y++) {
    let isi = '';
    for (let x = 0; x < Math.ceil(total / 2); x++) {
      let bit = 0;
      for (const [dx, dy, mask] of posisi) {
        const r = y * 4 + dy;
        const c = x * 2 + dx;
        const modulGelap = (r < total && c < total) ? gelap(r, c) : false;
        const titik = ansi ? modulGelap : !modulGelap;
        if (titik) bit |= mask;
      }
      isi += bit === 0 ? ' ' : String.fromCharCode(0x2800 + bit);
    }
    baris.push(ansi ? '\x1b[30;47m' + isi + '\x1b[0m' : isi);
  }
  return baris.join('\n');
}

module.exports = { normalisasiNomor, kandidatDirSesi, tentukanDirSesi, dirSesiEfektif, jidDariTarget, spinTeks, streamKeBuffer, idUnik, escapeRegExp, tunggu, logLibsignalRutin, hasilSaringBadMac, resetPeringatanBadMac, pasangFilterLogLibsignal, pasangAntrianLogPrompt, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin, sudahTerhubungWA, jedaRateLimitMs, kunciPenggunaDariPesan, cobaAmbilGiliran, resetRateLimit, pesanCooldown, catatStatistik, ambilStatistik, resetStatistik, nomorOwner, jidOwner, pengirimAdalahOwner, daftarModerator, nomorPengirim, peranPengguna, punyaAksesPremium, normJid, nomorDariJid, tanggalYmdValid, ambilHttp, jalankanBinary, probeBinary, renderQrBraille };
