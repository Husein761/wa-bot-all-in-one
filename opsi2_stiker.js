const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, idUnik, cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium } = require('./util');

const run = (file, args) => new Promise((res, rej) =>
  execFile(file, args, { timeout: 60000, maxBuffer: 4 * 1024 * 1024 }, (e, _stdout, stderr) => {
    if (e) { e.stderr = stderr || ''; rej(e); } else res();
  }));

let ffmpegOk = null;
async function cekFFmpeg() {
  if (ffmpegOk) return true;
  // Stiker butuh encoder libwebp; ffmpeg tanpa libwebp akan selalu gagal
  // saat konversi, jadi cek sekalian agar pesan errornya tepat.
  ffmpegOk = await new Promise((res) => execFile('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 10000, maxBuffer: 1024 * 1024 }, (e, stdout) => res(!e && /libwebp/.test(stdout || ''))));
  return ffmpegOk;
}

// Buka wrapper pesan Baileys (ephemeral / ViewOnce / dokumen-with-caption / edit)
// yang membungkus isi pesan asli, bisa bertumpuk.
function bukaWrapper(mc) {
  let cur = mc || {};
  for (let i = 0; i < 10; i++) {
    const lanjut =
      cur.ephemeralMessage?.message ||
      cur.viewOnceMessageV2Extension?.message ||
      cur.viewOnceMessageV2?.message ||
      cur.viewOnceMessage?.message ||
      cur.documentWithCaptionMessage?.message ||
      cur.protocolMessage?.editedMessage?.message ||
      cur.protocolMessage?.message;
    if (!lanjut || lanjut === cur) break;
    cur = lanjut;
  }
  return cur;
}

function teksPesan(mc) {
  const p = bukaWrapper(mc);
  return (p.conversation || p.extendedTextMessage?.text || p.imageMessage?.caption || p.videoMessage?.caption || p.documentMessage?.caption || '').trim();
}

// Media dari satu objek pesan (sudah di-unwrap). Dokumen GIF & video GIF
// (gifPlayback) diklasifikasikan animasi agar bisa lewat !s maupun !a.
function mediaDariSatuPesan(p) {
  if (!p) return null;
  if (p.imageMessage) return { jenis: 'image', node: p.imageMessage, tipeDownload: 'image' };
  if (p.videoMessage) return { jenis: 'video', animasi: !!p.videoMessage.gifPlayback, node: p.videoMessage, tipeDownload: 'video' };
  if (p.documentMessage) {
    const mt = (p.documentMessage.mimetype || '').toLowerCase();
    if (/^video\//.test(mt)) return { jenis: 'video', node: p.documentMessage, tipeDownload: 'document' };
    if (/^image\//.test(mt)) return { jenis: 'image', animasi: mt.includes('gif'), node: p.documentMessage, tipeDownload: 'document' };
  }
  return null;
}

// Ambil media dari pesan langsung; bila tidak ada, dari pesan yang di-reply
// (termasuk ViewOnce). Pesan langsung didahulukan: foto baru ber-caption !s
// tidak boleh tertimpa media dari kutipan yang tidak terkait.
function mediaDariPesan(mc) {
  const direct = bukaWrapper(mc);
  const langsung = mediaDariSatuPesan(direct);
  if (langsung) return langsung;
  const ctx =
    direct.extendedTextMessage?.contextInfo ||
    direct.imageMessage?.contextInfo ||
    direct.videoMessage?.contextInfo ||
    direct.documentMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  if (!quoted) return null;
  return mediaDariSatuPesan(bukaWrapper(quoted));
}

// Perintah stiker: !s/.s/!stiker/.sticker (foto) dan !a/.a/!sa (video+audio).
// Batas kata di akhir mencegah "!surprise" ikut tertangkap sebagai "!s".
function perintahStiker(teks) {
  const m = /^[!.](stiker|sticker|s|sa|a)(?=\s|$)/.exec(String(teks || '').trim().toLowerCase());
  if (!m) return null;
  return (m[1] === 'a' || m[1] === 'sa') ? { jenis: 'video', perintah: m[1] } : { jenis: 'foto', perintah: m[1] };
}

// fileLength Baileys bisa number/string/objek Long-like {low, high}.
function angkaFileLength(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseInt(v, 10) || 0;
  if (v && typeof v === 'object') return (v.low || 0) + (v.high || 0) * 4294967296;
  return 0;
}

const EXT_MIME = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif',
  'image/heic': '.heic', 'image/heif': '.heif', 'image/avif': '.avif',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-matroska': '.mkv'
};
function ekstensiInput(media) {
  return EXT_MIME[(media.node.mimetype || '').toLowerCase()] || (media.jenis === 'image' ? '.img' : '.mp4');
}

const FILTER = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1,format=rgba';
const MAKS_WEBP_ANIMASI = 1024 * 1024;
// Durasi stiker animasi (video/GIF): minimal 5 detik, maksimal 1 menit.
// Toleransi 0.5 dtk untuk durasi container yang meleset sedikit dari
// metadata (mis. edit list mp4 melaporkan 4.98 dtk untuk klip 5 dtk).
const DUR_MIN_ANIMASI = 5;
const DUR_MAKS_ANIMASI = 60;
const TOLERANSI_DURASI = 0.5;
// null = durasi valid/tidak diketahui, 'pendek' = di bawah minimum,
// 'panjang' = di atas maksimum.
function cekDurasiAnimasi(detik) {
  const d = Number(detik || 0);
  if (!d || !Number.isFinite(d)) return null;
  if (d < DUR_MIN_ANIMASI - TOLERANSI_DURASI) return 'pendek';
  if (d > DUR_MAKS_ANIMASI + TOLERANSI_DURASI) return 'panjang';
  return null;
}
function pesanDurasiTidakValid(hasil, detik) {
  const d = Math.round(Number(detik) || 0);
  return hasil === 'pendek'
    ? `❌ Video/GIF minimal 5 detik (ini ${d} detik). Kirim video yang lebih panjang ya.`
    : `❌ Video/GIF maksimal 1 menit / 60 detik (ini ${d} detik). Potong videonya dulu ya.`;
}
// Tangga kompresi animasi: turunkan fps/kualitas dulu (durasi penuh
// sampai 60 dtk dipertahankan), baru durasi bila masih kegedean,
// sampai ukuran webp muat batas aman WhatsApp (dulu sekali jalan bisa >2 MB).
const TANGGA_ANIMASI = [
  { detik: 60, fps: 12, quality: 70 },
  { detik: 60, fps: 10, quality: 55 },
  { detik: 60, fps: 8, quality: 45 },
  { detik: 40, fps: 8, quality: 40 },
  { detik: 25, fps: 6, quality: 35 }
];

function dirTemp() {
  const dir = path.join(__dirname, 'temp');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function webpDariFoto(buf, ext = '.img') {
  const id = idUnik();
  const dir = dirTemp();
  const i = path.join(dir, id + '_foto' + ext);
  const o = path.join(dir, id + '_foto.webp');
  try {
    fs.writeFileSync(i, buf);
    await run('ffmpeg', ['-y', '-i', i, '-vf', FILTER, '-frames:v', '1', '-vcodec', 'libwebp', '-lossless', '0', '-quality', '80', '-preset', 'default', '-an', '-vsync', '0', o]);
    return fs.readFileSync(o);
  } finally {
    [i, o].forEach((f) => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} });
  }
}

// Durasi (dtk) dari buffer media via ffprobe; null bila probe gagal.
// Dipakai untuk dokumen/GIF yang metadata `seconds`-nya tidak ada.
async function durasiDariBuffer(buf, ext = '.mp4') {
  const file = path.join(dirTemp(), idUnik() + '_durasi' + ext);
  try {
    fs.writeFileSync(file, buf);
    const stdout = await new Promise((res, rej) => execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { timeout: 15000 }, (e, so) => (e ? rej(e) : res(so))));
    const d = parseFloat(String(stdout || '').trim());
    return Number.isFinite(d) ? d : null;
  } catch (_) {
    return null;
  } finally {
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (_) {}
  }
}

// true = ada stream audio, false = tidak ada (video bisu/GIF), null = probe gagal.
function probeAdaAudio(file) {
  return new Promise((res) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { timeout: 15000 }, (e, stdout) => {
    if (e) return res(null);
    res(String(stdout || '').trim().length > 0);
  }));
}

