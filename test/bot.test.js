const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.WA_GROUPS_CONFIG = path.join(os.tmpdir(), 'wa-bot-test-groups-' + process.pid + '.json');
try { fs.unlinkSync(process.env.WA_GROUPS_CONFIG); } catch (_) {}

const { normalisasiNomor, jidDariTarget, spinTeks, logLibsignalRutin, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin } = require('../util');
const { kirimPesanAman } = require('../opsi1_pesan');
const { hitungMatematika, konversiSatuan, encodeBase64, decodeBase64, getFakta, prosesJarvis } = require('../opsi4_jarvis');
const { loadG, getG, updG, ambilMetadataGrup, invalidasiMetadataGrup, prosesGrup, prosesMenuPrivat, teksMenuWA, botAdalahAdmin, labelStatusAksiPeserta, kodeInviteDariTeks } = require('../opsi3_grup');
const { kirimSpam, prosesSpam, adaSpamAktif } = require('../opsi5_spam');
const { mediaDariPesan, teksPesan, perintahStiker, webpDariFoto, webpDanAudioDariVideo, prosesStiker, cekDurasiAnimasi, durasiDariBuffer } = require('../opsi2_stiker');
const { execFileSync, spawnSync } = require('node:child_process');
const { uraiDaftarPerangkat, serialValid, namaPaketValid, cekAdb } = require('../opsi9_adb');
const { uraiLrc, uraiSrt, uraiLirik, bagiWaktuRata, normalisasiBarisWaktu, kodekanBaris, escapeDrawtext, slugJudul, namaKode, bangunFilter, buatVideoLirik, prosesVideoLirik, perintahVideoLirik, audioDariPesan, sumberMediaDariPesan, pendingVideoLirik, durasiAudioFile, cekWhisper } = require('../opsi10_video');
const { Readable } = require('node:stream');

function sockPalsu(extra = {}) {
  const sent = [];
  return {
    sent,
    sendPresenceUpdate: async () => {},
    sendMessage: async (jid, payload, opts) => {
      sent.push({ jid, payload, opts });
      return { key: { id: 'KEY1', remoteJid: jid } };
    },
    groupMetadata: async () => ({
      subject: 'Grup Uji',
      participants: [
        { id: '628111@s.whatsapp.net', admin: 'admin' },
        { id: '628222@s.whatsapp.net' }
      ]
    }),
    ...extra
  };
}

test('normalisasi nomor Indonesia & validasi JID', () => {
  assert.equal(normalisasiNomor('0812-3456-789'), '628123456789');
  assert.equal(normalisasiNomor('+62 812 3456 789'), '628123456789');
  assert.equal(normalisasiNomor('8123456789'), '628123456789');
  assert.equal(jidDariTarget('628123456789'), '628123456789@s.whatsapp.net');
  assert.equal(jidDariTarget('120363@g.us'), '120363@g.us');
  assert.equal(jidDariTarget('123'), null);
  assert.equal(jidDariTarget(''), null);
});

test('spinTeks memilih salah satu opsi', () => {
  assert.equal(spinTeks('{halo} dunia'), 'halo dunia');
  for (let i = 0; i < 20; i++) assert.ok(['halo', 'hai', 'hei'].includes(spinTeks('{halo|hai|hei}')));
});

test('filter log libsignal: baris rutin disaring, baris lain lolos', () => {
  assert.ok(logLibsignalRutin('Closing session'));
  assert.ok(logLibsignalRutin('Opening session'));
  assert.ok(logLibsignalRutin('Session already closed'));
  assert.ok(logLibsignalRutin('Closing open session in favor of incoming prekey bundle'));
  assert.ok(!logLibsignalRutin('Koneksi terputus, menyambung ulang'));
  assert.ok(!logLibsignalRutin('Closing sessionXYZ'));
  assert.ok(!logLibsignalRutin(''));
  assert.ok(!logLibsignalRutin(null));
});

