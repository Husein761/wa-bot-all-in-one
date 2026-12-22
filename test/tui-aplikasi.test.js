'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');

const {
  bungkusLog, susunLayarAplikasi, pasangTuiAplikasi, bisaPakaiTuiAplikasi
} = require('../tui_aplikasi');
const { lebarTeks } = require('../tui_jarvis');

const polos = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const tunggu = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const barisTeks = (layar) => layar.baris.map(polos);

function buatStreamTiruan() {
  const input = new PassThrough();
  input.isTTY = true;
  input.raw = false;
  input.setRawMode = (v) => { input.raw = Boolean(v); };
  const output = new PassThrough();
  output.isTTY = true;
  output.columns = 80;
  output.rows = 24;
  let keluaran = '';
  output.on('data', (c) => { keluaran += c.toString('utf8'); });
  return { input, output, keluaran: () => keluaran };
}

test('tui aplikasi: deteksi TTY dan opt-out non-TTY/WA_TUI=0/TERM=dumb', () => {
  const ttyMasuk = { isTTY: true, setRawMode: () => {} };
  const ttyKeluar = { isTTY: true };
  const bukanTty = { isTTY: false, setRawMode: () => {} };
  assert.equal(bisaPakaiTuiAplikasi({ input: ttyMasuk, output: ttyKeluar, env: { TERM: 'xterm-256color' } }), true);
  assert.equal(bisaPakaiTuiAplikasi({ input: bukanTty, output: ttyKeluar, env: { TERM: 'xterm' } }), false);
  assert.equal(bisaPakaiTuiAplikasi({ input: ttyMasuk, output: ttyKeluar, env: { TERM: 'xterm', WA_TUI: '0' } }), false);
  assert.equal(bisaPakaiTuiAplikasi({ input: ttyMasuk, output: ttyKeluar, env: { TERM: 'dumb' } }), false);
  assert.equal(bisaPakaiTuiAplikasi({ input: { isTTY: true }, output: ttyKeluar, env: { TERM: 'xterm' } }), false);
});

test('tui aplikasi: bungkusLog mempertahankan QR dan membungkus teks panjang', () => {
  const qr = '█▀▀▀ ▄▄ ▀█';
  assert.deepEqual(bungkusLog(qr, 40), [qr]);

  const panjang = 'satu dua tiga empat lima enam tujuh delapan sembilan sepuluh';
  const baris = bungkusLog(panjang, 20);
  assert.ok(baris.length > 1);
  for (const b of baris) assert.ok(polos(b).length <= 20, 'baris muat: ' + b);
  assert.match(baris.join(' '), /satu dua tiga/);

  const multiline = bungkusLog('baris satu\n\nbaris tiga', 40);
  assert.deepEqual(multiline, ['baris satu', '', 'baris tiga']);
});

