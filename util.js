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
  'Closing stale open session for new outgoing prekey bundle'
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

module.exports = { normalisasiNomor, jidDariTarget, spinTeks, streamKeBuffer, idUnik, escapeRegExp, tunggu, logLibsignalRutin, pasangFilterLogLibsignal, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin };
