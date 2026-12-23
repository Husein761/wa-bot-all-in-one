'use strict';
// jarvis_tools.js — registry tool J.A.R.V.I.S (satu-satunya jalur aksi agen).
// Setiap tool punya tingkat risiko:
//   'baca'  : aman, tidak mengubah apa pun
//   'tulis' : mengubah file/konfigurasi (sebagian minta konfirmasi)
//   'bahaya': kirim pesan massal/spam/broadcast/keluarkan anggota (khusus owner)
// Tool WA membutuhkan ctx.sock; tanpa itu mengembalikan pesan "Butuh WhatsApp".
const fs = require('fs');
const path = require('path');
const { jidDariTarget, tanggalYmdValid, ambilStatistik, normalisasiNomor } = require('./util');
const {
  loadG, getG, updG, peekG, ambilMetadataGrup, botAdalahAdmin,
  jalankanAksiPeserta, namaGrupBermakna,
  PESAN_WELCOME_BAWAAN, PESAN_LEAVE_BAWAAN
} = require('./opsi3_grup');
const { kirimPesanAman } = require('./opsi1_pesan');
const { kirimSpam, hentikanSemuaSpam, adaSpamAktif, spinTeks } = require('./opsi5_spam');
const {
  daftarSemuaGrup, kirimBroadcast, jadwalBroadcast,
  tambahJadwal, hapusJadwal, validasiJam, pastikanTimerJadwal
} = require('./opsi16_broadcast');
const { buatBackup } = require('./opsi11_backup');
const dokter = require('./jarvis_dokter');

const ROOT = __dirname;

// Field boolean yang boleh diubah lewat atur_grup (cermin FITUR_PANEL + 2).
const FIELD_BOOLEAN_GRUP = [
  'is_allowed', 'ai_auto',
  'anti_link', 'anti_channel', 'anti_forward', 'anti_virtex', 'anti_spam', 'anti_toxic',
  'anti_sticker', 'anti_media', 'anti_mention', 'anti_telp', 'anti_emoji', 'anti_delete',
  'kick_link', 'kick_channel', 'kick_forward', 'kick_virtex', 'kick_spam', 'kick_toxic',
  'kick_sticker', 'kick_media', 'kick_mention', 'kick_telp', 'kick_emoji', 'auto_approve', 'intro_required'
];

// Alias kata pengguna -> field config grup.
const ALIAS_FIELD_GRUP = {
  antilink: 'anti_link', 'anti link': 'anti_link',
  antichannel: 'anti_channel', 'anti channel': 'anti_channel',
  antiforward: 'anti_forward', 'anti forward': 'anti_forward',
  antivirtex: 'anti_virtex', 'anti virtex': 'anti_virtex',
  antispam: 'anti_spam', 'anti spam': 'anti_spam',
  antitoxic: 'anti_toxic', 'anti toxic': 'anti_toxic',
  antisticker: 'anti_sticker', 'anti sticker': 'anti_sticker',
  antimedia: 'anti_media', 'anti media': 'anti_media',
  antimention: 'anti_mention', 'anti mention': 'anti_mention',
  antitelp: 'anti_telp', antitelepon: 'anti_telp', 'anti telp': 'anti_telp', antinomor: 'anti_telp', 'anti nomor': 'anti_telp',
  antiemoji: 'anti_emoji', antiemote: 'anti_emoji', 'anti emoji': 'anti_emoji',
  antidelete: 'anti_delete', 'anti delete': 'anti_delete',
  kicklink: 'kick_link', 'kick link': 'kick_link',
  kickchannel: 'kick_channel', 'kick channel': 'kick_channel',
  kickforward: 'kick_forward', 'kick forward': 'kick_forward',
  kickvirtex: 'kick_virtex', 'kick virtex': 'kick_virtex',
  kickspam: 'kick_spam', 'kick spam': 'kick_spam',
  kicktoxic: 'kick_toxic', 'kick toxic': 'kick_toxic',
  kicksticker: 'kick_sticker', 'kick sticker': 'kick_sticker',
  kickmedia: 'kick_media', 'kick media': 'kick_media',
  kickmention: 'kick_mention', 'kick mention': 'kick_mention',
  kicktelp: 'kick_telp', kicktelepon: 'kick_telp', kicknomor: 'kick_telp', 'kick nomor': 'kick_telp',
  kickemoji: 'kick_emoji', kickemote: 'kick_emoji', 'kick emoji': 'kick_emoji',
  autoapprove: 'auto_approve', autoterima: 'auto_approve', autoaccept: 'auto_approve',
  'auto approve': 'auto_approve', 'auto terima': 'auto_approve',
  intro: 'intro_required', 'wajib intro': 'intro_required',
  welcome: 'welcome',
  ai: 'ai_auto', 'ai auto': 'ai_auto', aiauto: 'ai_auto',
  bot: 'is_allowed', 'izin bot': 'is_allowed',
  maxwarn: 'max_warns', 'max warn': 'max_warns', max_warns: 'max_warns',
  badwords: 'badwords', badword: 'badwords',
  expired: 'expired_date', 'masa aktif': 'expired_date', expired_date: 'expired_date',
  welcome_msg: 'welcome_msg', wc: 'welcome_msg', setwelcome: 'welcome_msg',
  leave_msg: 'leave_msg', leave: 'leave_msg', setleave: 'leave_msg'
};

const TOOLS = new Map();

function daftarkan(tool) {
  if (!tool || !tool.nama || typeof tool.jalankan !== 'function') throw new Error('definisi tool tidak valid');
  TOOLS.set(tool.nama, tool);
}
function ambilTool(nama) {
  return TOOLS.get(String(nama || '').trim().toLowerCase()) || null;
}
function daftarTool() {
  return [...TOOLS.values()].map((t) => ({
    nama: t.nama, label: t.label, deskripsi: t.deskripsi,
    parameter: t.parameter || [], risiko: t.risiko, butuhWA: Boolean(t.butuhWA),
    konfirmasi: toolKonfirmasi(t)
  }));
}
function toolKonfirmasi(t) {
  return t.konfirmasi !== undefined ? Boolean(t.konfirmasi) : (t.risiko === 'tulis' || t.risiko === 'bahaya');
}

function ikonRisiko(r) {
  return r === 'bahaya' ? '🔴' : r === 'tulis' ? '🟡' : '🟢';
}