test('daftar & hapus akun sesi: hanya folder, traversal & bukan-folder ditolak', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-akun-'));
  try {
    fs.mkdirSync(path.join(root, 'akun_b'));
    fs.mkdirSync(path.join(root, 'akun_a'));
    fs.writeFileSync(path.join(root, 'akun_a', 'creds.json'), '{}');
    fs.writeFileSync(path.join(root, 'file.txt'), 'bukan akun');

    assert.deepEqual(daftarAkunSesi(root), ['akun_a', 'akun_b']);
    assert.deepEqual(daftarAkunSesi(path.join(root, 'tidak-ada')), []);

    assert.equal(hapusAkunSesi(root, 'akun_a'), true);
    assert.ok(!fs.existsSync(path.join(root, 'akun_a')));
    assert.deepEqual(daftarAkunSesi(root), ['akun_b']);

    assert.throws(() => hapusAkunSesi(root, '../luar'), /tidak valid/);
    assert.throws(() => hapusAkunSesi(root, 'akun_b/creds'), /tidak valid/);
    assert.throws(() => hapusAkunSesi(root, ''), /tidak valid/);
    assert.throws(() => hapusAkunSesi(root, '..'), /tidak valid/);
    assert.throws(() => hapusAkunSesi(root, 'tidak_ada'), /tidak ditemukan/);
    assert.throws(() => hapusAkunSesi(root, 'file.txt'), /bukan folder/);
    assert.ok(fs.existsSync(path.join(root, 'file.txt')), 'file bukan folder tidak boleh terhapus');
    assert.ok(fs.existsSync(path.join(root, 'akun_b')), 'akun lain tidak boleh ikut terhapus');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('sesiSudahLogin: creds.me tersimpan = sudah login walau registered=false', () => {
  // Kasus nyata Baileys 7: tautan selesai & tersimpan di disk, registered tetap false.
  assert.equal(sesiSudahLogin({ registered: false, me: { id: '628123456789@s.whatsapp.net', name: 'HSN' }, account: { details: 'x' } }), true);
  assert.equal(sesiSudahLogin({ registered: true }), true);
  assert.equal(sesiSudahLogin({ me: { id: '628123456789@s.whatsapp.net', name: 'HSN' } }), true);
  // Pairing code baru diminta, belum ditautkan (me.name '~' placeholder Baileys) -> belum login.
  assert.equal(sesiSudahLogin({ registered: false, me: { id: '628123456789@s.whatsapp.net', name: '~' } }), false);
  assert.equal(sesiSudahLogin({ registered: false }), false);
  assert.equal(sesiSudahLogin({ me: {} }), false);
  assert.equal(sesiSudahLogin({}), false);
  assert.equal(sesiSudahLogin(null), false);
  assert.equal(sesiSudahLogin(undefined), false);
});

test('kalkulator aman: aritmetika, fungsi, dan input berbahaya ditolak', () => {
  assert.match(hitungMatematika('25 * 4 + 10'), /= \*110\*/);
  assert.match(hitungMatematika('(2 + 3) * 4'), /= \*20\*/);
  assert.match(hitungMatematika('2**3**2'), /= \*512\*/);
  assert.match(hitungMatematika('sqrt(16) + abs(-2)'), /= \*6\*/);
  assert.match(hitungMatematika('1,5 * 2'), /= \*3\*/);
  assert.match(hitungMatematika('10 / 0'), /tidak valid/);
  assert.match(hitungMatematika('process.exit()'), /tidak valid/);
  assert.match(hitungMatematika('1; globalThis'), /tidak valid/);
  assert.match(hitungMatematika(''), /terlalu panjang|Contoh/);
});

test('konversi satuan & suhu', () => {
  assert.match(konversiSatuan('10 km m'), /10\.000 m/);
  assert.match(konversiSatuan('100 c f'), /212 f/);
  assert.match(konversiSatuan('0 c k'), /273,15 k/);
  assert.match(konversiSatuan('1 jam detik'), /3\.600 detik/);
  assert.match(konversiSatuan('2 kg g'), /2\.000 g/);
  assert.match(konversiSatuan('10 km kg'), /tidak dikenal/);
  assert.match(konversiSatuan('halo'), /Format salah/);
});

test('base64 roundtrip & fakta', () => {
  assert.equal(encodeBase64('halo dunia'), '🔐 *Base64:* aGFsbyBkdW5pYQ==');
  assert.equal(decodeBase64('aGFsbyBkdW5pYQ=='), '🔓 *Hasil decode:* halo dunia');
  assert.match(decodeBase64('!!! bukan base64 !!!'), /Bukan Base64 yang valid/);
  assert.ok(getFakta().length > 10);
});

test('kirimPesanAman: terkirim, spin, retry sekali, nomor invalid ditolak', async () => {
  const sock = sockPalsu();
  const terkirim = await kirimPesanAman(sock, '08123456789', '{halo} dunia', 3, () => {}, { tanpaDelay: true });
  assert.equal(terkirim, 3);
  assert.equal(sock.sent.length, 3);
  assert.equal(sock.sent[0].jid, '628123456789@s.whatsapp.net');
  assert.equal(sock.sent[0].payload.text, 'halo dunia');

  assert.equal(await kirimPesanAman(sockPalsu(), '123', 'halo', 1, () => {}, { tanpaDelay: true }), 0);

  let percobaan = 0;
  const sockRetry = sockPalsu({
    sendMessage: async () => { percobaan++; if (percobaan === 1) throw new Error('gagal sesaat'); return {}; }
  });
  assert.equal(await kirimPesanAman(sockRetry, '628123456789', 'halo', 1, () => {}, { tanpaDelay: true }), 1);
  assert.equal(percobaan, 2);
});

test('config grup: default OFF, tersimpan, dan file korup dicadangkan', () => {
  const g = getG('123@g.us', 'Grup Uji');
  assert.equal(g.is_allowed, true);
  assert.equal(g.anti_link, false);
  updG('123@g.us', { anti_link: true });
  assert.equal(loadG()['123@g.us'].anti_link, true);
  assert.ok(JSON.parse(fs.readFileSync(process.env.WA_GROUPS_CONFIG, 'utf8'))['123@g.us']);

  fs.writeFileSync(process.env.WA_GROUPS_CONFIG, '{rusak');
  const masaDepan = new Date(Date.now() + 5000);
  fs.utimesSync(process.env.WA_GROUPS_CONFIG, masaDepan, masaDepan);
  assert.deepEqual(loadG(), {});
  const cadangan = fs.readdirSync(path.dirname(process.env.WA_GROUPS_CONFIG))
    .filter((f) => f.startsWith(path.basename(process.env.WA_GROUPS_CONFIG) + '.korup-'));
  assert.ok(cadangan.length >= 1, 'file .bak korup harus dibuat');
});

test('cache metadata grup memanggil jaringan hanya sekali (dalam TTL)', async () => {
  let panggilan = 0;
  const sock = sockPalsu({
    groupMetadata: async () => { panggilan++; return { subject: 'Grup Uji', participants: [] }; }
  });
  await ambilMetadataGrup(sock, '999@g.us');
  await ambilMetadataGrup(sock, '999@g.us');
  assert.equal(panggilan, 1);
  invalidasiMetadataGrup('999@g.us');
  await ambilMetadataGrup(sock, '999@g.us');
  assert.equal(panggilan, 2);
});

test('perintah Jarvis di chat: !base64, !konversi, !fakta', async () => {
  const sock = sockPalsu();
  const buatMsg = (conversation) => ({ key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation } });
  assert.equal(await prosesJarvis(sock, buatMsg('!base64 halo')), true);
  assert.match(sock.sent.at(-1).payload.text, /aGFsbw==/);
  assert.equal(await prosesJarvis(sock, buatMsg('!konversi 10 km m')), true);
  assert.match(sock.sent.at(-1).payload.text, /10\.000 m/);
  assert.equal(await prosesJarvis(sock, buatMsg('!fakta')), true);
  assert.match(sock.sent.at(-1).payload.text, /Fakta Acak/);
  assert.equal(await prosesJarvis(sock, buatMsg('halo biasa')), false);
});

test('spam bisa dihentikan di tengah jalan dengan .stopspam', async () => {
  const sock = sockPalsu();
  const grup = '120363@g.us';
  const pengirim = '628111@s.whatsapp.net';
  const msgSpam = {
    key: { remoteJid: grup, participant: pengirim },
    message: { conversation: '.spam 25 pesan uji anti macet' }
  };
  const jalan = prosesSpam(sock, msgSpam, () => {});
  const tenggat = Date.now() + 3000;
  while (!adaSpamAktif() && Date.now() < tenggat) await new Promise((r) => setTimeout(r, 50));
  assert.ok(adaSpamAktif(), 'spam harus aktif sebelum dihentikan');

  const msgStop = { key: { remoteJid: grup, participant: pengirim }, message: { conversation: '.stopspam' } };
  assert.equal(await prosesSpam(sock, msgStop, () => {}), true);
  let timerTimeout;
  const terkirim = await Promise.race([
    jalan,
    new Promise((_, rej) => { timerTimeout = setTimeout(() => rej(new Error('spam tidak berhenti')), 5000); })
  ]).finally(() => clearTimeout(timerTimeout));
  assert.ok(terkirim < 25, 'spam berhenti sebelum 25x, terkirim=' + terkirim);
  assert.ok(sock.sent.some((s) => /dihentikan/.test(s.payload.text || '')));
});

test('ADB: parser daftar perangkat & validasi serial/paket', async () => {
  const contoh = [
    'List of devices attached',
    'RZCT1234567 device usb:1-1 product:pastadioks model:SM_A325F device:a32x transport_id:1',
    'emulator-5554 device product:sdk_gphone model:sdk_gphone_x86 device:generic_x86',
    '192.168.1.50:5555 unauthorized transport_id:3',
    ''
  ].join('\n');
  const daftar = uraiDaftarPerangkat(contoh);
  assert.equal(daftar.length, 3);
  assert.deepEqual(daftar[0], {
    serial: 'RZCT1234567', state: 'device', model: 'SM A325F', product: 'pastadioks'
  });
  assert.equal(daftar[2].state, 'unauthorized');
  assert.deepEqual(uraiDaftarPerangkat(''), []);
  assert.ok(serialValid('192.168.1.50:5555'));
  assert.ok(!serialValid('abc; rm -rf /'));
  assert.ok(namaPaketValid('com.example.app'));
  assert.ok(!namaPaketValid('bukan paket!'));
  assert.equal(typeof (await cekAdb()).ada, 'boolean');
});

test('kirimSpam menghormati AbortSignal eksternal', async () => {
  const sock = sockPalsu();
  const ctrl = new AbortController();
  const mulai = Date.now();
  const jalan = kirimSpam(sock, '628123456789', ['hai'], { jumlah: 5, signal: ctrl.signal, log: () => {} });
  setTimeout(() => ctrl.abort(), 60);
  assert.equal(await jalan, 0);
  assert.ok(Date.now() - mulai < 1500, 'abort harus memotong delay, bukan menunggu');
});

test('stiker: alias perintah & batas kata (tidak menangkap !surprise)', () => {
  assert.deepEqual(perintahStiker('!s'), { jenis: 'foto', perintah: 's' });
  assert.deepEqual(perintahStiker('.sticker'), { jenis: 'foto', perintah: 'sticker' });
  assert.deepEqual(perintahStiker('!stiker foto ini'), { jenis: 'foto', perintah: 'stiker' });
  assert.deepEqual(perintahStiker('.a'), { jenis: 'video', perintah: 'a' });
  assert.deepEqual(perintahStiker('!sa'), { jenis: 'video', perintah: 'sa' });
  assert.equal(perintahStiker('!surprise'), null);
  assert.equal(perintahStiker('halo !s'), null);
});

test('stiker: media langsung didahulukan, lalu quoted/ViewOnce/ephemeral', () => {
  // Foto baru ber-caption !s tidak tertimpa kutipan teks.
  const langsung = mediaDariPesan({
    imageMessage: { caption: '!s', mimetype: 'image/jpeg' },
    extendedTextMessage: { text: '!s', contextInfo: { quotedMessage: { conversation: 'halo' } } }
  });
  assert.equal(langsung?.jenis, 'image');

  // Balas !s ke foto.
  const balas = mediaDariPesan({
    extendedTextMessage: { text: '!s', contextInfo: { quotedMessage: { imageMessage: { mimetype: 'image/png' } } } }
  });
  assert.equal(balas?.jenis, 'image');

  // Balas ke pesan ViewOnce video.
  const vo = mediaDariPesan({
    extendedTextMessage: { text: '!a', contextInfo: { quotedMessage: { viewOnceMessageV2: { message: { videoMessage: { seconds: 3 } } } } } }
  });
  assert.equal(vo?.jenis, 'video');

  // Pesan ephemeral langsung.
  const eph = mediaDariPesan({ ephemeralMessage: { message: { imageMessage: { caption: '!s', mimetype: 'image/jpeg' } } } });
  assert.equal(eph?.jenis, 'image');
  assert.equal(teksPesan({ ephemeralMessage: { message: { imageMessage: { caption: '!s' } } } }), '!s');

  // Dokumen video & GIF.
  assert.equal(mediaDariPesan({ documentMessage: { mimetype: 'video/mp4' } })?.jenis, 'video');
  assert.equal(mediaDariPesan({ documentMessage: { mimetype: 'image/gif' } })?.animasi, true);
});

const ffmpegAda = spawnSync('ffmpeg', ['-version'], { timeout: 10000 }).status === 0;

test('stiker: foto jadi webp 512 (ffmpeg asli)', { skip: !ffmpegAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-stiker-'));
  try {
    const png = path.join(dir, 'in.png');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=800x400:d=1', '-frames:v', '1', png]);
    const webp = await webpDariFoto(fs.readFileSync(png), '.png');
    assert.ok(webp.length > 0);
    assert.equal(webp.toString('ascii', 0, 4), 'RIFF');
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stiker: video TANPA audio tetap jadi stiker (regresi bug !a)', { skip: !ffmpegAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-stiker-'));
  try {
    const mp4 = path.join(dir, 'silent.mp4');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x480:d=2:r=15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mp4]);
    const hasil = await webpDanAudioDariVideo(fs.readFileSync(mp4), '.mp4');
    assert.equal(hasil.webp.toString('ascii', 0, 4), 'RIFF');
    assert.equal(hasil.ogg, null, 'video bisu tidak boleh punya voice note');
    assert.equal(hasil.adaAudio, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stiker: video dengan audio menghasilkan voice note ogg', { skip: !ffmpegAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-stiker-'));
  try {
    const mp4 = path.join(dir, 'audio.mp4');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x480:d=2:r=15', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4]);
    const hasil = await webpDanAudioDariVideo(fs.readFileSync(mp4), '.mp4');
    assert.equal(hasil.webp.toString('ascii', 0, 4), 'RIFF');
    assert.ok(hasil.ogg?.length > 0, 'ogg voice note harus ada');
    assert.equal(hasil.ogg.toString('ascii', 0, 4), 'OggS');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stiker: batas durasi animasi minimal 5 dtk, maksimal 1 menit', () => {
  assert.equal(cekDurasiAnimasi(3), 'pendek');
  assert.equal(cekDurasiAnimasi(4), 'pendek');
  assert.equal(cekDurasiAnimasi(5), null);
  assert.equal(cekDurasiAnimasi(30), null);
  assert.equal(cekDurasiAnimasi(60), null);
  assert.equal(cekDurasiAnimasi(61), 'panjang');
  assert.equal(cekDurasiAnimasi(90), 'panjang');
  assert.equal(cekDurasiAnimasi(0), null, 'durasi tak diketahui tidak ditolak di lapis metadata');
  assert.equal(cekDurasiAnimasi(null), null);
});

test('stiker: prosesStiker menolak video <5 dtk dan >1 menit dari metadata WA', async () => {
  const buatMsg = (seconds) => ({
    key: { remoteJid: '628123@s.whatsapp.net' },
    message: { videoMessage: { caption: '!a', seconds, fileLength: 2048, mimetype: 'video/mp4' } }
  });

  const sockPendek = sockPalsu();
  assert.equal(await prosesStiker(sockPendek, buatMsg(3), () => {}), true);
  assert.match(sockPendek.sent.at(-1).payload.text, /minimal 5 detik/);

  const sockPanjang = sockPalsu();
  assert.equal(await prosesStiker(sockPanjang, buatMsg(90), () => {}), true);
  assert.match(sockPanjang.sent.at(-1).payload.text, /1 menit/);
});

test('stiker: durasiDariBuffer membaca durasi asli via ffprobe', { skip: !ffmpegAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-stiker-'));
  try {
    const pendek = path.join(dir, '3dtk.mp4');
    const sedang = path.join(dir, '6dtk.mp4');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=3:r=15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', pendek]);
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=6:r=15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', sedang]);
    const d3 = await durasiDariBuffer(fs.readFileSync(pendek), '.mp4');
    const d6 = await durasiDariBuffer(fs.readFileSync(sedang), '.mp4');
    assert.ok(d3 >= 2.5 && d3 < 3.5, 'durasi 3 dtk terbaca: ' + d3);
    assert.equal(cekDurasiAnimasi(d3), 'pendek');
    assert.ok(d6 >= 5.5 && d6 < 6.5, 'durasi 6 dtk terbaca: ' + d6);
    assert.equal(cekDurasiAnimasi(d6), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// --- Manajemen grup ala whatsapp-web.js (GroupChat/Client) ------------------
const JID_GRUP_UJI = '120363@g.us';
function sockGrupWA(extra = {}) {
  const sent = [];
  const calls = {};
  return {
    sent,
    calls,
    user: { id: '628999@s.whatsapp.net' },
    sendMessage: async (jid, payload, opts) => { sent.push({ jid, payload, opts }); return { key: { id: 'K1', remoteJid: jid } }; },
    groupMetadata: async () => ({
      id: JID_GRUP_UJI, subject: 'Grup Uji', creation: 1700000000, desc: 'Deskripsi uji grup',
      owner: '628100@s.whatsapp.net', announce: false, restrict: true, memberAddMode: false, joinApprovalMode: true,
      participants: [
        { id: '628111@s.whatsapp.net', admin: 'admin' },
        { id: '628222@s.whatsapp.net' },
        { id: '628333@s.whatsapp.net' },
        { id: '628999@s.whatsapp.net', admin: 'admin' }
      ]
    }),
    groupParticipantsUpdate: async (jid, targets, aksi) => { calls.aksi = { jid, targets, aksi }; return targets.map((t) => ({ jid: t, status: '200' })); },
    groupSettingUpdate: async (jid, setting) => { calls.setting = { jid, setting }; },
    groupMemberAddMode: async (jid, mode) => { calls.addMode = { jid, mode }; },
    groupInviteCode: async (jid) => { calls.inviteJid = jid; return 'KodeBaru123'; },
    groupRevokeInvite: async () => 'KodeReset456',
    groupCreate: async (subject, participants) => { calls.create = { subject, participants }; return { id: '120999@g.us', subject, participants: participants.map((p) => ({ id: p })) }; },
    groupAcceptInvite: async (code) => { calls.acceptCode = code; return '120777@g.us'; },
    groupFetchAllParticipating: async () => ({
      [JID_GRUP_UJI]: { id: JID_GRUP_UJI, subject: 'Grup Uji', participants: [{}, {}, {}] },
      '120999@g.us': { id: '120999@g.us', subject: 'Grup Kedua', participants: [{}] }
    }),
    updateProfilePicture: async (jid, buf) => { calls.setPic = { jid, len: buf.length }; },
    removeProfilePicture: async (jid) => { calls.delPic = jid; },
    profilePictureUrl: async () => 'https://example.com/foto-grup.jpg',
    groupRequestParticipantsList: async () => [{ jid: '628444@s.whatsapp.net' }],
    groupRequestParticipantsUpdate: async (jid, targets, aksi) => { calls.request = { jid, targets, aksi }; return targets.map((t) => ({ jid: t, status: '200' })); },
    ...extra
  };
}

let nomorMsgGrup = 0;
async function jalankanGrup(sock, teks, mentionedJid = []) {
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msg = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628111@s.whatsapp.net', id: 'GRUP' + (++nomorMsgGrup) },
    message: {
      extendedTextMessage: {
        text: teks,
        contextInfo: { mentionedJid }
      }
    }
  };
  const hasil = await prosesGrup(sock, msg, () => {});
  return { hasil, terakhir: sock.sent.at(-1) };
}

test('grup ala wwebjs: label status peserta & kode invite', () => {
  assert.match(labelStatusAksiPeserta('200'), /berhasil/);
  assert.match(labelStatusAksiPeserta(403), /undangan privat/);
  assert.match(labelStatusAksiPeserta('404'), /tidak terdaftar/);
  assert.match(labelStatusAksiPeserta('409'), /sudah menjadi anggota/);
  assert.equal(kodeInviteDariTeks('https://chat.whatsapp.com/KodeAbC123'), 'KodeAbC123');
  assert.equal(kodeInviteDariTeks('KodePolos123456'), 'KodePolos123456');
  assert.equal(kodeInviteDariTeks('halo'), null);
});

test('grup ala wwebjs: kick/promote banyak target dalam satu panggilan', async () => {
  const sock = sockGrupWA();
  const targets = ['628222@s.whatsapp.net', '628333@s.whatsapp.net'];
  const { hasil, terakhir } = await jalankanGrup(sock, '.kick @628222 @628333 dikeluarkan', targets);
  assert.equal(hasil, true);
  assert.deepEqual(sock.calls.aksi, { jid: JID_GRUP_UJI, targets, aksi: 'remove' });
  assert.match(terakhir.payload.text, /\(2\/2 berhasil\)/);

  const sockPromote = sockGrupWA({
    groupParticipantsUpdate: async (jid, tg, aksi) => {
      sockPromote.calls.aksi = { jid, targets: tg, aksi };
      return tg.map((t, i) => ({ jid: t, status: i === 0 ? '200' : '409' }));
    }
  });
  const r2 = await jalankanGrup(sockPromote, '.promote @628222 @628333', targets);
  assert.equal(sockPromote.calls.aksi.aksi, 'promote');
  assert.match(r2.terakhir.payload.text, /\(1\/2 berhasil\)/);
  assert.match(r2.terakhir.payload.text, /sudah menjadi anggota/);
});

test('grup ala wwebjs: add banyak nomor & format tidak valid', async () => {
  const sock = sockGrupWA();
  const { terakhir } = await jalankanGrup(sock, '.add 628123456789,628123456790');
  assert.deepEqual(sock.calls.aksi.targets, ['628123456789@s.whatsapp.net', '628123456790@s.whatsapp.net']);
  assert.match(terakhir.payload.text, /Tambah anggota \(2\/2 berhasil\)/);

  const sockBuruk = sockGrupWA();
  const rBuruk = await jalankanGrup(sockBuruk, '.add abc');
  assert.equal(sockBuruk.calls.aksi, undefined);
  assert.match(rBuruk.terakhir.payload.text, /tidak valid/);
});

test('grup ala wwebjs: trio pengaturan WA (setMessages/Info/AddMembersAdminsOnly)', async () => {
  const sock = sockGrupWA();
  await jalankanGrup(sock, '.setinfoadmin on');
  assert.deepEqual(sock.calls.setting, { jid: JID_GRUP_UJI, setting: 'locked' });

  await jalankanGrup(sock, '.setinfoadmin off');
  assert.deepEqual(sock.calls.setting, { jid: JID_GRUP_UJI, setting: 'unlocked' });

  await jalankanGrup(sock, '.setaddadmin on');
  assert.deepEqual(sock.calls.addMode, { jid: JID_GRUP_UJI, mode: 'admin_add' });

  await jalankanGrup(sock, '.setaddadmin off');
  assert.deepEqual(sock.calls.addMode, { jid: JID_GRUP_UJI, mode: 'all_member_add' });

  await jalankanGrup(sock, '.setmsgadmin on');
  assert.deepEqual(sock.calls.setting, { jid: JID_GRUP_UJI, setting: 'announcement' });

  const rFormat = await jalankanGrup(sock, '.setinfoadmin');
  assert.match(rFormat.terakhir.payload.text, /setinfoadmin on/);
});

test('grup ala wwebjs: foto grup (get/setPicture/deletePicture)', async () => {
  const sock = sockGrupWA();
  const rPic = await jalankanGrup(sock, '.gcpic');
  assert.equal(rPic.terakhir.payload.image.url, 'https://example.com/foto-grup.jpg');

  await jalankanGrup(sock, '.delgcpic');
  assert.equal(sock.calls.delPic, JID_GRUP_UJI);

  const rTanpaFoto = await jalankanGrup(sock, '.setgcpic');
  assert.equal(sock.calls.setPic, undefined);
  assert.match(rTanpaFoto.terakhir.payload.text, /Balas sebuah foto/);
});

test('grup ala wwebjs: resetlink menampilkan link baru, infogrup lengkap', async () => {
  const sock = sockGrupWA();
  const rReset = await jalankanGrup(sock, '.resetlink');
  assert.match(rReset.terakhir.payload.text, /chat\.whatsapp\.com\/KodeReset456/);

  const rInfo = await jalankanGrup(sock, '.infogrup');
  assert.match(rInfo.terakhir.payload.text, /Deskripsi uji grup/);
  assert.match(rInfo.terakhir.payload.text, /Info Grup \(WA\): admin saja/);
  assert.match(rInfo.terakhir.payload.text, /Tambah Anggota: admin saja/);
  assert.match(rInfo.terakhir.payload.text, /Persetujuan Gabung: ON/);
  assert.match(rInfo.terakhir.payload.text, /Jumlah Admin\s+: 2/);
});

test('grup ala wwebjs: creategroup, joingroup, listgroups', async () => {
  const sock = sockGrupWA();
  const rBuat = await jalankanGrup(sock, '.creategroup Grup Baru | 628123456789,628123456790');
  assert.deepEqual(sock.calls.create, { subject: 'Grup Baru', participants: ['628123456789@s.whatsapp.net', '628123456790@s.whatsapp.net'] });
  assert.match(rBuat.terakhir.payload.text, /chat\.whatsapp\.com\/KodeBaru123/);
  assert.ok(sock.sent.some((s) => s.jid === '120999@g.us'), 'bot menyapa grup baru');

  const rFormatBuat = await jalankanGrup(sock, '.creategroup Cuma Nama');
  assert.match(rFormatBuat.terakhir.payload.text, /Format:/);

  const rGabung = await jalankanGrup(sock, '.joingroup https://chat.whatsapp.com/KodeJest123');
  assert.equal(sock.calls.acceptCode, 'KodeJest123');
  assert.match(rGabung.terakhir.payload.text, /berhasil bergabung/);

  const rDaftar = await jalankanGrup(sock, '.listgroups');
  assert.match(rDaftar.terakhir.payload.text, /Daftar grup bot \(2 grup\)/);
  assert.match(rDaftar.terakhir.payload.text, /Grup Kedua/);
});

test('grup ala wwebjs: requests & approverequest semua pending', async () => {
  const sock = sockGrupWA();
  const rList = await jalankanGrup(sock, '.requests');
  assert.match(rList.terakhir.payload.text, /@628444/);

  const rApp = await jalankanGrup(sock, '.approverequest semua');
  assert.deepEqual(sock.calls.request, { jid: JID_GRUP_UJI, targets: ['628444@s.whatsapp.net'], aksi: 'approve' });
  assert.match(rApp.terakhir.payload.text, /1 permintaan gabung disetujui/);
});

// --- Gate: manajemen grup hanya bila bot sudah jadi admin di grup itu ----------
function sockBotBukanAdmin() {
  return sockGrupWA({
    groupMetadata: async () => ({
      id: JID_GRUP_UJI, subject: 'Grup Uji', creation: 1700000000,
      participants: [
        { id: '628111@s.whatsapp.net', admin: 'admin' },
        { id: '628222@s.whatsapp.net' },
        { id: '628999@s.whatsapp.net' }
      ]
    })
  });
}

test('botAdalahAdmin: admin/superadmin/member/LID/suffix device/tak diketahui', () => {
  const meta = (participants) => ({ participants });
  const sock = { user: { id: '628999@s.whatsapp.net', lid: '111222@lid' } };
  assert.equal(botAdalahAdmin(meta([{ id: '628999@s.whatsapp.net', admin: 'admin' }]), sock), true);
  assert.equal(botAdalahAdmin(meta([{ id: '628999@s.whatsapp.net', admin: 'superadmin' }]), sock), true);
  assert.equal(botAdalahAdmin(meta([{ id: '628999@s.whatsapp.net' }]), sock), false);
  assert.equal(botAdalahAdmin(meta([{ id: '628111@s.whatsapp.net', admin: 'admin' }]), sock), null);
  assert.equal(botAdalahAdmin(meta([{ lid: '111222@lid', phoneNumber: '628999@s.whatsapp.net', admin: 'admin' }]), sock), true);
  assert.equal(botAdalahAdmin(meta([{ id: '628999@s.whatsapp.net', admin: 'admin' }]), { user: { id: '628999:4@s.whatsapp.net' } }), true);
  assert.equal(botAdalahAdmin(null, sock), null);
  assert.equal(botAdalahAdmin(meta([{ id: '628999@s.whatsapp.net', admin: 'admin' }]), {}), null);
});

test('grup: bot admin -> moderasi anti-link tetap jalan (warn naik)', async () => {
  updG(JID_GRUP_UJI, { is_allowed: true, anti_link: true, kick_link: false, warnings: {} });
  const sock = sockGrupWA();
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msg = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net', id: 'BOTADM1' },
    message: { conversation: 'cek https://example.com/x' }
  };
  assert.equal(await prosesGrup(sock, msg, () => {}), true);
  assert.ok(sock.sent.some((s) => /WARN \(1\/3\)/.test(s.payload.text || '')), 'pesan WARN terkirim');
  assert.equal(loadG()[JID_GRUP_UJI].warnings['628222@s.whatsapp.net'], 1);
});

test('grup: bot BUKAN admin -> moderasi mati, panel & perintah manajemen ditolak, tool lain lolos', async () => {
  updG(JID_GRUP_UJI, { is_allowed: true, anti_link: true, kick_link: false, warnings: {}, max_warns: 3 });
  const sock = sockBotBukanAdmin();

  // Moderasi: link dari anggota biasa tidak dihapus, tidak kena warn, handler lain boleh lanjut (false).
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msgLink = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net', id: 'BOTNONADM1' },
    message: { conversation: 'cek https://chat.whatsapp.com/abc' }
  };
  assert.equal(await prosesGrup(sock, msgLink, () => {}), false);
  assert.equal(sock.sent.length, 0);
  assert.deepEqual(loadG()[JID_GRUP_UJI].warnings, {});

  // Panel dari admin grup: ditolak + setting tidak berubah.
  const rPanel = await jalankanGrup(sock, '.penel antilink off');
  assert.equal(rPanel.hasil, true);
  assert.match(rPanel.terakhir.payload.text, /Bot belum menjadi admin/);
  assert.equal(loadG()[JID_GRUP_UJI].anti_link, true);

  // Perintah manajemen dari admin grup: ditolak dengan pesan yang sama.
  const rKelola = await jalankanGrup(sock, '.setwarn 5');
  assert.match(rKelola.terakhir.payload.text, /Bot belum menjadi admin/);
  assert.equal(loadG()[JID_GRUP_UJI].max_warns, 3);

  // Perintah non-manajemen (Jarvis/stiker) tidak ditangkap prosesGrup.
  const rTool = await jalankanGrup(sock, '!ping');
  assert.equal(rTool.hasil, false);
});

// --- Opsi 10: Video Lirik Otomatis (OLED Code) -------------------------------
test('video lirik: uraiLrc (meta dilewati, multi-stamp, urut, end berantai)', () => {
  const hasil = uraiLrc('[ti:Judul Lagu]\n[00:05.50] kedua\n[00:01.00][00:10.5] pertama berulang\nbukan lirik\n[01:02.345] ketiga');
  assert.deepEqual(hasil.map((h) => h.start), [1, 5.5, 10.5, 62.345]);
  assert.deepEqual(hasil.map((h) => h.teks), ['pertama berulang', 'kedua', 'pertama berulang', 'ketiga']);
  assert.deepEqual(hasil.map((h) => h.end), [5.5, 10.5, 62.345, null]);
  assert.deepEqual(uraiLrc('teks polos tanpa stamp'), []);
});

test('video lirik: uraiSrt membuang tag gaya & membaca koma milidetik', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,500\n<i>kita</i> bergantian\n\n2\n00:00:04,000 --> 00:00:06,250\nbertukar nestapa';
  const hasil = uraiSrt(srt);
  assert.equal(hasil.length, 2);
  assert.deepEqual(hasil[0], { start: 1, end: 3.5, teks: 'kita bergantian' });
  assert.deepEqual(hasil[1], { start: 4, end: 6.25, teks: 'bertukar nestapa' });
});

