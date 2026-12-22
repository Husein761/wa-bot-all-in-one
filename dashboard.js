const http = require('http');
const QRCode = require('qrcode');
const os = require('os');
const crypto = require('crypto');
const { loadG, updG, botAdalahAdmin, DEFAULT_BADWORDS } = require('./opsi3_grup');
const { ambilStatistik, jidDariTarget, tanggalYmdValid } = require('./util');
const { jadwalBroadcast, kirimBroadcast, tambahJadwal, hapusJadwal, validasiJam, pastikanTimerJadwal, broadcastSedangBerjalan } = require('./opsi16_broadcast');
const { kirimPesanAman } = require('./opsi1_pesan');
const { buatBackup } = require('./opsi11_backup');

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
// sedangkan curl/skrip lokal tidak. Origin yang host-nya bukan Host request
// ini berarti halaman lain yang menembak dashboard.
function asalLintasOrigin(req) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site === 'cross-site') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  if (origin === 'null') return true;
  try { return new URL(origin).host !== (req.headers.host || ''); } catch (_) { return true; }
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
.qr-wrap img{display:block;width:220px;height:220px}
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
        <p>Dashboard kontrol bot — kelola pesan, grup, broadcast, dan backup dari browser.</p>
      </div>
    </div>
    <div class="topbar-actions">
      <span class="last" id="lastUpdate">Diperbarui: —</span>
      <button type="button" class="btn-ghost" id="btnRefresh" title="Segarkan status, QR, dan jadwal">↻ Segarkan</button>
      <button type="button" class="btn-ghost" id="btnTema" title="Ganti tema terang/gelap" aria-label="Ganti tema">🌙</button>
      <a class="btn-ghost" href="https://www.instagram.com/susansucitaaa/" target="_blank" rel="noopener noreferrer">📷 @susansucitaaa</a>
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

  <div class="section">
    <div class="section-head">
      <h2><span class="sec-icon">📊</span> Statistik sejak start</h2>
      <p class="sub" id="ringkasMeta">Ringkasan aktivitas bot pada proses yang sedang berjalan.</p>
    </div>
    <div class="grid-stats" id="gridStatistik">${statistikHtml || '<div class="kartu"><div class="kartu-val">-</div><div class="kartu-label">Belum ada data</div></div>'}</div>
  </div>

  <div class="section">
    <div class="section-head">
      <h2><span class="sec-icon">📱</span> QR Login Terakhir</h2>
      <p class="sub">Scan dari WhatsApp → Perangkat Tertaut bila bot meminta login baru.</p>
    </div>
    <div class="panelbox">
      <div class="qr-wrap" id="qrBox"${state.qrDataUrl ? '' : ' hidden'}><img id="qrImg" src="${state.qrDataUrl}" alt="QR login WhatsApp" width="220"></div>
      <div class="callout" id="qrKosong"${state.qrDataUrl ? ' hidden' : ''}>Belum ada QR aktif — bot sudah login, atau belum meminta tautan baru.</div>
      <p class="note">QR diperbarui otomatis tiap 30 detik selama halaman ini terbuka.</p>
    </div>
  </div>

  <div class="section">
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
      </div>
    </div>
  </div>

  <div class="section">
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
      <a href="https://www.instagram.com/susansucitaaa/" target="_blank" rel="noopener noreferrer">Instagram @susansucitaaa</a>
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
    try { const r = await api('/api/backup', {}); isi('hasilBackup', 'Backup selesai: ' + r.filePath + ' (' + r.jumlahBerkas + ' berkas)'); toast('Backup dibuat: ' + r.filePath); }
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
  await sibuk(btnRefresh, async function() { await Promise.all([muatStatus(), muatQr(), muatJadwal()]); toast('Data disegarkan'); });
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

muatStatus(); muatQr(); muatJadwal();
setInterval(muatStatus, 15000);
setInterval(muatQr, 30000);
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
  const opsiGrup = { sock: opsi.sock || null, getSock: opsi.getSock || null };
  const ambilSock = () => { try { return typeof opsi.getSock === 'function' ? opsi.getSock() : opsi.sock; } catch (_) { return null; } };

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

  let kirimBerjalan = false;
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
      if (req.method === 'POST' && asalLintasOrigin(req)) {
        return url.pathname.startsWith('/api/')
          ? jsonRes(res, 403, { pesan: '403 Origin tidak dikenal (tolak POST lintas situs)' })
          : teksRes(res, 403, '403 Origin tidak dikenal (tolak POST lintas situs)');
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        const st = getState() || {};
        return jsonRes(res, 200, {
          akun: st.akun || null,
          status: st.status || null,
          adaQr: Boolean(st.qr),
          statistik: ambilStatistik(),
          ramProsesMb: Math.round(process.memoryUsage().rss / 1048576),
          uptimeDetik: Math.round(process.uptime()),
          loadavg: os.loadavg()[0],
          jadwalBroadcast: jadwalBroadcast.size,
          jumlahGrup: (await daftarGrupDashboard(opsiGrup)).length,
          dashboard: { host, port, tokenAktif: Boolean(token) }
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/qr') {
        const st = getState() || {};
        return jsonRes(res, 200, { adaQr: Boolean(st.qr), qrDataUrl: await qrDataUrlDariState(st) });
      }
      if (req.method === 'GET' && url.pathname === '/api/groups') {
        return jsonRes(res, 200, (await daftarGrupDashboard(opsiGrup)).map(ringkasGrup));
      }
      if (req.method === 'GET' && url.pathname === '/api/jadwal') {
        return jsonRes(res, 200, [...jadwalBroadcast.values()]);
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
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
          return jsonRes(res, 200, { pesan: 'Backup selesai', filePath: hasil.filePath, jumlahBerkas: hasil.jumlahBerkas, ukuranByte: hasil.ukuranByte });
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
