'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const rootProyek = path.join(__dirname, '..');
const berkasConfig = path.join(os.tmpdir(), 'wa-dashboard-lengkap-' + process.pid + '.json');
process.env.WA_GROUPS_CONFIG = berkasConfig;
fs.writeFileSync(berkasConfig, '{}', 'utf8');

const { buatServerDashboard } = require('../dashboard');
const osint = require('../opsi20_osint');

const bersihkanPath = [];
process.on('exit', () => {
  try { fs.unlinkSync(berkasConfig); } catch (_) {}
  for (const p of bersihkanPath.reverse()) {
    try { fs.rmSync(p, { force: true, recursive: true }); } catch (_) {}
  }
});

function tmpDir(awalan) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), awalan));
  bersihkanPath.push(d);
  return d;
}
function tulisSkrip(dir, nama, isi) {
  const p = path.join(dir, nama);
  fs.writeFileSync(p, isi, 'utf8');
  fs.chmodSync(p, 0o755);
  return p;
}
function simpanBerkasSementara(isi) {
  const p = path.join(tmpDir('wa-dash-hasil-'), 'berkas.bin');
  fs.writeFileSync(p, isi);
  return p;
}
function hapusHasilProyek(filePath) {
  if (!filePath) return;
  const abs = path.resolve(filePath);
  if (!abs.startsWith(rootProyek + path.sep)) return;
  try { fs.unlinkSync(abs); } catch (_) {}
  let dir = path.dirname(abs);
  while (dir.startsWith(rootProyek + path.sep) && dir !== rootProyek) {
    try { fs.rmdirSync(dir); } catch (_) { break; }
    dir = path.dirname(dir);
  }
}
async function postJson(dasar, q, endpoint, body) {
  return fetch(dasar + endpoint + q, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
}
async function tungguJob(dasar, q, jobId, batasMs = 8000) {
  const mulai = Date.now();
  while (Date.now() - mulai < batasMs) {
    const r = await (await fetch(dasar + '/api/job/' + encodeURIComponent(jobId) + q)).json();
    if (r.status === 'selesai' || r.status === 'gagal') return r;
    await new Promise((res) => setTimeout(res, 40));
  }
  throw new Error('job tidak selesai dalam batas waktu: ' + jobId);
}

test('dashboard lengkap: halaman memuat semua panel fitur & endpoint status aman', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({ akun: 'akun_uji', status: 'ONLINE ✅', kodePairing: 'ABCD-1234' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const html = await (await fetch(dasar + '/' + q)).text();
  for (const id of ['statistik', 'qr', 'akun', 'aksi', 'spam', 'jarvis', 'bonus', 'adb', 'video', 'osint', 'fitur', 'grup']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'panel #' + id + ' tersedia');
  }
  for (const id of ['formTambahAkun', 'formHubungkan', 'formSpam', 'formJarvis', 'formBonus', 'formAdb', 'formVideo', 'formOsint', 'adbFile', 'videoAudio', 'quicknav']) {
    assert.match(html, new RegExp('id="' + id + '"'), 'elemen #' + id + ' tersedia');
  }
  assert.ok(!html.includes('id="videoSumber"') && !html.includes('id="videoLirik"'), 'form video lirik tidak meminta sumber lirik');
  assert.ok(!html.includes('Sumber Lirik'), 'label Sumber Lirik sudah dihapus');
  assert.match(html, /class="quicknav"/);
  assert.match(html, /id="pairingBox"/);
  assert.ok(!html.includes('el.innerHTML'), 'semua pembaruan DOM memakai textContent');
  assert.ok(!html.includes('222000@g.us'));

  const st = await (await fetch(dasar + '/api/status' + q)).json();
  assert.equal(st.akun, 'akun_uji');
  assert.equal(st.kodePairing, 'ABCD-1234');
  assert.equal((await fetch(dasar + '/api/status')).status, 401);

  const fitur = await (await fetch(dasar + '/api/fitur/status' + q)).json();
  assert.ok(fitur.uploadMaksMb >= 1);
  assert.equal(fitur.dashboard.aktif, true);
  assert.ok(fitur.ai && typeof fitur.ai === 'object');
  assert.ok(fitur.adb && typeof fitur.adb === 'object');
  assert.ok(fitur.osint && typeof fitur.osint === 'object');

  const spam = await (await fetch(dasar + '/api/spam/status' + q)).json();
  assert.equal(spam.aktif, false);
  const spamNoSock = await postJson(dasar, q, '/api/spam', { yakin: true, target: '628123456789', pesan: 'halo' });
  assert.equal(spamNoSock.status, 503);

  const video = await (await fetch(dasar + '/api/video/status' + q)).json();
  assert.ok(video.antrean && typeof video.antrean.maksAntrean === 'number');
  const osintSt = await (await fetch(dasar + '/api/osint/status' + q)).json();
  assert.ok(typeof osintSt.teksTanpaScanner === 'string');

  const akun = await (await fetch(dasar + '/api/akun' + q)).json();
  assert.equal(akun.tersedia, false);
  assert.deepEqual(akun.daftar, []);
  assert.equal((await postJson(dasar, q, '/api/akun/ganti', { nama: 'x' })).status, 503);
});

test('dashboard lengkap: unggah streaming, validasi jenis/ekstensi, batas ukuran, dan unduh aman', async (t) => {
  const dirUp = tmpDir('wa-dash-up-');
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: dirUp, maksUploadByte: 1024,
    getState: () => ({}), log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';
  const unggah = (jenis, nama, isi) => fetch(dasar + '/api/upload' + q + '&jenis=' + encodeURIComponent(jenis) + '&nama=' + encodeURIComponent(nama), {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: isi
  });

  assert.equal((await fetch(dasar + '/api/upload?jenis=lirik&nama=a.lrc', { method: 'POST', body: 'x' })).status, 401);
  assert.equal((await unggah('jenis_aneh', 'a.lrc', 'x')).status, 400);
  assert.equal((await unggah('lirik', 'a.exe', 'x')).status, 400);
  assert.equal((await unggah('apk', 'a.apk', 'PK')).status, 201);

  const isiLirik = '[00:01.00] Halo dunia\n[00:03.00] Baris dua\n';
  const res = await unggah('lirik', 'laguku.lrc', isiLirik);
  assert.equal(res.status, 201);
  const info = await res.json();
  assert.match(info.id, /^[a-f0-9]+$/);
  assert.equal(info.jenis, 'lirik');
  assert.equal(info.nama, 'laguku.lrc');
  assert.match(info.downloadUrl, /^\/api\/unduh\/[a-f0-9]+\?token=tkn$/);

  const unduh = await fetch(dasar + info.downloadUrl);
  assert.equal(unduh.status, 200);
  assert.equal(await unduh.text(), isiLirik);
  assert.match(unduh.headers.get('content-disposition') || '', /attachment; filename="laguku\.lrc"/);
  assert.equal(unduh.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(dasar + '/api/unduh/' + info.id)).status, 401);
  assert.equal((await fetch(dasar + '/api/unduh/tidak_ada' + q)).status, 404);
  assert.equal((await fetch(dasar + '/api/unduh/%E0%A4%A' + q)).status, 400);

  const besar = Buffer.alloc(2048, 65);
  const tolak = await unggah('lirik', 'besar.txt', besar);
  assert.equal(tolak.status, 413);
  assert.match((await tolak.json()).pesan, /terlalu besar/);

  // Pastikan berkas yang ditolak tidak tertinggal di folder unggahan.
  const sisa = fs.readdirSync(dirUp);
  assert.equal(sisa.length, 2, 'hanya APK dan LRC valid yang tersimpan');

  // Unggahan chunked (tanpa Content-Length) yang melewati batas tetap
  // dibalas 413 dengan bersih, bukan socket hang up.
  const http = require('node:http');
  const statusChunked = await new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: dash.port, method: 'POST',
      path: '/api/upload?token=tkn&jenis=lirik&nama=chunked.txt',
      headers: { 'Transfer-Encoding': 'chunked', 'Content-Type': 'application/octet-stream' }
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.write(Buffer.alloc(400, 65));
    req.write(Buffer.alloc(4000, 66));
    req.end();
  });
  assert.equal(statusChunked, 413);
  assert.equal(fs.readdirSync(dirUp).length, 2, 'chunked oversize tidak meninggalkan berkas');
});

