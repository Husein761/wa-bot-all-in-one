// dashboard.js — Web Dashboard lokal (server HTTP bawaan Node, tanpa Express).
//   Menampilkan status sesi, statistik, QR login terakhir, dan daftar grup
//   (+ toggle cepat is_allowed/ai_auto) di browser http://localhost:3000.
//   Default bind 127.0.0.1 (hanya mesin ini). Bila WA_DASHBOARD_TOKEN diisi
//   di .env, semua route wajib membawa token (?token=… atau header
//   x-dashboard-token) — wajib bila bind dibuka ke 0.0.0.0.
//   Dinyalakan dari menu terminal [12] atau env WA_DASHBOARD=1 saat start.
const http = require('http');
const QRCode = require('qrcode');
const os = require('os');
const { loadG, updG } = require('./opsi3_grup');
const { ambilStatistik } = require('./util');
const { jadwalBroadcast } = require('./opsi16_broadcast');

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Daftar grup untuk dashboard: hanya grup (@g.us). Config juga menyimpan
// state per chat pribadi (@lid/@s.whatsapp.net, mis. ai_auto) — itu bukan
// grup dan tidak boleh tampil di daftar grup.
function daftarGrupDashboard() {
  return Object.values(loadG()).filter((g) => String(g.group_jid || '').endsWith('@g.us'));
}

function tokenValid(req, url, token) {
  if (!token) return true;
  const dariQuery = url.searchParams.get('token');
  const dariHeader = req.headers['x-dashboard-token'];
  return dariQuery === token || dariHeader === token;
}

