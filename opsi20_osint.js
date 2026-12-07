// Opsi 20: OSINT Username/Email Scanner — integrasi tool eksternal Python
// `user-scanner` (kaifcodec/user-scanner, MIT) sebagai binary opsional,
// pola yang sama dengan whisper/yt-dlp/adb di repo ini:
//   - Deteksi: binary `user-scanner` di PATH (atau env USER_SCANNER_PATH),
//     fallback `python3 -m user_scanner`.
//   - Scan dijalankan sebagai proses anak (args array, tanpa shell) dengan
//     output JSON ke berkas temp, lalu diringkas untuk terminal/WA.
//   - Modul yang bisa mengirim notifikasi/email ke akun ("loud") dilewati
//     tool secara default (tanpa --allow-loud), dan scan WA memakai
//     --no-nsfw secara default. Gunakan hanya untuk data publik & tujuan sah.
// Install: pip install user-scanner   (butuh Python 3.10+)
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium, idUnik } = require('./util');
const { teksPesan } = require('./opsi2_stiker');

function binaryUserScanner() { return process.env.USER_SCANNER_PATH || 'user-scanner'; }

let cacheDeteksi = null;
async function cekUserScanner(deps = {}) {
  if (cacheDeteksi && !deps.lewatiCache) return cacheDeteksi;
  const coba = (file, args) => new Promise((res) => execFile(file, args, { timeout: 15000, maxBuffer: 256 * 1024 }, (e) => res(!e)));
  const bin = deps.binary || binaryUserScanner();
  if (await coba(bin, ['--help'])) {
    cacheDeteksi = { ada: true, cara: 'binary', perintah: [bin], versi: null };
    return cacheDeteksi;
  }
  const python = deps.python || 'python3';
  if (await coba(python, ['-m', 'user_scanner', '--help'])) {
    cacheDeteksi = { ada: true, cara: 'python-module', perintah: [python, '-m', 'user_scanner'], versi: null };
    return cacheDeteksi;
  }
  cacheDeteksi = { ada: false, cara: null, perintah: null, versi: null };
  return cacheDeteksi;
}

function timeoutScanMs() {
  const dtk = parseInt(process.env.OSINT_TIMEOUT_DETIK || '600', 10);
  const aman = Number.isFinite(dtk) && dtk > 0 ? Math.min(dtk, 1800) : 600;
  return aman * 1000;
}

// username: huruf/angka/._- (2-64 karakter, @ di depan dibuang pemanggil)
function validasiUsername(v) {
  const t = String(v || '').trim().replace(/^@/, '');
  return /^[A-Za-z0-9._-]{2,64}$/.test(t) ? t : null;
}
function validasiEmail(v) {
  const t = String(v || '').trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(t) && t.length <= 254 ? t : null;
}

// .osint <username> | .osint email <alamat> | .osintemail <alamat> | .cekuser <username>
function uraiPerintahOsint(teks) {
  const t = String(teks || '').trim();
  let m = /^[!.](osintemail|emailosint)(?=\s|$)/i.exec(t);
  if (m) return { jenis: 'email', target: t.slice(m[0].length).trim().split(/\s+/)[0] || '' };
  m = /^[!.](osint|cekuser|cekusername)(?=\s|$)/i.exec(t);
  if (!m) return null;
  let sisa = t.slice(m[0].length).trim();
  if (/^email\s+/i.test(sisa)) return { jenis: 'email', target: sisa.replace(/^email\s+/i, '').split(/\s+/)[0] || '' };
  return { jenis: 'username', target: sisa.split(/\s+/)[0] || '' };
}

function statusPositif(status) {
  return ['found', 'registered'].includes(String(status || '').toLowerCase());
}

// Ringkas hasil JSON user-scanner menjadi teks terminal/WA.
function formatHasilOsint(hasil, target, opsi = {}) {
  const semua = Array.isArray(hasil) ? hasil : [];
  const positif = semua.filter((r) => statusPositif(r.status));
  const error = semua.filter((r) => String(r.status || '').toLowerCase() === 'error');
  const maksBaris = opsi.maksBaris || 40;
  const baris = positif.slice(0, maksBaris).map((r) => {
    const extra = r.extra && typeof r.extra === 'object' ? r.extra : {};
    const nama = extra.name || extra.fullname || extra.display_name || '';
    const pengikut = extra.followers || extra.follower_count || extra.subscribers || '';
    const rincian = [nama, pengikut ? String(pengikut) + ' pengikut/subscriber' : ''].filter(Boolean).join(' • ');
    return '• *' + (r.site_name || '?') + '* (' + (r.category || '?') + ')' + (r.url ? ' — ' + r.url : '') + (rincian ? '\n   ' + rincian : '');
  });
  const sisa = positif.length - baris.length;
  return [
    '🔎 *OSINT: ' + target + '*',
    'Ditemukan/didaftar di *' + positif.length + ' platform* dari ' + semua.length + ' yang diperiksa' + (error.length ? ' (' + error.length + ' error/terlewat)' : '') + ':',
    '',
    ...(baris.length ? baris : ['(tidak ada yang ditemukan pada scan ini)']),
    ...(sisa > 0 ? ['…dan ' + sisa + ' lainnya (persingkat dengan kategori tertentu, contoh: kategori social, dev)'] : []),
    '',
    '_Sumber: user-scanner (data profil publik) — gunakan dengan bijak hanya untuk data publik & tujuan sah._'
  ].join('\n');
}

