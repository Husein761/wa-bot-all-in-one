const http = require('http');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const os = require('os');
const crypto = require('crypto');
const { loadG, updG, botAdalahAdmin, DEFAULT_BADWORDS } = require('./opsi3_grup');
const { ambilStatistik, jidDariTarget, tanggalYmdValid, daftarAkunSesi, sesiSudahLogin, jalankanBinary } = require('./util');
const { jadwalBroadcast, kirimBroadcast, tambahJadwal, hapusJadwal, validasiJam, pastikanTimerJadwal, broadcastSedangBerjalan } = require('./opsi16_broadcast');
const { kirimPesanAman } = require('./opsi1_pesan');
const { buatBackup } = require('./opsi11_backup');
const { kirimSpam, hentikanSemuaSpam, adaSpamAktif } = require('./opsi5_spam');
const { getWaktu, getPublicIP, getWikipedia, getCuaca, hitungMatematika, getJoke, encodeBase64, decodeBase64, konversiSatuan, translateText, getFakta, getQuote, getIpInfo } = require('./opsi4_jarvis');
const { cekAdb, daftarPerangkat, serialValid, namaPaketValid, ambilInfoPerangkat, screenshot, installApk, pushFile, pullFile, shellPerangkat, rebootPerangkat, uninstallPaket } = require('./opsi9_adb');
const { cekFFmpegVideo, cekWhisper, buatVideoLirik, durasiAudioFile, transkripOtomatis, uraiLrc, uraiSrt, bagiWaktuRata, slugJudul, infoAntreanRender } = require('./opsi10_video');
const { cekFFmpeg, webpDariFoto, webpDanAudioDariVideo } = require('./opsi2_stiker');
const { cekYtDlp } = require('./opsi12_downloader');
const { aiTerkonfigurasi } = require('./opsi13_ai');
const { cekUserScanner, jalankanScanOsint, formatHasilOsint, validasiUsername, validasiEmail, TEKS_TANPA_SCANNER } = require('./opsi20_osint');
const { prosesAgenCerdas, modelOllama, jalankanRencana } = require('./jarvis_agent');
const {
  buatPengelolaUpload, buatPengelolaJob, namaBerkasAman
} = require('./dashboard_fitur');
const { buatLayananWebWa, buatTokoChatWa } = require('./web_wa');

const FIELD_BOOLEAN_GRUP = [
  'is_allowed', 'ai_auto', 'auto_approve', 'anti_delete',
  'anti_link', 'anti_channel', 'anti_forward', 'anti_virtex', 'anti_spam', 'anti_toxic',
  'anti_sticker', 'anti_media', 'anti_mention', 'anti_telp', 'anti_emoji',
  'kick_link', 'kick_channel', 'kick_forward', 'kick_virtex', 'kick_spam', 'kick_toxic',
  'kick_sticker', 'kick_media', 'kick_mention', 'kick_telp', 'kick_emoji'
];
const LABEL_FIELD_GRUP = {
  is_allowed: 'Bot aktif di grup', ai_auto: 'AI Auto Reply', auto_approve: 'Auto-terima permintaan gabung',
  anti_delete: 'Anti-Delete (tampilkan pesan terhapus)',
  anti_link: 'Anti-Link', anti_channel: 'Anti-Channel', anti_forward: 'Anti-Forward',
  anti_virtex: 'Anti-Virtex', anti_spam: 'Anti-Spam', anti_toxic: 'Anti-Toxic (badwords)',
  anti_sticker: 'Anti-Stiker', anti_media: 'Anti-Media', anti_mention: 'Anti-Mention massal',
  anti_telp: 'Anti-Telepon (nomor HP)', anti_emoji: 'Anti-Emoji berlebih',
  kick_link: 'Kick langsung: Link', kick_channel: 'Kick langsung: Channel',
  kick_forward: 'Kick langsung: Forward', kick_virtex: 'Kick langsung: Virtex',
  kick_spam: 'Kick langsung: Spam', kick_toxic: 'Kick langsung: Toxic',
  kick_sticker: 'Kick langsung: Stiker', kick_media: 'Kick langsung: Media',
  kick_mention: 'Kick langsung: Mention', kick_telp: 'Kick langsung: Telepon HP',
  kick_emoji: 'Kick langsung: Emoji'
};
const FIELD_TEKS_GRUP = { welcome_msg: 500, leave_msg: 500, badwords: 1000 };

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Ikon inline: browser tidak perlu meminta /favicon.ico (yang diamankan token).
const FAVICON_SVG_BASE64 = 'PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHZpZXdCb3g9JzAgMCA2NCA2NCc+PHJlY3Qgd2lkdGg9JzY0JyBoZWlnaHQ9JzY0JyByeD0nMTQnIGZpbGw9JyMwMGE4ODQnLz48cGF0aCBkPSdNMTYgMjBoOGw4IDE4IDgtMThoOEwzOCA0OGgtMTJ6JyBmaWxsPScjZmZmJy8+PC9zdmc+';

async function qrDataUrlDariState(st) {
  if (!st || !st.qr) return '';
  try { return await QRCode.toDataURL(String(st.qr), { width: 440, margin: 1 }); }
  catch (_) { return ''; }
}

let _cacheGrupDashboard = { sock: null, gs: null, time: 0 };
const TTL_CACHE_GRUP_DASHBOARD_MS = 30 * 1000;

function grupTerconfigDashboard() {
  return Object.values(loadG()).filter((g) => String(g.group_jid || '').endsWith('@g.us'));
}
function saringGrupBotAdmin(base, gs, sock) {
  return base.filter((g) => botAdalahAdmin(gs?.[g.group_jid], sock) === true);
}
async function ambilGrupDashboard(opsi = {}) {
  const base = grupTerconfigDashboard();
  let sock = null;
  try { sock = typeof opsi.getSock === 'function' ? opsi.getSock() : opsi.sock; } catch (_) { sock = null; }
  if (!sock || typeof sock.groupFetchAllParticipating !== 'function') {
    return { daftar: base, terverifikasi: false };
  }
  const cache = _cacheGrupDashboard;
  if (cache.sock === sock && cache.gs && Date.now() - cache.time < TTL_CACHE_GRUP_DASHBOARD_MS) {
    return { daftar: saringGrupBotAdmin(base, cache.gs, sock), terverifikasi: true };
  }
  let gs = null;
  try {
    gs = await Promise.race([
      sock.groupFetchAllParticipating(),
      new Promise((r) => setTimeout(() => r(null), 4000))
    ]);
  } catch (_) { gs = null; }
  if (!gs || typeof gs !== 'object') {
    if (cache.sock === sock && cache.gs) {
      return { daftar: saringGrupBotAdmin(base, cache.gs, sock), terverifikasi: true };
    }
    return { daftar: [], terverifikasi: true };
  }
  _cacheGrupDashboard = { sock, gs, time: Date.now() };
  return { daftar: saringGrupBotAdmin(base, gs, sock), terverifikasi: true };
}
async function daftarGrupDashboard(opsi = {}) {
  return (await ambilGrupDashboard(opsi)).daftar;
}

function ringkasGrup(g) {
  const hasil = {
    jid: g.group_jid, nama: g.group_name || g.group_jid,
    max_warns: g.max_warns ?? 3, badwords: g.badwords || '',
    welcome_msg: g.welcome_msg || '', leave_msg: g.leave_msg || '',
    expired: g.expired_date || ''
  };
  for (const f of FIELD_BOOLEAN_GRUP) hasil[f] = !!g[f];
  return hasil;
}

function nilaiBoolean(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0 || v === null || v === undefined) return false;
  const s = String(v).trim().toLowerCase();
  if (['1', 'true', 'on', 'ya', 'y'].includes(s)) return true;
  if (['0', 'false', 'off', '', 'tidak', 'n'].includes(s)) return false;
  return null;
}
// Validasi tanggal terpusat di util (sama dengan .setexpired & menu terminal).
const expiredValid = tanggalYmdValid;
function validasiUpdateGrup(data = {}, opsi = {}) {
  const lengkap = !!opsi.lengkap;
  const sumber = data && typeof data === 'object' ? data : {};
  const update = {};
  for (const f of FIELD_BOOLEAN_GRUP) {
    if (f in sumber) {
      const b = nilaiBoolean(sumber[f]);
      if (b === null) return { error: 'Nilai ' + f + ' tidak valid (pakai 1/0)' };
      update[f] = b;
    } else if (lengkap) update[f] = false;
  }
  if ('max_warns' in sumber || lengkap) {
    const n = parseInt(sumber.max_warns, 10);
    if (!Number.isFinite(n) || n < 1 || n > 100) return { error: 'max_warns harus angka 1-100' };
    update.max_warns = n;
  }
  for (const [f, maks] of Object.entries(FIELD_TEKS_GRUP)) {
    if (f in sumber || lengkap) {
      const v = String(sumber[f] ?? '');
      if (v.length > maks) return { error: f + ' terlalu panjang (maks ' + maks + ' karakter)' };
      update[f] = v;
    }
  }
  if ('expired_date' in sumber || 'expired' in sumber || lengkap) {
    const v = String(sumber.expired_date ?? sumber.expired ?? '').trim();
    if (v && !expiredValid(v)) return { error: 'expired harus kosong (permanen) atau tanggal valid YYYY-MM-DD' };
    update.expired_date = v;
  }
  // Default badwords TIDAK diisi di sini: fungsi ini tidak tahu badwords yang
  // sudah tersimpan — dulu update parsial {anti_toxic:true} mengisi default dan
  // menimpa daftar custom grup. Pengisian default dilakukan simpanGrup()
  // dengan melihat config tersimpan saat ini.
  return { update };
}

// Perbandingan token waktu-konstan (hash dulu agar panjang tak bocor lewat
// timing) — token dashboard melindungi aksi kirim pesan/broadcast/backup.
function tokenSama(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return ha.length === hb.length && crypto.timingSafeEqual(ha, hb);
}
function tokenValid(req, url, token) {
  if (!token) return true;
  const dariQuery = url.searchParams.get('token');
  const dariHeader = req.headers['x-dashboard-token'];
  return (dariQuery && tokenSama(dariQuery, token)) || (dariHeader && tokenSama(dariHeader, token)) || false;
}

// Tolak POST lintas-origin (CSRF dari situs lain ke dashboard localhost yang
// tanpa token): browser selalu mengirim Origin pada form/fetch lintas situs,
// sedangkan curl/skrip lokal tidak. Origin dianggap same-origin bila host-nya
// sama dengan Host request, X-Forwarded-Host/Forwarded (reverse proxy/port
// forwarding yang menulis ulang Host), atau origin yang didaftarkan eksplisit
// lewat WA_DASHBOARD_ORIGIN. Header X-Forwarded-Host tidak bisa dipalsukan
// form lintas situs (bukan simple request), dan preflight CORS tetap ditolak.
function normalisasiHostHeader(nilai, protokol) {
  let host = String(nilai || '').trim().toLowerCase();
  if (!host) return '';
  if (protokol === 'http:' && host.endsWith(':80')) host = host.slice(0, -3);
  else if (protokol === 'https:' && host.endsWith(':443')) host = host.slice(0, -4);
  return host;
}
function daftarHostPermintaan(req) {
  const hosts = [];
  const tambah = (v) => { if (v) hosts.push(String(v).trim()); };
  tambah(req.headers.host);
  const xfh = req.headers['x-forwarded-host'];
  if (xfh) for (const h of String(xfh).split(',')) tambah(h);
  const fwd = req.headers.forwarded;
  if (fwd) {
    for (const bagian of String(fwd).split(',')) {
      const m = /(?:^|;)\s*host=("?)([^";]+)\1/i.exec(bagian);
      if (m) tambah(m[2]);
    }
  }
  return hosts.filter(Boolean);
}
function daftarOriginDiizinkan(nilai) {
  const mentah = nilai === undefined ? process.env.WA_DASHBOARD_ORIGIN : nilai;
  const daftar = Array.isArray(mentah) ? mentah : String(mentah || '').split(',');
  return daftar.map((x) => {
    try {
      const u = new URL(String(x).trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.origin.toLowerCase();
    } catch (_) { return ''; }
  }).filter(Boolean);
}
function asalLintasOrigin(req, originDiizinkan) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site === 'cross-site') return true;
  // Browser modern menandai POST dari halaman sendiri sebagai same-origin.
  // Ini tetap benar saat reverse proxy/tunnel (mis. Cloud Shell) menulis ulang
  // Host tanpa meneruskan X-Forwarded-Host/Forwarded, bahkan bila sandbox
  // proxy membuat browser mengirim `Origin: null`. Header Sec-Fetch-Site tidak
  // bisa dipalsukan oleh form/fetch lintas situs (yang selalu cross-site).
  if (site === 'same-origin') return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === 'null') return true;
  let u;
  try { u = new URL(origin); } catch (_) { return true; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return true;
  const hostOrigin = u.host.toLowerCase();
  for (const host of daftarHostPermintaan(req)) {
    if (normalisasiHostHeader(host, u.protocol) === hostOrigin) return false;
  }
  if (daftarOriginDiizinkan(originDiizinkan).includes(u.origin.toLowerCase())) return false;
  return true;
}

function jidGrupValid(jid) {
  return /^[0-9A-Za-z._-]+@g\.us$/.test(String(jid || ''));
}

function kartuGrupHtml(g, token) {
  const q = token ? '?token=' + encodeURIComponent(token) : '';
  const tokenHidden = token ? `<input type="hidden" name="token" value="${escHtml(token)}">` : '';
  const checkbox = FIELD_BOOLEAN_GRUP.map((f) => `
        <label class="cek"><input type="checkbox" name="${f}" value="1" ${g[f] ? 'checked' : ''}><span>${escHtml(LABEL_FIELD_GRUP[f] || f)}</span></label>`).join('');
  const statusBadge = `<span class="badge ${g.is_allowed ? 'on' : 'off'}" data-badge-status>${g.is_allowed ? 'Bot aktif' : 'Bot nonaktif'}</span>`;
  const aiBadge = `<span class="badge ${g.ai_auto ? 'on' : ''}" data-badge-ai>${g.ai_auto ? 'AI auto' : 'AI off'}</span>`;
  const expiredBadge = `<span class="badge" data-badge-expired>${g.expired ? 'Expired: ' + escHtml(g.expired) : 'Permanen'}</span>`;
  const jid = escHtml(g.jid);
  return `
  <div class="grup" data-jid="${jid}" data-nama="${escHtml(String(g.nama || '').toLowerCase())}" data-aktif="${g.is_allowed ? '1' : '0'}" data-ai="${g.ai_auto ? '1' : '0'}" data-max-warns="${escHtml(g.max_warns)}" data-anti-link="${g.anti_link ? '1' : '0'}" data-anti-toxic="${g.anti_toxic ? '1' : '0'}" data-welcome="${g.welcome_msg ? '1' : '0'}">
    <div class="grup-head">
      <div class="grup-title">
        <b>${escHtml(g.nama)}</b>
        <small>${jid}</small>
      </div>
      <div class="grup-meta">${statusBadge}${aiBadge}${expiredBadge}</div>
    </div>
    <div class="grup-summary" data-ringkas>
      <span>Max warn: <b style="color:var(--text)" data-summary-max>${escHtml(g.max_warns)}</b></span>
      <span>Anti-link: <b style="color:var(--text)" data-summary-anti-link>${g.anti_link ? 'ON' : 'OFF'}</b></span>
      <span>Anti-toxic: <b style="color:var(--text)" data-summary-anti-toxic>${g.anti_toxic ? 'ON' : 'OFF'}</b></span>
      <span>Welcome: <b style="color:var(--text)" data-summary-welcome>${g.welcome_msg ? 'Diatur' : '-'}</b></span>
    </div>
    <div class="aksi-cepat">
      <form method="POST" action="/grup${q}" data-toggle-grup style="display:inline">
        <input type="hidden" name="jid" value="${jid}"><input type="hidden" name="field" value="is_allowed"><input type="hidden" name="value" value="${g.is_allowed ? '0' : '1'}">${tokenHidden}
        <button type="submit" class="${g.is_allowed ? 'btn-danger' : ''}" data-label-on="Nonaktifkan Bot" data-label-off="Aktifkan Bot">${g.is_allowed ? 'Nonaktifkan Bot' : 'Aktifkan Bot'}</button></form>
      <form method="POST" action="/grup${q}" data-toggle-grup style="display:inline">
        <input type="hidden" name="jid" value="${jid}"><input type="hidden" name="field" value="ai_auto"><input type="hidden" name="value" value="${g.ai_auto ? '0' : '1'}">${tokenHidden}
        <button type="submit" class="btn-secondary" data-label-on="AI Auto: OFF" data-label-off="AI Auto: ON">${g.ai_auto ? 'AI Auto: OFF' : 'AI Auto: ON'}</button></form>
    </div>
    <details>
      <summary>Atur lengkap grup ini</summary>
      <form method="POST" action="/grup/simpan${q}" data-simpan-grup>
        <input type="hidden" name="jid" value="${jid}">${tokenHidden}
        <div class="grid-cek">${checkbox}
        </div>
        <div class="field-row">
          <label>Max Warn (1-100)<input type="number" name="max_warns" min="1" max="100" required value="${escHtml(g.max_warns)}"></label>
          <label>Masa Aktif / Expired (kosong = permanen)<input type="date" name="expired_date" value="${escHtml(g.expired)}"></label>
        </div>
        <label>Pesan Welcome<textarea name="welcome_msg" rows="2" maxlength="500" placeholder="(kosong = tidak ada sambutan khusus)">${escHtml(g.welcome_msg)}</textarea></label>
        <label>Pesan Leave<textarea name="leave_msg" rows="2" maxlength="500" placeholder="(kosong = tidak ada pesan keluar khusus)">${escHtml(g.leave_msg)}</textarea></label>
        <label>Badwords (pisah koma, untuk Anti-Toxic)<textarea name="badwords" rows="2" maxlength="1000" placeholder="contoh: kata1, kata2">${escHtml(g.badwords)}</textarea></label>
        <button type="submit">Simpan Pengaturan Grup</button>
      </form>
    </details>
  </div>`;
}

