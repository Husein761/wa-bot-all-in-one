const os = require('os');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { ambilHttp, pengirimAdalahOwner } = require('./util');
const { ambilMetadataGrup, sameUser } = require('./opsi3_grup');
const { prosesAgenCerdas, jalankanRencana, UMPAN_BALIK } = require('./jarvis_agent');

// Lewat ambilHttp bersama (batas redirect/byte/timeout di satu tempat).
// Parameter redirects lama dipertahankan demi kompatibilitas pemanggil lama.
async function fetchText(url, _redirects = 0) {
  const res = await ambilHttp(url, {
    timeoutMs: 10000,
    maksByte: 2000000,
    headers: { 'User-Agent': 'WA-Jarvis-Bot/1.0' }
  });
  return res.body.toString('utf8');
}

function formatDurasi(detik) {
  detik = Math.max(0, Math.floor(detik || 0));
  const hari = Math.floor(detik / 86400);
  const jam = Math.floor((detik % 86400) / 3600);
  const menit = Math.floor((detik % 3600) / 60);
  const sisa = detik % 60;
  const bagian = [];
  if (hari) bagian.push(hari + ' hari');
  if (jam) bagian.push(jam + ' jam');
  if (menit) bagian.push(menit + ' menit');
  bagian.push(sisa + ' detik');
  return bagian.join(' ');
}

function getSystemStatus() {
  const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
  const usedMem = ((os.totalmem() - os.freemem()) / 1024 / 1024 / 1024).toFixed(2);
  const cpus = os.cpus();
  const memProses = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);

  return [
    '*🖥️ STATUS SISTEM J.A.R.V.I.S*',
    '• OS / Platform : ' + os.type() + ' (' + os.arch() + ')',
    '• CPU           : ' + (cpus[0]?.model || 'Unknown') + ' (' + cpus.length + ' Core)',
    '• RAM Terpakai  : ' + usedMem + ' GB / ' + totalMem + ' GB',
    '• RAM Proses Bot: ' + memProses + ' MB',
    '• Uptime Sistem : ' + formatDurasi(os.uptime()),
    '• Uptime Bot    : ' + formatDurasi(process.uptime()),
    '• Waktu Server  : ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
  ].join('\n');
}

async function getPublicIP() {
  try {
    const ip = await fetchText('https://api.ipify.org/?format=text');
    if (!ip.trim()) throw new Error('empty response');
    return '🌐 *Alamat IP Publik Server:* ' + ip.trim();
  } catch (e) {
    return '❌ Gagal mengambil IP publik.';
  }
}

async function getWikipedia(query) {
  const ringkas = (json) => {
    const teks = json.extract.length > 3500 ? json.extract.slice(0, 3500) + '…' : json.extract;
    return '*📚 WIKIPEDIA: ' + json.title + '*\n\n' + teks;
  };
  try {
    const slug = encodeURIComponent(query.trim().replace(/\s+/g, '_'));
    const json = JSON.parse(await fetchText('https://id.wikipedia.org/api/rest_v1/page/summary/' + slug));
    if (json.extract) return ringkas(json);
    throw new Error('tidak ada extract');
  } catch (_) {
    // Judul tidak pas persis -> cari dulu lewat API pencarian, ambil hasil teratas.
    try {
      const cari = JSON.parse(await fetchText(
        'https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
        encodeURIComponent(query.trim()) + '&format=json&srlimit=1'
      ));
      const judul = cari.query?.search?.[0]?.title;
      if (!judul) return '❌ Artikel "' + query + '" tidak ditemukan di Wikipedia.';
      const json = JSON.parse(await fetchText(
        'https://id.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(judul.replace(/\s+/g, '_'))
      ));
      if (json.extract) return ringkas(json);
      return '❌ Artikel "' + query + '" tidak ditemukan di Wikipedia.';
    } catch (e) {
      return '❌ Gagal mencari di Wikipedia.';
    }
  }
}

