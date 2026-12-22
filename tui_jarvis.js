'use strict';
// tui_jarvis.js — antarmuka terminal layar penuh (TUI) untuk J.A.R.V.I.S.
// Tanpa dependensi baru: hanya ANSI escape + keypress bawaan Node.
// Fitur: layar alternatif, header/status bar, warna, pemotongan baris,
// riwayat perintah (panah atas/bawah), gulir transkrip (PgUp/PgDn),
// konfirmasi aksi di dalam layar, dan fallback mode baris untuk non-TTY.
const readline = require('readline');
const util = require('util');

const PROMPT_UTAMA = 'JARVIS ❯ ';

const ANSI_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  brightCyan: '\x1b[96m',
  green: '\x1b[32m',
  brightGreen: '\x1b[92m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
  magenta: '\x1b[35m',
  boldWhite: '\x1b[1;97m'
};

function lebarTeks(teks) {
  return [...String(teks == null ? '' : teks).replace(ANSI_RE, '')].length;
}

function potongAnsi(teks, lebar) {
  const s = String(teks == null ? '' : teks);
  const batas = Math.max(0, Math.floor(Number(lebar) || 0));
  if (batas <= 0) return '';
  let hasil = '';
  let tampak = 0;
  let adaAnsi = false;
  let i = 0;
  while (i < s.length && tampak < batas) {
    if (s.charCodeAt(i) === 27) {
      ANSI_RE.lastIndex = i;
      const m = ANSI_RE.exec(s);
      if (m && m.index === i) {
        hasil += m[0];
        adaAnsi = true;
        i += m[0].length;
        continue;
      }
    }
    const cp = s.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    hasil += ch;
    i += ch.length;
    tampak += 1;
  }
  if (i < s.length && adaAnsi) hasil += C.reset;
  return hasil;
}

function isiBaris(teks, lebar) {
  const isi = potongAnsi(teks, lebar);
  const sisa = Math.max(0, lebar - lebarTeks(isi));
  return isi + ' '.repeat(sisa);
}

function pecahTokenPanjang(token, lebar) {
  const bagian = [];
  let sisa = [...String(token)];
  while (sisa.length > lebar) {
    bagian.push(sisa.slice(0, lebar).join(''));
    sisa = sisa.slice(lebar);
  }
  if (sisa.length) bagian.push(sisa.join(''));
  return bagian;
}

// Bungkus teks polos per kata sesuai lebar tampilan, mempertahankan baris baru.
function bungkusTeks(teks, lebar) {
  const lebarAman = Math.max(8, Math.floor(Number(lebar) || 80));
  const hasil = [];
  const barisBaru = String(teks == null ? '' : teks).replace(/\r\n?/g, '\n').split('\n');
  for (const baris of barisBaru) {
    if (baris === '') { hasil.push(''); continue; }
    if (!baris.trim()) { hasil.push(''); continue; }
    const indentMentah = (/^\s*/.exec(baris) || [''])[0];
    const indent = indentMentah.slice(0, Math.min(6, Math.max(0, lebarAman - 4)));
    const sisaLebar = Math.max(4, lebarAman - lebarTeks(indent));
    const kata = baris.trim().split(/\s+/).filter(Boolean);
    let aktif = '';
    const dorong = () => { if (aktif !== '') { hasil.push(indent + aktif); aktif = ''; } };
    for (const k of kata) {
      if (lebarTeks(k) > sisaLebar) {
        dorong();
        const potongan = pecahTokenPanjang(k, sisaLebar);
        for (let i = 0; i < potongan.length; i++) {
          if (i === potongan.length - 1) aktif = potongan[i];
          else hasil.push(indent + potongan[i]);
        }
        continue;
      }
      if (aktif === '') aktif = k;
      else if (lebarTeks(aktif) + 1 + lebarTeks(k) <= sisaLebar) aktif += ' ' + k;
      else { dorong(); aktif = k; }
    }
    dorong();
  }
  return hasil;
}

