// Opsi 14: Mini-Games Grup + Skor, AFK, Pengingat & Jadwal Salat.
//   Games   : .tebakkata .susunkata .math .family100 (+ .hint .stopgame
//             .leaderboard/.topskor .skorku) — satu game aktif per grup,
//             jawaban diketik sebagai pesan biasa, skor PERSISTEN di
//             groups_config.json (field skor_game per grup).
//   AFK     : .afk [alasan] / .afk off — bot membalas bila AFK di-mention
//             (dibatasi 60 dtk per orang agar tidak spam), otomatis batal
//             bila orangnya kirim pesan lagi.
//   Remind  : .remind 30m <teks> (juga 45dtk/2j/1hari) — timer in-memory,
//             hilang bila bot restart (disebutkan di balasannya).
//   Salat   : .salat <kota> — waktu salat hari ini via API Aladhan
//             (method=20 KEMENAG), tanpa API key.
// State game/AFK/remind bersifat in-memory (bot jalan terus = tetap ada);
// hanya SKOR game yang persisten ke disk.
const https = require('https');
const http = require('http');
const { getG, updG } = require('./opsi3_grup');
const { normalisasiNomor, catatStatistik } = require('./util');

// ---------- Util teks ----------
function normalJawaban(v) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
function jidDinormal(nilai) {
  return String(nilai || '').replace(/:\d+@/, '@');
}
function nomorDariJid(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

// ---------- Skor (persisten di groups_config.json: skor_game) ----------
function tambahSkor(jidGrup, sender, poin) {
  const st = getG(jidGrup);
  const skor = { ...(st.skor_game || {}) };
  skor[sender] = (Number(skor[sender]) || 0) + poin;
  updG(jidGrup, { skor_game: skor });
  return skor[sender];
}
function daftarSkor(jidGrup) {
  const st = getG(jidGrup);
  return Object.entries(st.skor_game || {})
    .map(([jid, poin]) => ({ jid, poin: Number(poin) || 0 }))
    .sort((a, b) => b.poin - a.poin);
}
function teksLeaderboard(jidGrup, maks = 10) {
  const daftar = daftarSkor(jidGrup);
  if (!daftar.length) return '🏆 *Leaderboard* masih kosong — mainkan game dulu (.tebakkata/.math/.family100).';
  const baris = daftar.slice(0, maks).map((s, i) => (i + 1) + '. @' + nomorDariJid(s.jid) + ' — ' + s.poin + ' poin');
  return '🏆 *Leaderboard Grup* (' + daftar.length + ' pemain):\n' + baris.join('\n');
}

// ---------- Data game ----------
const KATA_TEBAK = [
  { kata: 'komputer', kategori: 'benda elektronik' },
  { kata: 'segitiga', kategori: 'bangun datar' },
  { kata: 'pelangi', kategori: 'fenomena alam' },
  { kata: 'gitar', kategori: 'alat musik' },
  { kata: 'jembatan', kategori: 'bangunan' },
  { kata: 'matahari', kategori: 'bintang di tata surya' },
  { kata: 'perpustakaan', kategori: 'tempat' },
  { kata: 'kereta', kategori: 'kendaraan' },
  { kata: 'kupu-kupu', kategori: 'serangga' },
  { kata: 'gunung', kategori: 'alam' },
  { kata: 'sekolah', kategori: 'tempat' },
  { kata: 'telepon', kategori: 'alat komunikasi' },
  { kata: 'samudra', kategori: 'perairan luas' },
  { kata: 'kamera', kategori: 'alat elektronik' },
  { kata: 'bantal', kategori: 'perlengkapan tidur' },
  { kata: 'sepedah', kategori: 'kendaraan roda dua' },
  { kata: 'angin', kategori: 'fenomena alam' },
  { kata: 'teleskop', kategori: 'alat pengamat bintang' },
  { kata: 'sarapan', kategori: 'makanan pagi' },
  { kata: 'hujan', kategori: 'fenomena alam' }
];

const SOAL_FAMILY = [
  { soal: 'Sebutkan sesuatu yang ada di dapur!', jawaban: ['kompor', 'panci', 'wajan', 'pisau', 'kulkas', 'meja', 'gelas', 'piring', 'sendok', 'garpu'] },
  { soal: 'Sebutkan hewan yang bisa terbang!', jawaban: ['burung', 'kelelawar', 'lebah', 'kupu-kupu', 'kupu kupu', 'nyamuk', 'lalat', 'capung'] },
  { soal: 'Sebutkan buah berwarna merah!', jawaban: ['apel', 'stroberi', 'ceri', 'semangka', 'delima', 'buah naga', 'anggur'] },
  { soal: 'Sebutkan sesuatu yang dibawa ke pantai!', jawaban: ['handuk', 'payung', 'topi', 'sandal', 'bola', 'teropong', 'kamera', 'tabir surya', 'sunscreen', 'baju renang'] },
  { soal: 'Sebutkan minuman yang disajikan dingin!', jawaban: ['es teh', 'es jeruk', 'es kopi', 'jus', 'susu', 'air mineral', 'cola', 'soda', 'es buah'] },
  { soal: 'Sebutkan warna pelangi!', jawaban: ['merah', 'jingga', 'oren', 'kuning', 'hijau', 'biru', 'ungu', 'nila'] },
  { soal: 'Sebutkan kendaraan beroda dua!', jawaban: ['sepeda', 'motor', 'vespa', 'becak', 'skuter'] },
  { soal: 'Sebutkan sesuatu yang ada di kamar mandi!', jawaban: ['sabun', 'sampo', 'handuk', 'sikat gigi', 'gayung', 'ember', 'cermin', 'pasta gigi'] }
];

function acakDari(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function acakKata(teks) {
  const huruf = String(teks).split('');
  let hasil = huruf.slice();
  for (let coba = 0; coba < 10 && hasil.join('') === String(teks); coba++) {
    hasil = huruf.slice().sort(() => Math.random() - 0.5);
  }
  return hasil.join('');
}
function soalMath() {
  const jenis = ['+', '-', 'x', '÷'][Math.floor(Math.random() * 4)];
  let a = 0, b = 0, jawaban = 0, teks = '';
  if (jenis === '+') { a = 3 + Math.floor(Math.random() * 90); b = 3 + Math.floor(Math.random() * 90); jawaban = a + b; teks = a + ' + ' + b; }
  else if (jenis === '-') { a = 10 + Math.floor(Math.random() * 90); b = 1 + Math.floor(Math.random() * a); jawaban = a - b; teks = a + ' − ' + b; }
  else if (jenis === 'x') { a = 2 + Math.floor(Math.random() * 15); b = 2 + Math.floor(Math.random() * 15); jawaban = a * b; teks = a + ' × ' + b; }
  else { b = 2 + Math.floor(Math.random() * 15); jawaban = 2 + Math.floor(Math.random() * 15); a = b * jawaban; teks = a + ' ÷ ' + b; }
  return { teks, jawaban: String(jawaban) };
}

// ---------- State game (1 per grup) ----------
const gameAktif = new Map(); // jidGrup -> sesi

function akhiriGame(jidGrup, alasanTeeks, sock, log) {
  const sesi = gameAktif.get(jidGrup);
  if (!sesi) return null;
  gameAktif.delete(jidGrup);
  if (sesi.timer) clearTimeout(sesi.timer);
  if (alasanTeeks && sock) {
    sock.sendMessage(jidGrup, { text: alasanTeeks + '\nKetik *.tebakkata* / *.susunkata* / *.math* / *.family100* untuk main lagi.' }).catch(() => {});
  }
  if (log) log('[OPSI 14] Game ' + sesi.jenis + ' berakhir di ' + jidGrup + ' (' + alasanTeeks + '…)');
  return sesi;
}

function mulaiTimerGame(jidGrup, sesi, sock, log, timeoutMs, teksWaktuHabis) {
  sesi.timer = setTimeout(() => {
    const kini = gameAktif.get(jidGrup);
    if (kini !== sesi) return;
    akhiriGame(jidGrup, '⏰ Waktu habis! ' + teksWaktuHabis, sock, log);
  }, timeoutMs);
  if (sesi.timer.unref) sesi.timer.unref();
}

function petunjukKata(kata) {
  // Huruf pertama terbuka, sisanya strip (huruf non-huruf seperti "-" tetap tampil).
  return String(kata).split('').map((c, i) => (i === 0 || !/[a-z]/i.test(c)) ? c : '_').join(' ');
}

// ---------- AFK ----------
const statusAFK = new Map(); // kunci grup|sender -> { alasan, sejak }
const notifAFKTerakhir = new Map(); // kunci -> timestamp notif terakhir

function kunciAFK(jidGrup, sender) { return jidGrup + '|' + jidDinormal(sender); }
function ambilAFK(jidGrup, sender) { return statusAFK.get(kunciAFK(jidGrup, sender)) || null; }
function pasangAFK(jidGrup, sender, alasan) {
  statusAFK.set(kunciAFK(jidGrup, sender), { alasan: String(alasan || '').slice(0, 100), sejak: Date.now() });
}
function hapusAFK(jidGrup, sender) { return statusAFK.delete(kunciAFK(jidGrup, sender)); }

// Bila pesan ini me-mention pengguna yang sedang AFK di grup ini, balas
// satu notifikasi (throttle 60 dtk per orang AFK). Mengembalikan true bila
// notifikasi terkirim. Dipanggil handler sebelum prosesGames — pesan TIDAK
// dikonsumsi (jawaban game dsb tetap bisa diproses sesudahnya).
async function prosesSebutanAFK(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  if (!jid || !jid.endsWith('@g.us')) return false;
  const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
  if (!mentioned.length || !statusAFK.size) return false;
  let terkirim = false;
  for (const target of mentioned) {
    const afk = ambilAFK(jid, target);
    if (!afk) continue;
    const kunciNotif = kunciAFK(jid, target);
    const kini = Date.now();
    if (kini - (notifAFKTerakhir.get(kunciNotif) || 0) < 60000) continue;
    notifAFKTerakhir.set(kunciNotif, kini);
    const menit = Math.max(1, Math.round((kini - afk.sejak) / 60000));
    await sock.sendMessage(jid, {
      text: '😴 @' + nomorDariJid(target) + ' sedang AFK' + (afk.alasan ? ': ' + afk.alasan : '') + '\n(Sudah ' + menit + ' menit — akan dibalas setelah dia aktif lagi.)',
      mentions: [target]
    }).catch(() => {});
    terkirim = true;
    if (log) log('[OPSI 14] Notif AFK @' + nomorDariJid(target) + ' di ' + jid);
  }
  return terkirim;
}

// ---------- Remind ----------
const daftarRemind = new Map(); // id -> { id, jid, sender, teks, kapan, timer }
let nomorRemind = 0;

const SATUAN_WAKTU = {
  dtk: 1000, detik: 1000, s: 1000, sec: 1000,
  m: 60000, menit: 60000, min: 60000,
  j: 3600000, jam: 3600000, h: 3600000, hour: 3600000, hours: 3600000,
  hari: 86400000, day: 86400000, days: 86400000, hr: 86400000
};
// "30m matikan kompor" -> { ms:1800000, teks:'matikan kompor' } | null
function uraiDurasiRemind(sisa) {
  const m = /^(\d+(?:[.,]\d+)?)\s*(dtk|detik|sec|s|menit|min|m|jam|hours?|h|j|hari|days?|hr)\b\s*:?\s*(.*)$/is.exec(String(sisa || '').trim());
  if (!m) return null;
  const satuan = SATUAN_WAKTU[m[2].toLowerCase()];
  const ms = parseFloat(m[1].replace(',', '.')) * satuan;
  if (!Number.isFinite(ms)) return null;
  return { ms, teks: (m[3] || '').trim() };
}

function buatRemind(sock, jid, sender, teks, ms) {
  const id = ++nomorRemind;
  const kapan = Date.now() + ms;
  const timer = setTimeout(() => {
    daftarRemind.delete(id);
    const sisaMenit = Math.round(ms / 60000);
    sock.sendMessage(jid, {
      text: '⏰ *Pengingat*' + (sender ? ' untuk @' + nomorDariJid(sender) : '') + ':\n' + teks,
      ...(sender && jid.endsWith('@g.us') ? { mentions: [sender] } : {})
    }).catch(() => {});
  }, ms);
  if (timer.unref) timer.unref();
  daftarRemind.set(id, { id, jid, sender, teks, kapan, timer });
  return id;
}

// ---------- Jadwal salat (Aladhan, method=20 KEMENAG) ----------
function fetchJsonGet(url) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.get(u, { headers: { 'User-Agent': 'WA-Jarvis-Bot/1.0' }, timeout: 12000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(fetchJsonGet(new URL(res.headers.location, u).href)); }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; if (data.length > 1000000) req.destroy(new Error('Response too large')); });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
  });
}

