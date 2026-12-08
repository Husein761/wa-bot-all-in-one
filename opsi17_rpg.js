// Opsi 17: Leveling XP & Ekonomi Mini-RPG Grup (upgrade dari opsi14 games).
//   XP      : setiap pesan grup memberi XP (cooldown 60 dtk/pengguna agar
//             tidak bisa farming spam) — naik level diumumkan bot.
//             Level dari XP kurva kuadratik: level = 1 + floor(sqrt(xp/50)).
//   Pangkat : role bertingkat mengikuti level (Newbie s/d Legenda Grup).
//   Koin    : mata uang virtual per grup — .daily (hadiah harian), .work
//             (kerja per jam), .slot (judi virtual), .transfer @user <jml>,
//             .saldo, .topkoin. Semua persisten di groups_config.json
//             (field progres_pengguna per grup).
//   Profil  : .profile/.rank — kartu gambar (ffmpeg drawtext) berisi
//             nama, level, pangkat, XP & koin; fallback teks bila ffmpeg absen.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { getG, updG, peekG, ambilMetadataGrup, botAdalahAdmin } = require('./opsi3_grup');
const { idUnik, catatStatistik } = require('./util');
const { escapeDrawtext } = require('./opsi10_video');
const { cekFFmpeg } = require('./opsi2_stiker');

function nomorDariJid(jid) { return String(jid || '').split('@')[0].split(':')[0]; }

// --- Level & pangkat ---------------------------------------------------------
function levelDariXP(xp) {
  const x = Math.max(0, Number(xp) || 0);
  return 1 + Math.floor(Math.sqrt(x / 50));
}
// XP kumulatif minimum untuk mencapai level tsb (kebalikan levelDariXP):
// level L mulai di 50*(L-1)^2.
function xpMinimumLevel(level) {
  const l = Math.max(1, Number(level) || 1);
  return 50 * (l - 1) * (l - 1);
}
function xpKeLevelBerikutnya(xp) {
  return xpMinimumLevel(levelDariXP(xp) + 1);
}
const PANGKAT = [
  { minLevel: 1, nama: 'Newbie' },
  { minLevel: 3, nama: 'Pemula' },
  { minLevel: 5, nama: 'Aktif' },
  { minLevel: 8, nama: 'Rajin' },
  { minLevel: 12, nama: 'Senior' },
  { minLevel: 18, nama: 'Master' },
  { minLevel: 25, nama: 'Legenda Grup' }
];
function pangkatDariLevel(level) {
  let nama = PANGKAT[0].nama;
  for (const p of PANGKAT) if (level >= p.minLevel) nama = p.nama;
  return nama;
}

// --- Penyimpanan progres per pengguna ---------------------------------------
function ambilProgres(jidGrup, sender) {
  const st = getG(jidGrup);
  const prog = (st.progres_pengguna || {})[sender] || {};
  return {
    xp: Number(prog.xp) || 0,
    level: Number(prog.level) || levelDariXP(Number(prog.xp) || 0),
    koin: Number(prog.koin) || 0,
    lastDaily: Number(prog.lastDaily) || 0,
    lastWork: Number(prog.lastWork) || 0
  };
}
function simpanProgres(jidGrup, sender, patch) {
  const st = getG(jidGrup);
  const semua = { ...(st.progres_pengguna || {}) };
  const baru = { ...ambilProgres(jidGrup, sender), ...patch };
  baru.level = levelDariXP(baru.xp);
  semua[sender] = baru;
  updG(jidGrup, { progres_pengguna: semua });
  return baru;
}

