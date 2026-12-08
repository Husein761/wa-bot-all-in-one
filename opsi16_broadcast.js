// Opsi 16: Broadcast Owner ke Semua Grup + Jadwal Broadcast + Log Owner.
//   .bcgc <pesan>            — KHUSUS OWNER (OWNER_NUMBER di .env): kirim
//                              pengumuman ke semua grup bot dengan jeda acak
//                              3–8 dtk antar-grup (anti-banned), lapor hasil.
//   .jadwalbc HH:MM <pesan>  — jadwal broadcast HARIAN (in-memory; hilang
//                              bila bot restart — .jadwalbclist/.jadwalbchapus).
//   kirimLogKeOwner(sock,teks) — log kejadian penting ke chat pribadi owner:
//                              bot dimasukkan/dikeluarkan dari grup, sesi
//                              berakhir (loggedOut), dll. Tanpa OWNER_NUMBER
//                              di .env fungsi ini diam saja (false).
const { tunggu, pengirimAdalahOwner, jidOwner, catatStatistik } = require('./util');
const { teksPesan } = require('./opsi2_stiker');

// Normalisasi peserta update Baileys (string JID atau objek) -> digit nomor.
function digitPesertaBaris(p) {
  const mentah = typeof p === 'string' ? p : (p?.jid || p?.id || p?.lid || p?.phoneNumber || '');
  return String(mentah || '').split('@')[0].split(':')[0];
}

async function kirimLogKeOwner(sock, teks, log = console.log) {
  const tujuan = jidOwner();
  if (!tujuan || !sock) return false;
  try {
    await sock.sendMessage(tujuan, { text: '📋 *LOG BOT*\n' + teks });
    return true;
  } catch (e) {
    if (log) log('[OPSI 16] Gagal kirim log ke owner: ' + e.message);
    return false;
  }
}

// Deteksi dari event group-participants.update apakah BOT SENDIRI yang
// ditambah/dikeluarkan, untuk dilaporkan ke owner. Mengembalikan boolean
// "perubahan soal bot sendiri terdeteksi" (dan mengirim log bila ya).
async function logPerubahanKeanggotaanBot(sock, update, log = console.log) {
  const jidGrup = update?.id || '';
  const aksi = update?.action || '';
  const peserta = update?.participants || [];
  const nomorBot = String(sock?.user?.id || '').split(':')[0].split('@')[0];
  if (!jidGrup || !nomorBot || !peserta.length) return false;
  const soalBot = peserta.some((p) => digitPesertaBaris(p) === nomorBot);
  if (!soalBot) return false;
  if (aksi === 'add' || aksi === 'promote') {
    await kirimLogKeOwner(sock, '🤖 Bot *' + (aksi === 'promote' ? 'dijadikan ADMIN' : 'dimasukkan') + '* ke grup baru:\n• ID: ' + jidGrup + '\n• Diundang oleh: ' + (update?.author ? '@' + digitPesertaBaris(update.author) : '(tidak diketahui)'), log);
  } else if (aksi === 'remove' || aksi === 'demote' || aksi === 'leave') {
    await kirimLogKeOwner(sock, '👋 Bot *' + (aksi === 'remove' ? 'DIKELUARKAN' : aksi === 'demote' ? 'dicabut adminnya di' : 'keluar dari') + '* grup:\n• ID: ' + jidGrup + '\n• Oleh: ' + (update?.author ? '@' + digitPesertaBaris(update.author) : '(tidak diketahui)') + '\nGrup tsb tidak lagi menerima moderasi sampai bot dimasukkan lagi.', log);
  }
  return true;
}

async function daftarSemuaGrup(sock, deps = {}) {
  if (deps.daftarGrup) return deps.daftarGrup();
  const semua = await sock.groupFetchAllParticipating();
  return Object.keys(semua || {}).filter((id) => id.endsWith('@g.us'));
}

let broadcastBerjalan = false;
function broadcastSedangBerjalan() { return broadcastBerjalan; }

// Kirim satu pesan ke semua grup dengan jeda acak aman (3–8 dtk; 0 bila
// deps.tanpaDelay — untuk test). Mengembalikan ringkasan sukses/gagal.
// Satu broadcast per proses: panggilan kedua selagi berjalan dibalas
// { sibuk:true } — dulu .bcgc/dashboard/jadwal yang bersamaan bisa mengirim
// pesan yang sama ke semua grup dua kali bertumpuk (risiko banned WA).
async function kirimBroadcast(sock, pesan, log = console.log, deps = {}) {
  if (broadcastBerjalan) return { total: 0, sukses: 0, gagal: [], sibuk: true };
  broadcastBerjalan = true;
  try {
    return await kirimBroadcastIsi(sock, pesan, log, deps);
  } finally {
    broadcastBerjalan = false;
  }
}