function gayaBaris(baris, dalamKode) {
  if (dalamKode) return C.cyan + baris + C.reset;
  let t = baris;
  t = t.replace(/`([^`]+)`/g, C.brightCyan + '$1' + C.reset);
  if (!t.includes(C.reset)) {
    t = t.replace(/\*([^*]+)\*/g, C.bold + '$1' + C.reset);
  }
  if (/^(#{1,3}\s|🩺|🤖|📊|⚙️|👥|📢|🗓️|✅|❌|⚠️|🔧|🛑|⏸️|ℹ️|📄|🔍|🧹|📱|🌐|😄)/u.test(baris) || /^\s*[•\-*]\s/.test(baris)) {
    t = C.bold + t + C.reset;
  }
  return t;
}

// Render satu entri transkrip menjadi baris-baris ber-ANSI sesuai lebar.
function renderEntri(entri, lebar) {
  if (!entri || typeof entri !== 'object') return [];
  const lebarTotal = Math.max(20, Math.floor(Number(lebar) || 80));
  const jenis = entri.jenis || 'sistem';
  const teks = String(entri.teks == null ? '' : entri.teks);
  if (jenis === 'user') {
    return bungkusTeks(teks, lebarTotal - 2).map((l, i) => C.bold + C.brightGreen + (i === 0 ? '❯ ' : '  ') + l + C.reset);
  }
  if (jenis === 'assistant') {
    const isi = bungkusTeks(teks, lebarTotal - 4);
    const hasil = [];
    let dalamKode = false;
    for (let i = 0; i < isi.length; i++) {
      const l = isi[i];
      if (/^```/.test(l.trim())) {
        dalamKode = !dalamKode;
        hasil.push(C.dim + '  ─── blok kode ───' + C.reset);
        continue;
      }
      const prefix = i === 0 ? (C.bold + C.cyan + '◆ ' + C.reset) : '  ';
      const badan = dalamKode ? C.cyan + ('│ ' + l) + C.reset : gayaBaris(l, false);
      hasil.push(prefix + badan);
    }
    if (!hasil.length) hasil.push(C.bold + C.cyan + '◆ ' + C.reset + ' ');
    return hasil;
  }
  if (jenis === 'error') {
    return bungkusTeks(teks, lebarTotal - 2).map((l, i) => C.red + (i === 0 ? '✖ ' : '  ') + l + C.reset);
  }
  return bungkusTeks(teks, lebarTotal - 2).map((l, i) => C.dim + (i === 0 ? '· ' : '  ') + l + C.reset);
}

function susunBarisPrompt(prompt, buffer, posisi, lebar) {
  const lebarTotal = Math.max(20, Math.floor(Number(lebar) || 80));
  const promptTeks = prompt || PROMPT_UTAMA;
  const promptW = lebarTeks(promptTeks);
  const buf = String(buffer == null ? '' : buffer);
  const pos = Math.max(0, Math.min(buf.length, Number(posisi) || 0));
  const lebarPrompt = lebarTeks(promptTeks);
  const sisa = Math.max(4, lebarTotal - promptW - 1);
  let tampil = buf;
  let posTampil = pos;
  if (buf.length > sisa) {
    let mulai = 0;
    if (pos > sisa - 1) mulai = pos - (sisa - 1);
    tampil = buf.slice(mulai, mulai + sisa);
    posTampil = pos - mulai;
  }
  // Warna prompt hanya di awal agar perhitungan kolom kursor tetap tepat.
  const promptBerwarna = promptTeks === PROMPT_UTAMA
    ? C.bold + C.cyan + promptTeks + C.reset
    : promptTeks;
  const teks = promptBerwarna + tampil;
  return { teks: potongAnsi(teks, lebarTotal), kolom: Math.min(lebarTotal, lebarPrompt + posTampil + 1) };
}

function jamSekarang() {
  const d = new Date();
  const dua = (n) => String(n).padStart(2, '0');
  return dua(d.getHours()) + ':' + dua(d.getMinutes()) + ':' + dua(d.getSeconds());
}

function buatBingkaiAtas(header, lebar) {
  const lw = Math.max(40, lebar);
  const kiriJudul = ' 🤖 J.A.R.V.I.S · AGEN AI LOKAL ';
  const kananJudul = header && header.versi ? ' WA BOT TERMINAL v' + header.versi + ' ' : ' WA BOT TERMINAL ';
  let isiAtas;
  const ruangSisa = lw - 4 - lebarTeks(kiriJudul) - lebarTeks(kananJudul);
  if (ruangSisa >= 1) isiAtas = kiriJudul + '─'.repeat(ruangSisa) + kananJudul;
  else {
    const polos = kiriJudul.trimEnd();
    isiAtas = potongAnsi(polos, lw - 4);
    isiAtas += '─'.repeat(Math.max(0, lw - 4 - lebarTeks(isiAtas)));
  }
  const baris1 = C.bold + C.cyan + '╭─' + isiAtas + '─╮' + C.reset;
  const koneksi = header && header.koneksi ? header.koneksi : '...';
  const akun = header && header.akun ? header.akun : '-';
  const mesin = header && header.mesin ? header.mesin : 'Native';
  const waktu = header && header.waktu ? header.waktu : jamSekarang();
  const isiTengah = '● ' + koneksi + '  ·  Akun ' + akun + '  ·  Mesin ' + mesin + '  ·  ' + waktu;
  const baris2 = C.cyan + '│ ' + isiBaris(potongAnsi(isiTengah, lw - 4), lw - 4) + ' │' + C.reset;
  const baris3 = C.cyan + '╰─' + '─'.repeat(lw - 4) + '─╯' + C.reset;
  return [baris1, baris2, baris3];
}

