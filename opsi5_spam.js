const { jidDariTarget, spinTeks, tunggu } = require('./util');
const { ambilMetadataGrup } = require('./opsi3_grup');

const spamAktif = new Set();
// target JID -> { controller, initiator, grupJid } — untuk ".stopspam" & Ctrl+C terminal.
const kendaliSpam = new Map();

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function sameUser(p, sender) {
  if (!p || !sender) return false;
  return [p.id, p.jid, p.lid, p.phoneNumber].some((v) => v && v === sender);
}

function adaSpamAktif() {
  return spamAktif.size > 0;
}

// Hentikan spam ke target tertentu / semua spam aktif. Mengembalikan jumlah yang dihentikan.
function hentikanSpam(target) {
  if (target) {
    const k = kendaliSpam.get(target);
    if (!k) return 0;
    k.controller.abort();
    return 1;
  }
  let n = 0;
  for (const k of kendaliSpam.values()) { k.controller.abort(); n++; }
  return n;
}

async function kirimSpam(sock, target, pesanList, opts = {}) {
  const log = opts.log || console.log;
  const list = (Array.isArray(pesanList) ? pesanList : [pesanList]).map((t) => String(t || '').trim()).filter(Boolean);
  if (!target || !list.length) { log('[OPSI 5 - SPAM] Target/pesan kosong, dibatalkan.'); return 0; }

  const jid = jidDariTarget(target);
  if (!jid) { log('[OPSI 5 - SPAM] Nomor tujuan tidak valid (perlu 9-15 digit, contoh 628123456789): ' + target); return 0; }
  if (spamAktif.has(jid)) { log('[OPSI 5 - SPAM] Spam ke ' + jid + ' sedang berjalan, abaikan permintaan kedua.'); return 0; }

  const tanpaDelay = !!opts.tanpaDelay;
  const maxJumlah = opts.maxJumlah || 100;
  const jumlah = clamp(parseInt(opts.jumlah, 10) || 10, 1, maxJumlah);
  const delayMin = tanpaDelay ? 0 : clamp(parseInt(opts.delayMin, 10) || 3, 2, 60);
  const delayMax = tanpaDelay ? 0 : clamp(parseInt(opts.delayMax, 10) || 8, delayMin, 120);
  const jedaPresensi = tanpaDelay ? 0 : 1000;
  const acakDetik = (min, max) => (tanpaDelay ? 0 : Math.floor(min + Math.random() * (max - min + 1)) * 1000);

  const controller = opts.controller || new AbortController();
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  const infoKendali = { controller, initiator: opts.initiator || null, grupJid: opts.grupJid || null };

  spamAktif.add(jid);
  kendaliSpam.set(jid, infoKendali);
  let terkirim = 0;
  let terhenti = false;
  try {
    for (let i = 1; i <= jumlah; i++) {
      if (controller.signal.aborted) { terhenti = true; break; }
      const teks = spinTeks(list[(i - 1) % list.length]);
      try {
        await sock.sendPresenceUpdate?.('composing', jid).catch(() => {});
        const jedaMs = i > 1 ? acakDetik(delayMin, delayMax) : jedaPresensi + Math.random() * 2000;
        if (jedaMs > 0) await tunggu(jedaMs, controller.signal);
        if (controller.signal.aborted) { terhenti = true; break; }
        await sock.sendPresenceUpdate?.('paused', jid).catch(() => {});
        await sock.sendMessage(jid, { text: teks });
        terkirim++;
        log(`[OPSI 5 - SPAM] (${i}/${jumlah}) Terkirim ke ${jid}`);
      } catch (e) {
        if (controller.signal.aborted) { terhenti = true; break; }
        log(`[OPSI 5 - SPAM] Gagal kirim (${i}/${jumlah}) ke ${jid}: ${e.message} — berhenti.`);
        break;
      }
    }
  } finally {
    spamAktif.delete(jid);
    kendaliSpam.delete(jid);
  }
  log(terhenti
    ? `[OPSI 5 - SPAM] Dihentikan: ${terkirim}/${jumlah} pesan terkirim ke ${jid}`
    : `[OPSI 5 - SPAM] Selesai: ${terkirim}/${jumlah} pesan terkirim ke ${jid}`);
  return terkirim;
}

