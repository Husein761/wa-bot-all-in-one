'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-jarvis-'));
const berkasConfig = path.join(tmpDir, 'groups_config.json');
fs.writeFileSync(berkasConfig, '{}');
process.env.WA_GROUPS_CONFIG = berkasConfig;

const { rencanakan, prosesAgen, jalankanRencana, parseKeyValue } = require('../jarvis_agent');
const { daftarTool, jalankanTool, pathAman } = require('../jarvis_tools');
const dokter = require('../jarvis_dokter');
const { prosesJarvis, pendingKonfirmasi } = require('../opsi4_jarvis');
const { getG } = require('../opsi3_grup');

test.after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
});

function pesan(teks, { jid = '628111@s.whatsapp.net', partisipan } = {}) {
  return { key: { remoteJid: jid, participant: partisipan, fromMe: false }, message: { conversation: teks } };
}

function sockPalsu() {
  const terkirim = [];
  const aksi = [];
  return {
    terkirim,
    aksi,
    user: { id: '628999:1@s.whatsapp.net' },
    async sendMessage(jid, isi) { terkirim.push({ jid, isi }); return { key: { id: 'm1' } }; },
    async groupMetadata(jid) {
      return {
        id: jid, subject: 'Grup Uji',
        participants: [
          { id: '628999@s.whatsapp.net', admin: 'admin' },
          { id: '628222@s.whatsapp.net', admin: 'admin' }
        ]
      };
    },
    async groupParticipantsUpdate(jid, targets, a) { aksi.push({ jid, targets, a }); return targets.map((j) => ({ jid: j, status: '200' })); },
    async groupFetchAllParticipating() {
      return { '123456@g.us': { id: '123456@g.us', subject: 'Grup Uji' } };
    }
  };
}

test('jarvis agent: registry tool lengkap dengan tingkat risiko', () => {
  const daftar = daftarTool();
  const nama = daftar.map((t) => t.nama);
  for (const wajib of ['diagnosa', 'perbaiki', 'cek_sintaks', 'jalankan_tes', 'status_bot', 'daftar_grup', 'info_grup', 'atur_grup', 'kirim_pesan', 'kirim_spam', 'hentikan_spam', 'broadcast', 'jadwal_broadcast', 'backup', 'baca_file', 'cari_kode', 'ganti_kode']) {
    assert.ok(nama.includes(wajib), 'tool ' + wajib + ' harus terdaftar');
  }
  assert.equal(daftar.find((t) => t.nama === 'diagnosa').risiko, 'baca');
  assert.equal(daftar.find((t) => t.nama === 'kirim_spam').risiko, 'bahaya');
  assert.equal(daftar.find((t) => t.nama === 'ganti_kode').konfirmasi, true);
});

test('jarvis agent: perencana native memahami perintah Bahasa Indonesia', () => {
  const kasus = [
    ['diagnosa', 'diagnosa', {}],
    ['bantuan', 'bantuan', {}],
    ['cek sintaks', 'cek_sintaks', {}],
    ['jalankan tes', 'jalankan_tes', {}],
    ['pasang dependensi', 'pasang_dependensi', {}],
    ['daftar grup', 'daftar_grup', {}],
    ['status bot', 'status_bot', {}],
    ['hentikan spam', 'hentikan_spam', {}],
    ['backup', 'backup', {}],
    ['wiki Indonesia', 'wiki', { query: 'Indonesia' }],
    ['cuaca Cianjur', 'cuaca', { kota: 'Cianjur' }],
    ['hitung 2 + 3 * 4', 'hitung', { ekspresi: '2 + 3 * 4' }],
    ['waktu', 'waktu', {}],
    ['terjemah en halo dunia', 'terjemah', { ke: 'en', teks: 'halo dunia' }]
  ];
  for (const [teks, tool, arg] of kasus) {
    const r = rencanakan(teks);
    assert.equal(r.langkah.length, 1, teks + ' harus 1 langkah');
    assert.equal(r.langkah[0].tool, tool, teks);
    for (const [k, v] of Object.entries(arg)) assert.equal(r.langkah[0].arg[k], v, teks + ' arg ' + k);
  }

  const ganda = rencanakan('aktifkan antilink dan antitoxic di grup ini');
  assert.deepEqual(ganda.langkah.map((l) => l.tool), ['atur_grup', 'atur_grup']);
  assert.deepEqual(ganda.langkah.map((l) => l.arg.field).sort(), ['anti_link', 'anti_toxic']);
  for (const l of ganda.langkah) assert.equal(l.arg.nilai, 'true');

  const welcome = rencanakan('matikan welcome');
  assert.equal(welcome.langkah[0].arg.field, 'welcome');
  assert.equal(welcome.langkah[0].arg.nilai, 'false');

  const warn = rencanakan('set max warn jadi 7');
  assert.equal(warn.langkah[0].arg.field, 'max_warns');
  assert.equal(warn.langkah[0].arg.nilai, '7');

  const reset = rencanakan('reset panel');
  assert.equal(reset.langkah[0].arg.pengaturan.anti_link, false);
  assert.equal(reset.langkah[0].arg.pengaturan.welcome_msg, '');

  const kirim = rencanakan('kirim pesan ke 628123456789: halo apa kabar');
  assert.equal(kirim.langkah[0].tool, 'kirim_pesan');
  assert.equal(kirim.langkah[0].arg.target, '628123456789');
  assert.equal(kirim.langkah[0].arg.pesan, 'halo apa kabar');

  const spam = rencanakan('spam 5x ke 628123456789: tes spam');
  assert.equal(spam.langkah[0].tool, 'kirim_spam');
  assert.equal(spam.langkah[0].arg.jumlah, 5);
  assert.equal(spam.langkah[0].arg.pesan, 'tes spam');

  const bc = rencanakan('broadcast: info penting');
  assert.equal(bc.langkah[0].tool, 'broadcast');
  assert.equal(bc.langkah[0].arg.pesan, 'info penting');

  const jdw = rencanakan('jadwal 08:00 selamat pagi');
  assert.equal(jdw.langkah[0].tool, 'jadwal_broadcast');
  assert.equal(jdw.langkah[0].arg.aksi, 'tambah');
  assert.equal(jdw.langkah[0].arg.jam, '08:00');
  assert.equal(jdw.langkah[0].arg.pesan, 'selamat pagi');

  const perbaiki = rencanakan('tolong perbaiki error lalu jalankan tes');
  assert.deepEqual(perbaiki.langkah.map((l) => l.tool), ['perbaiki', 'jalankan_tes']);

  const file = rencanakan('baca file package.json');
  assert.equal(file.langkah[0].tool, 'baca_file');
  assert.equal(file.langkah[0].arg.file, 'package.json');

  const cari = rencanakan('cari fungsi diagnosa di kode');
  assert.equal(cari.langkah[0].tool, 'cari_kode');
  assert.equal(cari.langkah[0].arg.pola, 'diagnosa');

  const explicit = rencanakan('kirim_pesan target=628123456789 pesan="halo" jumlah=2');
  assert.equal(explicit.langkah[0].tool, 'kirim_pesan');
  assert.deepEqual(explicit.langkah[0].arg, { target: '628123456789', pesan: 'halo', jumlah: '2' });

  assert.equal(rencanakan('halo apa kabar').tidakDikenal, true);
  assert.equal(parseKeyValue('a=1 b="dua tiga"').b, 'dua tiga');
});

test('jarvis agent: kelola pengaturan grup lewat perintah bebas tanpa reload', async () => {
  const sock = sockPalsu();
  const ctx = { sock, jid: '123456@g.us', dariWA: false, log: () => {} };
  const r1 = await prosesAgen('aktifkan antilink dan antitoxic di grup ini', ctx);
  assert.equal(r1.ok, true);
  let g = getG('123456@g.us');
  assert.equal(g.anti_link, true);
  assert.equal(g.anti_toxic, true);

  const r2 = await prosesAgen('matikan antilink', ctx);
  assert.equal(r2.ok, true);
  g = getG('123456@g.us');
  assert.equal(g.anti_link, false);
  assert.equal(g.anti_toxic, true);

  const r3 = await prosesAgen('info grup', ctx);
  assert.match(r3.teks, /INFO GRUP/);
  assert.match(r3.teks, /Grup Uji/);
});

