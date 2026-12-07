// Opsi 15: Manipulasi Media Lanjutan (ffmpeg lokal, tanpa API eksternal).
//   Meme      : balas/kirim foto dengan "!meme Teks Atas | Teks Bawah"
//               (atau caption) -> teks meme klasik atas-bawah.
//   Removebg  : balas/kirim foto dengan "!removebg" — latar SOLID dihapus
//               jadi transparan berdasarkan warna piksel sudut foto
//               (chromakey ffmpeg). Bukan AI segmentation: foto latar
//               kompleks hanya terhapus sebagian — hasilnya tetap dikirim
//               apa adanya dengan catatan itu.
//   Efek audio: balas/kirim audio-video dengan "!nightcore" / "!bass" /
//               "!chipmunk" -> audio OGG hasil efek.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, idUnik, cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium } = require('./util');
const { cekFFmpeg, mediaDariPesan, teksPesan, bukaWrapper } = require('./opsi2_stiker');
const { sumberMediaDariPesan, escapeDrawtext } = require('./opsi10_video');

const run = (file, args, timeout = 60000) => new Promise((res, rej) =>
  execFile(file, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; rej(e); } else res();
  }));

function cariFont() {
  const kandidat = [
    process.env.FONT_MONO,
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf',
    '/usr/share/fonts/TTF/DejaVuSansMono-Bold.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'
  ].filter(Boolean);
  return kandidat.find((f) => { try { return fs.existsSync(f); } catch (_) { return false; } }) || null;
}

function dirTemp() {
  const dir = path.join(__dirname, 'temp');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
async function dimensiMedia(file) {
  const out = await new Promise((res, rej) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { timeout: 15000 }, (e, so) => (e ? rej(e) : res(so))));
  const [w, h] = String(out || '').trim().split(',').map((n) => parseInt(n, 10));
  return { lebar: w || 640, tinggi: h || 640 };
}
async function sampleRateAudio(file) {
  const out = await new Promise((res) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', file], { timeout: 15000 }, (e, so) => res(e ? '' : so)));
  const r = parseInt(String(out || '').trim(), 10);
  return Number.isFinite(r) && r > 0 ? r : 44100;
}

// ---------- Meme ----------
function uraiMeme(teks) {
  const m = /^[!.](meme)(?=\s|$)/i.exec(String(teks || '').trim());
  if (!m) return null;
  const sisa = String(teks || '').trim().slice(m[0].length).trim();
  const bagian = sisa.split('|').map((s) => s.trim());
  return { atas: (bagian[0] || '').toUpperCase().slice(0, 120), bawah: (bagian[1] || '').toUpperCase().slice(0, 120) };
}

function bungkusTeksMeme(teks, maksKarakterPerBaris) {
  const kataArr = String(teks || '').split(/\s+/).filter(Boolean);
  const baris = [];
  let kini = '';
  for (const kata of kataArr) {
    if ((kini + ' ' + kata).trim().length > maksKarakterPerBaris && kini) { baris.push(kini); kini = kata; }
    else kini = (kini + ' ' + kata).trim();
    while (kini.length > maksKarakterPerBaris) { baris.push(kini.slice(0, maksKarakterPerBaris)); kini = kini.slice(maksKarakterPerBaris); }
  }
  if (kini) baris.push(kini);
  return baris.filter(Boolean);
}

// Filter drawtext meme: teks putih berborder hitam tebal, atas rata atas &
// bawah rata bawah. Font diukur dari lebar gambar.
function bangunFilterMeme({ lebar, tinggi, atas, bawah, font }) {
  const fontsize = Math.max(14, Math.min(64, Math.round(lebar / 16)));
  const lineH = Math.round(fontsize * 1.25);
  const perBaris = Math.max(6, Math.floor(lebar / (fontsize * 0.62)));
  const awalanFont = font ? `fontfile=${String(font).replace(/\\/g, '\\\\').replace(/:/g, '\\:')}:` : '';
  const buatBaris = (teks, y) => {
    const bagian = [];
    const gambar = (dx, dy, warna) => `drawtext=${awalanFont}text='${escapeDrawtext(teks)}':expansion=none:fontcolor=${warna}:fontsize=${fontsize}:x=(w-text_w)/2${dx ? `+${dx}` : ''}:y=${y}${dy ? `+${dy}` : ''}`;
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) bagian.push(gambar(dx, dy, 'black'));
    bagian.push(gambar(0, 0, 'white'));
    return bagian;
  };
  const parts = [];
  bungkusTeksMeme(atas, perBaris).slice(0, 3).forEach((b, i) => parts.push(...buatBaris(b, Math.round(tinggi * 0.03) + i * lineH)));
  const barisBawah = bungkusTeksMeme(bawah, perBaris).slice(-3);
  barisBawah.forEach((b, i) => parts.push(...buatBaris(b, tinggi - Math.round(tinggi * 0.03) - (barisBawah.length - i) * lineH)));
  return parts.join(',');
}