test('dashboard lengkap: tools bonus dan alur konfirmasi J.A.R.V.I.S', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({}), log: () => {},
    konteksJarvis: () => ({
      sock: null, log: () => {}, rootDir: rootProyek, dariWA: false, izinkanInstal: false,
      getStatus: () => ({ status: 'ONLINE JARVIS UJI', akun: 'akun_jarvis' })
    })
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const waktu = await postJson(dasar, q, '/api/bonus', { aksi: 'waktu' });
  assert.equal(waktu.status, 200);
  assert.ok((await waktu.json()).pesan.length > 5);

  const enc = await postJson(dasar, q, '/api/bonus', { aksi: 'base64-encode', teks: 'halo dunia' });
  assert.match((await enc.json()).pesan, /aGFsbyBkdW5pYQ==/);
  const dec = await postJson(dasar, q, '/api/bonus', { aksi: 'decode', teks: Buffer.from('bot uji').toString('base64') });
  assert.match((await dec.json()).pesan, /bot uji/);
  assert.equal((await postJson(dasar, q, '/api/bonus', { aksi: 'encode', teks: '' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/bonus', { aksi: 'tidak-ada' })).status, 400);

  const status = await postJson(dasar, q, '/api/jarvis/chat', { pesan: 'status bot' });
  assert.equal(status.status, 200);
  const statusJson = await status.json();
  assert.equal(statusJson.tertunda, false);
  assert.equal(statusJson.ok, true);
  assert.match(statusJson.pesan, /ONLINE JARVIS UJI/);

  const tunda = await postJson(dasar, q, '/api/jarvis/chat', { pesan: 'spam 2x ke 628123456789: halo' });
  assert.equal(tunda.status, 200);
  const tundaJson = await tunda.json();
  assert.equal(tundaJson.tertunda, true);
  assert.ok(tundaJson.konfirmasi && tundaJson.konfirmasi.id);
  assert.equal(tundaJson.konfirmasi.langkah[0].tool, 'kirim_spam');

  const batal = await postJson(dasar, q, '/api/jarvis/konfirmasi', { id: tundaJson.konfirmasi.id, setuju: false });
  assert.equal(batal.status, 200);
  assert.match((await batal.json()).pesan, /Dibatalkan/);
  const ulang = await postJson(dasar, q, '/api/jarvis/konfirmasi', { id: tundaJson.konfirmasi.id, setuju: false });
  assert.equal(ulang.status, 404);
  assert.equal((await postJson(dasar, q, '/api/jarvis/chat', { pesan: '   ' })).status, 400);
});

test('dashboard lengkap: persetujuan J.A.R.V.I.S menjalankan aksi kirim pesan dengan sock palsu', async (t) => {
  const terkirim = [];
  const sock = {
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, msg) => { terkirim.push({ jid, msg }); },
    user: { id: '628111:1@s.whatsapp.net' }
  };
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({ akun: 'akun_jarvis', status: 'ONLINE ✅' }),
    getSock: () => sock,
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const tunda = await postJson(dasar, q, '/api/jarvis/chat', { pesan: 'kirim pesan ke 628123456789: halo jarvis' });
  assert.equal(tunda.status, 200);
  const tundaJson = await tunda.json();
  assert.equal(tundaJson.tertunda, true);
  assert.equal(tundaJson.konfirmasi.langkah[0].tool, 'kirim_pesan');
  assert.equal(terkirim.length, 0, 'belum ada pesan sebelum disetujui');

  const setuju = await postJson(dasar, q, '/api/jarvis/konfirmasi', { id: tundaJson.konfirmasi.id, setuju: true });
  assert.equal(setuju.status, 200);
  const setujuJson = await setuju.json();
  assert.equal(setujuJson.ok, true);
  assert.match(setujuJson.pesan, /Pesan terkirim 1\/1/);
  assert.equal(terkirim.length, 1);
  assert.equal(terkirim[0].jid, '628123456789@s.whatsapp.net');
  assert.deepEqual(terkirim[0].msg, { text: 'halo jarvis' });
});

test('dashboard lengkap: spam terkontrol mulai/409/stop dan manajemen akun lewat callback', async (t) => {
  const terkirim = [];
  const sock = {
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, msg) => { terkirim.push({ jid, msg }); }
  };
  const panggilan = [];
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({ akun: 'akun1', status: 'ONLINE ✅' }),
    getSock: () => sock,
    log: () => {},
    daftarAkun: async () => ({ aktif: 'akun1', terhubung: true, daftar: [{ nama: 'akun1', aktif: true, login: true }] }),
    gantiAkun: async (nama) => { panggilan.push(['ganti', nama]); return { pesan: 'Ganti ' + nama }; },
    tambahAkun: async (nama) => { panggilan.push(['tambah', nama]); return { pesan: 'Tambah ' + nama }; },
    hapusAkun: async (nama) => { panggilan.push(['hapus', nama]); return { pesan: 'Hapus ' + nama }; },
    hubungkanAkun: async (param) => { panggilan.push(['hubung', param]); return { pesan: 'Hubung ' + param.metode, metode: param.metode }; }
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  assert.equal((await postJson(dasar, q, '/api/spam', { target: '628123456789', pesan: 'halo' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/spam', { yakin: true, target: '123', pesan: 'halo' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/spam', { yakin: true, target: '628123456789', pesan: '' })).status, 400);

  const mulai = await postJson(dasar, q, '/api/spam', { yakin: true, target: '628123456789', pesan: 'halo uji', jumlah: 5, delayMin: 2, delayMax: 2 });
  assert.equal(mulai.status, 202);
  const ganda = await postJson(dasar, q, '/api/spam', { yakin: true, target: '628123456789', pesan: 'halo lagi', jumlah: 1, delayMin: 2, delayMax: 2 });
  assert.equal(ganda.status, 409);
  const stop = await postJson(dasar, q, '/api/spam/stop', {});
  assert.equal(stop.status, 200);
  let stSpam = null;
  for (let i = 0; i < 40; i++) {
    stSpam = await (await fetch(dasar + '/api/spam/status' + q)).json();
    if (!stSpam.aktif) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(stSpam.aktif, false, 'spam berhenti setelah diminta');
  assert.equal(terkirim.length, 0, 'tidak ada pesan terkirim setelah stop dini');

  const akun = await (await fetch(dasar + '/api/akun' + q)).json();
  assert.equal(akun.tersedia, true);
  assert.equal(akun.daftar[0].nama, 'akun1');
  assert.equal((await postJson(dasar, q, '/api/akun/ganti', { nama: 'akun2' })).status, 200);
  assert.equal((await postJson(dasar, q, '/api/akun/tambah', { nama: 'akun dua!' })).status, 200);
  assert.deepEqual(panggilan.slice(0, 2).map((p) => p[1]), ['akun2', 'akun_dua_']);
  assert.equal((await postJson(dasar, q, '/api/akun/ganti', { nama: '' })).status, 400);

  assert.equal((await postJson(dasar, q, '/api/akun/hapus', { nama: 'akun2', konfirmasi: 'salah' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/akun/hapus', { nama: 'akun2', konfirmasi: 'akun2' })).status, 200);
  assert.deepEqual(panggilan[2], ['hapus', 'akun2']);

  assert.equal((await postJson(dasar, q, '/api/akun/hubungkan', { metode: 'aneh' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/akun/hubungkan', { metode: 'pairing', nomor: 'abc' })).status, 400);
  const pair = await postJson(dasar, q, '/api/akun/hubungkan', { metode: 'pairing', nomor: '62 812-3456-7890' });
  assert.equal(pair.status, 200);
  assert.deepEqual(panggilan[3], ['hubung', { metode: 'pairing', nomor: '6281234567890' }]);
  assert.equal((await postJson(dasar, q, '/api/akun/hubungkan', { metode: 'cloud', phoneId: '123', token: '' })).status, 400);
  const cloud = await postJson(dasar, q, '/api/akun/hubungkan', { metode: 'cloud', phoneId: '12345', token: 'rahasia-cloud' });
  assert.equal(cloud.status, 200);
  assert.deepEqual(panggilan[4][1], { metode: 'cloud', phoneId: '12345', token: 'rahasia-cloud' });
  assert.ok(!(await cloud.text()).includes('rahasia-cloud'), 'token Cloud API tidak dikembalikan ke browser');
});

test('dashboard lengkap: backup dapat diunduh dan dashboard bisa dimatikan dari browser', async (t) => {
  const fileZip = simpanBerkasSementara('ZIP-UJI-DASHBOARD');
  let dash;
  let mati = false;
  dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({}), log: () => {},
    buatBackup: async () => ({ filePath: fileZip, jumlahBerkas: 1, ukuranByte: fs.statSync(fileZip).size }),
    matikanDashboard: () => { mati = true; dash.server.close(); }
  });
  t.after(() => { if (dash.server.listening) dash.server.close(); });
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const bak = await postJson(dasar, q, '/api/backup', {});
  assert.equal(bak.status, 200);
  const bakJson = await bak.json();
  assert.match(bakJson.downloadUrl, /^\/api\/unduh\/h_/);
  const unduh = await fetch(dasar + bakJson.downloadUrl);
  assert.equal(unduh.status, 200);
  assert.equal(await unduh.text(), 'ZIP-UJI-DASHBOARD');

  const matikan = await postJson(dasar, q, '/api/dashboard/mati', {});
  assert.equal(matikan.status, 200);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(mati, true, 'callback matikanDashboard dipanggil');
});

test('dashboard lengkap: ADB console memakai skrip adb palsu (status, info, shell, screenshot, install, push, pull, uninstall, reboot)', async (t) => {
  const dirAdb = tmpDir('wa-dash-adb-');
  const skripAdb = `#!/bin/sh
if [ "$1" = "version" ]; then
  echo "Android Debug Bridge version 1.0.41"
  exit 0
fi
if [ "$1" = "devices" ]; then
  printf "List of devices attached\\nFAKE123\\tdevice product:test model:Pixel_7 device:panther\\n"
  exit 0
fi
if [ "$1" = "-s" ]; then
  shift 2
  case "$1" in
    shell)
      shift
      if [ "$1" = "getprop" ]; then
        case "$2" in
          ro.product.model) echo "Pixel 7" ;;
          ro.build.version.release) echo "14" ;;
          ro.build.version.sdk) echo "34" ;;
          ro.serialno) echo "FAKE123" ;;
          *) echo "" ;;
        esac
      elif [ "$1" = "dumpsys" ] && [ "$2" = "battery" ]; then
        echo "  level: 88"
      else
        echo "SHELL_OK"
      fi
      exit 0 ;;
    exec-out)
      printf "PNGDATA"
      exit 0 ;;
    install) echo "Success"; exit 0 ;;
    push) echo "1 file pushed"; exit 0 ;;
    pull)
      for last in "$@"; do :; done
      echo "pulled-data" > "$last"
      echo "1 file pulled"
      exit 0 ;;
    reboot) exit 0 ;;
    uninstall) echo "Success"; exit 0 ;;
  esac
fi
echo "perintah tidak dikenal: $*" >&2
exit 1
`;
  const adbPath = tulisSkrip(dirAdb, 'adb', skripAdb);
  const lamaAdb = process.env.ADB_PATH;
  process.env.ADB_PATH = adbPath;
  t.after(() => {
    if (lamaAdb === undefined) delete process.env.ADB_PATH; else process.env.ADB_PATH = lamaAdb;
  });

  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({}), log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';
  const hasilPath = [];

  const status = await (await fetch(dasar + '/api/adb/status' + q)).json();
  assert.equal(status.ada, true);
  assert.match(status.versi, /Android Debug Bridge/);
  assert.equal(status.perangkat.length, 1);
  assert.equal(status.perangkat[0].serial, 'FAKE123');
  assert.equal(status.perangkat[0].model, 'Pixel 7');

  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'info', serial: 'serial buruk!' })).status, 400);
  const info = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'info', serial: 'FAKE123' });
  assert.equal(info.status, 200);
  const infoJson = await info.json();
  assert.match(infoJson.pesan, /Pixel 7/);
  assert.match(infoJson.pesan, /88%/);

  const shell = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'shell', serial: 'FAKE123', cmd: 'echo halo' });
  assert.equal(shell.status, 200);
  assert.match((await shell.json()).pesan, /SHELL_OK/);
  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'shell', serial: 'FAKE123', cmd: '' })).status, 400);

  const shot = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'screenshot', serial: 'FAKE123' });
  assert.equal(shot.status, 200);
  const shotJson = await shot.json();
  hasilPath.push(shotJson.filePath);
  assert.match(shotJson.pesan, /Screenshot tersimpan/);
  assert.equal(await (await fetch(dasar + shotJson.downloadUrl)).text(), 'PNGDATA');

  const upApk = await fetch(dasar + '/api/upload' + q + '&jenis=apk&nama=uji.apk', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: 'PK-APK-UJI'
  });
  assert.equal(upApk.status, 201);
  const apkId = (await upApk.json()).id;
  const inst = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'install', serial: 'FAKE123', uploadId: apkId });
  assert.equal(inst.status, 200);
  assert.match((await inst.json()).pesan, /Success/);
  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'install', serial: 'FAKE123', uploadId: 'tidak-ada' })).status, 400);

  const upFile = await fetch(dasar + '/api/upload' + q + '&jenis=file&nama=catatan.txt', {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: 'HALO-PUSH'
  });
  const fileId = (await upFile.json()).id;
  const push = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'push', serial: 'FAKE123', uploadId: fileId, remote: '/sdcard/Download/' });
  assert.equal(push.status, 200);
  assert.match((await push.json()).pesan, /file pushed/);
  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'push', serial: 'FAKE123', uploadId: fileId, remote: '' })).status, 400);

  const pull = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'pull', serial: 'FAKE123', remote: '/sdcard/note.txt' });
  assert.equal(pull.status, 200);
  const pullJson = await pull.json();
  hasilPath.push(pullJson.filePath);
  assert.match(pullJson.downloadUrl, /^\/api\/unduh\/h_/);
  assert.equal(await (await fetch(dasar + pullJson.downloadUrl)).text(), 'pulled-data\n');

  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'uninstall', serial: 'FAKE123', paket: 'bukan.paket!' })).status, 400);
  const un = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'uninstall', serial: 'FAKE123', paket: 'com.example.app' });
  assert.equal(un.status, 200);
  const reboot = await postJson(dasar, q, '/api/adb/aksi', { aksi: 'reboot', serial: 'FAKE123' });
  assert.equal(reboot.status, 200);
  assert.equal((await postJson(dasar, q, '/api/adb/aksi', { aksi: 'tidak-ada', serial: 'FAKE123' })).status, 400);

  for (const p of hasilPath) hapusHasilProyek(p);
});