function teksBantuan() {
  const baris = ['🤖 *J.A.R.V.I.S — DAFTAR TOOL*'];
  const grup = { baca: 'BACA (aman)', tulis: 'TULIS (konfirmasi)', bahaya: 'BAHASAYA (khusus owner, konfirmasi)' };
  for (const level of ['baca', 'tulis', 'bahaya']) {
    const daftar = daftarTool().filter((t) => t.risiko === level);
    if (!daftar.length) continue;
    baris.push('\n' + ikonRisiko(level) + ' *' + grup[level] + '*');
    for (const t of daftar) {
      const param = (t.parameter || []).map((p) => p.nama + (p.wajib ? '' : '?')).join(', ');
      baris.push('• *' + t.nama + '*' + (param ? ' (' + param + ')' : '') + ' — ' + t.deskripsi);
    }
  }
  baris.push('\nContoh: "diagnosa", "perbaiki", "aktifkan antilink di grup ini", "kirim pesan ke 628xxx: halo", "spam 5x ke 628xxx: tes", "broadcast: info penting".');
  baris.push('Format eksplisit: tool key=value, mis. kirim_pesan target=628123456789 pesan="halo" jumlah=2');
  return baris.join('\n');
}

// ---------- Helper keamanan & format ----------

// Batasi akses file hanya di dalam root proyek, bukan folder sensitif/berat.
function pathAman(rel, root = ROOT) {
  const rootAbs = path.resolve(root);
  const target = path.resolve(rootAbs, String(rel || '').trim());
  if (!target.startsWith(rootAbs + path.sep)) return null;
  const relPosix = path.relative(rootAbs, target).split(path.sep).join('/');
  if (/(^|\/)(node_modules|\.git|sessions|backup|hasil_osint|hasil_video|hasil_adb|temp)(\/|$)/.test(relPosix)) return null;
  return { abs: target, rel: relPosix };
}

function ekstensiBolehBaca(rel) {
  const base = path.basename(rel);
  if (base === '.env' || base.startsWith('.env.')) return true;
  return /\.(js|json|md|txt|yml|yaml|sh|html|css|csv)$/i.test(base);
}
function ekstensiBolehUbah(rel) {
  const base = path.basename(rel);
  if (base === '.env' || base.startsWith('.env.')) return true;
  return /\.(js|json|md|txt|yml|yaml|sh|html|css)$/i.test(base);
}

