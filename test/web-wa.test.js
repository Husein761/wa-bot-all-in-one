'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const berkasConfig = path.join(os.tmpdir(), 'wa-web-wa-' + process.pid + '.json');
process.env.WA_GROUPS_CONFIG = berkasConfig;
fs.writeFileSync(berkasConfig, '{}', 'utf8');

const { buatServerDashboard } = require('../dashboard');
const {
  buatTokoChatWa, buatLayananWebWa, ekstrakTeksPesan, parseCookies, NAMA_COOKIE_SESI, tambahToken
} = require('../web_wa');

const bersihkan = [];
process.on('exit', () => {
  try { fs.unlinkSync(berkasConfig); } catch (_) {}
  for (const p of bersihkan.reverse()) {
    try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) {}
  }
});

function tmpDir(awalan) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  bersihkan.push(d);
  return d;
}

function ambilCookie(res) {
  const header = res.headers.get('set-cookie') || '';
  const bagian = header.split(';')[0];
  const i = bagian.indexOf('=');
  return { header, nama: bagian.slice(0, i), nilai: bagian.slice(i + 1) };
}

async function buatServerUji({ token = '', state, webWa } = {}) {
  const wadah = { state: state || { akun: 'akun_uji', status: 'BELUM TERHUBUNG' } };
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token,
    uploadDir: tmpDir('wa-web-wa-up-'),
    getState: () => wadah.state,
    webWa,
    log: () => {}
  });
  return { dash, wadah, dasar: 'http://127.0.0.1:' + dash.port };
}

async function masukForm(dasar, token, headers = {}) {
  const q = token ? '?token=' + encodeURIComponent(token) : '';
  return fetch(dasar + '/wa/login' + q, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: ''
  });
}

test('web_wa: toko chat punya batas memori chat/pesan/teks', () => {
  const toko = buatTokoChatWa();
  const teksPanjang = 'x'.repeat(5000);
  for (let c = 0; c < 101; c++) {
    const jid = '628' + String(c).padStart(9, '0') + '@s.whatsapp.net';
    toko.catatPesan({ jid, id: 'awal', teks: 'awal', waktu: c * 1000 });
  }
  const jidTerbaru = '628' + String(100).padStart(9, '0') + '@s.whatsapp.net';
  for (let p = 0; p < 101; p++) toko.catatPesan({ jid: jidTerbaru, id: 'm' + p, teks: teksPanjang, waktu: 100000 + p });
  const chats = toko.daftarChat();
  assert.equal(chats.length, 100);
  const pesan = toko.ambilPesan(jidTerbaru);
  assert.equal(pesan.length, 100);
  assert.equal(pesan.at(-1).teks.length, 4000);
});

test('web_wa: ekstraksi teks pesan Baileys & toko chat dedupe/urut', () => {
  assert.equal(ekstrakTeksPesan({ conversation: 'halo' }), 'halo');
  assert.equal(ekstrakTeksPesan({ extendedTextMessage: { text: 'tes' } }), 'tes');
  assert.equal(ekstrakTeksPesan({ imageMessage: { caption: 'foto keren' } }), 'foto keren');
  assert.equal(ekstrakTeksPesan({ ephemeralMessage: { message: { conversation: 'rahasia' } } }), 'rahasia');
  assert.equal(ekstrakTeksPesan({ reactionMessage: { text: '👍' } }), '');

  const toko = buatTokoChatWa();
  toko.catatBatch([
    { key: { remoteJid: '628111111111@s.whatsapp.net', id: 'm1', fromMe: false }, pushName: 'Budi', messageTimestamp: 1700000000, message: { conversation: 'Halo dari Budi' } },
    { key: { remoteJid: '628111111111@s.whatsapp.net', id: 'm1', fromMe: false }, pushName: 'Budi', messageTimestamp: 1700000000, message: { conversation: 'Halo dari Budi' } },
    { key: { remoteJid: '12345-678@g.us', id: 'm2', fromMe: false, participant: '628222222222@s.whatsapp.net' }, pushName: 'Sari', messageTimestamp: 1700000100, message: { extendedTextMessage: { text: 'Pesan grup' } } },
    { key: { remoteJid: 'status@broadcast', id: 'm3', fromMe: false }, message: { conversation: 'status' } }
  ]);
  const chats = toko.daftarChat();
  assert.equal(chats.length, 2);
  assert.equal(chats[0].jid, '12345-678@g.us');
  assert.equal(chats[0].terakhir.teks, 'Pesan grup');
  assert.equal(chats[0].terakhir.pengirimNama, 'Sari');
  assert.equal(chats[1].jid, '628111111111@s.whatsapp.net');
  assert.equal(chats[1].nama, 'Budi');
  assert.equal(chats[1].belumDibaca, 1, 'pesan duplikat id tidak dihitung dua kali');
  assert.equal(toko.ambilPesan('628111111111@s.whatsapp.net').length, 1);
  toko.tandaiDibaca('628111111111@s.whatsapp.net');
  assert.equal(toko.infoChat('628111111111@s.whatsapp.net').belumDibaca, 0);
  const baru = toko.catatPesan({ jid: '628111111111@s.whatsapp.net', id: 'm4', dariSaya: true, teks: 'Balasan', waktu: 1700000200000 });
  assert.equal(baru.dariSaya, true);
  assert.equal(toko.daftarChat()[0].jid, '628111111111@s.whatsapp.net');
  toko.bersihkan();
  assert.deepEqual(toko.daftarChat(), []);
  assert.deepEqual(toko.ambilPesan('628111111111@s.whatsapp.net'), []);
});