test('video lirik: bagiWaktuRata berbobot panjang baris & normalisasi waktu', () => {
  const hasil = bagiWaktuRata(['pendek', 'baris lirik yang jauh lebih panjang sekali'], 11, 1);
  assert.equal(hasil[0].start, 1);
  assert.equal(hasil[1].end, 11);
  assert.ok(hasil[0].end > hasil[0].start && hasil[1].start === hasil[0].end);
  assert.ok((hasil[1].end - hasil[1].start) > (hasil[0].end - hasil[0].start), 'baris panjang dapat waktu lebih lama');
  assert.throws(() => bagiWaktuRata([], 10), /kosong/);
  assert.throws(() => bagiWaktuRata(['x'], 0), /durasi/);

  const rapi = normalisasiBarisWaktu([{ start: 8, end: 99, teks: 'b' }, { start: 1, end: null, teks: 'a' }], 10);
  assert.deepEqual(rapi.map((r) => [r.start, r.end]), [[1, 8], [8, 10]]);
});

test('video lirik: kodekanBaris menjadi panggilan fungsi ala TypeScript', () => {
  const a = kodekanBaris('kita bergantian');
  assert.equal(a.teks, 'kita("bergantian");');
  assert.deepEqual(a.segmen.map((s) => s.jenis), ['nama', 'punct', 'string', 'punct']);
  assert.equal(kodekanBaris('nestapa').teks, 'nestapa();');
  assert.equal(kodekanBaris('halo, dunia!').segmen[0].teks, 'halo');
  assert.equal(kodekanBaris('123 go').segmen[0].teks, 'lagu_123');
  assert.deepEqual(kodekanBaris('   '), { teks: '', segmen: [] });
  assert.equal(slugJudul('Everything You Are! (Hindia)'), 'everything_you_are_hindia');
  assert.equal(namaKode('Everything You Are'), 'EverythingYouAre');
  assert.equal(namaKode(''), 'lirik');
});

test('video lirik: escapeDrawtext meng-escape pemisah filter (% literal via expansion=none)', () => {
  const esc = escapeDrawtext("a:b%c;d,e[f]'g\\h");
  assert.equal(esc, String.raw`a\:b%c\;d\,e\[f\]\'g\\h`);
  assert.equal(escapeDrawtext('baris\nbaru'), 'baris baru');
});

test('video lirik: bangunFilter memuat gaya OLED, gaya kata > baris, font menyusut untuk baris panjang', () => {
  const baris = [
    { start: 1, end: 3.5, teks: 'kita bergantian' },
    { start: 3.5, end: 6, teks: 'bertukar nestapa dan trauma' }
  ];
  const dasar = { baris, judul: 'Everything You Are', lebar: 360, tinggi: 640, fps: 15, durasi: 6, font: null };
  const kata = bangunFilter({ ...dasar, gaya: 'kata' });
  const perBaris = bangunFilter({ ...dasar, gaya: 'baris' });
  assert.ok(kata.filter.startsWith('color=c=black:s=360x640:r=15'));
  assert.ok(kata.filter.endsWith('[vout]'));
  assert.match(kata.filter, /0xFF5C77/); // coral keyword
  assert.match(kata.filter, /0xFFD166/); // amber string
  assert.match(kata.filter, /everything_you_are\.ts/);
  assert.match(kata.filter, /EverythingYouAre/);
  assert.match(kata.filter, /text='\|'/); // kursor ketik
  assert.match(kata.filter, /expansion=none/); // % literal aman, tanpa injeksi ekspresi
  assert.ok(kata.jumlahDrawtext > 10);
  assert.equal(kata.jumlahDrawtext, (kata.filter.match(/drawtext=/g) || []).length);
  assert.ok(kata.jumlahDrawtext > perBaris.jumlahDrawtext, 'mode kata menggambar per kata, lebih banyak dari mode baris');

  const panjang = bangunFilter({ ...dasar, baris: [{ start: 0, end: 5, teks: 'satu baris lirik yang sangat panjang sekali sampai melewati lebar jendela editor ini' }] });
  assert.ok(panjang.fontsize < kata.fontsize, 'fontsize menyusut agar baris panjang muat: ' + panjang.fontsize + ' < ' + kata.fontsize);
});

