'use strict';
// tui_aplikasi.js — antarmuka terminal layar penuh untuk seluruh aplikasi
// (seperti nano/htop): memakai buffer layar alternatif ANSI murni tanpa
// dependensi baru. Semua console.log dan prompt terminal.js dirender di
// dalam bingkai (header/status/transkrip/input) dengan gulir PgUp/PgDn,
// riwayat input, dan pemulihan terminal otomatis saat keluar/error.
const readline = require('readline');
const util = require('util');
const {
  C, lebarTeks, potongAnsi, isiBaris, renderEntri, susunBarisPrompt
} = require('./tui_jarvis');

const PROMPT_DEFAULT = '❯ ';
const MAX_ENTRI = 500;
const QR_RE = /[█▀▄\u2800-\u28FF]/;
const ANSI_DI_AWAL_RE = /^\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])/;

function jamSekarang() {
  const d = new Date();
  const dua = (n) => String(n).padStart(2, '0');
  return dua(d.getHours()) + ':' + dua(d.getMinutes()) + ':' + dua(d.getSeconds());
}

// Tentukan apakah layar penuh aman dipakai: butuh TTY interaktif + raw mode.
// Non-TTY/headless, TERM=dumb, atau WA_TUI=0 tetap memakai mode baris biasa.
function bisaPakaiTuiAplikasi(opsi = {}) {
  const input = opsi.input || process.stdin;
  const output = opsi.output || process.stdout;
  const env = opsi.env || process.env;
  return Boolean(
    env.WA_TUI !== '0' && env.TERM !== 'dumb' &&
    input && output && input.isTTY && output.isTTY &&
    typeof input.setRawMode === 'function'
  );
}

// Cari indeks (UTF-16) tempat lebar tampak mencapai `lebar`, tanpa memotong
// escape ANSI di tengah jalan.
function cariTitikPotong(teks, lebar) {
  const s = String(teks == null ? '' : teks);
  const batas = Math.max(1, Math.floor(Number(lebar) || 1));
  let tampak = 0;
  let i = 0;
  while (i < s.length && tampak < batas) {
    if (s.charCodeAt(i) === 27) {
      const m = ANSI_DI_AWAL_RE.exec(s.slice(i));
      if (m) { i += m[0].length; continue; }
    }
    const cp = s.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    i += ch.length;
    tampak += 1;
  }
  return i;
}

// Bungkus satu teks log menjadi baris-baris selebar `lebar`, mempertahankan
// spasi penting (QR code blok) dan indentasi awal baris.
function bungkusLog(teks, lebar) {
  const lebarAman = Math.max(8, Math.floor(Number(lebar) || 80));
  const hasil = [];
  const sumber = String(teks == null ? '' : teks).replace(/\r\n?/g, '\n');
  const barisBaru = sumber.split('\n');
  for (const baris of barisBaru) {
    if (baris === '') { hasil.push(''); continue; }
    if (lebarTeks(baris) <= lebarAman) { hasil.push(baris); continue; }
    if (QR_RE.test(baris)) {
      let sisa = [...baris];
      while (sisa.length > lebarAman) {
        hasil.push(sisa.slice(0, lebarAman).join(''));
        sisa = sisa.slice(lebarAman);
      }
      if (sisa.length) hasil.push(sisa.join(''));
      continue;
    }
    const indentMentah = (/^\s*/.exec(baris) || [''])[0];
    const indent = indentMentah.slice(0, Math.min(8, Math.max(0, lebarAman - 8)));
    let sisa = baris;
    let pengaman = 0;
    while (lebarTeks(sisa) > lebarAman && pengaman++ < 10_000) {
      const cut = cariTitikPotong(sisa, lebarAman);
      const bagian = sisa.slice(0, cut);
      const spasi = Math.max(bagian.lastIndexOf(' '), bagian.lastIndexOf('\t'));
      let potong = cut;
      if (spasi > 0 && lebarTeks(bagian.slice(0, spasi)) >= Math.floor(lebarAman * 0.4)) potong = spasi;
      let kiri = sisa.slice(0, potong).replace(/\s+$/, '');
      if (!kiri) { kiri = sisa.slice(0, cut); potong = cut; }
      hasil.push(kiri);
      const kanan = sisa.slice(potong).replace(/^\s+/, '');
      if (!kanan) break;
      sisa = indent + kanan;
    }
    if (sisa) hasil.push(sisa);
  }
  return hasil;
}

