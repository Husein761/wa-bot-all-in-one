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
  const origin = req.headers.origin;
  if (!origin) return false;
  try { return new URL(origin).host !== (req.headers.host || ''); } catch (_) { return true; }
}

function kartuGrupHtml(g, token) {
  const q = token ? '?token=' + encodeURIComponent(token) : '';
  const tokenHidden = token ? `<input type="hidden" name="token" value="${escHtml(token)}">` : '';
  const checkbox = FIELD_BOOLEAN_GRUP.map((f) => `
        <label class="cek"><input type="checkbox" name="${f}" value="1" ${g[f] ? 'checked' : ''}> ${escHtml(LABEL_FIELD_GRUP[f] || f)}</label>`).join('');
  return `
  <div class="grup">
    <div class="grup-head">
      <div><b>${escHtml(g.nama)}</b><br><small>${escHtml(g.jid)}</small></div>
      <div class="badge">${g.expired ? 'Expired: ' + escHtml(g.expired) : 'Permanen'}</div>
      <div class="aksi-cepat">
        <form method="POST" action="/grup${q}" style="display:inline">
          <input type="hidden" name="jid" value="${escHtml(g.jid)}"><input type="hidden" name="field" value="is_allowed"><input type="hidden" name="value" value="${g.is_allowed ? '0' : '1'}">${tokenHidden}
          <button type="submit">${g.is_allowed ? 'Nonaktifkan Bot' : 'Aktifkan Bot'}</button></form>
        <form method="POST" action="/grup${q}" style="display:inline">
          <input type="hidden" name="jid" value="${escHtml(g.jid)}"><input type="hidden" name="field" value="ai_auto"><input type="hidden" name="value" value="${g.ai_auto ? '0' : '1'}">${tokenHidden}
          <button type="submit">${g.ai_auto ? 'AI Auto: OFF' : 'AI Auto: ON'}</button></form>
      </div>
    </div>
    <div><small>Bot: ${g.is_allowed ? '🟢 aktif' : '🔴 nonaktif'} • AI Auto: ${g.ai_auto ? '🟢' : '⚪'} • Max warn: ${escHtml(g.max_warns)} • Anti-link: ${g.anti_link ? 'ON' : 'OFF'}</small></div>
    <details>
      <summary>Atur lengkap grup ini</summary>
      <form method="POST" action="/grup/simpan${q}">
        <input type="hidden" name="jid" value="${escHtml(g.jid)}">${tokenHidden}
        <div class="grid-cek">${checkbox}
        </div>
        <label>Max Warn (1-100)<input type="number" name="max_warns" min="1" max="100" value="${escHtml(g.max_warns)}"></label>
        <label>Masa Aktif / Expired (kosong = permanen)<input type="date" name="expired_date" value="${escHtml(g.expired)}"></label>
        <label>Pesan Welcome<textarea name="welcome_msg" rows="2" maxlength="500" placeholder="(kosong = tidak ada sambutan khusus)">${escHtml(g.welcome_msg)}</textarea></label>
        <label>Pesan Leave<textarea name="leave_msg" rows="2" maxlength="500" placeholder="(kosong = tidak ada pesan keluar khusus)">${escHtml(g.leave_msg)}</textarea></label>
        <label>Badwords (pisah koma, untuk Anti-Toxic)<textarea name="badwords" rows="2" maxlength="1000">${escHtml(g.badwords)}</textarea></label>
        <button type="submit">Simpan Pengaturan Grup</button>
      </form>
    </details>
  </div>`;
}

