const fs = require('fs');
const path = require('path');
const { jalankanBinary } = require('./util');

// Konsol ADB lokal (terminal saja — TIDAK diekspos ke chat WhatsApp).
// Hanya untuk perangkat milik sendiri yang USB/WiFi debugging-nya
// diaktifkan & diizinkan langsung di perangkat tersebut.
// Binary bisa diganti lewat env ADB_PATH (default: "adb" di PATH), dibaca
// saat DIPAKAI — dulu const saat modul dimuat sehingga ADB_PATH yang diisi
// .env setelah require (atau diubah di test) tidak pernah terbaca.
function binaryAdb() { return process.env.ADB_PATH || 'adb'; }
const ADB = binaryAdb();

async function jalankan(file, args, opts = {}) {
  try {
    return await jalankanBinary(file, args, {
      timeout: opts.timeout || 120000,
      maxBuffer: opts.maxBuffer || 10 * 1024 * 1024,
      encoding: opts.encoding || 'utf8'
    });
  } catch (e) {
    e.stdout = e.stdout ? String(e.stdout) : '';
    e.stderr = e.stderr ? String(e.stderr) : '';
    throw e;
  }
}

async function cekAdb() {
  try {
    const out = await jalankan(binaryAdb(), ['version'], { timeout: 10000 });
    const baris = String(out).split('\n').find((l) => /Android Debug Bridge/i.test(l)) || 'adb ditemukan';
    return { ada: true, versi: baris.trim() };
  } catch (e) {
    return { ada: false, pesan: e.message };
  }
}

// "serial<TAB>state model:... device:..." -> [{serial, state, model, product, device}]
function uraiDaftarPerangkat(output) {
  return String(output || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('List of devices') && !l.startsWith('*'))
    .map((l) => {
      const [serial, state, ...sisa] = l.split(/\s+/);
      const info = {};
      for (const token of sisa.join(' ').split(/\s+/)) {
        const i = token.indexOf(':');
        if (i > 0) info[token.slice(0, i)] = token.slice(i + 1);
      }
      return {
        serial: serial || '',
        state: state || '',
        model: info.model ? info.model.replace(/_/g, ' ') : '',
        product: info.product || ''
      };
    })
    .filter((p) => p.serial);
}

async function daftarPerangkat() {
  const out = await jalankan(binaryAdb(), ['devices', '-l']);
  return uraiDaftarPerangkat(out);
}

const SERIAL_OK = /^[A-Za-z0-9.:_-]+$/;
function serialValid(serial) {
  return typeof serial === 'string' && SERIAL_OK.test(serial);
}
function namaPaketValid(paket) {
  return typeof paket === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(paket);
}

async function adbDiag(serial, args, opts) {
  if (!serialValid(serial)) throw new Error('Serial perangkat tidak valid: ' + serial);
  return jalankan(binaryAdb(), ['-s', serial, ...args], opts);
}

async function ambilInfoPerangkat(serial) {
  const ambil = async (key) => {
    try { return (await adbDiag(serial, ['shell', 'getprop', key])).trim(); } catch (_) { return ''; }
  };
  const [model, android, sdk, serialNo] = await Promise.all([
    ambil('ro.product.model'),
    ambil('ro.build.version.release'),
    ambil('ro.build.version.sdk'),
    ambil('ro.serialno')
  ]);
  let baterai = '';
  try {
    const out = await adbDiag(serial, ['shell', 'dumpsys', 'battery']);
    baterai = (out.match(/level:\s*(\d+)/) || [])[1] || '';
  } catch (_) {}
  return { model, android, sdk, serialNo, baterai: baterai ? baterai + '%' : '' };
}

async function screenshot(serial, dirKeluar) {
  const buf = await adbDiag(serial, ['exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 50 * 1024 * 1024, timeout: 30000 });
  fs.mkdirSync(dirKeluar, { recursive: true });
  const tujuan = path.join(dirKeluar, 'screenshot-' + Date.now() + '.png');
  fs.writeFileSync(tujuan, buf);
  return tujuan;
}

async function installApk(serial, pathApk) {
  if (!fs.existsSync(pathApk)) throw new Error('File APK tidak ditemukan: ' + pathApk);
  const out = await adbDiag(serial, ['install', '-r', path.resolve(pathApk)], { timeout: 300000 });
  return String(out).trim();
}

async function pushFile(serial, pathLokal, tujuanRemote) {
  if (!fs.existsSync(pathLokal)) throw new Error('File lokal tidak ditemukan: ' + pathLokal);
  const out = await adbDiag(serial, ['push', path.resolve(pathLokal), tujuanRemote], { timeout: 300000 });
  return String(out).trim();
}

async function pullFile(serial, pathRemote, tujuanLokal) {
  const out = await adbDiag(serial, ['pull', pathRemote, tujuanLokal], { timeout: 300000 });
  return String(out).trim();
}

async function shellPerangkat(serial, perintah) {
  const cmd = String(perintah || '').trim().slice(0, 500);
  if (!cmd) throw new Error('Perintah shell kosong.');
  const out = await adbDiag(serial, ['shell', cmd], { timeout: 60000 });
  return String(out).trim();
}

async function rebootPerangkat(serial) {
  return String(await adbDiag(serial, ['reboot'])).trim();
}

async function uninstallPaket(serial, paket) {
  if (!namaPaketValid(paket)) throw new Error('Nama paket tidak valid: ' + paket);
  const out = await adbDiag(serial, ['uninstall', paket]);
  return String(out).trim();
}

module.exports = {
  get ADB() { return binaryAdb(); },
  binaryAdb,
  cekAdb,
  daftarPerangkat,
  uraiDaftarPerangkat,
  serialValid,
  namaPaketValid,
  ambilInfoPerangkat,
  screenshot,
  installApk,
  pushFile,
  pullFile,
  shellPerangkat,
  rebootPerangkat,
  uninstallPaket
};