async function getCuaca(kota) {
  const gagal = '❌ Gagal mengambil data cuaca untuk "' + kota + '".';
  try {
    const raw = await fetchText('https://wttr.in/' + encodeURIComponent(kota.trim()) + '?format=j1&lang=id');
    const json = JSON.parse(raw);
    const skrg = json.current_condition?.[0];
    if (!skrg) throw new Error('data kosong');
    const langit = skrg.weatherDesc?.[0]?.value || '-';
    return [
      '🌦️ *Cuaca ' + kota.trim() + ' (saat ini)*',
      '• Kondisi  : ' + langit,
      '• Suhu     : ' + skrg.temp_C + '°C (terasa ' + skrg.FeelsLikeC + '°C)',
      '• Kelembapan: ' + skrg.humidity + '%',
      '• Angin    : ' + skrg.windspeedKmph + ' km/jam' + (skrg.winddir16Point ? ' (' + skrg.winddir16Point + ')' : ''),
      '• Teramati : ' + (skrg.observation_time || '-') + ' UTC'
    ].join('\n');
  } catch (_) {
    try {
      const hasil = await fetchText('https://wttr.in/' + encodeURIComponent(kota.trim()) + '?format=3&lang=id');
      return hasil.trim() ? '🌦️ *Info Cuaca:* ' + hasil.trim() : gagal;
    } catch (e) {
      return gagal;
    }
  }
}

// Kalkulator parser aman (tanpa Function/eval): tokenizer + recursive descent.
// Mendukung + - * / % ** (atau ^), kurung, unary minus, desimal koma/titik,
// dan fungsi sqrt/abs/floor/ceil/round.
function hitungMatematika(ekspresi) {
  if (!ekspresi || ekspresi.length > 200) return '❌ Rumus terlalu panjang (maks 200 karakter). Contoh: !hitung 25 * 4 + 10';
  const sumber = String(ekspresi).replace(/(\d),(\d)/g, '$1.$2').replace(/\^/g, '**');
  const FUNGSI = { sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round };
  let pos = 0;
  const intip = () => sumber[pos] || '';
  function loncatSpasi() { while (pos < sumber.length && /\s/.test(sumber[pos])) pos++; }
  function parseExpr(depth) {
    if (depth > 50) throw new Error('terlalu dalam');
    let v = parseTerm(depth);
    for (;;) {
      loncatSpasi();
      if (intip() === '+') { pos++; v += parseTerm(depth); }
      else if (intip() === '-') { pos++; v -= parseTerm(depth); }
      else return v;
    }
  }
  function parseTerm(depth) {
    let v = parseFactor(depth);
    for (;;) {
      loncatSpasi();
      const c = intip();
      if (c === '*' && sumber[pos + 1] !== '*') { pos++; v *= parseFactor(depth); }
      else if (c === '/') { pos++; const p = parseFactor(depth); if (p === 0) throw new Error('bagi nol'); v /= p; }
      else if (c === '%') { pos++; const p = parseFactor(depth); if (p === 0) throw new Error('bagi nol'); v %= p; }
      else return v;
    }
  }
  function parseFactor(depth) {
    const basis = parseUnary(depth);
    loncatSpasi();
    if (sumber.startsWith('**', pos)) { pos += 2; return basis ** parseFactor(depth + 1); }
    return basis;
  }
  function parseUnary(depth) {
    loncatSpasi();
    if (intip() === '-') { pos++; return -parseUnary(depth + 1); }
    if (intip() === '+') { pos++; return parseUnary(depth + 1); }
    return parsePrimary(depth);
  }
  function parsePrimary(depth) {
    loncatSpasi();
    const c = intip();
    if (c === '(') {
      pos++;
      const v = parseExpr(depth + 1);
      loncatSpasi();
      if (intip() !== ')') throw new Error('kurung tidak tutup');
      pos++;
      return v;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(sumber.slice(pos));
      if (!m) throw new Error('angka tidak valid');
      pos += m[0].length;
      return parseFloat(m[0]);
    }
    if (/[a-zA-Z]/.test(c)) {
      const m = /^[a-zA-Z]+/.exec(sumber.slice(pos));
      const nama = m[0].toLowerCase();
      if (!FUNGSI[nama]) throw new Error('fungsi tidak dikenal: ' + nama);
      pos += m[0].length;
      loncatSpasi();
      if (intip() !== '(') throw new Error('fungsi butuh kurung');
      pos++;
      const arg = parseExpr(depth + 1);
      loncatSpasi();
      if (intip() !== ')') throw new Error('kurung tidak tutup');
      pos++;
      return FUNGSI[nama](arg);
    }
    throw new Error('karakter tidak valid: ' + (c || 'akhir'));
  }
  try {
    const hasil = parseExpr(0);
    loncatSpasi();
    if (pos < sumber.length) throw new Error('sisa rumus tidak valid');
    if (typeof hasil !== 'number' || !Number.isFinite(hasil)) return '❌ Hasil tidak valid (misal: bagi dengan nol).';
    const tampil = Math.abs(hasil) < 1e-9 ? 0 : Number(hasil.toPrecision(12));
    return '🧮 *Hasil:* ' + sumber.trim() + ' = *' + tampil + '*';
  } catch (e) {
    return '❌ Rumus matematika tidak valid (' + e.message + '). Contoh: !hitung 25 * 4 + 10';
  }
}