test('tui aplikasi: susun layar penuh punya header, status bar, isi, dan prompt', () => {
  const entri = Array.from({ length: 30 }, (_, i) => ({ jenis: 'log', teks: 'log ' + i }));
  const state = {
    lebar: 86,
    tinggi: 18,
    header: {
      judulKiri: ' 🤖 WA BOT TERMINAL · ALL-IN-ONE ',
      judulKanan: ' v1.11.0 ',
      koneksi: 'ONLINE', akun: 'akun_utama', mode: 'Menu Utama', tool: 36
    },
    entri,
    prompt: 'Pilih menu [0-13]: ',
    buffer: '4',
    posisi: 1,
    penyelesai: () => {}
  };
  const layar = susunLayarAplikasi(state);
  assert.equal(layar.baris.length, 18);
  assert.equal(layar.barisPrompt, 18);
  assert.equal(layar.offset, 0);
  const teks = barisTeks(layar).join('\n');
  assert.match(teks, /WA BOT TERMINAL · ALL-IN-ONE/);
  assert.match(teks, /ONLINE/);
  assert.match(teks, /Pilih menu \[0-13\]: 4/);
  for (const b of layar.baris) assert.ok(lebarTeks(b) <= 86, 'baris tidak melebihi lebar terminal');

  const atas = susunLayarAplikasi(Object.assign({}, state, { offset: 5 }));
  assert.equal(atas.offset, 5);
  assert.match(polos(atas.baris[16]), /▲5 baris · PgUp\/PgDn/);
  assert.match(polos(atas.baris[16]), /Ctrl\+C keluar/);
  assert.notEqual(atas.baris[3], layar.baris[3]);

  const terlaluBesar = susunLayarAplikasi(Object.assign({}, state, { offset: 9999 }));
  assert.ok(terlaluBesar.offset < 9999);
  assert.equal(terlaluBesar.baris.length, 18);

  const sibuk = susunLayarAplikasi(Object.assign({}, state, { penyelesai: null, busy: true, busyText: 'Menghubungkan…' }));
  assert.match(polos(sibuk.baris[17]), /Menghubungkan/);
  assert.match(polos(sibuk.baris[16]), /memproses/);

  const headerFn = susunLayarAplikasi(Object.assign({}, state, {
    header: () => ({ judulKiri: ' JUDUL DINAMIS ', judulKanan: ' v1 ', koneksi: 'Terputus', akun: 'x', mode: 'Mode J.A.R.V.I.S' })
  }));
  assert.match(polos(headerFn.baris[0]), /JUDUL DINAMIS/);
  assert.match(polos(headerFn.baris[1]), /Terputus/);
});

test('tui aplikasi: pasangTuiAplikasi menangkap console, input, riwayat, dan memulihkan layar', async () => {
  const { input, output, keluaran } = buatStreamTiruan();
  const asli = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
  let app = null;
  try {
    app = pasangTuiAplikasi({
      input, output,
      header: () => ({ judulKiri: ' UJI APLIKASI ', judulKanan: ' v9 ', koneksi: 'ONLINE', akun: 'uji', mode: 'Menu Utama' }),
      onCtrlC: () => {}
    });
    assert.equal(input.raw, true);
    assert.match(keluaran(), /\x1b\[\?1049h/);
    assert.match(polos(keluaran()), /UJI APLIKASI/);

    console.log('log dari aplikasi');
    await tunggu(10);
    assert.match(polos(keluaran()), /log dari aplikasi/);

    const riwayat = [];
    const janji1 = app.tanya('Nama: ', { riwayat });
    input.write('budi\r');
    assert.equal(await janji1, 'budi');
    assert.deepEqual(riwayat, ['budi']);
    await tunggu(10);
    const layarSetelahInput = polos(keluaran());
    assert.match(layarSetelahInput, /Nama: budi/);

    const janji2 = app.tanya('Nama lagi: ', { riwayat });
    input.write('\x1b[A');
    input.write('\r');
    assert.equal(await janji2, 'budi');
    assert.deepEqual(riwayat, ['budi']);

    const janji3 = app.tanya('Edit: ');
    input.write('abc\x7f\r');
    assert.equal(await janji3, 'ab');

    const janji4 = app.tanya('Kosong: ');
    input.write('abc');
    await tunggu(10);
    assert.equal(app.kosongkanBuffer(), true);
    assert.equal(app.kosongkanBuffer(), false);
    input.write('z\r');
    assert.equal(await janji4, 'z');

    const janji5 = app.tanya('Lanjutkan? [y/N] ❯ ', { riwayat: false });
    assert.equal(app.batalkanPrompt(''), true);
    assert.equal(await janji5, '');
    assert.equal(app.batalkanPrompt(''), false);

    app.tambahEntri('assistant', 'Halo dari JARVIS');
    await tunggu(10);
    assert.match(polos(keluaran()), /Halo dari JARVIS/);

    app.tutup();
    assert.equal(input.raw, false);
    assert.match(polos(keluaran()), /Halo dari JARVIS/);
    assert.ok(keluaran().slice(-120).includes('\x1b[?1049l'));
    app = null;
    assert.equal(console.log, asli.log);
  } finally {
    if (app) { try { app.tutup(); } catch (_) {} }
    else {
      console.log = asli.log; console.info = asli.info; console.warn = asli.warn;
      console.error = asli.error; console.debug = asli.debug;
    }
  }
});
