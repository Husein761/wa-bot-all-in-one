const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, escapeRegExp, normalisasiNomor, tanggalYmdValid, normJid: normJidUtil } = require('./util');
const { bukaWrapper, teksPesan } = require('./opsi2_stiker');

// Template bawaan pesan Welcome & Leave. Placeholder yang didukung saat dikirim:
// {user} / @user -> tag @nomor (masuk mentions), {group} / [Nama Grup] -> nama grup.
const PESAN_WELCOME_BAWAAN = `╭── • 𝐖𝐄𝐋𝐂𝐎𝐌𝐄 & 𝐈𝐍𝐓𝐑𝐎 • ──╮
Halo @user, selamat datang di [Nama Grup]! 👋
⚠️ WAJIB INTRO SEBELUM NIMBRUNG! ⚠️
Biar nggak dianggap penyusup atau bot nyasar, silakan salin dan isi format perkenalan di bawah ini:
▸ Nama Panggilan :
▸ Umur :
▸ Domisili :
▸ Hobi / Kesibukan :
📌 Aturan Utama:
• Wajib mematuhi peraturan di deskripsi grup.
• No intro = Auto kick (batas waktu 1x24 jam).
Selamat bergabung dan selamat berbaur! 🔥
╰────────────────────────╯`;
const PESAN_LEAVE_BAWAAN = `╭── • 𝐌𝐄𝐌𝐁𝐄𝐑 𝐊𝐄𝐋𝐔𝐀𝐑 • ──╮
@user telah meninggalkan grup [Nama Grup].
Terima kasih atas partisipasinya selama berada di grup ini. Sampai jumpa lagi! 👋
╰───────────────────────╯`;
const LEGACY_WELCOME_BAWAAN = 'Selamat datang @{user} di {group}!';
const LEGACY_LEAVE_BAWAAN = 'Sampai jumpa @{user}.';

// Ganti placeholder template dengan @nomor (tanpa @) dan nama grup asli.
// Mendukung gaya lama {user}/{group} sekaligus gaya template baru @user/[Nama Grup].
function isiTemplatePesan(teks, tag, namaGrup) {
  const nomor = String(tag || '').replace(/^@+/, '');
  const grup = String(namaGrup || '');
  return String(teks || '')
    .replace(/\{user\}/gi, () => nomor)
    .replace(/@user\b/gi, () => '@' + nomor)
    .replace(/\{group\}/gi, () => grup)
    .replace(/\[Nama Grup\]/gi, () => grup);
}

// Migrasi sekali saat config lama masih berisi template bawaan versi sebelumnya.
function migrasiTemplateGrup(data) {
  let berubah = false;
  if (!data || typeof data !== 'object') return false;
  for (const g of Object.values(data)) {
    if (!g || typeof g !== 'object') continue;
    if (g.welcome_msg === LEGACY_WELCOME_BAWAAN) { g.welcome_msg = PESAN_WELCOME_BAWAAN; berubah = true; }
    if (g.leave_msg === LEGACY_LEAVE_BAWAAN) { g.leave_msg = PESAN_LEAVE_BAWAAN; berubah = true; }
    if (g.welcome_msg === PESAN_WELCOME_BAWAAN && g.intro_required === undefined) { g.intro_required = true; berubah = true; }
  }
  return berubah;
}

// Path dibaca dari env saat DIPAKAI (bukan sekali saat modul dimuat) — pola yang
// sama dengan binary*() di opsi lain: muatEnv/tes yang mengeset
// WA_GROUPS_CONFIG setelah require tetap dihormati.
function cfgPath() {
  return process.env.WA_GROUPS_CONFIG || path.join(__dirname, 'groups_config.json');
}

// Config disimpan di memori (cache) dan ditulis atomik (tmp + rename).
// Sebelumnya file dibaca/ditulis ulang di SETIAP pesan masuk — lambat, boros
// I/O, dan rawan korup bila dua pesan diproses bersamaan. Cache dimuat ulang
// dari disk hanya bila mtime file berubah (edit manual saat bot jalan tetap terbaca).
let _cfg = null;
let _cfgMtime = -1;
function _mtimeCfg() {
  try { return fs.statSync(cfgPath()).mtimeMs; } catch (_) { return -1; }
}
function _muatCfgDariDisk() {
  try {
    if (!fs.existsSync(cfgPath())) { _cfg = {}; saveG(_cfg); return _cfg; }
    const raw = fs.readFileSync(cfgPath(), 'utf8').trim();
    _cfg = raw ? JSON.parse(raw) : {};
    if (!_cfg || typeof _cfg !== 'object' || Array.isArray(_cfg)) throw new Error('format config bukan objek');
  } catch (e) {
    // Jangan langsung menimpa file korup: cadangkan dulu agar bisa dipulihkan manual.
    try {
      if (fs.existsSync(cfgPath())) {
        const bak = cfgPath() + '.korup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
        fs.copyFileSync(cfgPath(), bak);
        console.log('[OPSI 3] groups_config.json korup (' + e.message + '), dicadangkan ke ' + path.basename(bak) + ', memakai config kosong.');
      }
    } catch (_) {}
    _cfg = {};
  }
  if (migrasiTemplateGrup(_cfg)) saveG(_cfg);
  _cfgMtime = _mtimeCfg();
  return _cfg;
}
const loadG = () => {
  if (_cfg === null || _mtimeCfg() !== _cfgMtime) return _muatCfgDariDisk();
  return _cfg;
};
function saveG(d) {
  _cfg = d;
  const target = cfgPath();
  // Nama tmp per-proses: bot utama + `npm run web` (dashboard standalone)
  // menulis file yang sama — tmp bersamaan bisa saling menimpa di tengah tulis.
  const tmp = target + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, target);
  _cfgMtime = _mtimeCfg();
  return d;
}

// Cache metadata grup (groupMetadata itu panggilan jaringan yang berat).
// TTL 60 detik; di-invalidate otomatis saat ada update anggota grup.
const metaCache = new Map();
const META_TTL_MS = 60 * 1000;
async function ambilMetadataGrup(sock, jid) {
  const kena = metaCache.get(jid);
  // Socket berubah saat ganti akun/reconnect; metadata lama tidak boleh
  // dipakai untuk keputusan admin atau kick pada koneksi yang berbeda.
  if (kena?.sock === sock && Date.now() - kena.time < META_TTL_MS) return kena.meta;
  try {
    const meta = await sock.groupMetadata(jid);
    metaCache.set(jid, { meta, time: Date.now(), sock });
    if (metaCache.size > 200) metaCache.delete(metaCache.keys().next().value);
    return meta;
  } catch (_) {
    return kena?.sock === sock ? (kena.meta || null) : null;
  }
}
function invalidasiMetadataGrup(jid) {
  if (jid) metaCache.delete(jid);
}

const normJid = normJidUtil;
function sameUser(p, sender) {
  if (!p || !sender) return false;
  const s = normJid(sender);
  return [p.id, p.jid, p.lid, p.phoneNumber, p.pn, p.participantPn].some((v) => v && normJid(v) === s);
}

// Apakah akun bot sendiri sudah jadi admin di grup ini?
// Manajemen grup (panel, perintah admin, moderasi hapus/kick) hanya masuk akal
// bila bot admin — tanpa itu delete/kick selalu gagal tapi warn tetap naik.
// Mengembalikan true/false, atau null bila tidak bisa dipastikan (sock.user /
// peserta bot tidak ada di metadata) — pemanggil memperlakukannya sebagai
// "tidak diketahui", bukan otomatis memblokir.
function botAdalahAdmin(meta, sock) {
  const user = sock?.user;
  if (!user || !Array.isArray(meta?.participants) || !meta.participants.length) return null;
  const kandidat = [user.id, user.lid, user.jid, user.phoneNumber].filter(Boolean);
  if (!kandidat.length) return null;
  const part = meta.participants.find((p) => kandidat.some((k) => sameUser(p, k)));
  if (!part) return null;
  return part.admin === 'admin' || part.admin === 'superadmin';
}

const PESAN_BOT_BUKAN_ADMIN = '⛔ Bot belum menjadi admin di grup ini — manajemen grup hanya aktif bila bot sudah jadi admin. Jadikan bot admin dulu (Info Grup > Anggota), lalu coba lagi.';