test('video lirik: alias perintah & sumber audio (langsung/quoted/dokumen)', () => {
  assert.deepEqual(perintahVideoLirik('!videolirik Judul'), { perintah: 'videolirik' });
  assert.deepEqual(perintahVideoLirik('.vidlirik'), { perintah: 'vidlirik' });
  assert.equal(perintahVideoLirik('!videoliriksihir'), null);
  assert.equal(perintahVideoLirik('halo !videolirik'), null);

  assert.equal(audioDariPesan({ audioMessage: { mimetype: 'audio/mpeg', seconds: 9 } }).tipeDownload, 'audio');
  const quoted = audioDariPesan({ extendedTextMessage: { text: '!videolirik', contextInfo: { quotedMessage: { audioMessage: { mimetype: 'audio/ogg' } } } } });
  assert.equal(quoted.node.mimetype, 'audio/ogg');
  assert.equal(audioDariPesan({ documentMessage: { mimetype: 'audio/mp4' } }).tipeDownload, 'document');
  assert.equal(audioDariPesan({ documentMessage: { mimetype: 'application/pdf' } }), null);
  assert.equal(audioDariPesan({ conversation: 'halo' }), null);
});

test('video lirik: cekWhisper mengembalikan boolean', async () => {
  assert.equal(typeof (await cekWhisper()), 'boolean');
});

