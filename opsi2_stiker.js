const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, idUnik } = require('./util');

const run = (file, args) => new Promise((res, rej) =>
  execFile(file, args, { timeout: 60000, maxBuffer: 4 * 1024 * 1024 }, (e) => (e ? rej(e) : res())));

let ffmpegOk = null;
async function cekFFmpeg() {
  if (ffmpegOk) return true;
  ffmpegOk = await new Promise((res) => execFile('ffmpeg', ['-version'], { timeout: 10000 }, (e) => res(!e)));
  return ffmpegOk;
}

// fileLength Baileys bisa number/string/objek Long-like {low, high}.
function angkaFileLength(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseInt(v, 10) || 0;
  if (v && typeof v === 'object') return (v.low || 0) + (v.high || 0) * 4294967296;
  return 0;
}

// Ambil media dari pesan langsung / quoted, termasuk pesan ViewOnce dan dokumen gambar/video.
function mediaDariPesan(mc) {
  const q = mc.extendedTextMessage?.contextInfo?.quotedMessage;
  const vo = q?.viewOnceMessageV2?.message || q?.viewOnceMessage?.message || q?.viewOnceMessageV2Extension?.message;
  const tgt = vo?.imageMessage || vo?.videoMessage ? vo : (q || mc);
  if (tgt.imageMessage) return { jenis: 'image', node: tgt.imageMessage, tipeDownload: 'image' };
  if (tgt.videoMessage) return { jenis: 'video', node: tgt.videoMessage, tipeDownload: 'video' };
  if (tgt.documentMessage) {
    const mt = tgt.documentMessage.mimetype || '';
    if (/^image\//.test(mt)) return { jenis: 'image', node: tgt.documentMessage, tipeDownload: 'document' };
    if (/^video\//.test(mt)) return { jenis: 'video', node: tgt.documentMessage, tipeDownload: 'document' };
  }
  return null;
}

async function prosesStiker(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const cap = (mc.imageMessage?.caption || mc.videoMessage?.caption || mc.documentMessage?.caption || mc.extendedTextMessage?.text || '').trim().toLowerCase();

  const cocok = /^!(s|a)(\s|$)/.exec(cap);
  if (!cocok) return false;
  const isStikerFoto = cocok[1] === 's';
  const media = mediaDariPesan(mc);
  if (!media) {
    await sock.sendMessage(jid, { text: 'Kirim/balas foto dengan *!s* atau video (maks 25dtk) dengan *!a*. Balas pesan ViewOnce atau dokumen gambar/video juga bisa.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  if ((isStikerFoto && media.jenis !== 'image') || (!isStikerFoto && media.jenis !== 'video')) {
    await sock.sendMessage(jid, { text: isStikerFoto ? 'Perintah *!s* hanya untuk foto. Untuk video gunakan *!a*.' : 'Perintah *!a* hanya untuk video. Untuk foto gunakan *!s*.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  if (!isStikerFoto && (media.node.seconds || 0) > 25) {
    await sock.sendMessage(jid, { text: '❌ Video maksimal 25 detik.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  const ukuran = angkaFileLength(media.node.fileLength);
  if (ukuran > 25 * 1024 * 1024) {
    await sock.sendMessage(jid, { text: '❌ Media terlalu besar (maks 25 MB).' }, { quoted: msg }).catch(() => {});
    return true;
  }
  if (!(await cekFFmpeg())) {
    await sock.sendMessage(jid, { text: '❌ ffmpeg belum terinstall di server. Install: *sudo apt install -y ffmpeg* (Termux: *pkg install ffmpeg*), lalu restart bot.' }, { quoted: msg }).catch(() => {});
    log('[OPSI 2] ffmpeg tidak ditemukan, stiker dibatalkan.');
    return true;
  }

  const id = idUnik();
  const dir = path.join(__dirname, 'temp');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const files = [];
  const FILTER = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';

  try {
    const buf = await streamKeBuffer(await downloadContentFromMessage(media.node, media.tipeDownload));
    if (media.jenis === 'image') {
      const i = path.join(dir, `${id}.img`), o = path.join(dir, `${id}.webp`);
      files.push(i, o);
      fs.writeFileSync(i, buf);
      await run('ffmpeg', ['-y', '-i', i, '-vf', FILTER, '-vcodec', 'libwebp', '-lossless', '0', '-quality', '80', '-preset', 'default', '-an', '-vsync', '0', o]);
      await sock.sendMessage(jid, { sticker: fs.readFileSync(o) }, { quoted: msg });
      log(`[OPSI 2] Stiker terkirim ke ${jid}`);
      return true;
    }

    const iv = path.join(dir, `${id}.mp4`), ow = path.join(dir, `${id}.webp`), oa = path.join(dir, `${id}.ogg`);
    files.push(iv, ow, oa);
    fs.writeFileSync(iv, buf);
    await run('ffmpeg', ['-y', '-i', iv, '-t', '25', '-vf', 'fps=15,' + FILTER, '-vcodec', 'libwebp', '-loop', '0', '-preset', 'default', '-an', '-vsync', '0', ow]);
    await run('ffmpeg', ['-y', '-i', iv, '-t', '25', '-vn', '-acodec', 'libopus', '-b:a', '64k', oa]);
    await sock.sendMessage(jid, { sticker: fs.readFileSync(ow) }, { quoted: msg });
    await sock.sendMessage(jid, { audio: fs.readFileSync(oa), mimetype: 'audio/ogg; codecs=opus', ptt: true });
    log(`[OPSI 2] Stiker bersuara terkirim ke ${jid}`);
    return true;
  } catch (e) {
    log(`[ERR STIKER] ${e.message}`);
    await sock.sendMessage(jid, { text: '❌ Gagal membuat stiker. Pastikan ffmpeg terinstall dan coba lagi.' }, { quoted: msg }).catch(() => {});
    return true;
  } finally {
    files.forEach((f) => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} });
  }
}

module.exports = { prosesStiker, cekFFmpeg };
