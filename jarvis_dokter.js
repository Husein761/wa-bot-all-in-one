'use strict';
// jarvis_dokter.js — "dokter" perangkat untuk J.A.R.V.I.S:
// memeriksa kesehatan instalasi bot (Node, dependensi, .env, sesi WA,
// config grup, izin file, folder, binary opsional, ruang disk) dan
// menjalankan perbaikan aman yang bisa diotomatiskan. Tanpa dependensi baru.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = __dirname;

function cfgPathGrup() {
  return process.env.WA_GROUPS_CONFIG || path.join(ROOT, 'groups_config.json');
}
function dirSesi() {
  return process.env.WA_SESSION_DIR || path.join(os.homedir(), 'wa-sesi-pribadi');
}

// Jalankan perintah eksternal tanpa shell (argumen array, aman dari injeksi).
function jalankan(cmd, args, opsi = {}) {
  const batas = opsi.timeoutMs || 8000;
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, {
        cwd: opsi.cwd || ROOT,
        timeout: batas,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024
      }, (err, stdout, stderr) => {
        const kode = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        resolve({
          ok: !err,
          kode,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          error: err ? (err.code === 'ENOENT' ? 'perintah tidak ditemukan' : err.message) : ''
        });
      });
    } catch (e) {
      resolve({ ok: false, kode: 1, stdout: '', stderr: '', error: e.message });
    }
  });
}