let ffmpegVideoAda = false;
try { ffmpegVideoAda = ffmpegAda && /libx264/.test(execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 10000, maxBuffer: 1024 * 1024 }).toString()); } catch (_) {}

function buatWavUji(dir, detik = 6) {
  const wav = path.join(dir, 'lagu_uji.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=22050:d=${detik}`, wav]);
  return wav;
}

test('video lirik: render MP4 vertikal asli via ffmpeg (kecil)', { skip: !ffmpegVideoAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-vid-'));
  try {
    const wav = buatWavUji(dir);
    const out = path.join(dir, 'hasil_lirik.mp4');
    const lrc = uraiLrc("[00:01.00] kita bergantian\n[00:03.50] bertukar nestapa dan trauma\n[00:05.00] it's okay, 100% seadanya");
    const hasil = await buatVideoLirik({ audioPath: wav, baris: lrc, judul: 'Everything You Are', lebar: 360, tinggi: 640, fps: 15, outPath: out, log: () => {} });
    assert.equal(hasil.jumlahBaris, 3);
    assert.ok(fs.existsSync(out) && fs.statSync(out).size > 1000);
    const d = await durasiAudioFile(out);
    assert.ok(d >= 5 && d <= 6.5, 'durasi mp4 mengikuti audio: ' + d);
    const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'default=noprint_wrappers=1', out]).toString();
    assert.match(probe, /width=360/);
    assert.match(probe, /height=640/);
    assert.match(probe, /codec_type=video/);
    assert.match(probe, /codec_type=audio/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('video lirik: handler WA tanpa audio membalas cara pakai; bukan perintah -> false', async () => {
  const sock = sockPalsu();
  const msg = { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: '!videolirik' } };
  assert.equal(await prosesVideoLirik(sock, msg, () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /Video Lirik Otomatis/);
  const sock2 = sockPalsu();
  assert.equal(await prosesVideoLirik(sock2, { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: 'halo biasa' } }, () => {}), false);
  assert.equal(sock2.sent.length, 0);
});

test('video lirik: handler WA balas audio+caption lirik -> mengirim MP4', { skip: !ffmpegVideoAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-vidwa-'));
  try {
    const wavPath = buatWavUji(dir, 3);
    const buf = fs.readFileSync(wavPath);
    const sock = sockPalsu();
    const msg = {
      key: { remoteJid: '628123@s.whatsapp.net' },
      message: { audioMessage: { mimetype: 'audio/wav', seconds: 3, fileLength: buf.length, caption: '!videolirik Lagu Uji\nbaris pertama lirik\nbaris kedua yang panjang' } }
    };
    const unduhMedia = async () => Readable.from([buf]);
    const ok = await prosesVideoLirik(sock, msg, () => {}, { unduhMedia, opsiRender: { lebar: 360, tinggi: 640, fps: 15 } });
    assert.equal(ok, true);
    const kirimVideo = sock.sent.find((s) => s.payload.video);
    assert.ok(kirimVideo, 'handler mengirim payload video');
    assert.equal(kirimVideo.payload.mimetype, 'video/mp4');
    assert.ok(Buffer.isBuffer(kirimVideo.payload.video) && kirimVideo.payload.video.length > 1000);
    assert.match(kirimVideo.payload.caption, /Lagu Uji/);

    // Alur HP yang umum: balas pesan audio dengan teks perintah+lirik.
    const sockBalas = sockPalsu();
    const msgBalas = {
      key: { remoteJid: '628123@s.whatsapp.net' },
      message: {
        extendedTextMessage: {
          text: '!videolirik Lagu Balas\n[00:00.50] baris pertama\n[00:01.50] baris kedua',
          contextInfo: { quotedMessage: { audioMessage: { mimetype: 'audio/wav', seconds: 3, fileLength: buf.length } } }
        }
      }
    };
    assert.equal(await prosesVideoLirik(sockBalas, msgBalas, () => {}, { unduhMedia, opsiRender: { lebar: 360, tinggi: 640, fps: 15 } }), true);
    assert.ok(sockBalas.sent.some((s) => s.payload.video), 'balasan ke audio juga menghasilkan video');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// --- Opsi 10 via WA ala stiker: alias pendek, sumber video, alur dua langkah --
test('video lirik WA: alias pendek !vl/.lirik, sumber video, uraiLirik srt/polos', () => {
  assert.deepEqual(perintahVideoLirik('!vl Judul'), { perintah: 'vl' });
  assert.deepEqual(perintahVideoLirik('.lirik Judul'), { perintah: 'lirik' });
  assert.deepEqual(perintahVideoLirik('!lirikvideo Judul'), { perintah: 'lirikvideo' });
  assert.equal(perintahVideoLirik('!vlx'), null);
  assert.equal(perintahVideoLirik('.liriks'), null);

  const vid = sumberMediaDariPesan({ videoMessage: { mimetype: 'video/mp4', seconds: 9 } });
  assert.equal(vid.jenis, 'video');
  assert.equal(vid.tipeDownload, 'video');
  assert.equal(audioDariPesan({ videoMessage: { mimetype: 'video/mp4' } }), null);
  const balasVid = sumberMediaDariPesan({ extendedTextMessage: { text: '!vl', contextInfo: { quotedMessage: { videoMessage: { mimetype: 'video/webm' } } } } });
  assert.equal(balasVid.jenis, 'video');

  const srt = uraiLirik('1\n00:00:01,000 --> 00:00:03,000\nhalo dunia\n\n2\n00:00:03,000 --> 00:00:05,000\nbaris kedua', 6);
  assert.deepEqual(srt.map((b) => b.teks), ['halo dunia', 'baris kedua']);
  const polos = uraiLirik('satu\ndua', 10);
  assert.equal(polos.length, 2);
  assert.equal(polos[1].end, 10);
});

test('video lirik WA: dua langkah !vl -> lirik -> audio; !vl batal membersihkan', { skip: !ffmpegVideoAda }, async () => {
  pendingVideoLirik.clear();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-vidlangkah-'));
  try {
    const buf = fs.readFileSync(buatWavUji(dir, 3));
    const deps = { unduhMedia: async () => Readable.from([buf]), opsiRender: { lebar: 360, tinggi: 640, fps: 15 } };
    const jid = '6285550202@s.whatsapp.net';
    const sock = sockPalsu();

    assert.equal(await prosesVideoLirik(sock, { key: { remoteJid: jid }, message: { conversation: '!vl Lagu Langkah' } }, () => {}, deps), true);
    assert.match(sock.sent.at(-1).payload.text, /Video Lirik Otomatis/);
    assert.equal(pendingVideoLirik.size, 1);

    // Pesan biasa satu baris tidak tertelan pending.
    assert.equal(await prosesVideoLirik(sockPalsu(), { key: { remoteJid: jid }, message: { conversation: 'halo biasa' } }, () => {}, deps), false);

    assert.equal(await prosesVideoLirik(sock, { key: { remoteJid: jid }, message: { conversation: 'baris pertama lirik\nbaris kedua lirik' } }, () => {}, deps), true);
    assert.match(sock.sent.at(-1).payload.text, /tersimpan/);

    assert.equal(await prosesVideoLirik(sock, { key: { remoteJid: jid }, message: { audioMessage: { mimetype: 'audio/wav', seconds: 3, fileLength: buf.length } } }, () => {}, deps), true);
    const kirim = sock.sent.find((s) => s.payload.video);
    assert.ok(kirim, 'audio susulan menghasilkan MP4');
    assert.match(kirim.payload.caption, /Lagu Langkah/);
    assert.equal(pendingVideoLirik.size, 0);

    const jid2 = '6285550303@s.whatsapp.net';
    await prosesVideoLirik(sockPalsu(), { key: { remoteJid: jid2 }, message: { conversation: '!vl Lagu Batal' } }, () => {}, deps);
    assert.equal(pendingVideoLirik.size, 1);
    const sockBatal = sockPalsu();
    assert.equal(await prosesVideoLirik(sockBatal, { key: { remoteJid: jid2 }, message: { conversation: '!vl batal' } }, () => {}, deps), true);
    assert.match(sockBatal.sent.at(-1).payload.text, /dibatalkan/);
    assert.equal(pendingVideoLirik.size, 0);
    assert.equal(await prosesVideoLirik(sockPalsu(), { key: { remoteJid: jid2 }, message: { audioMessage: { mimetype: 'audio/wav', seconds: 3 } } }, () => {}, deps), false);
  } finally { pendingVideoLirik.clear(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('video lirik WA: balas dokumen .lrc dengan !vl lalu kirim audio', { skip: !ffmpegVideoAda }, async () => {
  pendingVideoLirik.clear();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-viddok-'));
  try {
    const buf = fs.readFileSync(buatWavUji(dir, 3));
    const lrcText = '[00:00.50] baris dari file\n[00:01.50] baris kedua file';
    const deps = { unduhMedia: async (node) => Readable.from([node.fileName ? Buffer.from(lrcText) : buf]), opsiRender: { lebar: 360, tinggi: 640, fps: 15 } };
    const jid = '6285550404@s.whatsapp.net';
    const sock = sockPalsu();
    const msgDok = {
      key: { remoteJid: jid },
      message: { extendedTextMessage: { text: '!vl Lagu Dokumen', contextInfo: { quotedMessage: { documentMessage: { mimetype: 'text/plain', fileName: 'lagu.lrc', fileLength: Buffer.byteLength(lrcText) } } } } }
    };
    assert.equal(await prosesVideoLirik(sock, msgDok, () => {}, deps), true);
    assert.match(sock.sent.at(-1).payload.text, /tersimpan/);
    assert.equal(await prosesVideoLirik(sock, { key: { remoteJid: jid }, message: { audioMessage: { mimetype: 'audio/wav', seconds: 3, fileLength: buf.length } } }, () => {}, deps), true);
    assert.ok(sock.sent.some((s) => s.payload.video), 'audio setelah .lrc menghasilkan MP4');
    assert.match(sock.sent.find((s) => s.payload.video).payload.caption, /Lagu Dokumen/);
  } finally { pendingVideoLirik.clear(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('video lirik WA: balas pesan video dengan !vl -> MP4', { skip: !ffmpegVideoAda }, async () => {
  pendingVideoLirik.clear();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-vidvid-'));
  try {
    const buf = fs.readFileSync(buatWavUji(dir, 3));
    const sock = sockPalsu();
    const jid = '6285550505@s.whatsapp.net';
    const msg = {
      key: { remoteJid: jid },
      message: { extendedTextMessage: { text: '!vl Lagu Video\nbaris video satu\nbaris video dua panjang', contextInfo: { quotedMessage: { videoMessage: { mimetype: 'video/mp4', seconds: 3, fileLength: buf.length } } } } }
    };
    const ok = await prosesVideoLirik(sock, msg, () => {}, { unduhMedia: async () => Readable.from([buf]), opsiRender: { lebar: 360, tinggi: 640, fps: 15 } });
    assert.equal(ok, true);
    assert.ok(sock.sent.some((s) => s.payload.video), 'balasan ke video menghasilkan MP4 (stream audio diambil)');
  } finally { pendingVideoLirik.clear(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('grup: .menu memuat video lirik & teks !vl panjang tidak kena anti-virtex', async () => {
  const rMenu = await jalankanGrup(sockGrupWA(), '.menu');
  assert.match(rMenu.terakhir.payload.text, /VIDEO LIRIK/);
  assert.match(rMenu.terakhir.payload.text, /!vl/);

  updG(JID_GRUP_UJI, { is_allowed: true, anti_virtex: true, kick_virtex: true, warnings: {} });
  const sock = sockGrupWA();
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msg = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net', id: 'VL-VIRTEX-1' },
    message: { conversation: '!vl Judul Panjang\n' + 'lirik '.repeat(1000) }
  };
  assert.equal(await prosesGrup(sock, msg, () => {}), false, 'perintah bot diteruskan ke handler opsi 10, bukan dimoderasi');
  assert.deepEqual(loadG()[JID_GRUP_UJI].warnings, {});
  assert.equal(sock.calls.aksi, undefined);
  updG(JID_GRUP_UJI, { anti_virtex: false, kick_virtex: false, warnings: {} });
});

test('privat: .menu di chat pribadi membalas menu WA berisi opsi 10 (!vl); grup & teks lain dilewati', async () => {
  assert.match(teksMenuWA(), /VIDEO LIRIK OTOMATIS \[Opsi 10\]/);
  assert.match(teksMenuWA(), /!vl Judul/);
  const sock = sockPalsu();
  const jidPrivat = '628333@s.whatsapp.net';
  const msgMenu = { key: { remoteJid: jidPrivat }, message: { conversation: '.menu' } };
  assert.equal(await prosesMenuPrivat(sock, msgMenu), true);
  assert.equal(sock.sent.at(-1).jid, jidPrivat);
  assert.match(sock.sent.at(-1).payload.text, /\*🎬 VIDEO LIRIK OTOMATIS \[Opsi 10\]/);
  assert.match(sock.sent.at(-1).payload.text, /!vl Judul/);
  // Bukan perintah menu -> false (diteruskan ke handler lain); grup -> false (posisi prosesGrup).
  assert.equal(await prosesMenuPrivat(sockPalsu(), { key: { remoteJid: jidPrivat }, message: { conversation: 'halo' } }), false);
  assert.equal(await prosesMenuPrivat(sockPalsu(), { key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net' }, message: { conversation: '.menu' } }), false);
  assert.equal(await prosesMenuPrivat(sockPalsu(), { key: { remoteJid: jidPrivat, fromMe: true }, message: { conversation: '.menu' } }), false);
});
