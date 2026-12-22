'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');

const {
  C, lebarTeks, potongAnsi, isiBaris, bungkusTeks, renderEntri,
  susunLayar, uraikanPerintahTui, teksBantuanTui, jalankanTuiJarvis
} = require('../tui_jarvis');

const polos = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

test('tui jarvis: utilitas ANSI, pemotongan, dan pembungkus teks', () => {
  const berwarna = C.red + 'halo dunia' + C.reset;
  assert.equal(lebarTeks(berwarna), 10);
  const potong = potongAnsi(berwarna, 4);
  assert.equal(lebarTeks(potong), 4);
  assert.match(potong, /\x1b\[0m$/);
  assert.equal(polos(isiBaris('abc', 8)), 'abc     ');
  assert.equal(lebarTeks(isiBaris(berwarna, 8)), 8);
  assert.equal(potongAnsi('abc', 0), '');

  const bungkus = bungkusTeks('satu dua tiga empat lima enam tujuh', 12);
  assert.ok(bungkus.length > 1);
  for (const l of bungkus) assert.ok(lebarTeks(l) <= 12, 'baris harus muat: ' + l);
  assert.ok(bungkusTeks('baris satu\n\nbaris tiga', 40).includes(''));

  const u = renderEntri({ jenis: 'user', teks: 'diagnosa' }, 60);
  assert.match(polos(u[0]), /^❯ diagnosa/);
  const a = renderEntri({ jenis: 'assistant', teks: 'Status *aman*' }, 60);
  assert.match(polos(a[0]), /^◆ Status aman/);
  const e = renderEntri({ jenis: 'error', teks: 'gagal' }, 60);
  assert.match(polos(e[0]), /^✖ gagal/);
});

test('tui jarvis: layar penuh punya header, status, prompt, dan offset gulir', () => {
  const entri = Array.from({ length: 24 }, (_, i) => ({ jenis: 'sistem', teks: 'baris ' + i }));
  const state = {
    lebar: 90,
    tinggi: 16,
    header: { koneksi: 'ONLINE', akun: 'akun_utama', mesin: 'Native', tool: 30, waktu: '12:34:56', versi: '1.11.0' },
    entri,
    buffer: 'diagnosa',
    posisi: 8,
    offset: 0
  };
  const layar = susunLayar(state);
  assert.equal(layar.baris.length, 16);
  assert.equal(layar.barisPrompt, 16);
  assert.equal(layar.tinggi, 16);
  assert.equal(layar.offset, 0);
  const teks = layar.baris.map(polos).join('\n');
  assert.match(teks, /J\.A\.R\.V\.I\.S · AGEN AI LOKAL/);
  assert.match(teks, /WA BOT TERMINAL v1\.11\.0/);
  assert.match(teks, /ONLINE/);
  assert.match(teks, /30 tool/);
  assert.match(teks, /JARVIS ❯ diagnosa/);
  for (const b of layar.baris) assert.ok(lebarTeks(b) <= 90, 'baris tidak boleh melebihi lebar terminal');

  const bawah = susunLayar(Object.assign({}, state, { offset: 5 }));
  assert.equal(bawah.baris.length, 16);
  assert.equal(bawah.offset, 5);
  const statusBawah = polos(bawah.baris[14]);
  assert.match(statusBawah, /▲5 baris · PgUp\/PgDn/);
  assert.match(statusBawah, /Ctrl\+C keluar/);
  assert.notEqual(bawah.baris[3], layar.baris[3]);

  const terlaluBesar = susunLayar(Object.assign({}, state, { offset: 9999 }));
  assert.ok(terlaluBesar.offset < 9999);
  assert.equal(terlaluBesar.baris.length, 16);

  const sibuk = susunLayar(Object.assign({}, state, { busy: true, menungguInput: false }));
  assert.match(polos(sibuk.baris[15]), /sedang memproses/);
});

test('tui jarvis: parser perintah slash dan bantuan singkat', () => {
  assert.deepEqual(uraikanPerintahTui('/doctor'), { aksi: 'jalankan', teks: 'diagnosa', tampilan: '/doctor' });
  assert.equal(uraikanPerintahTui('/fix').teks, 'perbaiki');
  assert.equal(uraikanPerintahTui('/status').teks, 'status bot');
  assert.equal(uraikanPerintahTui('/tools').teks, 'bantuan');
  assert.equal(uraikanPerintahTui('/sysinfo').teks, 'sysinfo');
  assert.equal(uraikanPerintahTui('/ip').teks, 'ip publik');
  assert.equal(uraikanPerintahTui('/wiki Indonesia').teks, 'wiki Indonesia');
  assert.equal(uraikanPerintahTui('/cuaca Cianjur').teks, 'cuaca Cianjur');
  assert.equal(uraikanPerintahTui('/hitung 2 + 3').teks, 'hitung 2 + 3');
  assert.equal(uraikanPerintahTui('/qr tes').teks, 'qr tes');
  assert.equal(uraikanPerintahTui('/waktu').teks, 'waktu');
  assert.equal(uraikanPerintahTui('/tr halo').teks, 'terjemah halo');
  assert.equal(uraikanPerintahTui('/konversi 10 km m').teks, 'konversi 10 km m');
  assert.deepEqual(uraikanPerintahTui('/ai halo dunia'), {
    aksi: 'jalankan', teks: 'halo dunia', opsi: { mesin: 'ollama' }, tampilan: '/ai halo dunia'
  });
  assert.equal(uraikanPerintahTui('/clear').aksi, 'bersih');
  assert.equal(uraikanPerintahTui('/history').aksi, 'riwayat');
  assert.equal(uraikanPerintahTui('/?').aksi, 'bantuan');
  for (const keluar of ['/quit', 'keluar', 'exit', '/exit', 'q']) {
    assert.equal(uraikanPerintahTui(keluar).aksi, 'keluar', keluar);
  }
  assert.equal(uraikanPerintahTui('   ').aksi, 'kosong');
  assert.equal(uraikanPerintahTui('/wiki').aksi, 'pesan');
  assert.equal(uraikanPerintahTui('/tidakada').aksi, 'pesan');
  assert.deepEqual(uraikanPerintahTui('aktifkan antilink di grup ini'), {
    aksi: 'jalankan', teks: 'aktifkan antilink di grup ini', tampilan: 'aktifkan antilink di grup ini'
  });
  const bantuan = teksBantuanTui();
  assert.match(bantuan, /PINTASAN TUI/);
  assert.match(bantuan, /\/doctor/);
  assert.match(bantuan, /\/quit/);
});

test('tui jarvis: fallback non-TTY menjalankan perintah, konfirmasi, dan /quit', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let keluaran = '';
  output.on('data', (c) => { keluaran += c.toString('utf8'); });
  const dipanggil = [];
  const janji = jalankanTuiJarvis({
    input,
    output,
    konteks: () => ({ log: () => {} }),
    jalankan: async (teks, ctx, opsi) => {
      dipanggil.push({ teks, opsi });
      if (teks === 'uji konfirmasi') {
        const setuju = await ctx.konfirmasi('kirim pesan uji');
        return { ok: true, teks: setuju ? 'AKSI-DIJALANKAN' : 'AKSI-DIBATAL' };
      }
      return { ok: true, teks: 'HASIL:' + teks };
    }
  });
  input.write('/help\n');
  input.write('diagnosa\n');
  input.write('uji konfirmasi\n');
  input.write('y\n');
  input.write('/quit\n');
  input.end();
  await janji;
  assert.match(keluaran, /PINTASAN TUI/);
  assert.match(keluaran, /HASIL:diagnosa/);
  assert.match(keluaran, /butuh konfirmasi/i);
  assert.match(keluaran, /AKSI-DIJALANKAN/);
  assert.deepEqual(dipanggil.map((d) => d.teks), ['diagnosa', 'uji konfirmasi']);
});

