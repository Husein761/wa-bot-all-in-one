const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, escapeRegExp } = require('./util');

const CFG = process.env.WA_GROUPS_CONFIG || path.join(__dirname, 'groups_config.json');

// Config disimpan di memori (cache) dan ditulis atomik (tmp + rename).
// Sebelumnya file dibaca/ditulis ulang di SETIAP pesan masuk — lambat, boros
// I/O, dan rawan korup bila dua pesan diproses bersamaan. Cache dimuat ulang
// dari disk hanya bila mtime file berubah (edit manual saat bot jalan tetap terbaca).
let _cfg = null;
let _cfgMtime = -1;
function _mtimeCfg() {
  try { return fs.statSync(CFG).mtimeMs; } catch (_) { return -1; }
}
function _muatCfgDariDisk() {
  try {
    if (!fs.existsSync(CFG)) { _cfg = {}; saveG(_cfg); return _cfg; }
    const raw = fs.readFileSync(CFG, 'utf8').trim();
    _cfg = raw ? JSON.parse(raw) : {};
    if (!_cfg || typeof _cfg !== 'object' || Array.isArray(_cfg)) throw new Error('format config bukan objek');
  } catch (e) {
    // Jangan langsung menimpa file korup: cadangkan dulu agar bisa dipulihkan manual.
    try {
      if (fs.existsSync(CFG)) {
        const bak = CFG + '.korup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
        fs.copyFileSync(CFG, bak);
        console.log('[OPSI 3] groups_config.json korup (' + e.message + '), dicadangkan ke ' + path.basename(bak) + ', memakai config kosong.');
      }
    } catch (_) {}
    _cfg = {};
  }
  _cfgMtime = _mtimeCfg();
  return _cfg;
}
const loadG = () => {
  if (_cfg === null || _mtimeCfg() !== _cfgMtime) return _muatCfgDariDisk();
  return _cfg;
};
function saveG(d) {
  _cfg = d;
  const tmp = CFG + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, CFG);
  _cfgMtime = _mtimeCfg();
  return d;
}

// Cache metadata grup (groupMetadata itu panggilan jaringan yang berat).
// TTL 60 detik; di-invalidate otomatis saat ada update anggota grup.
const metaCache = new Map();
const META_TTL_MS = 60 * 1000;
async function ambilMetadataGrup(sock, jid) {
  const kena = metaCache.get(jid);
  if (kena && Date.now() - kena.time < META_TTL_MS) return kena.meta;
  try {
    const meta = await sock.groupMetadata(jid);
    metaCache.set(jid, { meta, time: Date.now() });
    if (metaCache.size > 200) metaCache.delete(metaCache.keys().next().value);
    return meta;
  } catch (_) {
    return kena?.meta || null;
  }
}
function invalidasiMetadataGrup(jid) {
  if (jid) metaCache.delete(jid);
}

function sameUser(p, sender) {
  if (!p || !sender) return false;
  return [p.id, p.jid, p.lid, p.phoneNumber].some((v) => v && v === sender);
}

const DEFAULT_BADWORDS = 'anjing, babi, bangsat, kontol, memek, tolol, goblok';

// Semua fitur panel default OFF untuk grup baru — admin menyalakan manual via .penel.
const FITUR_PANEL = [
  'anti_link', 'anti_channel', 'anti_forward', 'anti_virtex', 'anti_spam', 'anti_toxic',
  'anti_sticker', 'anti_media', 'anti_mention', 'anti_telp', 'anti_emoji',
  'kick_link', 'kick_channel', 'kick_forward', 'kick_virtex', 'kick_spam', 'kick_toxic',
  'kick_sticker', 'kick_media', 'kick_mention', 'kick_telp', 'kick_emoji',
  'anti_delete', 'auto_approve'
];

const PETA_PANEL = {
  antilink: 'anti_link', antichannel: 'anti_channel', antiforward: 'anti_forward',
  antivirtex: 'anti_virtex', antispam: 'anti_spam', antitoxic: 'anti_toxic',
  antisticker: 'anti_sticker', antimedia: 'anti_media',
  antimention: 'anti_mention', antitelepon: 'anti_telp', antitelp: 'anti_telp', antinomor: 'anti_telp',
  antiemoji: 'anti_emoji', antiemote: 'anti_emoji',
  kicklink: 'kick_link', kickchannel: 'kick_channel', kickforward: 'kick_forward',
  kickvirtex: 'kick_virtex', kickspam: 'kick_spam', kicktoxic: 'kick_toxic',
  kicksticker: 'kick_sticker', kickmedia: 'kick_media', kickmention: 'kick_mention',
  kicktelepon: 'kick_telp', kicktelp: 'kick_telp', kicknomor: 'kick_telp',
  kickemoji: 'kick_emoji', kickemote: 'kick_emoji',
  autoapprove: 'auto_approve', autoterima: 'auto_approve', terimaotomatis: 'auto_approve', autoaccept: 'auto_approve',
  antidelete: 'anti_delete'
};

function ambilJidRequest(attrs) {
  if (!attrs || typeof attrs !== 'object') return null;
  for (const k of ['jid', 'participant', 'lid', 'pn', 'phoneNumber', 'phone_number']) {
    if (typeof attrs[k] === 'string' && attrs[k].includes('@')) return attrs[k];
  }
  const nilai = Object.values(attrs).find((v) => typeof v === 'string' && v.includes('@'));
  return nilai || null;
}

async function daftarRequest(sock, jid) {
  if (typeof sock.groupRequestParticipantsList !== 'function') throw new Error('API groupRequestParticipantsList tidak tersedia di Baileys versi ini');
  const list = await sock.groupRequestParticipantsList(jid);
  return (Array.isArray(list) ? list : []).map(ambilJidRequest).filter(Boolean);
}

async function aksiRequests(sock, jid, targets, aksi) {
  if (typeof sock.groupRequestParticipantsUpdate !== 'function') throw new Error('API groupRequestParticipantsUpdate tidak tersedia di Baileys versi ini');
  return sock.groupRequestParticipantsUpdate(jid, targets, aksi);
}