// Perintah Opsi 3 (manajemen grup). Di grup tempat bot terverifikasi bukan
// admin, prosesGrup menahan SEMUA pesan (gate botAdmin di bawah) — perintah
// non-manajemen hanya lolos bila status admin bot tidak bisa dipastikan.
const PERINTAH_MANAJEMEN_GRUP = new Set([
  'antilink', 'antichannel', 'antiforward', 'antivirtex', 'antispam', 'antidelete',
  'antitoxic', 'antisticker', 'antimedia', 'antimention', 'antitelepon', 'antitelp',
  'antinomor', 'antiemoji',
  'kicklink', 'kickchannel', 'kickforward', 'kickvirtex', 'kickspam', 'kicktoxic',
  'kicksticker', 'kickmedia', 'kickmention', 'kicktelepon', 'kicktelp', 'kicknomor', 'kickemoji',
  'welcome', 'intro', 'setwarn', 'addbadword', 'delbadword', 'setwelcome', 'setleave',
  'tagall', 'hidetag', 'h',
  'grup', 'group', 'setmsgadmin', 'setinfoadmin', 'setaddadmin',
  'gcname', 'setname', 'gcdesk', 'setdesc',
  'gcpic', 'fotogrup', 'delgcpic', 'hapusfotogrup', 'setgcpic', 'setfotogrup',
  'add', 'kick', 'promote', 'demote',
  'warn', 'resetwarn', 'cekwarn', 'warncheck', 'listwarn', 'topwarn', 'warnlist',
  'linkgc', 'linkgrup', 'resetlink', 'ownergc', 'leave', 'vote', 'poll',
  'requests', 'requestlist', 'joinrequests', 'approverequest', 'rejectrequest',
  'creategroup', 'buatgrup', 'joingroup', 'gabunggrup', 'listgroups', 'daftargrup', 'infogrup',
  'setexpired', 'cehexpired', 'expired', 'perpanjang'
]);

const DEFAULT_BADWORDS = 'anjing, babi, bangsat, kontol, memek, tolol, goblok';