function escapeRegex(teks) {
  return String(teks).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function daftarGrupCfg() {
  return loadG() || {};
}

async function daftarGrupAktif(sock) {
  const ids = await daftarSemuaGrup(sock);
  const hasil = [];
  for (const jid of ids) {
    const meta = await ambilMetadataGrup(sock, jid).catch(() => null);
    const cfg = peekG(jid) || {};
    const admin = meta ? botAdalahAdmin(meta, sock) : null;
    hasil.push({
      jid,
      nama: (meta && meta.subject) || cfg.group_name || jid,
      admin,
      cfg
    });
  }
  return hasil;
}

async function cariGrup(sock, target, ctx = {}) {
  const t = String(target || '').trim();
  const konteksGrup = ctx.jid && String(ctx.jid).endsWith('@g.us') ? String(ctx.jid) : '';
  if (!t || /^(ini|grup ini|sini|grup|current)$/i.test(t)) return konteksGrup;
  if (/^[0-9A-Za-z._-]+@g\.us$/.test(t)) return t;
  if (!sock) return '';
  const digit = String(t).replace(/\D/g, '');
  if (digit.length >= 9 && digit.length <= 15) return digit + '@g.us';
  const q = t.toLowerCase();
  try {
    for (const g of await daftarGrupAktif(sock)) {
      if (String(g.nama || '').toLowerCase().includes(q) || String(g.jid).toLowerCase().includes(q)) return g.jid;
      if (String(g.cfg.group_name || '').toLowerCase().includes(q)) return g.jid;
    }
  } catch (_) {}
  return '';
}

function ringkasCfg(jid, st) {
  const s = (v) => (v ? 'ON' : 'OFF');
  const aktifAnti = FIELD_BOOLEAN_GRUP.filter((f) => f.startsWith('anti_') && st[f]).map((f) => f.replace('anti_', ''));
  const aktifKick = FIELD_BOOLEAN_GRUP.filter((f) => f.startsWith('kick_') && st[f]).map((f) => f.replace('kick_', ''));
  return [
    '• JID: ' + jid,
    '• Bot aktif (is_allowed): ' + s(st.is_allowed),
    '• AI auto: ' + s(st.ai_auto) + ' • Auto approve: ' + s(st.auto_approve) + ' • Anti delete: ' + s(st.anti_delete),
    '• Intro wajib: ' + s(st.intro_required) + ' • Pending intro: ' + Object.keys(st.intro_pending || {}).length,
    '• Anti: ' + (aktifAnti.length ? aktifAnti.join(', ') : '(tidak ada)'),
    '• Kick: ' + (aktifKick.length ? aktifKick.join(', ') : '(tidak ada)'),
    '• Max warn: ' + (st.max_warns || 3) + 'x • Expired: ' + (st.expired_date || 'permanen'),
    '• Welcome: ' + (st.welcome_msg ? 'ON' : 'OFF') + ' • Leave: ' + (st.leave_msg ? 'ON' : 'OFF') + ' • Badwords: ' + (st.badwords ? st.badwords.split(',').filter(Boolean).length + ' kata' : 'default')
  ].join('\n');
}

function normalOnOff(nilai) {
  if (typeof nilai === 'boolean') return nilai;
  const s = String(nilai == null ? '' : nilai).trim().toLowerCase();
  if (['on', '1', 'true', 'ya', 'aktif', 'aktifkan', 'nyalakan', 'enable', 'enabled', 'hidup'].includes(s)) return true;
  if (['off', '0', 'false', 'tidak', 'nonaktif', 'non-aktif', 'matikan', 'disable', 'disabled', 'mati'].includes(s)) return false;
  return null;
}

function cekArgWajib(tool, arg) {
  for (const p of tool.parameter || []) {
    if (p.wajib && (arg[p.nama] === undefined || arg[p.nama] === null || String(arg[p.nama]).trim() === '')) {
      return 'Parameter wajib *' + p.nama + '* belum diisi untuk tool ' + tool.nama + '.';
    }
  }
  return '';
}

function izinTool(tool, ctx) {
  if (!ctx.dariWA) return { ok: true };
  if (tool.nama === 'info_grup' || tool.nama === 'atur_grup') {
    if (ctx.owner || ctx.adminGrup) return { ok: true };
    return { ok: false, alasan: '⛔ Hanya owner atau admin grup yang bisa menjalankan perintah ini.' };
  }
  if (!ctx.owner) return { ok: false, alasan: '⛔ Perintah JARVIS ini khusus owner bot (isi OWNER_NUMBER di .env).' };
  return { ok: true };
}

// Eksekusi satu tool. Mengembalikan { ok, teks, data?, batal? }.
async function jalankanTool(nama, arg = {}, ctx = {}) {
  const tool = ambilTool(nama);
  if (!tool) return { ok: false, teks: '❌ Tool tidak dikenal: ' + nama + '. Ketik "bantuan" untuk daftar tool.' };
  const input = arg && typeof arg === 'object' ? arg : {};
  const izin = izinTool(tool, ctx);
  if (!izin.ok) return { ok: false, teks: izin.alasan };

  const kurang = cekArgWajib(tool, input);
  if (kurang) return { ok: false, teks: '⚠️ ' + kurang };

  if (tool.butuhWA && !ctx.sock) {
    return { ok: false, teks: '⚠️ Tool *' + tool.nama + '* butuh WhatsApp terhubung (status ONLINE). Hubungkan perangkat lewat menu [6] dulu.' };
  }

  if (toolKonfirmasi(tool) && !ctx.dikonfirmasi) {
    if (typeof ctx.konfirmasi !== 'function') {
      return { ok: false, batal: true, teks: '⏸️ Aksi *' + tool.nama + '* butuh konfirmasi, tetapi kanal ini tidak mendukung konfirmasi.' };
    }
    const setuju = await ctx.konfirmasi(tool.deskripsi + '\nInput: ' + JSON.stringify(input).slice(0, 300));
    if (!setuju) return { ok: false, batal: true, teks: '⏹️ Dibatalkan oleh pengguna.' };
  }

  try {
    const hasil = await tool.jalankan(ctx, input);
    if (!hasil || typeof hasil !== 'object') return { ok: true, teks: String(hasil || '') };
    return { ok: hasil.ok !== false, teks: String(hasil.teks || ''), data: hasil.data, batal: Boolean(hasil.batal) };
  } catch (e) {
    return { ok: false, teks: '❌ Tool ' + tool.nama + ' gagal: ' + e.message };
  }
}

// =====================================================================
// TOOL: DIAGNOSA & PERBAIKAN (dokter perangkat)
// =====================================================================

daftarkan({
  nama: 'diagnosa', label: 'Diagnosa instalasi', risiko: 'baca', butuhWA: false,
  deskripsi: 'Periksa kesehatan instalasi bot (Node, dependensi, .env, sesi WA, config, folder, binary opsional, disk).',
  parameter: [],
  async jalankan(ctx, arg) {
    const opsi = Object.assign({}, ctx.dokterOpsi || {}, { rootDir: ctx.rootDir || ROOT });
    if (arg.biner === false || arg.biner === 'false') opsi.cekBiner = false;
    const hasil = await dokter.diagnosa(opsi);
    return { ok: hasil.ok, teks: dokter.formatDiagnosa(hasil), data: hasil };
  }
});

daftarkan({
  nama: 'perbaiki', label: 'Perbaiki otomatis', risiko: 'tulis', butuhWA: false, konfirmasi: true,
  deskripsi: 'Perbaiki masalah yang bisa diotomatiskan: buat folder/config, perbaiki izin file, reset config rusak, pasang dependensi (instal=true).',
  parameter: [{ nama: 'instal', wajib: false, keterangan: 'true untuk menjalankan npm install bila dependensi hilang' }],
  async jalankan(ctx, arg) {
    const opsi = Object.assign({}, ctx.dokterOpsi || {}, {
      rootDir: ctx.rootDir || ROOT,
      izinkanInstal: arg.instal === true || arg.instal === 'true' || ctx.izinkanInstal === true
    });
    if (arg.biner === false || arg.biner === 'false') opsi.cekBiner = false;
    const hasil = await dokter.perbaiki(opsi);
    return { ok: hasil.gagal.length === 0, teks: dokter.formatPerbaikan(hasil), data: hasil };
  }
});

daftarkan({
  nama: 'cek_sintaks', label: 'Cek sintaks JS', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Periksa sintaks semua file JS proyek dengan node --check.',
  parameter: [],
  async jalankan(ctx) {
    const hasil = await dokter.cekSintaks(ctx.dokterOpsi || { rootDir: ctx.rootDir || ROOT });
    return { ok: hasil.ok, teks: dokter.formatSintaks(hasil), data: hasil };
  }
});

daftarkan({
  nama: 'jalankan_tes', label: 'Jalankan tes', risiko: 'baca', butuhWA: false, konfirmasi: true,
  deskripsi: 'Jalankan unit test (npm test) dan tampilkan ringkasan lulus/gagal.',
  parameter: [],
  async jalankan(ctx) {
    const hasil = await dokter.jalankanTes(ctx.dokterOpsi || { rootDir: ctx.rootDir || ROOT });
    return { ok: hasil.ok, teks: dokter.formatTes(hasil), data: hasil };
  }
});

daftarkan({
  nama: 'pasang_dependensi', label: 'Pasang dependensi', risiko: 'tulis', butuhWA: false, konfirmasi: true,
  deskripsi: 'Jalankan npm install untuk memasang dependensi yang hilang (butuh internet).',
  parameter: [],
  async jalankan(ctx) {
    const root = ctx.rootDir || ROOT;
    const cmd = (ctx.dokterOpsi && ctx.dokterOpsi.jalankan) || dokter.jalankan;
    const r = await cmd(ctx.npm || 'npm', ['install', '--no-audit', '--no-fund'], { cwd: root, timeoutMs: 300000 });
    return {
      ok: r.ok,
      teks: r.ok ? '✅ npm install selesai. Jalankan "diagnosa" untuk memastikan.' : '❌ npm install gagal: ' + (r.error || (r.stderr || '').split('\n').slice(-3).join(' ')).slice(0, 300),
      data: r
    };
  }
});

// =====================================================================
// TOOL: STATUS & FITUR BOT
// =====================================================================

daftarkan({
  nama: 'status_bot', label: 'Status bot', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Lihat status koneksi, akun, uptime, statistik, jumlah grup, jadwal, dan spam aktif.',
  parameter: [],
  async jalankan(ctx) {
    const st = typeof ctx.getStatus === 'function' ? (ctx.getStatus() || {}) : {};
    const stat = ambilStatistik();
    const jmlGrup = Object.keys(daftarGrupCfg()).length;
    const baris = [
      '🤖 *STATUS BOT*',
      '• Status: ' + (st.status || (ctx.sock ? 'Terhubung' : 'Belum terhubung')),
      '• Akun: ' + (st.akun || (ctx.sock?.user?.id ? String(ctx.sock.user.id).split(':')[0] : '-')),
      '• Uptime: ' + Math.round(process.uptime()) + ' dtk • RAM: ' + (process.memoryUsage().rss / 1048576).toFixed(0) + ' MB',
      '• Grup terconfig: ' + jmlGrup + ' • Jadwal broadcast: ' + jadwalBroadcast.size + ' • Spam aktif: ' + (adaSpamAktif() ? 'ya' : 'tidak'),
      '• Statistik: pesan ' + stat.pesan + ' • stiker ' + stat.stiker + ' • AI ' + stat.ai + ' • games ' + stat.games + ' • broadcast ' + stat.broadcast + ' • error ' + stat.error
    ];
    return { ok: true, teks: baris.join('\n'), data: { status: st, statistik: stat } };
  }
});

daftarkan({
  nama: 'statistik', label: 'Statistik sesi', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan counter aktivitas bot sejak start (pesan, stiker, AI, games, broadcast, error, dll).',
  parameter: [],
  async jalankan() {
    const stat = ambilStatistik();
    const baris = ['📊 *STATISTIK SEJAK START*'];
    for (const [k, v] of Object.entries(stat)) baris.push('• ' + k + ': ' + v);
    return { ok: true, teks: baris.join('\n'), data: stat };
  }
});

daftarkan({
  nama: 'bantuan', label: 'Bantuan tool', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan daftar tool JARVIS beserta contoh perintah.',
  parameter: [],
  async jalankan() {
    return { ok: true, teks: teksBantuan() };
  }
});

// =====================================================================
// TOOL: MANAJEMEN GRUP WHATSAPP
// =====================================================================

daftarkan({
  nama: 'daftar_grup', label: 'Daftar grup', risiko: 'baca', butuhWA: true, konfirmasi: false,
  deskripsi: 'Tampilkan grup WhatsApp yang diikuti bot beserta status admin bot dan ringkasan config.',
  parameter: [],
  async jalankan(ctx) {
    const daftar = await daftarGrupAktif(ctx.sock);
    if (!daftar.length) return { ok: false, teks: 'ℹ️ Bot belum tergabung di grup mana pun.' };
    const baris = ['👥 *DAFTAR GRUP (' + daftar.length + ')*'];
    for (const g of daftar.slice(0, 40)) {
      const konfig = peekG(g.jid);
      const tanda = g.admin === true ? '👑 admin' : g.admin === false ? 'bukan admin' : '?';
      const status = konfig ? (konfig.is_allowed ? 'bot ON' : 'bot OFF') : 'belum diatur';
      baris.push('• *' + g.nama + '* — ' + g.jid + ' (' + tanda + ', ' + status + ')');
    }
    if (daftar.length > 40) baris.push('… dan ' + (daftar.length - 40) + ' grup lain');
    return { ok: true, teks: baris.join('\n'), data: daftar };
  }
});

daftarkan({
  nama: 'info_grup', label: 'Info grup', risiko: 'baca', butuhWA: true, konfirmasi: false,
  deskripsi: 'Tampilkan pengaturan modul/anti/kick/welcome sebuah grup (default: grup ini).',
  parameter: [{ nama: 'grup', wajib: false, keterangan: 'JID/nama/nomor grup; kosong = grup ini' }],
  async jalankan(ctx, arg) {
    const jid = await cariGrup(ctx.sock, arg.grup, ctx);
    if (!jid) return { ok: false, teks: '❌ Grup tidak ditemukan. Sebutkan JID (@g.us), nomor, atau nama grup.' };
    const meta = await ambilMetadataGrup(ctx.sock, jid).catch(() => null);
    const st = getG(jid, meta && meta.subject);
    const admin = meta ? botAdalahAdmin(meta, ctx.sock) : null;
    const baris = [
      '⚙️ *INFO GRUP*',
      '• Nama: ' + ((meta && meta.subject) || st.group_name || jid),
      '• Bot admin: ' + (admin === true ? 'ya' : admin === false ? 'tidak' : 'tidak diketahui'),
      ringkasCfg(jid, st)
    ];
    return { ok: true, teks: baris.join('\n'), data: { jid, meta, config: st } };
  }
});

daftarkan({
  nama: 'atur_grup', label: 'Atur grup', risiko: 'tulis', butuhWA: true, konfirmasi: false,
  deskripsi: 'Ubah pengaturan grup: field (anti_link, anti_toxic, kick_link, is_allowed, ai_auto, intro_required, welcome, max_warns, expired_date, badwords, welcome_msg, leave_msg, ...) + nilai on/off/angka/teks. Bisa juga lewat pengaturan={...}.',
  parameter: [
    { nama: 'grup', wajib: false, keterangan: 'JID/nama/nomor grup; kosong = grup ini' },
    { nama: 'field', wajib: false, keterangan: 'nama field (mis. anti_link, welcome, max_warns)' },
    { nama: 'nilai', wajib: false, keterangan: 'on/off, angka, tanggal YYYY-MM-DD, atau teks' }
  ],
  async jalankan(ctx, arg) {
    const jid = await cariGrup(ctx.sock, arg.grup, ctx);
    if (!jid) return { ok: false, teks: '❌ Grup tidak ditemukan. Sebutkan JID (@g.us), nomor, atau nama grup.' };

    const perubahan = {};
    const sumber = (arg.pengaturan && typeof arg.pengaturan === 'object') ? arg.pengaturan : {};
    if (arg.field) sumber[arg.field] = arg.nilai;
    if (!Object.keys(sumber).length) {
      return { ok: false, teks: '⚠️ Sebutkan field dan nilai. Contoh: atur_grup field=anti_link nilai=on (atau "aktifkan antilink di grup ini").' };
    }

    for (const [kunciMentah, nilaiMentah] of Object.entries(sumber)) {
      const kunci = String(kunciMentah).trim().toLowerCase();
      const field = ALIAS_FIELD_GRUP[kunci] || kunci.replace(/\s+/g, '_');
      const nilai = typeof nilaiMentah === 'string' ? nilaiMentah.trim() : nilaiMentah;

      if (field === 'welcome') {
        const on = normalOnOff(nilai);
        if (on === null) return { ok: false, teks: '⚠️ Nilai welcome harus on/off.' };
        if (on) {
          perubahan.welcome_msg = PESAN_WELCOME_BAWAAN;
          perubahan.leave_msg = PESAN_LEAVE_BAWAAN;
          perubahan.intro_required = true;
        } else {
          perubahan.welcome_msg = '';
          perubahan.leave_msg = '';
          perubahan.intro_required = false;
        }
      } else if (FIELD_BOOLEAN_GRUP.includes(field)) {
        const on = normalOnOff(nilai);
        if (on === null) return { ok: false, teks: '⚠️ Nilai untuk ' + field + ' harus on/off.' };
        perubahan[field] = on;
      } else if (field === 'max_warns') {
        const n = parseInt(nilai, 10);
        if (!Number.isFinite(n) || n < 1 || n > 100) return { ok: false, teks: '⚠️ max_warns harus angka 1-100.' };
        perubahan.max_warns = n;
      } else if (field === 'expired_date') {
        const teks = String(nilai || '').trim();
        if (teks && teks !== '-' && teks.toLowerCase() !== 'off' && teks.toLowerCase() !== 'permanen') {
          if (!tanggalYmdValid(teks)) return { ok: false, teks: '⚠️ expired_date harus format YYYY-MM-DD yang valid, atau off/permanen.' };
          perubahan.expired_date = teks;
        } else {
          perubahan.expired_date = '';
        }
      } else if (field === 'welcome_msg' || field === 'leave_msg') {
        const teks = String(nilai || '');
        if (teks.length > 1000) return { ok: false, teks: '⚠️ Teks terlalu panjang (maks 1000 karakter).' };
        perubahan[field] = teks;
      } else if (field === 'badwords') {
        const teks = String(nilai || '');
        if (teks.length > 1000) return { ok: false, teks: '⚠️ Daftar badwords terlalu panjang (maks 1000 karakter).' };
        perubahan.badwords = teks.split(',').map((s) => s.trim()).filter(Boolean).join(',');
      } else {
        return { ok: false, teks: '❌ Field tidak dikenal: ' + kunciMentah + '. Gunakan salah satu: ' + Object.keys(ALIAS_FIELD_GRUP).slice(0, 20).join(', ') + ', …' };
      }
    }

    const meta = await ambilMetadataGrup(ctx.sock, jid).catch(() => null);
    const st = updG(jid, perubahan);
    const dirinci = Object.entries(perubahan).map(([k, v]) => k + '=' + (typeof v === 'boolean' ? (v ? 'ON' : 'OFF') : (v === '' ? '(kosong)' : String(v).slice(0, 40)))).join(', ');
    if (ctx.log) ctx.log('[JARVIS] atur_grup ' + jid + ': ' + dirinci);
    return {
      ok: true,
      teks: '✅ *Pengaturan grup tersimpan*\n• Grup: ' + ((meta && meta.subject) || st.group_name || jid) + '\n• Diubah: ' + dirinci + '\n\n' + ringkasCfg(jid, st),
      data: { jid, config: st }
    };
  }
});

daftarkan({
  nama: 'tindakan_grup', label: 'Kick/promote/demote', risiko: 'bahaya', butuhWA: true, konfirmasi: true,
  deskripsi: 'Keluarkan (kick), jadikan admin (promote), atau turunkan admin (demote) anggota di grup. Hanya bila bot admin.',
  parameter: [
    { nama: 'grup', wajib: false, keterangan: 'JID/nama grup; kosong = grup ini' },
    { nama: 'aksi', wajib: true, keterangan: 'kick | promote | demote' },
    { nama: 'target', wajib: true, keterangan: 'nomor tujuan (pisah koma)' }
  ],
  async jalankan(ctx, arg) {
    const jid = await cariGrup(ctx.sock, arg.grup, ctx);
    if (!jid) return { ok: false, teks: '❌ Grup tidak ditemukan.' };
    const aksi = String(arg.aksi || '').trim().toLowerCase();
    const aksiValid = { kick: 'remove', remove: 'remove', promote: 'promote', demote: 'demote' }[aksi];
    if (!aksiValid) return { ok: false, teks: '⚠️ Aksi harus kick, promote, atau demote.' };
    const meta = await ambilMetadataGrup(ctx.sock, jid).catch(() => null);
    if (!meta) return { ok: false, teks: '❌ Metadata grup tidak bisa diambil.' };
    if (botAdalahAdmin(meta, ctx.sock) === false) return { ok: false, teks: '⛔ Bot belum admin di grup ini.' };
    const targetRaw = String(arg.target || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    const targets = targetRaw.map((t) => {
      if (/@(s\.whatsapp\.net|lid)$/i.test(t)) return t;
      const d = normalisasiNomor(t);
      return d.length >= 9 && d.length <= 15 ? d + '@s.whatsapp.net' : '';
    }).filter(Boolean);
    if (!targets.length) return { ok: false, teks: '⚠️ Target tidak valid. Contoh: 628123456789' };
    const hasil = await jalankanAksiPeserta(ctx.sock, jid, targets, aksiValid);
    if (ctx.log) ctx.log('[JARVIS] tindakan_grup ' + aksiValid + ' ' + targets.join(',') + ' di ' + jid);
    const baris = hasil.map((h) => '• ' + h.jid + ': ' + h.status).join('\n');
    return { ok: true, teks: '✅ *Tindakan grup: ' + aksiValid + '*\n' + baris, data: hasil };
  }
});

// =====================================================================
// TOOL: KIRIM PESAN, SPAM, BROADCAST, JADWAL, BACKUP
// =====================================================================

daftarkan({
  nama: 'kirim_pesan', label: 'Kirim pesan', risiko: 'bahaya', butuhWA: true, konfirmasi: true,
  deskripsi: 'Kirim pesan ke nomor/JID tujuan (maks 20x, delay acak anti-banned, mendukung spin {a|b}). Khusus owner.',
  parameter: [
    { nama: 'target', wajib: true, keterangan: 'nomor (628xxx) atau JID grup/nomor' },
    { nama: 'pesan', wajib: true, keterangan: 'isi pesan' },
    { nama: 'jumlah', wajib: false, keterangan: '1-20 (default 1)' }
  ],
  async jalankan(ctx, arg) {
    const target = String(arg.target || '').trim();
    if (!jidDariTarget(target)) return { ok: false, teks: '❌ Target tidak valid. Contoh: 628123456789 atau 123456@g.us' };
    const jumlah = Math.min(Math.max(parseInt(arg.jumlah, 10) || 1, 1), 20);
    const pesan = String(arg.pesan || '');
    const kirim = ctx.kirimPesanAman || kirimPesanAman;
    const terkirim = await kirim(ctx.sock, target, pesan, jumlah, ctx.log || console.log);
    return {
      ok: terkirim > 0,
      teks: terkirim > 0 ? '✅ Pesan terkirim ' + terkirim + '/' + jumlah + ' ke ' + target + '.' : '❌ Pesan gagal dikirim ke ' + target + ' (target/pesan kosong atau koneksi bermasalah).',
      data: { terkirim, jumlah }
    };
  }
});

daftarkan({
  nama: 'kirim_spam', label: 'Spam pesan', risiko: 'bahaya', butuhWA: true, konfirmasi: true,
  deskripsi: 'Spam pesan terkontrol ke nomor/JID (maks 20x, delay 3-8 dtk). Bisa dihentikan dengan hentikan_spam. Khusus owner.',
  parameter: [
    { nama: 'target', wajib: true, keterangan: 'nomor (628xxx) atau JID' },
    { nama: 'pesan', wajib: true, keterangan: 'isi pesan (mendukung spin {a|b})' },
    { nama: 'jumlah', wajib: false, keterangan: '1-20 (default 5)' }
  ],
  async jalankan(ctx, arg) {
    const target = String(arg.target || '').trim();
    if (!jidDariTarget(target)) return { ok: false, teks: '❌ Target tidak valid. Contoh: 628123456789' };
    const jumlah = Math.min(Math.max(parseInt(arg.jumlah, 10) || 5, 1), 20);
    const pesan = String(arg.pesan || '').trim();
    if (!pesan) return { ok: false, teks: '⚠️ Isi pesan wajib diisi.' };
    if (ctx.log) ctx.log('[JARVIS] kirim_spam ke ' + target + ' x' + jumlah);
    const spam = ctx.kirimSpam || kirimSpam;
    const terkirim = await spam(ctx.sock, target, [pesan], {
      jumlah, maxJumlah: 20, delayMin: 3, delayMax: 8, log: ctx.log || console.log,
      initiator: ctx.pengirim || null, grupJid: ctx.jid && String(ctx.jid).endsWith('@g.us') ? ctx.jid : null
    });
    return {
      ok: terkirim > 0,
      teks: terkirim > 0 ? '✅ Spam selesai: ' + terkirim + '/' + jumlah + ' pesan terkirim ke ' + target + '.' : '⚠️ Spam tidak berjalan (target sedang aktif atau gagal kirim).',
      data: { terkirim, jumlah }
    };
  }
});

daftarkan({
  nama: 'hentikan_spam', label: 'Hentikan spam', risiko: 'tulis', butuhWA: false, konfirmasi: false,
  deskripsi: 'Hentikan semua spam yang sedang berjalan.',
  parameter: [],
  async jalankan() {
    const n = hentikanSemuaSpam();
    return { ok: true, teks: n > 0 ? '🛑 ' + n + ' proses spam dihentikan.' : 'ℹ️ Tidak ada spam yang sedang berjalan.' };
  }
});

daftarkan({
  nama: 'broadcast', label: 'Broadcast semua grup', risiko: 'bahaya', butuhWA: true, konfirmasi: true,
  deskripsi: 'Kirim pengumuman ke semua grup tempat bot berada (jeda acak 3-8 dtk, anti-dobel). Khusus owner.',
  parameter: [{ nama: 'pesan', wajib: true, keterangan: 'isi pengumuman' }],
  async jalankan(ctx, arg) {
    const pesan = String(arg.pesan || '').trim();
    if (!pesan) return { ok: false, teks: '⚠️ Isi pesan broadcast wajib diisi.' };
    const bc = ctx.kirimBroadcast || kirimBroadcast;
    const r = await bc(ctx.sock, pesan, ctx.log || console.log);
    if (r.sibuk) return { ok: false, teks: '⏳ Broadcast lain sedang berjalan. Tunggu selesai dulu.' };
    return {
      ok: r.sukses > 0,
      teks: '📢 *Broadcast selesai*\n• Terkirim: ' + r.sukses + '/' + r.total + ' grup' + (r.gagal && r.gagal.length ? '\n• Gagal: ' + r.gagal.join(', ') : ''),
      data: r
    };
  }
});

daftarkan({
  nama: 'jadwal_broadcast', label: 'Jadwal broadcast', risiko: 'tulis', butuhWA: false, konfirmasi: false,
  deskripsi: 'Lihat, tambah, atau hapus jadwal broadcast harian (aksi=daftar|tambah|hapus, jam=HH:MM, pesan=..., id=...).',
  parameter: [
    { nama: 'aksi', wajib: false, keterangan: 'daftar (default) | tambah | hapus' },
    { nama: 'jam', wajib: false, keterangan: 'HH:MM untuk tambah' },
    { nama: 'pesan', wajib: false, keterangan: 'pesan untuk tambah' },
    { nama: 'id', wajib: false, keterangan: 'id jadwal untuk hapus' }
  ],
  async jalankan(ctx, arg) {
    const aksi = String(arg.aksi || 'daftar').trim().toLowerCase();
    if (aksi === 'daftar' || aksi === 'list' || aksi === 'lihat') {
      const semua = [...jadwalBroadcast.values()];
      if (!semua.length) return { ok: true, teks: 'ℹ️ Belum ada jadwal broadcast.' };
      return { ok: true, teks: '🗓️ *JADWAL BROADCAST*\n' + semua.map((j) => '• #' + j.id + ' — ' + j.jam + ' — ' + String(j.pesan || '').slice(0, 80)).join('\n'), data: semua };
    }
    if (aksi === 'tambah' || aksi === 'add') {
      if (!validasiJam(arg.jam)) return { ok: false, teks: '⚠️ Format jam harus HH:MM (00:00-23:59).' };
      if (!String(arg.pesan || '').trim()) return { ok: false, teks: '⚠️ Pesan jadwal wajib diisi.' };
      const j = tambahJadwal(arg.jam, arg.pesan);
      if (!j) return { ok: false, teks: '⚠️ Gagal menambah jadwal (jam/pesan tidak valid).' };
      if (ctx.sock) { try { pastikanTimerJadwal(ctx.sock, ctx.log || console.log); } catch (_) {} }
      return { ok: true, teks: '✅ Jadwal broadcast #' + j.id + ' jam ' + j.jam + ' tersimpan.', data: j };
    }
    if (aksi === 'hapus' || aksi === 'delete' || aksi === 'remove') {
      const id = parseInt(arg.id, 10);
      if (!Number.isFinite(id) || id < 1) return { ok: false, teks: '⚠️ Sertakan id jadwal yang mau dihapus (lihat aksi=daftar).' };
      const ok = hapusJadwal(id);
      return { ok, teks: ok ? '✅ Jadwal #' + id + ' dihapus.' : '❌ Jadwal #' + id + ' tidak ditemukan.' };
    }
    return { ok: false, teks: '⚠️ Aksi tidak dikenal. Gunakan daftar, tambah, atau hapus.' };
  }
});

daftarkan({
  nama: 'backup', label: 'Backup sesi & config', risiko: 'tulis', butuhWA: false, konfirmasi: true,
  deskripsi: 'Buat file zip backup sesi WA + config grup + .env ke folder backup/.',
  parameter: [],
  async jalankan(ctx) {
    const root = ctx.rootDir || ROOT;
    const hasil = await buatBackup({
      dirSesi: ctx.dirSesi || dokter.dirSesi(),
      fileConfig: ctx.cfgPath || dokter.cfgPathGrup(),
      dirKeluar: path.join(root, 'backup')
    });
    return {
      ok: true,
      teks: '✅ Backup selesai: ' + hasil.filePath + ' (' + hasil.jumlahBerkas + ' berkas, ' + Math.ceil(hasil.ukuranByte / 1024) + ' KB). Simpan file ini di tempat privat karena berisi kredensial sesi.',
      data: hasil
    };
  }
});

// =====================================================================
// TOOL: FILE & KODE (baca, cari, ganti dengan backup + rollback)
// =====================================================================

daftarkan({
  nama: 'baca_file', label: 'Baca file', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Baca isi file teks di dalam proyek (relatif terhadap root, mis. dashboard.js, package.json, .env).',
  parameter: [{ nama: 'file', wajib: true, keterangan: 'path relatif, mis. opsi4_jarvis.js' }],
  async jalankan(ctx, arg) {
    const info = pathAman(arg.file, ctx.rootDir || ROOT);
    if (!info) return { ok: false, teks: '⛔ Path tidak diizinkan (harus di dalam proyek dan bukan folder sistem/data).' };
    if (!ekstensiBolehBaca(info.rel)) return { ok: false, teks: '⛔ Jenis file tidak diizinkan dibaca: ' + info.rel };
    let st;
    try { st = fs.statSync(info.abs); } catch (_) { return { ok: false, teks: '❌ File tidak ditemukan: ' + info.rel }; }
    if (!st.isFile()) return { ok: false, teks: '❌ Bukan file: ' + info.rel };
    if (st.size > 200000) return { ok: false, teks: '❌ File terlalu besar (' + Math.ceil(st.size / 1024) + ' KB, maks 200 KB).' };
    const isi = fs.readFileSync(info.abs, 'utf8');
    const potong = isi.length > 12000;
    return {
      ok: true,
      teks: '📄 *' + info.rel + '* (' + st.size + ' byte)\n```\n' + isi.slice(0, 12000) + '\n```' + (potong ? '\n… dipotong; baca bagian tertentu via cari_kode.' : ''),
      data: { file: info.rel, isi }
    };
  }
});

daftarkan({
  nama: 'cari_kode', label: 'Cari kode', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Cari teks/fungsi di file kode proyek (regex sederhana, tanpa node_modules).',
  parameter: [{ nama: 'pola', wajib: true, keterangan: 'teks atau regex, mis. "function diagnosa"' }],
  async jalankan(ctx, arg) {
    const pola = String(arg.pola || '').trim();
    if (!pola || pola.length > 120) return { ok: false, teks: '⚠️ Pola pencarian kosong/terlalu panjang.' };
    let re;
    try { re = new RegExp(pola, 'i'); } catch (_) { re = new RegExp(escapeRegex(pola), 'i'); }
    const root = ctx.rootDir || ROOT;
    const lewati = new Set(['node_modules', '.git', 'sessions', 'backup', 'hasil_osint', 'hasil_video', 'hasil_adb', 'temp', 'docs']);
    const hasil = [];
    function telusuri(dir, kedalaman) {
      if (kedalaman > 3 || hasil.length >= 40) return;
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const e of entries) {
        if (hasil.length >= 40) break;
        if (lewati.has(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { telusuri(full, kedalaman + 1); continue; }
        if (!/\.(js|json|md|txt|yml|yaml|css|html)$/i.test(e.name)) continue;
        let isi;
        try { if (fs.statSync(full).size > 300000) continue; isi = fs.readFileSync(full, 'utf8'); } catch (_) { continue; }
        const baris = isi.split(/\r?\n/);
        for (let i = 0; i < baris.length; i++) {
          if (re.test(baris[i])) {
            hasil.push(path.relative(root, full).split(path.sep).join('/') + ':' + (i + 1) + ': ' + baris[i].trim().slice(0, 140));
            if (hasil.length >= 40) break;
          }
        }
      }
    }
    telusuri(root, 0);
    if (!hasil.length) return { ok: true, teks: '🔍 Tidak ada hasil untuk pola "' + pola + '".' };
    return { ok: true, teks: '🔍 *Hasil pencarian "' + pola + '"* (' + hasil.length + ' baris)\n' + hasil.map((h) => '• ' + h).join('\n'), data: hasil };
  }
});

daftarkan({
  nama: 'ganti_kode', label: 'Ganti kode di file', risiko: 'tulis', butuhWA: false, konfirmasi: true,
  deskripsi: 'Ganti teks persis di satu file proyek. Backup otomatis; bila file .js jadi tidak valid, perubahan di-rollback.',
  parameter: [
    { nama: 'file', wajib: true, keterangan: 'path relatif file' },
    { nama: 'cari', wajib: true, keterangan: 'teks lama (harus ada di file)' },
    { nama: 'ganti', wajib: true, keterangan: 'teks pengganti (boleh kosong)' },
    { nama: 'semua', wajib: false, keterangan: 'true untuk mengganti semua kemunculan' }
  ],
  async jalankan(ctx, arg) {
    const info = pathAman(arg.file, ctx.rootDir || ROOT);
    if (!info) return { ok: false, teks: '⛔ Path tidak diizinkan.' };
    if (!ekstensiBolehUbah(info.rel)) return { ok: false, teks: '⛔ Jenis file tidak diizinkan diubah: ' + info.rel };
    const cari = String(arg.cari == null ? '' : arg.cari);
    const ganti = String(arg.ganti == null ? '' : arg.ganti);
    if (!cari) return { ok: false, teks: '⚠️ Teks yang dicari wajib diisi.' };
    let lama;
    try { lama = fs.readFileSync(info.abs, 'utf8'); } catch (_) { return { ok: false, teks: '❌ File tidak ditemukan: ' + info.rel }; }
    if (Buffer.byteLength(lama) > 1024 * 1024) return { ok: false, teks: '❌ File terlalu besar untuk diubah otomatis (maks 1 MB).' };
    const jumlah = lama.split(cari).length - 1;
    if (!jumlah) return { ok: false, teks: '❌ Teks lama tidak ditemukan di ' + info.rel + '. Gunakan baca_file/cari_kode untuk melihat isi persisnya.' };
    const semua = arg.semua === true || arg.semua === 'true';
    const baru = semua ? lama.split(cari).join(ganti) : lama.replace(cari, () => ganti);
    const root = ctx.rootDir || ROOT;
    const dirBak = path.join(root, 'temp', 'backup-jarvis');
    fs.mkdirSync(dirBak, { recursive: true });
    const stempel = new Date().toISOString().replace(/[:.]/g, '-');
    const bak = path.join(dirBak, info.rel.replace(/[\\/]/g, '_') + '.' + stempel + '.bak');
    fs.writeFileSync(bak, lama, 'utf8');
    fs.writeFileSync(info.abs, baru, 'utf8');
    if (info.rel.endsWith('.js')) {
      const cmd = (ctx.dokterOpsi && ctx.dokterOpsi.jalankan) || dokter.jalankan;
      const cek = await cmd(process.execPath, ['--check', info.abs], { cwd: root, timeoutMs: 15000 });
      if (!cek.ok) {
        fs.writeFileSync(info.abs, lama, 'utf8');
        return { ok: false, teks: '❌ Penggantian dibatalkan: sintaks file jadi tidak valid, isi dikembalikan dari backup.\n' + String(cek.stderr || cek.error || '').split('\n').slice(0, 3).join('\n') };
      }
    }
    if (ctx.log) ctx.log('[JARVIS] ganti_kode ' + info.rel + ' (' + (semua ? jumlah : 1) + ' kemunculan)');
    return {
      ok: true,
      teks: '✅ ' + (semua ? jumlah : 1) + ' kemunculan diganti di ' + info.rel + '.' + (info.rel.endsWith('.js') ? ' Sintaks valid.' : '') + '\nBackup: ' + path.relative(root, bak),
      data: { file: info.rel, diganti: semua ? jumlah : 1, backup: bak }
    };
  }
});

daftarkan({
  nama: 'bersihkan_temp', label: 'Bersihkan folder temp', risiko: 'tulis', butuhWA: false, konfirmasi: true,
  deskripsi: 'Hapus file sementara di folder temp/ yang lebih tua dari N hari (default 1 hari).',
  parameter: [{ nama: 'hari', wajib: false, keterangan: 'umur minimum dalam hari (default 1)' }],
  async jalankan(ctx, arg) {
    const root = ctx.rootDir || ROOT;
    const dir = path.join(root, 'temp');
    if (!fs.existsSync(dir)) return { ok: true, teks: 'ℹ️ Folder temp/ tidak ada.' };
    const hari = Math.max(0, parseInt(arg.hari, 10) || 1);
    const batas = Date.now() - hari * 86400000;
    let jumlah = 0;
    let byte = 0;
    const hapus = (d) => {
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) { hapus(full); try { fs.rmdirSync(full); } catch (_) {} continue; }
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs < batas) { fs.unlinkSync(full); jumlah++; byte += st.size; }
        } catch (_) {}
      }
    };
    hapus(dir);
    return { ok: true, teks: jumlah ? '🧹 ' + jumlah + ' file temp dihapus (' + Math.ceil(byte / 1024) + ' KB).' : 'ℹ️ Tidak ada file temp yang lebih tua dari ' + hari + ' hari.', data: { jumlah, byte } };
  }
});