function teksPanel(st, subject) {
  const s = (v) => (v ? 'ON' : 'OFF');
  const baris = (nama, field) => '• ' + nama + ' [' + s(st[field]) + ']';
  return [
    '*🤖 PANEL ADMIN — ' + subject + '*',
    'Bot per-grup: ' + (st.is_allowed ? 'AKTIF' : 'NONAKTIF (atur di terminal menu 3)') + ' | Batas warn: ' + st.max_warns + 'x',
    'Semua fitur default OFF — nyalakan manual dengan perintah di bawah.',
    '',
    '*🛡️ ANTI PELANGGARAN (hapus pesan + warn)*',
    baris('antilink', 'anti_link'),
    baris('antichannel', 'anti_channel'),
    baris('antiforward', 'anti_forward'),
    baris('antivirtex', 'anti_virtex'),
    baris('antispam', 'anti_spam'),
    baris('antitoxic (badwords)', 'anti_toxic'),
    baris('antisticker', 'anti_sticker'),
    baris('antimedia (foto/video/dokumen)', 'anti_media'),
    baris('antimention (tag massal)', 'anti_mention'),
    baris('antitelepon (nomor HP)', 'anti_telp'),
    baris('antiemoji (emoji >10)', 'anti_emoji'),
    '',
    '*🚫 KICK LANGSUNG (keluarkan tanpa warn)*',
    baris('kicklink', 'kick_link'),
    baris('kickchannel', 'kick_channel'),
    baris('kickforward', 'kick_forward'),
    baris('kickvirtex', 'kick_virtex'),
    baris('kickspam', 'kick_spam'),
    baris('kicktoxic', 'kick_toxic'),
    baris('kicksticker', 'kick_sticker'),
    baris('kickmedia', 'kick_media'),
    baris('kickmention', 'kick_mention'),
    baris('kicktelepon', 'kick_telp'),
    baris('kickemoji', 'kick_emoji'),
    '',
    '*⚙️ LAINNYA*',
    baris('antidelete (tampilkan pesan terhapus)', 'anti_delete'),
    '• welcome [' + s(st.welcome_msg || st.leave_msg) + ']' + (st.welcome_msg ? ' (teks: ' + st.welcome_msg.slice(0, 40) + ')' : ''),
    baris('autoapprove (auto terima permintaan gabung)', 'auto_approve'),
    '',
    '*Cara mengubah:*',
    '• *.penel antilink on* / *.penel antilink off*',
    '• *.penel kicklink on* — langsung kick bila melanggar link',
    '• *.penel autoapprove on* / *off*',
    '• *.penel welcome on* / *off*',
    '• *.penel reset* — matikan semua fitur panel',
    '',
    '*Permintaan gabung (butuh mode Persetujuan Bergabung di WA):*',
    '• *.penel requests* — lihat daftar pending',
    '• *.penel approve* — setujui semua pending',
    '• *.penel approve @user* / *.penel reject @user*'
  ].join('\n');
}

// Penyimpanan sementara di memori untuk Anti-Delete & Anti-Spam
const cachePesan = new Map();
const trackerSpam = new Map();

const DEFAULTS_GRUP = {
  is_allowed: true,
  anti_link: false, anti_channel: false, anti_forward: false, anti_virtex: false,
  anti_spam: false, anti_delete: false, anti_toxic: false,
  anti_sticker: false, anti_media: false, anti_mention: false, anti_telp: false, anti_emoji: false,
  kick_link: false, kick_channel: false, kick_forward: false, kick_virtex: false,
  kick_spam: false, kick_toxic: false, kick_sticker: false, kick_media: false,
  kick_mention: false, kick_telp: false, kick_emoji: false,
  auto_approve: false,
  badwords: '', max_warns: 3, welcome_msg: '', leave_msg: ''
};

function getG(jid, name = 'Grup') {
  const c = loadG();
  let berubah = false;
  if (!c[jid]) {
    c[jid] = { group_jid: jid, group_name: name, ...DEFAULTS_GRUP, warnings: {} };
    berubah = true;
  } else {
    for (const [k, v] of Object.entries(DEFAULTS_GRUP)) {
      if (c[jid][k] === undefined) { c[jid][k] = v; berubah = true; }
    }
    if (!c[jid].warnings) { c[jid].warnings = {}; berubah = true; }
    if (name && c[jid].group_name !== name) { c[jid].group_name = name; berubah = true; }
  }
  if (berubah) saveG(c);
  return c[jid];
}

function updG(jid, u) {
  const c = loadG();
  c[jid] = { ...getG(jid), ...u };
  saveG(c);
  return c[jid];
}

const streamToBuf = streamKeBuffer;

// Perintah bot yang dikecualikan dari moderasi & tidak perlu masuk cache anti-delete.
const RE_PERINTAH_BOT = /^(!|\.)(s|a|sa|stiker|sticker|ping|wiki|cuaca|hitung|kalkulator|qr|ip|ipinfo|sysinfo|jarvis|joke|menu|help|bantuan|rvo|readviewonce|penel|panel|spam|stopspam|waktu|time|jam|fakta|quote|kutipan|base64|unbase64|decode64|translate|tr|konversi|convert)(?=\s|$)/i;

function labelMediaPesan(mc) {
  if (mc.stickerMessage) return '[Stiker]';
  if (mc.imageMessage) return txtDariMedia(mc.imageMessage.caption, '[Foto]');
  if (mc.videoMessage) return txtDariMedia(mc.videoMessage.caption, '[Video]');
  if (mc.documentMessage) return txtDariMedia(mc.documentMessage.caption, '[Dokumen: ' + (mc.documentMessage.fileName || 'file') + ']');
  if (mc.audioMessage) return '[Audio' + (mc.audioMessage.ptt ? ' (voice note)' : '') + ']';
  return '';
}
function txtDariMedia(caption, label) {
  const c = (caption || '').trim();
  return c ? label + ' ' + c : label;
}