// XP dari aktivitas chat: +2/pesan, cooldown 60 dtk per (grup,pengguna).
// Mengembalikan progres terbaru + flag naikLevel; handler memanggil ini
// untuk setiap pesan grup (tidak mengonsumsi pesan). Async karena gate-nya
// memeriksa metadata grup (cache 60 dtk): grup yang dinonaktifkan owner
// (is_allowed=false) atau tempat bot terverifikasi bukan admin tidak
// mendapat XP/notif level — bot diam total di sana.
const xpTerakhirDiberi = new Map();
async function catatXPChat(sock, msg, deps = {}) {
  const jid = msg?.key?.remoteJid || '';
  if (!jid.endsWith('@g.us')) return null;
  const sender = String(msg.key.participant || msg.key.participantPn || '').replace(/:\d+@/, '@');
  if (!sender) return null;
  const st = peekG(jid);
  if (st && st.is_allowed === false) return null;
  if (sock && typeof sock.groupMetadata === 'function') {
    const meta = await ambilMetadataGrup(sock, jid).catch(() => null);
    if (botAdalahAdmin(meta, sock) === false) return null;
  }
  const kini = deps.now !== undefined ? deps.now : Date.now();
  const kunci = jid + '|' + sender;
  if (kini - (xpTerakhirDiberi.get(kunci) || 0) < 60000) return null;
  xpTerakhirDiberi.set(kunci, kini);
  const sebelum = ambilProgres(jid, sender);
  const sesudah = simpanProgres(jid, sender, { xp: sebelum.xp + 2, koin: sebelum.koin });
  if (sesudah.level > sebelum.level && sock) {
    sock.sendMessage(jid, {
      text: '🎉 @' + nomorDariJid(sender) + ' naik level ke *' + sesudah.level + '*!\nPangkat: ' + pangkatDariLevel(sesudah.level) + ' • XP: ' + sesudah.xp + ' • Koin: ' + sesudah.koin.toLocaleString('id-ID'),
      mentions: [sender]
    }).catch(() => {});
  }
  return { ...sesudah, naikLevel: sesudah.level > sebelum.level };
}

// --- Kartu profil (ffmpeg) ----------------------------------------------------
function cariFontProfil() {
  const kandidat = [
    process.env.FONT_MONO,
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf',
    '/usr/share/fonts/TTF/DejaVuSansMono.ttf'
  ].filter(Boolean);
  return kandidat.find((f) => { try { return fs.existsSync(f); } catch (_) { return false; } }) || null;
}

async function buatKartuProfil(progres, namaTampil) {
  const lebar = 800, tinggi = 400;
  const font = cariFontProfil();
  const awalan = font ? `fontfile=${String(font).replace(/\\/g, '\\\\').replace(/:/g, '\\:')}:` : '';
  const level = progres.level;
  const xpMin = xpMinimumLevel(level);
  const xpMax = xpKeLevelBerikutnya(progres.xp);
  const persen = xpMax > xpMin ? Math.min(100, Math.round(((progres.xp - xpMin) / (xpMax - xpMin)) * 100)) : 100;
  const dt = (teks, x, y, warna, size) => `drawtext=${awalan}text='${escapeDrawtext(teks)}':expansion=none:fontcolor=${warna}:fontsize=${size}:x=${x}:y=${y}`;
  const parts = [
    `color=c=0x075E54:s=${lebar}x${tinggi}:r=1:d=1`,
    `drawbox=x=24:y=24:w=${lebar - 48}:h=${tinggi - 48}:color=0x111B21:t=fill`,
    `drawbox=x=24:y=24:w=${lebar - 48}:h=10:color=0x25D366:t=fill`,
    dt('@' + nomorDariJid(namaTampil), 48, 52, 'white', 34),
    dt('Pangkat: ' + pangkatDariLevel(level), 48, 108, '0x25D366', 28),
    dt('Level ' + level, 48, 168, 'white', 30),
    dt('XP: ' + progres.xp + ' / ' + xpMax + ' (' + persen + '%)', 48, 214, '0xAEBAC1', 24),
    // Bar XP: latar abu + isi hijau sesuai persen.
    `drawbox=x=48:y=258:w=520:h=22:color=0x3B4A54:t=fill`,
    `drawbox=x=48:y=258:w=${Math.max(0, Math.round(520 * persen / 100))}:h=22:color=0x25D366:t=fill`,
    dt('Koin: ' + progres.koin.toLocaleString('id-ID'), 48, 308, '0xFFD166', 28)
  ];
  const outPath = path.join(__dirname, 'temp', idUnik() + '_profil.png');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await new Promise((res, rej) => execFile('ffmpeg', ['-y', '-f', 'lavfi', '-i', parts[0], '-vf', parts.slice(1).join(',') + ',format=rgba', '-frames:v', '1', outPath], { timeout: 30000, maxBuffer: 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; return rej(e); }
    return res();
  }));
  return outPath;
}

// --- Slot ---------------------------------------------------------------------
const SIMBOL_SLOT = ['🍒', '🍋', '⭐', '💎', '🍇', '🔔'];
function putarSlot(rng = Math.random) {
  const hasil = [0, 1, 2].map(() => SIMBOL_SLOT[Math.floor(rng() * SIMBOL_SLOT.length)]);
  const unik = new Set(hasil).size;
  const pengali = unik === 1 ? 5 : unik === 2 ? 2 : 0;
  return { hasil, pengali, teks: hasil.join(' ') };
}