function susunBarisStatus(state, header, lebar) {
  const offset = Math.max(0, Number(state.offset) || 0);
  const kiri = ' ' + (state.busy && !state.menungguInput ? '⏳ memproses…' : '● siap') +
    ' │ ' + (header.koneksi || '...') +
    ' │ akun ' + (header.akun || '-') +
    ' │ ' + (header.mesin || 'Native') +
    (header.tool ? ' │ ' + header.tool + ' tool' : '') + ' ';
  const offsetTeks = offset > 0 ? '▲' + offset + ' baris · PgUp/PgDn ' : '';
  const kandidatKanan = [
    offsetTeks + '↑↓ riwayat · PgUp/PgDn gulir · /help · Ctrl+C keluar ',
    offsetTeks + '↑↓ riwayat · /help · Ctrl+C keluar ',
    offsetTeks + '/help · Ctrl+C keluar ',
    offsetTeks + 'Ctrl+C keluar ',
    offsetTeks
  ];
  let isi = kiri;
  for (const kanan of kandidatKanan) {
    if (lebarTeks(kiri) + lebarTeks(kanan) <= lebar) {
      isi = kiri + ' '.repeat(lebar - lebarTeks(kiri) - lebarTeks(kanan)) + kanan;
      break;
    }
  }
  return '\x1b[7m' + isiBaris(isi, lebar) + C.reset;
}

// Susun seluruh layar layar penuh. Diekspor agar mudah diuji tanpa TTY.
function susunLayar(state = {}) {
  const lebar = Math.max(40, Math.floor(Number(state.lebar) || 80));
  const tinggi = Math.max(12, Math.floor(Number(state.tinggi) || 24));
  const tinggiTranskrip = Math.max(1, tinggi - 5);
  const header = state.header || {};
  const entri = Array.isArray(state.entri) ? state.entri : [];
  const semuaBaris = [];
  for (const e of entri) {
    for (const l of renderEntri(e, lebar)) semuaBaris.push(potongAnsi(l, lebar));
  }
  const maxOffset = Math.max(0, semuaBaris.length - tinggiTranskrip);
  const offset = Math.max(0, Math.min(maxOffset, Math.floor(Number(state.offset) || 0)));
  const akhir = semuaBaris.length - offset;
  const awal = Math.max(0, akhir - tinggiTranskrip);
  const tampil = semuaBaris.slice(awal, akhir);
  while (tampil.length < tinggiTranskrip) tampil.push('');
  tampil.length = tinggiTranskrip;

  const headerBaris = buatBingkaiAtas(header, lebar);
  const statusBaris = susunBarisStatus({ busy: Boolean(state.busy), menungguInput: Boolean(state.menungguInput), offset }, header, lebar);

  let promptBaris;
  let kolomKursor = 1;
  if (state.busy && !state.menungguInput) {
    promptBaris = ' ' + C.bold + C.yellow + '⏳ J.A.R.V.I.S sedang memproses… (PgUp/PgDn untuk melihat riwayat)' + C.reset;
    promptBaris = potongAnsi(promptBaris, lebar);
  } else {
    const p = susunBarisPrompt(state.prompt || 'JARVIS ❯ ', state.buffer || '', state.posisi || 0, lebar);
    promptBaris = p.teks;
    kolomKursor = p.kolom;
  }

  const baris = [...headerBaris, ...tampil, statusBaris, promptBaris];
  return { baris, barisPrompt: tinggi, kolomKursor, tinggi, lebar, offset };
}

function hitungTotalBaris(entri, lebar) {
  let total = 0;
  for (const e of entri || []) total += renderEntri(e, lebar).length;
  return total;
}

function teksBantuanTui() {
  return [
    '⌨️ *PINTASAN TUI J.A.R.V.I.S*',
    '• /help — tampilkan pintasan ini',
    '• /doctor atau /diagnosa — periksa instalasi bot',
    '• /fix — perbaiki masalah otomatis',
    '• /status — status bot, akun, statistik',
    '• /tools — daftar lengkap tool agen',
    '• /sysinfo — kondisi sistem (CPU/RAM/uptime)',
    '• /ip — alamat IP publik · /wiki <topik> · /cuaca <kota>',
    '• /hitung <rumus> · /qr <teks> · /waktu · /tr <teks> · /konversi 10 km m',
    '• /ai <teks> — paksa mesin Ollama lokal (bila aktif)',
    '• /clear — bersihkan transkrip · /history — riwayat input · /quit — keluar',
    '• Panah ↑/↓ = riwayat perintah · PgUp/PgDn = gulir transkrip · Ctrl+L = gambar ulang',
    'Ketik perintah bebas Bahasa Indonesia, contoh: "diagnosa", "aktifkan antilink di grup ini", "kirim pesan ke 628xxx: halo".'
  ].join('\n');
}