function adaFile(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}
function izinPemilikSaja(p) {
  try { return (fs.statSync(p).mode & 0o077) === 0; } catch (_) { return true; }
}
function bacaJson(p) {
  try { return { ok: true, nilai: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch (e) { return { ok: false, pesan: e.message }; }
}

const BINER_OPSIONAL = [
  { nama: 'ffmpeg', args: ['-version'], fitur: 'stiker & video lirik', pasang: 'sudo apt install -y ffmpeg (Termux: pkg install -y ffmpeg)' },
  { nama: 'yt-dlp', args: ['--version'], fitur: 'downloader !tt/!ig/!yt', pasang: 'pip install -U yt-dlp' },
  { nama: 'whisper', args: ['--help'], fitur: 'transkrip lirik otomatis', pasang: 'pip install openai-whisper' },
  { nama: 'adb', args: ['version'], fitur: 'ADB Console', pasang: 'sudo apt install -y adb (Termux: pkg install android-tools)' }
];

const MODUL_WAJIB = ['@whiskeysockets/baileys', 'qrcode', 'pino'];
const FOLDER_PENTING = ['temp', 'backup', 'hasil_video', 'hasil_adb', 'hasil_osint'];

async function cekBiner(daftar, cmd) {
  const hasil = {};
  await Promise.all(daftar.map(async (b) => {
    const r = await cmd(b.nama, b.args, { timeoutMs: 5000 });
    hasil[b.nama] = r.ok;
  }));
  return hasil;
}

function levelUrut(l) { return l === 'error' ? 0 : l === 'warn' ? 1 : 2; }

// Periksa seluruh kesehatan instalasi. Mengembalikan:
// { ok, skor, temuan: [{ id, level:'ok'|'warn'|'error', judul, detail, saran, autoFix, data }] }
async function diagnosa(opsi = {}) {
  const root = opsi.rootDir || ROOT;
  const cmd = opsi.jalankan || jalankan;
  const sesiDir = opsi.dirSesi || dirSesi();
  const cfg = opsi.cfgPath || cfgPathGrup();
  const envPath = opsi.envPath || path.join(root, '.env');
  const temuan = [];
  const tambah = (id, level, judul, detail, saran = '', autoFix = null, data = null) => {
    temuan.push({ id, level, judul, detail, saran, autoFix, data });
  };

  // 1. Versi Node.js
  const major = Number(String(process.version).replace(/^v/, '').split('.')[0]) || 0;
  if (major >= 20) tambah('node', 'ok', 'Node.js ' + process.version, 'Memenuhi syarat Baileys 7.x (>=20)');
  else tambah('node', 'error', 'Node.js ' + process.version, 'Terlalu lama — Baileys 7.x butuh Node.js 20+', 'Pasang Node 20+: nvm install 20 && nvm use 20');

  // 2. package.json & dependensi
  const pkgPath = path.join(root, 'package.json');
  const pkg = bacaJson(pkgPath);
  if (!pkg.ok) {
    tambah('package', 'error', 'package.json rusak', pkg.pesan, 'Pulihkan package.json dari git (git checkout -- package.json)');
  } else {
    tambah('package', 'ok', 'package.json valid', 'Versi ' + (pkg.nilai.version || '?'));
  }
  const modulHilang = MODUL_WAJIB.filter((m) => !adaFile(path.join(root, 'node_modules', ...m.split('/'), 'package.json')));
  if (!modulHilang.length) {
    tambah('dependensi', 'ok', 'Dependensi terpasang', 'Modul inti (' + MODUL_WAJIB.join(', ') + ') ditemukan');
  } else {
    tambah('dependensi', 'error', 'Dependensi belum lengkap', 'Hilang: ' + modulHilang.join(', '), 'Jalankan: npm install', 'pasang_dependensi');
  }

  // 3. Config grup (groups_config.json)
  if (!fs.existsSync(cfg)) {
    tambah('config', 'warn', 'Config grup belum ada', 'Belum ada ' + path.basename(cfg), 'Akan dibuat otomatis saat bot pertama menyentuh grup (atau jalankan perbaiki)', 'buat_config');
  } else {
    const c = bacaJson(cfg);
    if (!c.ok || !c.nilai || typeof c.nilai !== 'object' || Array.isArray(c.nilai)) {
      tambah('config', 'error', 'Config grup rusak', c.ok ? 'Isi bukan objek JSON' : c.pesan, 'Cadangkan lalu reset ke {} (perbaiki otomatis)', 'reset_config');
    } else {
      tambah('config', 'ok', 'Config grup valid', Object.keys(c.nilai).length + ' grup tersimpan');
    }
  }

  // 4. .env
  if (!fs.existsSync(envPath)) {
    tambah('env', 'warn', '.env belum ada', 'Bot tetap jalan tanpa .env, tetapi fitur owner/AI/dashboard perlu isian', 'Buat .env dan isi OWNER_NUMBER=628xxx (lihat README)');
  } else {
    const isi = fs.readFileSync(envPath, 'utf8');
    const owner = /^\s*OWNER_NUMBER\s*=\s*(\S+)/m.exec(isi);
    if (!owner || !String(owner[1]).replace(/["']/g, '').trim()) {
      tambah('env_owner', 'warn', 'OWNER_NUMBER kosong', 'Fitur owner (broadcast, spam, JARVIS manajemen) nonaktif tanpa OWNER_NUMBER', 'Isi OWNER_NUMBER=628xxxxxxxxxx di .env');
    } else {
      tambah('env_owner', 'ok', 'OWNER_NUMBER terisi', 'Fitur owner aktif');
    }
    if (!izinPemilikSaja(envPath)) {
      tambah('env', 'warn', 'Izin .env terlalu terbuka', 'File .env bisa dibaca pengguna lain', 'Ubah izin menjadi 600 (perbaiki otomatis)', 'izin_env');
    } else {
      tambah('env', 'ok', '.env aman', 'Izin file hanya pemilik');
    }
  }

  // 5. Sesi WhatsApp
  let akunSesi = [];
  try {
    akunSesi = fs.readdirSync(sesiDir).filter((f) => {
      try { return fs.statSync(path.join(sesiDir, f)).isDirectory() && fs.existsSync(path.join(sesiDir, f, 'creds.json')); } catch (_) { return false; }
    });
  } catch (_) {}
  if (!akunSesi.length) {
    tambah('sesi', 'warn', 'Belum ada sesi login WA', 'Folder ' + sesiDir + ' tidak berisi creds.json', 'Jalankan bot lalu pilih menu [6] untuk menghubungkan perangkat');
  } else {
    const terbuka = [];
    for (const a of akunSesi) {
      const creds = path.join(sesiDir, a, 'creds.json');
      if (!izinPemilikSaja(creds)) terbuka.push(creds);
    }
    if (terbuka.length) tambah('sesi', 'warn', 'Izin sesi WA terlalu terbuka', terbuka.length + ' file creds.json bisa dibaca pengguna lain', 'Ubah izin file sesi menjadi 600 (perbaiki otomatis)', 'izin_sesi', { files: terbuka });
    else tambah('sesi', 'ok', 'Sesi WA ditemukan', akunSesi.length + ' akun siap dipakai');
  }

  // 6. api_config.json (Cloud API)
  const apiCfg = path.join(root, 'api_config.json');
  if (adaFile(apiCfg) && !izinPemilikSaja(apiCfg)) {
    tambah('api_config', 'warn', 'Izin api_config.json terlalu terbuka', 'Token Cloud API bisa dibaca pengguna lain', 'Ubah izin menjadi 600 (perbaiki otomatis)', 'izin_api', { files: [apiCfg] });
  }

  // 7. Folder penting & hak tulis
  const folderHilang = FOLDER_PENTING.filter((d) => {
    try { return !fs.statSync(path.join(root, d)).isDirectory(); } catch (_) { return true; }
  });
  if (folderHilang.length) {
    tambah('folder', 'warn', 'Folder kerja belum lengkap', 'Belum ada: ' + folderHilang.join(', '), 'Buat folder yang hilang (perbaiki otomatis)', 'buat_folder', { dirs: folderHilang.map((d) => path.join(root, d)) });
  } else {
    try { fs.accessSync(root, fs.constants.W_OK); tambah('folder', 'ok', 'Folder kerja siap', 'Semua folder penting ada & bisa ditulis'); }
    catch (_) { tambah('folder', 'error', 'Folder proyek tidak bisa ditulis', 'Tidak ada izin tulis di ' + root, 'Perbaiki kepemilikan/izin folder proyek'); }
  }

  // 8. Ruang disk
  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync(root);
      const bebasMb = Math.floor((Number(st.bavail) * Number(st.bsize)) / 1048576);
      if (bebasMb < 200) tambah('disk', 'warn', 'Ruang disk menipis', 'Sisa ' + bebasMb + ' MB', 'Bersihkan folder temp/, backup/ lama, atau file di luar proyek');
      else tambah('disk', 'ok', 'Ruang disk cukup', 'Sisa ' + bebasMb + ' MB');
    }
  } catch (_) {}

  // 9. Binary opsional (ffmpeg, yt-dlp, whisper, adb)
  if (opsi.cekBiner !== false) {
    const hasilBin = await (opsi.cekBin || cekBiner)(BINER_OPSIONAL, cmd);
    for (const b of BINER_OPSIONAL) {
      if (hasilBin[b.nama]) tambah('biner_' + b.nama, 'ok', b.nama + ' terpasang', 'Mendukung ' + b.fitur);
      else tambah('biner_' + b.nama, 'warn', b.nama + ' tidak ditemukan', 'Fitur ' + b.fitur + ' tidak tersedia', 'Pasang: ' + b.pasang);
    }
  }

  temuan.sort((a, b) => levelUrut(a.level) - levelUrut(b.level));
  const jumlahError = temuan.filter((t) => t.level === 'error').length;
  const jumlahWarn = temuan.filter((t) => t.level === 'warn').length;
  const skor = Math.max(0, 100 - jumlahError * 20 - jumlahWarn * 5);
  return { ok: jumlahError === 0, skor, jumlahError, jumlahWarn, temuan };
}

const IKON_LEVEL = { ok: '✅', warn: '⚠️', error: '❌' };

function formatDiagnosa(hasil) {
  const baris = [
    '🩺 *J.A.R.V.I.S — DIAGNOSA SISTEM*',
    'Skor kesehatan: *' + hasil.skor + '/100* • ' + hasil.jumlahError + ' error, ' + hasil.jumlahWarn + ' peringatan'
  ];
  for (const t of hasil.temuan) {
    baris.push((IKON_LEVEL[t.level] || '•') + ' *' + t.judul + '* — ' + t.detail);
    if (t.saran && t.level !== 'ok') baris.push('   ↳ ' + t.saran);
  }
  if (hasil.ok && !hasil.jumlahWarn) baris.push('\n✨ Semua pemeriksaan lolos. Tidak ada yang perlu diperbaiki.');
  else if (hasil.ok) baris.push('\n💡 Peringatan di atas tidak menghalangi bot. Ketik "perbaiki" untuk memperbaiki yang bisa otomatis.');
  else baris.push('\n🔧 Ada error yang menghalangi. Ketik "perbaiki" untuk memperbaiki otomatis.');
  return baris.join('\n');
}

// Perbaiki temuan yang punya autoFix. Tindakan aman (buat folder, izin 600,
// reset config rusak dengan backup, buat config kosong) langsung dikerjakan;
// npm install hanya bila opsi.izinkanInstal true (butuh jaringan).
async function perbaiki(opsi = {}) {
  const root = opsi.rootDir || ROOT;
  const cmd = opsi.jalankan || jalankan;
  const sesiDir = opsi.dirSesi || dirSesi();
  const cfg = opsi.cfgPath || cfgPathGrup();
  const envPath = opsi.envPath || path.join(root, '.env');
  const hasil = opsi.hasil || await diagnosa(opsi);
  const dilakukan = [];
  const gagal = [];
  const selesai = new Set();

  for (const t of hasil.temuan) {
    if (!t.autoFix) continue;
    try {
      if (t.autoFix === 'buat_config') {
        fs.mkdirSync(path.dirname(cfg), { recursive: true });
        if (!fs.existsSync(cfg)) fs.writeFileSync(cfg, '{}\n', 'utf8');
        dilakukan.push({ id: t.id, pesan: 'Config grup dibuat: ' + path.basename(cfg) });
      } else if (t.autoFix === 'reset_config') {
        fs.mkdirSync(path.dirname(cfg), { recursive: true });
        if (fs.existsSync(cfg)) {
          const stempel = new Date().toISOString().replace(/[:.]/g, '-');
          fs.copyFileSync(cfg, cfg + '.korup-' + stempel + '.bak');
        }
        fs.writeFileSync(cfg, '{}\n', 'utf8');
        dilakukan.push({ id: t.id, pesan: 'Config grup rusak dicadangkan lalu direset ke {}' });
      } else if (t.autoFix === 'izin_env') {
        fs.chmodSync(envPath, 0o600);
        dilakukan.push({ id: t.id, pesan: 'Izin .env diubah menjadi 600' });
      } else if (t.autoFix === 'izin_api' || t.autoFix === 'izin_sesi') {
        const files = (t.data && t.data.files) || [];
        for (const f of files) fs.chmodSync(f, 0o600);
        dilakukan.push({ id: t.id, pesan: files.length + ' file izin diubah menjadi 600' });
      } else if (t.autoFix === 'buat_folder') {
        const dirs = (t.data && t.data.dirs) || [];
        for (const d of dirs) fs.mkdirSync(d, { recursive: true });
        dilakukan.push({ id: t.id, pesan: dirs.length + ' folder dibuat' });
      } else if (t.autoFix === 'pasang_dependensi') {
        if (!opsi.izinkanInstal) {
          gagal.push({ id: t.id, pesan: 'Butuh izin instalasi (npm install) — setujui atau jalankan manual: npm install' });
          continue;
        }
        const r = await cmd(opsi.npm || 'npm', ['install', '--no-audit', '--no-fund'], { cwd: root, timeoutMs: 300000 });
        if (r.ok) dilakukan.push({ id: t.id, pesan: 'Dependensi berhasil dipasang (npm install)' });
        else gagal.push({ id: t.id, pesan: 'npm install gagal: ' + (r.error || (r.stderr || '').split('\n').slice(-2).join(' ')).slice(0, 200) });
      } else {
        continue;
      }
      selesai.add(t.id);
    } catch (e) {
      gagal.push({ id: t.id, pesan: e.message });
    }
  }
  const idsGagal = new Set(gagal.map((g) => g.id));
  const sisa = hasil.temuan.filter((t) => t.level !== 'ok' && !selesai.has(t.id) && !idsGagal.has(t.id));
  return { dilakukan, gagal, sisa, sesiDir };
}

function formatPerbaikan(hasil) {
  const baris = ['🔧 *J.A.R.V.I.S — HASIL PERBAIKAN*'];
  if (!hasil.dilakukan.length && !hasil.gagal.length) baris.push('ℹ️ Tidak ada perbaikan otomatis yang diperlukan.');
  for (const d of hasil.dilakukan) baris.push('✅ ' + d.pesan);
  for (const g of hasil.gagal) baris.push('❌ Gagal: ' + g.pesan);
  if (hasil.sisa && hasil.sisa.length) {
    baris.push('\n📌 Masih perlu ditangani manual:');
    for (const s of hasil.sisa) {
      baris.push((IKON_LEVEL[s.level] || '•') + ' ' + s.judul + ' — ' + s.detail + (s.saran ? ' (' + s.saran + ')' : ''));
    }
  }
  return baris.join('\n');
}

// Cek sintaks semua file JS (root + test/) dengan `node --check`.
async function cekSintaks(opsi = {}) {
  const root = opsi.rootDir || ROOT;
  const cmd = opsi.jalankan || jalankan;
  const node = opsi.node || process.execPath;
  const files = [];
  try { for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js')).sort()) files.push(f); } catch (_) {}
  try { for (const f of fs.readdirSync(path.join(root, 'test')).filter((x) => x.endsWith('.js')).sort()) files.push('test/' + f); } catch (_) {}
  const gagal = [];
  for (const rel of files) {
    const r = await cmd(node, ['--check', path.join(root, rel)], { cwd: root, timeoutMs: 15000 });
    if (!r.ok) {
      const pesan = String(r.stderr || r.error || '').split(/\r?\n/).map((l) => l.trim()).find((l) => /Error|error/.test(l)) || String(r.error || 'sintaks tidak valid');
      gagal.push({ file: rel, pesan: pesan.slice(0, 220) });
    }
  }
  return { ok: gagal.length === 0, total: files.length, gagal };
}

function formatSintaks(hasil) {
  if (hasil.ok) return '✅ *Cek sintaks:* ' + hasil.total + ' file JS valid, tidak ada error.';
  return ['❌ *Cek sintaks gagal* (' + hasil.gagal.length + '/' + hasil.total + ' file):']
    .concat(hasil.gagal.map((g) => '• ' + g.file + ': ' + g.pesan))
    .join('\n');
}

// Jalankan `npm test` (unit test + npm run check) dan ringkas hasilnya.
async function jalankanTes(opsi = {}) {
  const root = opsi.rootDir || ROOT;
  const cmd = opsi.jalankan || jalankan;
  const r = await cmd(opsi.npm || 'npm', ['test'], { cwd: root, timeoutMs: opsi.timeoutMs || 240000 });
  const keluaran = (r.stdout + '\n' + r.stderr).trim();
  const baris = keluaran.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const ringkasan = baris.filter((l) => /^(ℹ (tests|pass|fail|skipped)|✖)/.test(l)).slice(0, 15).join('\n');
  return { ok: r.ok, kode: r.kode, ringkasan: ringkasan || baris.slice(-8).join('\n') };
}

function formatTes(hasil) {
  return (hasil.ok ? '✅ *Tes lulus*\n' : '❌ *Tes gagal*\n') + (hasil.ringkasan || '(tanpa ringkasan)');
}

module.exports = {
  ROOT, BINER_OPSIONAL, FOLDER_PENTING, MODUL_WAJIB,
  cfgPathGrup, dirSesi, jalankan, diagnosa, formatDiagnosa,
  perbaiki, formatPerbaikan, cekSintaks, formatSintaks,
  jalankanTes, formatTes
};