function halamanDashboard(state, statistik, daftarGrup, token) {
  const barisGrup = daftarGrup.map((g) => `
    <tr>
      <td>${escHtml(g.nama)}</td>
      <td>${escHtml(g.jid)}</td>
      <td>${g.expired || 'permanen'}</td>
      <td>${g.ai_auto ? '🟢' : '⚪'}</td>
      <td>${g.is_allowed ? '🟢 aktif' : '🔴 nonaktif'}</td>
      <td><form method="POST" action="/grup${token ? '?token=' + encodeURIComponent(token) : ''}" style="display:inline">
        <input type="hidden" name="jid" value="${escHtml(g.jid)}">
        <input type="hidden" name="field" value="is_allowed">
        <input type="hidden" name="value" value="${g.is_allowed ? '0' : '1'}">
        ${token ? `<input type="hidden" name="token" value="${escHtml(token)}">` : ''}
        <button type="submit">${g.is_allowed ? 'Nonaktifkan' : 'Aktifkan'}</button></form>
      <form method="POST" action="/grup${token ? '?token=' + encodeURIComponent(token) : ''}" style="display:inline">
        <input type="hidden" name="jid" value="${escHtml(g.jid)}">
        <input type="hidden" name="field" value="ai_auto">
        <input type="hidden" name="value" value="${g.ai_auto ? '0' : '1'}">
        ${token ? `<input type="hidden" name="token" value="${escHtml(token)}">` : ''}
        <button type="submit">${g.ai_auto ? 'AI Auto: OFF' : 'AI Auto: ON'}</button></form></td>
    </tr>`).join('');
  const statistikHtml = Object.entries(statistik).map(([k, v]) => `<div class="kartu"><b>${v}</b><span>${escHtml(k)}</span></div>`).join('');
  const jadwalHtml = jadwalBroadcast.size
    ? [...jadwalBroadcast.values()].map((j) => `<li>#${j.id} jam ${escHtml(j.jam)} — ${escHtml(String(j.pesan).slice(0, 80))}</li>`).join('')
    : '<li>(tidak ada jadwal broadcast)</li>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="10">
<title>WA Bot Terminal — Dashboard</title>
<style>body{font-family:system-ui,sans-serif;background:#111b21;color:#e9edef;margin:20px}
h1{font-size:20px} h2{font-size:16px;color:#25d366}
.kartu{display:inline-block;background:#202c33;border-radius:8px;padding:12px 18px;margin:4px;text-align:center}
.kartu b{display:block;font-size:22px;color:#25d366}.kartu span{font-size:12px;color:#8696a0}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #2a3942;padding:6px 8px;text-align:left;font-size:13px}
button{background:#00a884;color:#fff;border:0;border-radius:6px;padding:5px 10px;cursor:pointer}
.qr{background:#fff;padding:8px;display:inline-block;border-radius:8px}</style></head>
<body>
<h1>🤖 WA Bot Terminal — Dashboard</h1>
<p>Akun: <b>${escHtml(state.akun || '-')}</b> • Status: <b>${escHtml(state.status || '-')}</b> • Uptime bot: ${Math.round(process.uptime())} dtk • RAM proses: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB • Loadavg: ${os.loadavg()[0].toFixed(2)}</p>
<h2>Statistik sejak start</h2><div>${statistikHtml}</div>
<h2>QR Login Terakhir</h2>
${state.qrDataUrl ? `<div class="qr"><img src="${state.qrDataUrl}" alt="QR login" width="220"></div><p>Scan dengan WhatsApp → Perangkat Tertaut. QR berganti berkala; halaman refresh tiap 10 detik.</p>` : '<p>(belum ada QR — bot sudah login atau belum meminta tautan baru)</p>'}
<h2>Jadwal Broadcast</h2><ul>${jadwalHtml}</ul>
<h2>Grup (${daftarGrup.length})</h2>
<table><tr><th>Nama</th><th>ID</th><th>Expired</th><th>AI Auto</th><th>Bot</th><th>Aksi</th></tr>${barisGrup || '<tr><td colspan="6">(belum ada grup terconfig)</td></tr>'}</table>
</body></html>`;
}

function bacaBodyForm(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 100000) req.destroy(new Error('body terlalu besar')); });
    req.on('end', () => resolve(new URLSearchParams(data)));
    req.on('error', reject);
  });
}

async function buatServerDashboard(opsi = {}) {
  const host = opsi.host || process.env.WA_DASHBOARD_HOST || '127.0.0.1';
  const port = opsi.port !== undefined ? opsi.port : (parseInt(process.env.WA_DASHBOARD_PORT || '3000', 10) || 3000);
  const token = opsi.token !== undefined ? opsi.token : String(process.env.WA_DASHBOARD_TOKEN || '').trim();
  const getState = opsi.getState || (() => ({}));
  const log = opsi.log || console.log;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!tokenValid(req, url, token)) {
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('401 Unauthorized — sertakan ?token=… atau header x-dashboard-token');
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        const st = getState() || {};
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({
          akun: st.akun || null,
          status: st.status || null,
          adaQr: Boolean(st.qr),
          statistik: ambilStatistik(),
          ramProsesMb: Math.round(process.memoryUsage().rss / 1048576),
          uptimeDetik: Math.round(process.uptime()),
          jadwalBroadcast: jadwalBroadcast.size,
          jumlahGrup: daftarGrupDashboard().length
        }));
      }
      if (req.method === 'GET' && url.pathname === '/api/groups') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(daftarGrupDashboard().map((g) => ({
          jid: g.group_jid, nama: g.group_name || g.group_jid, is_allowed: !!g.is_allowed,
          ai_auto: !!g.ai_auto, expired: g.expired_date || '', anti_link: !!g.anti_link
        }))));
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const st = getState() || {};
        let qrDataUrl = '';
        if (st.qr) { try { qrDataUrl = await QRCode.toDataURL(String(st.qr), { width: 440, margin: 1 }); } catch (_) {} }
        const daftarGrup = daftarGrupDashboard().map((g) => ({
          jid: g.group_jid, nama: g.group_name || g.group_jid,
          is_allowed: !!g.is_allowed, ai_auto: !!g.ai_auto, expired: g.expired_date || ''
        }));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(halamanDashboard({ ...st, qrDataUrl }, ambilStatistik(), daftarGrup, token));
      }
      if (req.method === 'POST' && url.pathname === '/grup') {
        const form = await bacaBodyForm(req);
        const jid = String(form.get('jid') || '');
        const field = String(form.get('field') || '');
        const value = form.get('value') === '1';
        if (!jid.includes('@') || !['is_allowed', 'ai_auto'].includes(field)) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('400 field/jid tidak valid');
        }
        updG(jid, { [field]: value });
        log('[DASHBOARD] Grup ' + jid + ': ' + field + ' = ' + value);
        res.writeHead(302, { Location: token ? '/?token=' + encodeURIComponent(token) : '/' });
        return res.end();
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404');
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('500 ' + String(e.message || e).slice(0, 200));
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const alamat = server.address();
  return { server, host: alamat.address, port: alamat.port, url: 'http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + alamat.port + '/' };
}

module.exports = { buatServerDashboard, halamanDashboard, tokenValid, escHtml };