async function prosesSpam(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  if (!jid || !jid.endsWith('@g.us')) return false;
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || '').trim();
  const sender = msg.key.participant || msg.participant;
  if (!sender) return false;

  // .stopspam — hentikan spam ke user yang ditag, atau semua spam milik grup ini.
  if (/^[.!\/]stopspam\b/i.test(txt)) {
    const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const targetUser = mentioned[0] || null;
    const kandidat = targetUser ? [targetUser] : [...kendaliSpam.entries()].filter(([, k]) => k.grupJid === jid).map(([t]) => t);
    const targetAktif = kandidat.find((t) => kendaliSpam.has(t));
    if (!targetAktif) {
      await sock.sendMessage(jid, { text: 'ℹ️ Tidak ada spam aktif untuk dihentikan di grup ini.' }, { quoted: msg }).catch(() => {});
      return true;
    }
    const info = kendaliSpam.get(targetAktif);
    const bolehStop = info.initiator === sender;
    let isAdm = bolehStop;
    if (!isAdm) {
      const meta = await ambilMetadataGrup(sock, jid).catch(() => null);
      const part = meta?.participants?.find((p) => sameUser(p, sender));
      isAdm = part?.admin === 'admin' || part?.admin === 'superadmin';
    }
    if (!isAdm) {
      await sock.sendMessage(jid, { text: '⛔ Hanya pengirim spam atau admin grup yang bisa menghentikannya.' }, { quoted: msg }).catch(() => {});
      return true;
    }
    hentikanSpam(targetAktif);
    log('[OPSI 5 - SPAM] Spam ke ' + targetAktif + ' dihentikan oleh ' + sender);
    await sock.sendMessage(jid, { text: '🛑 Spam ke @' + targetAktif.split('@')[0] + ' dihentikan.', mentions: [targetAktif] }, { quoted: msg }).catch(() => {});
    return true;
  }

  if (!/^[.!\/]spam\b/i.test(txt)) return false;

  const meta = await ambilMetadataGrup(sock, jid);
  if (!meta) return false;
  const part = meta.participants.find((p) => sameUser(p, sender));
  const isAdm = part?.admin === 'admin' || part?.admin === 'superadmin';
  if (!isAdm) {
    await sock.sendMessage(jid, { text: '⛔ Perintah *.spam* hanya untuk admin grup.' }, { quoted: msg }).catch(() => {});
    return true;
  }

  const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
  const targetUser = mentioned[0] || null;
  const token = txt.slice(1).trim().split(/\s+/);
  let jumlah = 10;
  if (/^\d+$/.test(token[1] || '')) jumlah = parseInt(token.splice(1, 1)[0], 10);
  let pesan = token.slice(1).join(' ');
  if (targetUser) pesan = pesan.replace(/@\d+/g, '').replace(/\s+/g, ' ').trim();
  if (!pesan) {
    await sock.sendMessage(jid, { text: 'Format: *.spam <jumlah> <pesan>* (opsional tagar: *.spam <jumlah> @user <pesan>*). Maks 25x. Hentikan dengan *.stopspam*.' }, { quoted: msg }).catch(() => {});
    return true;
  }

  const target = targetUser || jid;
  if (spamAktif.has(target)) {
    await sock.sendMessage(jid, { text: '⏳ Spam ke target ini sedang berjalan, abaikan permintaan kedua.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  const jml = clamp(jumlah, 1, 25);
  await sock.sendMessage(jid, { text: `🚀 Memulai spam ke ${targetUser ? '@' + targetUser.split('@')[0] : 'grup ini'} (${jml}x, delay 3–8 dtk)… Hentikan kapan saja dengan *.stopspam*`, mentions: targetUser ? [targetUser] : [] }, { quoted: msg }).catch(() => {});
  const terkirim = await kirimSpam(sock, target, [pesan], { jumlah: jml, maxJumlah: 25, delayMin: 3, delayMax: 8, log, initiator: sender, grupJid: jid });
  await sock.sendMessage(jid, { text: `✅ Spam selesai: ${terkirim}/${jml} pesan terkirim.` }, { quoted: msg }).catch(() => {});
  return true;
}

module.exports = { kirimSpam, prosesSpam, spinTeks, hentikanSpam, hentikanSemuaSpam: () => hentikanSpam(), adaSpamAktif };