function halamanDashboard(state, statistik, daftarGrup, token) {
  const statistikHtml = Object.entries(statistik).map(([k, v]) => `<div class="kartu"><b>${v}</b><span>${escHtml(k)}</span></div>`).join('');
  const jadwalHtml = jadwalBroadcast.size
    ? [...jadwalBroadcast.values()].map((j) => `<li>#${j.id} jam ${escHtml(j.jam)} — ${escHtml(String(j.pesan).slice(0, 80))}
        <button type="button" class="kecil" data-hapus-jadwal="${j.id}">Hapus</button></li>`).join('')
    : '<li>(tidak ada jadwal broadcast)</li>';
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
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WA Bot Terminal — Dashboard</title>
<style>body{font-family:system-ui,sans-serif;background:#111b21;color:#e9edef;margin:20px;max-width:1100px}
h1{font-size:22px} h2{font-size:16px;color:#25d366;margin-top:28px}
.kartu{display:inline-block;background:#202c33;border-radius:8px;padding:12px 18px;margin:4px;text-align:center}
.kartu b{display:block;font-size:22px;color:#25d366}.kartu span{font-size:12px;color:#8696a0}
.grup{background:#202c33;border-radius:10px;padding:14px;margin:10px 0}
.grup-head{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.badge{background:#0b141a;border-radius:20px;padding:4px 10px;font-size:12px}
button{background:#00a884;color:#fff;border:0;border-radius:6px;padding:7px 12px;cursor:pointer;margin:2px}
button.kecil{background:#8a2f2b;padding:3px 8px;font-size:12px}
input,textarea,select{background:#0b141a;color:#e9edef;border:1px solid #2a3942;border-radius:6px;padding:8px;margin:4px 0;width:100%;box-sizing:border-box}
label{display:block;margin:8px 0;font-size:13px} .grid-cek{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:2px 14px}
.cek{display:flex;gap:8px;align-items:center;margin:5px 0}.cek input{width:auto}
.qr{background:#fff;padding:8px;display:inline-block;border-radius:8px}
.panelbox{background:#202c33;border-radius:10px;padding:14px;margin:10px 0}
.hasil{font-size:13px;white-space:pre-wrap} summary{cursor:pointer;color:#25d366;font-weight:600;margin:8px 0}
small{color:#8696a0}</style></head>
<body>
<h1>🤖 WA Bot Terminal — Dashboard</h1>
<p id="statusLine">Akun: <b>${escHtml(state.akun || '-')}</b> • Status: <b>${escHtml(state.status || '-')}</b> • Uptime bot: ${Math.round(process.uptime())} dtk • RAM proses: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB • Loadavg: ${os.loadavg()[0].toFixed(2)}</p>
<p><small>Kelola bot dari sini: kirim pesan, atur grup, broadcast &amp; jadwal, backup. Perubahan grup tersimpan ke <code>groups_config.json</code> dan langsung dipakai bot tanpa restart. <a href="?${token ? 'token=' + encodeURIComponent(token) : ''}" style="color:#25d366">Muat ulang halaman</a></small></p>

<h2>Statistik sejak start</h2><div>${statistikHtml}</div>

<h2>QR Login Terakhir</h2>
${state.qrDataUrl ? `<div class="qr"><img src="${state.qrDataUrl}" alt="QR login" width="220"></div><p>Scan dengan WhatsApp → Perangkat Tertaut. QR berganti berkala; muat ulang halaman untuk QR terbaru.</p>` : '<p>(belum ada QR — bot sudah login atau belum meminta tautan baru)</p>'}

<h2>Kirim Pesan</h2>
<div class="panelbox">
  <form id="formKirim">
    <label>Nomor Tujuan / ID Grup<input name="target" required placeholder="628123456789 atau 120207xxx@g.us"></label>
    <label>Isi Pesan (dukungan {halo|hai} acak)<textarea name="pesan" rows="3" required></textarea></label>
    <label>Jumlah Kirim (1-50)<input name="jumlah" type="number" min="1" max="50" value="1"></label>
    <button type="submit">Kirim via Bot</button>
  </form>
  <div class="hasil" id="hasilKirim"></div>
</div>

<h2>Broadcast ke Semua Grup</h2>
<div class="panelbox">
  <form id="formBroadcast">
    <label>Pesan Broadcast<textarea name="pesan" rows="3" required></textarea></label>
    <button type="submit">Mulai Broadcast (jeda aman 3-8 dtk/grup)</button>
  </form>
  <div class="hasil" id="hasilBroadcast"></div>
  <h3>Jadwal Broadcast Harian</h3>
  <ul id="daftarJadwal">${jadwalHtml}</ul>
  <form id="formJadwal">
    <label>Jam (HH:MM)<input name="jam" required placeholder="07:00" pattern="[0-9]{1,2}:[0-9]{2}"></label>
    <label>Pesan Jadwal<textarea name="pesan" rows="2" required></textarea></label>
    <button type="submit">Tambah Jadwal</button>
  </form>
  <div class="hasil" id="hasilJadwal"></div>
</div>

<h2>Backup</h2>
<div class="panelbox">
  <p><small>Backup berisi sesi login + konfigurasi (.zip berisi kredensial — jangan dibagikan).</small></p>
  <button type="button" id="btnBackup">Buat Backup Sekarang</button>
  <div class="hasil" id="hasilBackup"></div>
</div>

<h2>Grup — hanya tempat bot ADMIN (${daftarGrup.length})</h2>
${grupHtml || '<p>(tidak ada grup tempat bot sudah jadi admin — jadikan bot admin dulu di Info Grup WhatsApp)</p>'}

<script>
const TOKEN = ${tokenJs};
const api = (path, data) => fetch(path + (TOKEN ? (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(TOKEN) : ''), {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-dashboard-token': TOKEN }, body: JSON.stringify(data || {})
}).then(async (r) => { const t = await r.text(); let j; try { j = JSON.parse(t); } catch (_) { j = { pesan: t }; } if (!r.ok) throw new Error(j.pesan || j.error || ('HTTP ' + r.status)); return j; });
const isi = (id, teks) => { const el = document.getElementById(id); if (el) el.textContent = teks; };
document.getElementById('formKirim').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  isi('hasilKirim', 'Mengirim…');
  try { const r = await api('/api/kirim-pesan', { target: f.get('target'), pesan: f.get('pesan'), jumlah: parseInt(f.get('jumlah'), 10) || 1 }); isi('hasilKirim', r.pesan || 'Berjalan di latar belakang.'); }
  catch (err) { isi('hasilKirim', 'Gagal: ' + err.message); }
});
document.getElementById('formBroadcast').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  isi('hasilBroadcast', 'Broadcast dimulai di latar belakang…');
  try { const r = await api('/api/broadcast', { pesan: f.get('pesan') }); isi('hasilBroadcast', r.pesan || 'Berjalan.'); }
  catch (err) { isi('hasilBroadcast', 'Gagal: ' + err.message); }
});
document.getElementById('formJadwal').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  try { const r = await api('/api/jadwal', { jam: f.get('jam'), pesan: f.get('pesan') }); isi('hasilJadwal', 'Jadwal #' + r.jadwal.id + ' jam ' + r.jadwal.jam + ' tersimpan. Memuat ulang…'); setTimeout(() => location.reload(), 600); }
  catch (err) { isi('hasilJadwal', 'Gagal: ' + err.message); }
});
document.querySelectorAll('[data-hapus-jadwal]').forEach((b) => b.addEventListener('click', async () => {
  try { await api('/api/jadwal/hapus', { id: parseInt(b.dataset.hapusJadwal, 10) }); location.reload(); }
  catch (err) { isi('hasilJadwal', 'Gagal: ' + err.message); }
}));
document.getElementById('btnBackup').addEventListener('click', async () => {
  isi('hasilBackup', 'Membuat backup…');
  try { const r = await api('/api/backup', {}); isi('hasilBackup', 'Backup selesai: ' + r.filePath + ' (' + r.jumlahBerkas + ' berkas)'); }
  catch (err) { isi('hasilBackup', 'Gagal: ' + err.message); }
});
setInterval(async () => {
  try {
    const r = await fetch('/api/status' + (TOKEN ? '?token=' + encodeURIComponent(TOKEN) : '')).then((x) => x.json());
    const el = document.getElementById('statusLine');
    // textContent (bukan innerHTML): akun/status tidak pernah jadi markup.
    if (el && r) el.textContent = 'Akun: ' + (r.akun || '-') + ' • Status: ' + (r.status || '-') + ' • Uptime bot: ' + r.uptimeDetik + ' dtk • RAM proses: ' + r.ramProsesMb + ' MB';
  } catch (_) {}
}, 10000);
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
      if (req.method === 'GET' && url.pathname === '/api/groups') {
        return jsonRes(res, 200, (await daftarGrupDashboard(opsiGrup)).map(ringkasGrup));
      }
      if (req.method === 'GET' && url.pathname === '/api/jadwal') {
        return jsonRes(res, 200, [...jadwalBroadcast.values()]);
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const st = getState() || {};
        let qrDataUrl = '';
        if (st.qr) { try { qrDataUrl = await QRCode.toDataURL(String(st.qr), { width: 440, margin: 1 }); } catch (_) {} }
        const daftarGrup = await daftarGrupDashboard(opsiGrup);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(halamanDashboard({ ...st, qrDataUrl }, ambilStatistik(), daftarGrup, token));
      }
      if (req.method === 'POST' && url.pathname === '/grup') {
        const { form } = await bacaBody(req);
        const jid = String(form.get('jid') || '');
        const field = String(form.get('field') || '');
        const value = form.get('value') === '1';
        if (!jid.includes('@') || !FIELD_BOOLEAN_GRUP.includes(field)) {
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
        if (!jid.includes('@')) return teksRes(res, 400, '400 jid tidak valid');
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
        if (!jid.includes('@')) return jsonRes(res, 400, { pesan: 'jid tidak valid' });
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
  tokenSama, asalLintasOrigin
};