// =====================================================================
// TOOL: PENGETAHUAN UMUM (membungkus opsi4_jarvis secara lazy agar tidak siklus)
// =====================================================================

function opsi4() { return require('./opsi4_jarvis'); }

daftarkan({
  nama: 'wiki', label: 'Wikipedia', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Cari ringkasan artikel Wikipedia bahasa Indonesia.',
  parameter: [{ nama: 'query', wajib: true }],
  async jalankan(_ctx, arg) { return { ok: true, teks: await opsi4().getWikipedia(String(arg.query)) }; }
});

daftarkan({
  nama: 'cuaca', label: 'Cuaca', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Info cuaca terkini suatu kota.',
  parameter: [{ nama: 'kota', wajib: true }],
  async jalankan(_ctx, arg) { return { ok: true, teks: await opsi4().getCuaca(String(arg.kota)) }; }
});

daftarkan({
  nama: 'hitung', label: 'Kalkulator', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Hitung ekspresi matematika (+, -, *, /, %, **, kurung, sqrt/abs/floor/ceil/round).',
  parameter: [{ nama: 'ekspresi', wajib: true }],
  async jalankan(_ctx, arg) { return { ok: true, teks: opsi4().hitungMatematika(String(arg.ekspresi)) }; }
});

daftarkan({
  nama: 'waktu', label: 'Waktu WIB/WITA/WIT', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan waktu sekarang di zona WIB, WITA, dan WIT.',
  parameter: [],
  async jalankan() { return { ok: true, teks: opsi4().getWaktu() }; }
});