function uraikanPerintahTui(teksMentah) {
  const asli = String(teksMentah == null ? '' : teksMentah).trim();
  if (!asli) return { aksi: 'kosong' };
  if (/^\/?(quit|exit|q|keluar|kembali)$/i.test(asli)) return { aksi: 'keluar' };
  if (/^\/(clear|cls|bersih)$/i.test(asli)) return { aksi: 'bersih' };
  if (/^\/(help|\?)$/i.test(asli)) return { aksi: 'bantuan' };
  if (/^\/history$/i.test(asli)) return { aksi: 'riwayat' };

  if (asli.startsWith('/')) {
    const tanpaGaris = asli.slice(1).trim();
    const spasi = tanpaGaris.search(/\s/);
    const cmd = (spasi < 0 ? tanpaGaris : tanpaGaris.slice(0, spasi)).toLowerCase();
    const rest = spasi < 0 ? '' : tanpaGaris.slice(spasi + 1).trim();
    const butuhArg = (contoh) => ({ aksi: 'pesan', teks: '⚠️ Format: /' + cmd + ' ' + contoh, tampilan: asli });
    if (cmd === 'doctor' || cmd === 'diagnosa') return { aksi: 'jalankan', teks: 'diagnosa', tampilan: asli };
    if (cmd === 'fix' || cmd === 'perbaiki') return { aksi: 'jalankan', teks: 'perbaiki' + (rest ? ' ' + rest : ''), tampilan: asli };
    if (cmd === 'status') return { aksi: 'jalankan', teks: 'status bot', tampilan: asli };
    if (cmd === 'tools' || cmd === 'bantuan') return { aksi: 'jalankan', teks: 'bantuan', tampilan: asli };
    if (cmd === 'ai') {
      if (!rest) return butuhArg('<teks>');
      return { aksi: 'jalankan', teks: rest, opsi: { mesin: 'ollama' }, tampilan: asli };
    }
    if (cmd === 'sysinfo') return { aksi: 'jalankan', teks: 'sysinfo', tampilan: asli };
    if (cmd === 'ip') return { aksi: 'jalankan', teks: rest ? 'ipinfo ' + rest : 'ip publik', tampilan: asli };
    if (cmd === 'wiki') return rest ? { aksi: 'jalankan', teks: 'wiki ' + rest, tampilan: asli } : butuhArg('<topik>');
    if (cmd === 'cuaca') return rest ? { aksi: 'jalankan', teks: 'cuaca ' + rest, tampilan: asli } : butuhArg('<kota>');
    if (cmd === 'hitung' || cmd === 'calc') return rest ? { aksi: 'jalankan', teks: 'hitung ' + rest, tampilan: asli } : butuhArg('<rumus>');
    if (cmd === 'qr') return rest ? { aksi: 'jalankan', teks: 'qr ' + rest, tampilan: asli } : butuhArg('<teks/link>');
    if (cmd === 'waktu' || cmd === 'jam') return { aksi: 'jalankan', teks: 'waktu', tampilan: asli };
    if (cmd === 'tr' || cmd === 'terjemah' || cmd === 'translate') return rest ? { aksi: 'jalankan', teks: 'terjemah ' + rest, tampilan: asli } : butuhArg('<teks>');
    if (cmd === 'konversi' || cmd === 'convert') return rest ? { aksi: 'jalankan', teks: 'konversi ' + rest, tampilan: asli } : butuhArg('<angka> <dari> <ke>');
    if (cmd === 'fakta') return { aksi: 'jalankan', teks: 'fakta', tampilan: asli };
    if (cmd === 'quote') return { aksi: 'jalankan', teks: 'quote', tampilan: asli };
    if (cmd === 'joke') return { aksi: 'jalankan', teks: 'joke', tampilan: asli };
    if (cmd === 'base64') return rest ? { aksi: 'jalankan', teks: 'base64 ' + rest, tampilan: asli } : butuhArg('<teks>');
    if (cmd === 'unbase64' || cmd === 'decode64') return rest ? { aksi: 'jalankan', teks: 'unbase64 ' + rest, tampilan: asli } : butuhArg('<kode>');
    return { aksi: 'pesan', teks: '❓ Perintah TUI tidak dikenal: /' + cmd + '. Ketik /help untuk daftar pintasan.', tampilan: asli };
  }

  return { aksi: 'jalankan', teks: asli, tampilan: asli };
}