test('web_wa: gerbang login menolak saat WA belum terhubung dan lolos sekali redirect setelah online', async (t) => {
  const { dash, wadah, dasar } = await buatServerUji({
    state: { akun: 'akun_uji', status: 'Menunggu login (QR)' }
  });
  t.after(() => dash.server.close());

  const belum = await fetch(dasar + '/wa', { redirect: 'manual' });
  assert.equal(belum.status, 303);
  assert.match(belum.headers.get('location'), /^\/wa\/login$/);

  const halamanLogin = await (await fetch(dasar + '/wa/login')).text();
  assert.match(halamanLogin, /id="panelConnect"/);
  assert.match(halamanLogin, /id="formQr"/);
  assert.match(halamanLogin, /id="formPairing"/);
  assert.match(halamanLogin, /id="formCloud"/);
  assert.match(halamanLogin, /Web WA hanya terbuka setelah perangkat WhatsApp terhubung/);
  assert.ok(!halamanLogin.includes('id="daftarChat"'), 'halaman chat tidak boleh tampil sebelum terhubung');

  const tolak = await masukForm(dasar, '');
  assert.equal(tolak.status, 409);
  assert.equal(tolak.headers.get('set-cookie'), null, 'tidak boleh membuat sesi saat WA belum terhubung');
  assert.match(await tolak.text(), /WhatsApp belum terhubung/);

  const apiTanpaSesi = await fetch(dasar + '/api/wa/chats');
  assert.equal(apiTanpaSesi.status, 401);

  const statusMati = await (await fetch(dasar + '/api/wa/status')).json();
  assert.equal(statusMati.terhubung, false);
  assert.equal(statusMati.login, false);

  // WA ONLINE: login pertama harus langsung membuka halaman chat (tanpa disuruh login lagi).
  wadah.state = { akun: 'akun_uji', status: 'ONLINE ✅' };
  const halamanSiap = await (await fetch(dasar + '/wa/login')).text();
  assert.match(halamanSiap, /id="formMasuk"/);
  assert.match(halamanSiap, /Masuk ke Web WA/);

  const masuk = await masukForm(dasar, '');
  assert.equal(masuk.status, 303);
  assert.equal(masuk.headers.get('location'), '/wa');
  const cookie = ambilCookie(masuk);
  assert.equal(cookie.nama, NAMA_COOKIE_SESI);
  assert.match(cookie.header, /HttpOnly/);
  assert.match(cookie.header, /SameSite=Lax/);
  assert.match(cookie.header, /Path=\//);
  assert.ok(cookie.nilai.length > 30);

  const pertama = await fetch(dasar + '/wa', { headers: { Cookie: cookie.nama + '=' + cookie.nilai } });
  assert.equal(pertama.status, 200, 'GET /wa pertama setelah redirect harus 200, bukan redirect login lagi');
  const htmlApp = await pertama.text();
  assert.match(htmlApp, /id="app"/);
  assert.match(htmlApp, /id="daftarChat"/);
  assert.match(htmlApp, /id="formKirim"/);
  assert.match(htmlApp, /WhatsApp Web/);
  assert.ok(!htmlApp.includes('id="panelConnect"'), 'halaman login tidak boleh dirender setelah sesi sah');

  // Membuka /wa/login saat sesi sah + terhubung langsung dialihkan ke /wa.
  const loginLagi = await fetch(dasar + '/wa/login', {
    redirect: 'manual', headers: { Cookie: cookie.nama + '=' + cookie.nilai }
  });
  assert.equal(loginLagi.status, 303);
  assert.equal(loginLagi.headers.get('location'), '/wa');

  // Cookie palsu/terubah ditolak.
  const palsu = await fetch(dasar + '/wa', {
    redirect: 'manual', headers: { Cookie: cookie.nama + '=' + cookie.nilai + 'x' }
  });
  assert.equal(palsu.status, 303);
  assert.match(palsu.headers.get('location'), /^\/wa\/login/);

  // WA terputus: sesi lama tidak boleh membuka /wa maupun API chat.
  wadah.state.status = 'Terputus (menyambung ulang...)';
  const putus = await fetch(dasar + '/wa', {
    redirect: 'manual', headers: { Cookie: cookie.nama + '=' + cookie.nilai }
  });
  assert.equal(putus.status, 303);
  assert.match(putus.headers.get('location'), /^\/wa\/login/);
  const apiPutus = await fetch(dasar + '/api/wa/chats', {
    headers: { Cookie: cookie.nama + '=' + cookie.nilai }
  });
  assert.equal(apiPutus.status, 409);
  assert.equal((await apiPutus.json()).terhubung, false);

  // Koneksi kembali: sesi yang sama bisa masuk lagi tanpa login ulang.
  wadah.state.status = 'ONLINE ✅';
  const kembali = await fetch(dasar + '/wa', {
    headers: { Cookie: cookie.nama + '=' + cookie.nilai }
  });
  assert.equal(kembali.status, 200);

  // Logout menghapus cookie dan sesi.
  const keluar = await fetch(dasar + '/wa/logout', {
    method: 'POST', redirect: 'manual',
    headers: { Cookie: cookie.nama + '=' + cookie.nilai, Origin: dasar }
  });
  assert.equal(keluar.status, 303);
  assert.match(keluar.headers.get('set-cookie') || '', /Max-Age=0/);
  assert.equal(keluar.headers.get('location'), '/wa/login?keluar=1');
  const halamanSetelahKeluar = await (await fetch(dasar + '/wa/login?keluar=1')).text();
  assert.match(halamanSetelahKeluar, /"autoMasuk":false/);
  assert.match(halamanSetelahKeluar, /Masuk ke Web WA/);
  const setelahKeluar = await fetch(dasar + '/wa', {
    redirect: 'manual', headers: { Cookie: cookie.nama + '=' + cookie.nilai }
  });
  assert.equal(setelahKeluar.status, 303);
  assert.match(setelahKeluar.headers.get('location'), /^\/wa\/login/);
});

test('web_wa: login JSON mengembalikan cookie + redirect yang konsisten', async (t) => {
  const { dash, dasar } = await buatServerUji({ state: { akun: 'a', status: 'ONLINE ✅' } });
  t.after(() => dash.server.close());

  const res = await fetch(dasar + '/wa/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.redirect, '/wa');
  const cookie = ambilCookie(res);
  assert.ok(cookie.nilai);
  const buka = await fetch(dasar + body.redirect, { headers: { Cookie: cookie.nama + '=' + cookie.nilai } });
  assert.equal(buka.status, 200);
});

test('web_wa: daftar chat, riwayat, kirim pesan, validasi target, dan error kirim', async (t) => {
  const terkirim = [];
  const toko = buatTokoChatWa();
  toko.catatPesan({ jid: '628111111111@s.whatsapp.net', id: 'in1', dariSaya: false, teks: 'Halo masuk', waktu: 1000, pengirimNama: 'Budi', nama: 'Budi' });
  const { dash, dasar } = await buatServerUji({
    state: { akun: 'a', status: 'ONLINE ✅' },
    webWa: {
      toko,
      daftarGrup: async () => [],
      namaChat: async (jid) => (jid === '999@g.us' ? 'Grup Uji' : null),
      kirimChat: async ({ jid, teks }) => { terkirim.push({ jid, teks }); return { key: { id: 'out-' + terkirim.length } }; }
    }
  });
  t.after(() => dash.server.close());

  const masuk = await masukForm(dasar, '');
  const cookie = ambilCookie(masuk);
  const headers = { Cookie: cookie.nama + '=' + cookie.nilai, 'Content-Type': 'application/json' };

  const chats = await (await fetch(dasar + '/api/wa/chats', { headers })).json();
  assert.ok(chats.chats.some((c) => c.jid === '628111111111@s.whatsapp.net' && c.nama === 'Budi'));

  const riwayat = await (await fetch(dasar + '/api/wa/pesan?jid=628111111111', { headers })).json();
  assert.equal(riwayat.jid, '628111111111@s.whatsapp.net');
  assert.equal(riwayat.pesan.length, 1);
  assert.equal(riwayat.pesan[0].teks, 'Halo masuk');

  const kosong = await (await fetch(dasar + '/api/wa/pesan?jid=999@g.us', { headers })).json();
  assert.equal(kosong.nama, 'Grup Uji');
  assert.deepEqual(kosong.pesan, []);

  const targetSalah = await fetch(dasar + '/api/wa/kirim', {
    method: 'POST', headers, body: JSON.stringify({ jid: '62812@evil.example', pesan: 'x' })
  });
  assert.equal(targetSalah.status, 400);

  const pesanKosong = await fetch(dasar + '/api/wa/kirim', {
    method: 'POST', headers, body: JSON.stringify({ jid: '628123456789', pesan: '   ' })
  });
  assert.equal(pesanKosong.status, 400);

  const kirim = await fetch(dasar + '/api/wa/kirim', {
    method: 'POST', headers, body: JSON.stringify({ jid: '628123456789', pesan: 'Halo dari web' })
  });
  assert.equal(kirim.status, 201);
  const hasilKirim = await kirim.json();
  assert.equal(hasilKirim.jid, '628123456789@s.whatsapp.net');
  assert.equal(hasilKirim.pesanBaru.dariSaya, true);
  assert.equal(hasilKirim.pesanBaru.teks, 'Halo dari web');
  assert.deepEqual(terkirim, [{ jid: '628123456789@s.whatsapp.net', teks: 'Halo dari web' }]);

  const chats2 = await (await fetch(dasar + '/api/wa/chats', { headers })).json();
  assert.equal(chats2.chats[0].jid, '628123456789@s.whatsapp.net');
  assert.equal(chats2.chats[0].terakhir.teks, 'Halo dari web');

  const riwayat2 = await (await fetch(dasar + '/api/wa/pesan?jid=628123456789', { headers })).json();
  assert.equal(riwayat2.pesan.length, 1);
  assert.equal(riwayat2.pesan[0].id, 'out-1');

  const baca = await fetch(dasar + '/api/wa/baca', {
    method: 'POST', headers, body: JSON.stringify({ jid: '628111111111@s.whatsapp.net' })
  });
  assert.equal(baca.status, 200);

  const tokoGagal = buatTokoChatWa();
  const dashGagal = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: '',
    uploadDir: tmpDir('wa-web-wa-up-gagal-'),
    getState: () => ({ akun: 'a', status: 'ONLINE ✅' }),
    webWa: {
      toko: tokoGagal,
      kirimChat: async () => { throw new Error('jaringan putus'); }
    },
    log: () => {}
  });
  t.after(() => dashGagal.server.close());
  const dasarGagal = 'http://127.0.0.1:' + dashGagal.port;
  const masukGagal = await masukForm(dasarGagal, '');
  const cookieGagal = ambilCookie(masukGagal);
  const kirimGagal = await fetch(dasarGagal + '/api/wa/kirim', {
    method: 'POST',
    headers: { Cookie: cookieGagal.nama + '=' + cookieGagal.nilai, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jid: '628123456789', pesan: 'gagal' })
  });
  assert.equal(kirimGagal.status, 502);
  assert.match((await kirimGagal.json()).pesan, /jaringan putus/);
});