async function kirimBroadcastIsi(sock, pesan, log = console.log, deps = {}) {
  const daftar = await daftarSemuaGrup(sock, deps);
  let sukses = 0;
  const gagal = [];
  for (let i = 0; i < daftar.length; i++) {
    const jid = daftar[i];
    try {
      await sock.sendMessage(jid, { text: '📢 *BROADCAST OWNER*\n\n' + pesan });
      sukses++;
      if (log) log('[OPSI 16] Broadcast terkirim ke grup ' + (i + 1) + '/' + daftar.length + ' (' + jid + ')');
    } catch (e) {
      gagal.push(jid);
      if (log) log('[OPSI 16] Broadcast gagal ke ' + jid + ': ' + e.message);
    }
    if (!deps.tanpaDelay && i < daftar.length - 1) {
      const jeda = 3000 + Math.floor(Math.random() * 5000);
      await tunggu(jeda);
    }
  }
  if (sukses) catatStatistik('broadcast');
  return { total: daftar.length, sukses, gagal };
}

// ---------- Jadwal broadcast harian (in-memory) ----------
const jadwalBroadcast = new Map(); // id -> { id, jam:'HH:MM', pesan, terakhirKirim:'YYYY-MM-DD'|'' }
let nomorJadwal = 0;
let timerJadwal = null;

function validasiJam(jam) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(jam || '').trim());
  if (!m) return null;
  const j = parseInt(m[1], 10), mn = parseInt(m[2], 10);
  if (j < 0 || j > 23 || mn < 0 || mn > 59) return null;
  return String(j).padStart(2, '0') + ':' + String(mn).padStart(2, '0');
}
function jadwalJatuh(jadwal, sekarang) {
  const hhmm = String(sekarang.getHours()).padStart(2, '0') + ':' + String(sekarang.getMinutes()).padStart(2, '0');
  const hariIni = sekarang.getFullYear() + '-' + String(sekarang.getMonth() + 1).padStart(2, '0') + '-' + String(sekarang.getDate()).padStart(2, '0');
  return jadwal.jam === hhmm && jadwal.terakhirKirim !== hariIni;
}
async function periksaJadwal(sock, log, sekarang = new Date(), deps = {}) {
  const terkirim = [];
  for (const jadwal of jadwalBroadcast.values()) {
    if (!jadwalJatuh(jadwal, sekarang)) continue;
    // Tandai SEBELUM kirim (antre tick timer berikutnya tidak menembak dua
    // kali), tapi kembalikan bila kirim gagal total / sibuk — dulu tanda
    // "sudah terkirim hari ini" dipasang sebelum pengiriman sehingga satu
    // kegagalan jaringan menghapus jadwal itu untuk seharian penuh.
    const sebelumnya = jadwal.terakhirKirim;
    jadwal.terakhirKirim = sekarang.getFullYear() + '-' + String(sekarang.getMonth() + 1).padStart(2, '0') + '-' + String(sekarang.getDate()).padStart(2, '0');
    try {
      const hasil = await kirimBroadcast(sock, jadwal.pesan, log, deps);
      if (hasil.sibuk) { jadwal.terakhirKirim = sebelumnya; continue; }
      terkirim.push({ id: jadwal.id, ...hasil });
      if (log) log('[OPSI 16] Jadwal broadcast #' + jadwal.id + ' (' + jadwal.jam + ') selesai: ' + hasil.sukses + '/' + hasil.total + ' grup.');
    } catch (e) {
      jadwal.terakhirKirim = sebelumnya;
      throw e;
    }
  }
  return terkirim;
}
function tambahJadwal(jam, pesan) {
  const j = validasiJam(jam);
  if (!j) return null;
  const id = ++nomorJadwal;
  const jadwal = { id, jam: j, pesan: String(pesan || '').trim().slice(0, 2000), terakhirKirim: '' };
  jadwalBroadcast.set(id, jadwal);
  return jadwal;
}
function hapusJadwal(id) {
  return jadwalBroadcast.delete(parseInt(id, 10));
}
let sockJadwalAktif = null;
let logJadwalAktif = console.log;
let depsJadwalAktif = {};
function pastikanTimerJadwal(sock, log, deps = {}) {
  // Soket/log/deps terbaru selalu menang (mis. setelah ganti akun) — dulu
  // hanya pemanggil PERTAMA yang dikenang interval selamanya.
  sockJadwalAktif = sock;
  if (log) logJadwalAktif = log;
  depsJadwalAktif = deps;
  if (timerJadwal) return;
  timerJadwal = setInterval(() => {
    if (sockJadwalAktif) periksaJadwal(sockJadwalAktif, logJadwalAktif, new Date(), depsJadwalAktif).catch((e) => logJadwalAktif('[OPSI 16] Gagal jadwal broadcast: ' + e.message));
  }, 30000);
  if (timerJadwal.unref) timerJadwal.unref();
}