test('antrian log prompt: callback tangkap menerima log selama TUI aktif', () => {
  const { pasangAntrianLogPrompt } = require('../util');
  const asli = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  const tercatat = [];
  const keluar = [];
  let aktif = false;
  let ditangkap = null;
  console.log = (...a) => keluar.push(['log', ...a]);
  console.info = (...a) => keluar.push(['info', ...a]);
  console.warn = (...a) => keluar.push(['warn', ...a]);
  console.error = (...a) => keluar.push(['error', ...a]);
  const pasang = pasangAntrianLogPrompt(() => aktif, {
    tangkap: (metode, args) => {
      if (typeof ditangkap !== 'function') return false;
      ditangkap(metode, args);
      return true;
    }
  });
  try {
    console.log('bebas');
    ditangkap = (metode, args) => tercatat.push([metode, ...args]);
    aktif = true;
    console.log('ke tui');
    console.warn('peringatan ke tui');
    ditangkap = null;
    console.log('masuk antrean');
    assert.deepEqual(tercatat, [['log', 'ke tui'], ['warn', 'peringatan ke tui']]);
    assert.deepEqual(keluar, [['log', 'bebas']]);
    pasang.flush();
    assert.deepEqual(keluar, [['log', 'bebas'], ['log', 'masuk antrean']]);
  } finally {
    try { pasang.lepas(); } catch (_) {}
    console.log = asli.log;
    console.info = asli.info;
    console.warn = asli.warn;
    console.error = asli.error;
  }
});
