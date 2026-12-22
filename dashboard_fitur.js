'use strict';
// dashboard_fitur.js — utilitas backend dashboard tanpa dependensi baru:
// pengelola unggahan berkas (streaming ke disk), antrean tugas latar
// (video lirik/OSINT), serta helper nama/unduhan berkas yang aman.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAKS_UPLOAD_MB_BAWAAN = 200;
const MAKS_UPLOAD_MB_ATAS = 512;

function batasUploadMb() {
  const n = parseInt(process.env.WA_DASHBOARD_UPLOAD_MB || String(MAKS_UPLOAD_MB_BAWAAN), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAKS_UPLOAD_MB_ATAS) : MAKS_UPLOAD_MB_BAWAAN;
}
function batasUploadByte() { return batasUploadMb() * 1024 * 1024; }

// Nama berkas yang aman: satu komponen path, tanpa karakter kontrol, ekstensi
// dipertahankan (dibutuhkan ffmpeg/adb), panjang dibatasi.
function namaBerkasAman(nama) {
  const asli = path.basename(String(nama || 'berkas').trim().replace(/\\/g, '/')) || 'berkas';
  const extAsli = path.extname(asli).toLowerCase();
  const ext = /^\.[a-z0-9]{1,8}$/.test(extAsli) ? extAsli : '';
  let dasar = ext ? asli.slice(0, -extAsli.length) : asli;
  dasar = dasar.replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, '_').replace(/\s+/g, ' ').replace(/^\.+/, '').trim();
  if (!dasar) dasar = 'berkas';
  dasar = dasar.slice(0, 110);
  return dasar + ext;
}

const EKSTENSI_JENIS = {
  audio: ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.webm', '.mp4', '.mov', '.mkv', '.opus', '.3gp'],
  lirik: ['.lrc', '.srt', '.txt'],
  stiker: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.mkv'],
  apk: ['.apk'],
  file: null
};
function ekstensiDiizinkan(jenis, nama) {
  const daftar = EKSTENSI_JENIS[jenis];
  if (daftar === undefined) return false;
  if (daftar === null) return true;
  const ext = path.extname(String(nama || '')).toLowerCase();
  return daftar.includes(ext);
}

function buatPengelolaUpload(opsi = {}) {
  const dir = opsi.dir || path.join(__dirname, 'temp', 'dashboard-uploads');
  const maksByte = opsi.maksByte || batasUploadByte();
  const peta = new Map();

  const bersihkanLama = (umurMs = 24 * 60 * 60 * 1000) => {
    const batas = Date.now() - umurMs;
    for (const [id, entri] of peta) {
      if (entri.waktu < batas) {
        try { fs.unlinkSync(entri.path); } catch (_) {}
        peta.delete(id);
      }
    }
    // Bersihkan juga sisa unggahan proses sebelumnya (nama berkas diawali
    // 18 hex id + "__") agar folder temp tidak menumpuk setelah restart.
    try {
      for (const nama of fs.readdirSync(dir)) {
        if (!/^[a-f0-9]{18}__/.test(nama)) continue;
        const penuh = path.join(dir, nama);
        if (peta.has(nama.slice(0, 18))) continue;
        try {
          const st = fs.statSync(penuh);
          if (st.isFile() && st.mtimeMs < batas) fs.unlinkSync(penuh);
        } catch (_) {}
      }
    } catch (_) {}
  };

  function simpanStream(req, namaMentah, jenisMentah) {
    return new Promise((resolve, reject) => {
      const jenis = String(jenisMentah || 'file').toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(EKSTENSI_JENIS, jenis)) {
        const e = new Error('jenis upload tidak dikenal'); e.statusCode = 400; return reject(e);
      }
      const nama = namaBerkasAman(namaMentah);
      if (!ekstensiDiizinkan(jenis, nama)) {
        const e = new Error('ekstensi berkas tidak diizinkan untuk jenis ' + jenis + ': ' + nama);
        e.statusCode = 400; return reject(e);
      }
      const id = crypto.randomBytes(9).toString('hex');
      fs.mkdirSync(dir, { recursive: true });
      const tujuan = path.join(dir, id + '__' + nama);
      const ws = fs.createWriteStream(tujuan, { flags: 'wx' });
      let total = 0;
      let gagal = false;
      let selesai = false;
      const bereskan = (err) => {
        if (selesai) return;
        selesai = true;
        let sudahBersih = false;
        const bersihkan = () => {
          if (sudahBersih) return;
          sudahBersih = true;
          try { fs.unlinkSync(tujuan); } catch (_) {}
          reject(err);
        };
        // Tunggu stream benar-benar tertutup: createWriteStream membuka
        // berkas secara asinkron, jadi unlink sebelum event close bisa
        // meninggalkan berkas kosong saat open baru selesai.
        if (ws.closed) return bersihkan();
        ws.once('close', bersihkan);
        try { ws.destroy(); } catch (_) { bersihkan(); }
      };
      req.on('data', (c) => {
        if (gagal) return;
        const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
        total += buf.length;
        if (total > maksByte) {
          gagal = true;
          const e = new Error('berkas terlalu besar (maks ' + Math.round(maksByte / 1048576) + ' MB)');
          e.statusCode = 413;
          // Kuras sisa body (tanpa menyimpan ke memori) agar klien tetap
          // menerima respons 413 alih-alih socket hang up.
          return bereskan(e);
        }
        if (!ws.write(buf)) {
          try { req.pause(); } catch (_) {}
          ws.once('drain', () => { try { req.resume(); } catch (_) {} });
        }
      });
      req.on('end', () => {
        if (gagal) return;
        ws.end();
      });
      req.on('aborted', () => bereskan(Object.assign(new Error('upload dibatalkan'), { statusCode: 400 })));
      req.on('error', (e) => bereskan(e));
      ws.on('error', (e) => bereskan(e));
      ws.on('finish', () => {
        if (gagal || selesai) return;
        selesai = true;
        const entri = { id, nama, jenis, path: tujuan, ukuranByte: total, waktu: Date.now() };
        peta.set(id, entri);
        resolve(entri);
      });
    });
  }

  return {
    dir,
    maksByte,
    simpanStream,
    ambil: (id) => peta.get(String(id || '')) || null,
    daftar: () => [...peta.values()],
    bersihkanLama
  };
}