async function ambilJadwalSalat(kota, deps = {}) {
  const k = String(kota || '').trim();
  if (!k) throw new Error('kota kosong');
  const url = 'https://api.aladhan.com/v1/timingsByCity?city=' + encodeURIComponent(k) + '&country=Indonesia&method=20';
  const json = await (deps.fetchJsonGet || fetchJsonGet)(url);
  const timings = json?.data?.timings;
  if (!timings) throw new Error('data jadwal kosong');
  return { kota: k, timings, tanggal: json.data.date?.gregorian?.date || '', hijri: json.data.date?.hijri?.day ? (json.data.date.hijri.day + ' ' + json.data.date.hijri.month?.en + ' ' + json.data.date.hijri.year + ' H') : '' };
}

function teksJadwalSalat(hasil) {
  const t = hasil.timings;
  const baris = (label, kunci) => '• ' + label.padEnd(10) + ': ' + String(t[kunci] || '-').slice(0, 5);
  return [
    '🕌 *Jadwal Salat ' + hasil.kota + '*' + (hasil.tanggal ? ' (' + hasil.tanggal + ')' : ''),
    ...(hasil.hijri ? ['• Hijriah: ' + hasil.hijri] : []),
    baris('Imsak', 'Imsak'),
    baris('Subuh', 'Fajr'),
    baris('Terbit', 'Sunrise'),
    baris('Dzuhur', 'Dhuhr'),
    baris('Ashar', 'Asr'),
    baris('Maghrib', 'Maghrib'),
    baris('Isya', 'Isya'),
    '_Metode Kemenag RI (Aladhan method=20)._'
  ].join('\n');
}