// ---------- Efek audio ----------
const EFEK_AUDIO = {
  nightcore: { label: 'Nightcore', filter: (sr) => `asetrate=${Math.round(sr * 1.25)},aresample=${sr}` },
  bass: { label: 'Bass Boosted', filter: () => 'bass=g=20:f=90:w=0.5,equalizer=f=180:width_type=o:width=2:g=8' },
  chipmunk: { label: 'Chipmunk', filter: (sr) => `asetrate=${Math.round(sr * 1.5)},aresample=${sr},atempo=0.667` }
};
function uraiEfekAudio(teks) {
  const m = /^[!.](nightcore|bass|chipmunk)(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { perintah: m[1].toLowerCase(), ...EFEK_AUDIO[m[1].toLowerCase()] } : null;
}

// ---------- Brat & QC (stiker teks) ----------
function uraiBrat(teks) {
  const m = /^[!.]brat(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { teks: String(teks || '').trim().slice(m[0].length).trim() } : null;
}
function uraiQC(teks) {
  const m = /^[!.](qc|quotedchat)(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { teks: String(teks || '').trim().slice(m[0].length).trim() } : null;
}
function awalanFontDraw(font) {
  return font ? `fontfile=${String(font).replace(/\\/g, '\\\\').replace(/:/g, '\\:')}:` : '';
}
// Rentang baris teks berborder (dipakai brat & QC): gambar 8 arah hitam lalu inti.
function barisTeksBerborder(parts, teks, x, y, warna, fontsize, font, rataTengah = false) {
  const aw = awalanFontDraw(font);
  const buat = (dx, dy, w) => `drawtext=${aw}text='${escapeDrawtext(teks)}':expansion=none:fontcolor=${w}:fontsize=${fontsize}:x=${rataTengah ? `(w-text_w)/2${dx > 0 ? '+' + dx : dx}` : x + dx}:y=${y + dy}`;
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) parts.push(buat(dx, dy, 'black'));
  parts.push(buat(0, 0, warna));
}
function bangunFilterBrat(teks, font) {
  const bersih = String(teks || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const fontsize = bersih.length <= 12 ? 76 : bersih.length <= 30 ? 58 : 46;
  const perBaris = Math.max(6, Math.floor(512 / (fontsize * 0.62)));
  const baris = bungkusTeksMeme(bersih, perBaris).slice(0, 6);
  const tinggiBaris = Math.round(fontsize * 1.25);
  const mulaiY = Math.max(8, Math.round((512 - baris.length * tinggiBaris) / 2));
  const parts = [];
  baris.forEach((b, i) => barisTeksBerborder(parts, b, 0, mulaiY + i * tinggiBaris, 'white', fontsize, font, true));
  return parts.join(',');
}
function bangunFilterQC({ nama, pesan, waktu, font }) {
  const parts = [
    'drawbox=x=36:y=120:w=440:h=240:color=0x005C4B:t=fill',
    'drawbox=x=36:y=36:w=72:h=72:color=0x3B4A54:t=fill'
  ];
  const inisial = String(nama || '?').trim().charAt(0).toUpperCase() || '?';
  barisTeksBerborder(parts, inisial, 36, 52, 'white', 36, font, false);
  barisTeksBerborder(parts, String(nama || 'Pengguna').slice(0, 30), 124, 44, '0x25D366', 26, font, false);
  const baris = bungkusTeksMeme(String(pesan || ''), 24).slice(0, 5);
  baris.forEach((b, i) => barisTeksBerborder(parts, b, 56, 148 + i * 34, 'white', 26, font, false));
  if (waktu) barisTeksBerborder(parts, String(waktu), 380, 320, '0xAEBAC1', 20, font, false);
  return parts.join(',');
}
function teksDariObjekPesan(p) {
  return (p?.conversation || p?.extendedTextMessage?.text || p?.imageMessage?.caption || p?.videoMessage?.caption || p?.audioMessage?.caption || p?.documentMessage?.caption || '').trim();
}
function ekstensiDariMime(mime, bawaan) {
  const peta = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'video/mp4': '.mp4', 'audio/mpeg': '.mp3', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/wav': '.wav' };
  return peta[String(mime || '').toLowerCase().split(';')[0]] || bawaan;
}

async function prosesMediaEfek(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = teksPesan(mc) || (mc.audioMessage?.caption || '').trim();
  const meme = uraiMeme(teks);
  const removebg = /^[!.](removebg|nobg|rembg)(?=\s|$)/i.test(teks);
  const efek = uraiEfekAudio(teks);
  const brat = uraiBrat(teks);
  const qc = uraiQC(teks);
  if (!meme && !removebg && !efek && !brat && !qc) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const unduh = deps.unduhMedia || downloadContentFromMessage;

  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':mediaefek', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  if (!(await cekFFmpeg())) {
    await balas('❌ ffmpeg (dengan libwebp/drawtext) belum terinstall di server. Install: *sudo apt install -y ffmpeg*, lalu restart bot.');
    return true;
  }

  const id = idUnik();
  const berkas = [];
  try {
    if (brat || qc) {
      const font = deps.font !== undefined ? deps.font : cariFont();
      const fileOut = path.join(dirTemp(), id + (brat ? '_brat' : '_qc') + '.webp');
      berkas.push(fileOut);
      let filter;
      if (brat) {
        if (!brat.teks) { await balas('🅱️ Format: *!brat <teks>* — contoh: !brat kamu nanya'); return true; }
        filter = bangunFilterBrat(brat.teks, font);
      } else {
        const direct = bukaWrapper(mc);
        const quoted = direct.extendedTextMessage?.contextInfo?.quotedMessage;
        const pesanQc = qc.teks || teksDariObjekPesan(quoted ? bukaWrapper(quoted) : null);
        if (!pesanQc) { await balas('💬 *QC butuh pesan.* Balas pesan seseorang dengan *.qc*, atau ketik teksnya: *.qc halo semuanya*'); return true; }
        const namaQc = String(msg.pushName || (msg.key.participant || '').split('@')[0] || 'Pengguna').slice(0, 30);
        const waktuQc = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        filter = bangunFilterQC({ nama: namaQc, pesan: pesanQc, waktu: waktuQc, font });
      }
      await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=black@0.0:s=512x512:r=1:d=1', '-vf', filter + ',format=rgba', '-frames:v', '1', fileOut], 60000);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg stiker teks tanpa hasil');
      await sock.sendMessage(jid, { sticker: fs.readFileSync(fileOut) }, { quoted: msg });
      catatStatistik('mediaEfek');
      log('[OPSI 15] Stiker ' + (brat ? 'brat' : 'QC') + ' terkirim ke ' + jid);
      return true;
    }
    if (meme || removebg) {
      const media = mediaDariPesan(mc);
      if (!media || media.jenis !== 'image') {
        await balas(removebg
          ? 'Balas/kirim *foto* dengan caption *!removebg* — latar solidnya dihapus jadi transparan.'
          : 'Balas/kirim *foto* dengan caption: *!meme Teks Atas | Teks Bawah*\nContoh: !meme KETIKA SENIN | TAPI LIBUR');
        return true;
      }
      if (media.animasi) { await balas('❌ Foto animasi/GIF tidak didukung untuk perintah ini — kirim foto statis (JPG/PNG).'); return true; }
      const buf = await streamKeBuffer(await unduh(media.node, media.tipeDownload));
      if (!buf.length) throw new Error('unduhan foto kosong');
      if (buf.length > 25 * 1024 * 1024) { await balas('❌ Foto terlalu besar (maks 25 MB).'); return true; }
      const extIn = ekstensiDariMime(media.node.mimetype, '.jpg');
      const fileIn = path.join(dirTemp(), id + '_in' + extIn);
      berkas.push(fileIn);
      fs.writeFileSync(fileIn, buf);

      if (removebg) {
        // Warna sudut kiri-atas (1x1) -> kunci chroma. Batas ukuran dimuat
        // ffmpeg sendiri; keluaran PNG transparan.
        const fileOut = path.join(dirTemp(), id + '_nobg.png');
        berkas.push(fileOut);
        let warna = '0x00FF00';
        try {
          const sudut = await new Promise((res, rej) => execFile('ffmpeg', ['-y', '-i', fileIn, '-frames:v', '1', '-vf', 'crop=1:1:0:0,format=rgb24', '-f', 'rawvideo', '-'], { timeout: 30000, maxBuffer: 1024 * 1024 }, (e, _so, stderr) => {
            if (e) { e.stderr = stderr || ''; return rej(e); }
            return res(Buffer.isBuffer(_so) ? _so : Buffer.from(_so || '', 'binary'));
          }));
          const tiga = Buffer.isBuffer(sudut) ? sudut : Buffer.alloc(0);
          if (tiga.length >= 3) {
            const hex = (n) => n.toString(16).padStart(2, '0').toUpperCase();
            warna = '0x' + hex(tiga[0]) + hex(tiga[1]) + hex(tiga[2]);
          }
        } catch (_) { /* pakai hijau sebagai cadangan */ }
        await run('ffmpeg', ['-y', '-i', fileIn, '-vf', `chromakey=${warna}:0.12:0.08,format=rgba`, '-frames:v', '1', fileOut], 60000);
        if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg removebg tanpa hasil');
        const bufOut = fs.readFileSync(fileOut);
        await sock.sendMessage(jid, { image: bufOut, mimetype: 'image/png', caption: '✂️ Latar solid (' + warna + ') dihapus jadi transparan. Foto dengan latar rumit hanya terhapus sebagian (metode chroma ffmpeg, bukan AI).' }, { quoted: msg });
        catatStatistik('mediaEfek');
        log('[OPSI 15] Removebg terkirim ke ' + jid + ' (' + Math.round(bufOut.length / 1024) + ' KB)');
        return true;
      }

      // Meme
      const fileOut = path.join(dirTemp(), id + '_meme.jpg');
      berkas.push(fileOut);
      const { lebar, tinggi } = await dimensiMedia(fileIn);
      const filter = bangunFilterMeme({ lebar, tinggi, atas: meme.atas, bawah: meme.bawah, font: deps.font !== undefined ? deps.font : cariFont() });
      if (!filter) { await balas('❌ Teks meme kosong. Contoh: !meme Teks Atas | Teks Bawah'); return true; }
      await run('ffmpeg', ['-y', '-i', fileIn, '-vf', filter, '-frames:v', '1', '-q:v', '3', fileOut], 60000);
      if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg meme tanpa hasil');
      const bufOut = fs.readFileSync(fileOut);
      await sock.sendMessage(jid, { image: bufOut, mimetype: 'image/jpeg', caption: '😂 Meme jadi!' }, { quoted: msg });
      catatStatistik('mediaEfek');
      log('[OPSI 15] Meme terkirim ke ' + jid);
      return true;
    }

    // Efek audio dari audio/video yang dikirim/dibalas
    const sumber = sumberMediaDariPesan(mc);
    if (!sumber) {
      await balas('Balas/kirim *audio/video* dengan caption: *!nightcore* / *!bass* / *!chipmunk* — audionya diolah dengan efek tersebut.');
      return true;
    }
    const buf = await streamKeBuffer(await unduh(sumber.node, sumber.tipeDownload));
    if (!buf.length) throw new Error('unduhan audio kosong');
    if (buf.length > 25 * 1024 * 1024) { await balas('❌ Media terlalu besar (maks 25 MB).'); return true; }
    const extIn = ekstensiDariMime(sumber.node.mimetype, sumber.jenis === 'video' ? '.mp4' : '.mp3');
    const fileIn = path.join(dirTemp(), id + '_audin' + extIn);
    const fileOut = path.join(dirTemp(), id + '_efek.ogg');
    berkas.push(fileIn, fileOut);
    fs.writeFileSync(fileIn, buf);
    const sr = await sampleRateAudio(fileIn);
    await run('ffmpeg', ['-y', '-i', fileIn, '-vn', '-af', efek.filter(sr), '-acodec', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', fileOut], 120000);
    if (!fs.existsSync(fileOut) || !fs.statSync(fileOut).size) throw new Error('ffmpeg efek audio tanpa hasil (media tidak punya audio?)');
    const bufOut = fs.readFileSync(fileOut);
    await sock.sendMessage(jid, { audio: bufOut, mimetype: 'audio/ogg; codecs=opus', caption: '🎧 Efek: ' + efek.label }, { quoted: msg });
    catatStatistik('mediaEfek');
    log('[OPSI 15] Efek audio ' + efek.perintah + ' terkirim ke ' + jid + ' (' + Math.round(bufOut.length / 1024) + ' KB)');
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 15] Gagal media efek: ' + detail);
    await balas('❌ Gagal memproses media: ' + detail.slice(0, 180) + '\nCoba foto/audio lain (maks 25 MB, format umum JPG/PNG/MP3/MP4).');
    return true;
  } finally {
    for (const f of berkas) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
  }
}

module.exports = { prosesMediaEfek, uraiMeme, uraiEfekAudio, bangunFilterMeme, bungkusTeksMeme, EFEK_AUDIO, cariFont, uraiBrat, uraiQC, bangunFilterBrat, bangunFilterQC };