test('dashboard lengkap: render video lirik via job latar dengan ffmpeg/ffprobe palsu', async (t) => {
  const dirBin = tmpDir('wa-dash-bin-');
  const ffmpeg = `#!/bin/sh
case "$*" in
  *"-encoders"*)
    echo " V....D libx264 H.264"
    echo " A....D aac AAC"
    exit 0 ;;
esac
for last in "$@"; do :; done
printf "FAKE_MP4_DATA" > "$last"
echo "time=00:00:01.00" >&2
exit 0
`;
  const ffprobe = `#!/bin/sh
echo "12.5"
exit 0
`;
  const whisper = `#!/bin/sh
if [ "$1" = "--help" ]; then
  echo "fake whisper"
  exit 0
fi
audio="$1"
outdir=""
while [ $# -gt 0 ]; do
  if [ "$1" = "--output_dir" ]; then shift; outdir="$1"; fi
  shift
done
base=$(basename "$audio")
base="\${base%.*}"
mkdir -p "$outdir"
cat > "$outdir/$base.srt" <<'SRT'
1
00:00:00,000 --> 00:00:02,000
Baris pertama otomatis

2
00:00:02,000 --> 00:00:04,000
Baris kedua otomatis
SRT
exit 0
`;
  tulisSkrip(dirBin, 'ffmpeg', ffmpeg);
  tulisSkrip(dirBin, 'ffprobe', ffprobe);
  const whisperPath = tulisSkrip(dirBin, 'whisper', whisper);
  const lamaPath = process.env.PATH;
  const lamaWhisperPath = process.env.WHISPER_PATH;
  process.env.PATH = dirBin + path.delimiter + (lamaPath || '');
  process.env.WHISPER_PATH = whisperPath;
  t.after(() => {
    process.env.PATH = lamaPath;
    if (lamaWhisperPath === undefined) delete process.env.WHISPER_PATH; else process.env.WHISPER_PATH = lamaWhisperPath;
  });

  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({}), log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const stVideo = await (await fetch(dasar + '/api/video/status' + q)).json();
  assert.equal(stVideo.ffmpeg, true, 'ffmpeg palsu terdeteksi punya libx264+aac');
  assert.equal(stVideo.whisper, true, 'whisper palsu terdeteksi');

  const unggah = (jenis, nama, isi) => fetch(dasar + '/api/upload' + q + '&jenis=' + encodeURIComponent(jenis) + '&nama=' + encodeURIComponent(nama), {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: isi
  });
  const audio = await (await unggah('audio', 'lagu.mp3', 'AUDIO-PALSU')).json();
  const lirik = await (await unggah('lirik', 'lirik.txt', 'Baris pertama\nBaris kedua')).json();

  assert.equal((await postJson(dasar, q, '/api/video/render', { sumber: 'teks', uploadIdAudio: 'tidak-ada' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/video/render', {
    sumber: 'teks', uploadIdAudio: audio.id, uploadIdLirik: audio.id
  })).status, 400, 'berkas audio tidak boleh dipakai sebagai lirik');
  assert.equal((await postJson(dasar, q, '/api/video/render', {
    sumber: 'ketik', uploadIdAudio: audio.id, lirikTeks: ''
  })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/video/render', {
    sumber: 'aneh', uploadIdAudio: audio.id
  })).status, 400);

  // Cukup unggah lagu: tanpa sumber/berkas lirik, server default transkrip whisper.
  const mulai = await postJson(dasar, q, '/api/video/render', {
    uploadIdAudio: audio.id,
    judul: 'Lagu Uji Dashboard', gaya: 'baris', ukuran: '2'
  });
  assert.equal(mulai.status, 202);
  const mulaiJson = await mulai.json();
  assert.ok(mulaiJson.jobId);
  const job = await tungguJob(dasar, q, mulaiJson.jobId);
  assert.equal(job.status, 'selesai', 'job render selesai: ' + (job.error || ''));
  assert.equal(job.hasil.jumlahBaris, 2);

  // Kompatibilitas API: mode teks eksplisit tetap berfungsi bila diminta.
  const legacy = await postJson(dasar, q, '/api/video/render', {
    uploadIdAudio: audio.id, uploadIdLirik: lirik.id,
    judul: 'Lagu Uji Legacy', sumber: 'teks', gaya: 'baris', ukuran: '2', jeda: '0'
  });
  assert.equal(legacy.status, 202);
  const jobLegacy = await tungguJob(dasar, q, (await legacy.json()).jobId);
  assert.equal(jobLegacy.status, 'selesai', 'job legacy selesai: ' + (jobLegacy.error || ''));
  hapusHasilProyek(jobLegacy.hasil.outPath);
  assert.match(job.hasil.downloadUrl, /^\/api\/unduh\/h_/);
  assert.equal(await (await fetch(dasar + job.hasil.downloadUrl)).text(), 'FAKE_MP4_DATA');
  assert.ok(job.log.length === 0 || Array.isArray(job.log));
  hapusHasilProyek(job.hasil.outPath);

  assert.equal((await fetch(dasar + '/api/job/tidak_ada' + q)).status, 404);
  assert.equal((await fetch(dasar + '/api/job/%E0%A4%A' + q)).status, 400);
});