function getJoke() {
  const jokes = [
    'Kenapa programmer lebih suka mode gelap? Karena cahaya menarik bug!',
    'Ada 10 jenis orang di dunia: yang paham bilangan biner dan yang tidak.',
    'Error 404: Motivasi kerja tidak ditemukan pada hari Senin.',
    'Programmer tidak pernah menua, mereka hanya naik versi.',
    'Kenapa laptop panas? Dia sedang menjalankan Windows... eh, pikirannya sendiri.',
    'Debugging: seni membuang bug yang kemarin kamu tulis dengan percaya diri.',
    'Kenapa HTML sulit? Karena ia bisa menampar situs lain setiap saat... (markup siapa?)',
    'Sudah makan? Belum, masih menunggu compilation selesai.'
  ];
  return '😄 *J.A.R.V.I.S Joke:*\n' + jokes[Math.floor(Math.random() * jokes.length)];
}

// =====================================================================
// FITUR BONUS (tanpa API key): waktu, base64, konversi, terjemahan,
// fakta/quote lokal, dan info IP publik yang lebih detail.
// =====================================================================
function getWaktu() {
  const sekarang = new Date();
  const fmt = (tz) => new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: tz
  }).format(sekarang);
  return [
    '*🕐 WAKTU SEKARANG*',
    '• WIB  (Asia/Jakarta) : ' + fmt('Asia/Jakarta'),
    '• WITA (Asia/Makassar): ' + fmt('Asia/Makassar'),
    '• WIT  (Asia/Jayapura): ' + fmt('Asia/Jayapura')
  ].join('\n');
}

function encodeBase64(teks) {
  if (!teks) return '❌ Teks kosong. Contoh: !base64 halo dunia';
  return '🔐 *Base64:* ' + Buffer.from(String(teks), 'utf8').toString('base64');
}

function decodeBase64(teks) {
  const bersih = String(teks || '').replace(/\s+/g, '');
  if (!bersih || !/^[A-Za-z0-9+/]+={0,2}$/.test(bersih) || bersih.length % 4 === 1) {
    return '❌ Bukan Base64 yang valid. Contoh: !unbase64 aGFsbyBkdW5pYQ==';
  }
  try {
    return '🔓 *Hasil decode:* ' + Buffer.from(bersih, 'base64').toString('utf8');
  } catch (e) {
    return '❌ Gagal men-decode Base64 tersebut.';
  }
}