daftarkan({
  nama: 'terjemah', label: 'Terjemahkan teks', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Terjemahkan teks ke bahasa tujuan (kode 2 huruf, default id).',
  parameter: [{ nama: 'teks', wajib: true }, { nama: 'ke', wajib: false }],
  async jalankan(_ctx, arg) {
    return { ok: true, teks: await opsi4().translateText(String(arg.teks), String(arg.ke || 'id')) };
  }
});

daftarkan({
  nama: 'ipinfo', label: 'Info IP', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Info ISP/kota/negara untuk sebuah IP atau domain (kosong = IP publik perangkat).',
  parameter: [{ nama: 'target', wajib: false }],
  async jalankan(_ctx, arg) { return { ok: true, teks: await opsi4().getIpInfo(String(arg.target || '')) }; }
});

daftarkan({
  nama: 'fakta', label: 'Fakta acak', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Fakta menarik acak.',
  parameter: [],
  async jalankan() { return { ok: true, teks: opsi4().getFakta() }; }
});

daftarkan({
  nama: 'quote', label: 'Quote acak', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Kutipan motivasi acak.',
  parameter: [],
  async jalankan() { return { ok: true, teks: opsi4().getQuote() }; }
});

daftarkan({
  nama: 'sysinfo', label: 'Info sistem', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan kondisi sistem perangkat (OS, CPU, RAM, uptime, versi Node).',
  parameter: [],
  async jalankan() { return { ok: true, teks: opsi4().getSystemStatus() }; }
});

