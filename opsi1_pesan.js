const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const rDelay = (min, max) => delay((Math.floor(Math.random() * (max - min + 1)) + min) * 1000);

async function kirimPesanAman(sock, target, teks, jml = 1, log = console.log) {
  const jid = target.includes('@') ? target : `${target.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
  for (let i = 1; i <= jml; i++) {
    await sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await rDelay(1, 3);
    await sock.sendPresenceUpdate('paused', jid).catch(() => {});
    await sock.sendMessage(jid, { text: teks });
    log(`[OPSI 1] (${i}/${jml}) Terkirim ke ${jid}`);
    if (i < jml) await rDelay(3, 8);
  }
}

module.exports = { kirimPesanAman };