async function webpDanAudioDariVideo(buf, ext = '.mp4') {
  const id = idUnik();
  const dir = dirTemp();
  const iv = path.join(dir, id + '_video' + ext);
  const ow = path.join(dir, id + '_video.webp');
  const oa = path.join(dir, id + '_video.ogg');
  try {
    fs.writeFileSync(iv, buf);
    let webp = null;
    let detikDipakai = TANGGA_ANIMASI[0].detik;
    for (const tahap of TANGGA_ANIMASI) {
      await run('ffmpeg', ['-y', '-i', iv, '-t', String(tahap.detik), '-vf', `fps=${tahap.fps},` + FILTER, '-vcodec', 'libwebp', '-lossless', '0', '-quality', String(tahap.quality), '-loop', '0', '-preset', 'default', '-an', '-vsync', '0', ow]);
      webp = fs.readFileSync(ow);
      detikDipakai = tahap.detik;
      if (webp.length <= MAKS_WEBP_ANIMASI) break;
    }
    // Audio bersifat opsional: video bisu/GIF tidak punya stream audio dan
    // konversi ogg-nya pasti gagal ("Output file does not contain any
    // stream"). Kegagalan audio tidak boleh menggagalkan stikernya —
    // dulu stiker baru dikirim setelah audio, jadi !a selalu error di sini.
    let ogg = null;
    if ((await probeAdaAudio(iv)) !== false) {
      try {
        await run('ffmpeg', ['-y', '-i', iv, '-t', String(detikDipakai), '-vn', '-acodec', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', oa]);
        if (fs.existsSync(oa) && fs.statSync(oa).size > 0) ogg = fs.readFileSync(oa);
      } catch (_) { ogg = null; }
    }
    return { webp, ogg, adaAudio: !!ogg };
  } finally {
    [iv, ow, oa].forEach((f) => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} });
  }
}

