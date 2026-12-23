// Opsi 10: Video Lirik Otomatis (OLED Code Lyric) — audio + lirik (LRC/SRT/teks/
// transkrip whisper bila ada) -> MP4 vertikal 9:16 bergaya editor kode TypeScript
// seperti tutorial reel @zackyarta: latar hitam OLED, kata kunci coral #FF5C77,
// string amber #FFD166, lirik menjadi baris kode yang "diketik" sinkron waktu.
// Warna & gaya meniru prompt di tutorial; transkripsi vokal memakai binary
// `whisper` eksternal bila terinstall (opsional), selain itu LRC/teks manual.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { streamKeBuffer, idUnik, cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium, jalankanBinary, probeBinary } = require('./util');
const { bukaWrapper, teksPesan, angkaFileLength } = require('./opsi2_stiker');

const WARNA = {
  keyword: '0xFF5C77',
  nama: '0xF8FAFC',
  string: '0xFFD166',
  punct: '0xF8FAFC',
  redup: '0x59636F',
  tab: '0xA8B0BC'
};
// Lebar 1 karakter font monospace (DejaVu Sans Mono ~0.602em) — dipakai untuk
// menaruh token berwarna & kursor tepat setelah teks yang sudah diketik.
const LEBAR_KARAKTER = 0.602;
const MAKS_PANJANG_FILTER = 100000;

function slugJudul(judul) {
  const s = String(judul || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60).replace(/_+$/g, '');
  return s || 'video_lirik';
}

// Nama fungsi ala TypeScript dari judul: "Everything You Are" -> EverythingYouAre.
function namaKode(judul) {
  const kata = String(judul || '').split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (!kata.length) return 'lirik';
  const hasil = kata.map((k) => k.charAt(0).toUpperCase() + k.slice(1)).join('');
  return /^[0-9]/.test(hasil) ? 'lagu' + hasil : hasil;
}

// ----- Parser lirik ----------------------------------------------------------

// LRC: [mm:ss.xx] teks (boleh beberapa stamp per baris). Tag metadata seperti
// [ti:Judul] dilewati karena tidak diawali digit. `end` baris = start berikutnya
// (baris terakhir null — diisi pemanggil dari durasi audio).
function uraiLrc(teks) {
  const hasil = [];
  for (const baris of String(teks || '').split(/\r?\n/)) {
    const stamps = [...baris.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const isi = baris.slice(stamps[stamps.length - 1].index + stamps[stamps.length - 1][0].length).trim();
    if (!isi) continue;
    for (const m of stamps) {
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0;
      hasil.push({ start: parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac, end: null, teks: isi });
    }
  }
  hasil.sort((a, b) => a.start - b.start);
  const unik = hasil.filter((h, i) => i === 0 || h.start !== hasil[i - 1].start || h.teks !== hasil[i - 1].teks);
  unik.forEach((h, i) => { h.end = i + 1 < unik.length ? unik[i + 1].start : null; });
  return unik;
}

function detikSrt(jam, menit, detik, ms) {
  return parseInt(jam, 10) * 3600 + parseInt(menit, 10) * 60 + parseInt(detik, 10) + parseInt(String(ms).padEnd(3, '0').slice(0, 3), 10) / 1000;
}

// SRT hasil whisper (atau subtitle lain): tag gaya <i> dibuang.
function uraiSrt(teks) {
  const hasil = [];
  const blok = String(teks || '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const b of blok) {
    const m = /(\d\d):(\d\d):(\d\d)[,.](\d{1,3})\s*-->\s*(\d\d):(\d\d):(\d\d)[,.](\d{1,3})/.exec(b);
    if (!m) continue;
    const isi = b.slice(m.index + m[0].length).split('\n').slice(1).join(' ')
      .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!isi) continue;
    hasil.push({ start: detikSrt(m[1], m[2], m[3], m[4]), end: detikSrt(m[5], m[6], m[7], m[8]), teks: isi });
  }
  hasil.sort((a, b) => a.start - b.start);
  return hasil;
}

function barisDariTeks(teks) {
  return String(teks || '').split(/\r?\n/).map((b) => b.trim()).filter(Boolean);
}

// Bagi durasi audio ke baris lirik tanpa timestamp, berbobot panjang baris
// (baris lebih panjang diberi waktu lebih lama) mulai `jedaAwal` detik.
function bagiWaktuRata(baris, durasi, jedaAwal = 0) {
  const d = Number(durasi || 0);
  if (!Number.isFinite(d) || d <= 0) throw new Error('durasi audio tidak valid untuk membagi lirik');
  const bersih = barisDariTeks(Array.isArray(baris) ? baris.join('\n') : baris);
  if (!bersih.length) throw new Error('lirik kosong');
  const mulai = Math.min(Math.max(Number(jedaAwal || 0), 0), Math.max(d - 1, 0));
  const bobot = bersih.map((b) => Math.max(8, b.length));
  const total = bobot.reduce((a, b) => a + b, 0);
  let kini = mulai;
  return bersih.map((teks, i) => {
    const akhir = i === bersih.length - 1 ? d : kini + ((d - mulai) * bobot[i]) / total;
    const hasil = { start: kini, end: akhir, teks };
    kini = akhir;
    return hasil;
  });
}