// Semua fitur panel default OFF untuk grup baru — admin menyalakan manual via .panel.
const FITUR_PANEL = [
  'anti_link', 'anti_channel', 'anti_forward', 'anti_virtex', 'anti_spam', 'anti_toxic',
  'anti_sticker', 'anti_media', 'anti_mention', 'anti_telp', 'anti_emoji',
  'kick_link', 'kick_channel', 'kick_forward', 'kick_virtex', 'kick_spam', 'kick_toxic',
  'kick_sticker', 'kick_media', 'kick_mention', 'kick_telp', 'kick_emoji',
  'anti_delete', 'auto_approve', 'intro_required'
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
  intro: 'intro_required', introrequired: 'intro_required',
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

// =========================================================================
// Padanan fitur GroupChat whatsapp-web.js di Baileys (tanpa browser):
// addParticipants/removeParticipants/promoteParticipants/demoteParticipants
// di wwebjs mengembalikan status per peserta (200/403/404/408/409/419...).
// Baileys groupParticipantsUpdate juga mengembalikan [{jid, status}] —
// status itu kini dilaporkan apa adanya, bukan selalu diklaim sukses.
// =========================================================================
const LABEL_STATUS_PESERTA = {
  '200': 'berhasil', '403': 'hanya bisa ditambahkan lewat undangan privat (inviteV4)',
  '404': 'nomor tidak terdaftar di WhatsApp', '408': 'baru saja keluar dari grup',
  '409': 'sudah menjadi anggota grup', '419': 'grup sudah penuh',
  '401': 'tidak punya izin admin', '500': 'gagal di server WhatsApp'
};
function labelStatusAksiPeserta(status) {
  return LABEL_STATUS_PESERTA[String(status)] || 'status ' + status;
}

async function jalankanAksiPeserta(sock, jid, targets, aksi) {
  const hasil = await sock.groupParticipantsUpdate(jid, targets, aksi);
  if (!Array.isArray(hasil) || !hasil.length) return targets.map((jidTarget) => ({ jid: jidTarget, status: '200' }));
  const perJid = new Map(hasil.map((h) => [h.jid || h.id, String(h.status ?? '200')]));
  return targets.map((jidTarget) => ({ jid: jidTarget, status: perJid.get(jidTarget) || '200' }));
}

// Ekstrak kode undangan dari link https://chat.whatsapp.com/<kode> atau kode polos.
function kodeInviteDariTeks(teks) {
  const t = String(teks || '').trim();
  const m = /chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/.exec(t);
  if (m) return m[1];
  const tok = t.split(/\s+/)[0] || '';
  return /^[A-Za-z0-9_-]{10,}$/.test(tok) ? tok : null;
}

function teksPanel(st, subject) {
  const s = (v) => (v ? 'ON' : 'OFF');
  const baris = (nama, field) => '• ' + nama + ' [' + s(st[field]) + ']';
  return [
    '*🤖 PANEL ADMIN — ' + subject + '*',
    'Dibuka dengan *.panel* (alias lama *.penel* juga tetap bisa).',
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
    baris('intro wajib (deteksi otomatis + kick setelah 24 jam)', 'intro_required'),
    '• masa aktif (expired): ' + (st.expired_date || 'permanen') + ' — atur: *.setexpired YYYY-MM-DD* / *.setexpired off*',
    '',
    '*Cara mengubah:*',
    '• *.panel antilink on* / *.panel antilink off*',
    '• *.panel kicklink on* — langsung kick bila melanggar link',
    '• *.panel autoapprove on* / *off*',
    '• *.panel welcome on* / *off*',
    '• *.panel intro on* / *off* — lacak intro dan kick otomatis setelah 24 jam',
    '• *.intro list* / *.intro done @user* — daftar pending / tandai selesai manual',
    '• *.panel reset* — matikan semua fitur panel',
    '',
    '*Permintaan gabung (butuh mode Persetujuan Bergabung di WA):*',
    '• *.panel requests* — lihat daftar pending',
    '• *.panel approve* — setujui semua pending',
    '• *.panel approve @user* / *.panel reject @user*'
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
  auto_approve: false, intro_required: false, intro_pending: {},
  badwords: '', max_warns: 3, welcome_msg: '', leave_msg: '',
  expired_date: '', skor_game: {}, ai_auto: false, progres_pengguna: {}
};

const INTRO_TUNGGU_MS = 24 * 60 * 60 * 1000;
const INTRO_RETRY_MS = 6 * 60 * 60 * 1000;
function daftarAliasPeserta(participant) {
  const nilai = typeof participant === 'string'
    ? [participant]
    : [participant?.id, participant?.jid, participant?.lid, participant?.phoneNumber, participant?.pn, participant?.participantPn];
  return [...new Set(nilai.filter((v) => typeof v === 'string' && v.includes('@')).map((v) => v.trim()))];
}
function kunciIntro(jid) { return normJidUtil(String(jid || '').trim()) || String(jid || '').trim(); }
function cariPendingIntro(pending, sender) {
  if (!pending || typeof pending !== 'object' || !sender) return null;
  for (const [kunci, data] of Object.entries(pending)) {
    const alias = Array.isArray(data?.aliases) && data.aliases.length ? data.aliases : [data?.jid || kunci];
    if (alias.some((jid) => sameUser({ id: jid }, sender))) return { kunci, data };
  }
  return null;
}
function pesanIntroTerdeteksi(teks) {
  const t = String(teks || '').trim();
  if (t.length < 20 || /^[!.\/]/.test(t)) return false;
  if (/^(?:intro|perkenalan)\s*[:：-]?\s*\S[\s\S]{15,}$/i.test(t)) return true;
  const label = [
    /(?:^|\n)\s*[-•▸▶▪*#\d.)]*\s*(?:nama(?: panggilan)?|name)\s*[:：=-]\s*\S/im,
    /(?:^|\n)\s*[-•▸▶▪*#\d.)]*\s*(?:umur|usia|age)\s*[:：=-]\s*\S/im,
    /(?:^|\n)\s*[-•▸▶▪*#\d.)]*\s*(?:domisili|kota|asal)\s*[:：=-]\s*\S/im,
    /(?:^|\n)\s*[-•▸▶▪*#\d.)]*\s*(?:hobi|kesibukan|pekerjaan)\s*[:：=-]\s*\S/im
  ];
  return label.filter((re) => re.test(t)).length >= 2;
}
function catatIntroSelesai(jidGrup, sender, sekarang = Date.now()) {
  const c = loadG();
  const st = c[jidGrup];
  const cocok = cariPendingIntro(st?.intro_pending, sender);
  if (!cocok) return null;
  delete st.intro_pending[cocok.kunci];
  if (!Object.keys(st.intro_pending).length) st.intro_pending = {};
  saveG(c);
  return { ...cocok.data, selesaiAt: sekarang };
}

// Nama grup hanya disimpan/diperbarui dari nilai bermakna (subject asli WA).
// Dulu default-nya teks "Grup": getG(jid)/updG() tanpa nama menimpa nama asli
// kembali jadi "Grup" di setiap update (XP RPG, skor game, toggle panel,
// dashboard, terminal) — semua grup akhirnya bernama "Grup".
function namaGrupBermakna(name, jid) {
  const n = String(name || '').trim();
  return n && n !== jid ? n : null;
}
// Salin nilai default per grup. Dulu spread {...DEFAULTS_GRUP} membuat semua
// grup BERBAGI objek yang sama untuk skor_game/progres_pengguna — mutasi
// langsung di satu grup diam-diam mengubah grup lain di memori (baru ketahuan
// copy-on-write menolong jalur skor/XP yang ada; jalur mutasi baru akan bocor).
function salinDefault(v) {
  return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
}
function getG(jid, name = null) {
  const c = loadG();
  const nama = namaGrupBermakna(name, jid);
  let berubah = false;
  if (!c[jid]) {
    const entri = { group_jid: jid, group_name: nama || '', warnings: {} };
    for (const [k, v] of Object.entries(DEFAULTS_GRUP)) entri[k] = salinDefault(v);
    c[jid] = entri;
    berubah = true;
  } else {
    for (const [k, v] of Object.entries(DEFAULTS_GRUP)) {
      if (c[jid][k] === undefined) { c[jid][k] = salinDefault(v); berubah = true; }
    }
    if (!c[jid].warnings) { c[jid].warnings = {}; berubah = true; }
    if (nama && c[jid].group_name !== nama) { c[jid].group_name = nama; berubah = true; }
  }
  if (berubah) saveG(c);
  return c[jid];
}

// Baca config tanpa membuat entri baru / menulis file (untuk jalur read-only
// seperti cek is_allowed & auto-AI di setiap pesan — dulu getG() mengotori
// config dengan entri @lid/@newsletter/status@broadcast bernama "Grup").
function peekG(jid) {
  return loadG()[jid] || null;
}

function updG(jid, u = {}) {
  const c = loadG();
  const cur = getG(jid);
  const patched = { ...cur, ...u };
  if (!namaGrupBermakna(u.group_name, jid)) patched.group_name = cur.group_name || '';
  c[jid] = patched;
  saveG(c);
  return c[jid];
}

// --- Masa sewa grup (expired_date: 'YYYY-MM-DD' | '') -----------------------
// Kosong = permanen. Bila terisi & hari itu sudah lewat, bot memberitahu lalu
// KELUAR dari grup (sekali per grup per proses — dicegah dobel via Set ini).
const _grupExpiredDitangani = new Set();
function tanggalAkhirExpired(st) {
  const raw = String(st?.expired_date || '').trim();
  // tanggalYmdValid menolak tanggal tak nyata (2026-02-31) — Date() biasa
  // me-rollover-nya ke Maret sehingga grup keluar lebih lambat dari jadwal.
  if (!tanggalYmdValid(raw)) return null;
  const [y, mo, d] = raw.split('-').map(Number);
  const akhir = new Date(y, mo - 1, d, 23, 59, 59, 999);
  return Number.isFinite(akhir.getTime()) ? akhir : null;
}
function grupSudahExpired(st, sekarang = new Date()) {
  const akhir = tanggalAkhirExpired(st);
  return akhir ? sekarang > akhir : false;
}
function teksStatusExpired(st, sekarang = new Date()) {
  const raw = String(st?.expired_date || '').trim();
  if (!raw) return 'permanen (tanpa batas)';
  const akhir = tanggalAkhirExpired(st);
  if (!akhir) return raw + ' (format tidak valid — anggap permanen)';
  if (sekarang > akhir) return raw + ' — SUDAH HABIS';
  const sisaHari = Math.ceil((akhir.getTime() - sekarang.getTime()) / 86400000);
  return raw + ' (sisa ' + sisaHari + ' hari)';
}
async function tanganiGrupExpired(sock, jid, st, log = console.log) {
  if (_grupExpiredDitangani.has(jid)) return true;
  _grupExpiredDitangani.add(jid);
  log('[OPSI 3] Masa aktif grup ' + jid + ' habis (' + st.expired_date + ') — bot keluar.');
  await sock.sendMessage(jid, { text: '⛔ Masa aktif bot di grup ini berakhir pada *' + st.expired_date + '*.\nBot keluar sekarang. Hubungi pemilik bot untuk memperpanjang masa aktifnya. Terima kasih!' }).catch(() => {});
  await sock.groupLeave(jid).catch((e) => log('[OPSI 3] Gagal keluar dari grup expired ' + jid + ': ' + e.message));
  return true;
}
// Pindai semua grup terconfig: yang expired -> bot keluar. Dipanggil berkala
// oleh terminal.js (tiap jam) + pesan pertama di grup expired ditangani
// langsung di prosesGrup.
async function prosesGrupKedaluwarsa(sock, log = console.log) {
  const keluar = [];
  for (const [jid, st] of Object.entries(loadG())) {
    if (grupSudahExpired(st)) { await tanganiGrupExpired(sock, jid, st, log); keluar.push(jid); }
  }
  return keluar;
}

const streamToBuf = streamKeBuffer;

// Perintah bot yang dikecualikan dari moderasi & tidak perlu masuk cache anti-delete.
const RE_PERINTAH_BOT = /^(!|\.)(s|a|sa|stiker|sticker|tt|tiktok|ig|instagram|ytmp3|ytmp4|yt|youtube|mp3|ai|gpt|gemini|tebakkata|susunkata|math|family100|hint|stopgame|leaderboard|topskor|skorku|afk|unafk|remind|remindlist|cancelremind|salat|jadwalsalat|jadwalsolat|meme|removebg|nobg|rembg|nightcore|bass|chipmunk|bcgc|jadwalbc|jadwalbclist|jadwalbchapus|osint|osintemail|cekuser|cekusername|ocr|transkrip|transcribe|stt|tts|aiauto|daily|work|slot|transfer|saldo|balance|cekkoin|topkoin|profile|rank|profil|img2pdf|mergepdf|komprespdf|kompres|brat|qc|quotedchat|setexpired|cehexpired|expired|perpanjang|ping|wiki|cuaca|hitung|kalkulator|qr|ip|ipinfo|sysinfo|jarvis|diagnosa|doctor|perbaiki|fix|joke|menu|help|bantuan|videolirik|vidlirik|lirikvideo|vlyric|vl|lirik|rvo|readviewonce|penel|panel|spam|stopspam|waktu|time|jam|fakta|quote|kutipan|base64|unbase64|decode64|translate|tr|konversi|convert|add|kick|promote|demote|setmsgadmin|setinfoadmin|setaddadmin|setgcpic|setfotogrup|delgcpic|hapusfotogrup|gcpic|fotogrup|creategroup|buatgrup|joingroup|gabunggrup|listgroups|daftargrup|requests|requestlist|joinrequests|approverequest|rejectrequest)(?=\s|$)/i;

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
    // peekG: event hapus di grup yang belum pernah terconfig tidak boleh
    // membuat entri config baru hanya karena seseorang menghapus pesan.
    const st = peekG(jid);
    if (!st || !st.is_allowed || !st.anti_delete) continue;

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

// Teks menu WA (.menu) — dipakai di grup (prosesGrup) dan di chat pribadi
// (prosesMenuPrivat), supaya akses fitur—termasuk opsi 10 (!vl)—terlihat tanpa
// harus masuk grup dulu.
function teksMenuWA() {
  return [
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
    "• *.welcome on/off* — Pesan sambutan; template bawaan sekaligus mengaktifkan wajib intro 24 jam",
    "• *.intro on/off* / *.intro list* / *.intro done @user* — lacak intro, lihat pending, atau tandai selesai manual",
    "• *.setwelcome <teks>* — Ubah teks welcome (@user/{user}, [Nama Grup]/{group} otomatis terisi)",
    "• *.setleave <teks>* — Ubah teks leave (@user/{user}, [Nama Grup]/{group} otomatis terisi)",
    "• *.setwarn <angka>* — Atur batas warn sebelum kick",
    "• *.addbadword <kata>* — Tambah kata terlarang",
    "• *.delbadword <kata>* — Hapus kata terlarang",
    "• *.warn @user* / *.resetwarn @user* — Beri/reset warn",
    "• *.cekwarn @user* / *.listwarn* — Lihat warn anggota",
    "• *.stopspam* — Hentikan spam grup yang sedang berjalan",
    "• *.tagall <pesan>* — Tag semua anggota grup",
    "• *.hidetag <pesan>* — Tag tersembunyi semua anggota",
    "• *.group open/close* — Buka atau tutup grup (hanya admin bisa kirim pesan bila close)",
    "• *.setmsgadmin on/off* — Sama seperti .group close/open: hanya admin boleh kirim pesan",
    "• *.setinfoadmin on/off* — Hanya admin boleh ubah nama/deskripsi/foto grup",
    "• *.setaddadmin on/off* — Hanya admin boleh tambah anggota baru",
    "• *.gcname <nama>* / *.gcdesk <teks>* — Ubah nama/deskripsi",
    "• *.setgcpic* (balas foto) / *.delgcpic* / *.gcpic* — Ganti/hapus/lihat foto grup",
    "• *.add 628xxx,628yyy* / *.kick @user @user2* — Tambah/keluarkan anggota (bisa banyak sekaligus)",
    "• *.promote @user* / *.demote @user* — Jadikan/cabut admin grup (bisa banyak sekaligus)",
    "• *.linkgc* / *.resetlink* — Ambil/reset link undangan (reset menampilkan link baru)",
    "• *.ownergc* — Cek pembuat asli grup",
    "• *.requests* / *.approverequest @user* / *.rejectrequest @user* — Kelola permintaan gabung",
    "• *.creategroup Nama | 628xxx,628yyy* — Buat grup baru",
    "• *.joingroup <link/kode>* — Bot bergabung ke grup via link undangan",
    "• *.listgroups* — Daftar semua grup yang dimasuki bot",
    "• *.vote Judul | Opsi1 | Opsi2* — Buat polling grup",
    "• *.infogrup* — Cek status pengaturan grup",
    "• *.panel* (alias *.penel*) — Panel admin: semua fitur, auto-kick per aturan, auto terima gabung",
    "• *.leave* — Keluarkan bot dari grup",
    "",
    "*🎨 STIKER & MEDIA (Semua Anggota)*",
    "• *.rvo* — Buka foto/video sekali lihat (ViewOnce)",
    "• *!s* (alias *.s*, *!stiker*) — Ubah foto/GIF menjadi stiker",
    "• *!a* (alias *.a*) — Ubah video/GIF (5–60dtk, maks 1 menit) menjadi stiker animasi; voice note menyusul bila ada audio",
    "",
    "*🎬 VIDEO LIRIK OTOMATIS [Opsi 10] (Semua Anggota)*",
    "• *!vl Judul* (alias *!videolirik*, *.vidlirik*, *!lirikvideo*, *!lirik*) — Kirim audio/video dengan caption perintah + lirik di baris berikutnya, atau balas audio/video dengan perintah itu; bot membalas MP4 lirik OLED 9:16 (maks media 25 MB)",
    "• Dua langkah ala stiker: ketik *!vl Judul* dulu, lalu kirim lirik multi-baris / file .lrc yang dibalas *!vl* & audionya dalam 5 menit — *!vl batal* untuk membatalkan. Tanpa lirik dicoba transkrip otomatis (whisper). Render berjalan SATU per satu lewat antrean otomatis",
    "",
    "*📥 MEDIA DOWNLOADER (Semua Anggota, butuh yt-dlp di server)*",
    "• *!tt <link>* — Unduh video TikTok",
    "• *!ig <link>* — Unduh Reels/video Instagram",
    "• *!yt <link>* — Unduh video YouTube (MP4) • *!ytmp3 <link>* — audio MP3",
    "",
    "*🤖 AI CHATBOT OPSIONAL (butuh API key di .env server)*",
    "• *.ai <pertanyaan>* / *.gemini <pertanyaan>* / *.gpt <pertanyaan>* — Tanya AI (tanpa key, bot membalas cara mengaktifkannya)",
    "",
    "*🎮 MINI-GAMES GRUP (Semua Anggota)*",
    "• *.tebakkata* / *.susunkata* / *.math* / *.family100* — Mulai game (jawaban diketik pesan biasa); *.hint*, *.stopgame*",
    "• *.leaderboard* / *.skorku* — Papan peringkat & skormu (tersimpan per grup)",
    "",
    "*😴 AFK, PENGINGAT & SALAT (Semua Anggota)*",
    "• *.afk <alasan>* / *.afk off* — Tandai sibuk (bot membalas bila kamu di-mention)",
    "• *.remind 30m <teks>* (dtk/m/jam/hari) / *.remindlist* / *.cancelremind <id>* — Pengingat",
    "• *.salat <kota>* — Jadwal salat hari ini (Kemenag)",
    "",
    "*🎨 EFEK MEDIA (Semua Anggota)*",
    "• *!meme Teks Atas | Teks Bawah* (balas foto) — Meme teks atas-bawah",
    "• *!removebg* (balas foto) — Hapus latar SOLID jadi transparan",
    "• *!nightcore* / *!bass* / *!chipmunk* (balas audio/video) — Efek suara",
    "",
    "*📢 OWNER BOT SAJA (OWNER_NUMBER di .env)*",
    "• *.bcgc <pesan>* — Broadcast ke semua grup (jeda aman 3–8 dtk)",
    "• *.jadwalbc HH:MM <pesan>* / *.jadwalbclist* / *.jadwalbchapus <id>* — Broadcast terjadwal harian",
    "",
    "*🎫 MASA AKTIF GRUP (Admin Grup)*",
    "• *.setexpired YYYY-MM-DD* / *.setexpired off* — Atur masa sewa; *.cehexpired* — cek sisa masa aktif",
    "• Lewat masa aktif, bot memberitahu lalu keluar otomatis dari grup",
    "",
    "*🤖 AI LANJUTAN (butuh API key di .env kecuali TTS/transkrip)*",
    "• *.ai* / *.ocr* (balas foto) — AI Vision tanya gambar / ekstrak teks foto & struk",
    "• *.osint <username>* / *.osintemail <email>* — OSINT scanner 2.500+ platform (butuh user-scanner di server)",
    "• *.transkrip* (balas VN) — suara jadi teks (whisper); *.tts <teks>* — teks jadi voice note",
    "• *.aiauto on/off* (admin grup) — auto-reply AI tanpa diawali .ai",
    "",
    "*🎮 LEVELING & EKONOMI RPG (Grup)*",
    "• Chat aktif = dapat XP & naik level/pangkat otomatis; *.profile* — kartu profil levelmu",
    "• *.daily* hadiah harian, *.work* kerja per jam, *.slot <taruhan>* judi virtual",
    "• *.transfer @user <jumlah>* antar anggota, *.saldo*, *.topkoin*",
    "",
    "*📄 DOKUMEN & STIKER TEKS*",
    "• *.img2pdf* (balas foto), *.mergepdf* (gabung PDF), *.komprespdf*, *.kompres* (video)",
    "• *!brat <teks>* stiker teks minimalis, *.qc* balas pesan jadi stiker quoted-chat",
    "",
    "*🧠 J.A.R.V.I.S & UTILITAS*",
    "• *.jarvis <perintah>* — Agen AI lokal (di perangkat): perbaiki bug, cek instalasi, kelola grup/WA",
    "• *.diagnosa* / *.perbaiki* (khusus owner) — Doctor instalasi & perbaikan otomatis",
    "• Contoh: .jarvis aktifkan antilink di grup ini • .jarvis kirim pesan ke 628xxx: halo",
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
}

// .menu/.help di chat pribadi — prosesGrup hanya berjalan di grup (@g.us),
// jadi tanpa ini pengguna yang chat langsung ke nomor bot tidak melihat menu.
async function prosesMenuPrivat(sock, msg) {
  const jid = msg.key?.remoteJid;
  if (!jid || jid.endsWith('@g.us') || msg.key.fromMe) return false;
  // teksPesan membuka wrapper ephemeral/ViewOnce/edit — .menu di pesan
  // berbungkus dulu tidak terdeteksi sama sekali di sini.
  const txt = teksPesan(msg.message || {});
  if (!/^[.!\/](menu|help|bantuan)$/i.test(txt)) return false;
  await sock.sendMessage(jid, { text: teksMenuWA() }, { quoted: msg });
  return true;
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
  // Status admin akun bot sendiri — manajemen & moderasi Opsi 3 hanya aktif
  // bila bot sudah admin di grup ini (null = tidak bisa dipastikan, abaikan).
  const botAdmin = botAdalahAdmin(meta, sock);
  // Buka wrapper (ephemeral/ViewOnce/dokumen-caption/edit) SEKALI di pintu
  // masuk: perintah panel/moderasi di pesan berbungkus dulu lolos tanpa
  // terdeteksi karena txt/mc dibaca mentah dari msg.message.
  const mc = bukaWrapper(msg.message || {});
  const txt = teksPesan(mc);

  // Masa sewa habis: bot keluar & pesan ditahan — kecuali pesan itu sendiri
  // perintah .setexpired dari admin grup yang memperpanjang/mematikan masa
  // aktif (tetap diproses di blok perintah admin di bawah).
  if (grupSudahExpired(st) && !/^[.!\/]setexpired(\s|$)/i.test(txt)) {
    await tanganiGrupExpired(sock, jid, st, log);
    return true;
  }

  // Bot terverifikasi BUKAN admin di grup ini: bot diam total di grup tsb —
  // pesan dikonsumsi di sini supaya handler lain (stiker/AI/game/RPG/spam/
  // downloader/dokumen) tidak ikut berjalan. Admin grup yang mencoba
  // .panel/perintah manajemen tetap dibalas penjelasan (sekali per pesan).
  if (botAdmin === false) {
    const cmdGate = (txt.replace(/^[.!\/]/, '').split(/\s+/)[0] || '').toLowerCase();
    const isManajemen = cmdGate === 'panel' || cmdGate === 'penel' || PERINTAH_MANAJEMEN_GRUP.has(cmdGate);
    if (isAdm && isManajemen && /^[!./]/.test(txt)) {
      await sock.sendMessage(jid, { text: PESAN_BOT_BUKAN_ADMIN }, { quoted: msg }).catch(() => {});
    }
    return true;
  }

  if (pesanIntroTerdeteksi(txt) && cariPendingIntro(st.intro_pending, sender)) {
    const selesai = catatIntroSelesai(jid, sender);
    if (selesai) {
      await sock.sendMessage(jid, { text: '✅ Intro @' + sender.split('@')[0] + ' diterima dan dicatat.', mentions: [sender] }, { quoted: msg }).catch(() => {});
      log('[OPSI 3] Intro @' + sender.split('@')[0] + ' ditandai selesai di ' + jid);
    }
  }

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
    await sock.sendMessage(jid, { text: teksMenuWA() }, { quoted: msg });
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
  // PANEL ADMIN (.panel / .panel) — boleh dibuka walau grup nonaktif di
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
        await kirimPanel('✅ Semua fitur panel dimatikan. Ketik *.panel* untuk melihat status.');
        return true;
      }
      if (['requests', 'request', 'pending', 'daftar'].includes(subPanel)) {
        const targets = await daftarRequest(sock, jid);
        if (!targets.length) { await kirimPanel('ℹ️ Tidak ada permintaan gabung yang pending.'); return true; }
        const teksReq = '📥 *Permintaan gabung pending (' + targets.length + '):*\n' + targets.map((t, i) => (i + 1) + '. @' + t.split('@')[0]).join('\n') + '\n\nSetujui: *.panel approve* (semua) atau *.panel approve @user*';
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
        if (!targetPanel) { await kirimPanel('Format: *.panel reject @user* (tag/balas pesan user yang ditolak)'); return true; }
        await aksiRequests(sock, jid, [targetPanel], 'reject');
        await kirimPanel('✅ Permintaan gabung @' + targetPanel.split('@')[0] + ' ditolak.', [targetPanel]);
        return true;
      }
      const namaPanel = subPanel.replace(/[_-]/g, '');
      const onOff = (tokenPanel[1] || '').toLowerCase();
      if (namaPanel === 'welcome') {
        if (!['on', 'off'].includes(onOff)) { await kirimPanel('Format: *.panel welcome on* atau *.panel welcome off*'); return true; }
        if (onOff === 'on') updG(jid, { welcome_msg: PESAN_WELCOME_BAWAAN, leave_msg: PESAN_LEAVE_BAWAAN, intro_required: true });
        else updG(jid, { welcome_msg: '', leave_msg: '', intro_required: false });
        await kirimPanel('✅ Fitur *welcome*: ' + (onOff === 'on' ? 'AKTIF (ON)' : 'NONAKTIF (OFF)'));
        return true;
      }
      const fieldPanel = PETA_PANEL[namaPanel];
      if (!fieldPanel) {
        await kirimPanel('❌ Fitur *' + tokenPanel[0] + '* tidak dikenal. Ketik *.panel* untuk daftar fitur, lalu contoh: *.panel antilink on*');
        return true;
      }
      if (!['on', 'off'].includes(onOff)) {
        await kirimPanel('Format: *.panel ' + tokenPanel[0] + ' on* atau *.panel ' + tokenPanel[0] + ' off*');
        return true;
      }
      const statusOn = onOff === 'on';
      const uPanel = { [fieldPanel]: statusOn };
      if (fieldPanel === 'intro_required' && statusOn && !st.welcome_msg) uPanel.welcome_msg = PESAN_WELCOME_BAWAAN;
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

  // Grup dinonaktifkan owner (terminal menu 3 / dashboard): bot diam total
  // di grup ini — pesan dikonsumsi supaya handler lain (!s/!a/Jarvis/.spam/
  // game/RPG/AI) tidak ikut berjalan. (.menu/.rvo/.panel di atas tetap boleh
  // agar admin bisa melihat bantuan & mengatur panel dari chat.)
  if (!st.is_allowed) return true;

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
    // Semua mention sekaligus (atau pengirim pesan yang di-reply) — padanan
    // participantIds berupa array di addParticipants/removeParticipants dkk.
    const targetList = [...new Set(mentioned.length ? mentioned : (quotedSender ? [quotedSender] : []))];
    // Helper kirim teks balasan + quote, format kegagalan seragam (.catch di dalam).
    const balasGrup = (teks, mentions) => sock.sendMessage(jid, mentions?.length ? { text: teks, mentions } : { text: teks }, { quoted: msg }).catch(() => {});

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
        updG(jid, { welcome_msg: '', leave_msg: '', intro_required: false });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message dan wajib intro dimatikan.' });
      } else if (prm.toLowerCase() === 'on') {
        updG(jid, { welcome_msg: PESAN_WELCOME_BAWAAN, leave_msg: PESAN_LEAVE_BAWAAN, intro_required: true });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message dan wajib intro 24 jam diaktifkan.' });
      } else {
        await sock.sendMessage(jid, { text: 'Gunakan *.welcome on* / *.welcome off* atau *.setwelcome <teks>*' });
      }
      return true;
    }

    // Pelacakan intro disimpan di groups_config.json sehingga tetap ada setelah restart.
    if (cmd === 'intro') {
      const sub = (args[1] || '').toLowerCase();
      if (sub === 'on' || sub === 'off') {
        const on = sub === 'on';
        const perubahan = { intro_required: on };
        if (on && !st.welcome_msg) perubahan.welcome_msg = PESAN_WELCOME_BAWAAN;
        updG(jid, perubahan);
        await balasGrup(on
          ? '✅ Wajib intro aktif. Intro anggota baru dideteksi otomatis; yang belum intro akan dikeluarkan setelah 24 jam. Data tersimpan meski bot restart.'
          : '✅ Wajib intro dimatikan. Pending tetap tersimpan; intro yang terdeteksi tetap bisa menyelesaikan status, tetapi auto-kick berhenti selama fitur OFF.');
        return true;
      }
      if (sub === 'list' || sub === 'daftar' || sub === 'pending') {
        const pending = st.intro_pending && typeof st.intro_pending === 'object' ? st.intro_pending : {};
        const daftar = Object.values(pending);
        if (!daftar.length) { await balasGrup('✅ Tidak ada anggota yang menunggu intro.'); return true; }
        const sekarang = Date.now();
        const baris = daftar.slice(0, 100).map((data, i) => {
          const alias = Array.isArray(data.aliases) ? data.aliases : [];
          const target = data.jid || alias[0] || '';
          const sisa = Math.max(0, INTRO_TUNGGU_MS - (sekarang - Number(data.joinedAt || sekarang)));
          return (i + 1) + '. @' + String(target).split('@')[0] + ' — sisa ' + Math.ceil(sisa / (60 * 60 * 1000)) + ' jam';
        });
        const mentions = daftar.slice(0, 100).map((data) => data.jid || data.aliases?.[0]).filter(Boolean);
        await balasGrup('📝 *Anggota belum intro (' + daftar.length + '):*\n' + baris.join('\n') + (daftar.length > 100 ? '\n… dan ' + (daftar.length - 100) + ' anggota lain.' : '') + '\n\nTandai manual: *.intro done @user*', mentions);
        return true;
      }
      if (['done', 'selesai'].includes(sub)) {
        if (!targetUser) { await balasGrup('Format: *.intro done @user* (tag/reply anggota).'); return true; }
        const selesai = catatIntroSelesai(jid, targetUser);
        await balasGrup(selesai ? '✅ Intro @' + targetUser.split('@')[0] + ' ditandai selesai.' : 'ℹ️ Anggota itu tidak ada di daftar pending intro.', [targetUser]);
        return true;
      }
      await balasGrup('Gunakan *.intro on/off*, *.intro list*, atau *.intro done @user*. Intro juga terdeteksi otomatis dari format perkenalan.');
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
    if (cmd === 'setexpired') {
      const arg = prm.trim().toLowerCase();
      if (!arg || arg === 'off' || arg === 'mati' || arg === 'permanen' || arg === 'hapus') {
        updG(jid, { expired_date: '' });
        await sock.sendMessage(jid, { text: '✅ Masa aktif grup dibuat *permanen* (tanpa batas expired).' });
        return true;
      }
      if (!tanggalYmdValid(arg)) {
        await sock.sendMessage(jid, { text: 'Format: *.setexpired 2026-12-31* (YYYY-MM-DD) atau *.setexpired off* untuk permanen.' });
        return true;
      }
      updG(jid, { expired_date: arg });
      await sock.sendMessage(jid, { text: '✅ Masa aktif grup diatur sampai *' + arg + '*.\nStatus: ' + teksStatusExpired(getG(jid)) + '\nLewat tanggal itu bot otomatis memberitahu lalu keluar dari grup.' });
      return true;
    }
    if (cmd === 'cehexpired' || cmd === 'expired' || cmd === 'perpanjang') {
      await sock.sendMessage(jid, { text: '🎫 *Masa Aktif Bot di Grup Ini*: ' + teksStatusExpired(st) + '\nUbah (admin grup): *.setexpired 2026-12-31* / *.setexpired off*' });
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

    // 4. Pengaturan WhatsApp ala GroupChat whatsapp-web.js:
    // setMessagesAdminsOnly (.group close/open & .setmsgadmin),
    // setInfoAdminsOnly (.setinfoadmin -> locked/unlocked),
    // setAddMembersAdminsOnly (.setaddadmin -> groupMemberAddMode).
    const ubahSettingWA = async (jalankan, teksSukses) => {
      try {
        await jalankan();
        await balasGrup(teksSukses);
      } catch (e) {
        await balasGrup('❌ Gagal mengubah pengaturan grup: ' + e.message);
      }
      return true;
    };
    if (cmd === 'grup' || cmd === 'group' || cmd === 'setmsgadmin') {
      const arg = prm.toLowerCase();
      if (arg === 'open' || arg === 'buka' || arg === 'off') {
        return ubahSettingWA(() => sock.groupSettingUpdate(jid, 'not_announcement'), '🔓 *Grup Dibuka!* Semua anggota sekarang dapat mengirim pesan.');
      }
      if (arg === 'close' || arg === 'tutup' || arg === 'on') {
        return ubahSettingWA(() => sock.groupSettingUpdate(jid, 'announcement'), '🔒 *Grup Ditutup!* Hanya admin yang dapat mengirim pesan.');
      }
      await balasGrup('Gunakan: *.group open* / *.group close* atau *.setmsgadmin on* / *.setmsgadmin off*');
      return true;
    }
    if (cmd === 'setinfoadmin') {
      const arg = prm.toLowerCase();
      if (arg === 'on' || arg === 'locked' || arg === 'kunci') {
        return ubahSettingWA(() => sock.groupSettingUpdate(jid, 'locked'), '🔒 *Info grup dikunci!* Hanya admin yang bisa mengubah nama/deskripsi/foto grup.');
      }
      if (arg === 'off' || arg === 'unlocked' || arg === 'buka') {
        return ubahSettingWA(() => sock.groupSettingUpdate(jid, 'unlocked'), '🔓 *Info grup dibuka!* Semua anggota bisa mengubah nama/deskripsi/foto grup.');
      }
      await balasGrup('Gunakan: *.setinfoadmin on* atau *.setinfoadmin off*');
      return true;
    }
    if (cmd === 'setaddadmin') {
      const arg = prm.toLowerCase();
      const mode = (arg === 'on' || arg === 'admin') ? 'admin_add' : (arg === 'off' || arg === 'all') ? 'all_member_add' : null;
      if (!mode) {
        await balasGrup('Gunakan: *.setaddadmin on* (hanya admin tambah anggota) atau *.setaddadmin off*');
        return true;
      }
      if (typeof sock.groupMemberAddMode !== 'function') {
        await balasGrup('❌ API groupMemberAddMode tidak tersedia di Baileys versi ini.');
        return true;
      }
      return ubahSettingWA(
        () => sock.groupMemberAddMode(jid, mode),
        mode === 'admin_add' ? '🔒 *Hanya admin* yang sekarang bisa menambahkan anggota baru.' : '🔓 *Semua anggota* sekarang bisa menambahkan anggota baru.'
      );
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
// 5b. Foto Grup (padanan setPicture/deletePicture/getProfilePicUrl wwebjs)
if (cmd === 'gcpic' || cmd === 'fotogrup') {
  try {
    const url = await sock.profilePictureUrl(jid, 'image');
    if (!url) await balasGrup('ℹ️ Grup ini belum punya foto grup.');
    else await sock.sendMessage(jid, { image: { url }, caption: '🖼️ Foto grup *' + meta.subject + '*' }, { quoted: msg });
  } catch (e) {
    await balasGrup('❌ Gagal mengambil foto grup: ' + e.message);
  }
  return true;
}
if (cmd === 'delgcpic' || cmd === 'hapusfotogrup') {
  if (typeof sock.removeProfilePicture !== 'function') {
    await balasGrup('❌ API removeProfilePicture tidak tersedia di Baileys versi ini.');
    return true;
  }
  return ubahSettingWA(() => sock.removeProfilePicture(jid), '🗑️ Foto grup berhasil dihapus.');
}
if (cmd === 'setgcpic' || cmd === 'setfotogrup') {
  const quotedPic = mc.extendedTextMessage?.contextInfo?.quotedMessage;
  const voPic = quotedPic?.viewOnceMessageV2?.message || quotedPic?.viewOnceMessage?.message || quotedPic?.viewOnceMessageV2Extension?.message || quotedPic;
  const nodePic = mc.imageMessage || voPic?.imageMessage || quotedPic?.imageMessage;
  if (!nodePic) {
    await balasGrup('Balas sebuah foto dengan *.setgcpic*, atau kirim foto dengan caption *.setgcpic*');
    return true;
  }
  try {
    const bufFoto = await streamToBuf(await downloadContentFromMessage(nodePic, 'image'));
    await sock.updateProfilePicture(jid, bufFoto);
    await balasGrup('✅ Foto grup berhasil diganti.');
  } catch (e) {
    log('[OPSI 3] Gagal set foto grup: ' + e.message);
    await balasGrup('❌ Gagal mengganti foto grup: ' + e.message);
  }
  return true;
}
// 6. Kontrol Anggota (.add, .kick, .promote, .demote)
const nomorDariToken = (tok) => {
  const n = normalisasiNomor(tok);
  return /^\d{9,15}$/.test(n) ? n + '@s.whatsapp.net' : null;
};
// Aksi peserta massal: satu panggilan groupParticipantsUpdate untuk semua
// target, lalu laporan sukses/gagal per nomor dari status server.
const aksiMember = async (targets, aksi, labelSukses) => {
  const nomorBot = String(sock.user?.id || '').split(':')[0].split('@')[0];
  const dilewati = [];
  const dikirim = targets.filter((t) => {
    const nomorT = t.split('@')[0];
    if (aksi === 'remove' && nomorT && nomorT === nomorBot) { dilewati.push('🤖 Bot sendiri tidak bisa dikeluarkan.'); return false; }
    if (aksi === 'remove' && meta.owner && sameUser({ id: meta.owner, phoneNumber: meta.ownerPn }, t)) { dilewati.push('👑 Owner grup (@' + nomorT + ') tidak bisa dikeluarkan.'); return false; }
    return true;
  });
  if (!dikirim.length) {
    await balasGrup(dilewati.join('\n') || 'ℹ️ Tidak ada target yang valid.');
    return true;
  }
  let hasil;
  try {
    hasil = await jalankanAksiPeserta(sock, jid, dikirim, aksi);
  } catch (e) {
    await balasGrup('❌ Gagal ' + aksi + ' anggota: ' + e.message);
    return true;
  }
  const sukses = hasil.filter((h) => h.status === '200');
  const barisHasil = hasil.map((h) => (h.status === '200' ? '✅ @' + h.jid.split('@')[0] + ' — ' + labelStatusAksiPeserta(h.status) : '❌ @' + h.jid.split('@')[0] + ' — ' + labelStatusAksiPeserta(h.status)));
  const teksHasil = labelSukses + ' (' + sukses.length + '/' + hasil.length + ' berhasil):\n' + barisHasil.concat(dilewati).join('\n');
  await balasGrup(teksHasil, dikirim);
  log('[OPSI 3] Aksi peserta ' + aksi + ' di ' + jid + ': ' + sukses.length + '/' + hasil.length + ' berhasil');
  // Cache metadata tidak lagi akurat setelah anggota berubah.
  invalidasiMetadataGrup(jid);
  return true;
};
if (cmd === 'add') {
  const kandidat = [...mentioned, ...prm.split(/[\s,;]+/).map(nomorDariToken).filter(Boolean)];
  const targets = [...new Set(kandidat)];
  if (!targets.length) {
    await balasGrup('Format: *.add 628xxx* (bisa banyak: *.add 628xxx,628yyy*) — nomor tidak valid.');
    return true;
  }
  return aksiMember(targets, 'add', '➕ Tambah anggota');
}
if (cmd === 'kick' || cmd === 'promote' || cmd === 'demote') {
  if (!targetList.length) {
    await balasGrup(cmd === 'kick' ? 'Format: *.kick @user* (tag/balas pesan user yang dikeluarkan)' : 'Format: *.' + cmd + ' @user* (tag/balas pesan user target)');
    return true;
  }
  const mapAksi = {
    kick: ['remove', '👢 Anggota dikeluarkan'],
    promote: ['promote', '👑 Admin baru'],
    demote: ['demote', '⬇️ Admin dicabut']
  };
  const [aksi, label] = mapAksi[cmd];
  return aksiMember(targetList, aksi, label);
}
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
if (code) await sock.sendMessage(jid, { text: '🔗 Link Grup ' + meta.subject + ':\nhttps://chat.whatsapp.com/' + code }, { quoted: msg });
else await balasGrup('❌ Gagal mengambil link undangan grup ini.');
return true;
}
if (cmd === 'resetlink') {
try {
const kodeBaru = await sock.groupRevokeInvite(jid);
await balasGrup('🔄 Link undangan grup berhasil direset.' + (kodeBaru ? '\n🔗 Link baru:\nhttps://chat.whatsapp.com/' + kodeBaru : '\nAmbil link baru dengan *.linkgc*'));
} catch (e) {
await balasGrup('❌ Gagal mereset link undangan: ' + e.message);
}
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
// 8b. Permintaan gabung (padanan get/approve/rejectGroupMembershipRequests,
// juga tersedia via .panel requests/approve/reject)
if (cmd === 'requests' || cmd === 'requestlist' || cmd === 'joinrequests') {
  try {
    const targets = await daftarRequest(sock, jid);
    if (!targets.length) await balasGrup('ℹ️ Tidak ada permintaan gabung yang pending.');
    else await balasGrup('📥 *Permintaan gabung pending (' + targets.length + '):*\n' + targets.map((t, i) => (i + 1) + '. @' + t.split('@')[0]).join('\n') + '\n\nSetujui: *.approverequest @user* / *.approverequest semua*, tolak: *.rejectrequest @user*', targets);
  } catch (e) {
    await balasGrup('❌ Gagal mengambil permintaan gabung: ' + e.message);
  }
  return true;
}
if (cmd === 'approverequest' || cmd === 'rejectrequest') {
  try {
    // Tanpa tag: approverequest menyetujui semua pending; rejectrequest wajib tag target.
    const targets = targetList.length ? targetList : (cmd === 'approverequest' ? await daftarRequest(sock, jid) : []);
    if (!targets.length) {
      await balasGrup(cmd === 'approverequest' ? 'ℹ️ Tidak ada permintaan gabung yang pending. Format: *.approverequest @user* atau *.approverequest semua*' : 'Format: *.rejectrequest @user* (tag/balas pesan user yang ditolak)');
      return true;
    }
    await aksiRequests(sock, jid, targets, cmd === 'approverequest' ? 'approve' : 'reject');
    await balasGrup('✅ ' + targets.length + ' permintaan gabung ' + (cmd === 'approverequest' ? 'disetujui' : 'ditolak') + '.', targets);
  } catch (e) {
    await balasGrup('❌ Gagal memproses permintaan gabung: ' + e.message);
  }
  return true;
}
// 8c. Buat / gabung / daftar grup (padanan Client.createGroup & acceptInvite wwebjs)
if (cmd === 'creategroup' || cmd === 'buatgrup') {
  const [namaRaw, pesertaRaw] = prm.split('|').map((s) => (s || '').trim());
  const peserta = [...new Set((pesertaRaw || '').split(/[\s,;]+/).map(nomorDariToken).filter(Boolean))];
  if (!namaRaw || !peserta.length) {
    await balasGrup('Format: *.creategroup Nama Grup | 628xxx,628yyy* — nama & minimal 1 nomor peserta wajib diisi.');
    return true;
  }
  try {
    const metaBaru = await sock.groupCreate(namaRaw, peserta);
    const gidBaru = metaBaru?.id;
    let linkBaru = '';
    if (gidBaru) {
      const kodeBaru = await sock.groupInviteCode(gidBaru).catch(() => null);
      if (kodeBaru) linkBaru = '\n🔗 Link grup baru:\nhttps://chat.whatsapp.com/' + kodeBaru;
      await sock.sendMessage(gidBaru, { text: '👋 Grup baru *' + namaRaw + '* dibuat oleh @' + sender.split('@')[0] + ' dibantu bot. Selamat datang!', mentions: [sender] }).catch(() => {});
    }
    await balasGrup('✅ Grup *' + namaRaw + '* berhasil dibuat' + (gidBaru ? ' (ID: ' + gidBaru + ')' : '') + '.\n👥 Anggota awal: ' + (metaBaru?.participants?.length ?? '?') + linkBaru);
  } catch (e) {
    await balasGrup('❌ Gagal membuat grup: ' + e.message);
  }
  return true;
}
if (cmd === 'joingroup' || cmd === 'gabunggrup') {
  const kode = kodeInviteDariTeks(prm);
  if (!kode) {
    await balasGrup('Format: *.joingroup <link/kode undangan>* — contoh: *.joingroup https://chat.whatsapp.com/AbCdEf...*');
    return true;
  }
  try {
    const gidGabung = await sock.groupAcceptInvite(kode);
    let subjekGabung = gidGabung || kode;
    if (gidGabung) {
      const metaGabung = await ambilMetadataGrup(sock, gidGabung).catch(() => null);
      if (metaGabung?.subject) subjekGabung = metaGabung.subject;
    }
    await balasGrup('✅ Bot berhasil bergabung ke grup *' + subjekGabung + '*' + (gidGabung ? ' (' + gidGabung + ')' : '') + '.');
  } catch (e) {
    await balasGrup('❌ Gagal bergabung ke grup: ' + e.message);
  }
  return true;
}
if (cmd === 'listgroups' || cmd === 'daftargrup') {
  try {
    const semuaGrup = await sock.groupFetchAllParticipating();
    const arrGrup = Object.values(semuaGrup || {});
    if (!arrGrup.length) {
      await balasGrup('ℹ️ Bot belum masuk grup mana pun.');
      return true;
    }
    const barisGrup = arrGrup.slice(0, 30).map((g, i) => (i + 1) + '. *' + (g.subject || g.id) + '* — ' + (g.participants?.length ?? g.size ?? '?') + ' anggota\n   ID: ' + g.id).join('\n');
    await balasGrup('📋 *Daftar grup bot (' + arrGrup.length + ' grup):*\n' + barisGrup + (arrGrup.length > 30 ? '\n…dan ' + (arrGrup.length - 30) + ' grup lain.' : '') + '\n\nLink undangan sebuah grup: ketik *.linkgc* di dalam grup itu.');
  } catch (e) {
    await balasGrup('❌ Gagal mengambil daftar grup: ' + e.message);
  }
  return true;
}
// 9. Info Pengaturan Grup
if (cmd === 'infogrup') {
const info = [
'⚙️ PENGATURAN GRUP: ' + meta.subject + '',
'• Total Anggota : ' + meta.participants.length,
'• Jumlah Admin  : ' + meta.participants.filter((p) => p.admin).length,
'• Dibuat        : ' + (meta.creation ? new Date(meta.creation * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-'),
'• Deskripsi     : ' + ((meta.desc || '-').slice(0, 120)),
'• Pesan (WA)    : ' + (meta.announce ? 'admin saja' : 'semua anggota'),
'• Info Grup (WA): ' + (meta.restrict ? 'admin saja' : 'semua anggota'),
'• Tambah Anggota: ' + (meta.memberAddMode ? 'semua anggota' : 'admin saja'),
'•🎫 Persetujuan Gabung: ' + (meta.joinApprovalMode ? 'ON' : 'OFF'),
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
'• Wajib Intro   : ' + (st.intro_required ? 'ON' : 'OFF') + ' • Pending: ' + Object.keys(st.intro_pending || {}).length,
'• Masa Aktif    : ' + teksStatusExpired(st),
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
// Bot bukan admin terverifikasi sudah ditahan di gate atas; di sini moderasi
// hanya jalan bila bot TERBUKTI admin. Status tak diketahui (null) tidak
// boleh menumpuk warn yang tidak pernah bisa dieksekusi — lewati moderasi,
// tapi handler lain tetap boleh memproses pesan ini.
if (botAdmin !== true) return false;
// =====================================================================
// MODERASI OTOMATIS UNTUK ANGGOTA NON-ADMIN
// =====================================================================
const ctx = mc.extendedTextMessage?.contextInfo || mc.imageMessage?.contextInfo || mc.videoMessage?.contextInfo || mc.documentMessage?.contextInfo || {};
// Pesan perintah bot (!s/!a/!wiki/.menu/.panel/...) jangan sampai kena moderasi.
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
  // Approve permintaan gabung hanya bisa dilakukan bila bot admin di grup ini.
  if (botAdalahAdmin(await ambilMetadataGrup(sock, jid), sock) === false) return;
  try {
    await aksiRequests(sock, jid, [participant], 'approve');
    log('[OPSI 3] Auto-approve permintaan gabung @' + participant.split('@')[0] + ' di ' + jid);
  } catch (e) {
    log('[OPSI 3] Auto-approve gagal untuk @' + participant.split('@')[0] + ' di ' + jid + ': ' + e.message);
  }
}

async function prosesIntroKedaluwarsa(sock, log = console.log, sekarang = Date.now()) {
  const c = loadG();
  let berubah = false;
  let dikeluarkan = 0;
  for (const [jidGrup, st] of Object.entries(c)) {
    const pending = st?.intro_pending;
    if (!jidGrup.endsWith('@g.us') || st?.is_allowed === false || grupSudahExpired(st) || !st?.intro_required || !pending || typeof pending !== 'object' || Array.isArray(pending)) continue;
    const sudahHabis = Object.entries(pending).filter(([, data]) => {
      const masuk = Number(data?.joinedAt);
      const dicoba = Number(data?.terakhirCoba || 0);
      return Number.isFinite(masuk) && sekarang - masuk >= INTRO_TUNGGU_MS && sekarang - dicoba >= INTRO_RETRY_MS;
    });
    if (!sudahHabis.length) continue;
    const meta = await ambilMetadataGrup(sock, jidGrup).catch(() => null);
    if (!meta || botAdalahAdmin(meta, sock) !== true) continue;
    for (const [kunci, data] of sudahHabis) {
      const alias = Array.isArray(data.aliases) && data.aliases.length ? data.aliases : [data.jid || kunci];
      const part = meta.participants?.find((p) => alias.some((a) => sameUser(p, a)));
      if (!part || part.admin) {
        delete pending[kunci];
        berubah = true;
        continue;
      }
      const target = part.id || part.jid || part.lid || part.phoneNumber || data.jid || alias[0];
      try {
        const hasil = await jalankanAksiPeserta(sock, jidGrup, [target], 'remove');
        const status = String(hasil[0]?.status || '200');
        if (status === '200') {
          await sock.sendMessage(jidGrup, { text: '⛔ @' + target.split('@')[0] + ' dikeluarkan otomatis karena belum menyelesaikan intro dalam 24 jam.', mentions: [target] }).catch(() => {});
          delete pending[kunci];
          berubah = true;
          dikeluarkan++;
          log('[OPSI 3] AUTO-KICK belum intro ' + target + ' dari ' + jidGrup);
        } else {
          data.terakhirCoba = sekarang;
          berubah = true;
          log('[OPSI 3] Gagal kick belum intro ' + target + ' dari ' + jidGrup + ' (status ' + status + ')');
        }
      } catch (e) {
        data.terakhirCoba = sekarang;
        berubah = true;
        log('[OPSI 3] Gagal kick belum intro ' + target + ' dari ' + jidGrup + ': ' + e.message);
      }
    }
    if (!Object.keys(pending).length) st.intro_pending = {};
  }
  if (berubah) saveG(c);
  return dikeluarkan;
}

async function prosesMemberGrup(sock, { id, participants, action }) {
  invalidasiMetadataGrup(id);
  const meta = await ambilMetadataGrup(sock, id);
  const st = getG(id, meta?.subject || null);
  if (!st.is_allowed) return;
  // Bot terverifikasi BUKAN admin: jangan kirim welcome/leave, lacak intro,
  // auto-kick, atau auto-approve di grup ini.
  if (botAdalahAdmin(meta, sock) === false) return;
  const gn = (meta?.subject || '').trim() || st.group_name || id;
  let configIntroBerubah = false;
  if (!st.intro_pending || typeof st.intro_pending !== 'object' || Array.isArray(st.intro_pending)) st.intro_pending = {};
  for (const u of participants || []) {
    const aliases = daftarAliasPeserta(u);
    const jidUser = aliases[0] || (typeof u === 'string' ? u : '');
    if (!jidUser) continue;
    const tag = jidUser.split('@')[0];
    if (action === 'join_request') {
      if (st.auto_approve) await aksiRequests(sock, id, [jidUser], 'approve').catch(() => {});
      continue;
    }
    if (action === 'add' && st.intro_required) {
      const part = meta.participants?.find((p) => aliases.some((a) => sameUser(p, a)));
      const isAdminBaru = Boolean(part?.admin);
      const botUser = sock?.user && sameUser({ id: sock.user.id, lid: sock.user.lid, phoneNumber: sock.user.phoneNumber }, jidUser);
      if (!isAdminBaru && !botUser && !cariPendingIntro(st.intro_pending, jidUser)) {
        const key = kunciIntro(jidUser);
        st.intro_pending[key] = { jid: jidUser, aliases, nama: String(part?.name || part?.notify || '').slice(0, 100), joinedAt: Date.now(), terakhirCoba: 0 };
        // Tulis sebelum mengirim welcome (operasi jaringan yang bisa gagal),
        // supaya pending tidak hilang bila proses mati di tengah event join.
        saveG(loadG());
        configIntroBerubah = false;
      }
    }
    if (action === 'remove') {
      const cocok = cariPendingIntro(st.intro_pending, jidUser);
      if (cocok) { delete st.intro_pending[cocok.kunci]; configIntroBerubah = true; }
    }
    if (action === 'add' && st.welcome_msg) await sock.sendMessage(id, { text: isiTemplatePesan(st.welcome_msg, tag, gn), mentions: [jidUser] }).catch(() => {});
    if (action === 'remove' && st.leave_msg) await sock.sendMessage(id, { text: isiTemplatePesan(st.leave_msg, tag, gn), mentions: [jidUser] }).catch(() => {});
  }
  if (configIntroBerubah) saveG(loadG());
}

module.exports = { loadG, getG, updG, saveG, peekG, namaGrupBermakna, sameUser, normJid, prosesGrup, prosesMenuPrivat, teksMenuWA, prosesMemberGrup, prosesPesanDihapus, prosesPermintaanGabung, ambilMetadataGrup, invalidasiMetadataGrup, botAdalahAdmin, labelStatusAksiPeserta, jalankanAksiPeserta, kodeInviteDariTeks, grupSudahExpired, tanggalAkhirExpired, teksStatusExpired, tanganiGrupExpired, prosesGrupKedaluwarsa, prosesIntroKedaluwarsa, pesanIntroTerdeteksi, DEFAULT_BADWORDS, PESAN_WELCOME_BAWAAN, PESAN_LEAVE_BAWAAN, isiTemplatePesan, migrasiTemplateGrup };
