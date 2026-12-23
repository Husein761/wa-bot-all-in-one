const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.WA_GROUPS_CONFIG = path.join(os.tmpdir(), 'wa-bot-test-groups-' + process.pid + '.json');
// Rate limiter dimatikan global untuk test lama (test khusus limiter memakai
// rateLimitMs eksplisit lewat deps handler).
process.env.WA_RATE_LIMIT_MS = '0';
try { fs.unlinkSync(process.env.WA_GROUPS_CONFIG); } catch (_) {}

const { normalisasiNomor, jidDariTarget, spinTeks, logLibsignalRutin, hasilSaringBadMac, resetPeringatanBadMac, pasangAntrianLogPrompt, kandidatDirSesi, tentukanDirSesi, dirSesiEfektif, daftarAkunSesi, hapusAkunSesi, sesiSudahLogin, sudahTerhubungWA, cobaAmbilGiliran, resetRateLimit, jedaRateLimitMs, ambilStatistik, resetStatistik, catatStatistik, streamKeBuffer, pengirimAdalahOwner, jidOwner, peranPengguna, punyaAksesPremium, normJid, nomorDariJid, tanggalYmdValid, ambilHttp, kunciPenggunaDariPesan, renderQrBraille } = require('../util');
const { uraiEnv, muatEnv } = require('../env');
const { kirimPesanAman } = require('../opsi1_pesan');
const { hitungMatematika, konversiSatuan, encodeBase64, decodeBase64, getFakta, prosesJarvis } = require('../opsi4_jarvis');
const { loadG, getG, updG, peekG, ambilMetadataGrup, invalidasiMetadataGrup, prosesGrup, prosesMenuPrivat, teksMenuWA, botAdalahAdmin, labelStatusAksiPeserta, kodeInviteDariTeks, grupSudahExpired, teksStatusExpired, tanggalAkhirExpired, PESAN_WELCOME_BAWAAN, PESAN_LEAVE_BAWAAN, isiTemplatePesan, migrasiTemplateGrup } = require('../opsi3_grup');
const { kirimSpam, prosesSpam, adaSpamAktif } = require('../opsi5_spam');
const { mediaDariPesan, teksPesan, perintahStiker, webpDariFoto, webpDanAudioDariVideo, prosesStiker, cekDurasiAnimasi, durasiDariBuffer } = require('../opsi2_stiker');
const { execFileSync, spawnSync } = require('node:child_process');
const { uraiDaftarPerangkat, serialValid, namaPaketValid, cekAdb } = require('../opsi9_adb');
const { uraiLrc, uraiSrt, uraiLirik, bagiWaktuRata, normalisasiBarisWaktu, kodekanBaris, escapeDrawtext, slugJudul, namaKode, bangunFilter, buatVideoLirik, prosesVideoLirik, perintahVideoLirik, audioDariPesan, sumberMediaDariPesan, pendingVideoLirik, durasiAudioFile, cekWhisper, infoAntreanRender, posisiAntreanBerikutnya } = require('../opsi10_video');
const { crc32, buatBufferZip, buatBackup } = require('../opsi11_backup');
const { uraiPerintahDownloader, urlDownloaderValid, prosesDownloader } = require('../opsi12_downloader');
const { uraiPerintahAI, jawabAI, jawabAIGambar, panggilGemini, panggilOpenAI, panggilGeminiGambar, uraiOcr, uraiTts, potongTts, prosesAI, prosesAutoAI, modelAman } = require('../opsi13_ai');
const { prosesRPG, catatXPChat, ambilProgres, simpanProgres, levelDariXP, xpMinimumLevel, pangkatDariLevel, putarSlot, xpTerakhirDiberi } = require('../opsi17_rpg');
const { prosesDokumen, uraiPerintahDokumen, pendingMerge } = require('../opsi18_dokumen');
const { perluRestart, tandaiRestartDiminta, periksaKesehatan, _catatanSesi } = require('../opsi19_monitor');
const { buatServerDashboard, validasiUpdateGrup, tokenSama, portDashboardDariEnv, hostDashboardDariEnv } = require('../dashboard');
const { prosesOsint, jalankanScanOsint, formatHasilOsint, uraiPerintahOsint, validasiUsername, validasiEmail, _resetCacheDeteksi, scanBawaanOsint, scanEmailBawaan, PLATFORM_OSINT_BUILTIN, cekUserScanner } = require('../opsi20_osint');
const { prosesGames, prosesSebutanAFK, uraiDurasiRemind, ambilJadwalSalat, teksJadwalSalat, soalMath, acakKata, statusAFK, gameAktif, daftarRemind, ambilAFK, buatRemind } = require('../opsi14_games');
const { uraiMeme, uraiEfekAudio, bangunFilterMeme, bungkusTeksMeme, uraiBrat, uraiQC, bangunFilterBrat, bangunFilterQC } = require('../opsi15_media_efek');
const { prosesBroadcast, kirimBroadcast, kirimLogKeOwner, logPerubahanKeanggotaanBot, jadwalBroadcast, validasiJam, jadwalJatuh, digitPesertaBaris, tambahJadwal, hapusJadwal, periksaJadwal, broadcastSedangBerjalan } = require('../opsi16_broadcast');
const { prosesBatchPesan } = require('../handler');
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
  assert.ok(logLibsignalRutin('Decrypted message with closed session.'));
  assert.ok(!logLibsignalRutin('Decrypted message with closed sessionX'));
  assert.ok(!logLibsignalRutin('Koneksi terputus, menyambung ulang'));
  assert.ok(!logLibsignalRutin('Closing sessionXYZ'));
  assert.ok(!logLibsignalRutin(''));
  assert.ok(!logLibsignalRutin(null));
});

test('antrian log prompt: log latar ditahan selama prompt aktif lalu dikuras', () => {
  const asliLog = console.log;
  const asliWarn = console.warn;
  const keluar = [];
  console.log = (...a) => keluar.push(['log', ...a]);
  console.warn = (...a) => keluar.push(['warn', ...a]);
  let aktif = false;
  const pasang = pasangAntrianLogPrompt(() => aktif);
  try {
    console.log('bebas');
    aktif = true;
    console.log('[OPSI 12] log latar');
    console.warn('Decrypted message with closed session.');
    console.warn('peringatan lain');
    assert.deepEqual(keluar, [['log', 'bebas']]);
    aktif = false;
    pasang.flush();
    assert.deepEqual(keluar, [['log', 'bebas'], ['log', '[OPSI 12] log latar'], ['warn', 'peringatan lain']]);
  } finally {
    pasang.lepas();
    console.log = asliLog;
    console.warn = asliWarn;
  }
});