// Isi `end` yang kosong/melewati durasi; jamin start<end & urut.
function normalisasiBarisWaktu(baris, durasi) {
  const d = Number(durasi || 0);
  const rapi = (Array.isArray(baris) ? baris : [])
    .filter((b) => b && String(b.teks || '').trim())
    .map((b) => ({ start: Math.max(0, Number(b.start) || 0), end: b.end == null ? null : Number(b.end), teks: String(b.teks).trim() }))
    .sort((a, b) => a.start - b.start);
  rapi.forEach((b, i) => {
    const batasBerikut = i + 1 < rapi.length ? rapi[i + 1].start : (d > 0 ? d : b.start + 4);
    if (!(b.end > b.start) || b.end > batasBerikut) b.end = batasBerikut;
    if (!(b.end > b.start)) b.end = b.start + 2;
  });
  return rapi;
}

// ----- Lirik -> baris kode TypeScript ---------------------------------------

// "kita bergantian" -> kita("bergantian");  |  "nestapa" -> nestapa();
function kodekanBaris(teks) {
  const bersih = String(teks || '').replace(/\s+/g, ' ').trim();
  if (!bersih) return { teks: '', segmen: [] };
  const kata = bersih.split(' ');
  let nama = kata[0].replace(/[^\p{L}\p{N}_]/gu, '');
  if (!nama) nama = 'lirik';
  if (/^[0-9]/.test(nama)) nama = 'lagu_' + nama;
  const segmen = [{ teks: nama, jenis: 'nama' }];
  const sisa = kata.slice(1).join(' ');
  if (sisa) {
    segmen.push({ teks: '("', jenis: 'punct' });
    segmen.push({ teks: sisa.replace(/\\/g, '\\\\').replace(/"/g, '\\"'), jenis: 'string' });
    segmen.push({ teks: '");', jenis: 'punct' });
  } else {
    segmen.push({ teks: '();', jenis: 'punct' });
  }
  return { teks: segmen.map((s) => s.teks).join(''), segmen };
}

function escapeDrawtext(teks) {
  return String(teks || '')
    .replace(/[\r\n\t]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

function cariFontMono() {
  const kandidat = [
    process.env.FONT_MONO,
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
    '/usr/share/fonts/TTF/DejaVuSansMono.ttf',
    '/usr/share/fonts/dejavu/DejaVuSansMono.ttf',
    '/System/Library/Fonts/Supplemental/Courier New.ttf',
    process.env.PREFIX ? path.join(process.env.PREFIX, 'share/fonts/DejaVuSansMono.ttf') : null
  ].filter(Boolean);
  return kandidat.find((f) => { try { return fs.existsSync(f); } catch (_) { return false; } }) || null;
}

// Potongan kata per baris kode: tiap kata digambar sekali (enable sejak kata
// itu "diketik" sampai slot barisnya dipakai ulang) — jauh lebih hemat filter
// daripada menggambar ulang seluruh prefix pada setiap kata.
function potonganKataBaris(barisKode, start, end) {
  const penuh = barisKode.teks;
  const rentangSegmen = [];
  let pos = 0;
  for (const s of barisKode.segmen) { rentangSegmen.push({ dari: pos, sampai: pos + s.teks.length, jenis: s.jenis }); pos += s.teks.length; }
  const kataSpans = [];
  let i = 0;
  while (i < penuh.length) {
    while (i < penuh.length && penuh[i] === ' ') i++;
    if (i >= penuh.length) break;
    const dari = i;
    while (i < penuh.length && penuh[i] !== ' ') i++;
    kataSpans.push({ dari, sampai: i });
  }
  const totalBobot = kataSpans.reduce((a, k) => a + (k.sampai - k.dari), 0) || 1;
  const potongan = [];
  let kini = start;
  kataSpans.forEach((k, idx) => {
    const akhir = idx === kataSpans.length - 1 ? end : start + ((end - start) * kataSpans.slice(0, idx + 1).reduce((a, x) => a + (x.sampai - x.dari), 0)) / totalBobot;
    for (const r of rentangSegmen) {
      const dari = Math.max(r.dari, k.dari);
      const sampai = Math.min(r.sampai, k.sampai);
      if (sampai > dari) potongan.push({ teks: penuh.slice(dari, sampai), jenis: r.jenis, charDari: dari, start: kini, end: akhir });
    }
    potongan.push({ kursorDi: k.sampai, start: kini, end: akhir, kataKe: idx }); // penanda kursor (difilter pemanggil)
    kini = akhir;
  });
  return potongan;
}

// Bangun filter_complex video (tanpa label output di luar [vout]).
// Mengembalikan juga hitungan drawtext agar pemanggil bisa menurunkan gaya
// bila filter terlalu panjang untuk satu argumen ffmpeg.
function bangunFilter(opsi) {
  const lebar = Math.max(180, Math.round(Number(opsi.lebar) || 1080));
  const tinggi = Math.max(320, Math.round(Number(opsi.tinggi) || 1920));
  const fps = Math.min(60, Math.max(10, Math.round(Number(opsi.fps) || 30)));
  const durasi = Math.max(1, Number(opsi.durasi) || 60);
  const gaya = opsi.gaya === 'baris' ? 'baris' : 'kata';
  const kursor = opsi.kursor !== false;
  const nomorAktif = opsi.nomorAktif !== false;
  const judul = String(opsi.judul || 'video lirik');
  const font = opsi.font === undefined ? cariFontMono() : opsi.font;
  const baris = normalisasiBarisWaktu(opsi.baris, durasi);
  if (!baris.length) throw new Error('tidak ada baris lirik untuk dirender');

  const kode = baris.map((b) => kodekanBaris(b.teks));
  const maksLen = Math.max(...kode.map((k) => k.teks.length), namaKode(judul).length + 20);
  const boxX = Math.round(lebar * 0.045);
  const boxW = lebar - boxX * 2;
  const boxY = Math.round(tinggi * 0.13);
  const boxH = Math.round(tinggi * 0.64);
  const textX = boxX + Math.round(lebar * 0.115);
  const ruangTeks = Math.max(120, boxX + boxW - textX - lebar * 0.035);
  const fontsize = Math.max(8, Math.min(Math.round(lebar * 0.036), Math.floor(ruangTeks / (LEBAR_KARAKTER * maksLen))));
  const charW = fontsize * LEBAR_KARAKTER;
  const lineH = Math.round(fontsize * 1.9);
  const headerY = boxY + Math.round(fontsize * 1.5);
  const slotTopY = headerY + Math.round(lineH * 1.7);
  const slots = Math.max(3, Math.min(10, Math.floor((boxY + boxH - slotTopY - lineH) / lineH) || 3));

  const r2 = (n) => Math.round(n * 100) / 100;
  const antara = (a, b) => `between(t,${r2(a)},${r2(b)})`;
  const sejak = (a, bReuse) => (bReuse != null ? antara(a, bReuse) : `gte(t,${r2(a)})`);
  const awalanFont = font ? `fontfile=${String(font).replace(/\\/g, '\\\\').replace(/:/g, '\\:')}:` : '';
  // expansion=none: tanda % pada lirik tampil literal (tanpa ini drawtext
  // menolak "stray %" dan teksnya hilang) dan lirik tidak bisa menyuntik
  // ekspresi ekspansi seperti %{localtime}.
  const dt = (teks, x, y, warna, size, enable) =>
    `drawtext=${awalanFont}text='${escapeDrawtext(teks)}':expansion=none:fontcolor=${warna}:fontsize=${size}:x=${Math.round(x)}:y=${Math.round(y)}${enable ? `:enable='${enable}'` : ''}`;

  const parts = [];
  parts.push(`color=c=black:s=${lebar}x${tinggi}:r=${fps}:d=${r2(durasi)}`);
  parts.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=0x0B0F14:t=fill`);
  parts.push(`drawbox=x=${boxX}:y=${boxY}:w=${boxW}:h=${boxH}:color=0x7A3342:t=${Math.max(1, Math.round(lebar / 720))}`);
  // Tiga titik jendela editor + tab nama berkas.
  const dot = Math.max(6, Math.round(fontsize * 0.34));
  ['0xFF5F57', '0xFEBC2E', '0x28C840'].forEach((c, i) => {
    parts.push(`drawbox=x=${boxX + Math.round(lebar * 0.02) + i * (dot + Math.round(fontsize * 0.3))}:y=${boxY + Math.round(fontsize * 0.55)}:w=${dot}:h=${dot}:color=${c}:t=fill`);
  });
  const tabX = boxX + Math.round(lebar * 0.02) + 3 * (dot + Math.round(fontsize * 0.3)) + Math.round(fontsize * 0.6);
  parts.push(dt('TS ' + slugJudul(judul) + '.ts', tabX, boxY + Math.round(fontsize * 0.42), WARNA.tab, Math.max(8, Math.round(fontsize * 0.62)), null));
  // Baris header kode yang selalu tampil: async function Judul() {
  const headerSegmen = [
    { teks: 'async', jenis: 'keyword' }, { teks: ' ', jenis: 'punct' },
    { teks: 'function', jenis: 'keyword' }, { teks: ' ', jenis: 'punct' },
    { teks: namaKode(judul), jenis: 'nama' }, { teks: '() {', jenis: 'punct' }
  ];
  let hpos = 0;
  for (const s of headerSegmen) {
    if (s.teks.trim()) parts.push(dt(s.teks, textX + hpos * charW, headerY, WARNA[s.jenis] || WARNA.nama, fontsize, null));
    hpos += s.teks.length;
  }
  parts.push(dt('// code-lyric oled', textX, boxY + boxH - Math.round(fontsize * 1.35), WARNA.redup, Math.max(8, Math.round(fontsize * 0.55)), null));

  const tambah = (s) => { parts.push(s); };

  baris.forEach((b, i) => {
    const y = slotTopY + (i % slots) * lineH;
    const reuse = i + slots < baris.length ? baris[i + slots].start : null;
    const enableNomor = sejak(b.start, reuse);
    tambah(dt(String(i + 1), textX - Math.round(fontsize * 1.9), y, WARNA.redup, Math.max(8, Math.round(fontsize * 0.72)), enableNomor));
    if (nomorAktif) tambah(dt(String(i + 1), textX - Math.round(fontsize * 1.9), y, WARNA.keyword, Math.max(8, Math.round(fontsize * 0.72)), antara(b.start, b.end)));
    if (gaya === 'baris') {
      let posA = 0;
      for (const s of kode[i].segmen) {
        tambah(dt(s.teks, textX + posA * charW, y, WARNA[s.jenis] || WARNA.nama, fontsize, enableNomor));
        posA += s.teks.length;
      }
      return;
    }
    const potongan = potonganKataBaris(kode[i], b.start, b.end);
    for (const p of potongan) {
      if (p.kursorDi != null) {
        if (kursor) tambah(dt('|', textX + p.kursorDi * charW + charW * 0.18, y, WARNA.keyword, fontsize, antara(p.start, p.end)));
        continue;
      }
      tambah(dt(p.teks, textX + p.charDari * charW, y, WARNA[p.jenis] || WARNA.nama, fontsize, sejak(p.start, reuse)));
    }
  });

  return {
    filter: parts.join(',') + '[vout]',
    fontsize, lebar, tinggi, fps, slots,
    jumlahDrawtext: parts.filter((p) => p.startsWith('drawtext')).length
  };
}

// ----- ffmpeg ----------------------------------------------------------------

let ffmpegVideoOk = null;
async function cekFFmpegVideo() {
  if (ffmpegVideoOk) return true;
  const out = await jalankanBinary('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 10000, maxBuffer: 1024 * 1024 }).catch(() => '');
  ffmpegVideoOk = /libx264/.test(out || '') && /\baac\b/.test(out || '');
  return ffmpegVideoOk;
}

function durasiAudioFile(file) {
  return new Promise((res, rej) => execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file], { timeout: 30000 }, (e, stdout) => {
    if (e) return rej(new Error('ffprobe gagal membaca durasi audio: ' + String(e.stderr || e.message).trim().split('\n').pop()));
    const d = parseFloat(String(stdout || '').trim());
    if (!Number.isFinite(d) || d <= 0) return rej(new Error('durasi audio tidak terbaca'));
    return res(d);
  }));
}

let whisperOk = null;
function binaryWhisper() { return process.env.WHISPER_PATH || 'whisper'; }
async function cekWhisper() {
  if (whisperOk) return true;
  whisperOk = Boolean(await probeBinary(binaryWhisper(), ['--help'], { timeout: 15000, maxBuffer: 256 * 1024 }));
  return whisperOk;
}

// Transkrip audio -> teks SRT memakai binary `whisper` (openai-whisper).
// Model default 'small'; ganti via env WHISPER_MODEL / WHISPER_PATH.
async function transkripOtomatis(audioPath, dirKeluar) {
  if (!(await cekWhisper())) {
    throw new Error('binary "whisper" tidak ditemukan. Install: pip install openai-whisper (atau pakai lirik LRC/teks manual)');
  }
  fs.mkdirSync(dirKeluar, { recursive: true });
  const args = [audioPath, '--model', process.env.WHISPER_MODEL || 'small', '--output_format', 'srt', '--output_dir', dirKeluar, '--fp16', 'False'];
  await new Promise((res, rej) => execFile(binaryWhisper(), args, { timeout: 15 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; return rej(e); }
    return res();
  }));
  const nama = path.basename(audioPath, path.extname(audioPath)) + '.srt';
  const berkas = path.join(dirKeluar, nama);
  if (!fs.existsSync(berkas)) throw new Error('hasil transkrip whisper tidak ditemukan: ' + nama);
  return fs.readFileSync(berkas, 'utf8');
}

let sedangRender = false;
const antreanRender = [];
const MAKS_ANTRIAN_RENDER = 5;
function renderSedangBerjalan() { return sedangRender; }
function infoAntreanRender() {
  return { sedangBerjalan: sedangRender, jumlahAntrean: antreanRender.length, maksAntrean: MAKS_ANTRIAN_RENDER };
}
// Posisi (1-based) yang akan didapat pekerjaan baru bila dimasukkan sekarang:
// pekerjaan yang sedang dirender = 1, lalu antrean yang belum mulai.
function posisiAntreanBerikutnya() {
  return (sedangRender ? 1 : 0) + antreanRender.length + 1;
}
function prosesAntreanRender() {
  if (sedangRender) return;
  const job = antreanRender.shift();
  if (!job) return;
  sedangRender = true;
  job.tugas().then(
    (hasil) => { job.selesaikan(hasil); },
    (err) => { job.tolak(err); }
  ).finally(() => {
    sedangRender = false;
    prosesAntreanRender();
  });
}

// Render satu video lirik lewat antrean FIFO: tetap hanya SATU ffmpeg yang
// jalan pada satu waktu (RAM/CPU aman di grup ramai), tapi panggilan lain
// TIDAK ditolak — mereka menunggu giliran. Antrean dibatasi agar memori
// tidak menumpuk bila terlalu banyak permintaan sekaligus.
async function buatVideoLirik(opsi) {
  if (antreanRender.length >= MAKS_ANTRIAN_RENDER) {
    throw new Error('antrean render video lirik penuh (' + MAKS_ANTRIAN_RENDER + ' permintaan menunggu) — coba lagi setelah antrean berkurang');
  }
  return new Promise((resolve, reject) => {
    antreanRender.push({ tugas: () => buatSatuVideoLirik(opsi), selesaikan: resolve, tolak: reject });
    prosesAntreanRender();
  });
}

// Isi satu pekerjaan render. Melempar error bila ffmpeg absen / audio tak ada.
async function buatSatuVideoLirik(opsi) {
  const audioPath = String(opsi.audioPath || '');
  if (!audioPath || !fs.existsSync(audioPath)) throw new Error('file audio tidak ditemukan: ' + (audioPath || '(kosong)'));
  if (!(await cekFFmpegVideo())) throw new Error('ffmpeg dengan libx264/aac tidak ditemukan. Install: sudo apt install -y ffmpeg (Termux: pkg install ffmpeg)');
  const log = typeof opsi.log === 'function' ? opsi.log : () => {};
  const durasi = await durasiAudioFile(audioPath);
  const baris = normalisasiBarisWaktu(opsi.baris, durasi);
  if (!baris.length) throw new Error('tidak ada baris lirik untuk dirender');
  const outPath = opsi.outPath || path.join(__dirname, 'hasil_video', slugJudul(opsi.judul) + '_lirik.mp4');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // Turunkan gaya bertahap bila filter terlalu panjang untuk satu argumen.
  const lebar = opsi.lebar || 1080;
  const tinggi = opsi.tinggi || 1920;
  const fps = opsi.fps || 30;
  const gayaDiminta = opsi.gaya === 'baris' ? 'baris' : 'kata';
  const percobaan = [
    { gaya: gayaDiminta, kursor: true, nomorAktif: true },
    { gaya: gayaDiminta, kursor: false, nomorAktif: false },
    { gaya: 'baris', kursor: false, nomorAktif: false }
  ];
  let dipakai = null;
  let hasilBangun = null;
  for (const p of percobaan) {
    const b = bangunFilter({ baris, judul: opsi.judul, lebar, tinggi, fps, durasi, gaya: p.gaya, kursor: p.kursor, nomorAktif: p.nomorAktif });
    if (!hasilBangun || b.filter.length < hasilBangun.filter.length) { dipakai = p; hasilBangun = b; }
    if (b.filter.length <= MAKS_PANJANG_FILTER) break;
  }
  if (hasilBangun.filter.length > MAKS_PANJANG_FILTER) {
    throw new Error('lirik terlalu panjang untuk satu kali render (' + baris.length + ' baris). Render per bagian lagu (mis. reff saja) dengan durasi lebih pendek.');
  }
  if (dipakai.gaya !== gayaDiminta || !dipakai.kursor) log('ℹ️ Gaya render diturunkan agar muat (' + dipakai.gaya + (dipakai.kursor ? '' : ', tanpa kursor') + ') — ' + hasilBangun.jumlahDrawtext + ' drawtext.');

  // Flag sedangRender dikelola prosesAntreanRender (pemilik antrean), bukan
  // pekerjaan ini — pekerjaan hanya berjalan saat antrean memanggilnya.
  const t0 = Date.now();
  await new Promise((res, rej) => {
      const args = ['-y', '-i', audioPath,
        '-filter_complex', hasilBangun.filter,
        '-map', '[vout]', '-map', '0:a',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', opsi.preset || 'veryfast', '-crf', String(opsi.crf || 23),
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', outPath];
      const proc = spawn('ffmpeg', args, { timeout: Math.round(Math.min(15 * 60 * 1000, 120000 + durasi * 3000)) });
      let jejak = '';
      let persenTerakhir = -1;
      proc.stderr.on('data', (c) => {
        const s = c.toString();
        jejak = (jejak + s).slice(-6000);
        const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s);
        if (m) {
          const t = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
          const persen = Math.floor((t / durasi) * 100);
          if (persen >= persenTerakhir + 10 && persen < 100) { persenTerakhir = persen; log(`🎬 Render video lirik… ${persen}%`); }
        }
      });
      proc.on('error', rej);
      proc.on('close', (code) => {
        if (code === 0) return res();
        const barisAkhir = jejak.trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
        const err = new Error('ffmpeg gagal (exit ' + code + '): ' + barisAkhir);
        err.stderr = jejak;
        return rej(err);
      });
    });
  if (!fs.existsSync(outPath) || !fs.statSync(outPath).size) throw new Error('ffmpeg selesai tanpa menghasilkan berkas video');
  return {
    outPath, durasi, jumlahBaris: baris.length,
    jumlahDrawtext: hasilBangun.jumlahDrawtext, gayaDipakai: dipakai.gaya,
    ukuranByte: fs.statSync(outPath).size, renderMs: Date.now() - t0
  };
}

// ----- Handler chat WhatsApp --------------------------------------------------

const EXT_AUDIO = {
  'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/ogg': '.ogg',
  'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/webm': '.webm', 'audio/aac': '.aac',
  'audio/flac': '.flac', 'audio/x-flac': '.flac', 'audio/amr': '.amr',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-matroska': '.mkv', 'video/3gpp': '.3gp'
};

// Teks lirik apa pun bentuknya (LRC / SRT / polos) -> baris bertimestamp.
function uraiLirik(teks, durasi) {
  const t = String(teks || '');
  const lrc = uraiLrc(t);
  if (lrc.length) return lrc;
  if (/-->/.test(t)) {
    const srt = uraiSrt(t);
    if (srt.length) return srt;
  }
  const polos = barisDariTeks(t);
  return polos.length ? bagiWaktuRata(polos, durasi, 0) : [];
}

function mimeDasar(node) {
  return String(node?.mimetype || '').toLowerCase().split(';')[0].trim();
}

function konteksPesan(direct) {
  return direct.extendedTextMessage?.contextInfo || direct.audioMessage?.contextInfo ||
    direct.videoMessage?.contextInfo || direct.documentMessage?.contextInfo || direct.imageMessage?.contextInfo;
}

// Sumber media untuk video lirik, ala stiker: pesan langsung (audio/video
// ber-caption, atau dokumen audio/video) didahulukan, lalu pesan yang dibalas.
// Video diterima sebagai sumber — stream audionya diambil ffmpeg saat render.
function sumberDariSatuPesan(p) {
  if (!p) return null;
  if (p.audioMessage) return { node: p.audioMessage, tipeDownload: 'audio', jenis: 'audio' };
  if (p.videoMessage) return { node: p.videoMessage, tipeDownload: 'video', jenis: 'video' };
  if (p.documentMessage) {
    const mt = mimeDasar(p.documentMessage);
    if (/^audio\//.test(mt)) return { node: p.documentMessage, tipeDownload: 'document', jenis: 'audio' };
    if (/^video\//.test(mt)) return { node: p.documentMessage, tipeDownload: 'document', jenis: 'video' };
  }
  return null;
}

function sumberMediaDariPesan(mc) {
  const direct = bukaWrapper(mc);
  const langsung = sumberDariSatuPesan(direct);
  if (langsung) return langsung;
  const quoted = konteksPesan(direct)?.quotedMessage;
  return quoted ? sumberDariSatuPesan(bukaWrapper(quoted)) : null;
}

function audioDariPesan(mc) {
  const s = sumberMediaDariPesan(mc);
  return s && s.jenis === 'audio' ? s : null;
}

// Dokumen lirik (.lrc/.srt/.txt) langsung atau yang dibalas.
function dokumenLirikDariPesan(mc) {
  const cek = (p) => {
    if (!p?.documentMessage) return null;
    const d = p.documentMessage;
    const fn = String(d.fileName || '');
    if (/\.(lrc|srt|txt)$/i.test(fn) || /^text\//.test(mimeDasar(d))) return { node: d, nama: fn };
    return null;
  };
  const direct = bukaWrapper(mc);
  const langsung = cek(direct);
  if (langsung) return langsung;
  const quoted = konteksPesan(direct)?.quotedMessage;
  return quoted ? cek(bukaWrapper(quoted)) : null;
}

const PERINTAH_VIDEO_LIRIK = ['videolirik', 'vidlirik', 'lirikvideo', 'vlyric', 'vl', 'lirik'];
function perintahVideoLirik(teks) {
  const m = new RegExp('^[!.](' + PERINTAH_VIDEO_LIRIK.join('|') + ')(?=\\s|$)', 'i').exec(String(teks || '').trim());
  return m ? { perintah: m[1].toLowerCase() } : null;
}

// ----- Alur dua langkah lewat WA (ala stiker tapi tanpa wajib quoted) --------
// Pengguna boleh mengetik `!vl Judul` dulu; bot mengingatnya 5 menit per
// (chat, pengirim) — selama itu lirik multi-baris/.lrc dan audio/video
// berikutnya dari orang yang sama langsung dipakai, urutan bebas.
const PENDING_TTL_MS = 5 * 60 * 1000;
const pendingVideoLirik = new Map();

function kunciPendingVideoLirik(msg) {
  const jid = msg.key?.remoteJid || '';
  const sender = msg.key?.participant || msg.key?.participantPn || jid;
  return jid + '|' + sender;
}

function ambilPendingVideoLirik(kunci) {
  const p = pendingVideoLirik.get(kunci);
  if (!p) return null;
  if (Date.now() > p.kedaluwarsa) { pendingVideoLirik.delete(kunci); return null; }
  return p;
}

function simpanPendingVideoLirik(kunci, isi) {
  const kini = Date.now();
  for (const [k, v] of pendingVideoLirik) if (kini > v.kedaluwarsa) pendingVideoLirik.delete(k);
  while (pendingVideoLirik.size >= 100) {
    const tertua = pendingVideoLirik.keys().next().value;
    if (tertua === undefined) break;
    pendingVideoLirik.delete(tertua);
  }
  const lama = pendingVideoLirik.get(kunci) || {};
  pendingVideoLirik.set(kunci, {
    judul: isi.judul ?? lama.judul ?? '',
    teksLirik: isi.teksLirik ?? lama.teksLirik ?? '',
    kedaluwarsa: kini + PENDING_TTL_MS
  });
}

function probeAdaAudioFile(file) {
  return new Promise((res) => execFile('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { timeout: 15000 }, (e, stdout) => {
    if (e) return res(null);
    return res(String(stdout || '').trim().length > 0);
  }));
}

async function unduhTeksDokumen(node, unduh) {
  const buf = await streamKeBuffer(await unduh(node, 'document'), 2 * 1024 * 1024);
  if (!buf.length) throw new Error('file lirik kosong (0 byte)');
  if (buf.length > 2 * 1024 * 1024) throw new Error('file lirik terlalu besar (maks 2 MB)');
  return buf.toString('utf8');
}

const TEKS_BANTUAN_VIDEO = '🎵 *Video Lirik Otomatis*\nMana pun caranya (maks media 25 MB):\n1️⃣ Kirim *audio/video* dengan caption `!vl Judul Lagu` lalu baris-baris lirik di baris berikutnya.\n2️⃣ *Balas* pesan audio/video dengan perintah + lirik yang sama.\n3️⃣ Dua langkah: ketik `!vl Judul Lagu` dulu, lalu kirim lirik (multi-baris atau file .lrc/.srt yang dibalas `!vl`) & audionya dalam 5 menit.\n\nLirik bisa LRC bertimestamp (`[00:12.00] …`), SRT, atau teks polos. Tanpa lirik: bot mencoba transkrip otomatis bila `whisper` terinstall. Batalkan langkah dengan `!vl batal`.';

async function prosesVideoLirik(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const dibuka = bukaWrapper(mc);
  // teksPesan() tidak membaca caption audioMessage — ambil manual dari node-nya.
  const teksFull = teksPesan(mc) || dibuka.audioMessage?.caption || dibuka.documentMessage?.caption || '';
  const teksTrim = teksFull.trim();
  const cmd = perintahVideoLirik(teksTrim);
  const kunci = kunciPendingVideoLirik(msg);
  const balas = (teks) => sock.sendMessage(jid, { text: teks }, { quoted: msg }).catch(() => {});
  const unduh = deps.unduhMedia || downloadContentFromMessage;
  let audio = null;
  let judul = '';
  let teksLirik = '';

  if (cmd) {
    // Judul hanya bila ditulis di baris yang sama dengan perintah; selain itu
    // semua baris berikutnya adalah lirik.
    const sisa = teksTrim.slice(cmd.perintah.length + 1);
    if (/^[ \t]/.test(sisa)) {
      judul = sisa.split('\n')[0].trim();
      const idxBaris = sisa.indexOf('\n');
      teksLirik = idxBaris >= 0 ? sisa.slice(idxBaris + 1).trim() : '';
    } else {
      teksLirik = sisa.trim();
    }
    if (judul.toLowerCase() === 'batal' && !teksLirik) {
      pendingVideoLirik.delete(kunci);
      await balas('✅ Langkah video lirik dibatalkan — pending dihapus.');
      return true;
    }
    audio = sumberMediaDariPesan(mc);
    if (audio) {
      const pen = ambilPendingVideoLirik(kunci);
      if (pen) {
        if (!judul) judul = pen.judul || '';
        if (!teksLirik) teksLirik = pen.teksLirik || '';
      }
    }
    if (!audio) {
      // Belum ada media: simpan sebagai pending dua-langkah (judul/lirik
      // boleh menyusul), atau ambil lirik dari dokumen yang dibalas/dikirim.
      try {
        const dok = dokumenLirikDariPesan(mc);
        if (dok) {
          teksLirik = await unduhTeksDokumen(dok.node, unduh);
          if (!judul) judul = dok.nama.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        }
      } catch (e) {
        await balas('❌ Gagal membaca file lirik: ' + String(e.message || e).trim().split('\n').pop());
        return true;
      }
      simpanPendingVideoLirik(kunci, { judul, teksLirik });
      if (teksLirik) {
        await balas('📝 Lirik *' + (judul || 'video lirik') + '* tersimpan. Sekarang kirim *audio/video* lagunya (5 menit) — atau balas `!vl batal` untuk membatalkan.');
      } else {
        await balas(TEKS_BANTUAN_VIDEO);
      }
      return true;
    }
  } else {
    // Bukan perintah: hanya ditangani bila ada pending dua-langkah dari
    // pengirim yang sama, dan isinya memang lanjutan proses (media/lirik).
    const pen = ambilPendingVideoLirik(kunci);
    if (!pen) return false;
    audio = sumberMediaDariPesan(mc);
    if (audio) {
      judul = pen.judul || '';
      teksLirik = pen.teksLirik || teksTrim || '';
    } else {
      try {
        const dok = dokumenLirikDariPesan(mc);
        if (dok) {
          simpanPendingVideoLirik(kunci, { teksLirik: await unduhTeksDokumen(dok.node, unduh) });
          await balas('📝 Lirik dari *' + (dok.nama || 'file lirik') + '* tersimpan. Sekarang kirim *audio/video* lagunya (5 menit).');
          return true;
        }
      } catch (e) {
        await balas('❌ Gagal membaca file lirik: ' + String(e.message || e).trim().split('\n').pop());
        return true;
      }
      // Teks polos multi-baris = lirik susulan. Satu baris dibiarkan lewat
      // agar obrolan normal tidak tertelan pending.
      if (teksTrim && !/^[!./]/.test(teksTrim) && /\n/.test(teksTrim)) {
        simpanPendingVideoLirik(kunci, { teksLirik: teksTrim });
        await balas('📝 Lirik tersimpan. Sekarang kirim *audio/video* lagunya (5 menit) — ketik `!vl batal` untuk membatalkan.');
        return true;
      }
      return false;
    }
  }
  const mt = mimeDasar(audio.node);
  const namaBersih = slugJudul(judul || (audio.node.fileName || '').replace(/\.[^.]+$/, '') || 'lagu');
  if (!judul) judul = namaBersih.replace(/_/g, ' ');

  const dirTemp = path.join(__dirname, 'temp');
  fs.mkdirSync(dirTemp, { recursive: true });
  const id = idUnik();
  const ext = EXT_AUDIO[mt] || (audio.jenis === 'video' ? '.mp4' : '.mp3');
  const pathAudio = path.join(dirTemp, id + '_aud' + ext);
  const pathVideo = path.join(dirTemp, id + '_lirik.mp4');
  try {
    const ukuranMeta = angkaFileLength(audio.node.fileLength);
    if (ukuranMeta > 25 * 1024 * 1024) { await balas('❌ Media terlalu besar (maks 25 MB).'); return true; }
    if (!(await cekFFmpegVideo())) { await balas('❌ ffmpeg (libx264/aac) belum terinstall di server. Install: *sudo apt install -y ffmpeg* (Termux: *pkg install ffmpeg*), lalu restart bot.'); return true; }
    if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
      const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':vl', deps.rateLimitMs);
      if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
    }
    const infoAntre = infoAntreanRender();
    if (infoAntre.sedangBerjalan || infoAntre.jumlahAntrean > 0) {
      await balas('⏳ Antrean render video lirik: posisi ke-' + posisiAntreanBerikutnya() + ' — bot me-render satu per satu agar tidak bentrok. Permintaanmu tetap diproses, tunggu giliran ya.');
    } else {
      await balas('🎬 Menerima media, membuat video lirik *' + judul + '*… (render 1080×1920 bisa beberapa menit)');
    }
    const buf = await streamKeBuffer(await unduh(audio.node, audio.tipeDownload), 25 * 1024 * 1024);
    if (!buf.length) throw new Error('unduhan media kosong (0 byte)');
    if (buf.length > 25 * 1024 * 1024) throw new Error('media terlalu besar setelah diunduh (' + buf.length + ' byte)');
    fs.writeFileSync(pathAudio, buf);
    if ((await probeAdaAudioFile(pathAudio)) === false) {
      await balas('❌ Media ini tidak punya stream audio — video lirik butuh lagu/audio di dalamnya. Kirim audio, atau video yang ada suaranya.');
      return true;
    }
    let durasi = Number(audio.node.seconds || 0) || null;
    if (!durasi) durasi = await durasiAudioFile(pathAudio);

    let barisWaktu = uraiLirik(teksLirik, durasi);
    if (!barisWaktu.length) {
      if (await cekWhisper()) {
        await balas('🎧 Tanpa lirik — mentranskrip vokal otomatis (whisper, bisa beberapa menit)…');
        barisWaktu = uraiSrt(await transkripOtomatis(pathAudio, dirTemp));
      }
    }
    if (!barisWaktu.length) {
      await balas('❌ Belum ada lirik. Kirim ulang:\n`!vl ' + judul + '`\n`baris lirik 1`\n`baris lirik 2`\nlalu kirim audionya — atau sertakan lirik LRC bertimestamp `[00:12.00] …` di caption/balasan audio. Transkrip otomatis butuh `whisper` di server (pip install openai-whisper).');
      return true;
    }
    const hasil = await buatVideoLirik(Object.assign({
      audioPath: pathAudio, baris: barisWaktu, judul, outPath: pathVideo, log
    }, deps.opsiRender || {}));
    const videoBuf = fs.readFileSync(hasil.outPath);
    await sock.sendMessage(jid, {
      video: videoBuf, mimetype: 'video/mp4',
      caption: '🎬 *' + judul + '* — video lirik otomatis (OLED code, 9:16)\nBaris: ' + hasil.jumlahBaris + ' • Ukuran: ' + Math.round(videoBuf.length / 1024) + ' KB'
    }, { quoted: msg });
    catatStatistik('videoLirik');
    log('[OPSI 10] Video lirik terkirim ke ' + jid + ' (' + hasil.jumlahBaris + ' baris, ' + Math.round(hasil.renderMs / 1000) + ' dtk)');
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 10] Gagal membuat video lirik: ' + detail);
    await balas('❌ Gagal membuat video lirik: ' + detail);
    return true;
  } finally {
    pendingVideoLirik.delete(kunci);
    [pathAudio, pathVideo].forEach((f) => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} });
  }
}

module.exports = {
  prosesVideoLirik, buatVideoLirik, bangunFilter, cekFFmpegVideo, cekWhisper, renderSedangBerjalan, infoAntreanRender, posisiAntreanBerikutnya,
  uraiLrc, uraiSrt, uraiLirik, barisDariTeks, bagiWaktuRata, normalisasiBarisWaktu,
  kodekanBaris, escapeDrawtext, slugJudul, namaKode, perintahVideoLirik, audioDariPesan,
  sumberMediaDariPesan, dokumenLirikDariPesan, pendingVideoLirik,
  durasiAudioFile, transkripOtomatis, WARNA
};