test('jarvis agent: guardrail owner, konfirmasi, dan aksi WA memakai sock', async () => {
  const sock = sockPalsu();
  const ctxGrup = { sock, jid: '123456@g.us', dariWA: true, owner: false, adminGrup: true };

  const ditolak = await jalankanTool('diagnosa', {}, ctxGrup);
  assert.equal(ditolak.ok, false);
  assert.match(ditolak.teks, /owner/i);

  const adminBoleh = await jalankanTool('atur_grup', { field: 'anti_spam', nilai: 'on' }, ctxGrup);
  assert.equal(adminBoleh.ok, true);
  assert.equal(getG('123456@g.us').anti_spam, true);

  const bukanAdmin = await jalankanTool('atur_grup', { field: 'anti_spam', nilai: 'off' }, { sock, jid: '123456@g.us', dariWA: true, owner: false, adminGrup: false });
  assert.equal(bukanAdmin.ok, false);

  // Konfirmasi: batal tidak menjalankan aksi, setuju menjalankan.
  let dipanggil = 0;
  const ctxKirim = {
    sock, jid: '628111@s.whatsapp.net', dariWA: false, log: () => {},
    konfirmasi: async () => false,
    kirimPesanAman: async () => { dipanggil++; return 1; }
  };
  const batal = await prosesAgen('kirim pesan ke 628123456789: halo', ctxKirim);
  assert.equal(batal.ok, false);
  assert.match(batal.teks, /Dibatalkan/);
  assert.equal(dipanggil, 0);

  const ctxSetuju = Object.assign({}, ctxKirim, { konfirmasi: async () => true });
  const jalan = await prosesAgen('kirim pesan ke 628123456789: halo', ctxSetuju);
  assert.equal(jalan.ok, true);
  assert.equal(dipanggil, 1);

  // Spam dibatasi maks 20 dan meneruskan opsi delay/anti-dobel ke kirimSpam.
  let opsiSpam = null;
  const ctxSpam = {
    sock, jid: '628111@s.whatsapp.net', dariWA: false, log: () => {},
    kirimSpam: async (_s, _t, _p, o) => { opsiSpam = o; return o.jumlah; }
  };
  const rSpam = await jalankanRencana(rencanakan('spam 99x ke 628123456789: tes'), ctxSpam, { dikonfirmasi: true });
  assert.equal(rSpam.ok, true);
  assert.equal(opsiSpam.jumlah, 20);
  assert.equal(opsiSpam.maxJumlah, 20);
  assert.ok(opsiSpam.delayMin >= 3);

  // Broadcast memakai fungsi broadcast (anti-dobel) lewat injeksi ctx.
  let bcDiterima = '';
  const ctxBc = { sock, dariWA: false, log: () => {}, kirimBroadcast: async (_s, pesan) => { bcDiterima = pesan; return { total: 2, sukses: 2, gagal: [] }; } };
  const rBc = await jalankanRencana(rencanakan('broadcast: info penting'), ctxBc, { dikonfirmasi: true });
  assert.equal(rBc.ok, true);
  assert.equal(bcDiterima, 'info penting');

  // Tindakan grup: kick butuh bot admin dan target dinormalisasi.
  const rKick = await jalankanRencana(rencanakan('kick 628222456789'), { sock, jid: '123456@g.us', dariWA: false, log: () => {} }, { dikonfirmasi: true });
  assert.equal(rKick.ok, true);
  assert.equal(sock.aksi.length, 1);
  assert.equal(sock.aksi[0].a, 'remove');
  assert.deepEqual(sock.aksi[0].targets, ['628222456789@s.whatsapp.net']);
});