function halamanDashboard(state, statistik, daftarGrup, token) {
  const statistikHtml = Object.entries(statistik).map(([k, v]) => `<div class="kartu" data-stat="${escHtml(k)}"><div class="kartu-val">${escHtml(v)}</div><div class="kartu-label">${escHtml(k)}</div></div>`).join('');
  const daftarJadwal = Array.isArray(state.jadwal) ? state.jadwal : [...jadwalBroadcast.values()];
  const jadwalHtml = daftarJadwal.length
    ? daftarJadwal.map((j) => `<li class="jadwal-item"><span class="jadwal-meta"><span class="pill">#${escHtml(j.id)}</span><span class="jadwal-jam">${escHtml(j.jam)}</span></span><span class="jadwal-pesan">${escHtml(String(j.pesan).slice(0, 120))}</span>
        <button type="button" class="kecil btn-danger" data-hapus-jadwal="${escHtml(j.id)}" aria-label="Hapus jadwal #${escHtml(j.id)}">Hapus</button></li>`).join('')
    : '<li class="muted empty-state">Belum ada jadwal broadcast.</li>';
  const grupHtml = daftarGrup.map((g) => {
    if (g && g.jid && !g.group_jid) {
      const r = ringkasGrup({ group_jid: g.jid, group_name: g.nama, expired_date: g.expired || '', ...g });
      r.jid = g.jid; r.nama = g.nama || g.jid;
      return kartuGrupHtml(r, token);
    }
    return kartuGrupHtml(ringkasGrup(g), token);
  }).join('');
  // JSON.stringify saja tidak cukup di dalam <script>: token berisi
  // "</script>" bisa keluar dari elemen script. Escape karakter pemutusnya.
  const tokenJs = JSON.stringify(token || '')
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const waUrl = '/wa' + (token ? '?token=' + encodeURIComponent(token) : '');
  const fieldsJs = JSON.stringify(FIELD_BOOLEAN_GRUP);
  const statusRaw = String(state.status || '-');
  const statusLower = statusRaw.toLowerCase();
  const statusClass = statusLower.includes('online') || statusLower.includes('terhubung') ? 'ok' : (statusLower.includes('menghubung') || statusLower.includes('qr') ? 'warn' : 'bad');
  const statusDot = statusClass === 'ok' ? '#25d366' : (statusClass === 'warn' ? '#f59e0b' : '#f87171');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:image/svg+xml;base64,${FAVICON_SVG_BASE64}">
<title>WA Bot Terminal — Dashboard</title>
<script>try{var t=localStorage.getItem('wa-dashboard-tema');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<style>
:root{
  --bg:#0b141a; --bg2:#111b21; --surface:#1a2730; --surface2:#202c33; --surface3:#24323b;
  --line:#2a3942; --line2:#34444f; --text:#e9edef; --muted:#8696a0; --muted2:#aebac1;
  --accent:#25d366; --accent2:#00a884; --accent-soft:rgba(37,211,102,.12);
  --danger:#ef4444; --danger-soft:rgba(239,68,68,.12);
  --warn:#f59e0b; --radius:14px; --radius-sm:10px; --shadow:0 8px 28px rgba(0,0,0,.28);
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,Ubuntu,'Helvetica Neue',Arial,sans-serif;background:linear-gradient(180deg,#0b141a 0%, #0e171d 100%);color:var(--text);margin:0;min-height:100vh;line-height:1.45}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
code{background:#0b141a;padding:2px 6px;border-radius:6px;color:#cfe9d7;font-size:.92em}
.wrap{max-width:1180px;margin:0 auto;padding:24px 18px 48px}
.topbar{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;margin-bottom:20px;padding:20px 22px;background:linear-gradient(135deg,#16242d 0%,#1b2d38 60%,#18352c 100%);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow)}
.brand{display:flex;gap:14px;align-items:center}
.brand-icon{width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,#25d366,#00a884);display:flex;align-items:center;justify-content:center;font-size:26px;box-shadow:0 6px 18px rgba(0,168,132,.35);flex:0 0 auto}
.brand h1{font-size:24px;margin:0;letter-spacing:.2px}
.brand p{margin:4px 0 0;color:var(--muted2);font-size:13px}
.topbar-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.btn-ghost{background:transparent;color:var(--text);border:1px solid var(--line2);padding:9px 14px;border-radius:10px;cursor:pointer;font-size:13px;display:inline-flex;align-items:center;gap:8px}
.btn-ghost:hover{background:rgba(255,255,255,.05);border-color:#4a5d6a}
.status-strip{display:flex;gap:10px 18px;flex-wrap:wrap;align-items:center;padding:14px 18px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);margin-bottom:22px}
.status-item{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted2)}
.status-item b{color:var(--text);font-weight:600}
.dot{width:10px;height:10px;border-radius:50%;background:${statusDot};box-shadow:0 0 0 4px rgba(37,211,102,.10);flex:0 0 auto}
.dot.warn{background:#f59e0b;box-shadow:0 0 0 4px rgba(245,158,11,.12)}
.dot.bad{background:#f87171;box-shadow:0 0 0 4px rgba(248,113,113,.12)}
.section{margin-top:26px}
.section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:12px;flex-wrap:wrap}
.section-head h2{font-size:17px;color:var(--text);margin:0;display:flex;align-items:center;gap:10px}
.section-head h2 .sec-icon{font-size:18px}
.section-head .sub{color:var(--muted);font-size:12px;margin:0}
.grid-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.kartu{background:linear-gradient(180deg,var(--surface2),#1b2831);border:1px solid var(--line);border-radius:var(--radius);padding:16px 16px 14px;min-width:0;transition:transform .12s ease,border-color .12s ease}
.kartu:hover{transform:translateY(-2px);border-color:#3a4d59}
.kartu-val{font-size:26px;font-weight:700;color:var(--accent);line-height:1.1;margin-bottom:6px;word-break:break-word}
.kartu-label{font-size:12px;color:var(--muted);text-transform:capitalize}
.panel-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
@media (max-width:900px){.panel-grid{grid-template-columns:1fr}}
.panelbox{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:18px;box-shadow:0 2px 10px rgba(0,0,0,.12)}
.panelbox h3{margin:0 0 10px;font-size:14px;color:var(--muted2);font-weight:600}
.panelbox p{margin:0 0 10px}
label{display:block;margin:10px 0 6px;font-size:13px;color:var(--muted2);font-weight:500}
input,textarea,select{background:#0f1a20;color:var(--text);border:1px solid #2f404a;border-radius:10px;padding:11px 12px;margin:0;width:100%;font:inherit;font-size:14px;transition:border-color .15s ease, box-shadow .15s ease}
input:focus,textarea:focus,select:focus{outline:none;border-color:#1da76a;box-shadow:0 0 0 3px rgba(0,168,132,.15)}
textarea{resize:vertical;min-height:72px}
button{background:var(--accent2);color:#fff;border:0;border-radius:10px;padding:10px 16px;cursor:pointer;margin:2px;font:inherit;font-size:14px;font-weight:600;transition:filter .15s ease,transform .05s ease}
button:hover{filter:brightness(1.07)}
button:active{transform:translateY(1px)}
button.kecil{padding:6px 10px;font-size:12px;border-radius:8px}
.btn-danger{background:#b63b3b}
.btn-secondary{background:#2a3942;color:var(--text);border:1px solid #3a4d59}
.hasil{font-size:13px;white-space:pre-wrap;margin-top:10px;padding:10px 12px;border-radius:10px;background:#0f1a20;border:1px solid #22313a;min-height:20px;color:#cfe3d8}
.hasil:empty{display:none}
.muted{color:var(--muted)} small{color:var(--muted)}
.grup-list{display:grid;gap:14px}
.grup{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px 18px;transition:border-color .15s ease}
.grup:hover{border-color:#3a4d59}
.grup-head{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;margin-bottom:10px}
.grup-title b{font-size:15px;display:block;margin-bottom:4px;word-break:break-word}
.grup-title small{display:block;word-break:break-all}
.grup-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.badge{background:#0f1a20;border:1px solid #31424d;border-radius:999px;padding:5px 10px;font-size:11px;color:var(--muted2);white-space:nowrap}
.badge.on{background:rgba(37,211,102,.1);border-color:rgba(37,211,102,.28);color:#8ee6b3}
.badge.off{background:rgba(248,113,113,.08);border-color:rgba(248,113,113,.25);color:#f5a3a3}
.aksi-cepat{display:flex;gap:6px;flex-wrap:wrap}
.aksi-cepat button{padding:7px 10px;font-size:12px}
.grup-summary{font-size:12px;color:var(--muted);margin-bottom:6px;display:flex;gap:10px;flex-wrap:wrap}
.grup-summary span{display:inline-flex;align-items:center;gap:5px}
details{margin-top:10px;border-top:1px solid #26343d;padding-top:10px}
summary{cursor:pointer;color:var(--accent);font-weight:600;font-size:13px;user-select:none;padding:4px 0}
summary:hover{color:#7ee8a8}
.grid-cek{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:4px 16px;margin:10px 0 6px}
.cek{display:flex;gap:10px;align-items:flex-start;margin:6px 0;font-size:13px;color:#d7e2ea;cursor:pointer}
.cek input{width:16px;height:16px;margin-top:2px;accent-color:#00a884;flex:0 0 auto;cursor:pointer}
.field-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media (max-width:700px){.field-row{grid-template-columns:1fr}.grid-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.jadwal-list{list-style:none;padding:0;margin:0 0 10px;display:flex;flex-direction:column;gap:8px}
.jadwal-item{display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;padding:10px 12px;background:#0f1a20;border:1px solid #22313a;border-radius:10px}
.jadwal-meta{display:flex;align-items:center;gap:8px;min-width:110px}
.pill{background:#18352c;color:#8ee6b3;border:1px solid #255243;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700}
.jadwal-jam{font-weight:700;color:var(--text);font-size:14px}
.jadwal-pesan{flex:1;color:var(--muted2);font-size:13px;min-width:120px;word-break:break-word}
.empty-state{padding:14px 4px;list-style:none}
.qr-wrap{display:inline-block;background:#fff;padding:10px;border-radius:14px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.qr-wrap img{display:block;width:5cm;height:5cm;max-width:100%;object-fit:contain}
.note{font-size:12px;color:var(--muted);margin-top:10px;line-height:1.6}
.footer{margin-top:34px;padding:18px 6px 0;border-top:1px solid var(--line);display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:12px}
.footer-links{display:flex;gap:14px;flex-wrap:wrap}
.footer a{color:#8ee6b3}
.callout{padding:12px 14px;border-radius:10px;background:#13232b;border:1px solid #25414a;color:#b9d5e2;font-size:13px}
[hidden]{display:none!important}
.skip{position:absolute;left:-9999px;top:8px;z-index:100;background:var(--accent2);color:#fff;padding:8px 12px;border-radius:8px}
.skip:focus{left:8px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button:disabled{opacity:.55;cursor:progress;transform:none}
.hasil.gagal{color:#f5a3a3;border-color:rgba(239,68,68,.35)}
.last{font-size:12px;color:var(--muted);white-space:nowrap}
.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.toolbar input[type="search"]{flex:1 1 230px;min-width:0}
.chip-wrap{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.chip{background:var(--surface2);color:var(--muted2);border:1px solid var(--line2);border-radius:999px;padding:7px 12px;font-size:12px;cursor:pointer;font-weight:600}
.chip:hover{border-color:var(--accent)}
.chip.aktif{background:var(--accent2);color:#fff;border-color:var(--accent2)}
.toast-wrap{position:fixed;right:16px;bottom:16px;z-index:60;display:flex;flex-direction:column;gap:8px;max-width:calc(100vw - 32px)}
.toast{background:var(--surface2);color:var(--text);border:1px solid var(--line2);border-left:4px solid var(--accent);border-radius:10px;padding:10px 13px;font-size:13px;box-shadow:var(--shadow);max-width:360px;word-break:break-word}
.toast.gagal{border-left-color:var(--danger)}
.dialog{border:1px solid var(--line2);border-radius:var(--radius);background:var(--surface);color:var(--text);padding:20px;max-width:390px;box-shadow:var(--shadow)}
.dialog::backdrop{background:rgba(0,0,0,.55)}
.dialog h3{margin:0 0 8px;font-size:16px;color:var(--text)}
.dialog p{margin:0 0 16px;font-size:13px;color:var(--muted2)}
.dialog-aksi{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
:root[data-theme="light"]{color-scheme:light;--bg:#eef2f4;--bg2:#fff;--surface:#fff;--surface2:#f5f8f9;--surface3:#e5ebee;--line:#d8e0e4;--line2:#c2ced4;--text:#10242b;--muted:#60737d;--muted2:#41545d;--accent:#008969;--accent2:#00a884;--accent-soft:rgba(0,168,132,.12);--danger:#c62828;--danger-soft:rgba(198,40,40,.1);--warn:#ad6800;--shadow:0 8px 28px rgba(16,36,43,.08)}
:root[data-theme="light"] body{background:linear-gradient(180deg,#eef2f4 0%,#f7f9fa 100%)}
:root[data-theme="light"] .topbar{background:linear-gradient(135deg,#fff 0%,#f1f7f4 100%)}
:root[data-theme="light"] .kartu,:root[data-theme="light"] .panelbox{background:linear-gradient(180deg,#fff,#f5f8f9)}
:root[data-theme="light"] input,:root[data-theme="light"] textarea,:root[data-theme="light"] select{background:#fff;border-color:#c2ced4;color:var(--text)}
:root[data-theme="light"] .hasil,:root[data-theme="light"] .jadwal-item,:root[data-theme="light"] .badge{background:#f5f8f9;border-color:var(--line)}
:root[data-theme="light"] .badge.on{background:rgba(0,168,132,.12);border-color:rgba(0,168,132,.35);color:#056b4f}
:root[data-theme="light"] .badge.off{background:rgba(198,40,40,.1);border-color:rgba(198,40,40,.3);color:#a32222}
:root[data-theme="light"] .hasil.gagal{color:var(--danger)}
:root[data-theme="light"] code{background:#e5ebee;color:#0b5c45}
:root[data-theme="light"] .callout{background:#eef7f2;border-color:#c6e6d4;color:#2d5a45}
:root[data-theme="light"] .cek{color:#2c3e46}
:root[data-theme="light"] .btn-ghost:hover{background:rgba(16,36,43,.05);border-color:#aebac1}
:root[data-theme="light"] .btn-secondary{background:#e5ebee;color:var(--text);border-color:var(--line2)}
:root[data-theme="light"] .pill{background:#e6f4ee;color:#056b4f;border-color:#b8dfcc}
:root[data-theme="light"] summary:hover,:root[data-theme="light"] .footer a{color:var(--accent)}
:root[data-theme="light"] .toast{background:#fff}
@media(max-width:560px){.toolbar input[type="search"]{width:100%}.aksi-cepat button{width:100%}}
.quicknav{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 22px;padding:10px 12px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);position:sticky;top:8px;z-index:20;box-shadow:0 4px 16px rgba(0,0,0,.12)}
.quicknav a{font-size:12px;padding:6px 11px;border-radius:999px;background:var(--surface2);border:1px solid var(--line2);color:var(--muted2);font-weight:600}
.quicknav a:hover{text-decoration:none;border-color:var(--accent);color:var(--text)}
.chat-log{height:280px;overflow:auto;background:#0f1a20;border:1px solid #22313a;border-radius:10px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px}
.chat-msg{padding:8px 10px;border-radius:10px;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.5}
.chat-msg.user{background:#18352c;border:1px solid #255243;color:#dff5e8;align-self:flex-end;max-width:88%}
.chat-msg.bot{background:#14222b;border:1px solid #243842;color:#cfe3d8;align-self:flex-start;max-width:92%}
.chat-msg.sistem{background:transparent;border:1px dashed #31424d;color:var(--muted);align-self:center;font-size:12px}
.progres{height:8px;background:#0f1a20;border:1px solid #22313a;border-radius:999px;overflow:hidden;margin-top:8px}
.progres > span{display:block;height:100%;width:0;background:var(--accent2);transition:width .15s ease}
.baris-aksi{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.fitur-grid{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.fitur-grid .badge{padding:7px 12px;font-size:12px}
.akun-nama{flex:1;min-width:120px;font-weight:600;word-break:break-word}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.5px}
.log-job{margin-top:8px;font-size:12px;white-space:pre-wrap;color:var(--muted2);max-height:180px;overflow:auto}
:root[data-theme="light"] .chat-log{background:#f5f8f9;border-color:var(--line)}
:root[data-theme="light"] .chat-msg.user{background:#e6f4ee;border-color:#b8dfcc;color:#0b3d2e}
:root[data-theme="light"] .chat-msg.bot{background:#fff;border-color:var(--line);color:var(--text)}
:root[data-theme="light"] .progres{background:#fff;border-color:var(--line)}
@media(max-width:560px){.quicknav{position:static}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style></head>
<body>
<a class="skip" href="#konten">Lewati ke konten utama</a>
<main class="wrap" id="konten">
  <div class="topbar">
    <div class="brand">
      <div class="brand-icon">🤖</div>
      <div>
        <h1>WA Bot Terminal</h1>
        <p>Dashboard kontrol bot — semua fitur terminal kini bisa dipakai dari browser, termasuk unggah berkas.</p>
      </div>
    </div>
    <div class="topbar-actions">
      <span class="last" id="lastUpdate">Diperbarui: —</span>
      <a class="btn-ghost" href="${escHtml(waUrl)}" title="Buka website WhatsApp Web lokal (wajib terhubung WA)" style="text-decoration:none">💬 Web WA</a>
      <button type="button" class="btn-ghost" id="btnRefresh" title="Segarkan status, QR, dan jadwal">↻ Segarkan</button>
      <button type="button" class="btn-ghost" id="btnTema" title="Ganti tema terang/gelap" aria-label="Ganti tema">🌙</button>
      <a class="btn-ghost" href="https://www.instagram.com/hsnn.2014/" target="_blank" rel="noopener noreferrer">📷 @hsnn.2014</a>
      <a class="btn-ghost" href="?${token ? 'token=' + encodeURIComponent(token) : ''}">↻ Muat ulang</a>
    </div>
  </div>

  <div class="status-strip" id="statusLine" role="status" aria-live="polite">
    <div class="status-item"><span class="dot ${statusClass}"></span><span>Status:</span> <b>${escHtml(statusRaw)}</b></div>
    <div class="status-item"><span>Akun:</span> <b>${escHtml(state.akun || '-')}</b></div>
    <div class="status-item"><span>Uptime bot:</span> <b>${Math.round(process.uptime())} dtk</b></div>
    <div class="status-item"><span>RAM proses:</span> <b>${(process.memoryUsage().rss / 1048576).toFixed(0)} MB</b></div>
    <div class="status-item"><span>Loadavg:</span> <b>${os.loadavg()[0].toFixed(2)}</b></div>
  </div>

  <nav class="quicknav" id="quicknav" aria-label="Navigasi cepat fitur dashboard">
    <a href="${escHtml(waUrl)}">💬 Web WA</a>
    <a href="#statistik">📊 Statistik</a>
    <a href="#qr">📱 QR</a>
    <a href="#akun">👥 Akun</a>
    <a href="#aksi">⚡ Aksi</a>
    <a href="#spam">🚀 Spam</a>
    <a href="#jarvis">🤖 J.A.R.V.I.S</a>
    <a href="#bonus">🧰 Bonus</a>
    <a href="#adb">📲 ADB</a>
    <a href="#video">🎬 Video Lirik</a>
    <a href="#osint">🔎 OSINT</a>
    <a href="#fitur">⚙️ Status Fitur</a>
    <a href="#grup">👥 Grup</a>
  </nav>

  <div class="section" id="statistik">
    <div class="section-head">
      <h2><span class="sec-icon">📊</span> Statistik sejak start</h2>
      <p class="sub" id="ringkasMeta">Ringkasan aktivitas bot pada proses yang sedang berjalan.</p>
    </div>
    <div class="grid-stats" id="gridStatistik">${statistikHtml || '<div class="kartu"><div class="kartu-val">-</div><div class="kartu-label">Belum ada data</div></div>'}</div>
  </div>

  <div class="section" id="qr">
    <div class="section-head">
      <h2><span class="sec-icon">📱</span> QR Login Terakhir</h2>
      <p class="sub">Scan dari WhatsApp → Perangkat Tertaut bila bot meminta login baru.</p>
    </div>
    <div class="panelbox">
      <div class="qr-wrap" id="qrBox"${state.qrDataUrl ? '' : ' hidden'}><img id="qrImg" src="${state.qrDataUrl}" alt="QR login WhatsApp" width="189" height="189"></div>
      <div class="callout" id="qrKosong"${state.qrDataUrl ? ' hidden' : ''}>Belum ada QR aktif — bot sudah login, atau belum meminta tautan baru.</div>
      <div class="callout" id="pairingBox"${state.kodePairing ? '' : ' hidden'} style="margin-top:10px">🔑 Kode pairing: <b class="mono" id="kodePairing">${escHtml(state.kodePairing || '-')}</b></div>
      <p class="note">QR dan kode pairing diperbarui otomatis tiap 30 detik selama halaman ini terbuka.</p>
    </div>
  </div>

  <div class="section" id="aksi">
    <div class="section-head">
      <h2><span class="sec-icon">⚡</span> Aksi cepat</h2>
      <p class="sub">Kirim pesan, broadcast, jadwal, dan backup dari satu tempat.</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>💬 Kirim Pesan</h3>
        <form id="formKirim">
          <label>Nomor Tujuan / ID Grup<input name="target" required placeholder="628123456789 atau 120207xxx@g.us"></label>
          <label>Isi Pesan (dukungan {halo|hai} acak)<textarea name="pesan" rows="3" required placeholder="Tulis pesan..."></textarea></label>
          <label>Jumlah Kirim (1-50)<input name="jumlah" type="number" min="1" max="50" value="1"></label>
          <button type="submit">Kirim via Bot</button>
        </form>
        <div class="hasil" role="status" aria-live="polite" id="hasilKirim"></div>
      </div>

      <div class="panelbox">
        <h3>📢 Broadcast ke Semua Grup</h3>
        <form id="formBroadcast">
          <label>Pesan Broadcast<textarea name="pesan" rows="3" required placeholder="Pengumuman untuk semua grup..."></textarea></label>
          <button type="submit">Mulai Broadcast</button>
        </form>
        <p class="note">Broadcast dikirim dengan jeda aman 3–8 detik per grup untuk mengurangi risiko limit.</p>
        <div class="hasil" role="status" aria-live="polite" id="hasilBroadcast"></div>
      </div>

      <div class="panelbox">
        <h3>⏰ Jadwal Broadcast Harian</h3>
        <ul id="daftarJadwal" class="jadwal-list">${jadwalHtml}</ul>
        <form id="formJadwal">
          <label>Jam (HH:MM)<input name="jam" required placeholder="07:00" pattern="[0-9]{1,2}:[0-9]{2}"></label>
          <label>Pesan Jadwal<textarea name="pesan" rows="2" required placeholder="Pesan yang dikirim otomatis setiap hari..."></textarea></label>
          <button type="submit">Tambah Jadwal</button>
        </form>
        <div class="hasil" role="status" aria-live="polite" id="hasilJadwal"></div>
      </div>

      <div class="panelbox">
        <h3>💾 Backup</h3>
        <p class="note">Backup berisi sesi login + konfigurasi (.zip berisi kredensial — jangan dibagikan). Hasil disimpan di folder <code>backup/</code>.</p>
        <button type="button" id="btnBackup" class="btn-secondary">Buat Backup Sekarang</button>
        <div class="hasil" role="status" aria-live="polite" id="hasilBackup"></div>
        <div class="baris-aksi" id="tautanBackup"></div>
      </div>
    </div>
  </div>

  <div class="section" id="akun">
    <div class="section-head">
      <h2><span class="sec-icon">👥</span> Akun WhatsApp</h2>
      <p class="sub">Ganti, tambah, hapus, dan hubungkan perangkat (QR / Pairing / Cloud API) — setara menu terminal [6].</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>Daftar Akun</h3>
        <div class="callout" id="akunTidakTersedia" hidden></div>
        <div id="daftarAkun" class="jadwal-list"></div>
        <div class="baris-aksi"><button type="button" class="btn-secondary" id="btnMuatAkun">↻ Muat Akun</button></div>
        <div class="hasil" role="status" aria-live="polite" id="hasilAkun"></div>
        <form id="formTambahAkun">
          <label>Nama akun baru (huruf/angka/_/-)<input name="nama" required placeholder="akun_kedua" maxlength="60"></label>
          <button type="submit">Tambah / Beralih Akun</button>
        </form>
      </div>
      <div class="panelbox">
        <h3>Hubungkan Perangkat</h3>
        <form id="formHubungkan">
          <label>Metode<select name="metode" id="metodeHubung">
            <option value="qr">Scan QR Code</option>
            <option value="pairing">Pairing Code (Nomor HP)</option>
            <option value="cloud">WhatsApp Cloud API (Phone ID &amp; Token)</option>
          </select></label>
          <label id="wrapNomorPairing" hidden>Nomor WA bot (628xxx)<input name="nomor" placeholder="628123456789" inputmode="numeric"></label>
          <label id="wrapPhoneId" hidden>Phone Number ID<input name="phoneId" placeholder="1234567890"></label>
          <label id="wrapTokenCloud" hidden>Access Token<input name="token" type="password" autocomplete="off" placeholder="EAAG..."></label>
          <button type="submit">Hubungkan Sekarang</button>
        </form>
        <p class="note">QR login tampil di panel QR Login di atas; kode pairing tampil di panel yang sama setelah diminta. Kredensial Cloud API disimpan mode 0600 dan tidak pernah ditampilkan ulang; memilih QR/Pairing akan menghapus kredensial Cloud API lama akun ini.</p>
        <div class="hasil" role="status" aria-live="polite" id="hasilHubung"></div>
      </div>
    </div>
  </div>

  <div class="section" id="spam">
    <div class="section-head">
      <h2><span class="sec-icon">🚀</span> Spam Terkontrol</h2>
      <p class="sub">Sama seperti menu terminal [5]: delay acak anti-banned, maks 100×, wajib konfirmasi.</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>Mulai Spam</h3>
        <form id="formSpam">
          <label>Nomor Tujuan / ID Grup<input name="target" required placeholder="628123456789 atau 120207xxx@g.us"></label>
          <label>Mode Pesan<select name="mode" id="modeSpam">
            <option value="satu">Satu pesan sama (dukungan {halo|hai})</option>
            <option value="daftar">Bergilir dari daftar (maks 20 baris)</option>
          </select></label>
          <label id="wrapPesanSatu">Isi Pesan<textarea name="pesan" rows="2" placeholder="Halo {kak|sis}..."></textarea></label>
          <label id="wrapPesanDaftar" hidden>Daftar Pesan (satu per baris)<textarea name="pesanList" rows="4" placeholder="Pesan pertama&#10;Pesan kedua"></textarea></label>
          <div class="field-row">
            <label>Jumlah Kirim (1-100)<input name="jumlah" type="number" min="1" max="100" value="10"></label>
            <label>Delay Min (dtk, 2-60)<input name="delayMin" type="number" min="2" max="60" value="3"></label>
            <label>Delay Max (dtk, min 2-120)<input name="delayMax" type="number" min="2" max="120" value="8"></label>
          </div>
          <button type="submit">Mulai Spam</button>
        </form>
        <p class="note">Hanya untuk login QR/Pairing (bukan Cloud API). Pengiriman berjalan di latar belakang; hentikan kapan pun dari panel status.</p>
        <div class="hasil" role="status" aria-live="polite" id="hasilSpam"></div>
      </div>
      <div class="panelbox">
        <h3>Status Spam</h3>
        <div class="hasil" id="statusSpam" role="status" aria-live="polite">Tidak ada spam aktif.</div>
        <div class="baris-aksi"><button type="button" id="btnStopSpam" class="btn-danger">🛑 Hentikan Semua Spam</button></div>
      </div>
    </div>
  </div>

  <div class="section" id="jarvis">
    <div class="section-head">
      <h2><span class="sec-icon">🤖</span> J.A.R.V.I.S Agent</h2>
      <p class="sub">Agen AI lokal yang sama dengan menu terminal [4]. Aksi berisiko meminta persetujuan sebelum dijalankan.</p>
    </div>
    <div class="panelbox">
      <div id="jarvisLog" class="chat-log" role="log" aria-live="polite"></div>
      <form id="formJarvis">
        <label>Perintah untuk J.A.R.V.I.S<textarea name="pesan" rows="2" placeholder="diagnosa, status_bot, aktifkan antilink di grup ini, kirim pesan ke 628xxx: halo"></textarea></label>
        <div class="baris-aksi">
          <button type="submit">Kirim ke J.A.R.V.I.S</button>
          <button type="button" id="btnJarvisBersih" class="btn-secondary">Bersihkan Riwayat</button>
          <span class="muted" id="jarvisStatus"></span>
        </div>
      </form>
      <div id="jarvisKonfirmasi" class="callout" hidden style="margin-top:10px">
        <div id="jarvisKonfirmasiTeks"></div>
        <div class="baris-aksi">
          <button type="button" id="btnJarvisSetuju" class="btn-danger">Setujui &amp; Jalankan</button>
          <button type="button" id="btnJarvisBatal" class="btn-secondary">Batalkan</button>
        </div>
      </div>
    </div>
  </div>

  <div class="section" id="bonus">
    <div class="section-head">
      <h2><span class="sec-icon">🧰</span> Tools Bonus</h2>
      <p class="sub">Setara menu terminal [8]: waktu, ping, Base64, terjemahan, konversi, fakta, quote, info IP, plus wiki/cuaca/hitung/joke.</p>
    </div>
    <div class="panelbox">
      <form id="formBonus">
        <div class="field-row">
          <label>Aksi<select name="aksi" id="aksiBonus">
            <option value="waktu">Waktu Sekarang (WIB/WITA/WIT)</option>
            <option value="ping">Ping Internet (IP publik)</option>
            <option value="base64-encode">Base64 Encode</option>
            <option value="base64-decode">Base64 Decode</option>
            <option value="terjemahan">Terjemahan Teks</option>
            <option value="konversi">Konversi Satuan / Suhu</option>
            <option value="fakta">Fakta Acak</option>
            <option value="quote">Quote Inspiratif</option>
            <option value="ipinfo">Info IP (ISP/Kota/Negara)</option>
            <option value="wiki">Wikipedia</option>
            <option value="cuaca">Cuaca Kota</option>
            <option value="hitung">Hitung Matematika</option>
            <option value="joke">Joke</option>
          </select></label>
          <label id="wrapBonusTarget" hidden>Kode bahasa tujuan (id/en/ja/...)<input name="target" placeholder="id" maxlength="10"></label>
        </div>
        <label id="wrapBonusTeks" hidden>Teks / Input<textarea name="teks" rows="2" placeholder="Contoh: 10 km m atau halo dunia"></textarea></label>
        <label id="wrapBonusIp">IP / Domain (kosong = IP server ini)<input name="ip" placeholder="8.8.8.8 atau example.com"></label>
        <button type="submit">Jalankan</button>
      </form>
      <div class="hasil" role="status" aria-live="polite" id="hasilBonus"></div>
    </div>
  </div>

  <div class="section" id="adb">
    <div class="section-head">
      <h2><span class="sec-icon">📲</span> ADB Console</h2>
      <p class="sub">Setara menu terminal [9] — hanya untuk perangkat sendiri via USB/WiFi debugging. Berkas APK/file diunggah dari browser.</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>Status ADB &amp; Perangkat</h3>
        <div class="fitur-grid" id="statusAdb"><span class="badge">Memuat…</span></div>
        <div class="baris-aksi"><button type="button" class="btn-secondary" id="btnMuatAdb">↻ Muat Perangkat</button></div>
        <div class="hasil" id="hasilStatusAdb"></div>
      </div>
      <div class="panelbox">
        <h3>Perintah ADB</h3>
        <form id="formAdb">
          <label>Perangkat<select name="serial" id="adbSerial" required><option value="">— muat perangkat dulu —</option></select></label>
          <label>Aksi<select name="aksi" id="adbAksi">
            <option value="info">Info perangkat</option>
            <option value="screenshot">Screenshot ke hasil_adb/</option>
            <option value="install">Install APK (unggah)</option>
            <option value="push">Push file ke perangkat (unggah)</option>
            <option value="pull">Pull file dari perangkat</option>
            <option value="shell">Jalankan shell</option>
            <option value="uninstall">Uninstall paket</option>
            <option value="reboot">Reboot perangkat</option>
          </select></label>
          <label id="wrapAdbFile" hidden>Berkas APK / File<input type="file" id="adbFile" name="file"></label>
          <div class="progres" id="progresAdb" hidden><span id="progresAdbBar"></span></div>
          <label id="wrapAdbRemote" hidden>Path di perangkat<input name="remote" placeholder="/sdcard/Download/"></label>
          <label id="wrapAdbPaket" hidden>Nama paket aplikasi<input name="paket" placeholder="com.example.app"></label>
          <label id="wrapAdbShell" hidden>Perintah shell (maks 500 karakter)<textarea name="cmd" rows="2" maxlength="500" placeholder="pm list packages"></textarea></label>
          <button type="submit">Jalankan Aksi</button>
        </form>
        <div class="hasil" role="status" aria-live="polite" id="hasilAdb"></div>
        <div class="baris-aksi" id="tautanAdb"></div>
      </div>
    </div>
  </div>

  <div class="section" id="video">
    <div class="section-head">
      <h2><span class="sec-icon">🎬</span> Video Lirik Otomatis</h2>
      <p class="sub">Setara menu terminal [10]: unggah audio + lirik (LRC/SRT/teks/ketik/whisper), render MP4 9:16 gaya OLED code lyric.</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>Status Render</h3>
        <div class="fitur-grid" id="statusVideo"><span class="badge">Memuat…</span></div>
        <div class="baris-aksi"><button type="button" class="btn-secondary" id="btnMuatVideo">↻ Muat Status</button></div>
      </div>
      <div class="panelbox">
        <h3>Buat Video Lirik</h3>
        <form id="formVideo">
          <label>Berkas Audio / Video (mp3/wav/ogg/m4a/mp4…)<input type="file" id="videoAudio" name="audio" accept="audio/*,video/*" required></label>
          <label>Judul Lagu (kosong = nama berkas)<input name="judul" id="videoJudul" maxlength="100" placeholder="Judul Lagu"></label>
          <label>Sumber Lirik<select name="sumber" id="videoSumber">
            <option value="lrc">File .lrc (bertimestamp)</option>
            <option value="srt">File .srt</option>
            <option value="teks">File teks polos</option>
            <option value="ketik">Ketik lirik langsung</option>
            <option value="whisper">Transkrip otomatis (whisper)</option>
          </select></label>
          <label id="wrapVideoLirikFile">Berkas Lirik (.lrc/.srt/.txt)<input type="file" id="videoLirik" accept=".lrc,.srt,.txt,text/plain"></label>
          <label id="wrapVideoLirikTeks" hidden>Baris Lirik<textarea name="lirikTeks" id="videoLirikTeks" rows="4" placeholder="Baris lirik pertama&#10;Baris lirik kedua"></textarea></label>
          <div class="field-row">
            <label id="wrapVideoJeda" hidden>Jeda awal (detik)<input name="jeda" type="number" step="0.1" min="0" value="0"></label>
            <label>Gaya<select name="gaya"><option value="kata">Per kata</option><option value="baris">Per baris</option></select></label>
            <label>Ukuran<select name="ukuran">
              <option value="1">1080x1920 30fps</option>
              <option value="2">720x1280 30fps</option>
              <option value="3">1080x1920 60fps</option>
              <option value="4">2160x3840 60fps (4K)</option>
            </select></label>
          </div>
          <button type="submit">Render Video Lirik</button>
        </form>
        <p class="note">Berkas diunggah ke folder temp dashboard dan dibersihkan otomatis setelah 24 jam. Render memakai antrean FIFO agar tidak membebani server.</p>
        <div class="hasil" role="status" aria-live="polite" id="hasilVideo"></div>
        <div class="progres" id="progresVideo" hidden><span id="progresVideoBar"></span></div>
        <div class="log-job" id="logVideo"></div>
        <div class="baris-aksi" id="tautanVideo"></div>
      </div>
    </div>
  </div>

  <div class="section" id="osint">
    <div class="section-head">
      <h2><span class="sec-icon">🔎</span> OSINT Scanner</h2>
      <p class="sub">Setara menu terminal [13]: scan username/email di 2.500+ platform via user-scanner, fallback bawaan JS ±45 platform.</p>
    </div>
    <div class="panel-grid">
      <div class="panelbox">
        <h3>Status Scanner</h3>
        <div class="fitur-grid" id="statusOsint"><span class="badge">Memuat…</span></div>
        <div class="baris-aksi"><button type="button" class="btn-secondary" id="btnMuatOsint">↻ Muat Status</button></div>
      </div>
      <div class="panelbox">
        <h3>Mulai Scan</h3>
        <form id="formOsint">
          <label>Jenis<select name="jenis" id="osintJenis"><option value="username">Username</option><option value="email">Email</option></select></label>
          <label>Target<input name="target" id="osintTarget" required placeholder="johndoe atau nama@contoh.com"></label>
          <label>Kategori (opsional, pisah koma mis. social,dev)<input name="kategori" id="osintKategori" maxlength="120"></label>
          <div class="baris-aksi">
            <button type="submit">Mulai Scan</button>
            <button type="button" class="btn-secondary" id="btnOsintModul">Daftar Modul</button>
          </div>
        </form>
        <p class="note">Scan berjalan di latar belakang (bisa beberapa menit). Gunakan hanya untuk data publik dan tujuan sah.</p>
        <div class="hasil" role="status" aria-live="polite" id="hasilOsint"></div>
        <div class="log-job" id="logOsint"></div>
        <div class="baris-aksi" id="tautanOsint"></div>
      </div>
    </div>
  </div>

  <div class="section" id="fitur">
    <div class="section-head">
      <h2><span class="sec-icon">⚙️</span> Status Fitur &amp; Dashboard</h2>
      <p class="sub">Status ffmpeg, yt-dlp, AI, ADB, OSINT, batas unggah, dan kontrol nyala/mati dashboard.</p>
    </div>
    <div class="panelbox">
      <div class="fitur-grid" id="daftarFitur"><span class="badge">Memuat status fitur…</span></div>
      <div class="baris-aksi">
        <button type="button" class="btn-secondary" id="btnMuatFitur">↻ Cek Ulang Status</button>
        <button type="button" class="btn-danger" id="btnMatikanDashboard">🛑 Matikan Dashboard</button>
      </div>
      <p class="note">Dashboard yang dimatikan dari browser bisa dinyalakan lagi lewat terminal menu [12] atau dengan menjalankan ulang bot (atau <code>npm run web</code> untuk mode standalone).</p>
      <div class="hasil" role="status" aria-live="polite" id="hasilDashboard"></div>
    </div>
  </div>

  <div class="section" id="grup">
    <div class="section-head">
      <h2><span class="sec-icon">👥</span> Grup — hanya tempat bot ADMIN (${daftarGrup.length})</h2>
      <p class="sub">Hanya grup tempat bot sudah admin yang bisa diatur. Perubahan tersimpan ke <code>groups_config.json</code> dan langsung aktif.</p>
    </div>
    <div class="toolbar">
      <input type="search" id="cariGrup" placeholder="Cari nama atau JID grup…" aria-label="Cari grup">
      <div class="chip-wrap" role="group" aria-label="Filter status grup">
        <button type="button" class="chip aktif" data-filter="semua">Semua</button>
        <button type="button" class="chip" data-filter="aktif">Aktif</button>
        <button type="button" class="chip" data-filter="nonaktif">Nonaktif</button>
      </div>
      <button type="button" class="btn-ghost kecil" id="btnBukaSemua">Buka semua</button>
      <button type="button" class="btn-ghost kecil" id="btnTutupSemua">Tutup semua</button>
    </div>
    <div class="grup-list" id="daftarGrup">
      ${grupHtml || '<div class="panelbox"><div class="callout">Belum ada grup tempat bot sudah jadi admin. Jadikan bot admin dulu di WhatsApp (Info Grup → Anggota), lalu muat ulang halaman.</div></div>'}
    </div>
  </div>

  <div class="footer">
    <div>WA Bot Terminal • Dashboard lokal</div>
    <div class="footer-links">
      <span>Pembuat: <b>Husein761</b></span>
      <a href="https://www.instagram.com/hsnn.2014/" target="_blank" rel="noopener noreferrer">Instagram @hsnn.2014</a>
      <a href="https://github.com/Husein761/wa-bot-all-in-one" target="_blank" rel="noopener noreferrer">GitHub</a>
    </div>
  </div>
</main>
<div class="toast-wrap" id="toastWrap" role="status" aria-live="polite"></div>
<dialog class="dialog" id="dialogKonfirmasi" aria-labelledby="dialogJudul">
  <form method="dialog">
    <h3 id="dialogJudul">Konfirmasi</h3>
    <p id="dialogPesan"></p>
    <div class="dialog-aksi"><button value="batal" type="submit" class="btn-ghost">Batal</button><button value="oke" type="submit" id="dialogOke">Lanjutkan</button></div>
  </form>
</dialog>

<script>
const TOKEN = ${tokenJs};
const FIELDS_BOOLEAN = ${fieldsJs};
const api = (path, data) => fetch(path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN), {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-dashboard-token': TOKEN }, body: JSON.stringify(data || {})
}).then(async (r) => { const t = await r.text(); let j; try { j = JSON.parse(t); } catch (_) { j = { pesan: t }; } if (!r.ok) throw new Error(j.pesan || j.error || ('HTTP ' + r.status)); return j; });
const apiGet = (path) => fetch(path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN), { headers: { 'x-dashboard-token': TOKEN } })
  .then(async (r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
const el = (id) => document.getElementById(id);
const teks = (id, nilai) => { const e = el(id); if (e) e.textContent = nilai; };
const isi = (id, nilai, gagal) => { const e = el(id); if (e) { e.textContent = nilai; e.classList.toggle('gagal', !!gagal); } };

function toast(pesan, gagal) {
  const w = el('toastWrap'); if (!w) return;
  const n = document.createElement('div');
  n.className = 'toast' + (gagal ? ' gagal' : '');
  n.textContent = pesan;
  w.appendChild(n);
  setTimeout(function() { if (n.parentNode) n.parentNode.removeChild(n); }, 6000);
}
function konfirmasi(judul, pesan) {
  return new Promise(function(resolve) {
    const d = el('dialogKonfirmasi');
    if (!d || typeof d.showModal !== 'function') { resolve(typeof window.confirm === 'function' ? window.confirm(pesan) : true); return; }
    teks('dialogJudul', judul); teks('dialogPesan', pesan);
    d.returnValue = 'batal';
    const selesai = function() { d.removeEventListener('close', selesai); resolve(d.returnValue === 'oke'); };
    d.addEventListener('close', selesai);
    d.showModal();
  });
}
async function sibuk(tombol, kerja, pulihkanTeks) {
  if (!tombol || tombol.disabled) return;
  const lama = tombol.textContent;
  tombol.disabled = true;
  try { return await kerja(); }
  finally { tombol.disabled = false; if (pulihkanTeks !== false) tombol.textContent = lama; }
}
function kelasStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('online') || s.includes('terhubung') || s.includes('✅')) return 'ok';
  if (s.includes('menghubung') || s.includes('qr')) return 'warn';
  return 'bad';
}
function terapkanStatus(r) {
  if (!r) return;
  const status = r.status || '-';
  const akun = r.akun || '-';
  const strip = el('statusLine');
  if (strip) {
    const dot = strip.querySelector('.dot');
    if (dot) dot.className = 'dot ' + kelasStatus(status);
    const items = strip.querySelectorAll('.status-item b');
    if (items[0]) items[0].textContent = status;
    if (items[1]) items[1].textContent = akun;
    if (items[2]) items[2].textContent = r.uptimeDetik + ' dtk';
    if (items[3]) items[3].textContent = r.ramProsesMb + ' MB';
    if (items[4]) items[4].textContent = typeof r.loadavg === 'number' ? r.loadavg.toFixed(2) : '-';
  }
  const wadah = el('gridStatistik');
  if (wadah && r.statistik && typeof r.statistik === 'object') {
    const keys = Object.keys(r.statistik);
    if (keys.length && !wadah.querySelector('[data-stat]')) {
      const placeholder = wadah.querySelector('.kartu');
      if (placeholder) wadah.removeChild(placeholder);
    }
    keys.forEach(function(k) {
      let kartu = null;
      const semua = wadah.querySelectorAll('[data-stat]');
      for (let i = 0; i < semua.length; i++) {
        if (semua[i].getAttribute('data-stat') === k) { kartu = semua[i]; break; }
      }
      if (!kartu) {
        kartu = document.createElement('div');
        kartu.className = 'kartu';
        kartu.setAttribute('data-stat', k);
        const val = document.createElement('div'); val.className = 'kartu-val';
        const lab = document.createElement('div'); lab.className = 'kartu-label'; lab.textContent = k;
        kartu.appendChild(val); kartu.appendChild(lab); wadah.appendChild(kartu);
      }
      const angka = kartu.querySelector('.kartu-val');
      if (angka) angka.textContent = r.statistik[k];
    });
  }
  const kotakPairing = el('pairingBox'), kodePairingEl = el('kodePairing');
  if (kotakPairing && kodePairingEl) {
    if (r.kodePairing) { kodePairingEl.textContent = r.kodePairing; kotakPairing.hidden = false; }
    else kotakPairing.hidden = true;
  }
  teks('ringkasMeta', 'Grup: ' + (r.jumlahGrup || 0) + ' • Jadwal: ' + (r.jadwalBroadcast || 0) + ' • aktivitas sejak start');
  teks('lastUpdate', 'Diperbarui: ' + new Date().toLocaleTimeString('id-ID'));
}
async function muatStatus() { try { terapkanStatus(await apiGet('/api/status')); } catch (_) {} }
async function muatQr() {
  try {
    const r = await apiGet('/api/qr');
    const kotak = el('qrBox'), gambar = el('qrImg'), kosong = el('qrKosong');
    if (!kotak || !gambar || !kosong) return;
    if (r.qrDataUrl) { gambar.src = r.qrDataUrl; kotak.hidden = false; kosong.hidden = true; }
    else if (!r.adaQr) { kotak.hidden = true; kosong.hidden = false; }
    const kotakPairing = el('pairingBox'), kodePairingEl = el('kodePairing');
    if (kotakPairing && kodePairingEl) {
      if (r.kodePairing) { kodePairingEl.textContent = r.kodePairing; kotakPairing.hidden = false; }
      else kotakPairing.hidden = true;
    }
  } catch (_) {}
}
function renderJadwal(daftar) {
  const ul = el('daftarJadwal'); if (!ul) return;
  while (ul.firstChild) ul.removeChild(ul.firstChild);
  if (!daftar || !daftar.length) {
    const li = document.createElement('li');
    li.className = 'muted empty-state';
    li.textContent = 'Belum ada jadwal broadcast.';
    ul.appendChild(li);
    return;
  }
  daftar.forEach(function(j) {
    const li = document.createElement('li'); li.className = 'jadwal-item';
    const meta = document.createElement('span'); meta.className = 'jadwal-meta';
    const pill = document.createElement('span'); pill.className = 'pill'; pill.textContent = '#' + j.id;
    const jam = document.createElement('span'); jam.className = 'jadwal-jam'; jam.textContent = j.jam;
    meta.appendChild(pill); meta.appendChild(jam);
    const pesan = document.createElement('span'); pesan.className = 'jadwal-pesan'; pesan.textContent = String(j.pesan || '').slice(0, 120);
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'kecil btn-danger';
    btn.setAttribute('data-hapus-jadwal', String(j.id));
    btn.setAttribute('aria-label', 'Hapus jadwal #' + j.id);
    btn.textContent = 'Hapus';
    li.appendChild(meta); li.appendChild(pesan); li.appendChild(btn); ul.appendChild(li);
  });
}
async function muatJadwal() { try { renderJadwal(await apiGet('/api/jadwal')); } catch (_) {} }

const formKirim = el('formKirim');
if (formKirim) formKirim.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target), tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilKirim', 'Mengirim…');
    try {
      const r = await api('/api/kirim-pesan', { target: String(f.get('target') || '').trim(), pesan: String(f.get('pesan') || '').trim(), jumlah: parseInt(f.get('jumlah'), 10) || 1 });
      isi('hasilKirim', r.pesan || 'Berjalan di latar belakang.'); toast(r.pesan || 'Perintah diterima');
    } catch (err) { isi('hasilKirim', 'Gagal: ' + err.message, true); toast('Gagal mengirim: ' + err.message, true); }
  });
});

const formBroadcast = el('formBroadcast');
if (formBroadcast) formBroadcast.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target), pesan = String(f.get('pesan') || '').trim();
  if (!pesan) { isi('hasilBroadcast', 'Pesan broadcast wajib diisi.', true); return; }
  if (!(await konfirmasi('Mulai broadcast', 'Kirim pesan ini ke semua grup tempat bot admin? Proses berjalan di latar belakang.'))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilBroadcast', 'Broadcast dimulai di latar belakang…');
    try { const r = await api('/api/broadcast', { pesan: pesan }); isi('hasilBroadcast', r.pesan || 'Berjalan.'); toast(r.pesan || 'Broadcast dimulai'); }
    catch (err) { isi('hasilBroadcast', 'Gagal: ' + err.message, true); toast('Gagal broadcast: ' + err.message, true); }
  });
});

const formJadwal = el('formJadwal');
if (formJadwal) formJadwal.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target), tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    try {
      const r = await api('/api/jadwal', { jam: String(f.get('jam') || '').trim(), pesan: String(f.get('pesan') || '').trim() });
      isi('hasilJadwal', 'Jadwal #' + r.jadwal.id + ' jam ' + r.jadwal.jam + ' tersimpan.');
      e.target.reset(); await muatJadwal(); toast('Jadwal #' + r.jadwal.id + ' ditambahkan'); muatStatus();
    } catch (err) { isi('hasilJadwal', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});

const daftarJadwalEl = el('daftarJadwal');
if (daftarJadwalEl) daftarJadwalEl.addEventListener('click', async function(e) {
  const btn = e.target && e.target.closest ? e.target.closest('[data-hapus-jadwal]') : null;
  if (!btn) return;
  const id = parseInt(btn.getAttribute('data-hapus-jadwal'), 10);
  if (!(await konfirmasi('Hapus jadwal', 'Hapus jadwal #' + id + '?'))) return;
  try {
    await api('/api/jadwal/hapus', { id: id });
    await muatJadwal(); muatStatus(); toast('Jadwal #' + id + ' dihapus');
  } catch (err) { isi('hasilJadwal', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
});

const btnBackup = el('btnBackup');
if (btnBackup) btnBackup.addEventListener('click', async function() {
  await sibuk(btnBackup, async function() {
    isi('hasilBackup', 'Membuat backup…');
    try {
      pasangTautanUnduh('tautanBackup', null);
      const r = await api('/api/backup', {});
      isi('hasilBackup', 'Backup selesai: ' + r.filePath + ' (' + r.jumlahBerkas + ' berkas)');
      if (r.downloadUrl) pasangTautanUnduh('tautanBackup', r.downloadUrl, '⬇️ Unduh Backup (.zip)');
      toast('Backup dibuat: ' + r.filePath);
    }
    catch (err) { isi('hasilBackup', 'Gagal: ' + err.message, true); toast('Gagal backup: ' + err.message, true); }
  });
});

function perbaruiKartu(kartu) {
  if (!kartu) return;
  const aktif = kartu.getAttribute('data-aktif') === '1';
  const ai = kartu.getAttribute('data-ai') === '1';
  const antiLink = kartu.getAttribute('data-anti-link') === '1';
  const antiToxic = kartu.getAttribute('data-anti-toxic') === '1';
  const welcome = kartu.getAttribute('data-welcome') === '1';
  const set = function(sel, val) { const e = kartu.querySelector(sel); if (e) e.textContent = val; };
  set('[data-summary-max]', kartu.getAttribute('data-max-warns') || '3');
  set('[data-summary-anti-link]', antiLink ? 'ON' : 'OFF');
  set('[data-summary-anti-toxic]', antiToxic ? 'ON' : 'OFF');
  set('[data-summary-welcome]', welcome ? 'Diatur' : '-');
  const bs = kartu.querySelector('[data-badge-status]');
  if (bs) { bs.textContent = aktif ? 'Bot aktif' : 'Bot nonaktif'; bs.className = 'badge ' + (aktif ? 'on' : 'off'); }
  const ba = kartu.querySelector('[data-badge-ai]');
  if (ba) { ba.textContent = ai ? 'AI auto' : 'AI off'; ba.className = 'badge' + (ai ? ' on' : ''); }
}
document.querySelectorAll('form[data-toggle-grup]').forEach(function(form) {
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    const f = new FormData(form), field = String(f.get('field') || ''), nilai = f.get('value') === '1';
    const tombol = form.querySelector('button'), jid = String(f.get('jid') || '');
    await sibuk(tombol, async function() {
      try {
        await api('/api/grup', { jid: jid, update: { [field]: nilai } });
        const hidden = form.querySelector('input[name="value"]'); if (hidden) hidden.value = nilai ? '0' : '1';
        if (tombol) {
          tombol.textContent = nilai ? tombol.getAttribute('data-label-on') : tombol.getAttribute('data-label-off');
          if (field === 'is_allowed') tombol.classList.toggle('btn-danger', nilai);
        }
        const kartu = form.closest('.grup');
        if (kartu) {
          if (field === 'is_allowed') kartu.setAttribute('data-aktif', nilai ? '1' : '0');
          if (field === 'ai_auto') kartu.setAttribute('data-ai', nilai ? '1' : '0');
          const cek = kartu.querySelector('input[type="checkbox"][name="' + field + '"]'); if (cek) cek.checked = nilai;
          perbaruiKartu(kartu);
        }
        toast('Pengaturan ' + field + ' tersimpan'); saringGrup();
      } catch (err) { toast('Gagal menyimpan: ' + err.message, true); }
    }, false);
  });
});
document.querySelectorAll('form[data-simpan-grup]').forEach(function(form) {
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    const f = new FormData(form), tombol = form.querySelector('button[type="submit"]'), jid = String(f.get('jid') || '');
    const update = {};
    FIELDS_BOOLEAN.forEach(function(field) { update[field] = f.get(field) === '1'; });
    update.max_warns = parseInt(f.get('max_warns'), 10) || 3;
    update.expired_date = String(f.get('expired_date') || '');
    update.welcome_msg = String(f.get('welcome_msg') || '');
    update.leave_msg = String(f.get('leave_msg') || '');
    update.badwords = String(f.get('badwords') || '');
    await sibuk(tombol, async function() {
      try {
        await api('/api/grup', { jid: jid, update: update });
        const kartu = form.closest('.grup');
        if (kartu) {
          kartu.setAttribute('data-aktif', update.is_allowed ? '1' : '0');
          kartu.setAttribute('data-ai', update.ai_auto ? '1' : '0');
          kartu.setAttribute('data-max-warns', String(update.max_warns));
          kartu.setAttribute('data-anti-link', update.anti_link ? '1' : '0');
          kartu.setAttribute('data-anti-toxic', update.anti_toxic ? '1' : '0');
          kartu.setAttribute('data-welcome', update.welcome_msg ? '1' : '0');
          const exp = kartu.querySelector('[data-badge-expired]'); if (exp) exp.textContent = update.expired_date ? 'Expired: ' + update.expired_date : 'Permanen';
          const btnAktif = kartu.querySelector('form[data-toggle-grup] input[name="field"][value="is_allowed"]');
          if (btnAktif && btnAktif.form) { const b = btnAktif.form.querySelector('button'); const h = btnAktif.form.querySelector('input[name="value"]'); if (h) h.value = update.is_allowed ? '0' : '1'; if (b) { b.textContent = update.is_allowed ? 'Nonaktifkan Bot' : 'Aktifkan Bot'; b.classList.toggle('btn-danger', update.is_allowed); } }
          const btnAi = kartu.querySelector('form[data-toggle-grup] input[name="field"][value="ai_auto"]');
          if (btnAi && btnAi.form) { const b = btnAi.form.querySelector('button'); const h = btnAi.form.querySelector('input[name="value"]'); if (h) h.value = update.ai_auto ? '0' : '1'; if (b) b.textContent = update.ai_auto ? 'AI Auto: OFF' : 'AI Auto: ON'; }
          perbaruiKartu(kartu);
        }
        saringGrup(); toast('Pengaturan grup tersimpan');
      } catch (err) { toast('Gagal menyimpan: ' + err.message, true); }
    });
  });
});

function saringGrup() {
  const input = el('cariGrup'); if (!input) return;
  const q = String(input.value || '').toLowerCase().trim();
  const aktifChip = document.querySelector('.chip.aktif');
  const mode = aktifChip ? aktifChip.getAttribute('data-filter') : 'semua';
  document.querySelectorAll('.grup[data-jid]').forEach(function(kartu) {
    const jid = String(kartu.getAttribute('data-jid') || '').toLowerCase();
    const nama = String(kartu.getAttribute('data-nama') || '');
    const cocok = !q || nama.indexOf(q) >= 0 || jid.indexOf(q) >= 0;
    const statusOk = mode === 'semua' || (mode === 'aktif' ? kartu.getAttribute('data-aktif') === '1' : kartu.getAttribute('data-aktif') !== '1');
    kartu.hidden = !(cocok && statusOk);
  });
}
const cariGrup = el('cariGrup');
if (cariGrup) cariGrup.addEventListener('input', saringGrup);
document.querySelectorAll('.chip').forEach(function(chip) {
  chip.addEventListener('click', function() {
    document.querySelectorAll('.chip').forEach(function(c) { c.classList.remove('aktif'); });
    chip.classList.add('aktif'); saringGrup();
  });
});
const btnBukaSemua = el('btnBukaSemua'), btnTutupSemua = el('btnTutupSemua');
if (btnBukaSemua) btnBukaSemua.addEventListener('click', function() { document.querySelectorAll('#daftarGrup details').forEach(function(d) { d.open = true; }); });
if (btnTutupSemua) btnTutupSemua.addEventListener('click', function() { document.querySelectorAll('#daftarGrup details').forEach(function(d) { d.open = false; }); });

const btnRefresh = el('btnRefresh');
if (btnRefresh) btnRefresh.addEventListener('click', async function() {
  await sibuk(btnRefresh, async function() { await Promise.all([muatStatus(), muatQr(), muatJadwal(), muatSemuaPanelBaru()]); toast('Data disegarkan'); });
});
const btnTema = el('btnTema');
function pasangTema(t) {
  document.documentElement.setAttribute('data-theme', t);
  if (btnTema) btnTema.textContent = t === 'light' ? '☀️' : '🌙';
  try { localStorage.setItem('wa-dashboard-tema', t); } catch (_) {}
}
let temaAwal = document.documentElement.getAttribute('data-theme');
if (temaAwal !== 'light' && temaAwal !== 'dark') temaAwal = 'dark';
pasangTema(temaAwal);
if (btnTema) btnTema.addEventListener('click', function() {
  pasangTema(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
});


// ---------- Utilitas UI tambahan ----------
function buatNode(tag, kelas, teksIsi) {
  const n = document.createElement(tag);
  if (kelas) n.className = kelas;
  if (teksIsi !== undefined && teksIsi !== null) n.textContent = String(teksIsi);
  return n;
}
function kosongkanNode(n) { if (!n) return; while (n.firstChild) n.removeChild(n.firstChild); }
function pasangTautanUnduh(wadahId, url, label) {
  const wadah = el(wadahId); if (!wadah) return;
  kosongkanNode(wadah);
  if (!url) return;
  const a = document.createElement('a');
  a.className = 'btn-ghost kecil';
  a.href = url;
  a.textContent = label || '⬇️ Unduh hasil';
  wadah.appendChild(a);
}
function setProgres(wadahId, barId, persen) {
  const w = el(wadahId), b = el(barId);
  if (!w || !b) return;
  if (persen === null || persen === undefined) { w.hidden = true; b.style.width = '0%'; return; }
  w.hidden = false;
  b.style.width = Math.max(0, Math.min(100, persen)) + '%';
}
function unggahBerkas(file, jenis, onProgres) {
  return new Promise(function(resolve, reject) {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload?token=' + encodeURIComponent(TOKEN) + '&jenis=' + encodeURIComponent(jenis) + '&nama=' + encodeURIComponent(file.name || 'berkas'));
    xhr.setRequestHeader('x-dashboard-token', TOKEN);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = function(e) { if (e.lengthComputable && typeof onProgres === 'function') onProgres(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = function() {
      let j;
      try { j = JSON.parse(xhr.responseText); } catch (_) { j = { pesan: xhr.responseText }; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(j);
      else reject(new Error(j.pesan || ('HTTP ' + xhr.status)));
    };
    xhr.onerror = function() { reject(new Error('Gagal mengunggah berkas (jaringan)')); };
    xhr.send(file);
  });
}
async function pantauJob(jobId, opsi) {
  const statusId = opsi.statusId, logId = opsi.logId;
  for (;;) {
    let j;
    try { j = await apiGet('/api/job?id=' + encodeURIComponent(jobId)); }
    catch (err) { isi(statusId, 'Gagal memantau job: ' + err.message, true); return; }
    const logEl = logId ? el(logId) : null;
    if (logEl && Array.isArray(j.log) && j.log.length) logEl.textContent = j.log.join('\\n');
    if (j.status === 'selesai') {
      if (typeof opsi.onSelesai === 'function') opsi.onSelesai(j.hasil || {});
      return;
    }
    if (j.status === 'gagal') {
      isi(statusId, 'Gagal: ' + (j.error || 'error tidak diketahui'), true);
      return;
    }
    isi(statusId, '⏳ Status: ' + (j.status || 'jalan') + (j.langkah ? ' — ' + j.langkah : '') + ' (ID ' + j.id + ')');
    await new Promise(function(r) { setTimeout(r, 2000); });
  }
}

// ---------- Status fitur ----------
async function muatFitur() {
  const wadah = el('daftarFitur'); if (!wadah) return;
  try {
    const r = await apiGet('/api/fitur/status');
    kosongkanNode(wadah);
    const tambah = function(label, ok) { wadah.appendChild(buatNode('span', 'badge' + (ok ? ' on' : ''), label)); };
    tambah('Stiker ffmpeg/libwebp: ' + (r.ffmpegStiker ? '✅ ada' : '❌ tidak ada'), r.ffmpegStiker);
    tambah('Video ffmpeg/x264: ' + (r.ffmpegVideo ? '✅ ada' : '❌ tidak ada'), r.ffmpegVideo);
    tambah('Whisper: ' + (r.whisper ? '✅ ada' : '❌ tidak ada'), r.whisper);
    tambah('yt-dlp: ' + (r.ytdlp ? '✅ ada' : '❌ tidak ada'), r.ytdlp);
    const ai = r.ai || {};
    const aiOk = Boolean(ai.gemini || ai.openai);
    const aiNama = [ai.gemini ? 'Gemini' : '', ai.openai ? 'OpenAI' : ''].filter(Boolean).join(' + ');
    tambah('AI key: ' + (aiOk ? '✅ ' + aiNama : 'belum ada key (opsional)'), aiOk);
    tambah('ADB: ' + (r.adb && r.adb.ada ? '✅ ' + (r.adb.versi || 'ada') : '❌ tidak ditemukan'), Boolean(r.adb && r.adb.ada));
    tambah('OSINT: ' + (r.osint && r.osint.ada ? '✅ user-scanner' : 'ℹ️ scanner bawaan JS'), Boolean(r.osint && r.osint.ada));
    tambah('Batas unggah: ' + r.uploadMaksMb + ' MB/berkas', true);
    tambah('Dashboard: aktif ' + r.dashboard.host + ':' + r.dashboard.port + (r.dashboard.tokenAktif ? ' (token aktif)' : ''), true);
  } catch (err) {
    kosongkanNode(wadah);
    wadah.appendChild(buatNode('span', 'badge off', 'Gagal memuat status: ' + err.message));
  }
}
const btnMuatFitur = el('btnMuatFitur');
if (btnMuatFitur) btnMuatFitur.addEventListener('click', async function() {
  await sibuk(btnMuatFitur, async function() { await muatFitur(); toast('Status fitur diperbarui'); });
});
const btnMatikanDashboard = el('btnMatikanDashboard');
if (btnMatikanDashboard) btnMatikanDashboard.addEventListener('click', async function() {
  if (!(await konfirmasi('Matikan dashboard', 'Matikan web dashboard sekarang? Halaman ini akan berhenti merespons; nyalakan lagi lewat terminal menu [12].'))) return;
  try {
    const r = await api('/api/dashboard/mati', {});
    isi('hasilDashboard', r.pesan || 'Dashboard dimatikan.');
    toast('Dashboard dimatikan');
  } catch (err) { isi('hasilDashboard', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
});

// ---------- Akun WhatsApp ----------
async function muatAkun() {
  const callout = el('akunTidakTersedia'), wadah = el('daftarAkun');
  if (!wadah) return;
  try {
    const r = await apiGet('/api/akun');
    if (!r.tersedia) {
      if (callout) { callout.hidden = false; callout.textContent = r.pesan || 'Manajemen akun tidak tersedia.'; }
      kosongkanNode(wadah);
      return;
    }
    if (callout) callout.hidden = true;
    kosongkanNode(wadah);
    const daftar = Array.isArray(r.daftar) ? r.daftar : [];
    if (!daftar.length) {
      wadah.appendChild(buatNode('li', 'muted empty-state', 'Belum ada akun sesi tersimpan.'));
      return;
    }
    daftar.forEach(function(a) {
      const row = buatNode('div', 'jadwal-item');
      const meta = buatNode('div', 'jadwal-meta');
      meta.appendChild(buatNode('span', 'pill', a.aktif ? 'AKTIF' : 'akun'));
      meta.appendChild(buatNode('span', 'badge' + (a.login ? ' on' : ''), a.login ? 'login' : 'belum login'));
      row.appendChild(meta);
      row.appendChild(buatNode('span', 'akun-nama', a.nama));
      const aksi = buatNode('div', 'baris-aksi');
      if (!a.aktif) {
        const bGanti = buatNode('button', 'kecil btn-secondary', 'Ganti ke akun ini');
        bGanti.type = 'button';
        bGanti.setAttribute('data-ganti-akun', a.nama);
        aksi.appendChild(bGanti);
      }
      const bHapus = buatNode('button', 'kecil btn-danger', 'Hapus');
      bHapus.type = 'button';
      bHapus.setAttribute('data-hapus-akun', a.nama);
      aksi.appendChild(bHapus);
      row.appendChild(aksi);
      wadah.appendChild(row);
    });
  } catch (err) { isi('hasilAkun', 'Gagal memuat akun: ' + err.message, true); }
}
const btnMuatAkun = el('btnMuatAkun');
if (btnMuatAkun) btnMuatAkun.addEventListener('click', async function() {
  await sibuk(btnMuatAkun, async function() { await muatAkun(); });
});
const daftarAkunEl = el('daftarAkun');
if (daftarAkunEl) daftarAkunEl.addEventListener('click', async function(e) {
  const btn = e.target && e.target.closest ? e.target.closest('button') : null;
  if (!btn) return;
  const namaGanti = btn.getAttribute('data-ganti-akun');
  const namaHapus = btn.getAttribute('data-hapus-akun');
  if (namaGanti) {
    if (!(await konfirmasi('Ganti akun', 'Beralih ke akun "' + namaGanti + '" sekarang? Sesi WhatsApp aktif akan diganti.'))) return;
    await sibuk(btn, async function() {
      isi('hasilAkun', 'Beralih ke akun ' + namaGanti + '…');
      try {
        const r = await api('/api/akun/ganti', { nama: namaGanti });
        isi('hasilAkun', r.pesan || 'Akun diganti.');
        toast(r.pesan || 'Akun diganti');
        await muatStatus(); await muatQr(); await muatAkun();
      } catch (err) { isi('hasilAkun', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
    });
    return;
  }
  if (namaHapus) {
    if (!(await konfirmasi('Hapus akun permanen', 'Hapus PERMANEN akun "' + namaHapus + '"? Folder sesi akan dihapus dan tidak bisa dikembalikan.'))) return;
    await sibuk(btn, async function() {
      try {
        const r = await api('/api/akun/hapus', { nama: namaHapus, konfirmasi: namaHapus });
        isi('hasilAkun', r.pesan || 'Akun dihapus.');
        toast(r.pesan || 'Akun dihapus');
        await muatStatus(); await muatQr(); await muatAkun();
      } catch (err) { isi('hasilAkun', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
    });
  }
});
const formTambahAkun = el('formTambahAkun');
if (formTambahAkun) formTambahAkun.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target), nama = String(f.get('nama') || '').trim();
  if (!nama) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilAkun', 'Menambah / beralih ke akun ' + nama + '…');
    try {
      const r = await api('/api/akun/tambah', { nama: nama });
      isi('hasilAkun', r.pesan || 'Akun diproses.');
      toast(r.pesan || 'Akun diproses');
      e.target.reset();
      await muatStatus(); await muatQr(); await muatAkun();
      setTimeout(muatStatus, 2500); setTimeout(muatQr, 3500);
    } catch (err) { isi('hasilAkun', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});
const metodeHubung = el('metodeHubung');
function aturFormHubung() {
  const m = metodeHubung ? metodeHubung.value : 'qr';
  const wN = el('wrapNomorPairing'), wP = el('wrapPhoneId'), wT = el('wrapTokenCloud');
  if (wN) wN.hidden = m !== 'pairing';
  if (wP) wP.hidden = m !== 'cloud';
  if (wT) wT.hidden = m !== 'cloud';
}
if (metodeHubung) { metodeHubung.addEventListener('change', aturFormHubung); aturFormHubung(); }
const formHubungkan = el('formHubungkan');
if (formHubungkan) formHubungkan.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const metode = String(f.get('metode') || 'qr');
  const payload = { metode: metode };
  if (metode === 'pairing') payload.nomor = String(f.get('nomor') || '').trim();
  if (metode === 'cloud') { payload.phoneId = String(f.get('phoneId') || '').trim(); payload.token = String(f.get('token') || '').trim(); }
  if (!(await konfirmasi('Hubungkan perangkat', 'Mulai hubungkan akun aktif dengan metode ' + metode + '? Sesi yang berjalan akan diganti.'))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilHubung', 'Menghubungkan perangkat (' + metode + ')…');
    try {
      const r = await api('/api/akun/hubungkan', payload);
      isi('hasilHubung', r.pesan || 'Permintaan dijalankan.');
      toast(r.pesan || 'Menghubungkan perangkat');
      if (metode === 'cloud') e.target.reset();
      aturFormHubung();
      await muatStatus(); await muatQr();
      setTimeout(muatStatus, 2500); setTimeout(muatQr, 3500);
      setTimeout(muatStatus, 7000); setTimeout(muatQr, 8000);
    } catch (err) { isi('hasilHubung', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});

// ---------- Spam terkontrol ----------
const modeSpam = el('modeSpam');
function aturModeSpam() {
  const daftar = modeSpam && modeSpam.value === 'daftar';
  const w1 = el('wrapPesanSatu'), w2 = el('wrapPesanDaftar');
  if (w1) w1.hidden = daftar;
  if (w2) w2.hidden = !daftar;
}
if (modeSpam) { modeSpam.addEventListener('change', aturModeSpam); aturModeSpam(); }
async function muatSpamStatus() {
  try {
    const r = await apiGet('/api/spam/status');
    const s = r.status || {};
    if (r.aktif) {
      const mulai = s.mulai ? Math.round((Date.now() - s.mulai) / 1000) + ' dtk' : '-';
      isi('statusSpam', '🚀 Spam AKTIF ke ' + (s.target || '-') + ' • target ' + (s.jumlah || 0) + 'x • berjalan ' + mulai + (s.selesai ? '' : ' • terkirim sejauh ini: ' + (s.terkirim || 0)));
    } else if (s.selesai) {
      isi('statusSpam', (s.error ? '❌ Spam gagal: ' + s.error : '✅ Spam selesai: ' + (s.terkirim || 0) + '/' + (s.jumlah || 0) + ' ke ' + (s.target || '-')), Boolean(s.error));
    } else {
      isi('statusSpam', 'Tidak ada spam aktif.');
    }
  } catch (_) {}
}
const formSpam = el('formSpam');
if (formSpam) formSpam.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const target = String(f.get('target') || '').trim();
  const mode = String(f.get('mode') || 'satu');
  const pesan = String(f.get('pesan') || '').trim();
  const pesanList = String(f.get('pesanList') || '').trim();
  const jumlah = parseInt(f.get('jumlah'), 10) || 10;
  const delayMin = parseInt(f.get('delayMin'), 10) || 3;
  const delayMax = parseInt(f.get('delayMax'), 10) || 8;
  if (!target) { isi('hasilSpam', 'Target wajib diisi.', true); return; }
  if (mode === 'satu' && !pesan) { isi('hasilSpam', 'Isi pesan wajib diisi.', true); return; }
  if (mode === 'daftar' && !pesanList) { isi('hasilSpam', 'Daftar pesan wajib diisi.', true); return; }
  if (!(await konfirmasi('Mulai spam terkontrol', 'Kirim ' + jumlah + 'x ke ' + target + ' dengan delay ' + delayMin + '–' + delayMax + ' dtk? Proses berjalan di latar belakang.'))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilSpam', 'Memulai spam…');
    try {
      const r = await api('/api/spam', { target: target, mode: mode, pesan: pesan, pesanList: pesanList, jumlah: jumlah, delayMin: delayMin, delayMax: delayMax, yakin: true });
      isi('hasilSpam', r.pesan || 'Spam dimulai.');
      toast('Spam dimulai');
      muatSpamStatus();
    } catch (err) { isi('hasilSpam', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});
const btnStopSpam = el('btnStopSpam');
if (btnStopSpam) btnStopSpam.addEventListener('click', async function() {
  await sibuk(btnStopSpam, async function() {
    try {
      const r = await api('/api/spam/stop', {});
      isi('hasilSpam', r.pesan || 'Permintaan berhenti dikirim.');
      toast(r.pesan || 'Stop spam');
      muatSpamStatus();
    } catch (err) { isi('hasilSpam', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});

// ---------- J.A.R.V.I.S ----------
const riwayatJarvis = [];
let jarvisTertundaId = null;
function tambahPesanJarvis(jenis, teksIsi) {
  const log = el('jarvisLog'); if (!log) return;
  const n = buatNode('div', 'chat-msg ' + jenis, teksIsi);
  log.appendChild(n);
  log.scrollTop = log.scrollHeight;
}
function catatRiwayatJarvis(peran, isiPesan) {
  riwayatJarvis.push({ role: peran, content: String(isiPesan || '').slice(0, 1500) });
  while (riwayatJarvis.length > 8) riwayatJarvis.shift();
}
function tampilKonfirmasiJarvis(konf) {
  const kotak = el('jarvisKonfirmasi'), teksKonf = el('jarvisKonfirmasiTeks');
  if (!kotak || !teksKonf) return;
  if (!konf) { kotak.hidden = true; jarvisTertundaId = null; return; }
  jarvisTertundaId = konf.id;
  const langkah = Array.isArray(konf.langkah) ? konf.langkah.map(function(l) { return '• ' + l.tool + ' ' + JSON.stringify(l.arg || {}); }).join('\\n') : '-';
  teksKonf.textContent = '⚠️ Aksi berikut butuh persetujuan:\\n' + langkah;
  kotak.hidden = false;
}
tambahPesanJarvis('bot', 'Saya J.A.R.V.I.S lokal. Contoh: "diagnosa", "status_bot", "aktifkan antilink di grup ini", "kirim pesan ke 628xxx: halo". Aksi berisiko akan meminta persetujuan.');
const formJarvis = el('formJarvis');
if (formJarvis) formJarvis.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const pesan = String(f.get('pesan') || '').trim();
  if (!pesan) return;
  tambahPesanJarvis('user', pesan);
  e.target.querySelector('textarea').value = '';
  tampilKonfirmasiJarvis(null);
  teks('jarvisStatus', 'J.A.R.V.I.S sedang memproses…');
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    try {
      const r = await api('/api/jarvis/chat', { pesan: pesan, riwayat: riwayatJarvis.slice(-8) });
      tambahPesanJarvis('bot', r.pesan || '✅ Selesai.');
      if (r.tertunda && r.konfirmasi) {
        tampilKonfirmasiJarvis(r.konfirmasi);
      } else {
        catatRiwayatJarvis('user', pesan);
        catatRiwayatJarvis('assistant', r.pesan || '');
      }
    } catch (err) {
      tambahPesanJarvis('sistem', '❌ Gagal: ' + err.message);
      toast('J.A.R.V.I.S gagal: ' + err.message, true);
    } finally { teks('jarvisStatus', ''); }
  });
});
async function jawabKonfirmasiJarvis(setuju) {
  if (!jarvisTertundaId) return;
  const id = jarvisTertundaId;
  tampilKonfirmasiJarvis(null);
  teks('jarvisStatus', setuju ? 'Menjalankan aksi…' : 'Membatalkan…');
  try {
    const r = await api('/api/jarvis/konfirmasi', { id: id, setuju: setuju });
    tambahPesanJarvis(setuju ? 'bot' : 'sistem', r.pesan || (setuju ? '✅ Selesai.' : '⏹️ Dibatalkan.'));
    catatRiwayatJarvis('assistant', r.pesan || '');
    toast(setuju ? 'Aksi dijalankan' : 'Aksi dibatalkan');
  } catch (err) {
    tambahPesanJarvis('sistem', '❌ Gagal: ' + err.message);
    toast('Gagal: ' + err.message, true);
  } finally { teks('jarvisStatus', ''); }
}
const btnJarvisSetuju = el('btnJarvisSetuju'), btnJarvisBatal = el('btnJarvisBatal');
if (btnJarvisSetuju) btnJarvisSetuju.addEventListener('click', function() { jawabKonfirmasiJarvis(true); });
if (btnJarvisBatal) btnJarvisBatal.addEventListener('click', function() { jawabKonfirmasiJarvis(false); });
const btnJarvisBersih = el('btnJarvisBersih');
if (btnJarvisBersih) btnJarvisBersih.addEventListener('click', function() {
  riwayatJarvis.length = 0;
  tampilKonfirmasiJarvis(null);
  kosongkanNode(el('jarvisLog'));
  tambahPesanJarvis('bot', 'Riwayat dibersihkan. Ada yang bisa saya bantu?');
  toast('Riwayat J.A.R.V.I.S dibersihkan');
});

// ---------- Tools bonus ----------
const aksiBonus = el('aksiBonus');
function aturFieldBonus() {
  const aksi = aksiBonus ? aksiBonus.value : 'waktu';
  const butuhTeks = ['base64-encode', 'base64-decode', 'terjemahan', 'konversi', 'wiki', 'cuaca', 'hitung'].includes(aksi);
  const butuhTarget = aksi === 'terjemahan';
  const butuhIp = aksi === 'ipinfo';
  const wT = el('wrapBonusTeks'), wTarget = el('wrapBonusTarget'), wIp = el('wrapBonusIp');
  if (wT) wT.hidden = !butuhTeks;
  if (wTarget) wTarget.hidden = !butuhTarget;
  if (wIp) wIp.hidden = !butuhIp;
}
if (aksiBonus) { aksiBonus.addEventListener('change', aturFieldBonus); aturFieldBonus(); }
const formBonus = el('formBonus');
if (formBonus) formBonus.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const aksi = String(f.get('aksi') || 'waktu');
  const teksInput = String(f.get('teks') || '');
  const target = String(f.get('target') || '').trim();
  const ip = String(f.get('ip') || '').trim();
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    isi('hasilBonus', 'Memproses…');
    try {
      const r = await api('/api/bonus', { aksi: aksi, teks: teksInput, target: target, ip: ip });
      isi('hasilBonus', r.pesan || '');
      toast('Tools bonus selesai');
    } catch (err) { isi('hasilBonus', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});

// ---------- ADB Console ----------
async function muatAdbStatus() {
  const wadah = el('statusAdb'), hasil = el('hasilStatusAdb'), pilih = el('adbSerial');
  if (wadah) { kosongkanNode(wadah); wadah.appendChild(buatNode('span', 'badge', 'Memuat…')); }
  try {
    const r = await apiGet('/api/adb/status');
    if (wadah) {
      kosongkanNode(wadah);
      wadah.appendChild(buatNode('span', 'badge' + (r.ada ? ' on' : ''), r.ada ? '✅ ' + (r.versi || 'adb ada') : '❌ adb tidak ditemukan'));
      const siap = (r.perangkat || []).filter(function(p) { return p.state === 'device'; }).length;
      wadah.appendChild(buatNode('span', 'badge' + (siap ? ' on' : ''), siap + ' perangkat authorized'));
    }
    if (hasil) { hasil.textContent = r.pesan || (r.ada ? '' : 'Install adb dulu (Linux: sudo apt install -y adb).'); hasil.classList.toggle('gagal', !r.ada); }
    if (pilih) {
      const terpilih = pilih.value;
      kosongkanNode(pilih);
      const perangkat = r.perangkat || [];
      if (!perangkat.length) {
        const opt = document.createElement('option'); opt.value = ''; opt.textContent = '— belum ada perangkat —'; pilih.appendChild(opt);
      } else {
        perangkat.forEach(function(p) {
          const opt = document.createElement('option');
          opt.value = p.serial;
          opt.textContent = p.serial + (p.model ? ' — ' + p.model : '') + ' [' + p.state + ']';
          if (p.state !== 'device') opt.disabled = true;
          pilih.appendChild(opt);
        });
        if (terpilih && perangkat.some(function(p) { return p.serial === terpilih && p.state === 'device'; })) pilih.value = terpilih;
        else {
          const pertamaSiap = perangkat.find(function(p) { return p.state === 'device'; });
          if (pertamaSiap) pilih.value = pertamaSiap.serial;
        }
      }
    }
  } catch (err) {
    if (wadah) { kosongkanNode(wadah); wadah.appendChild(buatNode('span', 'badge off', 'Gagal memuat ADB: ' + err.message)); }
  }
}
const btnMuatAdb = el('btnMuatAdb');
if (btnMuatAdb) btnMuatAdb.addEventListener('click', async function() {
  await sibuk(btnMuatAdb, async function() { await muatAdbStatus(); });
});
const adbAksi = el('adbAksi');
function aturFieldAdb() {
  const aksi = adbAksi ? adbAksi.value : 'info';
  const wFile = el('wrapAdbFile'), wRemote = el('wrapAdbRemote'), wPaket = el('wrapAdbPaket'), wShell = el('wrapAdbShell');
  const fileInput = el('adbFile');
  const butuhFile = aksi === 'install' || aksi === 'push';
  if (wFile) wFile.hidden = !butuhFile;
  if (fileInput) { fileInput.required = butuhFile; fileInput.accept = aksi === 'install' ? '.apk,application/vnd.android.package-archive' : ''; }
  if (wRemote) wRemote.hidden = aksi !== 'push' && aksi !== 'pull';
  if (wPaket) wPaket.hidden = aksi !== 'uninstall';
  if (wShell) wShell.hidden = aksi !== 'shell';
}
if (adbAksi) { adbAksi.addEventListener('change', aturFieldAdb); aturFieldAdb(); }
const formAdb = el('formAdb');
if (formAdb) formAdb.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const serial = String(f.get('serial') || '').trim();
  const aksi = String(f.get('aksi') || 'info');
  if (!serial) { isi('hasilAdb', 'Pilih perangkat authorized dulu.', true); return; }
  const remote = String(f.get('remote') || '').trim();
  const paket = String(f.get('paket') || '').trim();
  const cmd = String(f.get('cmd') || '').trim();
  const fileInput = el('adbFile');
  const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
  if ((aksi === 'install' || aksi === 'push') && !file) { isi('hasilAdb', 'Pilih berkas yang akan diunggah dulu.', true); return; }
  if ((aksi === 'push' || aksi === 'pull') && !remote) { isi('hasilAdb', 'Path di perangkat wajib diisi.', true); return; }
  if (aksi === 'uninstall' && !paket) { isi('hasilAdb', 'Nama paket wajib diisi.', true); return; }
  if (aksi === 'shell' && !cmd) { isi('hasilAdb', 'Perintah shell wajib diisi.', true); return; }
  const labelKonfirmasi = {
    info: null, screenshot: null,
    install: 'Install ' + (file ? file.name : 'APK') + ' ke ' + serial + '?',
    push: 'Push ' + (file ? file.name : 'berkas') + ' ke ' + serial + ':' + remote + '?',
    pull: 'Pull ' + remote + ' dari ' + serial + ' ke server?',
    shell: 'Jalankan perintah di ' + serial + ': ' + cmd + '?',
    uninstall: 'Uninstall paket ' + paket + ' dari ' + serial + '?',
    reboot: 'Reboot perangkat ' + serial + '?'
  }[aksi];
  if (labelKonfirmasi && !(await konfirmasi('Konfirmasi aksi ADB', labelKonfirmasi))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    try {
      pasangTautanUnduh('tautanAdb', null);
      isi('hasilAdb', 'Menjalankan aksi ADB…');
      const payload = { aksi: aksi, serial: serial, remote: remote, paket: paket, cmd: cmd };
      if (aksi === 'install' || aksi === 'push') {
        isi('hasilAdb', 'Mengunggah ' + file.name + '…');
        const up = await unggahBerkas(file, aksi === 'install' ? 'apk' : 'file', function(p) {
          setProgres('progresAdb', 'progresAdbBar', p);
          isi('hasilAdb', 'Mengunggah ' + file.name + '… ' + p + '%');
        });
        payload.uploadId = up.id;
        isi('hasilAdb', 'Berkas terunggah, menjalankan aksi ADB…');
      }
      setProgres('progresAdb', 'progresAdbBar', null);
      const r = await api('/api/adb/aksi', payload);
      isi('hasilAdb', r.pesan || 'Selesai.');
      if (r.downloadUrl) pasangTautanUnduh('tautanAdb', r.downloadUrl, '⬇️ Unduh hasil ADB');
      toast('Aksi ADB selesai');
    } catch (err) {
      setProgres('progresAdb', 'progresAdbBar', null);
      isi('hasilAdb', 'Gagal: ' + err.message, true);
      toast('ADB gagal: ' + err.message, true);
    }
  });
});

// ---------- Video lirik ----------
async function muatVideoStatus() {
  const wadah = el('statusVideo'); if (!wadah) return;
  try {
    const r = await apiGet('/api/video/status');
    kosongkanNode(wadah);
    wadah.appendChild(buatNode('span', 'badge' + (r.ffmpeg ? ' on' : ''), r.ffmpeg ? '✅ ffmpeg libx264/aac' : '❌ ffmpeg libx264/aac tidak ada'));
    wadah.appendChild(buatNode('span', 'badge' + (r.whisper ? ' on' : ''), r.whisper ? '✅ whisper ada' : '❌ whisper tidak ada'));
    const a = r.antrean || {};
    wadah.appendChild(buatNode('span', 'badge' + (a.sedangBerjalan ? ' on' : ''), (a.sedangBerjalan ? '🎬 render berjalan' : 'antrean kosong') + ' • antre ' + (a.jumlahAntrean || 0) + '/' + (a.maksAntrean || 5)));
  } catch (err) {
    kosongkanNode(wadah);
    wadah.appendChild(buatNode('span', 'badge off', 'Gagal memuat status: ' + err.message));
  }
}
const btnMuatVideo = el('btnMuatVideo');
if (btnMuatVideo) btnMuatVideo.addEventListener('click', async function() {
  await sibuk(btnMuatVideo, async function() { await muatVideoStatus(); });
});
const videoSumber = el('videoSumber');
function aturFieldVideo() {
  const s = videoSumber ? videoSumber.value : 'lrc';
  const butuhFile = ['lrc', 'srt', 'teks'].includes(s);
  const butuhTeks = s === 'ketik';
  const butuhJeda = s === 'teks' || s === 'ketik';
  const wF = el('wrapVideoLirikFile'), wT = el('wrapVideoLirikTeks'), wJ = el('wrapVideoJeda');
  if (wF) wF.hidden = !butuhFile;
  if (wT) wT.hidden = !butuhTeks;
  if (wJ) wJ.hidden = !butuhJeda;
  const fi = el('videoLirik');
  if (fi) fi.required = butuhFile;
}
if (videoSumber) { videoSumber.addEventListener('change', aturFieldVideo); aturFieldVideo(); }
const formVideo = el('formVideo');
if (formVideo) formVideo.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const audioInput = el('videoAudio');
  const fileAudio = audioInput && audioInput.files && audioInput.files[0] ? audioInput.files[0] : null;
  if (!fileAudio) { isi('hasilVideo', 'Pilih berkas audio/video dulu.', true); return; }
  const sumber = String(f.get('sumber') || 'lrc');
  const lirikInput = el('videoLirik');
  const fileLirik = lirikInput && lirikInput.files && lirikInput.files[0] ? lirikInput.files[0] : null;
  const lirikTeks = String(f.get('lirikTeks') || '').trim();
  if (['lrc', 'srt', 'teks'].includes(sumber) && !fileLirik) { isi('hasilVideo', 'Pilih berkas lirik dulu.', true); return; }
  if (sumber === 'ketik' && !lirikTeks) { isi('hasilVideo', 'Teks lirik wajib diisi.', true); return; }
  if (!(await konfirmasi('Render video lirik', 'Render video lirik dari ' + fileAudio.name + '? Proses berjalan di latar belakang dan bisa memakan waktu.'))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    try {
      pasangTautanUnduh('tautanVideo', null);
      teks('logVideo', '');
      isi('hasilVideo', 'Mengunggah audio…');
      const upAudio = await unggahBerkas(fileAudio, 'audio', function(p) {
        setProgres('progresVideo', 'progresVideoBar', p);
        isi('hasilVideo', 'Mengunggah audio… ' + p + '%');
      });
      let uploadIdLirik = null;
      if (['lrc', 'srt', 'teks'].includes(sumber)) {
        isi('hasilVideo', 'Mengunggah berkas lirik…');
        const upLirik = await unggahBerkas(fileLirik, 'lirik', function(p) {
          setProgres('progresVideo', 'progresVideoBar', p);
          isi('hasilVideo', 'Mengunggah berkas lirik… ' + p + '%');
        });
        uploadIdLirik = upLirik.id;
      }
      setProgres('progresVideo', 'progresVideoBar', null);
      isi('hasilVideo', 'Memulai render…');
      const r = await api('/api/video/render', {
        uploadIdAudio: upAudio.id, uploadIdLirik: uploadIdLirik,
        judul: String(f.get('judul') || '').trim(), sumber: sumber,
        lirikTeks: lirikTeks, jeda: String(f.get('jeda') || '0'),
        gaya: String(f.get('gaya') || 'kata'), ukuran: String(f.get('ukuran') || '1')
      });
      isi('hasilVideo', r.pesan || 'Render dimulai.');
      toast('Render video dimulai');
      if (r.jobId) {
        pantauJob(r.jobId, {
          statusId: 'hasilVideo', logId: 'logVideo',
          onSelesai: function(h) {
            const mb = h.ukuranByte ? (h.ukuranByte / 1048576).toFixed(2) + ' MB' : '-';
            isi('hasilVideo', '✅ Video lirik selesai: ' + (h.outPath || '-') + ' (' + mb + ', ' + (h.jumlahBaris || '-') + ' baris, render ' + Math.round((h.renderMs || 0) / 1000) + ' dtk)');
            if (h.downloadUrl) pasangTautanUnduh('tautanVideo', h.downloadUrl, '⬇️ Unduh Video Lirik (.mp4)');
            toast('Render video lirik selesai');
            muatVideoStatus();
          }
        });
      }
    } catch (err) {
      setProgres('progresVideo', 'progresVideoBar', null);
      isi('hasilVideo', 'Gagal: ' + err.message, true);
      toast('Gagal render: ' + err.message, true);
    }
  });
});

// ---------- OSINT ----------
async function muatOsintStatus() {
  const wadah = el('statusOsint'); if (!wadah) return;
  try {
    const r = await apiGet('/api/osint/status');
    kosongkanNode(wadah);
    wadah.appendChild(buatNode('span', 'badge' + (r.ada ? ' on' : ''), r.ada ? '✅ user-scanner terdeteksi' + (r.cara ? ' (' + r.cara + ')' : '') : 'ℹ️ mode bawaan JS (±45 platform)'));
  } catch (err) {
    kosongkanNode(wadah);
    wadah.appendChild(buatNode('span', 'badge off', 'Gagal memuat status: ' + err.message));
  }
}
const btnMuatOsint = el('btnMuatOsint');
if (btnMuatOsint) btnMuatOsint.addEventListener('click', async function() {
  await sibuk(btnMuatOsint, async function() { await muatOsintStatus(); });
});
const formOsint = el('formOsint');
if (formOsint) formOsint.addEventListener('submit', async function(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  const jenis = String(f.get('jenis') || 'username');
  const target = String(f.get('target') || '').trim();
  const kategori = String(f.get('kategori') || '').trim();
  if (!target) { isi('hasilOsint', 'Target wajib diisi.', true); return; }
  if (!(await konfirmasi('Mulai scan OSINT', 'Scan ' + jenis + ' "' + target + '"' + (kategori ? ' kategori ' + kategori : '') + '? Proses bisa beberapa menit.'))) return;
  const tombol = e.target.querySelector('button[type="submit"]');
  await sibuk(tombol, async function() {
    try {
      pasangTautanUnduh('tautanOsint', null);
      teks('logOsint', '');
      isi('hasilOsint', 'Memulai scan…');
      const r = await api('/api/osint/scan', { jenis: jenis, target: target, kategori: kategori });
      isi('hasilOsint', r.pesan || 'Scan dimulai.');
      toast('Scan OSINT dimulai');
      if (r.jobId) {
        pantauJob(r.jobId, {
          statusId: 'hasilOsint', logId: 'logOsint',
          onSelesai: function(h) {
            let teksHasil = h.teks || 'Scan selesai tanpa hasil teks.';
            teksHasil += '\\n\\n✅ Scan selesai dalam ' + (h.durasiDetik || 0) + ' dtk • ' + (h.jumlah || 0) + ' platform diperiksa' + (h.modeBawaan ? ' (mode bawaan JS)' : ' (user-scanner)');
            isi('hasilOsint', teksHasil);
            if (h.downloadUrl) pasangTautanUnduh('tautanOsint', h.downloadUrl, '⬇️ Unduh JSON lengkap');
            toast('Scan OSINT selesai');
          }
        });
      }
    } catch (err) { isi('hasilOsint', 'Gagal: ' + err.message, true); toast('Gagal scan: ' + err.message, true); }
  });
});
const btnOsintModul = el('btnOsintModul');
if (btnOsintModul) btnOsintModul.addEventListener('click', async function() {
  const jenisEl = el('osintJenis');
  const jenis = jenisEl ? jenisEl.value : 'username';
  await sibuk(btnOsintModul, async function() {
    try {
      isi('hasilOsint', 'Mengambil daftar modul ' + jenis + '…');
      const r = await apiGet('/api/osint/modul?jenis=' + encodeURIComponent(jenis));
      isi('hasilOsint', r.modul || r.pesan || 'Daftar modul kosong.');
      if (r.modul) toast('Daftar modul dimuat'); else toast('user-scanner belum terinstall', true);
    } catch (err) { isi('hasilOsint', 'Gagal: ' + err.message, true); toast('Gagal: ' + err.message, true); }
  });
});

// ---------- Pemuatan awal & refresh ----------
async function muatSemuaPanelBaru() {
  await Promise.allSettled([muatFitur(), muatAkun(), muatSpamStatus(), muatAdbStatus(), muatVideoStatus(), muatOsintStatus()]);
}


muatStatus(); muatQr(); muatJadwal(); muatSemuaPanelBaru();
setInterval(muatStatus, 15000);
setInterval(muatQr, 30000);
setInterval(muatSpamStatus, 5000);
</script>
</body></html>`;
}

const MAKS_BODY_BYTE = 100000;
function bacaBody(req) {
  return new Promise((resolve, reject) => {
    const potongan = [];
    let total = 0;
    let selesai = false;
    const gagal = (e) => { if (!selesai) { selesai = true; reject(e); } };
    let buang = false;
    req.on('data', (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      total += buf.length;
      if (buang) {
        // Lewat batas: buang isi sampai habis agar respons 413 benar-benar
        // sampai ke client (destroy socket di tengah jalan membuatnya melihat
        // connection reset, bukan status). Batas keras 2 MB tetap memutus
        // client yang tidak pernah berhenti mengirim.
        if (total > 2000000) { req.destroy(); }
        return;
      }
      if (total > MAKS_BODY_BYTE) { buang = true; potongan.length = 0; return; }
      potongan.push(buf);
    });
    req.on('end', () => {
      if (selesai) return;
      if (buang) {
        const e = new Error('body terlalu besar (maks ' + MAKS_BODY_BYTE + ' byte)');
        e.statusCode = 413;
        return gagal(e);
      }
      selesai = true;
      const data = Buffer.concat(potongan).toString('utf8');
      const ct = String(req.headers['content-type'] || '');
      if (ct.includes('application/json')) {
        try { resolve({ json: data ? JSON.parse(data) : {}, form: new URLSearchParams(data) }); }
        catch (e) { reject(e); }
      } else resolve({ json: null, form: new URLSearchParams(data) });
    });
    req.on('error', gagal);
  });
}
function jsonRes(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  return res.end(JSON.stringify(obj));
}
function teksRes(res, status, teks) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  return res.end(teks);
}

async function buatServerDashboard(opsi = {}) {
  const host = opsi.host || process.env.WA_DASHBOARD_HOST || '127.0.0.1';
  const port = opsi.port !== undefined ? opsi.port : (parseInt(process.env.WA_DASHBOARD_PORT || '3000', 10) || 3000);
  const token = opsi.token !== undefined ? opsi.token : String(process.env.WA_DASHBOARD_TOKEN || '').trim();
  const getState = opsi.getState || (() => ({}));
  const log = opsi.log || console.log;
  const hostTerbuka = ['0.0.0.0', '::'].includes(String(host).trim());
  if (hostTerbuka && !token) throw new Error('WA_DASHBOARD_TOKEN wajib diisi bila WA_DASHBOARD_HOST=' + host + ' (dashboard bisa mengirim pesan & broadcast)');
  const originDiizinkan = opsi.allowedOrigins !== undefined
    ? daftarOriginDiizinkan(opsi.allowedOrigins)
    : undefined;
  const opsiGrup = { sock: opsi.sock || null, getSock: opsi.getSock || null };
  const ambilSock = () => { try { return typeof opsi.getSock === 'function' ? opsi.getSock() : opsi.sock; } catch (_) { return null; } };
  const webWaOpsi = opsi.webWa && typeof opsi.webWa === 'object' ? opsi.webWa : {};
  const tokoChatWa = webWaOpsi.toko || buatTokoChatWa();
  const layananWebWa = buatLayananWebWa({
    token,
    getState,
    getSock: ambilSock,
    terhubung: webWaOpsi.terhubung,
    toko: tokoChatWa,
    kirimChat: webWaOpsi.kirimChat,
    namaChat: webWaOpsi.namaChat,
    daftarGrup: () => daftarGrupDashboard(opsiGrup),
    log
  });

  const unggah = buatPengelolaUpload({ dir: opsi.uploadDir || path.join(__dirname, 'temp', 'dashboard-uploads'), maksByte: opsi.maksUploadByte || undefined });
  try { unggah.bersihkanLama(); } catch (_) {}
  const jobs = buatPengelolaJob({ maksSimpan: 100 });
  const berkasHasil = new Map();
  const jarvisTertunda = new Map();
  const MAKS_TERTUNDA_MS = 5 * 60 * 1000;

  function urlUnduh(id) {
    return '/api/unduh/' + encodeURIComponent(id) + (token ? '?token=' + encodeURIComponent(token) : '');
  }
  function daftarkanUnduhan(filePath, nama) {
    const abs = path.resolve(String(filePath || ''));
    if (!abs || !fs.existsSync(abs)) return null;
    let st;
    try { st = fs.statSync(abs); } catch (_) { return null; }
    if (!st.isFile()) return null;
    const id = 'h_' + crypto.randomBytes(8).toString('hex');
    const nm = namaBerkasAman(nama || path.basename(abs));
    berkasHasil.set(id, { id, path: abs, nama: nm, ukuranByte: st.size, waktu: Date.now() });
    while (berkasHasil.size > 200) {
      const kunciLama = berkasHasil.keys().next().value;
      if (kunciLama === undefined) break;
      berkasHasil.delete(kunciLama);
    }
    return id;
  }
  function infoUnduhan(id) {
    return id ? { unduhId: id, downloadUrl: urlUnduh(id) } : {};
  }
  function namaAkunAman(v) {
    return String(v || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  }
  function ambilKonteksJarvis() {
    if (typeof opsi.konteksJarvis === 'function') {
      try {
        const k = opsi.konteksJarvis();
        if (k && typeof k === 'object') return Object.assign({}, k);
      } catch (_) {}
    }
    const st = getState() || {};
    return {
      sock: ambilSock(),
      log,
      rootDir: __dirname,
      dariWA: false,
      izinkanInstal: true,
      getStatus: () => ({ status: st.status || '-', akun: st.akun || '-' })
    };
  }
  function riwayatJarvisAman(v) {
    if (!Array.isArray(v)) return [];
    return v.slice(-8)
      .filter((x) => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string')
      .map((x) => ({ role: x.role, content: x.content.slice(0, 1500) }));
  }
  function bersihkanTertundaJarvis() {
    const batas = Date.now() - MAKS_TERTUNDA_MS;
    for (const [id, v] of jarvisTertunda) if (v.waktu < batas) jarvisTertunda.delete(id);
  }

  let kirimBerjalan = false;
  let spamStatus = { aktif: false, target: null, jumlah: 0, terkirim: 0, mulai: null, selesai: null, error: null, modePesan: 0 };
  let menutupDashboard = false;

  async function cekGrupBolehDiatur(jid) {
    const { daftar, terverifikasi } = await ambilGrupDashboard(opsiGrup);
    if (terverifikasi && !daftar.some((g) => g.group_jid === jid)) return false;
    return true;
  }
  async function simpanGrup(jid, update) {
    // Isi badwords default HANYA bila badwords efektif (dari update, atau
    // yang sudah tersimpan) kosong — menyalakan anti-toxic via API parsial
    // tidak lagi menimpa daftar custom yang sudah ada di config.
    const efektif = { ...update };
    if ((update.anti_toxic || update.kick_toxic)) {
      const tersimpanKini = loadG()[jid] || {};
      const badwordsEfektif = 'badwords' in update ? update.badwords : (tersimpanKini.badwords || '');
      if (!String(badwordsEfektif || '').trim()) efektif.badwords = DEFAULT_BADWORDS;
    }
    const tersimpan = updG(jid, efektif);
    log('[DASHBOARD] Grup ' + jid + ' diperbarui: ' + Object.keys(update).join(', '));
    return ringkasGrup({ ...tersimpan, group_jid: jid, group_name: tersimpan.group_name || jid });
  }
  function tutupServerDashboard() {
    if (menutupDashboard) return;
    menutupDashboard = true;
    try {
      if (typeof opsi.matikanDashboard === 'function') opsi.matikanDashboard();
      else server.close();
    } catch (_) {
      try { server.close(); } catch (_) {}
    }
    try { server.closeAllConnections?.(); } catch (_) {}
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      // Ikon halaman tidak membawa data sensitif. Sajikan 204 agar browser
      // tidak mencatat error 401 di konsol saat membuka dashboard.
      if (req.method === 'GET' && url.pathname === '/favicon.ico') {
        res.writeHead(204); return res.end();
      }
      if (!tokenValid(req, url, token)) {
        return teksRes(res, 401, '401 Unauthorized — sertakan ?token=… atau header x-dashboard-token');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD' && asalLintasOrigin(req, originDiizinkan)) {
        try {
          log('[DASHBOARD] Tolak POST lintas situs: ' + req.method + ' ' + url.pathname +
            ' origin=' + (req.headers.origin || '-') +
            ' host=' + (req.headers.host || '-') +
            ' x-forwarded-host=' + (req.headers['x-forwarded-host'] || '-') +
            ' sec-fetch-site=' + (req.headers['sec-fetch-site'] || '-'));
        } catch (_) {}
        return url.pathname.startsWith('/api/')
          ? jsonRes(res, 403, { pesan: '403 Origin tidak dikenal (tolak POST lintas situs)' })
          : teksRes(res, 403, '403 Origin tidak dikenal (tolak POST lintas situs)');
      }
      if (await layananWebWa.tangani(req, res, url)) return;

      // ---------- Unggah & unduh berkas ----------
      if (req.method === 'POST' && url.pathname === '/api/upload') {
        const cl = Number(req.headers['content-length']);
        if (Number.isFinite(cl) && cl > unggah.maksByte) {
          res.setHeader('Connection', 'close');
          jsonRes(res, 413, { pesan: 'berkas terlalu besar (maks ' + Math.round(unggah.maksByte / 1048576) + ' MB)' });
          try { req.resume(); } catch (_) {}
          return;
        }
        const namaMentah = url.searchParams.get('nama') || req.headers['x-nama-berkas'] || 'berkas';
        const jenis = url.searchParams.get('jenis') || 'file';
        try {
          const entri = await unggah.simpanStream(req, String(namaMentah), jenis);
          log('[DASHBOARD] Upload selesai: ' + entri.nama + ' (' + entri.ukuranByte + ' byte, jenis ' + entri.jenis + ')');
          return jsonRes(res, 201, {
            pesan: 'Berkas terunggah: ' + entri.nama,
            id: entri.id, nama: entri.nama, jenis: entri.jenis, ukuranByte: entri.ukuranByte,
            ...infoUnduhan(entri.id)
          });
        } catch (e) {
          try { req.resume(); } catch (_) {}
          return jsonRes(res, e.statusCode || 400, { pesan: e.message || 'upload gagal' });
        }
      }
      if (req.method === 'GET' && (url.pathname === '/api/unduh' || url.pathname.startsWith('/api/unduh/'))) {
        let idMentah = String(url.searchParams.get('id') || '');
        if (url.pathname.startsWith('/api/unduh/')) {
          try { idMentah = decodeURIComponent(url.pathname.slice('/api/unduh/'.length)); }
          catch (_) { return jsonRes(res, 400, { pesan: 'ID unduhan tidak valid' }); }
        }
        const entri = unggah.ambil(idMentah) || berkasHasil.get(idMentah);
        if (!entri || !fs.existsSync(entri.path)) return teksRes(res, 404, '404 berkas tidak ditemukan');
        const ext = path.extname(entri.nama || entri.path).toLowerCase();
        const tipe = {
          '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
          '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
          '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.lrc': 'text/plain; charset=utf-8',
          '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
          '.json': 'application/json; charset=utf-8', '.zip': 'application/zip', '.apk': 'application/vnd.android.package-archive'
        }[ext] || 'application/octet-stream';
        let ukuran = entri.ukuranByte;
        try { ukuran = fs.statSync(entri.path).size; } catch (_) {}
        const nmFallback = String(entri.nama || 'berkas').replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
        const nmUtf8 = encodeURIComponent(String(entri.nama || 'berkas')).replace(/'/g, '%27');
        res.writeHead(200, {
          'Content-Type': tipe,
          'Content-Length': ukuran,
          'Content-Disposition': 'attachment; filename="' + nmFallback + '"; filename*=UTF-8\'\'' + nmUtf8,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        });
        const stream = fs.createReadStream(entri.path);
        stream.on('error', () => { try { res.destroy(); } catch (_) {} });
        return stream.pipe(res);
      }

      // ---------- Status & halaman ----------
      if (req.method === 'GET' && url.pathname === '/api/status') {
        const st = getState() || {};
        return jsonRes(res, 200, {
          akun: st.akun || null,
          status: st.status || null,
          adaQr: Boolean(st.qr),
          kodePairing: st.kodePairing || null,
          statistik: ambilStatistik(),
          ramProsesMb: Math.round(process.memoryUsage().rss / 1048576),
          uptimeDetik: Math.round(process.uptime()),
          loadavg: os.loadavg()[0],
          jadwalBroadcast: jadwalBroadcast.size,
          jumlahGrup: (await daftarGrupDashboard(opsiGrup)).length,
          dashboard: { host, port, tokenAktif: Boolean(token), aktif: true }
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/qr') {
        const st = getState() || {};
        return jsonRes(res, 200, { adaQr: Boolean(st.qr), qrDataUrl: await qrDataUrlDariState(st), kodePairing: st.kodePairing || null });
      }
      if (req.method === 'GET' && url.pathname === '/api/groups') {
        return jsonRes(res, 200, (await daftarGrupDashboard(opsiGrup)).map(ringkasGrup));
      }
      if (req.method === 'GET' && url.pathname === '/api/jadwal') {
        return jsonRes(res, 200, [...jadwalBroadcast.values()]);
      }
      if (req.method === 'GET' && url.pathname === '/api/fitur/status') {
        const [ffmpegStiker, ffmpegVideo, whisper, ytdlp, adb, osint] = await Promise.all([
          cekFFmpeg().catch(() => false),
          cekFFmpegVideo().catch(() => false),
          cekWhisper().catch(() => false),
          cekYtDlp().catch(() => false),
          cekAdb().catch((e) => ({ ada: false, pesan: e.message })),
          cekUserScanner().catch((e) => ({ ada: false, pesan: e.message }))
        ]);
        return jsonRes(res, 200, {
          ffmpegStiker: Boolean(ffmpegStiker),
          ffmpegVideo: Boolean(ffmpegVideo),
          whisper: Boolean(whisper),
          ytdlp: Boolean(ytdlp),
          ai: aiTerkonfigurasi(),
          adb: { ada: Boolean(adb.ada), versi: adb.versi || null, pesan: adb.pesan || null },
          osint: { ada: Boolean(osint.ada), cara: osint.cara || null },
          uploadMaksMb: Math.round(unggah.maksByte / 1048576),
          dashboard: { host, port, tokenAktif: Boolean(token), aktif: true }
        });
      }
      if (req.method === 'GET' && url.pathname === '/') {
        const st = getState() || {};
        const qrDataUrl = await qrDataUrlDariState(st);
        if (req.url === '/' || req.url.startsWith('/?')) {
          const daftarGrup = await daftarGrupDashboard(opsiGrup);
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff'
          });
          return res.end(halamanDashboard({ ...st, qrDataUrl, jadwal: [...jadwalBroadcast.values()] }, ambilStatistik(), daftarGrup, token));
        }
      }
      if (req.method === 'GET' && url.pathname === '/index.html') {
        const st = getState() || {};
        const qrDataUrl = await qrDataUrlDariState(st);
        const daftarGrup = await daftarGrupDashboard(opsiGrup);
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff'
        });
        return res.end(halamanDashboard({ ...st, qrDataUrl, jadwal: [...jadwalBroadcast.values()] }, ambilStatistik(), daftarGrup, token));
      }
      if (req.method === 'GET' && url.pathname === '/api/dashboard/status') {
        const st = getState() || {};
        return jsonRes(res, 200, {
          aktif: true, host, port, tokenAktif: Boolean(token),
          uptimeDetik: Math.round(process.uptime()),
          status: st.status || null, akun: st.akun || null
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/dashboard/mati') {
        await bacaBody(req).catch(() => null);
        log('[DASHBOARD] Dashboard dimatikan dari browser.');
        jsonRes(res, 200, { pesan: 'Dashboard dimatikan. Nyalakan lagi lewat terminal menu [12] atau jalankan ulang bot.' });
        setTimeout(tutupServerDashboard, 250);
        return;
      }

      // ---------- Akun WhatsApp (butuh proses bot) ----------
      if (req.method === 'GET' && url.pathname === '/api/akun') {
        if (typeof opsi.daftarAkun !== 'function') {
          return jsonRes(res, 200, { tersedia: false, pesan: 'Manajemen akun hanya tersedia saat dashboard berjalan di proses bot (npm start).', aktif: null, terhubung: false, daftar: [] });
        }
        const data = await opsi.daftarAkun();
        return jsonRes(res, 200, { tersedia: true, ...(data || {}) });
      }
      if (req.method === 'POST' && ['/api/akun/ganti', '/api/akun/tambah', '/api/akun/hapus', '/api/akun/hubungkan'].includes(url.pathname)) {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        if (typeof opsi.daftarAkun !== 'function') {
          return jsonRes(res, 503, { pesan: 'Manajemen akun hanya tersedia saat dashboard berjalan di proses bot (npm start).' });
        }
        if (url.pathname === '/api/akun/ganti' || url.pathname === '/api/akun/tambah') {
          const nama = namaAkunAman(data.nama);
          if (!nama) return jsonRes(res, 400, { pesan: 'Nama akun wajib diisi (huruf/angka/_/-)' });
          const fn = url.pathname === '/api/akun/tambah'
            ? (typeof opsi.tambahAkun === 'function' ? opsi.tambahAkun : opsi.gantiAkun)
            : opsi.gantiAkun;
          if (typeof fn !== 'function') return jsonRes(res, 503, { pesan: 'Aksi akun belum didukung proses bot ini.' });
          const r = await fn(nama);
          const pesan = typeof r === 'string' ? r : (r && r.pesan) || ('Akun "' + nama + '" diproses.');
          return jsonRes(res, 200, { pesan, akun: nama, hasil: r && typeof r === 'object' ? r : null });
        }
        if (url.pathname === '/api/akun/hapus') {
          const nama = namaAkunAman(data.nama);
          if (!nama) return jsonRes(res, 400, { pesan: 'Nama akun wajib diisi' });
          if (String(data.konfirmasi || '').trim() !== nama) return jsonRes(res, 400, { pesan: 'Ketik ulang nama akun persis untuk konfirmasi hapus' });
          if (typeof opsi.hapusAkun !== 'function') return jsonRes(res, 503, { pesan: 'Hapus akun belum didukung proses bot ini.' });
          const r = await opsi.hapusAkun(nama);
          const pesan = typeof r === 'string' ? r : (r && r.pesan) || ('Akun "' + nama + '" dihapus.');
          return jsonRes(res, 200, { pesan, hasil: r && typeof r === 'object' ? r : null });
        }
        // hubungkan perangkat
        const metode = String(data.metode || 'qr').toLowerCase();
        if (!['qr', 'pairing', 'cloud'].includes(metode)) return jsonRes(res, 400, { pesan: 'Metode harus qr, pairing, atau cloud' });
        const param = { metode };
        if (metode === 'pairing') {
          const nomor = String(data.nomor || '').replace(/[^0-9]/g, '');
          if (nomor.length < 9 || nomor.length > 15) return jsonRes(res, 400, { pesan: 'Nomor pairing harus 9-15 digit (contoh 628123456789)' });
          param.nomor = nomor;
        }
        if (metode === 'cloud') {
          const phoneId = String(data.phoneId || '').trim();
          const tokenCloud = String(data.token || '').trim();
          if (!phoneId || !tokenCloud) return jsonRes(res, 400, { pesan: 'Phone Number ID dan Access Token wajib diisi' });
          if (phoneId.length > 100 || tokenCloud.length > 1000) return jsonRes(res, 400, { pesan: 'Kredensial Cloud API tidak valid' });
          param.phoneId = phoneId; param.token = tokenCloud;
        }
        if (typeof opsi.hubungkanAkun !== 'function') return jsonRes(res, 503, { pesan: 'Hubungkan perangkat belum didukung proses bot ini.' });
        const r = await opsi.hubungkanAkun(param);
        const pesan = typeof r === 'string' ? r : (r && r.pesan) || ('Menghubungkan perangkat lewat ' + metode + '…');
        return jsonRes(res, 200, { pesan, metode, hasil: r && typeof r === 'object' ? r : null });
      }

      // ---------- Tools bonus ----------
      if (req.method === 'POST' && url.pathname === '/api/bonus') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const aksi = String(data.aksi || '').toLowerCase();
        const teks = String(data.teks || '').slice(0, 4000);
        const target = String(data.target || '').slice(0, 20).toLowerCase();
        const ip = String(data.ip || '').trim().slice(0, 200);
        let pesan;
        if (aksi === 'waktu') pesan = getWaktu();
        else if (aksi === 'ping') {
          const t0 = Date.now();
          pesan = (await getPublicIP()) + '\n⏱️ Respons dalam ' + (Date.now() - t0) + ' ms';
        } else if (aksi === 'base64-encode' || aksi === 'encode') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Teks wajib diisi' });
          pesan = encodeBase64(teks);
        } else if (aksi === 'base64-decode' || aksi === 'decode') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Kode Base64 wajib diisi' });
          pesan = decodeBase64(teks);
        } else if (aksi === 'terjemahan') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Teks wajib diisi' });
          pesan = await translateText(teks, target || 'id');
        } else if (aksi === 'konversi') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Contoh: 10 km m / 100 c f / 2 kg g' });
          pesan = konversiSatuan(teks);
        } else if (aksi === 'fakta') pesan = getFakta();
        else if (aksi === 'quote') pesan = getQuote();
        else if (aksi === 'ipinfo') pesan = await getIpInfo(ip);
        else if (aksi === 'wiki') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Topik wajib diisi' });
          pesan = await getWikipedia(teks);
        } else if (aksi === 'cuaca') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Nama kota wajib diisi' });
          pesan = await getCuaca(teks);
        } else if (aksi === 'hitung') {
          if (!teks) return jsonRes(res, 400, { pesan: 'Rumus wajib diisi' });
          pesan = hitungMatematika(teks);
        } else if (aksi === 'joke') pesan = getJoke();
        else return jsonRes(res, 400, { pesan: 'Aksi tools bonus tidak dikenal' });
        return jsonRes(res, 200, { pesan: String(pesan ?? '') });
      }

      // ---------- J.A.R.V.I.S ----------
      if (req.method === 'POST' && url.pathname === '/api/jarvis/chat') {
        bersihkanTertundaJarvis();
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const teks = String(data.pesan || '').trim().slice(0, 4000);
        if (!teks) return jsonRes(res, 400, { pesan: 'Pesan wajib diisi' });
        const riwayat = riwayatJarvisAman(data.riwayat);
        const ctx = Object.assign(ambilKonteksJarvis(), { konfirmasi: async () => 'tunda' });
        const hasil = await prosesAgenCerdas(teks, ctx, { riwayat, log: () => {} });
        if (hasil && hasil.tertunda) {
          const id = crypto.randomBytes(8).toString('hex');
          jarvisTertunda.set(id, { id, langkah: hasil.langkah || [], waktu: Date.now(), pesan: teks });
          const langkahRingkas = (hasil.langkah || []).map((l) => ({ tool: l.tool, arg: l.arg || {} }));
          return jsonRes(res, 200, { pesan: hasil.teks || 'Aksi butuh konfirmasi.', tertunda: true, ok: false, konfirmasi: { id, langkah: langkahRingkas } });
        }
        return jsonRes(res, 200, {
          pesan: hasil && typeof hasil === 'object' ? (hasil.teks || '✅ Selesai.') : String(hasil || '✅ Selesai.'),
          ok: !(hasil && typeof hasil === 'object' && hasil.ok === false),
          tertunda: false,
          langkah: Array.isArray(hasil && hasil.langkah) ? hasil.langkah.map((l) => ({ tool: l.tool })) : []
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/jarvis/konfirmasi') {
        bersihkanTertundaJarvis();
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const id = String(data.id || '');
        const entri = jarvisTertunda.get(id);
        if (!entri) return jsonRes(res, 404, { pesan: 'Konfirmasi tidak ditemukan atau sudah kedaluwarsa' });
        jarvisTertunda.delete(id);
        if (!data.setuju) return jsonRes(res, 200, { ok: false, pesan: '⏹️ Dibatalkan oleh pengguna.' });
        const ctx = ambilKonteksJarvis();
        const hasil = await jalankanRencana({ langkah: entri.langkah || [] }, ctx, { dikonfirmasi: true });
        return jsonRes(res, 200, {
          ok: hasil.ok !== false,
          pesan: hasil.teks || '✅ Selesai.',
          langkah: Array.isArray(hasil.langkah) ? hasil.langkah.map((l) => ({ tool: l.tool })) : []
        });
      }

      // ---------- Spam terkontrol ----------
      if (req.method === 'GET' && url.pathname === '/api/spam/status') {
        return jsonRes(res, 200, { aktif: Boolean(spamStatus.aktif || adaSpamAktif()), status: spamStatus });
      }
      if (req.method === 'POST' && url.pathname === '/api/spam') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        if (!data.yakin) return jsonRes(res, 400, { pesan: 'Konfirmasi mulai spam wajib disetujui' });
        const sock = ambilSock();
        if (!sock || typeof sock.sendMessage !== 'function') return jsonRes(res, 503, { pesan: 'Bot belum terhubung ke WhatsApp (mode QR/Pairing) — spam tidak bisa dijalankan dari dashboard ini.' });
        const target = String(data.target || '').trim();
        if (!jidDariTarget(target)) return jsonRes(res, 400, { pesan: 'Nomor tujuan tidak valid (perlu 9-15 digit, contoh 628123456789; awalan 08 otomatis jadi 62).' });
        const mode = data.mode === 'daftar' ? 'daftar' : 'satu';
        let daftar = [];
        if (mode === 'daftar') {
          const mentah = Array.isArray(data.pesanList) ? data.pesanList : String(data.pesanList || '').split(/\r?\n/);
          daftar = mentah.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20);
        } else {
          const satu = String(data.pesan || '').trim();
          if (satu) daftar = [satu];
        }
        if (!daftar.length) return jsonRes(res, 400, { pesan: 'Isi pesan spam wajib diisi' });
        if (spamStatus.aktif || adaSpamAktif()) return jsonRes(res, 409, { pesan: 'Spam lain masih berjalan — hentikan dulu atau tunggu selesai.' });
        const jumlah = Math.min(Math.max(parseInt(data.jumlah, 10) || 10, 1), 100);
        const dMin = Math.min(Math.max(parseInt(data.delayMin, 10) || 3, 2), 60);
        const dMax = Math.min(Math.max(parseInt(data.delayMax, 10) || 8, dMin), 120);
        spamStatus = { aktif: true, target, jumlah, terkirim: 0, mulai: Date.now(), selesai: null, error: null, modePesan: daftar.length };
        jsonRes(res, 202, { pesan: 'Spam dimulai di latar belakang ke ' + target + ' (' + jumlah + 'x, delay ' + dMin + '–' + dMax + ' dtk).' });
        const logSpam = (m) => {
          const cocok = /\((\d+)\/(\d+)\) Terkirim/.exec(String(m || ''));
          if (cocok) spamStatus.terkirim = parseInt(cocok[1], 10) || spamStatus.terkirim;
          log(m);
        };
        kirimSpam(sock, target, daftar, { jumlah, delayMin: dMin, delayMax: dMax, log: logSpam })
          .then((n) => {
            spamStatus.aktif = false;
            spamStatus.terkirim = n;
            spamStatus.selesai = Date.now();
            log('[DASHBOARD] Spam selesai: ' + n + '/' + jumlah + ' ke ' + target);
          })
          .catch((e) => {
            spamStatus.aktif = false;
            spamStatus.error = String((e && e.message) || e);
            spamStatus.selesai = Date.now();
            log('[DASHBOARD] Spam gagal: ' + spamStatus.error);
          });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/spam/stop') {
        await bacaBody(req).catch(() => null);
        const n = hentikanSemuaSpam();
        log('[DASHBOARD] Stop spam diminta dari browser (' + n + ' target).');
        return jsonRes(res, 200, { pesan: n ? 'Permintaan berhenti dikirim ke ' + n + ' spam aktif.' : 'Tidak ada spam aktif untuk dihentikan.', dihentikan: n });
      }

      // ---------- ADB Console ----------
      if (req.method === 'GET' && url.pathname === '/api/adb/status') {
        const cek = await cekAdb();
        let perangkat = [];
        let pesanGagal = null;
        if (cek.ada) {
          try { perangkat = await daftarPerangkat(); }
          catch (e) { pesanGagal = 'Gagal menjalankan adb devices: ' + e.message; }
        }
        return jsonRes(res, 200, {
          ada: Boolean(cek.ada), versi: cek.ada ? cek.versi : null,
          pesan: cek.ada ? pesanGagal : cek.pesan,
          perangkat
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/adb/aksi') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const aksi = String(data.aksi || '').toLowerCase();
        const serial = String(data.serial || '').trim();
        if (!serialValid(serial)) return jsonRes(res, 400, { pesan: 'Serial perangkat tidak valid' });
        const ambilUpload = (id, jenisBoleh) => {
          const entri = unggah.ambil(String(id || ''));
          if (!entri) throw Object.assign(new Error('Berkas unggahan tidak ditemukan — unggah ulang dulu'), { statusCode: 400 });
          if (jenisBoleh && !jenisBoleh.includes(entri.jenis)) throw Object.assign(new Error('Jenis berkas unggahan tidak sesuai'), { statusCode: 400 });
          return entri;
        };
        try {
          if (aksi === 'info') {
            const i = await ambilInfoPerangkat(serial);
            const pesan = [
              '📱 Info Perangkat',
              '• Model   : ' + (i.model || '-'),
              '• Android : ' + (i.android || '-') + (i.sdk ? ' (SDK ' + i.sdk + ')' : ''),
              '• Serial  : ' + (i.serialNo || serial),
              '• Baterai : ' + (i.baterai || '-')
            ].join('\n');
            return jsonRes(res, 200, { pesan, info: i });
          }
          if (aksi === 'screenshot') {
            const f = await screenshot(serial, path.join(__dirname, 'hasil_adb'));
            const unduhId = daftarkanUnduhan(f);
            return jsonRes(res, 200, { pesan: '✅ Screenshot tersimpan: ' + f + ' (' + Math.round(fs.statSync(f).size / 1024) + ' KB)', filePath: f, ...infoUnduhan(unduhId) });
          }
          if (aksi === 'install') {
            const entri = ambilUpload(data.uploadId, ['apk']);
            const out = await installApk(serial, entri.path);
            return jsonRes(res, 200, { pesan: '✅ ' + out });
          }
          if (aksi === 'push') {
            const entri = ambilUpload(data.uploadId, ['file', 'apk', 'audio', 'lirik', 'stiker']);
            const remote = String(data.remote || '').trim();
            if (!remote || remote.length > 500 || remote.includes('\0')) return jsonRes(res, 400, { pesan: 'Path tujuan di perangkat wajib diisi (maks 500 karakter)' });
            const tujuan = remote.endsWith('/') ? remote + entri.nama : remote;
            const out = await pushFile(serial, entri.path, tujuan);
            return jsonRes(res, 200, { pesan: '✅ ' + out });
          }
          if (aksi === 'pull') {
            const remote = String(data.remote || '').trim();
            if (!remote || remote.length > 500 || remote.includes('\0')) return jsonRes(res, 400, { pesan: 'Path file di perangkat wajib diisi (maks 500 karakter)' });
            const dir = path.join(__dirname, 'hasil_adb');
            fs.mkdirSync(dir, { recursive: true });
            const nama = 'pull-' + Date.now() + '-' + namaBerkasAman(path.basename(remote.replace(/[\\/]+$/, '')) || 'berkas');
            const lokal = path.join(dir, nama);
            const out = await pullFile(serial, remote, lokal);
            const unduhId = daftarkanUnduhan(lokal);
            return jsonRes(res, 200, { pesan: '✅ ' + out, filePath: lokal, ...infoUnduhan(unduhId) });
          }
          if (aksi === 'shell') {
            const cmd = String(data.cmd || '').trim();
            if (!cmd || cmd.length > 500) return jsonRes(res, 400, { pesan: 'Perintah shell wajib diisi (maks 500 karakter)' });
            const out = await shellPerangkat(serial, cmd);
            return jsonRes(res, 200, { pesan: '🖥️ Hasil:\n' + (out || '(tanpa output)') });
          }
          if (aksi === 'uninstall') {
            const paket = String(data.paket || '').trim();
            if (!namaPaketValid(paket)) return jsonRes(res, 400, { pesan: 'Nama paket tidak valid (contoh com.example.app)' });
            const out = await uninstallPaket(serial, paket);
            return jsonRes(res, 200, { pesan: '✅ ' + out });
          }
          if (aksi === 'reboot') {
            await rebootPerangkat(serial);
            return jsonRes(res, 200, { pesan: '✅ Perangkat direboot.' });
          }
          return jsonRes(res, 400, { pesan: 'Aksi ADB tidak dikenal' });
        } catch (e) {
          const detail = String(e.stderr || e.message || e).trim().split('\n')[0];
          return jsonRes(res, e.statusCode || 500, { pesan: 'Aksi ADB gagal: ' + detail });
        }
      }

      // ---------- Video lirik ----------
      if (req.method === 'GET' && url.pathname === '/api/video/status') {
        return jsonRes(res, 200, {
          ffmpeg: await cekFFmpegVideo().catch(() => false),
          whisper: await cekWhisper().catch(() => false),
          antrean: infoAntreanRender()
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/video/render') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        if (!(await cekFFmpegVideo().catch(() => false))) {
          return jsonRes(res, 503, { pesan: 'ffmpeg dengan libx264/aac tidak ditemukan. Install: sudo apt install -y ffmpeg' });
        }
        const entriAudio = unggah.ambil(String(data.uploadIdAudio || ''));
        if (!entriAudio) return jsonRes(res, 400, { pesan: 'Unggah berkas audio terlebih dahulu' });
        if (entriAudio.jenis !== 'audio') return jsonRes(res, 400, { pesan: 'Berkas audio harus diunggah dengan jenis audio' });
        const sumber = String(data.sumber || 'lrc').toLowerCase();
        if (!['lrc', 'srt', 'teks', 'ketik', 'whisper'].includes(sumber)) return jsonRes(res, 400, { pesan: 'Sumber lirik tidak dikenal' });
        let entriLirik = null;
        let lirikTeks = String(data.lirikTeks || '').trim().slice(0, 50000);
        if (['lrc', 'srt', 'teks'].includes(sumber)) {
          entriLirik = unggah.ambil(String(data.uploadIdLirik || ''));
          if (!entriLirik) return jsonRes(res, 400, { pesan: 'Unggah berkas lirik (.lrc/.srt/.txt) terlebih dahulu' });
          if (entriLirik.jenis !== 'lirik') return jsonRes(res, 400, { pesan: 'Berkas lirik harus diunggah dengan jenis lirik' });
        } else if (sumber === 'ketik') {
          if (!lirikTeks) return jsonRes(res, 400, { pesan: 'Teks lirik wajib diisi' });
        } else if (sumber === 'whisper') {
          if (!(await cekWhisper().catch(() => false))) {
            return jsonRes(res, 503, { pesan: 'Binary whisper tidak ditemukan. Install: pip install openai-whisper — atau pakai sumber LRC/SRT/teks.' });
          }
        }
        const judulMentah = String(data.judul || '').trim().slice(0, 100)
          || path.basename(entriAudio.nama, path.extname(entriAudio.nama)).replace(/[_-]+/g, ' ').trim()
          || 'video lirik';
        const gaya = data.gaya === 'baris' ? 'baris' : 'kata';
        const presetUkuran = {
          '2': { lebar: 720, tinggi: 1280, fps: 30 },
          '3': { lebar: 1080, tinggi: 1920, fps: 60 },
          '4': { lebar: 2160, tinggi: 3840, fps: 60 }
        }[String(data.ukuran || '1')] || { lebar: 1080, tinggi: 1920, fps: 30 };
        const jeda = Math.max(0, parseFloat(String(data.jeda || '0').replace(',', '.')) || 0);
        const job = jobs.buat('video', { judul: judulMentah, sumber, langkah: 'menyiapkan' });
        jsonRes(res, 202, { pesan: 'Render video lirik dimulai di latar belakang. Pantau status di panel hasil.', jobId: job.id });
        jobs.jalankan(job, async () => {
          const logJob = (m) => {
            const teksLog = String(m || '').slice(0, 400);
            if (!teksLog) return;
            job.log.push(teksLog);
            if (job.log.length > 200) job.log.shift();
            log('[DASHBOARD VIDEO] ' + teksLog);
          };
          const durasi = await durasiAudioFile(entriAudio.path);
          const isiLirik = entriLirik ? fs.readFileSync(entriLirik.path, 'utf8') : '';
          let barisWaktu = null;
          let perluJeda = false;
          if (sumber === 'lrc') barisWaktu = uraiLrc(isiLirik);
          else if (sumber === 'srt') barisWaktu = uraiSrt(isiLirik);
          else if (sumber === 'teks') { perluJeda = true; barisWaktu = isiLirik; }
          else if (sumber === 'ketik') { perluJeda = true; barisWaktu = lirikTeks; }
          else if (sumber === 'whisper') {
            job.langkah = 'transkripsi whisper';
            barisWaktu = uraiSrt(await transkripOtomatis(entriAudio.path, path.join(__dirname, 'temp', 'whisper-dashboard')));
          }
          if (perluJeda) barisWaktu = bagiWaktuRata(barisWaktu, durasi, jeda);
          if (!Array.isArray(barisWaktu) || !barisWaktu.length) throw new Error('Tidak ada baris lirik yang terbaca — periksa format file liriknya');
          job.langkah = 'render ffmpeg';
          const dirOut = path.join(__dirname, 'hasil_video');
          fs.mkdirSync(dirOut, { recursive: true });
          let outPath = path.join(dirOut, slugJudul(judulMentah) + '_lirik.mp4');
          if (fs.existsSync(outPath)) outPath = path.join(dirOut, slugJudul(judulMentah) + '_' + Date.now() + '_lirik.mp4');
          const hasil = await buatVideoLirik(Object.assign({
            audioPath: entriAudio.path, baris: barisWaktu, judul: judulMentah,
            outPath, gaya, log: logJob
          }, presetUkuran));
          const unduhId = daftarkanUnduhan(hasil.outPath);
          return { ...hasil, judul: judulMentah, ...infoUnduhan(unduhId) };
        });
        return;
      }

      // ---------- OSINT ----------
      if (req.method === 'GET' && url.pathname === '/api/osint/status') {
        const deteksi = await cekUserScanner().catch((e) => ({ ada: false, pesan: e.message }));
        return jsonRes(res, 200, {
          ada: Boolean(deteksi.ada), cara: deteksi.cara || null,
          perintah: deteksi.ada ? deteksi.perintah : null,
          teksTanpaScanner: TEKS_TANPA_SCANNER
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/osint/modul') {
        const jenis = String(url.searchParams.get('jenis') || 'username').toLowerCase() === 'email' ? 'email' : 'username';
        const deteksi = await cekUserScanner().catch((e) => ({ ada: false, pesan: e.message }));
        if (!deteksi.ada) return jsonRes(res, 200, { modul: null, pesan: TEKS_TANPA_SCANNER });
        const flag = jenis === 'email' ? '-le' : '-lu';
        try {
          const out = await new Promise((resolve, reject) => {
            execFile(deteksi.perintah[0], [...deteksi.perintah.slice(1), flag], { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }, (e, so, se) => {
              if (e) { e.stderr = se || ''; return reject(e); }
              return resolve(so);
            });
          });
          return jsonRes(res, 200, { modul: String(out).slice(0, 12000), jenis });
        } catch (e) {
          const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop();
          return jsonRes(res, 500, { pesan: 'Gagal mengambil daftar modul: ' + detail });
        }
      }
      if (req.method === 'POST' && url.pathname === '/api/osint/scan') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const jenis = String(data.jenis || 'username').toLowerCase() === 'email' ? 'email' : 'username';
        const mentah = String(data.target || '').trim();
        const target = jenis === 'username' ? validasiUsername(mentah) : validasiEmail(mentah);
        if (!target) return jsonRes(res, 400, { pesan: 'Target tidak valid' + (jenis === 'username' ? ' (2-64 karakter huruf/angka/._-)' : ' (format email tidak benar)') });
        const kategoriMentah = String(data.kategori || '').trim();
        const kategori = /^[a-z]+(,[a-z]+)*$/i.test(kategoriMentah) ? kategoriMentah : null;
        const job = jobs.buat('osint', { target, jenis, kategori, langkah: 'memindai' });
        jsonRes(res, 202, { pesan: 'Scan OSINT ' + jenis + ' "' + target + '" dimulai di latar belakang.', jobId: job.id });
        jobs.jalankan(job, async () => {
          const t0 = Date.now();
          const deteksi = await cekUserScanner();
          const scan = await jalankanScanOsint(target, jenis, { category: kategori, deteksi });
          const teks = formatHasilOsint(scan.hasil, target, { maksBaris: 150 });
          const unduhId = scan.fileJson ? daftarkanUnduhan(scan.fileJson, path.basename(scan.fileJson)) : null;
          const hasil = {
            teks, target, jenis, kategori,
            modeBawaan: Boolean(scan.modeBawaan),
            jumlah: Array.isArray(scan.hasil) ? scan.hasil.length : 0,
            durasiDetik: Math.round((Date.now() - t0) / 1000),
            fileJson: scan.fileJson || null,
            ...infoUnduhan(unduhId)
          };
          log('[DASHBOARD] OSINT ' + jenis + ' ' + target + ' selesai: ' + hasil.jumlah + ' hasil');
          return hasil;
        });
        return;
      }
      if (req.method === 'GET' && (url.pathname === '/api/job' || url.pathname.startsWith('/api/job/'))) {
        let id = String(url.searchParams.get('id') || '');
        if (url.pathname.startsWith('/api/job/')) {
          try { id = decodeURIComponent(url.pathname.slice('/api/job/'.length)); }
          catch (_) { return jsonRes(res, 400, { pesan: 'ID job tidak valid' }); }
        }
        const job = jobs.ambil(id);
        if (!job) return jsonRes(res, 404, { pesan: 'Job tidak ditemukan' });
        return jsonRes(res, 200, {
          id: job.id, jenis: job.jenis, status: job.status, langkah: job.langkah || null,
          dibuat: job.dibuat, mulai: job.mulai, selesai: job.selesai,
          log: job.log.slice(-60), hasil: job.hasil, error: job.error
        });
      }

      // ---------- Grup & aksi lama ----------
      if (req.method === 'POST' && url.pathname === '/grup') {
        const { form } = await bacaBody(req);
        const jid = String(form.get('jid') || '');
        const field = String(form.get('field') || '');
        const value = form.get('value') === '1';
        if (!jidGrupValid(jid) || !FIELD_BOOLEAN_GRUP.includes(field)) {
          return teksRes(res, 400, '400 field/jid tidak valid');
        }
        if (!(await cekGrupBolehDiatur(jid))) {
          return teksRes(res, 403, '403 grup bukan tempat bot admin / tidak terdeteksi');
        }
        await simpanGrup(jid, { [field]: value });
        res.writeHead(302, { Location: token ? '/?token=' + encodeURIComponent(token) : '/' });
        return res.end();
      }
      if (req.method === 'POST' && url.pathname === '/grup/simpan') {
        const { form } = await bacaBody(req);
        const jid = String(form.get('jid') || '');
        if (!jidGrupValid(jid)) return teksRes(res, 400, '400 jid tidak valid');
        const data = Object.fromEntries(form.entries());
        const { update, error } = validasiUpdateGrup(data, { lengkap: true });
        if (error) return teksRes(res, 400, '400 ' + error);
        if (!(await cekGrupBolehDiatur(jid))) {
          return teksRes(res, 403, '403 grup bukan tempat bot admin / tidak terdeteksi');
        }
        await simpanGrup(jid, update);
        res.writeHead(302, { Location: token ? '/?token=' + encodeURIComponent(token) : '/' });
        return res.end();
      }
      if (req.method === 'POST' && url.pathname === '/api/grup') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const jid = String(data.jid || '');
        const rawUpdate = data.update && typeof data.update === 'object' ? data.update : data;
        if (!jidGrupValid(jid)) return jsonRes(res, 400, { pesan: 'jid tidak valid' });
        const { update, error } = validasiUpdateGrup(rawUpdate, { lengkap: false });
        if (error) return jsonRes(res, 400, { pesan: error });
        if (!Object.keys(update).length) return jsonRes(res, 400, { pesan: 'tidak ada field yang diubah' });
        if (!(await cekGrupBolehDiatur(jid))) return jsonRes(res, 403, { pesan: 'grup bukan tempat bot admin / tidak terdeteksi' });
        return jsonRes(res, 200, { pesan: 'Pengaturan grup tersimpan', grup: await simpanGrup(jid, update) });
      }
      if (req.method === 'POST' && url.pathname === '/api/kirim-pesan') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const target = String(data.target || '').trim();
        const pesan = String(data.pesan || '').trim();
        const jumlah = Math.min(Math.max(parseInt(data.jumlah, 10) || 1, 1), 50);
        if (!target || !pesan) return jsonRes(res, 400, { pesan: 'target dan pesan wajib diisi' });
        if (!jidDariTarget(target)) return jsonRes(res, 400, { pesan: 'Nomor tujuan tidak valid (perlu 9-15 digit, contoh 628123456789)' });
        const sock = ambilSock();
        const kirim = typeof opsi.kirimPesan === 'function' ? opsi.kirimPesan
          : (sock ? ({ target: t, pesan: p, jumlah: n, log: l }) => kirimPesanAman(sock, t, p, n, l) : null);
        if (!kirim) return jsonRes(res, 503, { pesan: 'Bot belum terhubung ke WhatsApp — hubungkan perangkat dulu dari terminal menu [6], atau jalankan bot (npm start).' });
        if (kirimBerjalan) return jsonRes(res, 409, { pesan: 'Pengiriman sebelumnya masih berjalan — tunggu selesai dulu (klik dua kali tidak menggandakan kiriman).' });
        kirimBerjalan = true;
        jsonRes(res, 202, { pesan: 'Pengiriman dimulai di latar belakang ke ' + target + ' (' + jumlah + 'x). Lihat log terminal bot untuk progres.' });
        kirim({ target, pesan, jumlah, log })
          .then((n) => log('[DASHBOARD] Kirim pesan selesai: ' + n + '/' + jumlah + ' ke ' + target))
          .catch((e) => log('[DASHBOARD] Kirim pesan gagal: ' + e.message))
          .finally(() => { kirimBerjalan = false; });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/broadcast') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const pesan = String(data.pesan || '').trim();
        if (!pesan) return jsonRes(res, 400, { pesan: 'pesan broadcast wajib diisi' });
        const sock = ambilSock();
        if (!sock || typeof sock.sendMessage !== 'function') return jsonRes(res, 503, { pesan: 'Bot belum terhubung ke WhatsApp (mode QR/Pairing) — broadcast belum bisa dijalankan dari dashboard ini.' });
        if (broadcastSedangBerjalan()) return jsonRes(res, 409, { pesan: 'Broadcast lain masih berjalan — tunggu selesai dulu agar tidak dobel ke semua grup.' });
        jsonRes(res, 202, { pesan: 'Broadcast dimulai di latar belakang ke semua grup (jeda aman 3-8 dtk per grup).' });
        kirimBroadcast(sock, pesan, log).then((h) => log('[DASHBOARD] Broadcast selesai: ' + h.sukses + '/' + h.total + ' grup')).catch((e) => log('[DASHBOARD] Broadcast gagal: ' + e.message));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/jadwal') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        const jam = validasiJam(data.jam);
        const pesan = String(data.pesan || '').trim();
        if (!jam || !pesan) return jsonRes(res, 400, { pesan: 'Format jam harus HH:MM dan pesan wajib diisi' });
        const jadwal = tambahJadwal(jam, pesan);
        const sock = ambilSock();
        if (sock) pastikanTimerJadwal(sock, log);
        log('[DASHBOARD] Jadwal broadcast #' + jadwal.id + ' jam ' + jam + ' ditambahkan');
        return jsonRes(res, 201, { pesan: 'Jadwal tersimpan', jadwal });
      }
      if (req.method === 'POST' && url.pathname === '/api/jadwal/hapus') {
        const { json, form } = await bacaBody(req);
        const data = json || Object.fromEntries(form.entries());
        if (!hapusJadwal(parseInt(data.id, 10))) return jsonRes(res, 404, { pesan: 'Jadwal tidak ditemukan' });
        return jsonRes(res, 200, { pesan: 'Jadwal dihapus' });
      }
      if (req.method === 'POST' && url.pathname === '/api/backup') {
        await bacaBody(req).catch(() => null);
        try {
          const buat = typeof opsi.buatBackup === 'function' ? opsi.buatBackup : ((o = {}) => buatBackup(o));
          const hasil = await buat({});
          log('[DASHBOARD] Backup dibuat: ' + hasil.filePath);
          const unduhId = daftarkanUnduhan(hasil.filePath);
          return jsonRes(res, 200, {
            pesan: 'Backup selesai', filePath: hasil.filePath,
            jumlahBerkas: hasil.jumlahBerkas, ukuranByte: hasil.ukuranByte,
            ...infoUnduhan(unduhId)
          });
        } catch (e) {
          return jsonRes(res, 500, { pesan: 'Backup gagal: ' + e.message });
        }
      }
      return teksRes(res, 404, '404');
    } catch (e) {
      if (!res.headersSent) {
        const status = e.statusCode || 500;
        const pesan = String(e.message || e).slice(0, 200);
        let pathname = '';
        try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (_) {}
        return pathname.startsWith('/api/') ? jsonRes(res, status, { pesan }) : teksRes(res, status, status + ' ' + pesan);
      }
      return res.end();
    }
  });

  const pembersih = setInterval(() => {
    try { unggah.bersihkanLama(); } catch (_) {}
    const batas = Date.now() - 24 * 60 * 60 * 1000;
    for (const [id, v] of berkasHasil) if (v.waktu < batas) berkasHasil.delete(id);
    bersihkanTertundaJarvis();
  }, 60 * 60 * 1000);
  if (typeof pembersih.unref === 'function') pembersih.unref();
  server.on('close', () => clearInterval(pembersih));

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const alamat = server.address();
  return { server, host: alamat.address, port: alamat.port, url: 'http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + alamat.port + '/' };
}

module.exports = {
  buatServerDashboard, halamanDashboard, tokenValid, escHtml,
  daftarGrupDashboard, ambilGrupDashboard, ringkasGrup,
  validasiUpdateGrup, FIELD_BOOLEAN_GRUP, LABEL_FIELD_GRUP,
  tokenSama, asalLintasOrigin, jidGrupValid
};
