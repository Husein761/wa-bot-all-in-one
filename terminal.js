const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('readline');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const { kirimPesanAman } = require('./opsi1_pesan');
const { prosesStiker } = require('./opsi2_stiker');
const { loadG, getG, updG, prosesGrup, prosesMemberGrup, prosesPesanDihapus } = require('./opsi3_grup');
const { getSystemStatus, getPublicIP, getWikipedia, getCuaca, hitungMatematika, prosesJarvis } = require('./opsi4_jarvis');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const tanya = (q) => new Promise((res) => rl.question(q, res));

const SESSIONS_DIR = path.join(os.homedir(), 'wa-sesi-pribadi');
if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });

let sock = null;
let apiConfig = null;
let akunAktif = null;
let statusBot = 'Menghubungkan di latar belakang...';
let menuSudahJalan = false;
let metodeLogin = null;
let nomorPairing = null;
let sudahMintaKode = false;
let sedangGantiAkun = false;
let perluLoginBaru = false;

function kirimViaCloudAPI(phoneId, token, target, teks) {
  return new Promise((resolve, reject) => {
    const nomorTujuan = target.replace(/[^0-9]/g, '');
    const payload = JSON.stringify({
      messaging_product: 'whatsapp',
      to: nomorTujuan,
      type: 'text',
      text: { body: teks }
    });

    const req = https.request({
      hostname: 'https://facebook.com',
      path: '/v21.0/' + phoneId + '/messages',
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(JSON.parse(data));
        else reject(new Error('HTTP ' + res.statusCode + ': ' + data));
      });
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function cetakHeader() {
  console.log('\n====================================================');
  console.log('       🤖 WA BOT TERMINAL - ALL-IN-ONE (JSON)       ');
  console.log('====================================================');
  console.log(' Akun Aktif     : ' + (akunAktif || '-'));
  console.log(' Status Koneksi : ' + statusBot);
  console.log('----------------------------------------------------');
  console.log(' [1] Opsi 1 : Kirim Pesan Berantai (Anti-Banned)');
  console.log(' [2] Opsi 2 : Info & Status Stiker (!s & !a)');
  console.log(' [3] Opsi 3 : Manajemen Grup Custom (Per-Grup)');
  console.log(' [4] Opsi 4 : J.A.R.V.I.S Assistant & Tools (No Key)');
  console.log(' [5] Opsi 5 : Ganti / Tambah Akun WhatsApp');
  console.log(' [6] Refresh Status Koneksi');
  console.log(' [0] Keluar');
  console.log('====================================================');
}

async function pilihAtauBuatAkun() {
  const daftarAkun = fs.readdirSync(SESSIONS_DIR).filter(f => fs.statSync(path.join(SESSIONS_DIR, f)).isDirectory());
  if (daftarAkun.length === 1 && !akunAktif) return daftarAkun[0];

  console.log('\n====================================================');
  console.log('         👥 PILIH ATAU TAMBAH AKUN WHATSAPP         ');
  console.log('====================================================');
  daftarAkun.forEach((nama, i) => {
    console.log(' [' + (i + 1) + '] ' + nama + (nama === akunAktif ? ' (Aktif)' : ''));
  });
  console.log(' [+] Ketik NAMA BARU untuk menambah akun baru');
  console.log('====================================================');

  const input = (await tanya('Pilih nomor akun atau ketik nama baru: ')).trim();
  const idx = parseInt(input, 10);
  if (!isNaN(idx) && idx >= 1 && idx <= daftarAkun.length) return daftarAkun[idx - 1];
  return input.replace(/[^a-zA-Z0-9_-]/g, '_') || 'akun_' + Date.now();
}

async function menuOpsi1() {
  if (!statusBot.includes('ONLINE')) return console.log('\n⚠️ Tunggu sampai status ONLINE (pilih [6] untuk cek status).');
  console.log('\n--- [OPSI 1: KIRIM PESAN AMAN] ---');
  const target = await tanya('Nomor Tujuan (628xxx) / ID Grup : ');
  const pesan = await tanya('Isi Pesan                       : ');
  const jml = parseInt(await tanya('Jumlah Kirim (default 1)        : '), 10) || 1;
  if (!target || !pesan) return;

  if (apiConfig) {
    console.log('⏳ Mengirim via WhatsApp Cloud API...');
    for (let i = 1; i <= jml; i++) {
      try {
        await kirimViaCloudAPI(apiConfig.phoneId, apiConfig.token, target.trim(), pesan.trim());
        console.log('[CLOUD API] (' + i + '/' + jml + ') Terkirim ke ' + target.trim());
      } catch (e) {
        console.log('❌ Gagal kirim API:', e.message);
      }
      if (i < jml) await new Promise(r => setTimeout(r, 3000));
    }
    console.log('✅ Selesai!');
  } else if (sock) {
    console.log('⏳ Mengirim...');
    await kirimPesanAman(sock, target.trim(), pesan.trim(), jml, console.log);
    console.log('✅ Selesai!');
  }
}

async function menuOpsi2() {
  console.log('\n--- [OPSI 2: STIKER & STIKER BERSUARA] ---');
  console.log(' • Balas / kirim FOTO dengan caption : !s');
  console.log(' • Balas / kirim VIDEO (<25 dtk)     : !a');
}

async function menuOpsi3() {
  if (apiConfig) return console.log('\nℹ️ Fitur manajemen grup otomatis khusus untuk login mode QR / Pairing Code.');
  if (!statusBot.includes('ONLINE')) return console.log('\n⚠️ Tunggu sampai status ONLINE (pilih [6] untuk cek status).');
  console.log('\n--- [OPSI 3: MANAJEMEN GRUP CUSTOM] ---');
  console.log('⏳ Mengambil daftar grup...');
  const gs = await Promise.race([
    sock.groupFetchAllParticipating().catch(() => ({})),
    new Promise(r => setTimeout(() => r({}), 4000))
  ]);
  Object.values(gs).forEach((g) => getG(g.id, g.subject));

  const daftar = Object.values(loadG());
  if (!daftar.length) return console.log('Belum ada grup terdeteksi.');

  daftar.forEach((g, idx) => {
    console.log(' [' + (idx + 1) + '] ' + g.group_name + ' | Aktif:' + (g.is_allowed ? 'YA' : 'TIDAK') + ' | Link:' + (g.anti_link ? 'ON' : 'OFF') + ' | Fwd:' + (g.anti_forward ? 'ON' : 'OFF') + ' | Virtex:' + (g.anti_virtex ? 'ON' : 'OFF') + ' | MaxWarn:' + g.max_warns);
  });

  const pilih = parseInt(await tanya('\nPilih nomor grup (0 batal): '), 10);
  if (!pilih || pilih < 1 || pilih > daftar.length) return;

  const g = daftar[pilih - 1];
  const aktif = (await tanya('Aktifkan Bot? (y/n) [' + (g.is_allowed ? 'y' : 'n') + ']: ')).toLowerCase();
  const link = (await tanya('Anti-Link? (y/n) [' + (g.anti_link ? 'y' : 'n') + ']: ')).toLowerCase();
  const fwd = (await tanya('Anti-Forward? (y/n) [' + (g.anti_forward ? 'y' : 'n') + ']: ')).toLowerCase();
  const vtx = (await tanya('Anti-Virtex? (y/n) [' + (g.anti_virtex ? 'y' : 'n') + ']: ')).toLowerCase();
  const warn = await tanya('Max Warn [' + g.max_warns + ']: ');
  const bad = await tanya('Badwords [' + (g.badwords || '-') + ']: ');
  const wel = await tanya('Welcome [' + g.welcome_msg + ']: ');

  updG(g.group_jid, {
    is_allowed: aktif ? aktif === 'y' : g.is_allowed,
    anti_link: link ? link === 'y' : g.anti_link,
    anti_forward: fwd ? fwd === 'y' : g.anti_forward,
    anti_virtex: vtx ? vtx === 'y' : g.anti_virtex,
    max_warns: warn ? parseInt(warn, 10) : g.max_warns,
    badwords: bad !== '' ? bad : g.badwords,
    welcome_msg: wel !== '' ? wel : g.welcome_msg
  });
  console.log('✅ Pengaturan grup tersimpan!');
}

async function menuOpsi4Jarvis() {
  console.log('\n--- [OPSI 4: J.A.R.V.I.S ASSISTANT & TOOLS] ---');
  console.log(' [1] Cek Kondisi Sistem (CPU, RAM, Uptime)');
  console.log(' [2] Cek Alamat IP Publik');
  console.log(' [3] Pencarian Wikipedia');
  console.log(' [4] Cek Cuaca Kota');
  console.log(' [5] Kalkulator Cepat');
  console.log(' [6] Buat QR Code di Terminal');
  console.log(' [0] Kembali');

  const sub = (await tanya('Pilih sub-menu Jarvis [0-6]: ')).trim();
  if (sub === '1') console.log('\n' + getSystemStatus());
  else if (sub === '2') console.log('\n' + (await getPublicIP()));
  else if (sub === '3') {
    const q = await tanya('Kata kunci Wikipedia: ');
    if (q) console.log('\n' + (await getWikipedia(q)));
  } else if (sub === '4') {
    const k = await tanya('Nama Kota: ');
    if (k) console.log('\n' + (await getCuaca(k)));
  } else if (sub === '5') {
    const r = await tanya('Rumus (contoh 25 * 4 + 10): ');
    if (r) console.log('\n' + hitungMatematika(r));
  } else if (sub === '6') {
    const t = await tanya('Teks atau Link untuk QR Code: ');
    if (t) {
      console.log('');
      qrcode.generate(t, { small: true });
    }
  }
}

async function menuOpsi5GantiAkun() {
  const akunTujuan = await pilihAtauBuatAkun();
  if (akunTujuan === akunAktif) return console.log('ℹ️ Akun "' + akunTujuan + '" sudah aktif.');

  console.log('\n🔄 Beralih ke akun "' + akunTujuan + '"...');
  sedangGantiAkun = true;
  menuSudahJalan = false;
  metodeLogin = null;
  nomorPairing = null;
  sudahMintaKode = false;
  apiConfig = null;
  statusBot = 'Menghubungkan...';

  if (sock) {
    try { sock.end(undefined); } catch (_) {}
    sock = null;
  }

  akunAktif = akunTujuan;
  sedangGantiAkun = false;
  await start();
}

async function loopMenu() {
  if (menuSudahJalan) return;
  menuSudahJalan = true;
  while (menuSudahJalan) {
    cetakHeader();
    const pilihan = (await tanya('Pilih menu [0-6]: ')).trim();
    if (pilihan === '1') await menuOpsi1();
    else if (pilihan === '2') await menuOpsi2();
    else if (pilihan === '3') await menuOpsi3();
    else if (pilihan === '4') await menuOpsi4Jarvis();
    else if (pilihan === '5') {
      await menuOpsi5GantiAkun();

break;
} else if (pilihan === '6') continue;
else if (pilihan === '0') process.exit(0);
}
}
async function start() {
if (!akunAktif) akunAktif = await pilihAtauBuatAkun();
const sessionPath = path.join(SESSIONS_DIR, akunAktif);
if (!fs.existsSync(sessionPath)) fs.mkdirSync(sessionPath, { recursive: true });
const apiConfigPath = path.join(sessionPath, 'api_config.json');
if (fs.existsSync(apiConfigPath)) {
apiConfig = JSON.parse(fs.readFileSync(apiConfigPath, 'utf8'));
statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
loopMenu();
return;
}
const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
perluLoginBaru = !state.creds.registered;
if (perluLoginBaru && !metodeLogin) {
console.log('\n====================================================');
console.log('   🔐 TAUTKAN AKUN BARU: ' + akunAktif.toUpperCase());
console.log('====================================================');
console.log(' [1] Scan QR Code');
console.log(' [2] Pairing Code (Nomor HP)');
console.log(' [3] WhatsApp Business Cloud API (Token & Phone ID)');
console.log('====================================================');
metodeLogin = (await tanya('Pilih metode [1, 2, atau 3]: ')).trim();
if (metodeLogin === '3') {
const phoneId = (await tanya('Masukkan Phone Number ID (dari Meta Developer) : ')).trim();
const token = (await tanya('Masukkan Access Token WhatsApp API              : ')).trim();
apiConfig = { phoneId, token };
fs.writeFileSync(apiConfigPath, JSON.stringify(apiConfig, null, 2));
statusBot = 'ONLINE (WhatsApp Cloud API) ✅';
console.log('\n✅ Kredensial WhatsApp Cloud API berhasil disimpan!');
loopMenu();
return;
} else if (metodeLogin === '2') {
const inputNo = await tanya('Masukkan Nomor WA Bot (awalan 62, contoh 628123456789): ');
nomorPairing = inputNo.replace(/[^0-9]/g, '');
} else {
metodeLogin = '1';
}
}
sock = makeWASocket({
auth: state,
logger: pino({ level: 'silent' }),
browser: Browsers.ubuntu('Chrome'),
printQRInTerminal: false,
syncFullHistory: false,
markOnlineOnConnect: false,
connectTimeoutMs: 20000
});
sock.ev.on('creds.update', saveCreds);
if (!perluLoginBaru) {
loopMenu();
}
sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
if (sedangGantiAkun) return;
if (qr && perluLoginBaru) {
if (metodeLogin === '1') {
console.log('\n📷 Scan QR Code untuk akun [' + akunAktif + ']:\n');
qrcode.generate(qr, { small: true });
} else if (metodeLogin === '2' && nomorPairing && !sudahMintaKode) {
sudahMintaKode = true;
setTimeout(async () => {
try {
const code = await sock.requestPairingCode(nomorPairing);
const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
console.log('\n====================================================');
console.log(' 🔑 KODE PAIRING (' + akunAktif + ') : ' + formatted);
console.log('====================================================\n');
} catch (err) {
console.log('❌ Gagal meminta kode pairing:', err.message);
sudahMintaKode = false;
}
}, 1500);
}
}
if (connection === 'close') {
if (sedangGantiAkun) return;
statusBot = 'Terputus (Menyambung ulang...)';
sudahMintaKode = false;
if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) start();
} else if (connection === 'open') {
statusBot = 'ONLINE ✅';
if (perluLoginBaru) {
perluLoginBaru = false;
console.log('\n✅ Berhasil terhubung dengan akun [' + akunAktif + ']!');
loopMenu();
}
}
});
sock.ev.on('group-participants.update', (u) => prosesMemberGrup(sock, u));
sock.ev.on('messages.update', (u) => prosesPesanDihapus(sock, u));
sock.ev.on('messages.upsert', async ({ messages }) => {
for (const m of messages) {
if (!m.message || m.key.fromMe) continue;
if (await prosesGrup(sock, m, () => {})) continue;
if (await prosesStiker(sock, m, () => {})) continue;
if (await prosesJarvis(sock, m, () => {})) continue;
}
});
}
start();