function dirHasilOsint() {
  const dir = path.join(__dirname, 'hasil_osint');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Jalankan satu scan; mengembalikan { hasil (array JSON), fileJson }.
async function jalankanScanOsint(target, jenis, opsi = {}, deps = {}) {
  const deteksi = deps.deteksi || opsi.deteksi || (await cekUserScanner(deps));
  if (!deteksi.ada) throw new Error('user-scanner tidak ditemukan');
  const outPath = path.join(dirHasilOsint(), idUnik() + '_osint.json');
  // perintah deteksi sudah memuat awalan lengkap ([binary] atau
  // [python3, '-m', 'user_scanner']) — argsExec mengambil slice(1)-nya.
  const args = [];
  args.push(jenis === 'email' ? '-e' : '-u', target, '-f', 'json', '-o', outPath, '--no-nsfw');
  if (opsi.category) args.push('-c', String(opsi.category));
  if (opsi.semua) args.push('--all');
  if (opsi.verbose) args.push('-v');
  const file = deteksi.perintah[0];
  const argsExec = [...deteksi.perintah.slice(1), ...args];
  await new Promise((res, rej) => execFile(file, argsExec, { timeout: opsi.timeoutMs || timeoutScanMs(), maxBuffer: 16 * 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; return rej(e); }
    return res();
  }));
  if (!fs.existsSync(outPath)) throw new Error('user-scanner selesai tanpa berkas hasil JSON');
  const hasil = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  return { hasil: Array.isArray(hasil) ? hasil : [hasil], fileJson: outPath };
}

const TEKS_TANPA_SCANNER = '🔎 *OSINT Scanner belum terinstall di server.*\nScannernya adalah tool Python `user-scanner` (kaifcodec/user-scanner, MIT) — bot menjalankannya sebagai binary eksternal.\nInstall di server:\n• *pip install user-scanner* (butuh Python 3.10+), atau\n• set env *USER_SCANNER_PATH* ke binary-nya bila terpasang di lokasi lain.\nRepo: https://github.com/kaifcodec/user-scanner';

async function prosesOsint(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim() || (teksPesan(mc) || '').trim();
  const cmd = uraiPerintahOsint(teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});

  const targetBersih = cmd.jenis === 'email' ? validasiEmail(cmd.target) : validasiUsername(cmd.target);
  if (!targetBersih) {
    await balas(cmd.jenis === 'email'
      ? 'Format: *.osintemail nama@contoh.com*'
      : 'Format: *.osint <username>* (2-64 karakter huruf/angka/._-)\nContoh: .osint johndoe · Scan email: .osintemail nama@contoh.com\nScan per kategori: .osint <username> social (social/dev/forum/dll — kategori terpisah koma)');
    return true;
  }
  // Kategori opsional: kata setelah target pada perintah username.
  const tokenSisa = teks.trim().slice(teks.trim().toLowerCase().indexOf(targetBersih.toLowerCase()) + targetBersih.length).trim();
  const kategori = /^[a-z]+(,[a-z]+)*$/i.test(tokenSisa) ? tokenSisa : null;

  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':osint', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const deteksi = deps.deteksi || (deps.cekScanner ? await deps.cekScanner() : await cekUserScanner(deps));
  if (!deteksi.ada) { await balas(TEKS_TANPA_SCANNER); return true; }

  try {
    await balas('🔎 Memindai ' + cmd.jenis + ' *' + targetBersih + '* di ribuan platform… (bisa beberapa menit, mohon tunggu)');
    const scan = deps.jalankanScan
      ? await deps.jalankanScan(targetBersih, cmd.jenis, { category: kategori, deteksi })
      : await jalankanScanOsint(targetBersih, cmd.jenis, { category: kategori, deteksi }, deps);
    const ringkas = formatHasilOsint(scan.hasil, targetBersih).slice(0, 3500);
    await balas(ringkas + '\n\n📄 JSON lengkap: ' + path.basename(scan.fileJson || 'hasil_osint'));
    catatStatistik('osint');
    log('[OPSI 20] OSINT ' + cmd.jenis + ' ' + targetBersih + ' -> ' + scan.hasil.length + ' hasil ke ' + jid);
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 20] Gagal scan: ' + detail);
    await balas('❌ Scan OSINT gagal: ' + detail.slice(0, 180) + '\nCoba lagi nanti, atau persempit dengan kategori: .osint ' + targetBersih + ' social');
    return true;
  }
}

module.exports = {
  prosesOsint, cekUserScanner, jalankanScanOsint, formatHasilOsint,
  uraiPerintahOsint, validasiUsername, validasiEmail, statusPositif,
  binaryUserScanner, TEKS_TANPA_SCANNER, _resetCacheDeteksi: () => { cacheDeteksi = null; }
};
