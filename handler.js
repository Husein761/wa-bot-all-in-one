// handler.js — Routing pesan chat WhatsApp (dipisahkan dari terminal.js).
// terminal.js hanya mengurus login/menu terminal/koneksi; semua urutan
// pemrosesan pesan tinggal di sini agar mudah ditambah/di-debug per tahap.
// Urutan tahap (yang pertama true = pesan selesai):
//   prosesGrup (panel/moderasi grup)
//   prosesMenuPrivat (.menu di chat pribadi)
//   prosesStiker -> prosesVideoLirik -> prosesDownloader -> prosesAI
//   prosesMediaEfek (meme/removebg/efek audio)
//   prosesBroadcast (owner: .bcgc/.jadwalbc)
//   prosesSebutanAFK (notif mention AFK — TIDAK mengonsumsi pesan)
//   prosesGames (games/AFK/remind/salat + jawaban game)
//   prosesRPG (.daily/.work/.slot/.transfer/.profile) + XP chat otomatis
//   prosesAutoAI (toggle .aiauto + auto-reply AI per chat)
//   prosesJarvis -> prosesSpam
// deps bisa meng-override tahap mana pun (dipakai test unit).
const { prosesGrup: prosesGrupAsli, prosesMenuPrivat: prosesMenuPrivatAsli } = require('./opsi3_grup');
const { prosesStiker: prosesStikerAsli } = require('./opsi2_stiker');
const { prosesVideoLirik: prosesVideoLirikAsli } = require('./opsi10_video');
const { prosesDownloader: prosesDownloaderAsli } = require('./opsi12_downloader');
const { prosesAI: prosesAIAsli } = require('./opsi13_ai');
const { prosesMediaEfek: prosesMediaEfekAsli } = require('./opsi15_media_efek');
const { prosesBroadcast: prosesBroadcastAsli } = require('./opsi16_broadcast');
const { prosesGames: prosesGamesAsli, prosesSebutanAFK: prosesSebutanAFKAsli } = require('./opsi14_games');
const { prosesDokumen: prosesDokumenAsli } = require('./opsi18_dokumen');
const { prosesRPG: prosesRPGAsli, catatXPChat } = require('./opsi17_rpg');
const { prosesAutoAI: prosesAutoAIAsli } = require('./opsi13_ai');
const { prosesOsint: prosesOsintAsli } = require('./opsi20_osint');
const { prosesJarvis: prosesJarvisAsli } = require('./opsi4_jarvis');
const { prosesSpam: prosesSpamAsli } = require('./opsi5_spam');
const { catatStatistik } = require('./util');

const TAHAP_BAWAAN = [
  'prosesGrup', 'prosesMenuPrivat', 'prosesStiker', 'prosesVideoLirik',
  'prosesDownloader', 'prosesAI', 'prosesOsint', 'prosesDokumen', 'prosesMediaEfek', 'prosesBroadcast',
  'prosesGames', 'prosesRPG', 'prosesAutoAI', 'prosesJarvis', 'prosesSpam'
];

// Proses satu batch messages.upsert. deps.abaikan(msg) (opsional) dipakai
// terminal.js untuk menghentikan batch lama setelah ganti akun — bila true,
// sisa batch dilewati tanpa error.
async function prosesBatchPesan(sock, messages, log = console.log, deps = {}) {
  const tahap = {
    prosesGrup: deps.prosesGrup || prosesGrupAsli,
    prosesMenuPrivat: deps.prosesMenuPrivat || prosesMenuPrivatAsli,
    prosesStiker: deps.prosesStiker || prosesStikerAsli,
    prosesVideoLirik: deps.prosesVideoLirik || prosesVideoLirikAsli,
    prosesDownloader: deps.prosesDownloader || prosesDownloaderAsli,
    prosesAI: deps.prosesAI || prosesAIAsli,
    prosesOsint: deps.prosesOsint || prosesOsintAsli,
    prosesDokumen: deps.prosesDokumen || prosesDokumenAsli,
    prosesMediaEfek: deps.prosesMediaEfek || prosesMediaEfekAsli,
    prosesBroadcast: deps.prosesBroadcast || prosesBroadcastAsli,
    prosesGames: deps.prosesGames || prosesGamesAsli,
    prosesRPG: deps.prosesRPG || prosesRPGAsli,
    prosesAutoAI: deps.prosesAutoAI || prosesAutoAIAsli,
    prosesJarvis: deps.prosesJarvis || prosesJarvisAsli,
    prosesSpam: deps.prosesSpam || prosesSpamAsli
  };
  const cekSebutanAFK = deps.prosesSebutanAFK || prosesSebutanAFKAsli;

  for (const msg of messages || []) {
    if (deps.abaikan && deps.abaikan(msg)) return;
    if (!msg.message || msg.key.fromMe) continue;
    catatStatistik('pesan');
    // XP leveling grup: dicatat untuk semua pesan grup (tidak mengonsumsi).
    try { await (deps.catatXP || catatXPChat)(sock, msg, deps); } catch (_) {}
    try {
      if (await tahap.prosesGrup(sock, msg, log)) continue;
      if (await tahap.prosesMenuPrivat(sock, msg)) continue;
      if (await tahap.prosesStiker(sock, msg, log)) continue;
      if (await tahap.prosesVideoLirik(sock, msg, log)) continue;
      if (await tahap.prosesDownloader(sock, msg, log)) continue;
      if (await tahap.prosesAI(sock, msg, log)) continue;
      if (await tahap.prosesOsint(sock, msg, log)) continue;
      if (await tahap.prosesDokumen(sock, msg, log)) continue;
      if (await tahap.prosesMediaEfek(sock, msg, log)) continue;
      if (await tahap.prosesBroadcast(sock, msg, log)) continue;
      // Notif AFK bersifat menyamping: balas bila ada mention AFK, lalu
      // lanjut ke games (tidak menelan pesan).
      await cekSebutanAFK(sock, msg, log).catch(() => {});
      if (await tahap.prosesGames(sock, msg, log)) continue;
      if (await tahap.prosesRPG(sock, msg, log)) continue;
      if (await tahap.prosesAutoAI(sock, msg, log)) continue;
      if (await tahap.prosesJarvis(sock, msg, log)) continue;
      if (await tahap.prosesSpam(sock, msg, log)) continue;
    } catch (e) {
      catatStatistik('error');
      log('[ERROR] Gagal memproses pesan dari ' + (msg.key.remoteJid || '?') + ':', e.message);
    }
  }
}

module.exports = { prosesBatchPesan, TAHAP_BAWAAN };