function buatPengelolaJob(opsi = {}) {
  const maksSimpan = opsi.maksSimpan || 100;
  const peta = new Map();
  const urut = [];

  function buat(jenis, data = {}) {
    const id = crypto.randomBytes(6).toString('hex');
    const job = Object.assign({
      id, jenis, status: 'menunggu', dibuat: Date.now(), mulai: null, selesai: null,
      log: [], hasil: null, error: null
    }, data);
    peta.set(id, job);
    urut.push(id);
    // Buang job lama yang sudah selesai/gagal saja; job yang masih menunggu
    // atau berjalan tidak pernah dipangkas agar statusnya tidak hilang.
    let perluPangkas = true;
    while (perluPangkas && urut.length > maksSimpan) {
      perluPangkas = false;
      const idx = urut.findIndex((k) => {
        const j = peta.get(k);
        return !j || j.status === 'selesai' || j.status === 'gagal';
      });
      if (idx === -1) break;
      const [lama] = urut.splice(idx, 1);
      peta.delete(lama);
      perluPangkas = true;
    }
    return job;
  }

  function jalankan(job, fn) {
    job.status = 'jalan';
    job.mulai = Date.now();
    Promise.resolve().then(fn).then((hasil) => {
      job.status = 'selesai';
      job.hasil = hasil == null ? null : hasil;
      job.selesai = Date.now();
    }).catch((e) => {
      job.status = 'gagal';
      job.error = String((e && (e.stderr || e.message)) || e).trim().split('\n').filter(Boolean).pop() || 'gagal';
      job.selesai = Date.now();
    });
    return job;
  }

  return {
    buat,
    jalankan,
    ambil: (id) => peta.get(String(id || '')) || null,
    daftar: (jenis, batas = 20) => {
      const semua = [...peta.values()]
        .filter((j) => !jenis || j.jenis === jenis)
        .sort((a, b) => b.dibuat - a.dibuat);
      return semua.slice(0, batas);
    },
    _peta: peta
  };
}

module.exports = {
  batasUploadMb, batasUploadByte, namaBerkasAman, ekstensiDiizinkan,
  EKSTENSI_JENIS, buatPengelolaUpload, buatPengelolaJob
};