// ---------- Handler chat ----------
async function prosesBroadcast(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = teksPesan(mc);
  const m = /^[!.](bcgc|jadwalbc|jadwalbclist|jadwalbchapus)(?=\s|$)/i.exec(teks);
  if (!m) return false;
  const cmd = m[1].toLowerCase();
  const sisa = teks.slice(m[0].length).trim();
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const owner = deps.adalahOwner ? deps.adalahOwner(msg) : pengirimAdalahOwner(msg);
  if (!owner) {
    await balas('⛔ Perintah broadcast hanya untuk *Owner bot*.\n' + (!jidOwner() ? 'Nomor owner belum diatur — isi OWNER_NUMBER di file .env server, lalu restart bot.' : ''));
    return true;
  }
  pastikanTimerJadwal(sock, log, deps);

  if (cmd === 'bcgc') {
    if (!sisa) { await balas('Format: *.bcgc <pesan>* — pesan dikirim ke SEMUA grup bot dengan jeda aman 3–8 detik antar-grup.'); return true; }
    await balas('📢 Broadcast dimulai ke semua grup… (jeda aman 3–8 dtk per grup, bisa lama bila grup banyak)');
    try {
      const hasil = await kirimBroadcast(sock, sisa, log, deps);
      if (hasil.sibuk) { await balas('⏳ Broadcast lain masih berjalan — abaikan pesan ini, kirim .bcgc lagi setelah selesai.'); return true; }
      await balas('✅ Broadcast selesai: *' + hasil.sukses + '/' + hasil.total + '* grup berhasil' + (hasil.gagal.length ? ', gagal di ' + hasil.gagal.length + ' grup:\n' + hasil.gagal.slice(0, 10).join('\n') : '') + '.');
    } catch (e) {
      await balas('❌ Broadcast gagal: ' + e.message);
    }
    return true;
  }
  if (cmd === 'jadwalbc') {
    const mm = /^(\d{1,2}:\d{2})\s+(.+)$/s.exec(sisa);
    const jam = mm ? validasiJam(mm[1]) : null;
    if (!mm || !jam) { await balas('Format: *.jadwalbc HH:MM <pesan>* — broadcast *harian* tiap jam itu.\nContoh: .jadwalbc 07:00 Selamat pagi semua!'); return true; }
    const jadwal = tambahJadwal(jam, mm[2]);
    await balas('🗓️ Jadwal broadcast #' + jadwal.id + ' diatur *tiap hari jam ' + jam + '*:\n"' + mm[2].trim().slice(0, 300) + '"\n_(In-memory — hilang bila bot restart. Lihat: .jadwalbclist, batal: .jadwalbchapus ' + jadwal.id + ')_');
    return true;
  }
  if (cmd === 'jadwalbclist') {
    if (!jadwalBroadcast.size) { await balas('ℹ️ Belum ada jadwal broadcast. Buat: .jadwalbc 07:00 <pesan>'); return true; }
    await balas('🗓️ *Jadwal broadcast aktif:*\n' + [...jadwalBroadcast.values()].map((j) => '• #' + j.id + ' jam ' + j.jam + ' — "' + j.pesan.slice(0, 80) + '"').join('\n'));
    return true;
  }
  if (cmd === 'jadwalbchapus') {
    const id = parseInt(sisa, 10);
    if (!jadwalBroadcast.delete(id)) { await balas('ℹ️ Jadwal #' + (sisa || '?') + ' tidak ditemukan. Lihat: .jadwalbclist'); return true; }
    await balas('✅ Jadwal broadcast #' + id + ' dihapus.');
    return true;
  }
  return false;
}

module.exports = {
  prosesBroadcast, kirimBroadcast, kirimLogKeOwner, logPerubahanKeanggotaanBot,
  daftarSemuaGrup, jadwalBroadcast, validasiJam, jadwalJatuh, periksaJadwal, digitPesertaBaris,
  tambahJadwal, hapusJadwal, pastikanTimerJadwal, broadcastSedangBerjalan
};