test('web_wa: terintegrasi dengan token dashboard, origin CSRF, dan callback hubungkan', async (t) => {
  const panggilan = [];
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tok-wa',
    uploadDir: tmpDir('wa-web-wa-up-tok-'),
    getState: () => ({ akun: 'akun_wa', status: 'ONLINE ✅' }),
    daftarAkun: async () => ({ aktif: 'akun_wa', terhubung: true, daftar: [] }),
    hubungkanAkun: async (param) => { panggilan.push(param); return { pesan: 'QR disiapkan' }; },
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;

  assert.equal((await fetch(dasar + '/wa', { redirect: 'manual' })).status, 401, 'token dashboard tetap melindungi /wa');
  assert.equal((await fetch(dasar + '/api/wa/status')).status, 401);

  const htmlDash = await (await fetch(dasar + '/?token=tok-wa')).text();
  assert.match(htmlDash, /href="\/wa\?token=tok-wa"/);

  const login = await fetch(dasar + '/wa/login?token=tok-wa');
  assert.equal(login.status, 200);
  const htmlLogin = await login.text();
  assert.match(htmlLogin, /action="\/wa\/login\?token=tok-wa"/);
  assert.match(htmlLogin, /href="\/\?token=tok-wa"/);

  const hubung = await fetch(dasar + '/api/akun/hubungkan?token=tok-wa', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ metode: 'pairing', nomor: '628123456789' })
  });
  assert.equal(hubung.status, 200);
  assert.deepEqual(panggilan, [{ metode: 'pairing', nomor: '628123456789' }]);

  const masuk = await masukForm(dasar, 'tok-wa');
  assert.equal(masuk.status, 303);
  assert.equal(masuk.headers.get('location'), '/wa?token=tok-wa');
  const cookie = ambilCookie(masuk);
  const app = await fetch(dasar + '/wa?token=tok-wa', { headers: { Cookie: cookie.nama + '=' + cookie.nilai } });
  assert.equal(app.status, 200);
  assert.match(await app.text(), /id="daftarChat"/);

  // Reverse proxy menulis ulang Host tanpa X-Forwarded-Host: browser tetap
  // mengirim Sec-Fetch-Site: same-origin sehingga form login Web WA lolos.
  const lewatProxy = await fetch(dasar + '/wa/login?token=tok-wa', {
    method: 'POST', redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://publik.example',
      'Sec-Fetch-Site': 'same-origin'
    },
    body: ''
  });
  assert.equal(lewatProxy.status, 303, 'POST login same-origin lewat proxy tidak lagi 403');
  assert.match(lewatProxy.headers.get('location') || '', /^\/wa\?token=tok-wa/);

  // Cloud Shell/proxy sandbox dapat mengirim Origin: null tetapi tetap
  // Sec-Fetch-Site: same-origin — form login harus tetap diterima.
  const lewatCloudShell = await fetch(dasar + '/wa/login?token=tok-wa', {
    method: 'POST', redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'null',
      'X-Forwarded-Host': '3000-cs-uji-default.cs-asia-southeast1-palm.cloudshell.dev',
      'Sec-Fetch-Site': 'same-origin'
    },
    body: ''
  });
  assert.equal(lewatCloudShell.status, 303, 'POST login Origin null + same-origin Cloud Shell diterima');

  const lintas = await fetch(dasar + '/wa/login?token=tok-wa', {
    method: 'POST', redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site'
    }, body: ''
  });
  assert.equal(lintas.status, 403, 'POST lintas origin tetap ditolak');

  const apiCross = await fetch(dasar + '/api/wa/kirim?token=tok-wa', {
    method: 'POST',
    headers: { Cookie: cookie.nama + '=' + cookie.nilai, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ jid: '628123456789', pesan: 'x' })
  });
  assert.equal(apiCross.status, 403);
});