async function prosesStiker(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const cmd = perintahStiker(teksPesan(mc));
  if (!cmd) return false;
  const media = mediaDariPesan(mc);
  if (!media) {
    await sock.sendMessage(jid, { text: 'Kirim/balas foto dengan *!s* (alias *.s*, *!stiker*) atau video/GIF minimal 5 detik, maksimal 1 menit (60 dtk) dengan *!a* (alias *.a*). Balas pesan ViewOnce atau dokumen gambar/video juga bisa.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  const sebagaiVideo = media.jenis === 'video' || !!media.animasi;
  if (!sebagaiVideo && cmd.jenis !== 'foto') {
    await sock.sendMessage(jid, { text: 'Perintah *!a* hanya untuk video/GIF. Untuk foto gunakan *!s*.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  if (sebagaiVideo && cmd.jenis !== 'video' && !media.animasi) {
    await sock.sendMessage(jid, { text: 'Perintah *!s* hanya untuk foto. Untuk video gunakan *!a*, untuk GIF kirim GIF lalu *!s*.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  // Batas durasi 5–60 dtk dari metadata WA (dokumen/GIF tanpa `seconds`
  // dicek ulang via ffprobe setelah diunduh, di bawah).
  const detikWA = Number(media.node.seconds || 0);
  if (sebagaiVideo && cekDurasiAnimasi(detikWA)) {
    await sock.sendMessage(jid, { text: pesanDurasiTidakValid(cekDurasiAnimasi(detikWA), detikWA) }, { quoted: msg }).catch(() => {});
    return true;
  }
  const ukuran = angkaFileLength(media.node.fileLength);
  if (ukuran > 25 * 1024 * 1024) {
    await sock.sendMessage(jid, { text: '❌ Media terlalu besar (maks 25 MB).' }, { quoted: msg }).catch(() => {});
    return true;
  }
  if (!(await cekFFmpeg())) {
    await sock.sendMessage(jid, { text: '❌ ffmpeg (dengan encoder libwebp) belum terinstall di server. Install: *sudo apt install -y ffmpeg* (Termux: *pkg install ffmpeg*), lalu restart bot.' }, { quoted: msg }).catch(() => {});
    log('[OPSI 2] ffmpeg/libwebp tidak ditemukan, stiker dibatalkan.');
    return true;
  }
  // Rate limiter per pengguna — hanya untuk permintaan yang valid (lolos
  // cek jenis/durasi/ukuran/ffmpeg di atas), jadi yang ditolak formatnya
  // tidak menghanguskan jatah cooldown.
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':stiker', deps.rateLimitMs);
    if (!giliran.boleh) {
      await sock.sendMessage(jid, { text: pesanCooldown(giliran.sisaMs) }, { quoted: msg }).catch(() => {});
      return true;
    }
  }

  try {
    const buf = await streamKeBuffer(await downloadContentFromMessage(media.node, media.tipeDownload));
    if (!buf.length) throw new Error('media kosong (0 byte)');
    if (buf.length > 25 * 1024 * 1024) throw new Error('media terlalu besar setelah diunduh (' + buf.length + ' byte)');
    const ext = ekstensiInput(media);
    if (sebagaiVideo && !detikWA) {
      const detikProbe = await durasiDariBuffer(buf, ext);
      const hasilDurasi = cekDurasiAnimasi(detikProbe);
      if (hasilDurasi) {
        await sock.sendMessage(jid, { text: pesanDurasiTidakValid(hasilDurasi, detikProbe) }, { quoted: msg }).catch(() => {});
        return true;
      }
    }
    if (!sebagaiVideo) {
      const webp = await webpDariFoto(buf, ext);
      await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
      catatStatistik('stiker');
      log(`[OPSI 2] Stiker terkirim ke ${jid}`);
      return true;
    }
    const { webp, ogg } = await webpDanAudioDariVideo(buf, ext);
    // Stiker dikirim duluan; voice note hanya menyusul bila ada audio.
    await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
    catatStatistik('stiker');
    if (ogg) await sock.sendMessage(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true });
    log(`[OPSI 2] Stiker ${ogg ? 'bersuara' : 'animasi (tanpa audio)'} terkirim ke ${jid}`);
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log(`[ERR STIKER] ${detail}`);
    await sock.sendMessage(jid, { text: '❌ Gagal membuat stiker. Kemungkinan file media rusak/format tidak didukung — coba kirim ulang foto/video lain (video/GIF 5–60 dtk, maks 25 MB).' }, { quoted: msg }).catch(() => {});
    return true;
  }
}

module.exports = { prosesStiker, cekFFmpeg, mediaDariPesan, bukaWrapper, teksPesan, perintahStiker, webpDariFoto, webpDanAudioDariVideo, cekDurasiAnimasi, durasiDariBuffer, angkaFileLength, DUR_MIN_ANIMASI, DUR_MAKS_ANIMASI };