// =========================================================================
// HANDLER ANTI-DELETE (MENAMPILKAN KEMBALI PESAN YANG DIHAPUS DI GRUP)
// =========================================================================
async function prosesPesanDihapus(sock, updates) {
  for (const item of updates) {
    const jid = item.key?.remoteJid;
    if (!jid || !jid.endsWith('@g.us')) continue;
    const st = getG(jid);
    if (!st.is_allowed || !st.anti_delete) continue;

    // Deteksi event revoke/hapus pesan oleh pengirim
    if (item.update?.message === null || item.update?.messageStubType === 1) {
      const cacheKey = jid + ':' + item.key.id;
      const saved = cachePesan.get(cacheKey);
      if (saved && saved.jid === jid && saved.text && saved.sender) {
        const tag = saved.sender.split('@')[0];
        const isi = saved.text.length > 1500 ? saved.text.slice(0, 1500) + '…' : saved.text;
        await sock.sendMessage(jid, {
          text: '👁️ *ANTI-DELETE TERDETEKSI*\n• Pengirim : @' + tag + '\n• Isi Pesan : ' + isi,
          mentions: [saved.sender]
        }).catch(() => {});
        cachePesan.delete(cacheKey);
      }
    }
  }
}

async function prosesGrup(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  if (!jid || !jid.endsWith('@g.us') || msg.key.fromMe) return false;
  const sender = msg.key.participant || msg.participant;
  if (!sender) return false;
  const meta = await ambilMetadataGrup(sock, jid);
  if (!meta) return false;

  const st = getG(jid, meta.subject || jid);
  if (!(Number.isFinite(st.max_warns) && st.max_warns > 0)) st.max_warns = 3;

  const part = meta.participants.find(p => sameUser(p, sender));
  const isAdm = part?.admin === 'admin' || part?.admin === 'superadmin';
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();

  // Simpan teks/media ke cache untuk fitur Anti-Delete (perintah bot dilewati).
  // Media hanya dicatat label+caption-nya — isi berkasnya tidak disimpan di memori.
  if (msg.key?.id && !RE_PERINTAH_BOT.test(txt)) {
    const isiCache = txt || labelMediaPesan(mc);
    if (isiCache) {
      if (cachePesan.size > 300) {
        const kedaluwarsa = Date.now() - 30 * 60 * 1000;
        for (const [k, v] of cachePesan) { if (v.time < kedaluwarsa) cachePesan.delete(k); }
        while (cachePesan.size > 300) cachePesan.delete(cachePesan.keys().next().value);
      }
      cachePesan.set(jid + ':' + msg.key.id, { jid, sender, text: isiCache, time: Date.now() });
    }
  }

    if (/^[.!\/](menu|help|bantuan)$/i.test(txt)) {
    const daftarMenu = [
      "*🤖 DAFTAR PERINTAH WA-BOT ALL-IN-ONE*",
      "",
      "*🛡️ MANAJEMEN GRUP (Admin Grup)*",
      "• *.antilink on/off* — Blokir tautan/link",
      "• *.antichannel on/off* — Blokir link saluran WA",
      "• *.antitoxic on/off* — Filter kata kasar",
      "• *.antispam on/off* — Cegah spam pesan beruntun",
      "• *.antiforward on/off* — Blokir pesan terusan",
      "• *.antivirtex on/off* — Cegah pesan panjang/bug",
      "• *.antidelete on/off* — Lihat pesan yang dihapus",
      "• *.welcome on/off* — Pesan sambutan masuk/keluar",
      "• *.setwelcome <teks>* — Ubah teks welcome ({user}, {group})",
      "• *.setleave <teks>* — Ubah teks leave ({user}, {group})",
      "• *.setwarn <angka>* — Atur batas warn sebelum kick",
      "• *.addbadword <kata>* — Tambah kata terlarang",
      "• *.delbadword <kata>* — Hapus kata terlarang",
      "• *.warn @user* / *.resetwarn @user* — Beri/reset warn",
      "• *.cekwarn @user* / *.listwarn* — Lihat warn anggota",
      "• *.stopspam* — Hentikan spam grup yang sedang berjalan",
      "• *.tagall <pesan>* — Tag semua anggota grup",
      "• *.hidetag <pesan>* — Tag tersembunyi semua anggota",
      "• *.group open/close* — Buka atau tutup grup",
      "• *.gcname <nama>* / *.gcdesk <teks>* — Ubah nama/deskripsi",
      "• *.add 628xxx* / *.kick @user* — Tambah/keluarkan anggota",
      "• *.promote @user* / *.demote @user* — Atur admin grup",
      "• *.linkgc* / *.resetlink* — Ambil/reset link undangan",
      "• *.ownergc* — Cek pembuat asli grup",
      "• *.vote Judul | Opsi1 | Opsi2* — Buat polling grup",
      "• *.infogrup* — Cek status pengaturan grup",
      "• *.penel* — Panel admin: semua fitur, auto-kick per aturan, auto terima gabung",
      "• *.leave* — Keluarkan bot dari grup",
      "",
      "*🎨 STIKER & MEDIA (Semua Anggota)*",
      "• *.rvo* — Buka foto/video sekali lihat (ViewOnce)",
      "• *!s* (alias *.s*, *!stiker*) — Ubah foto/GIF menjadi stiker",
      "• *!a* (alias *.a*) — Ubah video/GIF (5–60dtk, maks 1 menit) menjadi stiker animasi; voice note menyusul bila ada audio",
      "",
      "*🧠 J.A.R.V.I.S & UTILITAS*",
      "• *!sysinfo* / *!ip* — Cek status server & IP publik",
      "• *!ping* — Cek kecepatan respon bot",
      "• *!wiki <topik>* — Cari ringkasan Wikipedia",
      "• *!cuaca <kota>* — Cek prakiraan cuaca",
      "• *!hitung <rumus>* — Kalkulator cepat (sqrt/abs/dll)",
      "• *!qr <teks/link>* — Buat gambar QR Code",
      "• *!joke* — Lelucon acak",
      "• *!waktu* — Waktu WIB/WITA/WIT sekarang",
      "• *!tr <kode> <teks>* — Terjemahkan (contoh: !tr en halo)",
      "• *!konversi 10 km m* — Konversi satuan/suhu",
      "• *!base64 <teks>* / *!unbase64 <kode>* — Encode/decode Base64",
      "• *!ipinfo [ip/domain]* — Info ISP/kota/negara IP",
      "• *!fakta* / *!quote* — Fakta acak & quote inspiratif",
      "",
      "*👨‍💻 Pembuat: Husein761*",
      "• Instagram: https://www.instagram.com/hsnn.2014/"
    ].join("\n");
    await sock.sendMessage(jid, { text: daftarMenu }, { quoted: msg });
    return true;
  }

// =====================================================================
  // FITUR ANTI-VIEWONCE (.rvo / !rvo) - BUKA FOTO/VIDEO SEKALI LIHAT
  // =====================================================================
  if (/^[.!\/](rvo|readviewonce)$/i.test(txt)) {
    const quoted = mc.extendedTextMessage?.contextInfo?.quotedMessage;
    const voMsg = quoted?.viewOnceMessageV2?.message || quoted?.viewOnceMessage?.message || quoted?.viewOnceMessageV2Extension?.message || quoted;

    try {
      if (voMsg?.imageMessage) {
        const buf = await streamToBuf(await downloadContentFromMessage(voMsg.imageMessage, 'image'));
        await sock.sendMessage(jid, { image: buf, caption: '🔓 *Anti-ViewOnce:* ' + (voMsg.imageMessage.caption || '') }, { quoted: msg });
        return true;
      }
      if (voMsg?.videoMessage) {
        const buf = await streamToBuf(await downloadContentFromMessage(voMsg.videoMessage, 'video'));
        await sock.sendMessage(jid, { video: buf, caption: '🔓 *Anti-ViewOnce:* ' + (voMsg.videoMessage.caption || '') }, { quoted: msg });
        return true;
      }
    } catch (e) {
      log('[OPSI 3] Gagal membuka ViewOnce: ' + e.message);
      await sock.sendMessage(jid, { text: '❌ Gagal membuka pesan ViewOnce tersebut. Coba balas pesan ViewOnce yang masih ada.' }, { quoted: msg }).catch(() => {});
      return true;
    }
    await sock.sendMessage(jid, { text: 'Balas pesan foto/video sekali lihat (ViewOnce) dengan perintah *.rvo*' }, { quoted: msg });
    return true;
  }

  // =====================================================================
  // PANEL ADMIN (.penel / .panel) — boleh dibuka walau grup nonaktif di
  // terminal, supaya admin bisa menyalakan/mematikan fitur dari chat.
  // =====================================================================
  if (/^[.!\/](penel|panel)(\s|$)/i.test(txt)) {
    if (!isAdm) {
      await sock.sendMessage(jid, { text: '⛔ Panel admin hanya untuk admin grup.' }, { quoted: msg }).catch(() => {});
      return true;
    }
    const tokenPanel = txt.slice(1).split(/\s+/).slice(1).filter(Boolean);
    const subPanel = (tokenPanel[0] || '').toLowerCase();
    const targetPanel = (mc.extendedTextMessage?.contextInfo?.mentionedJid || [])[0] || mc.extendedTextMessage?.contextInfo?.participant || null;
    const kirimPanel = (teks, mentions) => sock.sendMessage(jid, mentions ? { text: teks, mentions } : { text: teks }, { quoted: msg }).catch(() => {});
    try {
      if (!tokenPanel.length) {
        await sock.sendMessage(jid, { text: teksPanel(getG(jid, meta.subject || jid), meta.subject || jid) }, { quoted: msg });
        return true;
      }
      if (subPanel === 'reset') {
        const u = {};
        for (const f of FITUR_PANEL) u[f] = false;
        u.welcome_msg = '';
        u.leave_msg = '';
        updG(jid, u);
        log('[OPSI 3] Panel direset (semua fitur OFF) di ' + jid);
        await kirimPanel('✅ Semua fitur panel dimatikan. Ketik *.penel* untuk melihat status.');
        return true;
      }
      if (['requests', 'request', 'pending', 'daftar'].includes(subPanel)) {
        const targets = await daftarRequest(sock, jid);
        if (!targets.length) { await kirimPanel('ℹ️ Tidak ada permintaan gabung yang pending.'); return true; }
        const teksReq = '📥 *Permintaan gabung pending (' + targets.length + '):*\n' + targets.map((t, i) => (i + 1) + '. @' + t.split('@')[0]).join('\n') + '\n\nSetujui: *.penel approve* (semua) atau *.penel approve @user*';
        await kirimPanel(teksReq, targets);
        return true;
      }
      if (['approve', 'terima'].includes(subPanel)) {
        const targets = targetPanel ? [targetPanel] : await daftarRequest(sock, jid);
        if (!targets.length) { await kirimPanel('ℹ️ Tidak ada permintaan gabung yang pending.'); return true; }
        await aksiRequests(sock, jid, targets, 'approve');
        log('[OPSI 3] Panel approve ' + targets.length + ' permintaan gabung di ' + jid);
        await kirimPanel('✅ ' + targets.length + ' permintaan gabung disetujui.', targets);
        return true;
      }
      if (['reject', 'tolak'].includes(subPanel)) {
        if (!targetPanel) { await kirimPanel('Format: *.penel reject @user* (tag/balas pesan user yang ditolak)'); return true; }
        await aksiRequests(sock, jid, [targetPanel], 'reject');
        await kirimPanel('✅ Permintaan gabung @' + targetPanel.split('@')[0] + ' ditolak.', [targetPanel]);
        return true;
      }
      const namaPanel = subPanel.replace(/[_-]/g, '');
      const onOff = (tokenPanel[1] || '').toLowerCase();
      if (namaPanel === 'welcome') {
        if (!['on', 'off'].includes(onOff)) { await kirimPanel('Format: *.penel welcome on* atau *.penel welcome off*'); return true; }
        if (onOff === 'on') updG(jid, { welcome_msg: 'Selamat datang @{user} di {group}!', leave_msg: 'Sampai jumpa @{user}.' });
        else updG(jid, { welcome_msg: '', leave_msg: '' });
        await kirimPanel('✅ Fitur *welcome*: ' + (onOff === 'on' ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'));
        return true;
      }
      const fieldPanel = PETA_PANEL[namaPanel];
      if (!fieldPanel) {
        await kirimPanel('❌ Fitur *' + tokenPanel[0] + '* tidak dikenal. Ketik *.penel* untuk daftar fitur, lalu contoh: *.penel antilink on*');
        return true;
      }
      if (!['on', 'off'].includes(onOff)) {
        await kirimPanel('Format: *.penel ' + tokenPanel[0] + ' on* atau *.penel ' + tokenPanel[0] + ' off*');
        return true;
      }
      const statusOn = onOff === 'on';
      const uPanel = { [fieldPanel]: statusOn };
      if (statusOn && (fieldPanel === 'anti_toxic' || fieldPanel === 'kick_toxic') && !st.badwords) uPanel.badwords = DEFAULT_BADWORDS;
      updG(jid, uPanel);
      log('[OPSI 3] Panel ' + namaPanel + ' -> ' + (statusOn ? 'ON' : 'OFF') + ' di ' + jid);
      let catatan = '';
      if (fieldPanel === 'auto_approve' && statusOn) {
        try {
          if (typeof sock.groupJoinApprovalMode === 'function') await sock.groupJoinApprovalMode(jid, 'on');
          else catatan = '\n⚠️ API mode persetujuan tidak tersedia — aktifkan "Persetujuan bergabung" manual di Pengaturan Grup WhatsApp.';
        } catch (e) {
          catatan = '\n⚠️ Gagal menyalakan mode Persetujuan Bergabung di WhatsApp (' + e.message + ') — aktifkan manual di Pengaturan Grup, atau orang akan langsung masuk lewat link tanpa perlu approval.';
        }
      }
      await kirimPanel('✅ Fitur *' + namaPanel + '*: ' + (statusOn ? 'AKTIF (ON)' : 'NONAKTIF (OFF)') + catatan);
      return true;
    } catch (e) {
      log('[OPSI 3] Gagal panel: ' + e.message);
      await kirimPanel('❌ Gagal menjalankan panel: ' + e.message);
      return true;
    }
  }

  // Grup nonaktif: moderasi & perintah admin lain mati, tapi tool lain (!s/!a/Jarvis/.spam)
  // tetap boleh jalan lewat handler berikutnya di terminal.js.
  if (!st.is_allowed) return false;

  // =====================================================================
  // PERINTAH MANAJEMEN GRUP (KHUSUS ADMIN GRUP - SUPPORT . DAN !)
  // =====================================================================
  if (isAdm && /^[!./]/.test(txt)) {
    const args = txt.slice(1).split(/\s+/);
    const cmd = args[0].toLowerCase();
    const prm = args.slice(1).join(' ');
    const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quotedSender = mc.extendedTextMessage?.contextInfo?.participant;
    const targetUser = mentioned[0] || quotedSender;

    // 1. Toggle Keamanan Otomatis (Anti-Link, Anti-Channel, Anti-Toxic, Anti-Spam, Anti-Delete, Welcome)
    const toggleMap = {
      antilink: 'anti_link',
      antichannel: 'anti_channel',
      antiforward: 'anti_forward',
      antivirtex: 'anti_virtex',
      antispam: 'anti_spam',
      antidelete: 'anti_delete',
      antitoxic: 'anti_toxic',
      antisticker: 'anti_sticker',
      antimedia: 'anti_media',
      antimention: 'anti_mention',
      antitelepon: 'anti_telp',
      antitelp: 'anti_telp',
      antiemoji: 'anti_emoji',
      kicklink: 'kick_link',
      kickchannel: 'kick_channel',
      kickforward: 'kick_forward',
      kickvirtex: 'kick_virtex',
      kickspam: 'kick_spam',
      kicktoxic: 'kick_toxic',
      kicksticker: 'kick_sticker',
      kickmedia: 'kick_media',
      kickmention: 'kick_mention',
      kicktelepon: 'kick_telp',
      kicktelp: 'kick_telp',
      kickemoji: 'kick_emoji'
    };

    if (toggleMap[cmd]) {
      if (!['on', 'off'].includes(prm.toLowerCase())) {
        await sock.sendMessage(jid, { text: 'Format: *.' + cmd + ' on* atau *.' + cmd + ' off*' }, { quoted: msg });
        return true;
      }
      const statusOn = prm.toLowerCase() === 'on';
      if (cmd === 'antitoxic' || cmd === 'kicktoxic') {
        const u = { [toggleMap[cmd]]: statusOn };
        if (statusOn && !st.badwords) u.badwords = DEFAULT_BADWORDS;
        updG(jid, u);
      } else {
        updG(jid, { [toggleMap[cmd]]: statusOn });
      }
      await sock.sendMessage(jid, { text: '✅ Fitur *' + cmd.toUpperCase() + '*: ' + (statusOn ? 'AKTIF (ON)' : 'NONAKTIF (OFF)') });
      return true;
    }

    if (cmd === 'welcome') {
      if (prm.toLowerCase() === 'off') {
        updG(jid, { welcome_msg: '', leave_msg: '' });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message dimatikan.' });
      } else if (prm.toLowerCase() === 'on') {
        updG(jid, { welcome_msg: 'Selamat datang @{user} di {group}!', leave_msg: 'Sampai jumpa @{user}.' });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message diaktifkan.' });
      } else {
        await sock.sendMessage(jid, { text: 'Gunakan *.welcome on* / *.welcome off* atau *.setwelcome <teks>*' });
      }
      return true;
    }

    // 2. Pengaturan Warn, Badwords, Welcome & Leave Custom
    if (cmd === 'setwarn') {
      const n = parseInt(prm, 10);
      if (!Number.isFinite(n) || n < 1 || n > 100) {
        await sock.sendMessage(jid, { text: 'Format: *.setwarn <angka 1-100>*' });
        return true;
      }
      updG(jid, { max_warns: n });
      await sock.sendMessage(jid, { text: '✅ Batas warn diatur ke *' + n + 'x*' });
      return true;
    }
    if (cmd === 'addbadword' && prm) {
      const l = st.badwords ? st.badwords.split(',').map(s => s.trim()).filter(Boolean) : [];
      if (!l.includes(prm.toLowerCase())) l.push(prm.toLowerCase());
      updG(jid, { badwords: l.join(', '), anti_toxic: true });
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* ditambahkan ke filter.' });
      return true;
    }
    if (cmd === 'delbadword' && prm) {
      const l = (st.badwords || '').split(',').map(s => s.trim()).filter(k => k && k !== prm.toLowerCase());
      updG(jid, { badwords: l.join(', ') });
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* dihapus dari filter.' });
      return true;
    }
    if (cmd === 'setwelcome') { updG(jid, { welcome_msg: prm }); await sock.sendMessage(jid, { text: '✅ Welcome message disimpan.' }); return true; }
    if (cmd === 'setleave') { updG(jid, { leave_msg: prm }); await sock.sendMessage(jid, { text: '✅ Leave message disimpan.' }); return true; }

    // 3. Tag All (.tagall) & Hidetag (.hidetag)
    const semuaMember = () => [...new Set(meta.participants.map(p => p.id || p.phoneNumber).filter(Boolean))];
    if (cmd === 'tagall') {
      const allMembers = semuaMember();
      let teks = '📢 *TAG ALL ANGGOTA GRUP*\n';
      if (prm) teks += 'Pesan: ' + prm + '\n\n';
      allMembers.forEach((idMember, idx) => {
        teks += (idx + 1) + '. @' + idMember.split('@')[0] + '\n';
      });
      await sock.sendMessage(jid, { text: teks, mentions: allMembers });
      return true;
    }

    if (cmd === 'hidetag' || cmd === 'h') {
      const allMembers = semuaMember();
      const pesanTag = prm || '📢 Perhatian untuk seluruh anggota grup!';
      await sock.sendMessage(jid, { text: pesanTag, mentions: allMembers });
      return true;
    }

    // 4. Buka / Tutup Grup (.group open/close atau .grup open/close)
    if (cmd === 'grup' || cmd === 'group') {
      try {
        if (prm.toLowerCase() === 'open' || prm.toLowerCase() === 'buka') {
          await sock.groupSettingUpdate(jid, 'not_announcement');
          await sock.sendMessage(jid, { text: '🔓 *Grup Dibuka!* Semua anggota sekarang dapat mengirim pesan.' });
        } else if (prm.toLowerCase() === 'close' || prm.toLowerCase() === 'tutup') {
          await sock.groupSettingUpdate(jid, 'announcement');
          await sock.sendMessage(jid, { text: '🔒 *Grup Ditutup!* Hanya admin yang dapat mengirim pesan.' });
        } else {
          await sock.sendMessage(jid, { text: 'Gunakan: *.group open* atau *.group close*' });
        }
      } catch (e) {
        await sock.sendMessage(jid, { text: '❌ Gagal mengubah pengaturan grup: ' + e.message }).catch(() => {});
      }
      return true;
    }

    // 5. Ubah Nama & Deskripsi Grup
    if (cmd === 'gcname' || cmd === 'setname') {
      if (!prm) return true;
      try {
        await sock.groupUpdateSubject(jid, prm);
      } catch (e) {
        await sock.sendMessage(jid, { text: '❌ Gagal mengubah nama grup: ' + e.message }).catch(() => {});
        return true;
      }
      updG(jid, { group_name: prm });
      await sock.sendMessage(jid, { text: '✅ Nama grup diubah menjadi: *' + prm + '*' });
      return true;
    }
    if (cmd === 'gcdesk' || cmd === 'setdesc') {
      if (!prm) return true;
      try {
        await sock.groupUpdateDescription(jid, prm);
      } catch (e) {
        await sock.sendMessage(jid, { text: '❌ Gagal mengubah deskripsi grup: ' + e.message }).catch(() => {});
        return true;
      }
      await sock.sendMessage(jid, { text: '✅ Deskripsi grup berhasil diperbarui.' });
      return true;
    }
// 6. Kontrol Anggota (.add, .kick, .promote, .demote)
const aksiMember = async (target, aksi, labelSukses) => {
  try {
    await sock.groupParticipantsUpdate(jid, [target], aksi);
  } catch (e) {
    await sock.sendMessage(jid, { text: '❌ Gagal ' + aksi + ' @' + target.split('@')[0] + ': ' + e.message }).catch(() => {});
    return true;
  }
  await sock.sendMessage(jid, { text: labelSukses.replace('{user}', target.split('@')[0]), mentions: [target] }).catch(() => {});
  return true;
};
if (cmd === 'add' && prm) {
const digits = prm.replace(/[^0-9]/g, '');
if (!/^\d{9,15}$/.test(digits)) {
await sock.sendMessage(jid, { text: 'Format: *.add 628xxx* — nomor tidak valid.' });
return true;
}
const nomor = digits + '@s.whatsapp.net';
return aksiMember(nomor, 'add', '✅ Mengundang @{user} ke grup.');
}
if (cmd === 'kick' && targetUser) return aksiMember(targetUser, 'remove', '👢 @{user} dikeluarkan dari grup.');
if (cmd === 'promote' && targetUser) return aksiMember(targetUser, 'promote', '👑 @{user} sekarang menjadi Admin Grup.');
if (cmd === 'demote' && targetUser) return aksiMember(targetUser, 'demote', '⬇️ Jabatan admin @{user} dicabut.');
// 7. Warn Manual & Reset Warn
if (cmd === 'warn' && targetUser) {
const c = loadG();
if (!c[jid].warnings) c[jid].warnings = {};
const w = (c[jid].warnings[targetUser] || 0) + 1;
c[jid].warnings[targetUser] = w;
saveG(c);
if (w >= st.max_warns) {
await sock.sendMessage(jid, { text: '🚫 @' + targetUser.split('@')[0] + ' mencapai batas warn (' + w + '/' + st.max_warns + ') dan dikeluarkan.', mentions: [targetUser] });
await sock.groupParticipantsUpdate(jid, [targetUser], 'remove').catch(() => {});
delete c[jid].warnings[targetUser];
saveG(c);
} else {
await sock.sendMessage(jid, { text: '⚠️ Peringatan (' + w + '/' + st.max_warns + ') untuk @' + targetUser.split('@')[0] + '.', mentions: [targetUser] });
}
return true;
}
if (cmd === 'resetwarn' && targetUser) {
const c = loadG();
if (c[jid]?.warnings) delete c[jid].warnings[targetUser];
saveG(c);
await sock.sendMessage(jid, { text: '✅ Peringatan @' + targetUser.split('@')[0] + ' direset ke 0.', mentions: [targetUser] });
return true;
}
if (cmd === 'cekwarn' || cmd === 'warncheck') {
if (!targetUser) {
await sock.sendMessage(jid, { text: 'Format: *.cekwarn @user*' });
return true;
}
const wUser = (st.warnings || {})[targetUser] || 0;
await sock.sendMessage(jid, { text: '⚠️ @' + targetUser.split('@')[0] + ' punya *' + wUser + '/' + st.max_warns + '* warn.', mentions: [targetUser] });
return true;
}
if (cmd === 'listwarn' || cmd === 'topwarn' || cmd === 'warnlist') {
const terwarn = Object.entries(st.warnings || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 20);
if (!terwarn.length) {
await sock.sendMessage(jid, { text: '✅ Tidak ada anggota yang punya warn saat ini.' });
return true;
}
const teksWarn = '⚠️ *ANGGOTA DENGAN WARN (maks ' + st.max_warns + 'x):*\n' + terwarn.map(([u, v], i) => (i + 1) + '. @' + u.split('@')[0] + ' — ' + v + 'x').join('\n');
await sock.sendMessage(jid, { text: teksWarn, mentions: terwarn.map(([u]) => u) });
return true;
}
// 8. Link Grup, Reset Link, Owner Grup, Leave & Vote
if (cmd === 'linkgc' || cmd === 'linkgrup') {
const code = await sock.groupInviteCode(jid).catch(() => null);
if (code) await sock.sendMessage(jid, { text: '🔗 Link Grup ' + meta.subject + ':\nhttps://chat.whatsapp.com/' + code });
return true;
}
if (cmd === 'resetlink') {
await sock.groupRevokeInvite(jid).catch(() => {});
await sock.sendMessage(jid, { text: '🔄 Link undangan grup berhasil direset.' });
return true;
}
if (cmd === 'ownergc') {
const owner = meta.owner || meta.participants.find(p => p.admin === 'superadmin')?.id;
if (owner) await sock.sendMessage(jid, { text: '👑 Pembuat/Owner grup ini adalah @' + owner.split('@')[0], mentions: [owner] });
return true;
}
if (cmd === 'leave') {
await sock.sendMessage(jid, { text: '👋 Bot keluar dari grup. Sampai jumpa!' });
await sock.groupLeave(jid).catch(() => {});
return true;
}
if (cmd === 'vote' || cmd === 'poll') {
const bagian = prm.split('|').map(s => s.trim()).filter(Boolean);
if (bagian.length < 3) {
await sock.sendMessage(jid, { text: 'Format polling: .vote Pertanyaan | Pilihan 1 | Pilihan 2' });
return true;
}
await sock.sendMessage(jid, {
poll: { name: bagian[0], values: bagian.slice(1), selectableCount: 1 }
});
return true;
}
// 9. Info Pengaturan Grup
if (cmd === 'infogrup') {
const info = [
'⚙️ PENGATURAN GRUP: ' + meta.subject + '',
'• Total Anggota : ' + meta.participants.length,
'• Anti-Link     : ' + (st.anti_link ? 'ON' : 'OFF'),
'• Anti-Channel  : ' + (st.anti_channel ? 'ON' : 'OFF'),
'• Anti-Forward  : ' + (st.anti_forward ? 'ON' : 'OFF'),
'• Anti-Virtex   : ' + (st.anti_virtex ? 'ON' : 'OFF'),
'• Anti-Spam     : ' + (st.anti_spam ? 'ON' : 'OFF'),
'• Anti-Delete   : ' + (st.anti_delete ? 'ON' : 'OFF'),
'• Anti-Toxic    : ' + (st.anti_toxic ? 'ON' : 'OFF'),
'• Anti-Sticker  : ' + (st.anti_sticker ? 'ON' : 'OFF'),
'• Anti-Media    : ' + (st.anti_media ? 'ON' : 'OFF'),
'• Anti-Mention  : ' + (st.anti_mention ? 'ON' : 'OFF'),
'• Anti-Telp     : ' + (st.anti_telp ? 'ON' : 'OFF'),
'• Anti-Emoji    : ' + (st.anti_emoji ? 'ON' : 'OFF'),
'• Kick Langsung : ' + ([['kick_link','link'],['kick_channel','channel'],['kick_forward','forward'],['kick_virtex','virtex'],['kick_spam','spam'],['kick_toxic','toxic'],['kick_sticker','sticker'],['kick_media','media'],['kick_mention','mention'],['kick_telp','telepon'],['kick_emoji','emoji']].filter(([f]) => st[f]).map(([, n]) => n).join(', ') || '-'),
'• Auto-Terima   : ' + (st.auto_approve ? 'ON' : 'OFF'),
'• Batas Warn    : ' + st.max_warns + 'x',
'• Badwords      : ' + (st.badwords || '-'),
'• Welcome Msg   : ' + (st.welcome_msg || '-'),
'• Leave Msg     : ' + (st.leave_msg || '-')
].join('\n');
await sock.sendMessage(jid, { text: info });
return true;
}
return false;
}
if (isAdm) return false;
// =====================================================================
// MODERASI OTOMATIS UNTUK ANGGOTA NON-ADMIN
// =====================================================================
const ctx = mc.extendedTextMessage?.contextInfo || mc.imageMessage?.contextInfo || mc.videoMessage?.contextInfo || mc.documentMessage?.contextInfo || {};
// Pesan perintah bot (!s/!a/!wiki/.menu/.penel/...) jangan sampai kena moderasi.
if (RE_PERINTAH_BOT.test(txt)) return false;
let pel = null;
let fieldKick = null;
const kena = (label, field) => { pel = label; fieldKick = field; };
// Cek Anti-Spam (lebih dari 5 pesan dalam 6 detik)
if (st.anti_spam || st.kick_spam) {
const keySpam = jid + ':' + sender;
const now = Date.now();
const rec = trackerSpam.get(keySpam) || { count: 0, start: now };
if (now - rec.start < 6000) {
rec.count += 1;
} else {
rec.count = 1;
rec.start = now;
}
trackerSpam.set(keySpam, rec);
if (trackerSpam.size > 300) {
const now2 = Date.now();
for (const [k, v] of trackerSpam) { if (now2 - v.start > 6000) trackerSpam.delete(k); }
}
if (rec.count > 5) {
kena('Spam pesan beruntun', 'kick_spam');
// Reset hitungan agar pesan berikutnya tidak langsung kena warn beruntun.
rec.count = 0;
rec.start = now;
}
}
if (!pel && (st.anti_virtex || st.kick_virtex) && txt.length > 4000) kena('Virtex / Teks terlalu panjang', 'kick_virtex');
if (!pel && (st.anti_forward || st.kick_forward) && ctx.isForwarded) kena('Pesan Forward dilarang', 'kick_forward');
if (!pel && (st.anti_channel || st.kick_channel) && new RegExp('whatsapp\.com/channel/', 'i').test(txt)) kena('Promosi Saluran/Channel WhatsApp dilarang', 'kick_channel');
if (!pel && (st.anti_link || st.kick_link) && new RegExp('(https?://|www\.|chat\.whatsapp\.com/|wa\.me/)', 'i').test(txt)) kena('Link tanpa izin', 'kick_link');
if (!pel && (st.anti_toxic || st.kick_toxic) && st.badwords) {
// Word-boundary: hindari false-positive (mis. kata terlarang sebagai substring kata lain).
const bw = st.badwords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean).find(k => {
try { return new RegExp('(?<![\\w])' + escapeRegExp(k) + '(?![\\w])', 'i').test(txt); } catch (_) { return txt.toLowerCase().includes(k); }
});
if (bw) kena('Kata terlarang (' + bw + ')', 'kick_toxic');
}
if (!pel && (st.anti_sticker || st.kick_sticker) && mc.stickerMessage) kena('Kirim stiker', 'kick_sticker');
if (!pel && (st.anti_media || st.kick_media) && (mc.imageMessage || mc.videoMessage || mc.documentMessage)) kena('Kirim media (foto/video/dokumen)', 'kick_media');
if (!pel && (st.anti_mention || st.kick_mention) && (((ctx.mentionedJid || []).length >= 5) || /@all\b/i.test(txt))) kena('Mention/tag massal', 'kick_mention');
if (!pel && (st.anti_telp || st.kick_telp) && (/(?:\+?62|0)8\d{7,11}\b/.test(txt) || /\+[1-9]\d{9,14}\b/.test(txt))) kena('Membagikan nomor telepon', 'kick_telp');
if (!pel && (st.anti_emoji || st.kick_emoji)) {
const jmlEmoji = (txt.match(/\p{Extended_Pictographic}/gu) || []).length;
if (jmlEmoji > 10) kena('Spam emoji (' + jmlEmoji + ')', 'kick_emoji');
}
if (pel) {
await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
if (fieldKick && st[fieldKick]) {
log('[OPSI 3] AUTO-KICK ' + st.group_name + ': @' + sender.split('@')[0] + ' (' + pel + ')');
await sock.sendMessage(jid, { text: '🚫 @' + sender.split('@')[0] + ' dikeluarkan otomatis — melanggar aturan: ' + pel, mentions: [sender] }).catch(() => {});
await sock.groupParticipantsUpdate(jid, [sender], 'remove').catch(() => {});
const cKick = loadG();
if (cKick[jid]?.warnings) delete cKick[jid].warnings[sender];
if (cKick[jid]) saveG(cKick);
return true;
}
const c = loadG();
if (!c[jid].warnings) c[jid].warnings = {};
const w = (c[jid].warnings[sender] || 0) + 1;
c[jid].warnings[sender] = w;
saveG(c);
log('[OPSI 3] ' + st.group_name + ': @' + sender.split('@')[0] + ' (' + pel + ') [' + w + '/' + st.max_warns + ']');
if (w >= st.max_warns) {
await sock.groupParticipantsUpdate(jid, [sender], 'remove').catch(() => {});
delete c[jid].warnings[sender];
saveG(c);
} else {
await sock.sendMessage(jid, { text: '⚠️ WARN (' + w + '/' + st.max_warns + ') @' + sender.split('@')[0] + ': ' + pel, mentions: [sender] });
}
return true;
}
return false;
}
async function prosesPermintaanGabung(sock, evt, log = console.log) {
  const jid = evt?.id;
  if (!jid || !jid.endsWith('@g.us')) return;
  if (evt.action && evt.action !== 'created') return;
  const participant = evt.participant || evt.participantPn;
  if (!participant) return;
  const st = getG(jid);
  if (!st.is_allowed || !st.auto_approve) return;
  try {
    await aksiRequests(sock, jid, [participant], 'approve');
    log('[OPSI 3] Auto-approve permintaan gabung @' + participant.split('@')[0] + ' di ' + jid);
  } catch (e) {
    log('[OPSI 3] Auto-approve gagal untuk @' + participant.split('@')[0] + ' di ' + jid + ': ' + e.message);
  }
}

async function prosesMemberGrup(sock, { id, participants, action }) {
invalidasiMetadataGrup(id);
const st = getG(id);
if (!st.is_allowed) return;
const meta = await ambilMetadataGrup(sock, id);
const gn = meta?.subject || 'Grup';
for (const u of participants) {
const jidUser = typeof u === 'string' ? u : (u?.id || u?.jid || u?.lid || u?.phoneNumber || '');
if (!jidUser) continue;
const tag = jidUser.split('@')[0];
if (action === 'join_request') {
if (st.auto_approve) await aksiRequests(sock, id, [jidUser], 'approve').catch(() => {});
continue;
}
if (action === 'add' && st.welcome_msg) await sock.sendMessage(id, { text: st.welcome_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
if (action === 'remove' && st.leave_msg) await sock.sendMessage(id, { text: st.leave_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
}
}
module.exports = { loadG, getG, updG, saveG, prosesGrup, prosesMemberGrup, prosesPesanDihapus, prosesPermintaanGabung, ambilMetadataGrup, invalidasiMetadataGrup };