test('jarvis agent: tool file aman (batas path, backup, rollback sintaks)', async () => {
  assert.equal(pathAman('../etc/passwd'), null);
  assert.equal(pathAman('node_modules/x.js'), null);

  const rBaca = await jalankanTool('baca_file', { file: 'package.json' }, { log: () => {} });
  assert.equal(rBaca.ok, true);
  assert.match(rBaca.teks, /wa-bot-terminal/);

  const rTolak = await jalankanTool('baca_file', { file: '../etc/passwd' }, { log: () => {} });
  assert.equal(rTolak.ok, false);

  const rootUji = fs.mkdtempSync(path.join(tmpDir, 'root-'));
  const fileUji = path.join(rootUji, 'contoh.js');
  fs.writeFileSync(fileUji, 'const a = 1;\nconsole.log(a);\n');
  const ctxFile = { rootDir: rootUji, log: () => {} };

  const rGanti = await jalankanTool('ganti_kode', { file: 'contoh.js', cari: 'const a = 1;', ganti: 'const a = 2;' }, Object.assign({ dikonfirmasi: true }, ctxFile));
  assert.equal(rGanti.ok, true);
  assert.match(fs.readFileSync(fileUji, 'utf8'), /const a = 2;/);
  const bakDir = path.join(rootUji, 'temp', 'backup-jarvis');
  assert.ok(fs.readdirSync(bakDir).some((f) => f.endsWith('.bak')), 'backup otomatis dibuat');

  const rRusak = await jalankanTool('ganti_kode', { file: 'contoh.js', cari: 'console.log(a);', ganti: 'console.log(;' }, Object.assign({ dikonfirmasi: true }, ctxFile));
  assert.equal(rRusak.ok, false, 'penggantian yang merusak sintaks harus ditolak');
  assert.match(fs.readFileSync(fileUji, 'utf8'), /console\.log\(a\);/);
});

test('jarvis dokter: diagnosa, perbaikan aman, cek sintaks, dan ringkasan tes', async () => {
  const rootD = fs.mkdtempSync(path.join(tmpDir, 'dokter-'));
  for (const mod of ['@whiskeysockets/baileys', 'qrcode', 'pino']) {
    const d = path.join(rootD, 'node_modules', ...mod.split('/'));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), '{}');
  }
  fs.writeFileSync(path.join(rootD, 'package.json'), JSON.stringify({ name: 'uji', version: '1.0.0' }));
  const envPath = path.join(rootD, '.env');
  fs.writeFileSync(envPath, 'OWNER_NUMBER=628123456789\n');
  fs.chmodSync(envPath, 0o644);
  const dirSesi = path.join(rootD, 'sesi');
  fs.mkdirSync(path.join(dirSesi, 'akun1'), { recursive: true });
  const creds = path.join(dirSesi, 'akun1', 'creds.json');
  fs.writeFileSync(creds, '{}');
  fs.chmodSync(creds, 0o644);
  const cfg = path.join(rootD, 'groups_config.json');
  fs.writeFileSync(cfg, '{rusak');

  const opsi = { rootDir: rootD, envPath, dirSesi, cfgPath: cfg, cekBiner: false };
  const hasil = await dokter.diagnosa(opsi);
  assert.equal(hasil.ok, false);
  const idError = hasil.temuan.filter((t) => t.level === 'error').map((t) => t.id);
  assert.ok(idError.includes('config'), 'config rusak terdeteksi');
  const idWarn = hasil.temuan.filter((t) => t.level === 'warn').map((t) => t.id);
  assert.ok(idWarn.includes('env'));
  assert.ok(idWarn.includes('sesi'));
  assert.ok(idWarn.includes('folder'));

  const per = await dokter.perbaiki(Object.assign({}, opsi, { hasil }));
  assert.ok(per.dilakukan.some((d) => /Config grup rusak/.test(d.pesan)));
  assert.deepEqual(JSON.parse(fs.readFileSync(cfg, 'utf8')), {});
  assert.ok(fs.readdirSync(rootD).some((f) => f.startsWith('groups_config.json.korup-')));
  assert.equal(fs.statSync(envPath).mode & 0o077, 0);
  assert.equal(fs.statSync(creds).mode & 0o077, 0);
  for (const f of ['temp', 'backup', 'hasil_video']) assert.ok(fs.existsSync(path.join(rootD, f)));

  const ulang = await dokter.diagnosa(opsi);
  assert.equal(ulang.ok, true);
  assert.equal(ulang.temuan.filter((t) => t.level !== 'ok' && t.id !== 'sesi' && t.id !== 'folder').length, 0);

  fs.writeFileSync(path.join(rootD, 'baik.js'), 'const x = 1;\n');
  fs.writeFileSync(path.join(rootD, 'rusak.js'), 'const x = ;\n');
  const sintaks = await dokter.cekSintaks({ rootDir: rootD });
  assert.equal(sintaks.ok, false);
  assert.ok(sintaks.gagal.some((g) => g.file === 'rusak.js'));
  assert.ok(!sintaks.gagal.some((g) => g.file === 'baik.js'));

  const tesOk = await dokter.jalankanTes({
    rootDir: rootD,
    jalankan: async () => ({ ok: true, kode: 0, stdout: 'ℹ tests 3\nℹ pass 3\nℹ fail 0\n', stderr: '' })
  });
  assert.equal(tesOk.ok, true);
  assert.match(tesOk.ringkasan, /tests 3/);
  assert.match(tesOk.ringkasan, /pass 3/);
});