// --- Handler chat --------------------------------------------------------------
async function prosesRPG(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  if (!jid || !jid.endsWith('@g.us')) {
    // Ekonomi/level hanya per grup. Perintahnya di privata dibalas sekali.
    const teks0 = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim();
    if (/^[!.](daily|work|slot|transfer|saldo|balance|cekkoin|topkoin|profile|rank|profil)\b/i.test(teks0)) {
      await sock.sendMessage(jid, { text: '🎮 Fitur leveling & ekonomi RPG hanya di grup ya.' }, { quoted: msg }).catch(() => {});
      return true;
    }
    return false;
  }
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim();
  const m = /^[!.](daily|work|slot|transfer|saldo|balance|cekkoin|topkoin|profile|rank|profil)(?=\s|$)/i.exec(teks);
  if (!m) return false;
  const cmd = m[1].toLowerCase();
  const sisa = teks.slice(m[0].length).trim();
  const sender = String(msg.key.participant || msg.key.participantPn || '').replace(/:\d+@/, '@');
  if (!sender) return false;
  const balas = (t, mentions) => sock.sendMessage(jid, mentions ? { text: t, mentions } : { text: t }, { quoted: msg }).catch(() => {});
  const sekarang = deps.now !== undefined ? deps.now : Date.now();
  const rng = deps.rng || Math.random;

  if (cmd === 'saldo' || cmd === 'balance' || cmd === 'cekkoin') {
    const p = ambilProgres(jid, sender);
    await balas('🪙 @' + nomorDariJid(sender) + ' — saldo: *' + p.koin.toLocaleString('id-ID') + ' koin* • Level ' + p.level + ' (' + pangkatDariLevel(p.level) + ') • XP ' + p.xp, [sender]);
    return true;
  }
  if (cmd === 'topkoin') {
    const st = getG(jid);
    const daftar = Object.entries(st.progres_pengguna || {})
      .map(([u, v]) => ({ jid: u, koin: Number(v.koin) || 0, level: Number(v.level) || levelDariXP(Number(v.xp) || 0) }))
      .filter((x) => x.koin > 0).sort((a, b) => b.koin - a.koin).slice(0, 10);
    if (!daftar.length) { await balas('🪙 Belum ada yang punya koin. Ambil harian: .daily'); return true; }
    await balas('🪙 *Orang Terkaya Grup:*\n' + daftar.map((x, i) => (i + 1) + '. @' + nomorDariJid(x.jid) + ' — ' + x.koin.toLocaleString('id-ID') + ' koin (Lv ' + x.level + ')').join('\n'), daftar.map((x) => x.jid));
    return true;
  }
  if (cmd === 'daily') {
    const p = ambilProgres(jid, sender);
    const JEDA = 20 * 3600 * 1000;
    if (sekarang - p.lastDaily < JEDA) {
      const sisaJam = Math.ceil((JEDA - (sekarang - p.lastDaily)) / 3600000);
      await balas('🪙 Hadiah harian sudah diambil. Coba lagi ±' + sisaJam + ' jam lagi. (Kerja tiap jam: .work)');
      return true;
    }
    const dapat = 500 + Math.floor(rng() * 501);
    const baru = simpanProgres(jid, sender, { koin: p.koin + dapat, lastDaily: sekarang });
    catatStatistik('rpg');
    await balas('🪙 Hadiah harian: *+' + dapat.toLocaleString('id-ID') + ' koin*!\nSaldo @' + nomorDariJid(sender) + ': ' + baru.koin.toLocaleString('id-ID') + ' koin', [sender]);
    return true;
  }
  if (cmd === 'work') {
    const p = ambilProgres(jid, sender);
    const JEDA = 3600 * 1000;
    if (sekarang - p.lastWork < JEDA) {
      const sisaMenit = Math.ceil((JEDA - (sekarang - p.lastWork)) / 60000);
      await balas('💼 Baru selesai kerja — istirahat dulu, .work lagi ±' + sisaMenit + ' menit lagi.');
      return true;
    }
    const dapat = 100 + Math.floor(rng() * 201);
    const baru = simpanProgres(jid, sender, { koin: p.koin + dapat, lastWork: sekarang });
    catatStatistik('rpg');
    await balas('💼 Kerja selesai: *+' + dapat.toLocaleString('id-ID') + ' koin*!\nSaldo @' + nomorDariJid(sender) + ': ' + baru.koin.toLocaleString('id-ID') + ' koin', [sender]);
    return true;
  }
  if (cmd === 'slot') {
    const taruhan = parseInt(sisa, 10) || 100;
    if (!Number.isFinite(taruhan) || taruhan < 10) { await balas('🎰 Format: *.slot <taruhan>* (min 10 koin). Contoh: .slot 250'); return true; }
    if (taruhan > 100000) { await balas('🎰 Taruhan maksimal 100.000 koin.'); return true; }
    const p = ambilProgres(jid, sender);
    if (p.koin < taruhan) { await balas('🎰 Koinmu tidak cukup! Saldo: ' + p.koin.toLocaleString('id-ID') + ' koin. Ambil dulu: .daily / .work'); return true; }
    const putaran = putarSlot(rng);
    const menang = taruhan * putaran.pengali;
    const baru = simpanProgres(jid, sender, { koin: p.koin - taruhan + menang });
    catatStatistik('rpg');
    await balas('🎰 @' + nomorDariJid(sender) + ' memasang ' + taruhan.toLocaleString('id-ID') + ' koin:\n' + putaran.teks + '\n' + (menang > 0
      ? '🎉 Menang *+' + menang.toLocaleString('id-ID') + ' koin* (x' + putaran.pengali + ')!'
      : '💸 Zonk. -' + taruhan.toLocaleString('id-ID') + ' koin.') + '\nSaldo: ' + baru.koin.toLocaleString('id-ID') + ' koin', [sender]);
    return true;
  }
  if (cmd === 'transfer') {
    const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const tujuan = String(mentioned[0] || '').replace(/:\d+@/, '@');
    const jumlah = parseInt((sisa.replace(/@\d+/g, '').trim().split(/\s+/)[0] || ''), 10);
    if (!tujuan || !Number.isFinite(jumlah) || jumlah <= 0) {
      await balas('Format: *.transfer @user <jumlah>* — contoh: .transfer @628xxx 500');
      return true;
    }
    if (tujuan === sender) { await balas('ℹ️ Tidak bisa transfer ke diri sendiri.'); return true; }
    const p = ambilProgres(jid, sender);
    if (p.koin < jumlah) { await balas('🪙 Koinmu tidak cukup untuk transfer ' + jumlah.toLocaleString('id-ID') + '. Saldo: ' + p.koin.toLocaleString('id-ID') + ' koin.'); return true; }
    simpanProgres(jid, sender, { koin: p.koin - jumlah });
    const tujuanProgres = ambilProgres(jid, tujuan);
    simpanProgres(jid, tujuan, { koin: tujuanProgres.koin + jumlah });
    catatStatistik('rpg');
    await balas('💸 @' + nomorDariJid(sender) + ' mentransfer *' + jumlah.toLocaleString('id-ID') + ' koin* ke @' + nomorDariJid(tujuan) + '.\nSaldo pengirim tinggal ' + (p.koin - jumlah).toLocaleString('id-ID') + ' koin.', [sender, tujuan]);
    return true;
  }
  if (cmd === 'profile' || cmd === 'rank' || cmd === 'profil') {
    const target = String((mc.extendedTextMessage?.contextInfo?.mentionedJid || [])[0] || sender).replace(/:\d+@/, '@');
    const p = ambilProgres(jid, target);
    const xpMax = xpKeLevelBerikutnya(p.xp);
    const ringkas = '🎮 *@' + nomorDariJid(target) + '*\n• Level: ' + p.level + ' (' + pangkatDariLevel(p.level) + ')\n• XP: ' + p.xp + ' / ' + xpMax + '\n• Koin: ' + p.koin.toLocaleString('id-ID');
    if (!(await cekFFmpeg())) { await balas(ringkas + '\n_(kartu gambar butuh ffmpeg di server)_', [target]); return true; }
    let hasilPath = null;
    try {
      hasilPath = deps.buatKartu ? await deps.buatKartu(p, target) : await buatKartuProfil(p, target);
      const buf = fs.readFileSync(hasilPath);
      await sock.sendMessage(jid, { image: buf, caption: ringkas }, { quoted: msg });
      catatStatistik('rpg');
    } catch (e) {
      log('[OPSI 17] Gagal kartu profil: ' + String(e.message || e).split('\n')[0]);
      await balas(ringkas, [target]);
    } finally {
      try { if (hasilPath && fs.existsSync(hasilPath)) fs.unlinkSync(hasilPath); } catch (_) {}
    }
    return true;
  }
  return false;
}

module.exports = {
  prosesRPG, catatXPChat, ambilProgres, simpanProgres,
  levelDariXP, xpMinimumLevel, xpKeLevelBerikutnya, pangkatDariLevel, PANGKAT,
  putarSlot, SIMBOL_SLOT, buatKartuProfil, xpTerakhirDiberi
};
