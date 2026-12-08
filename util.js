// Utilitas bersama semua opsi: normalisasi nomor, spin teks, stream, id unik.
const fs = require('fs');
const path = require('path');

// 0812-3456-789 / +62 812... / 812345... -> 628123456789
function normalisasiNomor(input) {
  let d = String(input || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}

// Target dengan '@' (grup/LID/dsb) diteruskan apa adanya.
// Nomor polos divalidasi 9-15 digit setelah normalisasi, selain itu null.
function jidDariTarget(target) {
  const t = String(target || '').trim();
  if (!t) return null;
  if (t.includes('@')) return t;
  const d = normalisasiNomor(t);
  if (d.length < 9 || d.length > 15) return null;
  return d + '@s.whatsapp.net';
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

async function streamKeBuffer(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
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

function pasangFilterLogLibsignal() {
  if (console.__filterLibsignalDipasang) return;
  console.__filterLibsignalDipasang = true;
  for (const metode of ['info', 'warn', 'log']) {
    const asli = console[metode].bind(console);
    console[metode] = (...args) => {
      if (typeof args[0] === 'string' && logLibsignalRutin(args[0])) return;
      asli(...args);
    };
  }
}

function pasangAntrianLogPrompt(promptAktif) {
  const metodeDaftar = ['log', 'info', 'warn', 'error'];
  const asli = {};
  const antrean = [];
  const flush = () => {
    const item = antrean.splice(0, antrean.length);
    for (const it of item) asli[it.metode](...it.args);
  };
  for (const metode of metodeDaftar) {
    asli[metode] = console[metode].bind(console);
    console[metode] = (...args) => {
      const aktif = typeof promptAktif === 'function' ? promptAktif() : promptAktif;
      if (!aktif) return asli[metode](...args);
      if (typeof args[0] === 'string' && logLibsignalRutin(args[0])) return;
      if (antrean.length < 500) antrean.push({ metode, args });
    };
  }
  const lepas = () => {
    for (const metode of metodeDaftar) console[metode] = asli[metode];
    antrean.length = 0;
  };
  return { flush, lepas };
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
  const sender = msg?.key?.participant || msg?.key?.participantPn || jid;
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
  return normalisasiNomor(String(jid).split('@')[0]) === owner;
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
  return normalisasiNomor(String(jid).split('@')[0]);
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

module.exports = { normalisasiNomor, jidDariTarget, spinTeks, streamKeBuffer, idUnik, escapeRegExp, tunggu, logLibsignalRutin, pasangFilterLogLibsignal, pasangAntrianLogPrompt, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin, sudahTerhubungWA, jedaRateLimitMs, kunciPenggunaDariPesan, cobaAmbilGiliran, resetRateLimit, pesanCooldown, catatStatistik, ambilStatistik, resetStatistik, nomorOwner, jidOwner, pengirimAdalahOwner, daftarModerator, nomorPengirim, peranPengguna, punyaAksesPremium };
