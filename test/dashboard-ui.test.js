'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const berkasConfig = path.join(os.tmpdir(), 'wa-dashboard-ui-' + process.pid + '.json');
process.env.WA_GROUPS_CONFIG = berkasConfig;
fs.writeFileSync(berkasConfig, '{}', 'utf8');

const { buatServerDashboard, halamanDashboard, jidGrupValid } = require('../dashboard');
const { FIELD_BOOLEAN_GRUP } = require('../dashboard');
const { updG } = require('../opsi3_grup');
const { tambahJadwal } = require('../opsi16_broadcast');

test.after(() => {
  try { fs.unlinkSync(berkasConfig); } catch (_) {}
});

test('dashboard UI: favicon 204, ikon inline, tema, dan pembaruan DOM aman', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token',
    getState: () => ({ akun: 'akun-ui', status: 'ONLINE ✅' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;

  const favicon = await fetch(dasar + '/favicon.ico');
  assert.equal(favicon.status, 204, 'favicon tidak boleh menghasilkan 401 di konsol browser');

  const halaman = await (await fetch(dasar + '/?token=ui-token')).text();
  assert.match(halaman, /WA Bot Terminal — Dashboard/);
  assert.match(halaman, /rel="icon" href="data:image\/svg\+xml;base64,/);
  assert.match(halaman, /class="topbar"/);
  assert.match(halaman, /id="cariGrup"/);
  assert.match(halaman, /id="dialogKonfirmasi"/);
  assert.match(halaman, /id="toastWrap"/);
  assert.match(halaman, /aria-live="polite"/);
  assert.match(halaman, /data-theme/);
  assert.ok(!halaman.includes('el.innerHTML'), 'semua pembaruan DOM memakai textContent');
});

test('dashboard UI: endpoint QR baru mengikuti token dan halaman menyertakan QR', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token',
    getState: () => ({ akun: 'akun-ui', status: 'ONLINE ✅', qr: 'qr-uji-ui' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;

  assert.equal((await fetch(dasar + '/api/qr')).status, 401);
  const qr = await (await fetch(dasar + '/api/qr?token=ui-token')).json();
  assert.equal(qr.adaQr, true);
  assert.match(qr.qrDataUrl, /^data:image\/png;base64,/);

  const halaman = await (await fetch(dasar + '/?token=ui-token')).text();
  assert.match(halaman, /id="qrImg" src="data:image\/png;base64,/);
  assert.match(halaman, /id="qrKosong"/);
});

test('dashboard UI: kartu grup memuat metadata dan validasi JID grup diperketat', async (t) => {
  assert.equal(jidGrupValid('123456@g.us'), true);
  assert.equal(jidGrupValid('123456@lid'), false);
  assert.equal(jidGrupValid('bukan-jid'), false);
  updG('555666@g.us', { group_name: 'Grup UI', is_allowed: true, ai_auto: false, anti_link: true, max_warns: 6 });
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token',
    getState: () => ({ akun: 'akun-ui', status: 'ONLINE ✅' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;

  const halaman = await (await fetch(dasar + '/?token=ui-token')).text();
  assert.match(halaman, /data-jid="555666@g.us" data-nama="grup ui" data-aktif="1"/);
  assert.match(halaman, /name="anti_link"/);
  assert.match(halaman, /Atur lengkap grup ini/);

  const jidLid = await fetch(dasar + '/api/grup?token=ui-token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jid: '555666@lid', update: { is_allowed: true } })
  });
  assert.equal(jidLid.status, 400, 'JID non-grup tidak boleh masuk groups_config.json');

  const update = { max_warns: 9, expired_date: '2032-01-01', welcome_msg: 'Halo UI' };
  FIELD_BOOLEAN_GRUP.forEach((f) => { update[f] = f === 'is_allowed' || f === 'anti_spam'; });
  const simpan = await fetch(dasar + '/api/grup?token=ui-token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jid: '555666@g.us', update })
  });
  assert.equal(simpan.status, 200);
  const grup = (await simpan.json()).grup;
  assert.equal(grup.max_warns, 9);
  assert.equal(grup.is_allowed, true);
  assert.equal(grup.anti_link, false, 'checkbox yang tidak dicentang ikut tersimpan OFF seperti form lengkap');
  assert.equal(grup.anti_spam, true);
  assert.equal(grup.expired, '2032-01-01');
});

test('dashboard UI: jadwal tampil di markup dan daftar JSON', async (t) => {
  const jadwal = tambahJadwal('08:15', 'Pesan UI pagi');
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token',
    getState: () => ({ akun: '-', status: '-' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;

  const halaman = await (await fetch(dasar + '/?token=ui-token')).text();
  assert.match(halaman, />08:15</);
  assert.ok(halaman.includes('data-hapus-jadwal="' + jadwal.id + '"'), 'tombol hapus jadwal tersedia di markup');

  const html = halamanDashboard({ akun: '-', status: '-', jadwal: [jadwal] }, {}, [], 'ui-token');
  assert.match(html, />08:15</);
  const daftar = await (await fetch(dasar + '/api/jadwal?token=ui-token')).json();
  assert.ok(daftar.some((j) => j.id === jadwal.id && j.jam === '08:15'));
});

test('dashboard UI: POST lewat reverse proxy diterima, origin asing & cross-site tetap 403', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token',
    getState: () => ({ akun: '-', status: '-' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const kirim = (jam, headers = {}) => fetch(dasar + '/api/jadwal?token=ui-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ jam, pesan: 'uji origin' })
  });

  assert.equal((await kirim('10:01', { Origin: 'http://127.0.0.1:' + dash.port })).status, 201, 'same-origin normal tetap jalan');
  assert.equal((await kirim('10:02', {
    Origin: 'https://publik.example', 'X-Forwarded-Host': 'publik.example'
  })).status, 201, 'reverse proxy yang menulis ulang Host via X-Forwarded-Host diterima');
  assert.equal((await kirim('10:03', {
    Origin: 'https://publik.example', Forwarded: 'for=10.0.0.1;proto=https;host=publik.example'
  })).status, 201, 'header Forwarded host juga dikenali');
  assert.equal((await kirim('10:10', {
    Origin: 'https://publik.example', 'Sec-Fetch-Site': 'same-origin'
  })).status, 201, 'reverse proxy tanpa X-Forwarded-Host: POST same-origin browser tetap diterima');
  assert.equal((await kirim('10:11', {
    Origin: 'https://publik.example', 'Sec-Fetch-Site': 'same-site'
  })).status, 403, 'same-site lintas origin tetap ditolak');
  assert.equal((await kirim('10:12', {
    Origin: 'null', 'Sec-Fetch-Site': 'same-origin',
    'X-Forwarded-Host': '3000-cs-uji-default.cs-asia-southeast1-palm.cloudshell.dev'
  })).status, 201, 'Origin null + Sec-Fetch-Site same-origin (proxy Cloud Shell) diterima');
  assert.equal((await kirim('10:13', {
    Origin: 'null'
  })).status, 403, 'Origin null tanpa Sec-Fetch-Site same-origin tetap ditolak');
  assert.equal((await kirim('10:14', {
    Origin: 'null', 'Sec-Fetch-Site': 'cross-site'
  })).status, 403, 'Origin null + cross-site tetap ditolak');
  assert.equal((await kirim('10:04', {
    Origin: 'https://evil.example', 'X-Forwarded-Host': 'publik.example'
  })).status, 403, 'origin asing tetap ditolak');
  assert.equal((await kirim('10:05', {
    Origin: 'http://127.0.0.1:' + dash.port, 'Sec-Fetch-Site': 'cross-site'
  })).status, 403, 'sec-fetch-site cross-site tetap ditolak');

  const lama = process.env.WA_DASHBOARD_ORIGIN;
  process.env.WA_DASHBOARD_ORIGIN = 'https://env.example, http://env2.example:8080';
  try {
    assert.equal((await kirim('10:06', { Origin: 'https://env.example' })).status, 201, 'origin dari WA_DASHBOARD_ORIGIN diterima');
    assert.equal((await kirim('10:07', { Origin: 'http://env2.example:8080' })).status, 201, 'origin kedua dari daftar diterima');
    assert.equal((await kirim('10:08', {
      Origin: 'https://env.example.evil.example', 'X-Forwarded-Host': 'publik.example'
    })).status, 403, 'origin mirip tetap ditolak');
  } finally {
    if (lama === undefined) delete process.env.WA_DASHBOARD_ORIGIN;
    else process.env.WA_DASHBOARD_ORIGIN = lama;
  }

  const dashIzin = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'ui-token', allowedOrigins: 'https://app.example',
    getState: () => ({ akun: '-', status: '-' }),
    log: () => {}
  });
  t.after(() => dashIzin.server.close());
  const lewatOpsi = await fetch('http://127.0.0.1:' + dashIzin.port + '/api/jadwal?token=ui-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://app.example' },
    body: JSON.stringify({ jam: '10:09', pesan: 'uji opsi' })
  });
  assert.equal(lewatOpsi.status, 201, 'opsi allowedOrigins server juga diterima');
});