daftarkan({
  nama: 'ip_publik', label: 'IP publik', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan alamat IP publik perangkat ini.',
  parameter: [],
  async jalankan() { return { ok: true, teks: await opsi4().getPublicIP() }; }
});

daftarkan({
  nama: 'qr', label: 'QR Code', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Buat QR Code ASCII langsung di terminal.',
  parameter: [{ nama: 'teks', wajib: true, keterangan: 'teks atau link yang dijadikan QR' }],
  async jalankan(_ctx, arg) {
    const QRCode = require('qrcode');
    const teks = String(arg.teks || '').trim();
    if (!teks) return { ok: false, teks: '⚠️ Teks/link QR wajib diisi.' };
    if (teks.length > 1500) return { ok: false, teks: '⚠️ Teks terlalu panjang untuk QR (maks 1500 karakter).' };
    const ascii = await QRCode.toString(teks, { type: 'terminal', small: true });
    return { ok: true, teks: '📱 *QR Code:*\n' + ascii };
  }
});

daftarkan({
  nama: 'konversi', label: 'Konversi satuan', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Konversi satuan/suhu, mis. "10 km m", "100 c f", "1 jam detik".',
  parameter: [{ nama: 'input', wajib: true, keterangan: 'angka + satuan asal + satuan tujuan' }],
  async jalankan(_ctx, arg) {
    const input = String(arg.input || [arg.angka || '', arg.dari || '', arg.ke || ''].filter((s) => String(s).trim()).join(' ')).trim();
    return { ok: true, teks: opsi4().konversiSatuan(input) };
  }
});

daftarkan({
  nama: 'joke', label: 'Lelucon acak', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Tampilkan lelucon programmer acak.',
  parameter: [],
  async jalankan() { return { ok: true, teks: opsi4().getJoke() }; }
});

daftarkan({
  nama: 'base64', label: 'Base64', risiko: 'baca', butuhWA: false, konfirmasi: false,
  deskripsi: 'Encode/decode Base64 (aksi=encode|decode, teks=...).',
  parameter: [{ nama: 'aksi', wajib: false }, { nama: 'teks', wajib: true }],
  async jalankan(_ctx, arg) {
    const aksi = String(arg.aksi || 'encode').toLowerCase();
    return { ok: true, teks: aksi.startsWith('dec') ? opsi4().decodeBase64(String(arg.teks)) : opsi4().encodeBase64(String(arg.teks)) };
  }
});

module.exports = {
  TOOLS, FIELD_BOOLEAN_GRUP, ALIAS_FIELD_GRUP, ROOT,
  daftarkan, ambilTool, daftarTool, jalankanTool, teksBantuan,
  pathAman, normalOnOff, cariGrup, daftarGrupAktif, ringkasCfg
};
