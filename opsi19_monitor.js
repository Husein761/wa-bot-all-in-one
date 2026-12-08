// Opsi 19: Health Monitor Sesi — memantau status koneksi bot dan memulihkan
// sesi yang MACET (tidak ONLINE bermenit-menit tanpa reconnect yang berjalan).
// Catatan arsitektur: bot saat ini melayani SATU akun aktif dalam satu proses
// (ganti akun lewat menu [6]); reconnect per-sesi di sini bekerja pada
// generasi soket aktif saja — akun lain yang tersimpan tidak disentuh sama
// sekali, jadi pemulihan satu sesi tidak akan mengganggu sesi tersimpan lain.
// Reconnect biasa (putus sesaat) tetap ditangani backoff di terminal.js;
// monitor ini hanya jaring pengaman untuk keadaan stuck.
const catat = new Map(); // akun -> { terakhirOnline, terakhirMintaRestart, jumlahRestart }

function statusSesi(akun) {
  return catat.get(akun) || { terakhirOnline: 0, terakhirMintaRestart: 0, jumlahRestart: 0 };
}
function catatOnline(akun, sekarang = Date.now()) {
  const s = statusSesi(akun);
  s.terakhirOnline = sekarang;
  catat.set(akun, s);
  return s;
}
function catatAktivitas(akun, sekarang = Date.now()) {
  // Aktivitas pesan = bukti sesi hidup walau status string belum berubah.
  return catatOnline(akun, sekarang);
}

// Putuskan apakah restart perlu diminta sekarang.
// params: { akun, statusBot, sekarang, ambangMs (default 5 mnt),
//           jedaRestartMs (default 2 mnt, anti restart-loop) }
function perluRestart(params) {
  const { akun, statusBot, sekarang = Date.now(), ambangMs = 5 * 60 * 1000, jedaRestartMs = 2 * 60 * 1000 } = params || {};
  if (!akun) return false;
  if (String(statusBot || '').includes('ONLINE')) return false;
  const s = statusSesi(akun);
  // Belum pernah online (mis. masih menunggu login client pertama): beri
  // waktu ambang sejak monitor mulai mencatat sesi ini.
  const acuan = s.terakhirOnline || s._pertamaTerpantau || 0;
  if (!acuan) {
    s._pertamaTerpantau = sekarang;
    catat.set(akun, s);
    return false;
  }
  if (sekarang - acuan < ambangMs) return false;
  if (sekarang - (s.terakhirMintaRestart || 0) < jedaRestartMs) return false;
  return true;
}
function tandaiRestartDiminta(akun, sekarang = Date.now()) {
  const s = statusSesi(akun);
  s.terakhirMintaRestart = sekarang;
  s.jumlahRestart = (s.jumlahRestart || 0) + 1;
  // Reset acuan agar ambang berikutnya dihitung dari restart ini.
  s.terakhirOnline = sekarang;
  catat.set(akun, s);
  return s.jumlahRestart;
}

// Periksa sekali; bila perlu restart dan callback disediakan, panggil.
async function periksaKesehatan(opsi) {
  const akun = opsi.akun;
  // Tanpa akun aktif tidak ada yang dipantau — dulu catatOnline(undefined)
  // membuat entri catatan sampah berkunci undefined di Map.
  if (!akun) return { restartDiminta: false, jumlahRestart: 0 };
  const statusBot = opsi.statusBot;
  if (String(statusBot || '').includes('ONLINE')) catatOnline(akun, opsi.sekarang);
  if (perluRestart(opsi)) {
    const ke = tandaiRestartDiminta(akun, opsi.sekarang);
    if (opsi.log) opsi.log('[MONITOR] Sesi [' + akun + '] macet (status: ' + statusBot + ') — meminta restart ke-' + ke + ' (sesi tersimpan lain tidak disentuh).');
    if (opsi.restart) await opsi.restart();
    return { restartDiminta: true, jumlahRestart: ke };
  }
  return { restartDiminta: false, jumlahRestart: statusSesi(akun).jumlahRestart || 0 };
}

// Jalankan pemeriksaan berkala. Mengembalikan fungsi stop.
function jalankanMonitor(opsi) {
  const intervalMs = opsi.intervalMs || 60000;
  const timer = setInterval(() => {
    const terkini = { ...opsi, akun: typeof opsi.akun === 'function' ? opsi.akun() : opsi.akun, statusBot: typeof opsi.statusBot === 'function' ? opsi.statusBot() : opsi.statusBot };
    periksaKesehatan(terkini).catch((e) => { if (opsi.log) opsi.log('[MONITOR] Gagal periksa: ' + e.message); });
  }, intervalMs);
  if (timer.unref) timer.unref();
  return () => clearInterval(timer);
}

module.exports = { statusSesi, catatOnline, catatAktivitas, perluRestart, tandaiRestartDiminta, periksaKesehatan, jalankanMonitor, _catatanSesi: catat };