const SATUAN = {
  panjang: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, kaki: 0.3048, ft: 0.3048, yard: 0.9144, mil: 1609.344, mi: 1609.344 },
  berat: { g: 0.001, kg: 1, ton: 1000, ons: 0.1, lb: 0.45359237 },
  waktu: { detik: 1, dtk: 1, s: 1, menit: 60, jam: 3600, hari: 86400, minggu: 604800 },
  data: { b: 1, kb: 1024, mb: 1048576, gb: 1073741824 }
};
const SUHU = ['c', 'celcius', 'f', 'fahrenheit', 'k', 'kelvin', 'r', 'reamur'];
function konversiSatuan(input) {
  const token = String(input || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const contoh = 'Contoh: !konversi 10 km m | !konversi 100 c f | !konversi 1 jam detik';
  if (token.length < 3) return '❌ Format salah. ' + contoh;
  const nilai = parseFloat(token[0].replace(',', '.'));
  const dari = token[1];
  const ke = token[2];
  if (!Number.isFinite(nilai)) return '❌ Angka di awal tidak valid. ' + contoh;
  const tampil = (v) => Number(v.toPrecision(12)).toLocaleString('id-ID', { maximumFractionDigits: 6 });
  // Suhu: konversi khusus lewat Celsius sebagai jembatan.
  if (SUHU.includes(dari) && SUHU.includes(ke)) {
    const norm = (u) => (u === 'celcius' ? 'c' : u === 'fahrenheit' ? 'f' : u === 'kelvin' ? 'k' : u === 'reamur' ? 'r' : u);
    const d = norm(dari);
    const k = norm(ke);
    const keC = (v) => (d === 'c' ? v : d === 'f' ? (v - 32) * 5 / 9 : d === 'k' ? v - 273.15 : v * 5 / 4);
    const c = keC(nilai);
    const hasil = k === 'c' ? c : k === 'f' ? c * 9 / 5 + 32 : k === 'k' ? c + 273.15 : c * 4 / 5;
    return '🌡️ ' + tampil(nilai) + ' ' + dari + ' = *' + tampil(hasil) + ' ' + ke + '*';
  }
  for (const [kategori, tabel] of Object.entries(SATUAN)) {
    if (tabel[dari] !== undefined && tabel[ke] !== undefined) {
      const hasil = nilai * tabel[dari] / tabel[ke];
      return '📐 ' + tampil(nilai) + ' ' + dari + ' = *' + tampil(hasil) + ' ' + ke + '* (' + kategori + ')';
    }
  }
  return '❌ Satuan tidak dikenal / beda kategori. ' + contoh;
}

async function translateText(teks, target = 'id') {
  const t = String(teks || '').trim();
  const tujuan = String(target || 'id').trim().toLowerCase();
  if (!t) return '❌ Teks kosong. Contoh: !tr en halo dunia';
  if (!/^[a-z]{2,3}(-[a-z]{2})?$/.test(tujuan)) return '❌ Kode bahasa tujuan tidak valid. Contoh: !tr en halo dunia';
  try {
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' +
      encodeURIComponent(tujuan) + '&dt=t&q=' + encodeURIComponent(t.slice(0, 1800));
    const json = JSON.parse(await fetchText(url));
    const hasil = (json[0] || []).map((seg) => seg[0] || '').join('').trim();
    const dari = json[2] || '?';
    if (hasil) return '🌐 *Terjemahan* (' + dari + ' → ' + tujuan + '):\n' + hasil;
    throw new Error('hasil kosong');
  } catch (_) {
    // Fallback MyMemory (gratis tanpa key) bila endpoint utama dibatasi/diblokir.
    // Sumbernya diasumsikan Indonesia bila tujuan bukan Indonesia, sebaliknya Inggris.
    try {
      const sumberAsumsi = tujuan === 'id' ? 'en' : 'id';
      const url2 = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(t.slice(0, 1800)) +
        '&langpair=' + encodeURIComponent(sumberAsumsi + '|' + tujuan);
      const json2 = JSON.parse(await fetchText(url2));
      const hasil2 = json2.responseData?.translatedText?.trim();
      if (hasil2 && Number(json2.responseStatus) === 200) {
        return '🌐 *Terjemahan* (' + sumberAsumsi + ' → ' + tujuan + '):\n' + hasil2;
      }
      return '❌ Terjemahan tidak ditemukan untuk bahasa "' + tujuan + '".';
    } catch (e) {
      return '❌ Gagal menerjemahkan. Coba lagi nanti.';
    }
  }
}

const FAKTA = [
  'Madu tidak pernah basi — wadah madu berusia 3.000 tahun yang ditemukan di makam Mesir masih bisa dimakan.',
  'Gurita punya tiga jantung, dan dua di antaranya berhenti berdetak saat berenang.',
  'Satu-satunya planet yang suhunya lebih panas daripada Merkurius justru Venus, karena atmosfernya memerangkap panas.',
  'Di Swiss, sudah menjadi ilegal memelihara hanya satu guinea pig — dianggap kejam karena hewan sosial.',
  'Sambaran petir lima kali lebih panas dari permukaan Matahari (sekitar 30.000 K).',
  'Kentang pertama yang ditanam di luar angkasa meluncur bersama pesawat ulang-alik Columbia pada 1996.',
  'Suara burung hantu tidak bisa diputar ulang secara akurat dari ingatan manusia — dan mereka tidak bisa berkedip.',
  'Banana adalah buah berbiji secara botani, sedangkan stroberi bukan buah sejati (buah aksesori).',
  'Jam di GPS satelit harus dikoreksi relativitas Einstein: tanpa itu, posisi bisa meleset ~10 km per hari.',
  'Air panas bisa membeku lebih cepat daripada air dingin dalam kondisi tertentu — efek Mpemba.',
  'Jerapah tidur hanya sekitar 30 menit sampai 2 jam per hari, sering sambil berdiri.',
  'Kode QR diciptakan pada 1994 di Jepang untuk melacak suku cadang mobil.'
];
function getFakta() {
  return '🧠 *Fakta Acak:*\n' + FAKTA[Math.floor(Math.random() * FAKTA.length)];
}

const KUTIPAN = [
  '"Satu-satunya cara melakukan pekerjaan besar adalah mencintai apa yang kamu lakukan." — Steve Jobs',
  '"Kesuksesan adalah kemampuan untuk melangkah dari kegagalan ke kegagalan tanpa kehilangan semangat." — Winston Churchill',
  '"Belajarlah dari kemarin, hiduplah untuk hari ini, berharaplah untuk besok." — Albert Einstein',
  '"Kegagalan adalah bumbu yang memberi rasa pada kesuksesan." — Truman Capote',
  '"Cara terbaik memprediksi masa depan adalah menciptakannya." — Alan Kay',
  '"Sedikit kemajuan setiap hari bisa menambahkan hasil yang besar." — diatribusikan ke filsuf Yunani',
  '"Jangan takut lambat, takutlah berhenti." — pepatah Tiongkok',
  '"Imajinasi lebih penting daripada pengetahuan." — Albert Einstein'
];
function getQuote() {
  return '💬 *Quote Hari Ini:*\n' + KUTIPAN[Math.floor(Math.random() * KUTIPAN.length)];
}

async function getIpInfo(target) {
  try {
    let ip = String(target || '').trim();
    if (!ip) ip = (await fetchText('https://api.ipify.org/?format=text')).trim();
    if (!/^[a-zA-Z0-9.-]+$/.test(ip)) return '❌ Target IP/domain tidak valid.';
    const json = JSON.parse(await fetchText('https://ipapi.co/' + encodeURIComponent(ip) + '/json/'));
    if (json.error) return '❌ Info IP tidak ditemukan untuk "' + ip + '".';
    return [
      '🌐 *Info IP:* ' + (json.ip || ip),
      '• ISP / Org : ' + (json.org || '-'),
      '• Kota      : ' + (json.city || '-') + (json.region ? ', ' + json.region : ''),
      '• Negara    : ' + (json.country_name || '-') + (json.country ? ' (' + json.country + ')' : ''),
      '• Zona waktu: ' + (json.timezone || '-'),
      '• ASN       : ' + (json.asn || '-')
    ].join('\n');
  } catch (e) {
    return '❌ Gagal mengambil info IP.';
  }
}

// ---------- Agen J.A.R.V.I.S lokal (di perangkat) -------------------------
// !jarvis <teks>  -> agen native (offline) atau Ollama lokal bila aktif
// !diagnosa       -> doctor instalasi
// !perbaiki       -> perbaiki masalah otomatis
// Aksi berisiko (kirim/spam/broadcast/kick/ubah file) butuh balasan YA.
const PENDING_TTL_MS = 120000;
const pendingKonfirmasi = new Map(); // pengirim -> { langkah, waktu }

function teksMasuk(msg) {
  const mc = (msg && msg.message) || {};
  return String(mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();
}

function potongTeks(teks, maks = 4000) {
  const s = String(teks || '');
  return s.length > maks ? s.slice(0, maks) + '\n… (dipotong)' : s;
}

async function buatKonteksWA(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const pengirim = msg.key.participant || msg.key.participantPn || jid;
  const owner = pengirimAdalahOwner(msg);
  let adminGrup = false;
  if (jid && String(jid).endsWith('@g.us')) {
    try {
      const meta = await ambilMetadataGrup(sock, jid);
      const part = meta?.participants?.find((p) => sameUser(p, pengirim));
      adminGrup = part?.admin === 'admin' || part?.admin === 'superadmin';
    } catch (_) {}
  }
  return {
    sock, msg, jid, pengirim, owner, adminGrup, dariWA: true, log,
    getStatus: () => ({
      status: sock && sock.user ? 'ONLINE ✅' : 'Belum terhubung',
      akun: sock && sock.user && sock.user.id ? String(sock.user.id).split(':')[0] : '-'
    }),
    konfirmasi: async () => 'tunda'
  };
}

async function tanganiAgenWA(sock, msg, teks, log, opsi = {}) {
  const jid = msg.key.remoteJid;
  const ctx = await buatKonteksWA(sock, msg, log);
  if (!ctx.owner && !ctx.adminGrup) {
    await sock.sendMessage(jid, { text: '⛔ Perintah J.A.R.V.I.S ini khusus owner bot (isi OWNER_NUMBER di .env) atau admin grup untuk pengaturan grup.' }, { quoted: msg });
    return true;
  }
  const hasil = await prosesAgenCerdas(teks, ctx, Object.assign({ log }, opsi));
  if (hasil && hasil.tertunda && Array.isArray(hasil.langkah)) {
    pendingKonfirmasi.set(ctx.pengirim, { langkah: hasil.langkah, waktu: Date.now() });
  }
  await sock.sendMessage(jid, { text: potongTeks(hasil && hasil.teks ? hasil.teks : '✅ Selesai.') }, { quoted: msg });
  log('[OPSI 4 - JARVIS] agen (' + (hasil && hasil.mesin ? hasil.mesin : 'native') + '): ' + String(teks).slice(0, 80));
  return true;
}

async function prosesJarvis(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();

  // Balasan konfirmasi untuk aksi berisiko yang tertunda (YA / BATAL).
  const pengirim = msg.key.participant || msg.key.participantPn || jid;
  const tertunda = pendingKonfirmasi.get(pengirim);
  if (tertunda) {
    if (Date.now() - tertunda.waktu > PENDING_TTL_MS) {
      pendingKonfirmasi.delete(pengirim);
    } else if (/^(ya|yes|lanjut|lanjutkan|oke|ok)$/i.test(txt)) {
      pendingKonfirmasi.delete(pengirim);
      const ctx = await buatKonteksWA(sock, msg, log);
      const hasil = await jalankanRencana({ langkah: tertunda.langkah }, ctx, { dikonfirmasi: true });
      await sock.sendMessage(jid, { text: potongTeks(hasil.teks) }, { quoted: msg });
      return true;
    } else if (/^(batal|tidak|no|gak|nggak|cancel)$/i.test(txt)) {
      pendingKonfirmasi.delete(pengirim);
      await sock.sendMessage(jid, { text: '⏹️ Aksi dibatalkan.' }, { quoted: msg });
      return true;
    }
  }

  if (!/^[!./]/.test(txt)) return false;

  const args = txt.slice(1).split(/\s+/);
  const cmd = args[0].toLowerCase();
  const prm = args.slice(1).join(' ');

  if (cmd === 'sysinfo') {
    await sock.sendMessage(jid, { text: getSystemStatus() }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Cek sysinfo oleh ' + jid);
    return true;
  }
  if (cmd === 'jarvis') {
    if (!prm) {
      await sock.sendMessage(jid, { text: UMPAN_BALIK }, { quoted: msg });
      return true;
    }
    // "!jarvis ai <teks>" memaksa mesin Ollama lokal (bila ada).
    let teks = prm;
    let opsi = {};
    if (/^ai\s+/i.test(prm)) { teks = prm.replace(/^ai\s+/i, ''); opsi = { mesin: 'ollama' }; }
    return tanganiAgenWA(sock, msg, teks, log, opsi);
  }
  if (cmd === 'diagnosa' || cmd === 'doctor') {
    return tanganiAgenWA(sock, msg, 'diagnosa', log);
  }
  if (cmd === 'perbaiki' || cmd === 'fix') {
    return tanganiAgenWA(sock, msg, prm ? 'perbaiki ' + prm : 'perbaiki', log);
  }
  if (cmd === 'ip') {
    await sock.sendMessage(jid, { text: await getPublicIP() }, { quoted: msg });
    return true;
  }
  if (cmd === 'wiki') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!wiki Indonesia*' }, { quoted: msg }); return true; }
    await sock.sendMessage(jid, { text: await getWikipedia(prm) }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Wiki: ' + prm);
    return true;
  }
  if (cmd === 'cuaca') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!cuaca Cianjur*' }, { quoted: msg }); return true; }
    await sock.sendMessage(jid, { text: await getCuaca(prm) }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Cuaca: ' + prm);
    return true;
  }
  if (cmd === 'hitung' || cmd === 'kalkulator') {
    await sock.sendMessage(jid, { text: hitungMatematika(prm) }, { quoted: msg });
    return true;
  }
  if (cmd === 'joke') {
    await sock.sendMessage(jid, { text: getJoke() }, { quoted: msg });
    return true;
  }
  if (cmd === 'qr') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!qr https://github.com*' }, { quoted: msg }); return true; }
    const outPath = path.join(__dirname, 'temp', 'qr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.png');
    if (!fs.existsSync(path.dirname(outPath))) fs.mkdirSync(path.dirname(outPath), { recursive: true });
    try {
      await QRCode.toFile(outPath, prm, { width: 400 });
      await sock.sendMessage(jid, { image: fs.readFileSync(outPath), caption: '✅ *QR Code untuk:* ' + prm }, { quoted: msg });
      log('[OPSI 4 - JARVIS] Generate QR: ' + prm);
    } catch (e) {
      log('[OPSI 4 - JARVIS] Gagal buat QR: ' + e.message);
      await sock.sendMessage(jid, { text: '❌ Gagal membuat QR code.' }, { quoted: msg }).catch(() => {});
    } finally {
      try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (_) {}
    }
    return true;
  }
  if (cmd === 'ping') {
    const t0 = Date.now();
    try {
      const terkirim = await sock.sendMessage(jid, { text: '🏓 Ping...' }, { quoted: msg });
      const ms = Date.now() - t0;
      if (terkirim?.key) await sock.sendMessage(jid, { text: '🏓 *Pong!* ' + ms + ' ms', edit: terkirim.key }).catch(() => {});
      else await sock.sendMessage(jid, { text: '🏓 *Pong!* ' + ms + ' ms' }, { quoted: msg });
    } catch (e) {
      await sock.sendMessage(jid, { text: '🏓 Ping gagal: ' + e.message }, { quoted: msg }).catch(() => {});
    }
    return true;
  }
  if (cmd === 'waktu' || cmd === 'time' || cmd === 'jam') {
    await sock.sendMessage(jid, { text: getWaktu() }, { quoted: msg });
    return true;
  }
  if (cmd === 'base64') {
    await sock.sendMessage(jid, { text: encodeBase64(prm) }, { quoted: msg });
    return true;
  }
  if (cmd === 'unbase64' || cmd === 'decode64') {
    await sock.sendMessage(jid, { text: decodeBase64(prm) }, { quoted: msg });
    return true;
  }
  if (cmd === 'konversi' || cmd === 'convert') {
    await sock.sendMessage(jid, { text: konversiSatuan(prm) }, { quoted: msg });
    return true;
  }
  if (cmd === 'tr' || cmd === 'translate') {
    const bagian = prm.split(/\s+/).filter(Boolean);
    const tujuan = /^[a-z]{2,3}(-[a-z]{2})?$/i.test(bagian[0] || '') ? bagian.shift().toLowerCase() : 'id';
    const teksTr = bagian.join(' ');
    await sock.sendMessage(jid, { text: teksTr ? await translateText(teksTr, tujuan) : 'Contoh: *!tr en halo dunia* (tanpa kode = ke Indonesia)' }, { quoted: msg });
    return true;
  }
  if (cmd === 'fakta') {
    await sock.sendMessage(jid, { text: getFakta() }, { quoted: msg });
    return true;
  }
  if (cmd === 'quote' || cmd === 'kutipan') {
    await sock.sendMessage(jid, { text: getQuote() }, { quoted: msg });
    return true;
  }
  if (cmd === 'ipinfo') {
    await sock.sendMessage(jid, { text: await getIpInfo(prm) }, { quoted: msg });
    return true;
  }

  return false;
}

module.exports = {
  getSystemStatus,
  getPublicIP,
  getWikipedia,
  getCuaca,
  hitungMatematika,
  getJoke,
  getWaktu,
  encodeBase64,
  decodeBase64,
  konversiSatuan,
  translateText,
  getFakta,
  getQuote,
  getIpInfo,
  prosesJarvis,
  buatKonteksWA,
  pendingKonfirmasi
};