function teksEntriAwal() {
  return [
    'Halo! Saya *J.A.R.V.I.S*, agen AI lokal di perangkat ini (tanpa cloud).',
    '',
    'Saya bisa membantu:',
    '• 🔧 *Instalasi & bug* — diagnosa, perbaiki, cek sintaks, jalankan tes',
    '• 👥 *Manajemen grup WA* — info/atur grup, kick/promote/demote',
    '• 📨 *Fitur WA* — kirim pesan, spam terkontrol, broadcast, jadwal, backup',
    '• 📄 *File & kode* — baca, cari, ganti dengan backup + rollback otomatis',
    '',
    'Ketik perintah bebas (mis. "diagnosa", "aktifkan antilink di grup ini", "kirim pesan ke 628xxx: halo").',
    'Ketik *bantuan* untuk semua tool, /help untuk pintasan TUI, atau /quit untuk keluar.'
  ].join('\n');
}

// =====================================================================
// MODE LAYAR PENUH (TTY)
// =====================================================================
function jalankanInteraktif(opsi) {
  return new Promise((resolve) => {
    const input = opsi.input || process.stdin;
    const output = opsi.output || process.stdout;
    const riwayatLlm = [];
    const state = {
      entri: [{ jenis: 'assistant', teks: teksEntriAwal() }],
      buffer: '',
      posisi: 0,
      riwayatInput: [],
      idxRiwayat: -1,
      draftRiwayat: '',
      offset: 0,
      busy: false,
      menungguInput: false,
      prompt: 'JARVIS ❯ ',
      penyelesai: null,
      selesai: false
    };

    const ukuran = () => ({
      lebar: Math.max(40, Number(output.columns) || 80),
      tinggi: Math.max(12, Number(output.rows) || 24)
    });

    const headerSekarang = () => {
      let st = {};
      try {
        st = typeof opsi.status === 'function' ? (opsi.status() || {}) : (opsi.status || {});
      } catch (_) { st = {}; }
      return {
        koneksi: st.koneksi || '...',
        akun: st.akun || '-',
        mesin: st.mesin || 'Native',
        tool: st.tool,
        waktu: st.waktu || jamSekarang(),
        versi: opsi.versi || st.versi || ''
      };
    };

    const render = () => {
      if (state.selesai) return;
      const { lebar, tinggi } = ukuran();
      const lapis = susunLayar({
        lebar, tinggi,
        header: headerSekarang(),
        entri: state.entri,
        offset: state.offset,
        prompt: state.prompt,
        buffer: state.buffer,
        posisi: state.posisi,
        busy: state.busy,
        menungguInput: state.menungguInput
      });
      state.offset = lapis.offset;
      output.write('\x1b[2J\x1b[H' + lapis.baris.join('\r\n'));
      if (state.penyelesai) {
        output.write('\x1b[?25h\x1b[' + lapis.barisPrompt + ';' + lapis.kolomKursor + 'H');
      } else {
        output.write('\x1b[?25l');
      }
    };

    const gambarPrompt = () => {
      if (state.selesai || !state.penyelesai) return;
      const { lebar, tinggi } = ukuran();
      const p = susunBarisPrompt(state.prompt, state.buffer, state.posisi, lebar);
      output.write('\x1b[' + tinggi + ';1H\x1b[2K' + p.teks + '\x1b[?25h\x1b[' + tinggi + ';' + p.kolom + 'H');
    };

    const tambahEntri = (jenis, teks) => {
      if (state.selesai) return;
      state.entri.push({ jenis, teks: String(teks == null ? '' : teks) });
      if (state.entri.length > 60) state.entri.splice(0, state.entri.length - 60);
      const { lebar, tinggi } = ukuran();
      const tinggiTranskrip = Math.max(1, tinggi - 5);
      state.offset = 0;
      if (jenis === 'assistant') {
        const barisEntri = renderEntri(state.entri[state.entri.length - 1], lebar);
        if (barisEntri.length > tinggiTranskrip) {
          const total = hitungTotalBaris(state.entri, lebar);
          const awalEntri = total - barisEntri.length;
          state.offset = Math.max(0, total - awalEntri - tinggiTranskrip);
        }
      }
    };

    const geserSkrol = (delta) => {
      const { lebar, tinggi } = ukuran();
      const tinggiTranskrip = Math.max(1, tinggi - 5);
      const total = hitungTotalBaris(state.entri, lebar);
      const maks = Math.max(0, total - tinggiTranskrip);
      state.offset = Math.max(0, Math.min(maks, state.offset + delta));
      render();
    };

    const mintaBaris = (promptBaru) => {
      state.prompt = promptBaru || 'JARVIS ❯ ';
      state.buffer = '';
      state.posisi = 0;
      state.idxRiwayat = -1;
      state.draftRiwayat = '';
      state.menungguInput = true;
      return new Promise((res) => {
        state.penyelesai = (nilai) => {
          state.penyelesai = null;
          state.menungguInput = false;
          res(nilai);
        };
        render();
      });
    };

    const selesaikanBaris = (nilai) => {
      const selesai = state.penyelesai;
      if (!selesai) return;
      selesai(nilai);
      render();
    };

    const kirimBaris = () => {
      const baris = state.buffer;
      if (baris.trim() && state.prompt === PROMPT_UTAMA) {
        if (state.riwayatInput[state.riwayatInput.length - 1] !== baris) state.riwayatInput.push(baris);
        if (state.riwayatInput.length > 200) state.riwayatInput.splice(0, state.riwayatInput.length - 200);
      }
      state.buffer = '';
      state.posisi = 0;
      state.idxRiwayat = -1;
      state.draftRiwayat = '';
      selesaikanBaris(baris);
    };

    const keluarTui = () => {
      if (state.selesai) return;
      if (state.penyelesai) {
        const selesai = state.penyelesai;
        state.penyelesai = null;
        state.menungguInput = false;
        selesai(null);
      }
    };

    const onKey = (str, key = {}) => {
      if (state.selesai) return;
      const nama = key && key.name ? key.name : '';
      const ctrl = Boolean(key && key.ctrl);
      const meta = Boolean(key && key.meta);

      if (ctrl && nama === 'c') {
        if (state.busy && !state.menungguInput) return;
        if (state.menungguInput && state.prompt !== PROMPT_UTAMA) {
          // Batalkan prompt konfirmasi (dianggap jawaban kosong = tidak).
          state.buffer = '';
          state.posisi = 0;
          selesaikanBaris('');
          return;
        }
        if (state.buffer) {
          state.buffer = '';
          state.posisi = 0;
          gambarPrompt();
        } else {
          keluarTui();
        }
        return;
      }
      if (ctrl && nama === 'l') { render(); return; }
      if (nama === 'pageup') { geserSkrol(+Math.max(1, ukuran().tinggi - 6)); return; }
      if (nama === 'pagedown') { geserSkrol(-Math.max(1, ukuran().tinggi - 6)); return; }

      if (!state.penyelesai) return;
      if (nama === 'return' || nama === 'enter' || str === '\r' || str === '\n') {
        kirimBaris();
        return;
      }
      if (ctrl && nama === 'd') {
        if (!state.buffer) keluarTui();
        return;
      }
      if (ctrl && nama === 'a') { state.posisi = 0; gambarPrompt(); return; }
      if (ctrl && nama === 'e') { state.posisi = state.buffer.length; gambarPrompt(); return; }
      if (ctrl && nama === 'u') { state.buffer = ''; state.posisi = 0; gambarPrompt(); return; }
      if (ctrl && nama === 'k') { state.buffer = state.buffer.slice(0, state.posisi); gambarPrompt(); return; }
      if (ctrl && nama === 'w') {
        const kiri = state.buffer.slice(0, state.posisi);
        const baru = kiri.replace(/\s*\S+$/, '');
        state.buffer = baru + state.buffer.slice(state.posisi);
        state.posisi = baru.length;
        gambarPrompt();
        return;
      }
      if (nama === 'backspace') {
        if (state.posisi > 0) {
          state.buffer = state.buffer.slice(0, state.posisi - 1) + state.buffer.slice(state.posisi);
          state.posisi -= 1;
          gambarPrompt();
        }
        return;
      }
      if (nama === 'delete') {
        if (state.posisi < state.buffer.length) {
          state.buffer = state.buffer.slice(0, state.posisi) + state.buffer.slice(state.posisi + 1);
          gambarPrompt();
        }
        return;
      }
      if (nama === 'left') {
        if (state.posisi > 0) { state.posisi -= 1; gambarPrompt(); }
        return;
      }
      if (nama === 'right') {
        if (state.posisi < state.buffer.length) { state.posisi += 1; gambarPrompt(); }
        return;
      }
      if (nama === 'home') { state.posisi = 0; gambarPrompt(); return; }
      if (nama === 'end') { state.posisi = state.buffer.length; gambarPrompt(); return; }
      if (nama === 'up') {
        const h = state.riwayatInput;
        if (!h.length) return;
        if (state.idxRiwayat === -1) {
          state.draftRiwayat = state.buffer;
          state.idxRiwayat = h.length - 1;
        } else if (state.idxRiwayat > 0) {
          state.idxRiwayat -= 1;
        }
        state.buffer = h[state.idxRiwayat];
        state.posisi = state.buffer.length;
        gambarPrompt();
        return;
      }
      if (nama === 'down') {
        const h = state.riwayatInput;
        if (state.idxRiwayat === -1) return;
        state.idxRiwayat += 1;
        if (state.idxRiwayat >= h.length) {
          state.idxRiwayat = -1;
          state.buffer = state.draftRiwayat;
        } else {
          state.buffer = h[state.idxRiwayat];
        }
        state.posisi = state.buffer.length;
        gambarPrompt();
        return;
      }
      if (ctrl || meta) return;
      const bersih = String(str == null ? '' : str).replace(/[\r\n]+/g, ' ');
      if (!bersih || /^[\x00-\x1f\x7f]+$/.test(bersih)) return;
      state.buffer = state.buffer.slice(0, state.posisi) + bersih + state.buffer.slice(state.posisi);
      state.posisi += bersih.length;
      gambarPrompt();
    };

    const tanganiResize = () => render();

    const bereskan = () => {
      if (state.selesai) return;
      state.selesai = true;
      input.removeListener('keypress', onKey);
      output.removeListener('resize', tanganiResize);
      try { input.setRawMode(false); } catch (_) {}
      try { input.pause(); } catch (_) {}
      output.write('\x1b[?7h\x1b[?25h\x1b[?1049l');
      if (typeof opsi.tangkapLog === 'function') {
        try { opsi.tangkapLog(null); } catch (_) {}
      }
      if (typeof opsi.daftarPemulih === 'function') {
        try { opsi.daftarPemulih(null); } catch (_) {}
      }
      if (state.penyelesai) {
        const selesai = state.penyelesai;
        state.penyelesai = null;
        state.menungguInput = false;
        selesai(null);
      }
      resolve();
    };

    const konfirmasi = async (deskripsi) => {
      tambahEntri('sistem', '⚠️ Aksi butuh konfirmasi:\n' + deskripsi);
      const jawab = await mintaBaris('Lanjutkan? [y/N] ❯ ');
      const setuju = jawab != null && /^(y|ya|yes)$/i.test(String(jawab).trim());
      tambahEntri('sistem', setuju ? '✔ Disetujui — menjalankan aksi…' : '✖ Dibatalkan oleh pengguna.');
      return setuju;
    };

    const jalankanLoop = async () => {
      try {
        input.setRawMode(true);
        input.resume();
        if (typeof input.setEncoding === 'function') input.setEncoding('utf8');
        readline.emitKeypressEvents(input);
        input.on('keypress', onKey);
        output.on('resize', tanganiResize);
        output.write('\x1b[?1049h\x1b[?7l\x1b[2J\x1b[H\x1b[?25l');
        if (typeof opsi.tangkapLog === 'function') {
          opsi.tangkapLog((metode, args) => {
            if (state.selesai) return;
            let teks;
            try { teks = util.format(...args); } catch (_) { teks = args.map(String).join(' '); }
            const label = metode === 'warn' ? '⚠️ ' : metode === 'error' ? '❌ ' : '';
            tambahEntri('sistem', label + teks);
            render();
          });
        }
        render();

        for (;;) {
          if (state.selesai) break;
          const baris = await mintaBaris('JARVIS ❯ ');
          if (baris == null || state.selesai) break;
          const cmd = uraikanPerintahTui(baris);
          if (cmd.aksi === 'kosong') continue;
          if (cmd.aksi === 'keluar') break;
          if (cmd.aksi === 'bersih') {
            state.entri = [];
            state.offset = 0;
            render();
            continue;
          }
          if (cmd.aksi === 'riwayat') {
            const daftar = state.riwayatInput;
            tambahEntri('sistem', daftar.length ? '🕘 Riwayat input:\n' + daftar.map((x, i) => (i + 1) + '. ' + x).join('\n') : '🕘 Riwayat input masih kosong.');
            render();
            continue;
          }
          if (cmd.aksi === 'bantuan') {
            tambahEntri('sistem', teksBantuanTui());
            render();
            continue;
          }
          if (cmd.aksi === 'pesan') {
            tambahEntri('sistem', cmd.teks);
            render();
            continue;
          }

          tambahEntri('user', cmd.tampilan || String(baris).trim());
          state.busy = true;
          state.offset = 0;
          render();
          let hasil = null;
          try {
            const basis = typeof opsi.konteks === 'function' ? (opsi.konteks() || {}) : (opsi.konteks || {});
            const ctx = Object.assign({}, basis, { konfirmasi });
            const opsiAgen = Object.assign({ riwayat: riwayatLlm.slice(), log: () => {} }, cmd.opsi || {});
            hasil = await opsi.jalankan(cmd.teks, ctx, opsiAgen);
          } catch (e) {
            hasil = { ok: false, teks: '❌ Terjadi kesalahan: ' + (e && e.message ? e.message : String(e)) };
          }
          if (state.selesai) break;
          state.busy = false;
          state.menungguInput = false;
          const teksHasil = hasil && typeof hasil === 'object' && hasil.teks
            ? String(hasil.teks)
            : (hasil && typeof hasil === 'object' ? '✅ Selesai.' : String(hasil || '✅ Selesai.'));
          const jenisHasil = hasil && typeof hasil === 'object' && hasil.ok === false && !hasil.teks ? 'error' : 'assistant';
          tambahEntri(jenisHasil, teksHasil);
          if (hasil && typeof hasil === 'object' && hasil.teks && !hasil.tertunda) {
            riwayatLlm.push({ role: 'user', content: cmd.teks }, { role: 'assistant', content: teksHasil.slice(0, 1500) });
            if (riwayatLlm.length > 8) riwayatLlm.splice(0, riwayatLlm.length - 8);
          }
          render();
        }
      } catch (e) {
        // Jangan biarkan error TUI menjatuhkan bot; tampilkan pesan lalu kembali.
        if (!state.selesai) {
          bereskan();
          const tulis = (opsi.output || process.stdout).write.bind(opsi.output || process.stdout);
          tulis('\n❌ TUI J.A.R.V.I.S gagal: ' + (e && e.message ? e.message : String(e)) + '\n');
        }
      } finally {
        bereskan();
      }
    };

    if (typeof opsi.daftarPemulih === 'function') {
      try { opsi.daftarPemulih(bereskan); } catch (_) {}
    }
    jalankanLoop();
  });
}

