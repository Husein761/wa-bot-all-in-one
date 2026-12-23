// Opsi 18: Konverter Dokumen & Kompresi Media (lokal, ffmpeg/ghostscript).
//   .img2pdf        — balas/kirim foto -> PDF (ffmpeg image2pdf).
//   .mergepdf       — kumpulkan PDF (kirim PDF ber-caption .mergepdf
//                     berulang), akhiri dengan ".mergepdf selesai" -> satu PDF
//                     gabungan (ffmpeg concat demuxer). Daftar hilang dalam
//                     10 menit / setelah selesai.
//   .komprespdf     — balas PDF -> PDF lebih kecil via ghostscript (gs)
//                     bila terinstall; tanpa gs bot membalas cara install.
//   .kompres        — balas video -> versi kecil (scale 640p, CRF 32).
const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, idUnik, cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium, jalankanBinary, probeBinary } = require('./util');
const { mediaDariPesan, teksPesan, bukaWrapper } = require('./opsi2_stiker');
const { sumberMediaDariPesan } = require('./opsi10_video');

const run = (file, args, timeout = 120000) => jalankanBinary(file, args, { timeout });

function dirTemp() {
  const d = path.join(__dirname, 'temp');
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  return d;
}
function kunciDokumen(msg) {
  const jid = msg.key?.remoteJid || '';
  const sender = msg.key?.participant || msg.key?.participantPn || jid;
  return jid + '|' + sender;
}

// .img2pdf / .mergepdf [selesai] / .komprespdf / .kompres
function uraiPerintahDokumen(teks) {
  const t = String(teks || '').trim();
  const m = /^[!.](img2pdf|mergepdf|komprespdf|kompres)(?=\s|$)/i.exec(t);
  if (!m) return null;
  const perintah = m[1].toLowerCase();
  const sisa = t.slice(m[0].length).trim();
  return { perintah, selesai: /\b(selesai|done|gabung|finish)\b/i.test(sisa) };
}

function dokumenPdfDariPesan(mc) {
  const cek = (p) => {
    if (p?.documentMessage && String(p.documentMessage.mimetype || '').split(';')[0].trim().toLowerCase() === 'application/pdf') {
      return { node: p.documentMessage, nama: String(p.documentMessage.fileName || 'dokumen.pdf') };
    }
    return null;
  };
  const direct = bukaWrapper(mc);
  const langsung = cek(direct);
  if (langsung) return langsung;
  const quoted = direct.extendedTextMessage?.contextInfo?.quotedMessage;
  return quoted ? cek(bukaWrapper(quoted)) : null;
}

