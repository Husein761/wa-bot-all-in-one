// Loader .env sederhana tanpa dependensi eksternal.
// Membaca file .env di root proyek (atau path pada env WA_BOT_ENV_FILE bila
// sudah ter-set di environment asli) dan hanya mengisi variabel yang belum
// ada — nilai yang diberikan lewat shell/PM2/Docker SELALU menang atas .env.
// File .env tidak dibandingkan ke git (lihat .gitignore); contohnya .env.example.
const fs = require('fs');
const path = require('path');

function uraiNilaiEnv(nilaiMentah) {
  let v = String(nilaiMentah || '').trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
    if (v.includes('\\n')) v = v.replace(/\\n/g, '\n');
    return v;
  }
  // Nilai tanpa kutip: komentar " # ..." di akhir dibuang.
  const idxKomentar = v.indexOf(' #');
  if (idxKomentar >= 0) v = v.slice(0, idxKomentar).trim();
  return v.replace(/^['"]|['"]$/g, '');
}

// Urai teks format `.env` menjadi objek { KUNCI: nilai }.
// Baris kosong & komentar (#) dilewati; awalan "export " didukung (gaya shell).
function uraiEnv(teks) {
  const hasil = {};
  for (const barisMentah of String(teks || '').split(/\r?\n/)) {
    const baris = barisMentah.trim();
    if (!baris || baris.startsWith('#')) continue;
    const tanpaExport = baris.startsWith('export ') ? baris.slice(7).trim() : baris;
    const eq = tanpaExport.indexOf('=');
    if (eq <= 0) continue;
    const kunci = tanpaExport.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(kunci)) continue;
    hasil[kunci] = uraiNilaiEnv(tanpaExport.slice(eq + 1));
  }
  return hasil;
}

// Muat .env ke process.env (tanpa menimpa yang sudah ter-set dari luar).
// Mengembalikan daftar kunci yang benar-benar diisi. Aman dipanggil berkali-kali.
function muatEnv(filePath) {
  const target = filePath || process.env.WA_BOT_ENV_FILE || path.join(__dirname, '.env');
  let teks;
  try {
    if (!fs.existsSync(target)) return [];
    teks = fs.readFileSync(target, 'utf8');
  } catch (_) {
    return [];
  }
  const diisi = [];
  for (const [kunci, nilai] of Object.entries(uraiEnv(teks))) {
    if (process.env[kunci] === undefined) {
      process.env[kunci] = nilai;
      diisi.push(kunci);
    }
  }
  return diisi;
}

module.exports = { muatEnv, uraiEnv, uraiNilaiEnv };
