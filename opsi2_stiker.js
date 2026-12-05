const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

async function toBuf(s) {
  let b = Buffer.from([]);
  for await (const c of s) b = Buffer.concat([b, c]);
  return b;
}

async function prosesStiker(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const q = mc.extendedTextMessage?.contextInfo?.quotedMessage;
  const cap = (mc.imageMessage?.caption || mc.videoMessage?.caption || mc.extendedTextMessage?.text || '').trim().toLowerCase();

  if (!cap.startsWith('!s') && !cap.startsWith('!a')) return false;
  const tgt = q || mc;
  if (!tgt.imageMessage && !tgt.videoMessage) {
    await sock.sendMessage(jid, { text: 'Kirim/balas foto dengan *!s* atau video (maks 25dtk) dengan *!a*.' }, { quoted: msg });
    return true;
  }

  const id = Date.now();
  const dir = path.join(__dirname, 'temp');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  try {
    if (cap.startsWith('!s') && tgt.imageMessage) {
      const i = path.join(dir, `${id}.jpg`), o = path.join(dir, `${id}.webp`);
      fs.writeFileSync(i, await toBuf(await downloadContentFromMessage(tgt.imageMessage, 'image')));
      await new Promise((res, rej) => exec(`ffmpeg -i "${i}" -vf "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -vcodec libwebp -lossless 1 -preset default -an -vsync 0 "${o}"`, e => e ? rej(e) : res()));
      await sock.sendMessage(jid, { sticker: fs.readFileSync(o) }, { quoted: msg });
      log(`[OPSI 2] Stiker terkirim ke ${jid}`);
      [i, o].forEach(f => fs.existsSync(f) && fs.unlinkSync(f));
      return true;
    }

    if (cap.startsWith('!a') && tgt.videoMessage) {
      if ((tgt.videoMessage.seconds || 0) > 25) {
        await sock.sendMessage(jid, { text: '❌ Video maksimal 25 detik.' }, { quoted: msg });
        return true;
      }
      const iv = path.join(dir, `${id}.mp4`), ow = path.join(dir, `${id}.webp`), oa = path.join(dir, `${id}.ogg`);
      fs.writeFileSync(iv, await toBuf(await downloadContentFromMessage(tgt.videoMessage, 'video')));
      await new Promise((res, rej) => exec(`ffmpeg -i "${iv}" -t 25 -vf "fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -vcodec libwebp -loop 0 -preset default -an -vsync 0 "${ow}"`, e => e ? rej(e) : res()));
      await new Promise((res, rej) => exec(`ffmpeg -i "${iv}" -t 25 -vn -acodec libopus -b:a 64k "${oa}"`, e => e ? rej(e) : res()));
      await sock.sendMessage(jid, { sticker: fs.readFileSync(ow) }, { quoted: msg });
      await sock.sendMessage(jid, { audio: fs.readFileSync(oa), mimetype: 'audio/ogg; codecs=opus', ptt: true });
      log(`[OPSI 2] Stiker bersuara terkirim ke ${jid}`);
      [iv, ow, oa].forEach(f => fs.existsSync(f) && fs.unlinkSync(f));
      return true;
    }
  } catch (e) {
    log(`[ERR STIKER] ${e.message}`);
    return true;
  }
  return false;
}

module.exports = { prosesStiker };