test('web_wa: escape XSS status/akun dan helper URL', async (t) => {
  assert.equal(tambahToken('/wa/login', 'a b', { alasan: 'x' }), '/wa/login?token=a+b&alasan=x');
  const toko = buatTokoChatWa();
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: '',
    uploadDir: tmpDir('wa-web-wa-up-xss-'),
    getState: () => ({ akun: '<img src=x onerror=alert(1)>', status: 'ONLINE ✅' }),
    webWa: { toko },
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const masuk = await masukForm(dasar, '');
  const cookie = ambilCookie(masuk);
  const html = await (await fetch(dasar + '/wa', { headers: { Cookie: cookie.nama + '=' + cookie.nilai } })).text();
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'), 'akun tidak boleh menjadi HTML mentah');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));

  const cookies = parseCookies('a=1; wa_web_sesi=abc.def; b=dua%20kali');
  assert.equal(cookies.wa_web_sesi, 'abc.def');
  assert.equal(cookies.b, 'dua kali');
});

test('web_wa: layanan mandiri menolak metode salah dan endpoint tak dikenal', async () => {
  const layanan = buatLayananWebWa({ token: '', getState: () => ({ status: 'ONLINE' }) });
  const server = require('node:http').createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const ditangani = await layanan.tangani(req, res, url);
    if (!ditangani) { res.writeHead(404); res.end('tidak ditangani'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dasar = 'http://127.0.0.1:' + server.address().port;
  try {
    const getLogout = await fetch(dasar + '/wa/logout');
    assert.equal(getLogout.status, 405);
    const postStatus = await fetch(dasar + '/api/wa/status', { method: 'POST' });
    assert.equal(postStatus.status, 405);
    const lain = await fetch(dasar + '/bukan-web-wa');
    assert.equal(lain.status, 404);
    assert.equal(await lain.text(), 'tidak ditangani');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