function gayaLog(teks, metode) {
  const s = String(teks == null ? '' : teks);
  if (!s) return '';
  if (s.includes('\x1b[')) return s;
  if (QR_RE.test(s)) return s;
  if (metode === 'error' || /❌/.test(s)) return C.red + s + C.reset;
  if (metode === 'warn' || /⚠️/.test(s)) return C.yellow + s + C.reset;
  if (/✅/.test(s)) return C.green + s + C.reset;
  if (/^\s*(={3,}|─{3,}|╭|╰|├)/.test(s)) return C.cyan + s + C.reset;
  if (/^(\[OPSI|\[DASHBOARD\]|\[MONITOR\]|\[BACKUP\]|\[JARVIS\]|\[SESI WA\]|\[CLOUD API\]|🤖|📴|🔒)/.test(s.trim())) {
    return C.bold + C.cyan + s + C.reset;
  }
  if (/^\s*\[[0-9+]\]/.test(s)) {
    return s.replace(/^(\s*)(\[[^\]]+\])/, (m, a, b) => a + C.bold + C.brightCyan + b + C.reset);
  }
  return s;
}

function renderEntriAplikasi(entri, lebar) {
  const lebarAman = Math.max(20, Math.floor(Number(lebar) || 80));
  const jenis = entri && entri.jenis ? entri.jenis : 'log';
  const teks = String(entri && entri.teks != null ? entri.teks : '');
  if (jenis === 'user' || jenis === 'assistant' || jenis === 'error' || jenis === 'sistem') {
    return renderEntri({ jenis, teks }, lebarAman);
  }
  if (jenis === 'input') {
    const isi = bungkusLog(teks, Math.max(8, lebarAman - 2));
    return isi.map((l, i) => C.dim + (i === 0 ? '› ' : '  ') + C.reset + C.brightGreen + l + C.reset);
  }
  const metode = entri && entri.metode ? entri.metode : (jenis === 'warn' ? 'warn' : jenis === 'error' ? 'error' : 'log');
  return bungkusLog(teks, lebarAman).map((l) => gayaLog(l, metode));
}

function buatHeaderAplikasi(header, lebar) {
  const lw = Math.max(40, lebar);
  const kiri = (header && header.judulKiri) || ' 🤖 WA BOT TERMINAL · ALL-IN-ONE ';
  const kanan = (header && header.judulKanan) || ' ';
  let isiAtas;
  const sisa = lw - 4 - lebarTeks(kiri) - lebarTeks(kanan);
  if (sisa >= 1) isiAtas = kiri + '─'.repeat(sisa) + kanan;
  else {
    isiAtas = potongAnsi(String(kiri).trimEnd(), lw - 4);
    isiAtas += '─'.repeat(Math.max(0, lw - 4 - lebarTeks(isiAtas)));
  }
  const baris1 = C.bold + C.cyan + '╭─' + isiAtas + '─╮' + C.reset;
  const koneksi = (header && header.koneksi) || '...';
  const akun = (header && header.akun) || '-';
  const mode = (header && header.mode) || '';
  const waktu = (header && header.waktu) || jamSekarang();
  const ekstra = [];
  if (header && header.mesin) ekstra.push('Mesin ' + header.mesin);
  if (header && header.tool) ekstra.push(header.tool + ' tool');
  if (mode) ekstra.push(mode);
  const isiTengah = '● ' + koneksi + '  ·  Akun ' + akun +
    (ekstra.length ? '  ·  ' + ekstra.join('  ·  ') : '') + '  ·  ' + waktu;
  const baris2 = C.cyan + '│ ' + isiBaris(potongAnsi(isiTengah, lw - 4), lw - 4) + ' │' + C.reset;
  const baris3 = C.cyan + '╰─' + '─'.repeat(lw - 4) + '─╯' + C.reset;
  return [baris1, baris2, baris3];
}

