const { jidDariTarget, spinTeks } = require('./util');

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const rDelay = (min, max) => delay(Math.floor(min + Math.random() * (max - min + 1)) * 1000);

// Kirim pesan (maks 50x) dengan delay acak anti-banned.
// Isi pesan mendukung spin {halo|hai|hei} — dipilih acak tiap pengiriman.
// Kegagalan sekali dicoba ulang; dua kali berturut-turut -> berhenti.
async function kirimPesanAman(sock, target, teks, jml = 1, log = console.log, opts = {}) {
  if (!target || !teks) { log('[OPSI 1] Target/pesan kosong, dibatalkan.'); return 0; }
  const jid = jidDariTarget(target);
  if (!jid) { log('[OPSI 1] Nomor tujuan tidak valid (perlu 9-15 digit, contoh 628123456789): ' + target); return 0; }
  const total = Math.min(Math.max(parseInt(jml, 10) || 1, 1), 50);
  const jeda = opts.tanpaDelay ? () => Promise.resolve() : rDelay;
  let terkirim = 0;
  for (let i = 1; i <= total; i++) {
    let berhasil = false;
    for (let percobaan = 1; percobaan <= 2 && !berhasil; percobaan++) {
      try {
        await sock.sendPresenceUpdate?.('composing', jid).catch(() => {});
        await jeda(1, 3);
        await sock.sendPresenceUpdate?.('paused', jid).catch(() => {});
        await sock.sendMessage(jid, { text: spinTeks(teks) });
        berhasil = true;
        terkirim++;
        log(`[OPSI 1] (${i}/${total}) Terkirim ke ${jid}`);
      } catch (e) {
        log(`[OPSI 1] Gagal kirim (${i}/${total}, percobaan ${percobaan}/2) ke ${jid}: ${e.message}`);
        if (percobaan < 2) await jeda(2, 5);
      }
    }
    if (!berhasil) { log('[OPSI 1] Berhenti karena gagal berkali-kali.'); break; }
    if (i < total) await jeda(3, 8);
  }
  return terkirim;
}

module.exports = { kirimPesanAman };