// =====================================================================
// FALLBACK NON-TTY (dipakai bila input/output bukan terminal)
// =====================================================================
async function jalankanSederhana(opsi) {
  const input = opsi.input || process.stdin;
  const output = opsi.output || process.stdout;
  const rl = readline.createInterface({ input, output, terminal: false, crlfDelay: Infinity });
  const antrian = [];
  const penunggu = [];
  let tutup = false;
  rl.on('line', (l) => {
    if (penunggu.length) penunggu.shift()(l);
    else antrian.push(l);
  });
  rl.on('close', () => {
    tutup = true;
    while (penunggu.length) penunggu.shift()(null);
  });
  const baca = (prompt) => new Promise((res) => {
    output.write(prompt);
    if (antrian.length) return res(antrian.shift());
    if (tutup) return res(null);
    penunggu.push(res);
  });
  const konfirmasi = async (deskripsi) => {
    output.write('\n⚠️ Aksi butuh konfirmasi:\n' + deskripsi + '\n');
    const jawab = await baca('Lanjutkan? [y/N] > ');
    return jawab != null && /^(y|ya|yes)$/i.test(String(jawab).trim());
  };
  const riwayatLlm = [];
  output.write('🤖 J.A.R.V.I.S — agen AI lokal (mode terminal sederhana). Ketik /help, /quit.\n\n');
  for (;;) {
    const baris = await baca('JARVIS > ');
    if (baris == null) break;
    const cmd = uraikanPerintahTui(baris);
    if (cmd.aksi === 'kosong' || cmd.aksi === 'bersih') continue;
    if (cmd.aksi === 'keluar') break;
    if (cmd.aksi === 'bantuan') { output.write(teksBantuanTui() + '\n\n'); continue; }
    if (cmd.aksi === 'riwayat' || cmd.aksi === 'pesan') { output.write(cmd.teks || 'Riwayat input tersedia di mode TTY.\n'); output.write('\n'); continue; }
    output.write('\n');
    let hasil;
    try {
      const basis = typeof opsi.konteks === 'function' ? (opsi.konteks() || {}) : (opsi.konteks || {});
      const ctx = Object.assign({}, basis, { konfirmasi });
      hasil = await opsi.jalankan(cmd.teks, ctx, Object.assign({ riwayat: riwayatLlm.slice(), log: () => {} }, cmd.opsi || {}));
    } catch (e) {
      hasil = { ok: false, teks: '❌ ' + (e && e.message ? e.message : String(e)) };
    }
    const teks = hasil && typeof hasil === 'object' && hasil.teks ? hasil.teks : '✅ Selesai.';
    output.write(teks + '\n\n');
    if (hasil && typeof hasil === 'object' && hasil.teks && !hasil.tertunda) {
      riwayatLlm.push({ role: 'user', content: cmd.teks }, { role: 'assistant', content: String(teks).slice(0, 1500) });
      if (riwayatLlm.length > 8) riwayatLlm.splice(0, riwayatLlm.length - 8);
    }
  }
  try { rl.close(); } catch (_) {}
}

async function jalankanTuiJarvis(opsi = {}) {
  const input = opsi.input || process.stdin;
  const output = opsi.output || process.stdout;
  const interaktif = Boolean(input.isTTY && output.isTTY && typeof input.setRawMode === 'function');
  if (!interaktif) return jalankanSederhana(opsi);
  return jalankanInteraktif(opsi);
}

module.exports = {
  C,
  lebarTeks, potongAnsi, isiBaris, bungkusTeks, renderEntri, gayaBaris,
  susunBarisPrompt, susunLayar, uraikanPerintahTui, teksBantuanTui,
  teksEntriAwal, jalankanTuiJarvis
};