function susunBarisStatusAplikasi(state, header, lebar) {
  const offset = Math.max(0, Number(state.offset) || 0);
  const statusKiri = state.busy && !state.menungguInput ? '⏳ memproses…' : '● siap';
  const koneksi = (header && header.koneksi) || '...';
  const akun = (header && header.akun) || '-';
  const kiriPenuh = ' ' + statusKiri + ' │ ' + koneksi + ' │ akun ' + akun +
    (header && header.mode ? ' │ ' + header.mode : '') +
    (header && header.tool ? ' │ ' + header.tool + ' tool' : '') + ' ';
  const kandidatKiri = [
    kiriPenuh,
    ' ' + statusKiri + ' │ ' + koneksi + ' │ akun ' + akun +
      (header && header.mode ? ' │ ' + header.mode : '') + ' ',
    ' ' + statusKiri + ' │ ' + koneksi + ' │ akun ' + akun + ' ',
    ' ' + statusKiri + ' │ ' + koneksi + ' '
  ];
  const offsetTeks = offset > 0 ? '▲' + offset + ' baris · PgUp/PgDn ' : '';
  const kandidatKanan = [
    offsetTeks + 'PgUp/PgDn gulir · ↑↓ riwayat · Ctrl+C keluar ',
    offsetTeks + 'PgUp/PgDn gulir · Ctrl+L redraw · Ctrl+C keluar ',
    offsetTeks + 'PgUp/PgDn gulir · Ctrl+C keluar ',
    offsetTeks + 'PgDn · Ctrl+C keluar ',
    offsetTeks + 'Ctrl+C keluar ',
    offsetTeks
  ];
  let isi = '';
  for (const kanan of kandidatKanan) {
    for (const kiri of kandidatKiri) {
      if (lebarTeks(kiri) + lebarTeks(kanan) <= lebar) {
        isi = kiri + ' '.repeat(lebar - lebarTeks(kiri) - lebarTeks(kanan)) + kanan;
        break;
      }
    }
    if (isi) break;
  }
  if (!isi) isi = potongAnsi(kiriPenuh, lebar);
  return '\x1b[7m' + isiBaris(isi, lebar) + C.reset;
}

function warnaiPrompt(prompt) {
  const p = String(prompt == null ? '' : prompt);
  if (!p) return PROMPT_DEFAULT;
  if (p.includes('\x1b[')) return p;
  return C.bold + C.cyan + p + C.reset;
}

function hitungTotalBarisAplikasi(entri, lebar) {
  let total = 0;
  for (const e of entri || []) total += renderEntriAplikasi(e, lebar).length;
  return total;
}

// Susun seluruh layar aplikasi; diekspor untuk diuji tanpa TTY.
function susunLayarAplikasi(state = {}) {
  const lebar = Math.max(40, Math.floor(Number(state.lebar) || 80));
  const tinggi = Math.max(12, Math.floor(Number(state.tinggi) || 24));
  const tinggiIsi = Math.max(1, tinggi - 5);
  let header = state.header;
  if (typeof header === 'function') {
    try { header = header() || {}; } catch (_) { header = {}; }
  }
  header = Object.assign({}, header || {}, { waktu: state.waktu || jamSekarang() });
  const entri = Array.isArray(state.entri) ? state.entri : [];
  const semuaBaris = [];
  for (const e of entri) {
    for (const l of renderEntriAplikasi(e, lebar)) semuaBaris.push(potongAnsi(l, lebar));
  }
  const maxOffset = Math.max(0, semuaBaris.length - tinggiIsi);
  const offset = Math.max(0, Math.min(maxOffset, Math.floor(Number(state.offset) || 0)));
  const akhir = semuaBaris.length - offset;
  const awal = Math.max(0, akhir - tinggiIsi);
  const tampil = semuaBaris.slice(awal, akhir);
  while (tampil.length < tinggiIsi) tampil.push('');
  tampil.length = tinggiIsi;

  const headerBaris = buatHeaderAplikasi(header, lebar);
  const menungguInput = Boolean(state.menungguInput || state.penyelesai);
  const statusBaris = susunBarisStatusAplikasi(
    { busy: Boolean(state.busy), menungguInput, offset }, header, lebar
  );

  let promptBaris;
  let kolomKursor = 1;
  if (state.penyelesai) {
    const p = susunBarisPrompt(warnaiPrompt(state.prompt || PROMPT_DEFAULT), state.buffer || '', state.posisi || 0, lebar);
    promptBaris = p.teks;
    kolomKursor = p.kolom;
  } else if (state.busy) {
    promptBaris = potongAnsi(' ' + C.bold + C.yellow + '⏳ ' + (state.busyText || 'Memproses…') + C.reset, lebar);
  } else {
    promptBaris = potongAnsi(' ' + C.dim + 'Siap — pilih menu atau tunggu proses selesai.' + C.reset, lebar);
  }

  const baris = [...headerBaris, ...tampil, statusBaris, promptBaris];
  return { baris, barisPrompt: tinggi, kolomKursor, tinggi, lebar, offset };
}