test('jarvis WA: khusus owner/admin, konfirmasi YA/BATAL, dan balasan aman', async () => {
  const ownerLama = process.env.OWNER_NUMBER;
  process.env.OWNER_NUMBER = '628999';
  pendingKonfirmasi.clear();
  try {
    // Bukan owner di chat pribadi -> ditolak.
    const sock1 = sockPalsu();
    const rTolak = await prosesJarvis(sock1, pesan('.jarvis status bot', { jid: '628111@s.whatsapp.net' }), () => {});
    assert.equal(rTolak, true);
    assert.match(sock1.terkirim.at(-1).isi.text, /khusus owner/i);

    // Owner: perintah baca berjalan.
    const sock2 = sockPalsu();
    await prosesJarvis(sock2, pesan('.jarvis status bot', { jid: '628999@s.whatsapp.net' }), () => {});
    assert.match(sock2.terkirim.at(-1).isi.text, /STATUS BOT/);

    // Owner: aksi berisiko ditunda, lalu dieksekusi setelah balasan YA.
    const sock3 = sockPalsu();
    const ownerMsg = pesan('.jarvis ganti_kode file=package.json cari=TIDAK_ADA_XYZ ganti=abc', { jid: '628999@s.whatsapp.net' });
    await prosesJarvis(sock3, ownerMsg, () => {});
    assert.match(sock3.terkirim.at(-1).isi.text, /butuh konfirmasi/i);
    assert.ok(pendingKonfirmasi.has('628999@s.whatsapp.net'));

    const sebelum = fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8');
    await prosesJarvis(sock3, pesan('YA', { jid: '628999@s.whatsapp.net' }), () => {});
    assert.match(sock3.terkirim.at(-1).isi.text, /tidak ditemukan/i);
    assert.equal(pendingKonfirmasi.has('628999@s.whatsapp.net'), false);
    assert.equal(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'), sebelum, 'package.json tidak boleh berubah');

    // BATAL menghapus antrean tanpa menjalankan tool.
    await prosesJarvis(sock3, pesan('.jarvis ganti_kode file=package.json cari=TIDAK_ADA_XYZ ganti=abc', { jid: '628999@s.whatsapp.net' }), () => {});
    assert.ok(pendingKonfirmasi.has('628999@s.whatsapp.net'));
    await prosesJarvis(sock3, pesan('BATAL', { jid: '628999@s.whatsapp.net' }), () => {});
    assert.match(sock3.terkirim.at(-1).isi.text, /dibatalkan/i);
    assert.equal(pendingKonfirmasi.has('628999@s.whatsapp.net'), false);

    // Admin grup boleh atur grup, bukan diagnosa.
    const sock4 = sockPalsu();
    const adminMsg = pesan('.jarvis aktifkan antilink di grup ini', { jid: '123456@g.us', partisipan: '628222@s.whatsapp.net' });
    await prosesJarvis(sock4, adminMsg, () => {});
    assert.match(sock4.terkirim.at(-1).isi.text, /Pengaturan grup tersimpan/);
    assert.equal(getG('123456@g.us').anti_link, true);

    const rDiagnosa = await prosesJarvis(sock4, pesan('.jarvis diagnosa', { jid: '123456@g.us', partisipan: '628222@s.whatsapp.net' }), () => {});
    assert.equal(rDiagnosa, true);
    assert.match(sock4.terkirim.at(-1).isi.text, /khusus owner/i);
  } finally {
    pendingKonfirmasi.clear();
    if (ownerLama === undefined) delete process.env.OWNER_NUMBER;
    else process.env.OWNER_NUMBER = ownerLama;
  }
});