test('saring Bad MAC: 1 peringatan/5 mnt, sisanya ditelan; baris lain lolos', () => {
  resetPeringatanBadMac();
  const t0 = 1000000000;
  const pertama = hasilSaringBadMac(['Failed to decrypt message with any known session...'], t0);
  assert.match(pertama, /^\[SESI WA\] ⚠️ Bad MAC/);
  assert.match(pertama, /identity-key-/);
  // Pengulangan (termasuk panggilan "Session error:" 2-argumen dgn stack) ditelan.
  assert.equal(hasilSaringBadMac(['Session error:Error: Bad MAC', 'at Object.verifyMAC ...'], t0 + 1000), '');
  assert.equal(hasilSaringBadMac(['Failed to decrypt message with any known session...'], t0 + 299999), '');
  // Setelah jeda 5 menit: peringatan muncul lagi.
  assert.match(hasilSaringBadMac(['Failed to decrypt message with any known session...'], t0 + 300000), /Bad MAC/);
  // Bukan Bad MAC -> null (teruskan apa adanya).
  assert.equal(hasilSaringBadMac(['Session error:Error: No matching sessions found'], t0 + 400000), null);
  assert.equal(hasilSaringBadMac(['pesan biasa']), null);
  assert.equal(hasilSaringBadMac([new Error('Bad MAC')]), null);
  assert.equal(hasilSaringBadMac([]), null);
  // Teks peringatan sendiri tidak ikut tersaring saat antrian dikuras.
  assert.equal(hasilSaringBadMac([pertama], t0 + 900000), null);
  resetPeringatanBadMac();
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

test('sudahTerhubungWA: hanya status ONLINE (termasuk Cloud API) yang membuka semua opsi', () => {
  assert.equal(sudahTerhubungWA('ONLINE ✅'), true);
  assert.equal(sudahTerhubungWA('ONLINE (WhatsApp Cloud API) ✅'), true);
  assert.equal(sudahTerhubungWA('BELUM TERHUBUNG (perangkat belum ditautkan)'), false);
  assert.equal(sudahTerhubungWA('Menghubungkan di latar belakang...'), false);
  assert.equal(sudahTerhubungWA('Terputus (menyambung ulang dalam 4 dtk...)'), false);
  assert.equal(sudahTerhubungWA('SESI BERAKHIR (logout) — pilih [6] untuk login ulang'), false);
  assert.equal(sudahTerhubungWA(''), false);
  assert.equal(sudahTerhubungWA(null), false);
  assert.equal(sudahTerhubungWA(undefined), false);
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

test('grup: bot BUKAN admin -> bot diam total, panel & perintah manajemen ditolak', async () => {
  updG(JID_GRUP_UJI, { is_allowed: true, anti_link: true, kick_link: false, warnings: {}, max_warns: 3 });
  const sock = sockBotBukanAdmin();

  // Moderasi: link dari anggota biasa tidak dihapus, tidak kena warn, dan
  // pesan dikonsumsi prosesGrup (true) supaya handler lain tidak berjalan.
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msgLink = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net', id: 'BOTNONADM1' },
    message: { conversation: 'cek https://chat.whatsapp.com/abc' }
  };
  assert.equal(await prosesGrup(sock, msgLink, () => {}), true);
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

  // Perintah non-manajemen (Jarvis/stiker) juga ditelan: bot diam total di
  // grup tempat ia bukan admin, tanpa membalas apa pun ke pengirim biasa.
  const sebelum = sock.sent.length;
  const rTool = await jalankanGrup(sock, '!ping');
  assert.equal(rTool.hasil, true);
  assert.equal(sock.sent.length, sebelum);
});

test('grup: is_allowed=false -> pesan dikonsumsi prosesGrup, tool lain diam', async () => {
  updG(JID_GRUP_UJI, { is_allowed: false, warnings: {} });
  const sock = sockGrupWA();
  const r = await jalankanGrup(sock, '!ping');
  assert.equal(r.hasil, true);
  assert.equal(sock.sent.length, 0);
  updG(JID_GRUP_UJI, { is_allowed: true });
});

test('grup: template welcome/leave bawaan terisi @user dan nama grup', () => {
  assert.ok(PESAN_WELCOME_BAWAAN.includes('Halo @user, selamat datang di [Nama Grup]! 👋'));
  assert.ok(PESAN_WELCOME_BAWAAN.includes('⚠️ WAJIB INTRO SEBELUM NIMBRUNG! ⚠️'));
  assert.ok(PESAN_WELCOME_BAWAAN.includes('Selamat bergabung dan selamat berbaur! 🔥'));
  assert.ok(PESAN_WELCOME_BAWAAN.endsWith('╰────────────────────────╯'));
  assert.ok(PESAN_LEAVE_BAWAAN.includes('@user telah meninggalkan grup [Nama Grup].'));
  assert.ok(PESAN_LEAVE_BAWAAN.includes('Sampai jumpa lagi! 👋'));
  assert.ok(PESAN_LEAVE_BAWAAN.endsWith('╰───────────────────────╯'));

  const w = isiTemplatePesan(PESAN_WELCOME_BAWAAN, '628123456789', 'Grup Uji');
  assert.ok(w.includes('Halo @628123456789, selamat datang di Grup Uji!'));
  assert.ok(!w.includes('@user') && !w.includes('[Nama Grup]'));
  const l = isiTemplatePesan(PESAN_LEAVE_BAWAAN, '628123456789', 'Grup Uji');
  assert.ok(l.includes('@628123456789 telah meninggalkan grup Grup Uji.'));
  assert.ok(!l.includes('@user') && !l.includes('[Nama Grup]'));
  assert.equal(isiTemplatePesan('Halo @{user} di {group}', '628123', 'Grup Lama'), 'Halo @628123 di Grup Lama');

  const data = { 'a@g.us': { welcome_msg: 'Selamat datang @{user} di {group}!', leave_msg: 'Sampai jumpa @{user}.' } };
  assert.equal(migrasiTemplateGrup(data), true);
  assert.equal(data['a@g.us'].welcome_msg, PESAN_WELCOME_BAWAAN);
  assert.equal(data['a@g.us'].leave_msg, PESAN_LEAVE_BAWAAN);
  assert.equal(migrasiTemplateGrup(data), false, 'migrasi idempoten');
});

test('nama grup: updG/getG tanpa nama tidak menimpa nama asli WA', () => {
  const jid = '555001@g.us';
  getG(jid, 'Nama Grup Asli');
  updG(jid, { anti_link: true });
  assert.equal(getG(jid).group_name, 'Nama Grup Asli');
  assert.equal(getG(jid).anti_link, true);
  getG(jid, jid);
  assert.equal(getG(jid).group_name, 'Nama Grup Asli', 'nama=JID sendiri diabaikan');
  getG(jid, 'Nama Baru');
  assert.equal(getG(jid).group_name, 'Nama Baru');
  updG(jid, { group_name: 'Lewat updG' });
  assert.equal(getG(jid).group_name, 'Lewat updG');
  assert.equal(peekG('555999@g.us'), null, 'peekG tidak membuat entri');
  assert.equal(loadG()['555999@g.us'], undefined);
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

// --- v1.7: .env, rate limiter, antrean render, downloader, AI, backup -----
test('env: uraiEnv menangani komentar/kutip/export/kunci invalid; muatEnv tidak menimpa nilai luar', () => {
  const hasil = uraiEnv('# komentar\n\nA=1\nexport B=dua kata # komentar akhir\nC="nilai # bukan komentar"\nD=\'tunggal\'\n1SALAH=x\nTANPA_SAMA_DENGAN\nE=');
  assert.equal(hasil.A, '1');
  assert.equal(hasil.B, 'dua kata');
  assert.equal(hasil.C, 'nilai # bukan komentar');
  assert.equal(hasil.D, 'tunggal');
  assert.equal(hasil['1SALAH'], undefined);
  assert.equal(hasil.E, '');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-env-'));
  try {
    const f = path.join(dir, '.env');
    fs.writeFileSync(f, 'UJI_ENV_BARU=terisi\nUJI_ENV_LAMA=dari_file\n');
    process.env.UJI_ENV_LAMA = 'dari_shell';
    delete process.env.UJI_ENV_BARU;
    const diisi = muatEnv(f);
    assert.ok(diisi.includes('UJI_ENV_BARU'));
    assert.ok(!diisi.includes('UJI_ENV_LAMA'));
    assert.equal(process.env.UJI_ENV_BARU, 'terisi');
    assert.equal(process.env.UJI_ENV_LAMA, 'dari_shell', 'nilai shell menang atas file');
    assert.deepEqual(muatEnv(path.join(dir, 'tidak-ada.env')), []);
  } finally {
    delete process.env.UJI_ENV_BARU;
    delete process.env.UJI_ENV_LAMA;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rate limiter: giliran pertama lewat, kedua ditolak, kunci lain & jeda 0 bebas', () => {
  resetRateLimit();
  assert.equal(jedaRateLimitMs(0), 0);
  assert.equal(jedaRateLimitMs(2500), 2500);
  assert.equal(cobaAmbilGiliran('uji|a', 60000).boleh, true);
  const kedua = cobaAmbilGiliran('uji|a', 60000);
  assert.equal(kedua.boleh, false);
  assert.ok(kedua.sisaMs > 0 && kedua.sisaMs <= 60000);
  assert.equal(cobaAmbilGiliran('uji|b', 60000).boleh, true, 'pengguna lain tidak ikut terblokir');
  assert.equal(cobaAmbilGiliran('uji|a', 0).boleh, true, 'jeda 0 = limiter mati');
  resetRateLimit();
});

test('panel: .panel kini utama, alias .penel tetap bekerja; menu memuat downloader & AI', async () => {
  const rPanel = await jalankanGrup(sockGrupWA(), '.panel');
  assert.match(rPanel.terakhir.payload.text, /PANEL ADMIN/);
  const rPenel = await jalankanGrup(sockGrupWA(), '.penel');
  assert.match(rPenel.terakhir.payload.text, /PANEL ADMIN/);
  const menu = teksMenuWA();
  assert.match(menu, /\*\.panel\* \(alias \*\.penel\*\)/);
  assert.match(menu, /MEDIA DOWNLOADER/);
  assert.match(menu, /!tt <link>/);
  assert.match(menu, /AI CHATBOT OPSIONAL/);
  assert.match(menu, /\.ai <pertanyaan>/);
});

test('video lirik: antrean FIFO menjalankan dua render bergiliran (bukan menolak)', { skip: !ffmpegVideoAda }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-antre-'));
  try {
    const wav = buatWavUji(dir, 2);
    const baris = uraiLrc('[00:00.10] satu baris uji antrean');
    const dasar = { audioPath: wav, baris, judul: 'Uji Antrean', lebar: 360, tinggi: 640, fps: 15, log: () => {} };
    const p1 = buatVideoLirik({ ...dasar, outPath: path.join(dir, 'satu.mp4') });
    const p2 = buatVideoLirik({ ...dasar, outPath: path.join(dir, 'dua.mp4') });
    // Diluncurkan sinkron berurutan: job-1 berjalan, job-2 menunggu di antrean.
    assert.equal(infoAntreanRender().sedangBerjalan, true);
    assert.equal(infoAntreanRender().jumlahAntrean, 1);
    assert.equal(posisiAntreanBerikutnya(), 3);
    const [h1, h2] = await Promise.all([p1, p2]);
    assert.ok(fs.existsSync(h1.outPath) && fs.statSync(h1.outPath).size > 1000);
    assert.ok(fs.existsSync(h2.outPath) && fs.statSync(h2.outPath).size > 1000);
    assert.deepEqual(infoAntreanRender(), { sedangBerjalan: false, jumlahAntrean: 0, maksAntrean: 5 });

    // Pekerjaan yang gagal tidak menyandera antrean: job baik berikutnya tetap jalan.
    const pBuruk = buatVideoLirik({ ...dasar, audioPath: path.join(dir, 'tidak-ada.mp3'), outPath: path.join(dir, 'buruk.mp4') });
    const pBaik = buatVideoLirik({ ...dasar, outPath: path.join(dir, 'baik.mp4') });
    await assert.rejects(pBuruk, /tidak ditemukan/);
    const hBaik = await pBaik;
    assert.ok(fs.existsSync(hBaik.outPath));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('downloader: parsing perintah, validasi host per platform, batas kata', () => {
  assert.deepEqual(uraiPerintahDownloader('!tt https://www.tiktok.com/@u/video/1'), { perintah: 'tt', jenis: 'tiktok', format: 'video', url: 'https://www.tiktok.com/@u/video/1' });
  assert.equal(uraiPerintahDownloader('!ytmp3 https://youtu.be/abc').format, 'audio');
  assert.equal(uraiPerintahDownloader('!yt https://www.youtube.com/watch?v=x').jenis, 'youtube');
  assert.equal(uraiPerintahDownloader('!ig').url, '', 'tanpa link: url kosong, handler membalas format');
  assert.equal(uraiPerintahDownloader('!ttsurprise https://x'), null);
  assert.equal(uraiPerintahDownloader('halo !tt link'), null);

  assert.equal(urlDownloaderValid('https://vt.tiktok.com/abc/', 'tiktok'), true);
  assert.equal(urlDownloaderValid('https://www.instagram.com/reel/X/', 'instagram'), true);
  assert.equal(urlDownloaderValid('https://youtu.be/abc', 'youtube'), true);
  assert.equal(urlDownloaderValid('https://example.com/video', 'tiktok'), false);
  assert.equal(urlDownloaderValid('https://tiktok.com.evil.com/x', 'tiktok'), false);
  assert.equal(urlDownloaderValid('bukan url', 'youtube'), false);
});

test('downloader: handler mengirim video hasil unduhan (deps palsu), menolak host salah & rate-limit', async () => {
  const dirUji = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-dl-'));
  try {
    const unduhFile = async ({ dirKeluar }) => {
      fs.mkdirSync(dirKeluar, { recursive: true });
      const filePath = path.join(dirKeluar, 'hasil_uji.mp4');
      fs.writeFileSync(filePath, Buffer.from('video-palsu'));
      return { filePath, judul: 'Video Pali' };
    };
    const deps = { cekYtDlp: async () => true, unduhFile, rateLimitMs: 60000 };
    resetRateLimit();
    const sock = sockPalsu();
    const msg = { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: '!tt https://www.tiktok.com/@u/video/1' } };
    assert.equal(await prosesDownloader(sock, msg, () => {}, deps), true);
    const kirim = sock.sent.find((s) => s.payload.video);
    assert.ok(kirim, 'video unduhan terkirim');
    assert.equal(kirim.payload.mimetype, 'video/mp4');
    // Perintah kedua dari pengguna yang sama dalam jeda limiter -> ditolak pelan-pelan.
    assert.equal(await prosesDownloader(sock, msg, () => {}, deps), true);
    assert.match(sock.sent.at(-1).payload.text, /Pelan-pelan|tunggu \d+ detik/);
    resetRateLimit();

    const sockHost = sockPalsu();
    const msgHost = { key: { remoteJid: '628124@s.whatsapp.net' }, message: { conversation: '!tt https://example.com/x' } };
    assert.equal(await prosesDownloader(sockHost, msgHost, () => {}, deps), true);
    assert.match(sockHost.sent.at(-1).payload.text, /bukan link TikTok/);
    assert.ok(!sockHost.sent.some((s) => s.payload.video));

    const sockTanpa = sockPalsu();
    const msgTanpa = { key: { remoteJid: '628125@s.whatsapp.net' }, message: { conversation: '!yt https://www.youtube.com/watch?v=x' } };
    assert.equal(await prosesDownloader(sockTanpa, msgTanpa, () => {}, { cekYtDlp: async () => false }), true);
    assert.match(sockTanpa.sent.at(-1).payload.text, /yt-dlp belum terinstall/);
  } finally { resetRateLimit(); fs.rmSync(dirUji, { recursive: true, force: true }); }
});

test('AI: parsing, routing penyedia, dan parsing respons Gemini/OpenAI', async () => {
  assert.deepEqual(uraiPerintahAI('.ai jelaskan fotosintesis'), { perintah: 'ai', penyedia: 'ai', prompt: 'jelaskan fotosintesis' });
  assert.equal(uraiPerintahAI('!gpt halo').penyedia, 'gpt');
  assert.equal(uraiPerintahAI('.gemini halo').penyedia, 'gemini');
  assert.equal(uraiPerintahAI('.aixyz halo'), null);
  assert.equal(modelAman('gpt-4o-mini', 'bawaan'), 'gpt-4o-mini');
  assert.equal(modelAman('../../ jahat', 'bawaan'), 'bawaan');

  const palsu = {
    panggilGemini: async () => 'jawaban gemini',
    panggilOpenAI: async () => 'jawaban openai'
  };
  assert.deepEqual(await jawabAI('x', 'ai', { ...palsu, konfigurasi: { gemini: true, openai: true } }), { teks: 'jawaban gemini', penyediaDipakai: 'Gemini' });
  assert.deepEqual(await jawabAI('x', 'ai', { ...palsu, konfigurasi: { gemini: false, openai: true } }), { teks: 'jawaban openai', penyediaDipakai: 'OpenAI' });
  assert.equal((await jawabAI('x', 'gpt', { ...palsu, konfigurasi: { gemini: true, openai: true } })).penyediaDipakai, 'OpenAI');
  await assert.rejects(jawabAI('x', 'ai', { ...palsu, konfigurasi: { gemini: false, openai: false } }), (e) => e.kode === 'TIDAK_ADA_KEY');

  const tangkap = {};
  const fetchPalsu = async (url, body, headers) => {
    tangkap.url = url; tangkap.body = body; tangkap.headers = headers;
    return { candidates: [{ content: { parts: [{ text: 'Halo ' }, { text: 'dunia' }] } }] };
  };
  assert.equal(await panggilGemini('halo?', { apiKey: 'kunci-uji', fetchJsonPost: fetchPalsu }), 'Halo dunia');
  assert.match(tangkap.url, /generativelanguage\.googleapis\.com.*gemini-2\.0-flash:generateContent/);
  assert.equal(tangkap.headers['x-goog-api-key'], 'kunci-uji');
  const fetchOpenAI = async () => ({ choices: [{ message: { content: 'Siap.' } }] });
  assert.equal(await panggilOpenAI('halo?', { apiKey: 'kunci-uji', fetchJsonPost: fetchOpenAI }), 'Siap.');
});

test('AI: handler membalas jawaban, dan tanpa API key membalas cara mengaktifkan', async () => {
  const sock = sockPalsu();
  const deps = { konfigurasi: { gemini: true, openai: false }, panggilGemini: async () => 'Fotosintesis adalah…' };
  const msg = { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: '.ai jelaskan fotosintesis' } };
  assert.equal(await prosesAI(sock, msg, () => {}, deps), true);
  assert.match(sock.sent.at(-1).payload.text, /AI \(Gemini\)/);
  assert.match(sock.sent.at(-1).payload.text, /Fotosintesis/);

  const sockTanpa = sockPalsu();
  const msgTanpa = { key: { remoteJid: '628126@s.whatsapp.net' }, message: { conversation: '.ai halo' } };
  assert.equal(await prosesAI(sockTanpa, msgTanpa, () => {}, { konfigurasi: { gemini: false, openai: false } }), true);
  assert.match(sockTanpa.sent.at(-1).payload.text, /GEMINI_API_KEY/);

  const sockKosong = sockPalsu();
  assert.equal(await prosesAI(sockKosong, { key: { remoteJid: '628127@s.whatsapp.net' }, message: { conversation: '.ai' } }, () => {}, deps), true);
  assert.match(sockKosong.sent.at(-1).payload.text, /contoh/);
});

test('backup: CRC32 dikenal, buffer zip ber-signature benar, buatBackup menyertakan sesi+config+env', async () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xCBF43926);
  const zipKecil = buatBufferZip([{ namaDiZip: 'a/b.txt', isi: Buffer.from('isi uji') }]);
  assert.equal(zipKecil.toString('ascii', 0, 4), 'PK\x03\x04');
  assert.ok(zipKecil.includes(Buffer.from('a/b.txt')));
  assert.ok(zipKecil.includes(Buffer.from('isi uji')));
  assert.equal(zipKecil.toString('ascii', zipKecil.length - 22, zipKecil.length - 18), 'PK\x05\x06');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-backup-'));
  try {
    const dirSesi = path.join(root, 'wa-sesi-pribadi', 'akun_uji');
    fs.mkdirSync(path.join(dirSesi, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(dirSesi, 'creds.json'), '{}');
    fs.writeFileSync(path.join(dirSesi, 'sub', 'data.txt'), 'data sesi');
    const fileConfig = path.join(root, 'groups_config.json');
    fs.writeFileSync(fileConfig, '{}');
    const fileEnv = path.join(root, '.env');
    fs.writeFileSync(fileEnv, 'RAHASIA=1\n');
    const hasil = await buatBackup({ dirSesi: path.join(root, 'wa-sesi-pribadi'), fileConfig, fileEnv, dirKeluar: path.join(root, 'backup'), tanggal: new Date(2026, 0, 2, 3, 4, 5) });
    assert.equal(hasil.jumlahBerkas, 4);
    assert.ok(fs.existsSync(hasil.filePath));
    assert.match(path.basename(hasil.filePath), /^wa-bot-backup-20260102-030405\.zip$/);
    const isi = fs.readFileSync(hasil.filePath);
    assert.equal(isi.toString('ascii', 0, 4), 'PK\x03\x04');
    assert.ok(isi.includes(Buffer.from('wa-sesi-pribadi/akun_uji/creds.json')));
    assert.ok(isi.includes(Buffer.from('groups_config.json')));
    assert.ok(isi.includes(Buffer.from('data sesi')));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// --- v1.8: games/AFK/remind/salat, media efek, broadcast/owner, expired, handler, statistik ---
function msgGrupUji(jidGrup, sender, conversation, mentionedJid = []) {
  return {
    key: { remoteJid: jidGrup, participant: sender, id: 'UJI' + Math.random().toString(36).slice(2, 9) },
    message: {
      conversation,
      extendedTextMessage: { text: conversation, contextInfo: { mentionedJid } }
    }
  };
}
const tglLokal = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

test('statistik util: catat/ambil/reset + owner dari OWNER_NUMBER', () => {
  resetStatistik();
  catatStatistik('pesan'); catatStatistik('pesan'); catatStatistik('stiker'); catatStatistik('bukan-jenis');
  assert.deepEqual(ambilStatistik(), { pesan: 2, stiker: 1, videoLirik: 0, downloader: 0, ai: 0, games: 0, mediaEfek: 0, broadcast: 0, dokumen: 0, rpg: 0, osint: 0, error: 0 });
  resetStatistik();
  assert.equal(ambilStatistik().pesan, 0);

  const simpan = process.env.OWNER_NUMBER;
  try {
    process.env.OWNER_NUMBER = '0812-3456-789';
    assert.equal(jidOwner(), '628123456789@s.whatsapp.net');
    assert.equal(pengirimAdalahOwner({ key: { remoteJid: '120@g.us', participant: '628123456789@s.whatsapp.net' } }), true);
    assert.equal(pengirimAdalahOwner({ key: { remoteJid: '628123456789@s.whatsapp.net' } }), true, 'chat pribadi owner (tanpa participant)');
    assert.equal(pengirimAdalahOwner({ key: { remoteJid: '120@g.us', participant: '628999@s.whatsapp.net' } }), false);
  } finally {
    if (simpan === undefined) delete process.env.OWNER_NUMBER; else process.env.OWNER_NUMBER = simpan;
  }
  assert.equal(pengirimAdalahOwner({ key: { remoteJid: '628123@s.whatsapp.net' } }), false, 'tanpa OWNER_NUMBER tidak ada owner');
});

test('handler: urutan tahap, short-circuit di true, fromMe dilewati, abaikan menghentikan batch', async () => {
  resetStatistik();
  const urutan = [];
  const buatDeps = (namaMenang) => {
    const deps = { prosesSebutanAFK: async () => { urutan.push('prosesSebutanAFK'); return false; } };
    for (const n of ['prosesGrup', 'prosesMenuPrivat', 'prosesStiker', 'prosesVideoLirik', 'prosesDownloader', 'prosesAI', 'prosesMediaEfek', 'prosesBroadcast', 'prosesGames', 'prosesJarvis', 'prosesSpam']) {
      deps[n] = async () => { urutan.push(n); return n === namaMenang; };
    }
    return deps;
  };
  const sock = sockPalsu();
  const msg = { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: 'halo' } };
  await prosesBatchPesan(sock, [msg], () => {}, buatDeps('prosesStiker'));
  assert.deepEqual(urutan, ['prosesGrup', 'prosesMenuPrivat', 'prosesStiker']);
  assert.equal(ambilStatistik().pesan, 1);

  urutan.length = 0;
  await prosesBatchPesan(sock, [msg], () => {}, buatDeps('prosesJarvis'));
  assert.ok(urutan.indexOf('prosesSebutanAFK') > urutan.indexOf('prosesBroadcast'), 'cek AFK setelah broadcast');
  assert.ok(urutan.indexOf('prosesSebutanAFK') < urutan.indexOf('prosesGames'), 'cek AFK sebelum games');
  assert.equal(urutan.at(-1), 'prosesJarvis');

  urutan.length = 0;
  const msgMe = { key: { remoteJid: '628123@s.whatsapp.net', fromMe: true }, message: { conversation: 'halo' } };
  await prosesBatchPesan(sock, [msgMe], () => {}, buatDeps('prosesJarvis'));
  assert.deepEqual(urutan, [], 'pesan sendiri dilewati');

  urutan.length = 0;
  await prosesBatchPesan(sock, [msg], () => {}, { ...buatDeps('prosesJarvis'), abaikan: () => true });
  assert.deepEqual(urutan, [], 'abaikan menghentikan batch lama');
  resetStatistik();
});

test('games: uraiDurasiRemind, acak kata & soal math konsisten', () => {
  assert.deepEqual(uraiDurasiRemind('30m matikan kompor'), { ms: 30 * 60000, teks: 'matikan kompor' });
  assert.equal(uraiDurasiRemind('45dtk ambil jemuran').ms, 45000);
  assert.equal(uraiDurasiRemind('2j rapat').ms, 2 * 3600000);
  assert.equal(uraiDurasiRemind('1 hari vitamin').ms, 86400000);
  assert.equal(uraiDurasiRemind('besok pagi'), null);

  const acak = acakKata('komputer');
  assert.equal([...String(acak)].sort().join(''), [...'komputer'].sort().join(''));
  assert.notEqual(acak, 'komputer');

  for (let i = 0; i < 30; i++) {
    const s = soalMath();
    assert.match(s.teks, /^[\d ×+÷− ]+$/);
    assert.ok(Number.isFinite(Number(s.jawaban)));
    // Verifikasi balik: ekspresi aman dievaluasi manual per operator.
    const ope = /(\d+) ([+×÷−]) (\d+)/.exec(s.teks);
    const [a, op, b] = [Number(ope[1]), ope[2], Number(ope[3])];
    const hasil = op === '+' ? a + b : op === '×' ? a * b : op === '÷' ? a / b : a - b;
    assert.equal(hasil, Number(s.jawaban));
  }
});

test('games: tebakkata mulai -> jawaban benar -> skor persisten & leaderboard', async () => {
  gameAktif.clear(); statusAFK.clear(); daftarRemind.clear();
  const grup = '888001@g.us';
  const sender = '628111@s.whatsapp.net';
  const sock = sockPalsu();
  assert.equal(await prosesGames(sock, msgGrupUji(grup, sender, '.tebakkata'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /TEBAK KATA/);
  const sesi = gameAktif.get(grup);
  assert.ok(sesi, 'game aktif tersimpan');
  // Mulai game kedua selagi aktif -> ditolak halus (tidak menimpa).
  assert.equal(await prosesGames(sock, msgGrupUji(grup, sender, '.math'), () => {}), true);
  assert.equal(gameAktif.get(grup).jenis, 'tebakkata');

  assert.equal(await prosesGames(sock, msgGrupUji(grup, sender, sesi.jawabanTampil), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /Benar!/);
  assert.equal(gameAktif.has(grup), false);
  assert.equal(getG(grup).skor_game[sender], 15, 'skor +15 tersimpan di groups_config');

  assert.equal(await prosesGames(sock, msgGrupUji(grup, sender, '.leaderboard'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /Leaderboard/);
  assert.equal(await prosesGames(sock, msgGrupUji(grup, sender, '.skorku'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /15 poin/);
});

test('games: family100 jawaban unik berpoin, dobel ditolak halus, selesai saat habis', async () => {
  gameAktif.clear();
  const grup = '888002@g.us';
  const a = '628111@s.whatsapp.net';
  const b = '628222@s.whatsapp.net';
  const sock = sockPalsu();
  gameAktif.set(grup, { jenis: 'family100', soal: 'Di dapur?', jawaban: ['kompor', 'panci'], sudahDitebak: new Set(), startedBy: a, timer: null });
  assert.equal(await prosesGames(sock, msgGrupUji(grup, a, 'kompor'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /Benar!/);
  assert.equal(await prosesGames(sock, msgGrupUji(grup, b, 'kompor'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /sudah ditebak/);
  assert.equal(await prosesGames(sock, msgGrupUji(grup, b, 'panci'), () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /SELESAI/);
  assert.equal(getG(grup).skor_game[a], 5);
  assert.equal(getG(grup).skor_game[b], 5);
  assert.equal(gameAktif.has(grup), false);
});

test('afk: pasang, notif saat di-mention (throttle), batal otomatis saat kirim pesan', async () => {
  statusAFK.clear();
  const grup = '888003@g.us';
  const orang = '628111@s.whatsapp.net';
  const sock = sockPalsu();
  assert.equal(await prosesGames(sock, msgGrupUji(grup, orang, '.afk sedang makan'), () => {}), true);
  assert.ok(ambilAFK(grup, orang));

  const msgMention = msgGrupUji(grup, '628222@s.whatsapp.net', 'halo @628111', [orang]);
  assert.equal(await prosesSebutanAFK(sock, msgMention, () => {}), true);
  assert.match(sock.sent.at(-1).payload.text, /sedang AFK/);
  assert.equal(await prosesSebutanAFK(sock, msgMention, () => {}), false, 'notif kedua dalam 60 dtk ditahan');

  // Orang AFK kirim pesan biasa -> batal otomatis.
  assert.equal(await prosesGames(sock, msgGrupUji(grup, orang, 'halo lagi'), () => {}), false);
  assert.equal(ambilAFK(grup, orang), null);

  assert.equal(await prosesGames(sock, msgGrupUji(grup, orang, '.afk'), () => {}), true);
  assert.equal(await prosesGames(sock, msgGrupUji(grup, orang, '.afk off'), () => {}), true);
  assert.equal(ambilAFK(grup, orang), null);
});

test('remind: timer menyala ke chat asal; cancelremind membatalkan', async (t) => {
  daftarRemind.clear();
  const terkirim = [];
  const sock = { sendMessage: async (jid, payload) => { terkirim.push({ jid, payload }); return {}; } };
  const grup = '888004@g.us';
  const sender = '628111@s.whatsapp.net';
  const id = buatRemind(sock, grup, sender, 'matikan kompor', 40);
  assert.ok(daftarRemind.has(id));
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(terkirim.length, 1);
  assert.match(terkirim[0].payload.text, /matikan kompor/);
  assert.equal(daftarRemind.has(id), false, 'remind terhapus setelah menyala');

  const id2 = buatRemind(sock, grup, sender, 'tidak jadi', 60000);
  const sock2 = sockPalsu();
  assert.equal(await prosesGames(sock2, msgGrupUji(grup, sender, '.cancelremind ' + id2), () => {}), true);
  assert.match(sock2.sent.at(-1).payload.text, /dibatalkan/);
  assert.equal(daftarRemind.has(id2), false);

  const sock3 = sockPalsu();
  assert.equal(await prosesGames(sock3, msgGrupUji(grup, sender, '.remind 30m matikan kompor'), () => {}), true);
  assert.match(sock3.sent.at(-1).payload.text, /Pengingat diatur/);
  daftarRemind.clear();
});

test('salat: ambil jadwal via fetch palsu & format teks Kemenag', async () => {
  const fetchPalsu = async (url) => {
    assert.match(url, /timingsByCity/);
    assert.match(url, /method=20/);
    return {
      data: {
        timings: { Imsak: '04:30:00', Fajr: '04:40:00', Sunrise: '05:55:00', Dhuhr: '11:50:00', Asr: '15:10:00', Maghrib: '17:45:00', Isha: '19:00:00' },
        date: { gregorian: { date: '07-12-2026' }, hijri: { day: '26', month: { en: 'Jumada al-thani' }, year: '1448' } }
      }
    };
  };
  const hasil = await ambilJadwalSalat('Bandung', { fetchJsonGet: fetchPalsu });
  const teks = teksJadwalSalat(hasil);
  assert.match(teks, /Jadwal Salat Bandung/);
  assert.match(teks, /Maghrib/);
  assert.match(teks, /17:45/);

  const sock = sockPalsu();
  const msg = { key: { remoteJid: '888005@g.us', participant: '628111@s.whatsapp.net' }, message: { conversation: '.salat Bandung' } };
  assert.equal(await prosesGames(sock, msg, () => {}, { fetchJsonGet: fetchPalsu }), true);
  assert.match(sock.sent.at(-1).payload.text, /Subuh/);
});

test('media efek: parsing meme/efek audio, bungkus teks & filter drawtext', () => {
  assert.deepEqual(uraiMeme('!meme Senin | Libur'), { atas: 'SENIN', bawah: 'LIBUR' });
  assert.deepEqual(uraiMeme('.meme satu baris saja'), { atas: 'SATU BARIS SAJA', bawah: '' });
  assert.equal(uraiMeme('!memes'), null);
  assert.equal(uraiEfekAudio('!nightcore').label, 'Nightcore');
  assert.match(uraiEfekAudio('.bass').filter(44100), /bass=g=20/);
  assert.match(uraiEfekAudio('!chipmunk').filter(48000), /atempo=0\.667/);

  assert.deepEqual(bungkusTeksMeme('satu dua tiga empat', 7), ['satu', 'dua', 'tiga', 'empat']);
  assert.deepEqual(bungkusTeksMeme('satu dua tiga empat', 9), ['satu dua', 'tiga', 'empat']);
  const filter = bangunFilterMeme({ lebar: 640, tinggi: 640, atas: 'ATAS', bawah: 'BAWAH PANJANG SEKALI', font: null });
  assert.match(filter, /drawtext=/);
  assert.match(filter, /expansion=none/);
  assert.match(filter, /fontcolor=white/);
  assert.match(filter, /fontcolor=black/);
});

test('broadcast: hanya owner, kirim ke semua grup, jadwal harian dibuat/dilihat/dihapus', async () => {
  jadwalBroadcast.clear();
  const daftarGrup = async () => ['111@g.us', '222@g.us'];
  const depsOwner = { adalahOwner: () => true, daftarGrup, tanpaDelay: true };
  const depsBukan = { adalahOwner: () => false, daftarGrup, tanpaDelay: true };
  const buatMsg = (conversation, jid = '628123456789@s.whatsapp.net') => ({ key: { remoteJid: jid }, message: { conversation } });

  const sockTolak = sockPalsu();
  assert.equal(await prosesBroadcast(sockTolak, buatMsg('.bcgc pengumuman'), () => {}, depsBukan), true);
  assert.match(sockTolak.sent.at(-1).payload.text, /hanya untuk \*Owner bot\*/);

  const sock = sockPalsu();
  assert.equal(await prosesBroadcast(sock, buatMsg('.bcgc pengumuman pertama'), () => {}, depsOwner), true);
  const keGrup = sock.sent.filter((s) => s.jid.endsWith('@g.us') && /BROADCAST OWNER/.test(s.payload.text || ''));
  assert.equal(keGrup.length, 2);
  assert.match(sock.sent.at(-1).payload.text, /2\/2.*berhasil/);

  assert.equal(await prosesBroadcast(sock, buatMsg('.jadwalbc 07:00 selamat pagi'), () => {}, depsOwner), true);
  assert.match(sock.sent.at(-1).payload.text, /Jadwal broadcast #\d+ diatur/);
  assert.equal(jadwalBroadcast.size, 1);
  assert.equal(await prosesBroadcast(sock, buatMsg('.jadwalbclist'), () => {}, depsOwner), true);
  assert.match(sock.sent.at(-1).payload.text, /07:00/);
  const idJadwal = [...jadwalBroadcast.keys()][0];
  assert.equal(await prosesBroadcast(sock, buatMsg('.jadwalbchapus ' + idJadwal), () => {}, depsOwner), true);
  assert.equal(jadwalBroadcast.size, 0);

  assert.equal(validasiJam('7:05'), '07:05');
  assert.equal(validasiJam('25:00'), null);
  const sekarang = new Date();
  const hhmm = String(sekarang.getHours()).padStart(2, '0') + ':' + String(sekarang.getMinutes()).padStart(2, '0');
  assert.equal(jadwalJatuh({ jam: hhmm, terakhirKirim: '' }, sekarang), true);
  assert.equal(jadwalJatuh({ jam: hhmm, terakhirKirim: tglLokal(sekarang) }, sekarang), false, 'sekali sehari saja');
  jadwalBroadcast.clear();
});

test('log owner: kirimLogKeOwner & deteksi bot masuk/keluar grup', async () => {
  const simpan = process.env.OWNER_NUMBER;
  try {
    process.env.OWNER_NUMBER = '08123456789';
    const sock = sockGrupWA();
    assert.equal(await kirimLogKeOwner(sock, 'uji log'), true);
    assert.equal(sock.sent.at(-1).jid, '628123456789@s.whatsapp.net');
    assert.match(sock.sent.at(-1).payload.text, /LOG BOT/);

    const sebelum = sock.sent.length;
    assert.equal(await logPerubahanKeanggotaanBot(sock, { id: JID_GRUP_UJI, participants: ['628222@s.whatsapp.net'], action: 'add', author: '628111@s.whatsapp.net' }, () => {}), false, 'bukan bot sendiri -> tidak dilog');
    assert.equal(sock.sent.length, sebelum);
    assert.equal(await logPerubahanKeanggotaanBot(sock, { id: JID_GRUP_UJI, participants: ['628999@s.whatsapp.net'], action: 'add', author: '628111@s.whatsapp.net' }, () => {}), true);
    assert.match(sock.sent.at(-1).payload.text, /dimasukkan/);
    assert.equal(await logPerubahanKeanggotaanBot(sock, { id: JID_GRUP_UJI, participants: [{ id: '628999:2@s.whatsapp.net' }], action: 'remove', author: '628100@s.whatsapp.net' }, () => {}), true);
    assert.match(sock.sent.at(-1).payload.text, /DIKELUARKAN/);
    assert.equal(digitPesertaBaris({ phoneNumber: '628111@s.whatsapp.net' }), '628111');
  } finally {
    if (simpan === undefined) delete process.env.OWNER_NUMBER; else process.env.OWNER_NUMBER = simpan;
  }
});

test('expired: grupSudahExpired/teksStatusExpired & .setexpired/.cehexpired via chat', async () => {
  const kemarin = new Date(); kemarin.setDate(kemarin.getDate() - 1);
  const besok = new Date(); besok.setDate(besok.getDate() + 1);
  assert.equal(grupSudahExpired({ expired_date: tglLokal(kemarin) }), true);
  assert.equal(grupSudahExpired({ expired_date: tglLokal(besok) }), false);
  assert.equal(grupSudahExpired({ expired_date: '' }), false);
  assert.equal(grupSudahExpired({ expired_date: 'bukan-tanggal' }), false);
  assert.match(teksStatusExpired({ expired_date: tglLokal(besok) }), /sisa \d+ hari/);
  assert.match(teksStatusExpired({ expired_date: '' }), /permanen/);

  updG(JID_GRUP_UJI, { expired_date: '' });
  const rSet = await jalankanGrup(sockGrupWA(), '.setexpired 2099-01-01');
  assert.match(rSet.terakhir.payload.text, /Masa aktif grup diatur sampai/);
  assert.equal(getG(JID_GRUP_UJI).expired_date, '2099-01-01');
  const rCek = await jalankanGrup(sockGrupWA(), '.cehexpired');
  assert.match(rCek.terakhir.payload.text, /2099-01-01/);
  const rInfo = await jalankanGrup(sockGrupWA(), '.infogrup');
  assert.match(rInfo.terakhir.payload.text, /Masa Aktif/);
  assert.match(rInfo.terakhir.payload.text, /2099-01-01/);
  const rFormat = await jalankanGrup(sockGrupWA(), '.setexpired 01-01-2099');
  assert.match(rFormat.terakhir.payload.text, /Format:/);
  await jalankanGrup(sockGrupWA(), '.setexpired off');
  assert.equal(getG(JID_GRUP_UJI).expired_date, '');
});

test('expired: pesan di grup habis masa aktif -> bot pamit lalu keluar', async () => {
  const kemarin = new Date(); kemarin.setDate(kemarin.getDate() - 2);
  const grupBaru = '120363888777@g.us';
  updG(grupBaru, { expired_date: tglLokal(kemarin), is_allowed: true });
  let keluarKe = null;
  const sock = sockGrupWA({ groupLeave: async (jid) => { keluarKe = jid; } });
  invalidasiMetadataGrup(grupBaru);
  const msg = {
    key: { remoteJid: grupBaru, participant: '628222@s.whatsapp.net', id: 'EXP-UJI-1' },
    message: { conversation: 'halo bot' }
  };
  assert.equal(await prosesGrup(sock, msg, () => {}), true);
  assert.equal(keluarKe, grupBaru);
  assert.ok(sock.sent.some((s) => /Masa aktif bot di grup ini berakhir/.test(s.payload.text || '')));
});

// --- v1.9: AI vision/ocr/transkrip/tts/auto, RPG XP+ekonomi, dokumen, brat/qc, dashboard, monitor, role ---
test('role: owner > moderator > user; premium hanya owner/moderator', () => {
  const simpanOwner = process.env.OWNER_NUMBER;
  const simpanMod = process.env.MODERATOR_NUMBERS;
  try {
    process.env.OWNER_NUMBER = '628100000001';
    process.env.MODERATOR_NUMBERS = '0812-0000-002, 628130000003';
    const msg = (n) => ({ key: { remoteJid: '120@g.us', participant: n + '@s.whatsapp.net' } });
    assert.equal(peranPengguna(msg('628100000001')), 'owner');
    assert.equal(peranPengguna(msg('628120000002')), 'moderator');
    assert.equal(peranPengguna(msg('628130000003')), 'moderator');
    assert.equal(peranPengguna(msg('628199999999')), 'user');
    assert.equal(punyaAksesPremium(msg('628100000001')), true);
    assert.equal(punyaAksesPremium(msg('628120000002')), true);
    assert.equal(punyaAksesPremium(msg('628199999999')), false);
  } finally {
    if (simpanOwner === undefined) delete process.env.OWNER_NUMBER; else process.env.OWNER_NUMBER = simpanOwner;
    if (simpanMod === undefined) delete process.env.MODERATOR_NUMBERS; else process.env.MODERATOR_NUMBERS = simpanMod;
  }
});

test('rpg xp: kurva level kuadratik konsisten & pangkat bertingkat', () => {
  assert.equal(levelDariXP(0), 1);
  assert.equal(levelDariXP(49), 1);
  assert.equal(levelDariXP(50), 2);
  assert.equal(levelDariXP(200), 3);
  for (let l = 1; l <= 15; l++) assert.equal(levelDariXP(xpMinimumLevel(l)), l);
  assert.equal(pangkatDariLevel(1), 'Newbie');
  assert.equal(pangkatDariLevel(5), 'Aktif');
  assert.equal(pangkatDariLevel(99), 'Legenda Grup');
});

test('rpg xp chat: +2/pesan dengan cooldown 60 dtk & notif naik level', async () => {
  xpTerakhirDiberi.clear();
  const grup = '888101@g.us';
  const sender = '628111@s.whatsapp.net';
  const sock = sockPalsu();
  simpanProgres(grup, sender, { xp: 49, koin: 10 });
  const m1 = msgGrupUji(grup, sender, 'halo');
  const hasil1 = await catatXPChat(sock, m1, { now: 1000000 });
  assert.equal(hasil1.xp, 51);
  assert.equal(hasil1.naikLevel, true);
  assert.ok(sock.sent.some((s) => /naik level ke \*2\*/.test(s.payload.text || '')));
  assert.equal(await catatXPChat(sock, m1, { now: 1001000 }), null, 'masih cooldown 60 dtk');
  const hasil3 = await catatXPChat(sock, m1, { now: 1065000 });
  assert.equal(hasil3.xp, 53);
  assert.equal(ambilProgres(grup, sender).xp, 53);
});

test('rpg xp chat: grup nonaktif / bot bukan admin tidak mendapat XP', async () => {
  xpTerakhirDiberi.clear();
  const grupNonaktif = '888103@g.us';
  const sender = '628111@s.whatsapp.net';
  const sock = sockPalsu();
  updG(grupNonaktif, { is_allowed: false });
  assert.equal(await catatXPChat(sock, msgGrupUji(grupNonaktif, sender, 'halo'), { now: 2000000 }), null);
  assert.equal((peekG(grupNonaktif).progres_pengguna || {})[sender], undefined, 'tanpa entri progres palsu');

  const grupBukanAdmin = '888104@g.us';
  const sockBukanAdmin = sockGrupWA({
    groupMetadata: async () => ({
      id: grupBukanAdmin, subject: 'Grup Bukan Admin',
      participants: [
        { id: '628111@s.whatsapp.net', admin: 'admin' },
        { id: '628999@s.whatsapp.net' }
      ]
    })
  });
  invalidasiMetadataGrup(grupBukanAdmin);
  assert.equal(await catatXPChat(sockBukanAdmin, msgGrupUji(grupBukanAdmin, sender, 'halo'), { now: 2000000 }), null);
  assert.equal(peekG(grupBukanAdmin), null, 'tidak membuat entri config untuk grup yang ditahan');
});

test('rpg ekonomi: daily/work cooldown, slot menang-kalah, transfer antar anggota', async () => {
  const grup = '888102@g.us';
  const a = '628111@s.whatsapp.net';
  const b = '628222@s.whatsapp.net';
  const sock = sockPalsu();
  const T = 1700000000000;
  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.daily'), () => {}, { now: T, rng: () => 0 }), true);
  assert.equal(ambilProgres(grup, a).koin, 500);
  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.daily'), () => {}, { now: T + 1000, rng: () => 0 }), true);
  assert.equal(ambilProgres(grup, a).koin, 500, 'daily kedua dalam jeda ditolak');
  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.work'), () => {}, { now: T + 2000, rng: () => 0 }), true);
  assert.equal(ambilProgres(grup, a).koin, 600);

  // Slot: semua simbol sama (rng 0) -> x5; campuran tetap -> x2; beda semua -> zonk.
  assert.equal(putarSlot(() => 0).pengali, 5);
  const seq = [0, 0.2, 0.99]; let i = 0;
  assert.equal(putarSlot(() => seq[i++ % 3]).pengali, 0);
  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.slot 100'), () => {}, { now: T + 3000, rng: () => 0 }), true);
  assert.match(sock.sent.at(-1).payload.text, /Menang/);
  assert.equal(ambilProgres(grup, a).koin, 600 - 100 + 500);

  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.transfer @628222 300'), () => {}, { now: T + 4000 }), true);
  // msgGrupUji tanpa mentionedJid di atas memakai argumen ke-4 kosong -> kirim ulang dengan mention:
  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.transfer @628222 300', [b]), () => {}, { now: T + 4000 }), true);
  assert.equal(ambilProgres(grup, a).koin, 700);
  assert.equal(ambilProgres(grup, b).koin, 300);

  assert.equal(await prosesRPG(sock, msgGrupUji(grup, a, '.saldo'), () => {}, {}), true);
  assert.match(sock.sent.at(-1).payload.text, /700 koin/);
  assert.equal(await prosesRPG(sockPalsu(), { key: { remoteJid: '628999@s.whatsapp.net' }, message: { conversation: '.daily' } }, () => {}, {}), true);
});

test('ai vision: panggilGeminiGambar menyertakan inlineData; routing jawabAIGambar', async () => {
  const tangkap = {};
  const fetchPalsu = async (url, body, headers) => {
    tangkap.body = body;
    return { candidates: [{ content: { parts: [{ text: 'Itu kucing.' }] } }] };
  };
  const teks = await panggilGeminiGambar('apa ini?', { buffer: Buffer.from('abc'), mimeType: 'image/png' }, { apiKey: 'k', fetchJsonPost: fetchPalsu });
  assert.equal(teks, 'Itu kucing.');
  const bagian = tangkap.body.contents[0].parts;
  assert.equal(bagian[0].text, 'apa ini?');
  assert.equal(bagian[1].inlineData.mimeType, 'image/png');
  assert.equal(Buffer.from(bagian[1].inlineData.data, 'base64').toString(), 'abc');

  const dipanggil = [];
  const hasil = await jawabAIGambar('p', 'ai', { buffer: Buffer.from('x'), mimeType: 'image/jpeg' }, {
    konfigurasi: { gemini: true, openai: true },
    panggilGeminiGambar: async () => { dipanggil.push('gemini'); return 'G'; },
    panggilOpenAIGambar: async () => { dipanggil.push('openai'); return 'O'; }
  });
  assert.deepEqual(dipanggil, ['gemini']);
  assert.equal(hasil.penyediaDipakai, 'Gemini');
});

test('ai vision handler: balas foto dengan .ai dan .ocr (deps palsu)', async () => {
  const unduhMedia = async () => Readable.from([Buffer.from('gambar-palsu')]);
  const sock = sockPalsu();
  const msgFoto = {
    key: { remoteJid: '628123@s.whatsapp.net' },
    message: { imageMessage: { caption: '.ai jelaskan gambar ini', mimetype: 'image/jpeg', fileLength: 12 } }
  };
  const deps = {
    unduhMedia, konfigurasi: { gemini: true, openai: false },
    panggilGeminiGambar: async (prompt, gambar) => {
      assert.match(prompt, /jelaskan gambar/);
      assert.equal(gambar.mimeType, 'image/jpeg');
      return 'Gambar kucing oren.';
    }
  };
  assert.equal(await prosesAI(sock, msgFoto, () => {}, deps), true);
  assert.match(sock.sent.at(-1).payload.text, /Vision/);
  assert.match(sock.sent.at(-1).payload.text, /kucing oren/);

  const sockOcr = sockPalsu();
  const msgOcr = {
    key: { remoteJid: '628124@s.whatsapp.net' },
    message: { imageMessage: { caption: '.ocr', mimetype: 'image/jpeg', fileLength: 12 } }
  };
  const depsOcr = { ...deps, panggilGeminiGambar: async (prompt) => { assert.match(prompt, /Ekstrak semua teks/); return 'TOTAL 50.000'; } };
  assert.equal(await prosesAI(sockOcr, msgOcr, () => {}, depsOcr), true);
  assert.match(sockOcr.sent.at(-1).payload.text, /TOTAL 50\.000/);

  const sockTanpaFoto = sockPalsu();
  assert.equal(await prosesAI(sockTanpaFoto, { key: { remoteJid: '628125@s.whatsapp.net' }, message: { conversation: '.ocr' } }, () => {}, deps), true);
  assert.match(sockTanpaFoto.sent.at(-1).payload.text, /OCR butuh foto/);
  assert.ok(uraiOcr('.ocr'));
  assert.equal(uraiOcr('.ocrx'), null);
});

test('transkrip & tts: handler dengan deps palsu', async () => {
  const sock = sockPalsu();
  const msgVn = {
    key: { remoteJid: '628123@s.whatsapp.net' },
    message: { audioMessage: { mimetype: 'audio/ogg', seconds: 3, fileLength: 10, caption: '.transkrip' } }
  };
  const deps = {
    unduhMedia: async () => Readable.from([Buffer.from('suara')]),
    transkripDanWhisper: async () => '1\n00:00:01,000 --> 00:00:02,000\nhalo dunia\n\n2\n00:00:02,000 --> 00:00:03,000\nbaris kedua'
  };
  assert.equal(await prosesAI(sock, msgVn, () => {}, deps), true);
  assert.match(sock.sent.at(-1).payload.text, /Transkrip/);
  assert.match(sock.sent.at(-1).payload.text, /halo dunia/);

  assert.deepEqual(uraiTts('.tts en: hello there'), { perintah: 'tts', bahasa: 'en', teks: 'hello there' });
  assert.ok(potongTts('kata '.repeat(100)).every((b) => b.length <= 180));
  const sockTts = sockPalsu();
  const msgTts = { key: { remoteJid: '628124@s.whatsapp.net' }, message: { conversation: '.tts halo dunia' } };
  assert.equal(await prosesAI(sockTts, msgTts, () => {}, { unduhTts: async () => Buffer.from('mp3-palsu') }), true);
  const kirimAudio = sockTts.sent.find((s) => s.payload.audio);
  assert.ok(kirimAudio, 'voice note TTS terkirim');
  assert.equal(kirimAudio.payload.audio.toString(), 'mp3-palsu');
});

test('aiauto: toggle per chat (admin di grup) & auto-reply tanpa perintah', async () => {
  const pribadi = '628920@s.whatsapp.net';
  const sock = sockPalsu();
  const depsAuto = { konfigurasi: { gemini: true, openai: false }, panggilGemini: async () => 'Halo juga!' };
  assert.equal(await prosesAutoAI(sock, { key: { remoteJid: pribadi }, message: { conversation: '.aiauto on' } }, () => {}, depsAuto), true);
  assert.equal(getG(pribadi).ai_auto, true);
  assert.equal(await prosesAutoAI(sock, { key: { remoteJid: pribadi }, message: { conversation: 'halo bot apa kabar' } }, () => {}, depsAuto), true);
  assert.match(sock.sent.at(-1).payload.text, /AI:\* Halo juga!/);

  const sockDiam = sockPalsu();
  assert.equal(await prosesAutoAI(sockDiam, { key: { remoteJid: pribadi }, message: { conversation: 'pesan lain' } }, () => {}, { konfigurasi: { gemini: false, openai: false }, tanpaRateLimit: true }), false);
  assert.equal(sockDiam.sent.length, 0, 'tanpa API key auto-reply diam saja');

  const grup = '888103@g.us';
  const sockGrup = sockPalsu();
  const msgGrup = (teks) => ({ key: { remoteJid: grup, participant: '628111@s.whatsapp.net' }, message: { conversation: teks } });
  assert.equal(await prosesAutoAI(sockGrup, msgGrup('.aiauto on'), () => {}, { cekAdmin: async () => false }), true);
  assert.match(sockGrup.sent.at(-1).payload.text, /Hanya admin grup/);
  assert.equal(await prosesAutoAI(sockGrup, msgGrup('.aiauto on'), () => {}, { cekAdmin: async () => true }), true);
  assert.equal(getG(grup).ai_auto, true);
});

test('dokumen: img2pdf & mergepdf dua tahap (deps palsu), komprespdf tanpa gs', async () => {
  assert.deepEqual(uraiPerintahDokumen('.mergepdf selesai'), { perintah: 'mergepdf', selesai: true });
  assert.equal(uraiPerintahDokumen('.img2pdf').perintah, 'img2pdf');
  pendingMerge.clear();
  const senderJid = '628123@s.whatsapp.net';
  const unduhMedia = async () => Readable.from([Buffer.from('isi-file')]);
  const deps = { unduhMedia };

  const sockFoto = sockPalsu();
  const msgFoto = { key: { remoteJid: senderJid }, message: { imageMessage: { caption: '.img2pdf', mimetype: 'image/jpeg', fileLength: 10 } } };
  const depsFoto = { ...deps, gambarJadiPdf: async (_in, out) => fs.writeFileSync(out, Buffer.from('%PDF-palsu')) };
  assert.equal(await prosesDokumen(sockFoto, msgFoto, () => {}, depsFoto), true);
  assert.equal(sockFoto.sent.at(-1).payload.mimetype, 'application/pdf');
  assert.equal(sockFoto.sent.at(-1).payload.document.toString(), '%PDF-palsu');

  const msgPdf = (nama) => ({
    key: { remoteJid: senderJid },
    message: { documentMessage: { mimetype: 'application/pdf', fileName: nama, fileLength: 10, caption: '.mergepdf' } }
  });
  const sock = sockPalsu();
  assert.equal(await prosesDokumen(sock, msgPdf('a.pdf'), () => {}, deps), true);
  assert.equal(await prosesDokumen(sock, msgPdf('b.pdf'), () => {}, deps), true);
  assert.match(sock.sent.at(-1).payload.text, /ke-2/);
  const depsGabung = { ...deps, gabungPdf: async (daftar, out) => { assert.equal(daftar.length, 2); fs.writeFileSync(out, Buffer.from('%PDF-gabungan')); } };
  assert.equal(await prosesDokumen(sock, { key: { remoteJid: senderJid }, message: { conversation: '.mergepdf selesai' } }, () => {}, depsGabung), true);
  assert.equal(sock.sent.at(-1).payload.document.toString(), '%PDF-gabungan');
  assert.equal(pendingMerge.size, 0);

  const sockGs = sockPalsu();
  const msgGs = { key: { remoteJid: senderJid }, message: { documentMessage: { mimetype: 'application/pdf', fileName: 'a.pdf', fileLength: 10, caption: '.komprespdf' } } };
  assert.equal(await prosesDokumen(sockGs, msgGs, () => {}, { ...deps, cekGs: async () => false }), true);
  assert.match(sockGs.sent.at(-1).payload.text, /ghostscript/);
  pendingMerge.clear();
});

test('brat/qc: parsing & filter stiker teks', () => {
  assert.deepEqual(uraiBrat('!brat halo dunia'), { teks: 'halo dunia' });
  assert.equal(uraiBrat('.brats'), null);
  assert.deepEqual(uraiQC('.qc'), { teks: '' });
  assert.match(bangunFilterBrat('halo dunia apa kabar', null), /drawtext=/);
  assert.match(bangunFilterBrat('halo dunia apa kabar', null), /expansion=none/);
  const filterQc = bangunFilterQC({ nama: 'Budi', pesan: 'halo semuanya apa kabar', waktu: '10:30', font: null });
  assert.match(filterQc, /drawbox=/);
  assert.match(filterQc, /Budi/);
  assert.match(filterQc, /halo/);
});

test('dashboard: api status butuh token, halaman memuat QR & grup, POST toggle bekerja', async (t) => {
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'token-uji',
    getState: () => ({ akun: 'akun_uji', status: 'ONLINE ✅', qr: 'qr-palsu-untuk-uji' }),
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const tanpaToken = await fetch(dasar + '/api/status', { redirect: 'manual' });
  assert.equal(tanpaToken.status, 401);
  const denganToken = await fetch(dasar + '/api/status?token=token-uji');
  assert.equal(denganToken.status, 200);
  const jsonStatus = await denganToken.json();
  assert.equal(jsonStatus.akun, 'akun_uji');
  assert.equal(jsonStatus.adaQr, true);
  assert.ok('statistik' in jsonStatus);

  const halaman = await (await fetch(dasar + '/?token=token-uji')).text();
  assert.match(halaman, /WA Bot Terminal — Dashboard/);
  assert.match(halaman, /data:image\/png;base64/);

  updG('888777@g.us', { ai_auto: false });
  const post = await fetch(dasar + '/grup?token=token-uji', {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jid=888777@g.us&field=ai_auto&value=1'
  });
  assert.equal(post.status, 302);
  assert.equal(getG('888777@g.us').ai_auto, true);

  updG('123456789@lid', { ai_auto: true });
  const daftarGrup = await (await fetch(dasar + '/api/groups?token=token-uji')).json();
  assert.ok(daftarGrup.some((g) => g.jid === '888777@g.us'));
  assert.ok(!daftarGrup.some((g) => String(g.jid).endsWith('@lid')), 'entri chat pribadi bukan grup');
});

test('dashboard: grup tempat bot BUKAN admin tidak tampil & toggle-nya ditolak', async (t) => {
  updG('111000@g.us', { ai_auto: false });
  updG('222000@g.us', { ai_auto: false });
  const sockBot = {
    user: { id: '628999@s.whatsapp.net' },
    groupFetchAllParticipating: async () => ({
      '111000@g.us': { id: '111000@g.us', participants: [{ id: '628999@s.whatsapp.net', admin: 'admin' }] },
      '222000@g.us': { id: '222000@g.us', participants: [{ id: '628999@s.whatsapp.net' }] }
    })
  };
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'token-uji',
    getState: () => ({ akun: 'akun_uji', status: 'ONLINE ✅' }),
    getSock: () => sockBot,
    log: () => {}
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const daftarGrup = await (await fetch(dasar + '/api/groups?token=token-uji')).json();
  assert.ok(daftarGrup.some((g) => g.jid === '111000@g.us'), 'grup bot-admin tampil');
  assert.ok(!daftarGrup.some((g) => g.jid === '222000@g.us'), 'grup bukan-admin tidak tampil');
  const halaman = await (await fetch(dasar + '/?token=token-uji')).text();
  assert.match(halaman, /hanya tempat bot ADMIN/);
  assert.ok(!halaman.includes('222000@g.us'), 'halaman tidak memuat grup bukan-admin');

  const postNonAdmin = await fetch(dasar + '/grup?token=token-uji', {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jid=222000@g.us&field=ai_auto&value=1'
  });
  assert.equal(postNonAdmin.status, 403);
  assert.equal(getG('222000@g.us').ai_auto, false);

  const postAdmin = await fetch(dasar + '/grup?token=token-uji', {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jid=111000@g.us&field=ai_auto&value=1'
  });
  assert.equal(postAdmin.status, 302);
  assert.equal(getG('111000@g.us').ai_auto, true);
});

test('dashboard kelola: atur grup lengkap via API, kirim pesan, jadwal, backup; bind terbuka tanpa token ditolak', async (t) => {
  assert.equal(validasiUpdateGrup({ anti_link: true }).update.anti_link, true);
  assert.ok(validasiUpdateGrup({ max_warns: 0 }).error);
  assert.ok(validasiUpdateGrup({ expired_date: '2030-02-30' }).error);
  assert.equal(validasiUpdateGrup({ expired_date: '2030-01-01' }).update.expired_date, '2030-01-01');

  updG('333444@g.us', { anti_link: false, max_warns: 3, welcome_msg: '' });
  const kiriman = [];
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: 'token-uji',
    getState: () => ({ akun: 'akun_uji', status: 'ONLINE ✅' }),
    log: () => {},
    kirimPesan: async (x) => { kiriman.push(x); return x.jumlah; },
    buatBackup: async () => ({ filePath: '/tmp/backup-uji.zip', jumlahBerkas: 3, ukuranByte: 99 })
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const postJson = async (path, body) => fetch(dasar + path + '?token=token-uji', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });

  const atur = await postJson('/api/grup', {
    jid: '333444@g.us',
    update: { anti_link: true, kick_link: true, max_warns: 7, welcome_msg: 'Selamat datang!', expired_date: '2031-05-05', badwords: 'kasar1, kasar2' }
  });
  assert.equal(atur.status, 200);
  const grupJson = await atur.json();
  assert.equal(grupJson.grup.anti_link, true);
  assert.equal(grupJson.grup.kick_link, true);
  assert.equal(getG('333444@g.us').max_warns, 7);
  assert.equal(getG('333444@g.us').welcome_msg, 'Selamat datang!');
  assert.equal(getG('333444@g.us').expired_date, '2031-05-05');
  assert.equal(getG('333444@g.us').badwords, 'kasar1, kasar2');

  const tidakValid = await postJson('/api/grup', { jid: '333444@g.us', update: { max_warns: 999 } });
  assert.equal(tidakValid.status, 400);
  assert.equal(getG('333444@g.us').max_warns, 7, 'update tidak valid tidak tersimpan');

  const simpanForm = await fetch(dasar + '/grup/simpan?token=token-uji', {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'jid=333444@g.us&anti_spam=1&max_warns=4&expired_date=&welcome_msg=Halo&leave_msg=&badwords='
  });
  assert.equal(simpanForm.status, 302);
  assert.equal(getG('333444@g.us').anti_spam, true);
  assert.equal(getG('333444@g.us').anti_link, false, 'checkbox yang tidak dicentang tersimpan OFF');
  assert.equal(getG('333444@g.us').max_warns, 4);

  const kirim = await postJson('/api/kirim-pesan', { target: '628123456789', pesan: 'halo dari dashboard', jumlah: 2 });
  assert.equal(kirim.status, 202);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(kiriman.length, 1);
  assert.equal(kiriman[0].pesan, 'halo dari dashboard');
  const kirimBuruk = await postJson('/api/kirim-pesan', { target: '123', pesan: 'x' });
  assert.equal(kirimBuruk.status, 400);

  const jadwal = await postJson('/api/jadwal', { jam: '06:30', pesan: 'pagi semua' });
  assert.equal(jadwal.status, 201);
  const jadwalJson = await jadwal.json();
  assert.equal(jadwalJson.jadwal.jam, '06:30');
  const hapusJadwalRes = await postJson('/api/jadwal/hapus', { id: jadwalJson.jadwal.id });
  assert.equal(hapusJadwalRes.status, 200);

  const bak = await postJson('/api/backup', {});
  assert.equal(bak.status, 200);
  assert.equal((await bak.json()).filePath, '/tmp/backup-uji.zip');

  const halaman = await (await fetch(dasar + '/?token=token-uji')).text();
  assert.match(halaman, /Kirim Pesan/);
  assert.match(halaman, /Broadcast ke Semua Grup/);
  assert.match(halaman, /Atur lengkap grup ini/);
  assert.match(halaman, /name="anti_link"/);

  await assert.rejects(
    buatServerDashboard({ port: 0, host: '0.0.0.0', token: '' }),
    /WA_DASHBOARD_TOKEN wajib/
  );
});

test('monitor: ambang stuck, jeda anti-restart-loop, dan restart hanya diminta sekali', async () => {
  _catatanSesi.clear();
  const akun = 'akun-monitor-uji';
  const T = 1700000000000;
  const dasar = { akun, statusBot: 'Terputus (menyambung ulang...)', sekarang: T, ambangMs: 5 * 60 * 1000, jedaRestartMs: 2 * 60 * 1000 };
  assert.equal(perluRestart(dasar), false, 'pertama terpantau: catat acuan saja');
  assert.equal(perluRestart({ ...dasar, sekarang: T + 4 * 60 * 1000 }), false);
  assert.equal(perluRestart({ ...dasar, sekarang: T + 6 * 60 * 1000 }), true);
  tandaiRestartDiminta(akun, T + 6 * 60 * 1000);
  assert.equal(perluRestart({ ...dasar, sekarang: T + 7 * 60 * 1000 }), false, 'dalam jeda anti-loop');
  assert.equal(perluRestart({ ...dasar, statusBot: 'ONLINE ✅', sekarang: T + 30 * 60 * 1000 }), false);

  _catatanSesi.clear();
  let jumlahRestart = 0;
  await periksaKesehatan({ akun, statusBot: 'Terputus', sekarang: T, restart: async () => { jumlahRestart++; } });
  const hasil = await periksaKesehatan({ akun, statusBot: 'Terputus', sekarang: T + 6 * 60 * 1000, restart: async () => { jumlahRestart++; }, ambangMs: 5 * 60 * 1000, jedaRestartMs: 2 * 60 * 1000 });
  assert.equal(hasil.restartDiminta, true);
  assert.equal(jumlahRestart, 1);
  _catatanSesi.clear();
});

test('menu WA memuat AI lanjutan, leveling RPG, dan dokumen', () => {
  const menu = teksMenuWA();
  assert.match(menu, /AI LANJUTAN/);
  assert.match(menu, /\.ocr/);
  assert.match(menu, /\.transkrip/);
  assert.match(menu, /LEVELING & EKONOMI RPG/);
  assert.match(menu, /\.daily/);
  assert.match(menu, /\.img2pdf/);
  assert.match(menu, /!brat/);
  assert.match(menu, /\.osint <username>/);
});

test('osint: validasi target & parsing perintah (username/email/kategori)', () => {
  assert.equal(validasiUsername('@johndoe_99'), 'johndoe_99');
  assert.equal(validasiUsername('a'), null);
  assert.equal(validasiUsername('nama dengan spasi'), null);
  assert.equal(validasiUsername('suntik;rm -rf'), null);
  assert.equal(validasiEmail('Nama@Contoh.COM'), 'nama@contoh.com');
  assert.equal(validasiEmail('bukan-email'), null);
  assert.deepEqual(uraiPerintahOsint('.osint johndoe'), { jenis: 'username', target: 'johndoe', sisa: '' });
  assert.deepEqual(uraiPerintahOsint('.osint email a@b.co'), { jenis: 'email', target: 'a@b.co', sisa: '' });
  assert.deepEqual(uraiPerintahOsint('.osintemail a@b.co'), { jenis: 'email', target: 'a@b.co', sisa: '' });
  assert.deepEqual(uraiPerintahOsint('!cekuser johndoe'), { jenis: 'username', target: 'johndoe', sisa: '' });
  assert.deepEqual(uraiPerintahOsint('.osint johndoe social,dev'), { jenis: 'username', target: 'johndoe', sisa: 'social,dev' });
  assert.equal(uraiPerintahOsint('.osintx johndoe'), null);
  assert.equal(uraiPerintahOsint('halo biasa'), null);
});

test('osint: format hasil memfilter Found/Registered & menghitung total', () => {
  const hasil = [
    { status: 'Found', site_name: 'GitHub', category: 'Dev', url: 'https://github.com/johndoe', extra: { name: 'John Doe', followers: '42' } },
    { status: 'Not Found', site_name: 'Reddit', category: 'Social', url: 'https://reddit.com/user/johndoe', extra: {} },
    { status: 'Registered', site_name: 'Instagram', category: 'Social', url: 'https://instagram.com/johndoe', extra: {} },
    { status: 'Error', site_name: 'TikTok', category: 'Social', url: 'https://tiktok.com/@johndoe', extra: {} }
  ];
  const teks = formatHasilOsint(hasil, 'johndoe');
  assert.match(teks, /Ditemukan\/didaftar di \*2 platform\* dari 4 yang diperiksa/);
  assert.match(teks, /GitHub/);
  assert.match(teks, /John Doe/);
  assert.ok(!teks.includes('Reddit'), 'Not Found tidak ditampilkan');
  assert.match(formatHasilOsint([], 'sepi'), /tidak ada yang ditemukan/);
});

test('osint: handler tanpa scanner memakai mode bawaan; dengan scanner palsu membalas ringkasan', async () => {
  _resetCacheDeteksi();
  const sockTanpa = sockPalsu();
  const msg = { key: { remoteJid: '628123@s.whatsapp.net' }, message: { conversation: '.osint johndoe' } };
  const fetchSemua404 = async (url) => url.includes('api.github.com')
    ? { status: 200, body: JSON.stringify({ login: 'johndoe', name: 'John Doe', followers: 7 }) }
    : { status: 404, body: 'not found' };
  assert.equal(await prosesOsint(sockTanpa, msg, () => {}, { deteksi: { ada: false }, fetchTeks: fetchSemua404 }), true);
  assert.match(sockTanpa.sent.at(-1).payload.text, /GitHub/);
  assert.match(sockTanpa.sent.at(-1).payload.text, /Mode bawaan JS/);
  _resetCacheDeteksi();

  const sock = sockPalsu();
  const deps = {
    deteksi: { ada: true, cara: 'binary', perintah: ['user-scanner'] },
    jalankanScan: async (target, jenis, opsi) => {
      assert.equal(target, 'johndoe');
      assert.equal(jenis, 'username');
      return {
        hasil: [
          { status: 'Found', site_name: 'GitHub', category: 'Dev', url: 'https://github.com/johndoe', extra: { name: 'John' } },
          { status: 'Not Found', site_name: 'Reddit', category: 'Social', url: '', extra: {} }
        ],
        fileJson: '/tmp/hasil_osint/johndoe.json'
      };
    }
  };
  assert.equal(await prosesOsint(sock, msg, () => {}, deps), true);
  assert.match(sock.sent.at(-1).payload.text, /GitHub/);
  assert.match(sock.sent.at(-1).payload.text, /1 platform/);

  const sockEmail = sockPalsu();
  const msgEmail = { key: { remoteJid: '628124@s.whatsapp.net' }, message: { conversation: '.osintemail a@b.co' } };
  assert.equal(await prosesOsint(sockEmail, msgEmail, () => {}, { ...deps, jalankanScan: async (t, j) => { assert.equal(j, 'email'); return { hasil: [], fileJson: '/tmp/x.json' }; } }), true);
});

test('osint: jalankanScanOsint menjalankan binary dengan argumen array & membaca JSON keluar', async () => {
  // Binary palsu: skrip shell kecil yang menulis JSON ke file -o seperti aslinya.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-osint-'));
  try {
    const stubPath = path.join(dir, 'user-scanner-palsu');
    fs.writeFileSync(stubPath, [
      '#!/bin/sh',
      'OUT=""',
      'while [ $# -gt 0 ]; do case "$1" in -o) OUT="$2"; shift 2;; *) shift;; esac; done',
      'printf \'[{"status":"Found","site_name":"GitHub","category":"Dev","url":"https://github.com/uji","extra":{}}]\' > "$OUT"',
      ''
    ].join('\n'));
    fs.chmodSync(stubPath, 0o755);
    const hasil = await jalankanScanOsint('uji', 'username', {}, {
      deteksi: { ada: true, cara: 'binary', perintah: [stubPath] }
    });
    assert.equal(hasil.hasil.length, 1);
    assert.equal(hasil.hasil[0].site_name, 'GitHub');
    assert.ok(fs.existsSync(hasil.fileJson));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // Jalur python-module: awalan [python3, '-m', 'user_scanner'] tidak boleh dobel.
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-osint2-'));
  try {
    const stubPy = path.join(dir2, 'python3-palsu');
    fs.writeFileSync(stubPy, [
      '#!/bin/sh',
      'if [ "$1" != "-m" ] || [ "$2" != "user_scanner" ]; then echo "awalan salah: $*" >&2; exit 9; fi',
      'shift 2',
      'OUT=""',
      'while [ $# -gt 0 ]; do case "$1" in -o) OUT="$2"; shift 2;; *) shift;; esac; done',
      'printf \'[{"status":"Found","site_name":"PyPI","category":"Dev","url":"https://pypi.org/user/uji","extra":{}}]\' > "$OUT"',
      ''
    ].join('\n'));
    fs.chmodSync(stubPy, 0o755);
    const hasil2 = await jalankanScanOsint('uji', 'username', {}, {
      deteksi: { ada: true, cara: 'python-module', perintah: [stubPy, '-m', 'user_scanner'] }
    });
    assert.equal(hasil2.hasil[0].site_name, 'PyPI');
  } finally {
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test('osint bawaan: klasifikasi Found/Not Found/Error per platform & daftar platform waras', async () => {
  assert.ok(PLATFORM_OSINT_BUILTIN.length >= 40, 'bawaan mencakup 40+ platform: ' + PLATFORM_OSINT_BUILTIN.length);
  for (const p of PLATFORM_OSINT_BUILTIN) {
    assert.ok(p.url.includes('{u}') && p.nama && p.kategori, 'entri waras: ' + JSON.stringify(p.nama));
  }
  const platforms = [
    { nama: 'GitHub', kategori: 'Dev', url: 'https://api.github.com/users/{u}', tipe: 'json', ada: (j) => Boolean(j && j.login) },
    { nama: 'Steam', kategori: 'Gaming', url: 'https://steamcommunity.com/id/{u}', tolak: ['The specified profile could not be found'] },
    { nama: 'YouTube', kategori: 'Social', url: 'https://youtube.com/@{u}' },
    { nama: 'X', kategori: 'Social', url: 'https://x.com/{u}' }
  ];
  const fetchPalsu = async (url) => {
    if (url.includes('api.github.com')) return { status: 200, body: JSON.stringify({ login: 'johndoe', followers: 3 }) };
    if (url.includes('steamcommunity')) return { status: 200, body: 'error: The specified profile could not be found.' };
    if (url.includes('youtube.com')) return { status: 404, body: 'not found' };
    return { status: 403, body: 'blocked' };
  };
  const hasil = await scanBawaanOsint('johndoe', { fetchTeks: fetchPalsu, platforms });
  const perNama = Object.fromEntries(hasil.map((h) => [h.site_name, h.status]));
  assert.equal(perNama.GitHub, 'Found');
  assert.equal(perNama.Steam, 'Not Found', 'penanda khas di body 200 = tidak ditemukan');
  assert.equal(perNama.YouTube, 'Not Found');
  assert.equal(perNama.X, 'Error', '403 pemblokiran = Error, bukan ditebak');

  const emailAda = await scanEmailBawaan('ada@contoh.com', { fetchTeks: async () => ({ status: 200, body: '' }) });
  assert.equal(emailAda[0].status, 'Found');
  assert.equal(emailAda[0].site_name, 'Gravatar');
  const emailTidak = await scanEmailBawaan('tidak@contoh.com', { fetchTeks: async () => ({ status: 404, body: '' }) });
  assert.equal(emailTidak[0].status, 'Not Found');

  // jalankanScanOsint tanpa deteksi -> mode bawaan otomatis.
  const scan = await jalankanScanOsint('johndoe', 'username', {}, {
    deteksi: { ada: false }, fetchTeks: fetchPalsu, platforms
  });
  // scanBawaanOsint memakai deps.platforms lewat jalankanScanOsint? Jalur
  // bawaan meneruskan deps apa adanya, jadi platforms palsu harus dipakai:
  assert.equal(scan.modeBawaan, true);
  assert.equal(scan.hasil.length, 4);
});

// --- Regresi v1.10.6: bug yang diperbaiki sampai ke akar ---------------------

test('util: suffix device tidak merusak identitas owner/moderator; JID divalidasi ketat; tanggalYmdValid', () => {
  assert.equal(normJid('62812:4@s.whatsapp.net'), '62812@s.whatsapp.net');
  assert.equal(nomorDariJid('62812:4@s.whatsapp.net'), '62812');
  assert.equal(jidDariTarget('62812@evil.com'), null, 'domain di luar WA ditolak');
  assert.equal(jidDariTarget('@g.us'), null);
  assert.equal(jidDariTarget('a@b@c'), null);
  assert.equal(jidDariTarget('status@broadcast'), 'status@broadcast');
  assert.equal(jidDariTarget('120363@g.us'), '120363@g.us');
  assert.equal(tanggalYmdValid('2026-02-31'), false, 'rollover Date ditolak');
  assert.equal(tanggalYmdValid('2026-02-29'), false, '2026 bukan tahun kabisat');
  assert.equal(tanggalYmdValid('2028-02-29'), true);
  assert.equal(tanggalYmdValid('2026-13-01'), false);

  const simpanOwner = process.env.OWNER_NUMBER;
  const simpanMod = process.env.MODERATOR_NUMBERS;
  try {
    process.env.OWNER_NUMBER = '628100000001';
    process.env.MODERATOR_NUMBERS = '628120000002';
    const msgDev = (n) => ({ key: { remoteJid: '120@g.us', participant: n + ':4@s.whatsapp.net' } });
    assert.equal(pengirimAdalahOwner(msgDev('628100000001')), true, 'owner dengan suffix :4 tetap dikenali (dulu digit device menempel ke nomor)');
    assert.equal(peranPengguna(msgDev('628120000002')), 'moderator');
    const tanpaDev = { key: { remoteJid: '120@g.us', participant: '628222@s.whatsapp.net' } };
    const denganDev = { key: { remoteJid: '120@g.us', participant: '628222:9@s.whatsapp.net' } };
    assert.equal(kunciPenggunaDariPesan(tanpaDev), kunciPenggunaDariPesan(denganDev), 'kunci cooldown sama dengan/tanpa suffix device');
  } finally {
    if (simpanOwner === undefined) delete process.env.OWNER_NUMBER; else process.env.OWNER_NUMBER = simpanOwner;
    if (simpanMod === undefined) delete process.env.MODERATOR_NUMBERS; else process.env.MODERATOR_NUMBERS = simpanMod;
  }
});

test('util ambilHttp: redirect diikuti sekali, redirect-loop & body raksasa ditolak', async (t) => {
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/loop-a') { res.writeHead(302, { Location: '/loop-b' }); return res.end(); }
    if (req.url === '/loop-b') { res.writeHead(302, { Location: '/loop-a' }); return res.end(); }
    if (req.url === '/sekali') { res.writeHead(302, { Location: '/tujuan' }); return res.end(); }
    if (req.url === '/besar') { res.writeHead(200); return res.end('x'.repeat(5000)); }
    res.writeHead(200); res.end('halo');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const dasar = 'http://127.0.0.1:' + server.address().port;
  const ok = await ambilHttp(dasar + '/sekali');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.toString('utf8'), 'halo');
  await assert.rejects(ambilHttp(dasar + '/loop-a'), /Too many redirects/);
  await assert.rejects(ambilHttp(dasar + '/besar', { maksByte: 100 }), /too large/i);
});

test('config grup: default skor/progres tidak dibagi antar-grup; expired tanggal tak nyata tidak me-rollover', () => {
  const ga = getG('990001@g.us');
  const gb = getG('990002@g.us');
  assert.notEqual(ga.skor_game, gb.skor_game, 'skor_game harus objek sendiri per grup');
  assert.notEqual(ga.progres_pengguna, gb.progres_pengguna);
  ga.skor_game['628111@s.whatsapp.net'] = 99;
  assert.deepEqual(getG('990002@g.us').skor_game, {}, 'mutasi grup A tidak bocor ke grup B');
  assert.equal(tanggalAkhirExpired({ expired_date: '2026-02-31' }), null);
  assert.equal(grupSudahExpired({ expired_date: '2026-02-31' }, new Date('2030-01-01')), false);
});

test('grup: pesan ephemeral berisi link tetap kena moderasi anti-link', async () => {
  updG(JID_GRUP_UJI, { is_allowed: true, anti_link: true, kick_link: false, warnings: {}, max_warns: 3 });
  const sock = sockGrupWA();
  invalidasiMetadataGrup(JID_GRUP_UJI);
  const msg = {
    key: { remoteJid: JID_GRUP_UJI, participant: '628222@s.whatsapp.net', id: 'EPH-ANTI-LINK' },
    message: { ephemeralMessage: { message: { conversation: 'cek https://example.com/ephemeral' } } }
  };
  assert.equal(await prosesGrup(sock, msg, () => {}), true);
  assert.ok(sock.sent.some((s) => /WARN \(1\/3\)/.test(s.payload.text || '')), 'link di dalam wrapper ephemeral terdeteksi (dulu lolos karena dibaca mentah)');
});

test('AI: .ai fallback ke OpenAI bila Gemini terkonfigurasi tapi gagal; error terakhir dilempar bila semua gagal', async () => {
  const hasil = await jawabAI('x', 'ai', {
    konfigurasi: { gemini: true, openai: true },
    panggilGemini: async () => { throw new Error('gemini down'); },
    panggilOpenAI: async () => 'jawaban openai'
  });
  assert.deepEqual(hasil, { teks: 'jawaban openai', penyediaDipakai: 'OpenAI' });
  await assert.rejects(jawabAI('x', 'ai', {
    konfigurasi: { gemini: true, openai: true },
    panggilGemini: async () => { throw new Error('gemini down'); },
    panggilOpenAI: async () => { throw new Error('openai down'); }
  }), /openai down/);
});

test('broadcast: kunci satu proses (kedua ditolak sibuk) + jadwal yang gagal kirim tidak ditandai terkirim', async () => {
  let lepas;
  const pintu = new Promise((r) => { lepas = r; });
  const sock = {
    sendMessage: async () => { await pintu; return {}; },
    groupFetchAllParticipating: async () => ({ '1@g.us': {}, '2@g.us': {} })
  };
  const berjalan = kirimBroadcast(sock, 'uji', () => {}, { tanpaDelay: true });
  const kedua = await kirimBroadcast(sock, 'uji2', () => {}, { tanpaDelay: true });
  assert.equal(kedua.sibuk, true, 'broadcast kedua selagi berjalan ditolak sibuk');
  assert.equal(broadcastSedangBerjalan(), true);
  lepas();
  const pertama = await berjalan;
  assert.equal(pertama.sukses, 2);
  assert.equal(broadcastSedangBerjalan(), false);

  const j = tambahJadwal('23:59', 'uji jadwal');
  try {
    const sockGagal = {
      sendMessage: async () => {},
      groupFetchAllParticipating: async () => { throw new Error('jaringan putus'); }
    };
    await assert.rejects(periksaJadwal(sockGagal, () => {}, new Date(2026, 0, 5, 23, 59, 0), {}), /jaringan putus/);
    assert.equal(jadwalBroadcast.get(j.id).terakhirKirim, '', 'jadwal gagal kirim boleh dicoba lagi (dulu langsung ditandai terkirim hari itu)');
  } finally {
    hapusJadwal(j.id);
  }
});

test('osint: deteksi negatif tidak di-cache permanen; Wikipedia missing = Not Found', async () => {
  _resetCacheDeteksi();
  const tidakAda = await cekUserScanner({ binary: '/bin/wa-bot-tidak-ada-xyz', python: '/bin/wa-bot-python-tidak-ada-xyz' });
  assert.equal(tidakAda.ada, false);
  const ada = await cekUserScanner({ binary: process.execPath });
  assert.equal(ada.ada, true, 'scanner yang baru terinstall terdeteksi tanpa restart (dulu negatifnya terkunci)');
  _resetCacheDeteksi();

  const wp = PLATFORM_OSINT_BUILTIN.find((p) => p.nama === 'Wikipedia');
  const hasil = await scanBawaanOsint('usernamehantu', {
    platforms: [wp],
    fetchTeks: async () => ({ status: 200, body: JSON.stringify({ query: { users: [{ name: 'usernamehantu', missing: '' }] } }) })
  });
  assert.equal(hasil[0].status, 'Not Found', 'users berisi entri missing bukan berarti akun ada');
});

test('dashboard: token </script> tidak breakout, POST lintas-origin 403, kirim dobel 409, badwords custom aman, body raksasa 413', async (t) => {
  const tokenUji = 'tok</script><script>alert(1)</script>';
  let lepasKirim;
  const pintuKirim = new Promise((r) => { lepasKirim = r; });
  const dash = await buatServerDashboard({
    port: 0, host: '127.0.0.1', token: tokenUji,
    getState: () => ({ akun: '<img src=x onerror=alert(1)>', status: 'ONLINE' }),
    log: () => {},
    kirimPesan: async () => { await pintuKirim; return 1; }
  });
  t.after(() => dash.server.close());
  const dasar = 'http://127.0.0.1:' + dash.port;
  const q = '?token=' + encodeURIComponent(tokenUji);
  assert.equal(tokenSama('abc', 'abc'), true);
  assert.equal(tokenSama('abc', 'abcd'), false);

  const halaman = await (await fetch(dasar + '/' + q)).text();
  assert.ok(!halaman.includes('</script><script>alert(1)'), 'token tidak bisa keluar dari elemen script');
  assert.ok(!halaman.includes('<img src=x onerror'), 'nama akun selalu di-escape');
  assert.ok(!halaman.includes('el.innerHTML'), 'statusLine memakai textContent');

  const csrf = await fetch(dasar + '/api/jadwal' + q, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    body: JSON.stringify({ jam: '07:00', pesan: 'x' })
  });
  assert.equal(csrf.status, 403, 'POST lintas-origin ditolak walau token benar (token di query bisa bocor via situs lain)');

  const kirim1 = await fetch(dasar + '/api/kirim-pesan' + q, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: '628123456789', pesan: 'halo', jumlah: 1 })
  });
  assert.equal(kirim1.status, 202);
  const kirim2 = await fetch(dasar + '/api/kirim-pesan' + q, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: '628123456789', pesan: 'halo lagi', jumlah: 1 })
  });
  assert.equal(kirim2.status, 409, 'klik dua kali tidak menggandakan pengiriman');
  lepasKirim();
  await new Promise((r) => setTimeout(r, 20));

  updG('444555@g.us', { badwords: 'kataA, kataB', anti_toxic: false });
  const atur = await fetch(dasar + '/api/grup' + q, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jid: '444555@g.us', update: { anti_toxic: true } })
  });
  assert.equal(atur.status, 200);
  assert.equal(getG('444555@g.us').badwords, 'kataA, kataB', 'menyalakan anti-toxic tidak menimpa badwords custom tersimpan');

  const besar = await fetch(dasar + '/api/jadwal' + q, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jam: '07:00', pesan: 'x'.repeat(200000) })
  });
  assert.equal(besar.status, 413);
});

test('backup: dua backup pada detik yang sama tidak saling menimpa', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-bot-backup-'));
  try {
    const dirSesi = path.join(root, 'sesi');
    fs.mkdirSync(dirSesi, { recursive: true });
    fs.writeFileSync(path.join(dirSesi, 'creds.json'), '{}');
    const opsi = {
      dirSesi,
      fileConfig: path.join(root, 'tidak-ada.json'),
      fileEnv: null,
      dirKeluar: path.join(root, 'backup'),
      tanggal: new Date(2026, 0, 5, 12, 30, 45)
    };
    const a = await buatBackup(opsi);
    const b = await buatBackup(opsi);
    assert.notEqual(a.filePath, b.filePath, 'nama berkas kedua diberi sufiks');
    assert.ok(fs.existsSync(a.filePath) && fs.existsSync(b.filePath), 'kedua berkas utuh');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('QR terminal ringkas: Braille 2x4 lebih kecil dan matriks tetap sesuai QR asli', () => {
  const teks = '2@' + 'a'.repeat(180) + ',1';
  const QRCode = require('qrcode');
  const qr = QRCode.create(teks, { errorCorrectionLevel: 'L' });
  const ukuran = qr.modules.size;
  const margin = 4;
  const total = ukuran + margin * 2;

  const polos = renderQrBraille(teks, { ansi: false, margin });
  const baris = polos.split('\n');
  const lebar = Math.ceil(total / 2);
  assert.equal(baris.length, Math.ceil(total / 4));
  assert.ok(lebar <= 31, 'QR login harus sekitar 31 kolom, bukan ~63 kolom: ' + lebar);
  assert.ok(baris.length <= 16, 'QR login harus sekitar 16 baris, bukan ~33 baris: ' + baris.length);

  // Rekonstruksi modul dari sel Braille: mode polos memakai titik untuk modul
  // terang, sehingga celah gelap = modul gelap.
  const bitPosisi = [
    [0, 0, 0x01], [0, 1, 0x02], [0, 2, 0x04], [0, 3, 0x40],
    [1, 0, 0x08], [1, 1, 0x10], [1, 2, 0x20], [1, 3, 0x80]
  ];
  for (let y = 0; y < baris.length; y++) {
    const sel = [...baris[y]];
    assert.equal(sel.length, lebar);
    for (let x = 0; x < lebar; x++) {
      const kode = sel[x] === ' ' ? 0 : sel[x].codePointAt(0) - 0x2800;
      for (const [dx, dy, mask] of bitPosisi) {
        const r = y * 4 + dy;
        const c = x * 2 + dx;
        if (r >= total || c >= total) continue;
        const titik = Boolean(kode & mask);
        const rr = r - margin;
        const cc = c - margin;
        const diDalam = rr >= 0 && cc >= 0 && rr < ukuran && cc < ukuran;
        const gelapHarapan = diDalam ? Boolean(qr.modules.get(rr, cc)) : false;
        assert.equal(titik, !gelapHarapan, `modul QR (${rr},${cc}) tidak cocok`);
      }
    }
  }

  const berwarna = renderQrBraille(teks, { ansi: true, margin }).split('\n');
  assert.equal(berwarna.length, baris.length);
  for (const b of berwarna) {
    assert.match(b, /^\x1b\[30;47m.*\x1b\[0m$/);
    const polosBaris = b.replace(/\x1b\[[0-9;]*m/g, '');
    assert.equal([...polosBaris].length, lebar);
  }
});

test('tui aplikasi: menggambar QR Braille berwarna tetap satu blok tanpa terbungkus', () => {
  const { bungkusLog } = require('../tui_aplikasi');
  const qr = renderQrBraille('2@contoh-qr-login', { ansi: true });
  assert.deepEqual(bungkusLog(qr, 40), qr.split('\n'));
});


test('util sesi: WA_SESSION_DIR, fallback HOME gagal, dan path eksplisit gagal jelas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-session-path-'));
  try {
    const homeBukanFolder = path.join(root, 'home-file');
    fs.writeFileSync(homeBukanFolder, 'x');
    const dipilih = tentukanDirSesi({ homeDir: homeBukanFolder, rootDir: path.join(root, 'project'), tmpDir: path.join(root, 'tmp') });
    assert.equal(dipilih, path.join(root, 'project', 'wa-sesi-pribadi'));
    assert.equal(fs.statSync(dipilih).isDirectory(), true);

    const envLama = process.env.WA_SESSION_DIR;
    process.env.WA_SESSION_DIR = path.join(root, 'env-sessions');
    try {
      assert.equal(dirSesiEfektif(), path.join(root, 'env-sessions'));
      assert.deepEqual(kandidatDirSesi({ homeDir: path.join(root, 'home'), rootDir: path.join(root, 'project'), abaikanEnv: true }).slice(0, 1), [path.join(root, 'home', 'wa-sesi-pribadi')]);
    } finally {
      if (envLama === undefined) delete process.env.WA_SESSION_DIR;
      else process.env.WA_SESSION_DIR = envLama;
    }

    const file = path.join(root, 'not-a-dir');
    fs.writeFileSync(file, 'x');
    assert.throws(() => tentukanDirSesi({ dir: file }), /WA_SESSION_DIR tidak bisa ditulis/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('util stream: tolak media melewati batas sebelum menggabungkan seluruh buffer', async () => {
  let potonganDibaca = 0;
  async function* potongan() {
    potonganDibaca++;
    yield Buffer.alloc(1024 * 1024);
    potonganDibaca++;
    yield Buffer.alloc(1024 * 1024);
    potonganDibaca++;
    yield Buffer.alloc(1);
  }
  await assert.rejects(streamKeBuffer(potongan(), 1024 * 1024), /melebihi batas ukuran yang diizinkan/);
  assert.equal(potonganDibaca, 2, 'stream dihentikan ketika chunk kedua melewati batas');
});


test('dashboard env: prioritas WA_DASHBOARD_PORT, fallback PORT/SERVER_PORT, host publik mensyaratkan token', () => {
  assert.equal(portDashboardDariEnv({ WA_DASHBOARD_PORT: '3210', PORT: '4567' }), 3210);
  assert.equal(portDashboardDariEnv({ WA_DASHBOARD_PORT: 'invalid', PORT: '4567' }), 4567);
  assert.equal(portDashboardDariEnv({ SERVER_PORT: '5678' }), 5678);
  assert.equal(portDashboardDariEnv({ PORT: '70000' }), 3000);
  assert.equal(hostDashboardDariEnv({}), '127.0.0.1');
  assert.equal(hostDashboardDariEnv({ WA_DASHBOARD_TOKEN: 'secret' }), '0.0.0.0');
  assert.equal(hostDashboardDariEnv({ WA_DASHBOARD_HOST: '127.0.0.1', WA_DASHBOARD_TOKEN: 'secret' }), '127.0.0.1');
});