function pasangTuiAplikasi(opsi = {}) {
  const input = opsi.input || process.stdin;
  const output = opsi.output || process.stdout;
  const asliConsole = {};
  const daftarMetode = ['log', 'info', 'warn', 'error', 'debug'];
  const state = {
    entri: [],
    offset: 0,
    buffer: '',
    posisi: 0,
    riwayatDefault: [],
    riwayatAktif: null,
    idxRiwayat: -1,
    draftRiwayat: '',
    prompt: PROMPT_DEFAULT,
    penyelesai: null,
    menungguInput: false,
    busy: false,
    busyText: 'Memproses…',
    catatInput: true,
    selesai: false,
    header: opsi.header || {},
    waktu: jamSekarang()
  };

  const ukuran = () => ({
    lebar: Math.max(40, Number(output.columns) || 80),
    tinggi: Math.max(12, Number(output.rows) || 24)
  });

  const render = () => {
    if (state.selesai) return;
    const { lebar, tinggi } = ukuran();
    state.waktu = jamSekarang();
    const lapis = susunLayarAplikasi({
      lebar,
      tinggi,
      header: state.header,
      waktu: state.waktu,
      entri: state.entri,
      offset: state.offset,
      prompt: state.prompt,
      buffer: state.buffer,
      posisi: state.posisi,
      busy: state.busy,
      busyText: state.busyText,
      penyelesai: state.penyelesai,
      menungguInput: state.menungguInput
    });
    state.offset = lapis.offset;
    let frame = '\x1b[?25l\x1b[2J\x1b[H' + lapis.baris.join('\r\n');
    if (state.penyelesai) {
      frame += '\x1b[?25h\x1b[' + lapis.barisPrompt + ';' + lapis.kolomKursor + 'H';
    } else {
      frame += '\x1b[?25l';
    }
    output.write(frame);
  };

  const catatEntri = (jenis, teks, meta = {}) => {
    if (state.selesai) return null;
    const e = Object.assign({ jenis, teks: String(teks == null ? '' : teks) }, meta);
    state.entri.push(e);
    if (state.entri.length > MAX_ENTRI) state.entri.splice(0, state.entri.length - MAX_ENTRI);
    if (state.offset > 0) {
      try { state.offset += renderEntriAplikasi(e, ukuran().lebar).length; } catch (_) {}
    }
    return e;
  };

  const tambahEntri = (jenis, teks, meta = {}) => {
    catatEntri(jenis, teks, meta);
    render();
  };

  const bersihkan = () => {
    state.entri = [];
    state.offset = 0;
    render();
  };

  // Kosongkan teks yang sedang diketik tanpa membatalkan prompt (Ctrl+C pertama).
  const kosongkanBuffer = () => {
    if (state.selesai || !state.buffer) return false;
    state.buffer = '';
    state.posisi = 0;
    state.idxRiwayat = -1;
    state.draftRiwayat = '';
    render();
    return true;
  };

  // Batalkan prompt yang sedang menunggu jawaban (mis. batal konfirmasi y/N).
  const batalkanPrompt = (nilai = null) => {
    if (state.selesai || !state.penyelesai) return false;
    const selesai = state.penyelesai;
    state.buffer = '';
    state.posisi = 0;
    state.idxRiwayat = -1;
    state.draftRiwayat = '';
    state.riwayatAktif = null;
    state.penyelesai = null;
    state.menungguInput = false;
    state.catatInput = true;
    render();
    try { selesai(nilai); } catch (_) {}
    return true;
  };

  const setSibuk = (aktif, teks) => {
    state.busy = Boolean(aktif);
    state.busyText = teks ? String(teks) : (aktif ? 'Memproses…' : '');
    render();
  };

  const geserSkrol = (delta) => {
    const { lebar, tinggi } = ukuran();
    const tinggiIsi = Math.max(1, tinggi - 5);
    const total = hitungTotalBarisAplikasi(state.entri, lebar);
    const maks = Math.max(0, total - tinggiIsi);
    state.offset = Math.max(0, Math.min(maks, state.offset + delta));
    render();
  };

  let onKey = () => {};
  let onEnd = () => {};

  const selesaikanBaris = (nilai) => {
    const selesai = state.penyelesai;
    if (!selesai) return;
    const teks = String(nilai == null ? '' : nilai);
    const prompt = state.prompt;
    const riwayat = state.riwayatAktif;
    if (Array.isArray(riwayat) && teks.trim()) {
      if (riwayat[riwayat.length - 1] !== teks) riwayat.push(teks);
      if (riwayat.length > 200) riwayat.splice(0, riwayat.length - 200);
    }
    if (state.catatInput) {
      catatEntri('input', prompt + teks);
    }
    state.buffer = '';
    state.posisi = 0;
    state.idxRiwayat = -1;
    state.draftRiwayat = '';
    state.riwayatAktif = null;
    state.penyelesai = null;
    state.menungguInput = false;
    state.catatInput = true;
    render();
    selesai(teks);
  };

  const tanya = (promptBaru, pilihan = {}) => {
    if (state.selesai) return Promise.resolve(null);
    const riwayat = pilihan.riwayat === false
      ? null
      : (Array.isArray(pilihan.riwayat) ? pilihan.riwayat : state.riwayatDefault);
    state.prompt = String(promptBaru == null ? PROMPT_DEFAULT : promptBaru);
    state.buffer = '';
    state.posisi = 0;
    state.idxRiwayat = -1;
    state.draftRiwayat = '';
    state.riwayatAktif = riwayat;
    state.catatInput = pilihan.catat !== false;
    state.menungguInput = true;
    return new Promise((resolve) => {
      state.penyelesai = (nilai) => {
        state.penyelesai = null;
        state.menungguInput = false;
        resolve(nilai);
      };
      render();
    });
  };

  onKey = (str, key = {}) => {
    if (state.selesai) return;
    const nama = key && key.name ? key.name : '';
    const ctrl = Boolean(key && key.ctrl);
    const meta = Boolean(key && key.meta);

    if (ctrl && nama === 'c') {
      if (typeof opsi.onCtrlC === 'function') opsi.onCtrlC();
      return;
    }
    if (ctrl && nama === 'l') { render(); return; }
    if (nama === 'pageup') { geserSkrol(+Math.max(1, ukuran().tinggi - 6)); return; }
    if (nama === 'pagedown') { geserSkrol(-Math.max(1, ukuran().tinggi - 6)); return; }

    if (!state.penyelesai) {
      if (ctrl && nama === 'd' && typeof opsi.onEOF === 'function') { opsi.onEOF(); return; }
      if (nama === 'up') { geserSkrol(1); return; }
      if (nama === 'down') { geserSkrol(-1); return; }
      return;
    }
    if (nama === 'return' || nama === 'enter' || str === '\r' || str === '\n') {
      selesaikanBaris(state.buffer);
      return;
    }
    if (ctrl && nama === 'd') {
      if (!state.buffer) {
        if (typeof opsi.onEOF === 'function') opsi.onEOF();
        else if (typeof opsi.onCtrlC === 'function') opsi.onCtrlC();
      }
      return;
    }
    if (ctrl && nama === 'a') { state.posisi = 0; render(); return; }
    if (ctrl && nama === 'e') { state.posisi = state.buffer.length; render(); return; }
    if (ctrl && nama === 'u') { state.buffer = ''; state.posisi = 0; render(); return; }
    if (ctrl && nama === 'k') { state.buffer = state.buffer.slice(0, state.posisi); render(); return; }
    if (ctrl && nama === 'w') {
      const kiri = state.buffer.slice(0, state.posisi);
      const baru = kiri.replace(/\s*\S+$/, '');
      state.buffer = baru + state.buffer.slice(state.posisi);
      state.posisi = baru.length;
      render();
      return;
    }
    if (nama === 'backspace') {
      if (state.posisi > 0) {
        state.buffer = state.buffer.slice(0, state.posisi - 1) + state.buffer.slice(state.posisi);
        state.posisi -= 1;
        render();
      }
      return;
    }
    if (nama === 'delete') {
      if (state.posisi < state.buffer.length) {
        state.buffer = state.buffer.slice(0, state.posisi) + state.buffer.slice(state.posisi + 1);
        render();
      }
      return;
    }
    if (nama === 'left') {
      if (state.posisi > 0) { state.posisi -= 1; render(); }
      return;
    }
    if (nama === 'right') {
      if (state.posisi < state.buffer.length) { state.posisi += 1; render(); }
      return;
    }
    if (nama === 'home') { state.posisi = 0; render(); return; }
    if (nama === 'end') { state.posisi = state.buffer.length; render(); return; }
    if (nama === 'up') {
      const h = state.riwayatAktif;
      if (!Array.isArray(h) || !h.length) return;
      if (state.idxRiwayat === -1) {
        state.draftRiwayat = state.buffer;
        state.idxRiwayat = h.length - 1;
      } else if (state.idxRiwayat > 0) {
        state.idxRiwayat -= 1;
      }
      state.buffer = h[state.idxRiwayat];
      state.posisi = state.buffer.length;
      render();
      return;
    }
    if (nama === 'down') {
      const h = state.riwayatAktif;
      if (!Array.isArray(h) || state.idxRiwayat === -1) return;
      state.idxRiwayat += 1;
      if (state.idxRiwayat >= h.length) {
        state.idxRiwayat = -1;
        state.buffer = state.draftRiwayat;
      } else {
        state.buffer = h[state.idxRiwayat];
      }
      state.posisi = state.buffer.length;
      render();
      return;
    }
    if (ctrl || meta) return;
    const bersih = String(str == null ? '' : str).replace(/\r\n?/g, ' ');
    if (!bersih || /^[\x00-\x1f\x7f]+$/.test(bersih)) return;
    state.buffer = state.buffer.slice(0, state.posisi) + bersih + state.buffer.slice(state.posisi);
    state.posisi += bersih.length;
    render();
  };

  const pulihkanSinkron = () => {
    if (state.selesai) return;
    state.selesai = true;
    try { if (typeof input.setRawMode === 'function') input.setRawMode(false); } catch (_) {}
    try { output.write('\x1b[?7h\x1b[?25h\x1b[?1049l'); } catch (_) {}
  };

  const tutup = () => {
    if (state.selesai) return;
    state.selesai = true;
    try { input.removeListener('keypress', onKey); } catch (_) {}
    try { input.removeListener('end', onEnd); } catch (_) {}
    try { output.removeListener('resize', render); } catch (_) {}
    try { if (typeof input.setRawMode === 'function') input.setRawMode(false); } catch (_) {}
    try { input.pause(); } catch (_) {}
    for (const metode of daftarMetode) {
      if (typeof asliConsole[metode] === 'function') console[metode] = asliConsole[metode];
    }
    try { output.write('\x1b[?7h\x1b[?25h\x1b[?1049l'); } catch (_) {}
    process.removeListener('exit', pulihkanSinkron);
    if (state.penyelesai) {
      const selesai = state.penyelesai;
      state.penyelesai = null;
      state.menungguInput = false;
      try { selesai(null); } catch (_) {}
    }
  };

  onEnd = () => {
    if (state.selesai) return;
    if (typeof opsi.onEOF === 'function') opsi.onEOF();
    else tutup();
  };

  // Pasang input mentah & render awal lebih dulu, lalu intersepsi console.
  try { input.setRawMode(true); } catch (_) {}
  try { input.resume(); } catch (_) {}
  try { if (typeof input.setEncoding === 'function') input.setEncoding('utf8'); } catch (_) {}
  readline.emitKeypressEvents(input);
  input.on('keypress', onKey);
  input.on('end', onEnd);
  output.on('resize', render);
  process.once('exit', pulihkanSinkron);
  output.write('\x1b[?1049h\x1b[2J\x1b[H\x1b[?7l\x1b[?25l');

  for (const metode of daftarMetode) {
    if (typeof console[metode] !== 'function') continue;
    const asli = console[metode];
    asliConsole[metode] = asli;
    console[metode] = (...args) => {
      if (state.selesai) return asli.apply(console, args);
      let teks;
      try { teks = util.format(...args); } catch (_) { teks = args.map(String).join(' '); }
      catatEntri('log', teks, { metode });
      render();
    };
  }

  render();

  return {
    tanya,
    tambahEntri,
    bersihkan,
    setSibuk,
    render,
    tutup,
    kosongkanBuffer,
    batalkanPrompt,
    get aktif() { return !state.selesai; },
    riwayatDefault: () => state.riwayatDefault
  };
}

module.exports = {
  C,
  bungkusLog,
  gayaLog,
  renderEntriAplikasi,
  susunLayarAplikasi,
  pasangTuiAplikasi,
  bisaPakaiTuiAplikasi,
  jamSekarang,
  PROMPT_DEFAULT
};