async function gambarJadiPdf(fileIn, fileOut) {
  await run('ffmpeg', ['-y', '-i', fileIn, '-frames:v', '1', fileOut], 60000);
}
async function gabungPdf(daftarBerkas, fileOut) {
  const listPath = fileOut + '.list.txt';
  fs.writeFileSync(listPath, daftarBerkas.map((f) => "file '" + f.replace(/'/g, "'\\''") + "'").join('\n'));
  try {
    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', fileOut], 120000);
  } finally {
    try { if (fs.existsSync(listPath)) fs.unlinkSync(listPath); } catch (_) {}
  }
}
let gsOk = null;
async function cekGhostscript() {
  if (gsOk) return true;
  gsOk = Boolean(await probeBinary('gs', ['--version'], { timeout: 10000, maxBuffer: 64 * 1024 }));
  return gsOk;
}
async function kompresPdfGs(fileIn, fileOut) {
  await run('gs', ['-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.5', '-dPDFSETTINGS=/ebook', '-dNOPAUSE', '-dQUIET', '-dBATCH', '-sOutputFile=' + fileOut, fileIn], 180000);
}

const pendingMerge = new Map(); // kunci -> { berkas:[], ukuranByte, kedaluwarsa }
const MERGE_TTL_MS = 10 * 60 * 1000;
const MERGE_MAKS_BERKAS_PER_PENGGUNA = 5;
const MERGE_MAKS_BYTE_PER_PENGGUNA = 100 * 1024 * 1024;
const MERGE_MAKS_PENGGUNA = 20;
const MERGE_MAKS_BYTE_GLOBAL = 256 * 1024 * 1024;
function hapusBerkasPendingMerge(p) {
  for (const f of p?.berkas || []) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
}
function bersihkanPendingMerge(kini = Date.now()) {
  for (const [k, p] of pendingMerge) {
    if (kini > p.kedaluwarsa) {
      hapusBerkasPendingMerge(p);
      pendingMerge.delete(k);
    }
  }
}
function ukuranPendingMergeGlobal() {
  let total = 0;
  for (const p of pendingMerge.values()) total += Number(p.ukuranByte) || 0;
  return total;
}
function ambilPendingMerge(kunci, kini = Date.now()) {
  bersihkanPendingMerge(kini);
  return pendingMerge.get(kunci) || null;
}

async function prosesDokumen(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = teksPesan(mc) || (mc.audioMessage?.caption || '').trim();
  const cmd = uraiPerintahDokumen(teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':dokumen', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const unduh = deps.unduhMedia || downloadContentFromMessage;
  const id = idUnik();
  const berkas = [];

  try {
    if (cmd.perintah === 'img2pdf') {
      const media = mediaDariPesan(mc);
      if (!media || media.jenis !== 'image') { await balas('Balas/kirim *foto* dengan caption *.img2pdf* — foto diubah jadi PDF.'); return true; }
      const buf = await streamKeBuffer(await unduh(media.node, media.tipeDownload), 25 * 1024 * 1024);
      if (!buf.length) throw new Error('unduhan foto kosong');
      if (buf.length > 25 * 1024 * 1024) { await balas('❌ Foto terlalu besar (maks 25 MB).'); return true; }
      const fileIn = path.join(dirTemp(), id + '_img.jpg');
      const fileOut = path.join(dirTemp(), id + '_hasil.pdf');
      berkas.push(fileIn, fileOut);
      fs.writeFileSync(fileIn, buf);
      await (deps.gambarJadiPdf || gambarJadiPdf)(fileIn, fileOut);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg tidak menghasilkan PDF (muxer image2pdf tidak tersedia?)');
      await sock.sendMessage(jid, { document: fs.readFileSync(fileOut), mimetype: 'application/pdf', fileName: 'dokumen.pdf', caption: '📄 Foto jadi PDF.' }, { quoted: msg });
      catatStatistik('dokumen');
      log('[OPSI 18] img2pdf terkirim ke ' + jid);
      return true;
    }

    if (cmd.perintah === 'mergepdf') {
      const kunci = kunciDokumen(msg);
      const kini = Date.now();
      bersihkanPendingMerge(kini);
      const doc = dokumenPdfDariPesan(mc);
      if (!cmd.selesai) {
        if (!doc) {
          const ada = ambilPendingMerge(kunci, kini);
          await balas('📑 *Gabung PDF:* kirim/balas file PDF satu per satu dengan caption *.mergepdf* (sekarang terkumpul ' + (ada ? ada.berkas.length : 0) + ' file), lalu akhiri dengan *.mergepdf selesai*. Berlaku 10 menit.');
          return true;
        }
        const pendAda = ambilPendingMerge(kunci, kini);
        if (pendAda && pendAda.berkas.length >= MERGE_MAKS_BERKAS_PER_PENGGUNA) {
          await balas('❌ Maksimal ' + MERGE_MAKS_BERKAS_PER_PENGGUNA + ' PDF per sesi gabung. Akhiri dengan *.mergepdf selesai* atau tunggu sesi kedaluwarsa.');
          return true;
        }
        if (!pendAda && pendingMerge.size >= MERGE_MAKS_PENGGUNA) {
          await balas('❌ Antrean gabung PDF sedang penuh. Coba lagi setelah sesi lama selesai/kedaluwarsa.');
          return true;
        }
        const buf = await streamKeBuffer(await unduh(doc.node, 'document'), 50 * 1024 * 1024);
        if (!buf.length) throw new Error('unduhan PDF kosong');
        const ukuranPengguna = Number(pendAda?.ukuranByte) || 0;
        const ukuranGlobal = ukuranPendingMergeGlobal();
        if (ukuranPengguna + buf.length > MERGE_MAKS_BYTE_PER_PENGGUNA || ukuranGlobal + buf.length > MERGE_MAKS_BYTE_GLOBAL) {
          await balas('❌ Batas penyimpanan sementara gabung PDF tercapai (maks 100 MB per pengguna dan 256 MB total). Akhiri sesi yang ada atau coba lagi nanti.');
          return true;
        }
        const filePdf = path.join(dirTemp(), id + '_bagian.pdf');
        fs.writeFileSync(filePdf, buf);
        let pend = pendAda;
        if (!pend) { pend = { berkas: [], ukuranByte: 0, kedaluwarsa: kini + MERGE_TTL_MS }; pendingMerge.set(kunci, pend); }
        pend.berkas.push(filePdf);
        pend.ukuranByte += buf.length;
        pend.kedaluwarsa = kini + MERGE_TTL_MS;
        await balas('📑 PDF ke-' + pend.berkas.length + ' *' + doc.nama + '* ditambahkan.\nLanjut kirim PDF lain dengan *.mergepdf*, atau akhiri: *.mergepdf selesai*');
        return true;
      }
      // Selesai: gabungkan pending (+ PDF pada pesan ini bila ada)
      const pend = ambilPendingMerge(kunci, kini);
      const daftar = pend ? [...pend.berkas] : [];
      let fileTerakhir = null;
      if (doc) {
        const buf = await streamKeBuffer(await unduh(doc.node, 'document'), 50 * 1024 * 1024);
        if (!buf.length) throw new Error('unduhan PDF kosong');
        fileTerakhir = path.join(dirTemp(), id + '_terakhir.pdf');
        fs.writeFileSync(fileTerakhir, buf);
        daftar.push(fileTerakhir);
      }
      if (daftar.length < 2) {
        for (const f of daftar) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
        pendingMerge.delete(kunci);
        await balas('📑 Minimal 2 file PDF untuk digabung. Kirim dulu PDF-nya satu per satu dengan caption *.mergepdf*.');
        return true;
      }
      const fileOut = path.join(dirTemp(), id + '_gabungan.pdf');
      berkas.push(fileOut);
      await balas('📑 Menggabungkan ' + daftar.length + ' PDF…');
      await (deps.gabungPdf || gabungPdf)(daftar, fileOut);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg gagal menggabungkan PDF');
      await sock.sendMessage(jid, { document: fs.readFileSync(fileOut), mimetype: 'application/pdf', fileName: 'gabungan.pdf', caption: '📑 ' + daftar.length + ' PDF berhasil digabung.' }, { quoted: msg });
      catatStatistik('dokumen');
      log('[OPSI 18] mergepdf ' + daftar.length + ' file terkirim ke ' + jid);
      pendingMerge.delete(kunci);
      for (const f of daftar) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
      return true;
    }

    if (cmd.perintah === 'komprespdf') {
      const doc = dokumenPdfDariPesan(mc);
      if (!doc) { await balas('Balas/kirim *file PDF* dengan caption *.komprespdf*.'); return true; }
      const cekGs = deps.cekGs || cekGhostscript;
      if (!(await cekGs())) {
        await balas('❌ Kompresi PDF butuh *ghostscript* (`gs`) di server. Install: *sudo apt install -y ghostscript*, lalu coba lagi. (Kompresi video tanpa gs: balas video dengan *.kompres*)');
        return true;
      }
      const buf = await streamKeBuffer(await unduh(doc.node, 'document'), 50 * 1024 * 1024);
      if (!buf.length) throw new Error('unduhan PDF kosong');
      const fileIn = path.join(dirTemp(), id + '_in.pdf');
      const fileOut = path.join(dirTemp(), id + '_kecil.pdf');
      berkas.push(fileIn, fileOut);
      fs.writeFileSync(fileIn, buf);
      await balas('🗜️ Mengompres PDF…');
      await (deps.kompresPdfGs || kompresPdfGs)(fileIn, fileOut);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ghostscript tanpa hasil');
      const outBuf = fs.readFileSync(fileOut);
      await sock.sendMessage(jid, { document: outBuf, mimetype: 'application/pdf', fileName: 'kompres.pdf', caption: '🗜️ PDF dikompres: ' + Math.round(buf.length / 1024) + ' KB → ' + Math.round(outBuf.length / 1024) + ' KB.' }, { quoted: msg });
      catatStatistik('dokumen');
      log('[OPSI 18] komprespdf terkirim ke ' + jid + ' (' + buf.length + ' -> ' + outBuf.length + ' byte)');
      return true;
    }

    if (cmd.perintah === 'kompres') {
      const sumber = sumberMediaDariPesan(mc);
      if (!sumber || sumber.jenis !== 'video') { await balas('Balas/kirim *video* dengan caption *.kompres* — video dikecilkan (640p, CRF 32).'); return true; }
      const buf = await streamKeBuffer(await unduh(sumber.node, sumber.tipeDownload), 100 * 1024 * 1024);
      if (!buf.length) throw new Error('unduhan video kosong');
      if (buf.length > 100 * 1024 * 1024) { await balas('❌ Video terlalu besar (maks 100 MB).'); return true; }
      const fileIn = path.join(dirTemp(), id + '_vin.mp4');
      const fileOut = path.join(dirTemp(), id + '_vout.mp4');
      berkas.push(fileIn, fileOut);
      fs.writeFileSync(fileIn, buf);
      await balas('🗜️ Mengompres video…');
      await run('ffmpeg', ['-y', '-i', fileIn, '-vf', 'scale=min(640\\,iw):-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '32', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', fileOut], 300000);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg kompres tanpa hasil');
      const outBuf = fs.readFileSync(fileOut);
      await sock.sendMessage(jid, { video: outBuf, mimetype: 'video/mp4', caption: '🗜️ Video dikompres: ' + Math.round(buf.length / 1048576 * 10) / 10 + ' MB → ' + Math.round(outBuf.length / 1048576 * 10) / 10 + ' MB.' }, { quoted: msg });
      catatStatistik('dokumen');
      log('[OPSI 18] kompres video terkirim ke ' + jid);
      return true;
    }
    return false;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 18] Gagal dokumen: ' + detail);
    await balas('❌ Gagal memproses dokumen: ' + detail.slice(0, 180));
    return true;
  } finally {
    for (const f of berkas) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
  }
}

module.exports = {
  prosesDokumen, uraiPerintahDokumen, dokumenPdfDariPesan,
  gambarJadiPdf, gabungPdf, kompresPdfGs, cekGhostscript, pendingMerge, kunciDokumen
};
