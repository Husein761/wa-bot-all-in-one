// Opsi 11: Backup sesi & konfigurasi ke satu berkas .zip (tanpa dependensi
// `zip` eksternal dan tanpa paket npm baru — format ZIP ditulis langsung
// dengan metode STORE/“tanpa kompresi” + CRC32 manual). Isi backup:
//   wa-sesi-pribadi/<profil>/…  (folder sesi login, ~/wa-sesi-pribadi secara default)
//   groups_config.json           (bila ada)
//   .env                         (bila ada — berisi rahasia, JANGAN dibagikan)
//
// ⚠️ Berkas backup berisi kredensial sesi WhatsApp yang bisa dipakai orang
// lain untuk masuk sebagai bot — simpan di tempat privat, jangan diunggah ke
// repo/chat publik. Untuk memulihkan: ekstrak zip-nya di folder tujuan lalu
// jalankan bot seperti biasa.
const fs = require('fs');
const path = require('path');
const { dirSesiEfektif } = require('./util');

// --- CRC32 (tabel standar IEEE) ---------------------------------------------
const TABEL_CRC32 = (() => {
  const tabel = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    tabel[n] = c >>> 0;
  }
  return tabel;
})();
function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) crc = TABEL_CRC32[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dosWaktu(d) {
  const tahun = Math.min(2107, Math.max(1980, d.getFullYear()));
  const waktu = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1F);
  const tanggal = (((tahun - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0xF) << 5) | (d.getDate() & 0x1F);
  return { waktu, tanggal };
}

// Bungkus daftar berkas { namaDiZip, isi:Buffer } menjadi satu Buffer .zip
// utuh (local headers + central directory + end record), metode STORE.
function buatBufferZip(entries, tanggal = new Date()) {
  const { waktu, tanggal: tgl } = dosWaktu(tanggal);
  const bagian = [];
  const sentral = [];
  let offset = 0;
  for (const entri of entries) {
    const nama = Buffer.from(String(entri.namaDiZip).replace(/\\/g, '/'), 'utf8');
    const isi = Buffer.isBuffer(entri.isi) ? entri.isi : Buffer.from(entri.isi || '');
    const crc = crc32(isi);

    const kepala = Buffer.alloc(30);
    kepala.writeUInt32LE(0x04034b50, 0);
    kepala.writeUInt16LE(20, 4);
    kepala.writeUInt16LE(0x0800, 6); // flag: nama berkas UTF-8
    kepala.writeUInt16LE(0, 8);      // metode 0 = STORE (tanpa kompresi)
    kepala.writeUInt16LE(waktu, 10);
    kepala.writeUInt16LE(tgl, 12);
    kepala.writeUInt32LE(crc, 14);
    kepala.writeUInt32LE(isi.length, 18);
    kepala.writeUInt32LE(isi.length, 22);
    kepala.writeUInt16LE(nama.length, 26);
    kepala.writeUInt16LE(0, 28);
    bagian.push(kepala, nama, isi);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(0, 10);
    dir.writeUInt16LE(waktu, 12);
    dir.writeUInt16LE(tgl, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(isi.length, 20);
    dir.writeUInt32LE(isi.length, 24);
    dir.writeUInt16LE(nama.length, 28);
    dir.writeUInt32LE(offset, 42);
    sentral.push(dir, nama);

    offset += kepala.length + nama.length + isi.length;
  }
  const ukuranSentral = sentral.reduce((n, b) => n + b.length, 0);
  const akhir = Buffer.alloc(22);
  akhir.writeUInt32LE(0x06054b50, 0);
  akhir.writeUInt16LE(entries.length, 8);
  akhir.writeUInt16LE(entries.length, 10);
  akhir.writeUInt32LE(ukuranSentral, 12);
  akhir.writeUInt32LE(offset, 16);
  return Buffer.concat([...bagian, ...sentral, akhir]);
}

// Telusur folder secara rekursif -> daftar berkas relatif.
function daftarBerkasRekursif(dir) {
  const hasil = [];
  if (!dir || !fs.existsSync(dir)) return hasil;
  const jalan = (sekarang, relatif) => {
    let entri;
    try { entri = fs.readdirSync(sekarang, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entri) {
      const rel = relatif ? relatif + '/' + e.name : e.name;
      if (e.isDirectory()) jalan(path.join(sekarang, e.name), rel);
      else if (e.isFile()) hasil.push({ abs: path.join(sekarang, e.name), rel });
    }
  };
  jalan(dir, '');
  hasil.sort((a, b) => a.rel.localeCompare(b.rel));
  return hasil;
}

function stempelWaktu(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
}

// Buat berkas backup zip ke dirKeluar (default: folder backup/ di proyek).
// Mengembalikan { filePath, ukuranByte, jumlahBerkas }.
async function buatBackup(opsi = {}) {
  const dirSesi = opsi.dirSesi || dirSesiEfektif();
  const fileConfig = opsi.fileConfig || process.env.WA_GROUPS_CONFIG || path.join(__dirname, 'groups_config.json');
  const fileEnv = opsi.fileEnv !== undefined ? opsi.fileEnv : path.join(__dirname, '.env');
  const dirKeluar = opsi.dirKeluar || path.join(__dirname, 'backup');
  const tanggal = opsi.tanggal || new Date();

  const entries = [];
  for (const f of daftarBerkasRekursif(dirSesi)) {
    entries.push({ namaDiZip: 'wa-sesi-pribadi/' + f.rel, isi: fs.readFileSync(f.abs) });
  }
  if (fileConfig && fs.existsSync(fileConfig)) {
    entries.push({ namaDiZip: path.basename(fileConfig), isi: fs.readFileSync(fileConfig) });
  }
  if (fileEnv && fs.existsSync(fileEnv)) {
    entries.push({ namaDiZip: '.env', isi: fs.readFileSync(fileEnv) });
  }
  if (!entries.length) throw new Error('tidak ada sesi/config yang bisa dibackup (folder sesi kosong & groups_config.json tidak ada)');

  fs.mkdirSync(dirKeluar, { recursive: true });
  // Stempel hanya beresolusi detik: dua backup dalam detik yang sama (klik
  // dua kali di dashboard/menu) dulu saling menimpa. Beri sufiks bila ada.
  let filePath = path.join(dirKeluar, 'wa-bot-backup-' + stempelWaktu(tanggal) + '.zip');
  for (let n = 2; fs.existsSync(filePath); n++) {
    filePath = path.join(dirKeluar, 'wa-bot-backup-' + stempelWaktu(tanggal) + '_' + n + '.zip');
  }
  const isiZip = buatBufferZip(entries, tanggal);
  fs.writeFileSync(filePath, isiZip);
  return { filePath, ukuranByte: isiZip.length, jumlahBerkas: entries.length };
}

module.exports = { buatBackup, buatBufferZip, crc32, daftarBerkasRekursif, stempelWaktu };