// ---------- Handler utama ----------
const PERINTAH_GAME = ['tebakkata', 'susunkata', 'math', 'family100', 'hint', 'stopgame', 'leaderboard', 'topskor', 'skorku'];
const PERINTAH_AFREM = ['afk', 'unafk', 'remind', 'remindlist', 'cancelremind', 'salat', 'jadwalsalat', 'jadwalsolat'];

function uraiPerintahGame(teks) {
  const m = /^[!.](tebakkata|susunkata|math|family100|hint|stopgame|leaderboard|topskor|skorku|afk|unafk|remind|remindlist|cancelremind|salat|jadwalsalat|jadwalsolat)(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { perintah: m[1].toLowerCase(), sisa: String(teks || '').trim().slice(m[0].length).trim() } : null;
}

const TEKS_BANTUAN_GAME = '🎮 *Mini-Games & Utilitas Grup*\n• *.tebakkata* — tebak kata (ada petunjuk kategori)\n• *.susunkata* — susun huruf acak jadi kata\n• *.math* — hitung cepat\n• *.family100* — tebak jawaban survei (banyak jawaban benar)\n• Jawaban diketik sebagai pesan biasa; skor masuk *.leaderboard*\n• *.hint* — petunjuk (tebak kata) / kurangi jawaban tersisa (family100), *.stopgame* — akhiri game\n• *.afk [alasan]* — tandai sibuk, *.afk off* — batal\n• *.remind 30m <teks>* — pengingat (dtk/menit/jam/hari)\n• *.salat <kota>* — jadwal salat hari ini';

async function prosesGames(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim();
  const sender = jidDinormal(msg.key.participant || msg.key.participantPn || (jid.endsWith('@g.us') ? '' : jid));
  const balas = (t, mentions) => sock.sendMessage(jid, mentions ? { text: t, mentions } : { text: t }, { quoted: msg }).catch(() => {});
  const cmd = uraiPerintahGame(teks);
  if (!sender && cmd) return false;

  // Pengirim AFK mengirim pesan apa pun (bukan perintah afk) -> AFK batal otomatis.
  if (ambilAFK(jid, sender) && !(cmd && (cmd.perintah === 'afk' || cmd.perintah === 'unafk'))) {
    hapusAFK(jid, sender);
  }

  // AFK commands (grup & pribadi)
  if (cmd && (cmd.perintah === 'afk' || cmd.perintah === 'unafk')) {
    if (cmd.perintah === 'unafk' || /^(off|batal|stop)$/i.test(cmd.sisa)) {
      const ada = hapusAFK(jid, sender);
      await balas(ada ? '✅ Status AFK dibatalkan — kamu sudah aktif lagi.' : 'ℹ️ Kamu memang tidak sedang AFK.');
      return true;
    }
    pasangAFK(jid, sender, cmd.sisa);
    await balas('😴 Oke, @' + nomorDariJid(sender) + ' ditandai AFK' + (cmd.sisa ? ': ' + cmd.sisa : '') + '.\nBot akan membalas siapa pun yang me-mention kamu. Kirim pesan apa saja untuk batal AFK.', jid.endsWith('@g.us') ? [sender] : undefined);
    return true;
  }

  // Remind (grup & pribadi)
  if (cmd && cmd.perintah === 'remind') {
    const urai = uraiDurasiRemind(cmd.sisa);
    if (!urai || !urai.teks) { await balas('Format: *.remind 30m matikan kompor*\nSatuan: dtk (detik), m (menit), j (jam), hari. Contoh: .remind 1j ambil jemuran'); return true; }
    if (urai.ms < 5000) { await balas('❌ Waktu pengingat terlalu dekat (minimum 5 detik).'); return true; }
    if (urai.ms > 7 * 86400000) { await balas('❌ Pengingat maksimal 7 hari.'); return true; }
    const id = buatRemind(sock, jid, sender, urai.teks, urai.ms);
    const kapan = new Date(Date.now() + urai.ms).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    await balas('⏰ Pengingat diatur (ID ' + id + ') untuk ' + kapan + ':\n"' + urai.teks + '"\n_(Timer in-memory — hilang bila bot restart. Batalkan: .cancelremind ' + id + ')_');
    return true;
  }
  if (cmd && cmd.perintah === 'remindlist') {
    const milik = [...daftarRemind.values()].filter((r) => jidDinormal(r.sender) === sender && r.jid === jid);
    if (!milik.length) { await balas('ℹ️ Kamu tidak punya pengingat aktif di chat ini. Buat: .remind 30m <teks>'); return true; }
    await balas('⏰ *Pengingat aktifmu di chat ini:*\n' + milik.map((r) => '• #' + r.id + ' — ' + new Date(r.kapan).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) + ': ' + r.teks).join('\n') + '\nBatalkan: .cancelremind <id>');
    return true;
  }
  if (cmd && cmd.perintah === 'cancelremind') {
    const id = parseInt(cmd.sisa, 10);
    const r = daftarRemind.get(id);
    if (!r || jidDinormal(r.sender) !== sender) { await balas('ℹ️ Pengingat #' + (cmd.sisa || '?') + ' tidak ditemukan (hanya pemilik pengingat yang bisa membatalkan).'); return true; }
    clearTimeout(r.timer);
    daftarRemind.delete(id);
    await balas('✅ Pengingat #' + id + ' dibatalkan.');
    return true;
  }

  // Jadwal salat
  if (cmd && (cmd.perintah === 'salat' || cmd.perintah === 'jadwalsalat' || cmd.perintah === 'jadwalsolat')) {
    const kota = cmd.sisa || 'Jakarta';
    try {
      const hasil = await ambilJadwalSalat(kota, deps);
      await balas(teksJadwalSalat(hasil));
    } catch (e) {
      await balas('❌ Gagal mengambil jadwal salat untuk "' + kota + '". Periksa nama kotanya (contoh: .salat Bandung).');
    }
    return true;
  }

  // Semua game khusus grup
  const diGrup = String(jid).endsWith('@g.us');
  const sesi = gameAktif.get(jid);

  if (cmd && (cmd.perintah === 'leaderboard' || cmd.perintah === 'topskor')) {
    if (!diGrup) { await balas('🏆 Leaderboard hanya ada di grup. Mulai di grup: .tebakkata lalu balas jawabannya.'); return true; }
    const daftar = daftarSkor(jid);
    await balas(teksLeaderboard(jid), daftar.slice(0, 10).map((s) => s.jid));
    return true;
  }
  if (cmd && cmd.perintah === 'skorku') {
    if (!diGrup) { await balas('ℹ️ Skor game tersimpan per grup. Cek di grup dengan .skorku'); return true; }
    const st = getG(jid);
    const poin = Number((st.skor_game || {})[sender]) || 0;
    const peringkat = daftarSkor(jid).findIndex((s) => jidDinormal(s.jid) === sender);
    await balas('🎮 Skor kamu di grup ini: *' + poin + ' poin*' + (peringkat >= 0 ? ' (peringkat ' + (peringkat + 1) + ')' : '') + '.\nLihat semua: .leaderboard');
    return true;
  }
  if (cmd && cmd.perintah === 'stopgame') {
    if (!diGrup) return true;
    if (!sesi) { await balas('ℹ️ Tidak ada game yang sedang berjalan. Mulai: .tebakkata'); return true; }
    const jawab = sesi.jawabanTampil || '(dirahasiakan)';
    akhiriGame(jid, '🛑 Game dihentikan oleh @' + nomorDariJid(sender) + '. Jawaban: *' + jawab + '*', sock, log);
    return true;
  }
  if (cmd && cmd.perintah === 'hint') {
    if (!diGrup || !sesi) { await balas('ℹ️ Tidak ada game aktif. Mulai: .tebakkata / .susunkata / .math / .family100'); return true; }
    if (sesi.jenis === 'tebakkata' && sesi.petunjuk) {
      if (sesi.hintDipakai) { await balas('ℹ️ Hint sudah dipakai game ini.'); return true; }
      sesi.hintDipakai = true;
      await balas('💡 *Petunjuk:* ' + sesi.petunjuk);
      return true;
    }
    if (sesi.jenis === 'family100') {
      const sisa = sesi.jawaban.filter((j) => !sesi.sudahDitebak.has(normalJawaban(j)));
      await balas('💡 Tersisa *' + sisa.length + '* jawaban. Salah satunya berawalan huruf *' + (sisa[0] ? sisa[0].charAt(0).toUpperCase() : '?') + '*');
      return true;
    }
    await balas('ℹ️ Game ini tidak punya hint tambahan — fokus menghitung/menyusun ya!');
    return true;
  }

  if (cmd && ['tebakkata', 'susunkata', 'math', 'family100'].includes(cmd.perintah)) {
    if (!diGrup) { await balas('🎮 Mini-games hanya di grup ya. Ajak grupmu main: .tebakkata'); return true; }
    if (sesi) {
      await balas('🎮 Game *' + sesi.jenis + '* sedang berjalan — selesaikan dulu atau *.stopgame*.\nSoal: ' + (sesi.soalTampil || ''));
      return true;
    }
    catatStatistik('games');
    if (cmd.perintah === 'tebakkata') {
      const item = acakDari(KATA_TEBAK);
      const sesiBaru = { jenis: 'tebakkata', jawaban: normalJawaban(item.kata), jawabanTampil: item.kata, soalTampil: petunjukKata(item.kata), petunjuk: 'Kategori: ' + item.kategori + ' • ' + (item.kata.match(/[a-z]/gi) || []).length + ' huruf • huruf pertama: ' + item.kata.charAt(0).toUpperCase(), startedBy: sender };
      gameAktif.set(jid, sesiBaru);
      mulaiTimerGame(jid, sesiBaru, sock, log, 90000, 'Jawaban: *' + item.kata + '* (' + item.kategori + ')');
      await balas('🔤 *TEBAK KATA* — 90 detik!\nKategori: ' + item.kategori + '\n' + petunjukKata(item.kata) + '\nKetik jawabanmu sebagai pesan biasa. Benar = +15 poin. Hint: .hint');
      return true;
    }
    if (cmd.perintah === 'susunkata') {
      const item = acakDari(KATA_TEBAK);
      const acak = acakKata(item.kata.replace(/-/g, ''));
      const sesiBaru = { jenis: 'susunkata', jawaban: normalJawaban(item.kata), jawabanTampil: item.kata, soalTampil: acak.toUpperCase(), startedBy: sender };
      gameAktif.set(jid, sesiBaru);
      mulaiTimerGame(jid, sesiBaru, sock, log, 90000, 'Jawaban: *' + item.kata + '*');
      await balas('🔀 *SUSUN KATA* — 90 detik!\nHuruf acak: *' + acak.toUpperCase() + '*\nSusun jadi kata yang benar (1 kata). Benar = +15 poin.');
      return true;
    }
    if (cmd.perintah === 'math') {
      const soal = soalMath();
      const sesiBaru = { jenis: 'math', jawaban: normalJawaban(soal.jawaban), jawabanTampil: soal.jawaban, soalTampil: soal.teks, startedBy: sender };
      gameAktif.set(jid, sesiBaru);
      mulaiTimerGame(jid, sesiBaru, sock, log, 60000, 'Jawaban: *' + soal.jawaban + '*');
      await balas('🧮 *MATH* — 60 detik!\nBerapa hasil dari: *' + soal.teks + '* ?\nKetik angkanya saja. Benar = +10 poin.');
      return true;
    }
    const soalFam = acakDari(SOAL_FAMILY);
    const sesiBaru = { jenis: 'family100', soal: soalFam.soal, jawaban: soalFam.jawaban, sudahDitebak: new Set(), startedBy: sender };
    sesiBaru.soalTampil = soalFam.soal + ' (' + soalFam.jawaban.length + ' jawaban)';
    gameAktif.set(jid, sesiBaru);
    mulaiTimerGame(jid, sesiBaru, sock, log, 120000, 'Jawaban yang belum ketemu: ' + soalFam.jawaban.join(', '));
    await balas('👨‍👩‍👧 *FAMILY 100* — 120 detik!\n' + soalFam.soal + '\nAda *' + soalFam.jawaban.length + '* jawaban — ketik tebakanmu satu per satu. Tiap jawaban benar = +5 poin (tidak dobel)!');
    return true;
  }

  // Jawaban game: pesan teks biasa saat ada game aktif di grup ini.
  if (diGrup && sesi && teks && !/^[!./]/.test(teks)) {
    const jawabanUser = normalJawaban(teks);
    if (!jawabanUser) return false;
    if (sesi.jenis === 'family100') {
      const ketemu = sesi.jawaban.find((j) => normalJawaban(j) === jawabanUser);
      if (!ketemu) return false; // tebakan salah family100: diam saja (tidak menghabiskan pesan orang)
      if (sesi.sudahDitebak.has(jawabanUser)) { await balas('ℹ️ Jawaban "' + ketemu + '" sudah ditebak orang lain. Cari yang lain!'); return true; }
      sesi.sudahDitebak.add(jawabanUser);
      const totalSkor = tambahSkor(jid, sender, 5);
      const sisa = sesi.jawaban.length - sesi.sudahDitebak.size;
      if (sisa <= 0) {
        akhiriGame(jid, '🎉 *FAMILY 100 SELESAI!* Semua jawaban ketemu!\n@' + nomorDariJid(sender) + ' melengkapinya (+5 poin, total ' + totalSkor + ').', sock, log);
      } else {
        await balas('✅ Benar! *' + ketemu + '* (+5 poin). Tersisa ' + sisa + ' jawaban lagi!');
      }
      return true;
    }
    if (jawabanUser === sesi.jawaban) {
      const poin = sesi.jenis === 'math' ? 10 : 15;
      const totalSkor = tambahSkor(jid, sender, poin);
      akhiriGame(jid, '🎉 Benar! @' + nomorDariJid(sender) + ' menjawab *' + (sesi.jawabanTampil || sesi.jawaban) + '* (+' + poin + ' poin, total ' + totalSkor + ' poin).\n🏆 Skor teratas: ' + daftarSkor(jid).slice(0, 3).map((s, i) => (i + 1) + '. ' + nomorDariJid(s.jid) + ' (' + s.poin + ')').join(' • '), sock, log);
      return true;
    }
    return false; // jawaban salah: biarkan pesan lewat normal (tidak dikonsumsi)
  }

  if (cmd && PERINTAH_GAME.includes(cmd.perintah)) return true;
  return false;
}

module.exports = {
  prosesGames, prosesSebutanAFK, uraiPerintahGame, uraiDurasiRemind, ambilJadwalSalat, teksJadwalSalat,
  tambahSkor, daftarSkor, teksLeaderboard, soalMath, acakKata, normalJawaban, petunjukKata, buatRemind,
  statusAFK, gameAktif, daftarRemind, ambilAFK, pasangAFK, hapusAFK, TEKS_BANTUAN_GAME,
  KATA_TEBAK, SOAL_FAMILY, normalisasiNomor
};