test('dashboard lengkap: OSINT scanner palsu -> job scan selesai, JSON hasil bisa diunduh', async (t) => {
  const dirOsint = tmpDir('wa-dash-osint-');
  const skrip = `#!/bin/sh
if [ "$1" = "--help" ]; then
  echo "fake user scanner"
  exit 0
fi
case " $* " in
  *" -lu "*|*" -le "*)
    echo "modul-uji-sosial"
    echo "modul-uji-dev"
    exit 0 ;;
esac
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then
    shift
    out="$1"
  fi
  shift
done
printf '[{"site_name":"FakeSite","category":"Test","url":"https://example.test/johndoe","status":"Found","reason":"","extra":{"name":"John"}},{"site_name":"NoSite","category":"Test","url":"https://example.test/none","status":"Not Found","reason":"","extra":{}}]' > "$out"
exit 0
`;
  const scannerPath = tulisSkrip(dirOsint, 'user-scanner', skrip);
  const lamaScanner = process.env.USER_SCANNER_PATH;
  process.env.USER_SCANNER_PATH = scannerPath;
  osint._resetCacheDeteksi();
  t.after(() => {
    if (lamaScanner === undefined) delete process.env.USER_SCANNER_PATH; else process.env.USER_SCANNER_PATH = lamaScanner;
    osint._resetCacheDeteksi();
  });

  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'tkn',
    uploadDir: tmpDir('wa-dash-up-'),
    getState: () => ({}), log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=tkn';

  const status = await (await fetch(dasar + '/api/osint/status' + q)).json();
  assert.equal(status.ada, true);
  assert.equal(status.cara, 'binary');
  const modul = await (await fetch(dasar + '/api/osint/modul?jenis=username&token=tkn')).json();
  assert.match(modul.modul, /modul-uji-sosial/);
  const modulEmail = await (await fetch(dasar + '/api/osint/modul?jenis=email&token=tkn')).json();
  assert.match(modulEmail.modul, /modul-uji-sosial/);

  assert.equal((await postJson(dasar, q, '/api/osint/scan', { jenis: 'username', target: 'a' })).status, 400);
  assert.equal((await postJson(dasar, q, '/api/osint/scan', { jenis: 'email', target: 'bukan-email' })).status, 400);

  const mulai = await postJson(dasar, q, '/api/osint/scan', { jenis: 'username', target: '@johndoe', kategori: 'social,dev' });
  assert.equal(mulai.status, 202);
  const mulaiJson = await mulai.json();
  const job = await tungguJob(dasar, q, mulaiJson.jobId);
  assert.equal(job.status, 'selesai', 'job OSINT selesai: ' + (job.error || ''));
  assert.equal(job.hasil.target, 'johndoe');
  assert.equal(job.hasil.jumlah, 2);
  assert.match(job.hasil.teks, /FakeSite/);
  assert.equal(job.hasil.modeBawaan, false);
  assert.match(job.hasil.downloadUrl, /^\/api\/unduh\/h_/);
  const unduh = await fetch(dasar + job.hasil.downloadUrl);
  assert.equal(unduh.status, 200);
  const jsonHasil = await unduh.json();
  assert.equal(jsonHasil[0].site_name, 'FakeSite');
  hapusHasilProyek(job.hasil.fileJson);
});
