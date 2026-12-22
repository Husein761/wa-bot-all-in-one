'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const {
  batasUploadMb, namaBerkasAman, ekstensiDiizinkan,
  buatPengelolaUpload, buatPengelolaJob
} = require('../dashboard_fitur');

test('dashboard_fitur: nama berkas aman, ekstensi, dan batas unggah', () => {
  assert.equal(namaBerkasAman('../../etc/passwd'), 'passwd');
  assert.equal(namaBerkasAman('..\\..\\lagu.mp3'), 'lagu.mp3');
  assert.equal(namaBerkasAman('   .lrc  '), 'lrc');
  assert.equal(namaBerkasAman(''), 'berkas');
  assert.equal(namaBerkasAman('x'.repeat(300) + '.mp4').length, 114);
  assert.equal(namaBerkasAman('lirik.LRC'), 'lirik.lrc');
  assert.equal(ekstensiDiizinkan('apk', 'a.apk'), true);
  assert.equal(ekstensiDiizinkan('apk', 'a.exe'), false);
  assert.equal(ekstensiDiizinkan('file', 'bebas.bin'), true);
  assert.equal(ekstensiDiizinkan('jenis_aneh', 'a.txt'), false);

  const lama = process.env.WA_DASHBOARD_UPLOAD_MB;
  try {
    delete process.env.WA_DASHBOARD_UPLOAD_MB;
    assert.equal(batasUploadMb(), 200);
    process.env.WA_DASHBOARD_UPLOAD_MB = '9999';
    assert.equal(batasUploadMb(), 512);
    process.env.WA_DASHBOARD_UPLOAD_MB = 'abc';
    assert.equal(batasUploadMb(), 200);
  } finally {
    if (lama === undefined) delete process.env.WA_DASHBOARD_UPLOAD_MB;
    else process.env.WA_DASHBOARD_UPLOAD_MB = lama;
  }
});

test('dashboard_fitur: pengelola unggahan menolak jenis/ukuran dan membersihkan berkas lama', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-dash-fitur-'));
  try {
    const up = buatPengelolaUpload({ dir, maksByte: 16 });
    await assert.rejects(
      up.simpanStream(Readable.from([Buffer.from('x')]), 'a.lrc', 'jenis_aneh'),
      /jenis upload tidak dikenal/
    );
    await assert.rejects(
      up.simpanStream(Readable.from([Buffer.from('x')]), 'a.exe', 'apk'),
      /ekstensi berkas tidak diizinkan/
    );

    const stream = Readable.from([Buffer.from('1234567890'), Buffer.from('lebih-besar')]);
    await assert.rejects(up.simpanStream(stream, 'besar.txt', 'lirik'), (e) => {
      assert.equal(e.statusCode, 413);
      return true;
    });
    assert.equal(fs.readdirSync(dir).length, 0, 'berkas gagal tidak tertinggal');

    const ok = await up.simpanStream(Readable.from([Buffer.from('halo lirik')]), 'lagu.lrc', 'lirik');
    assert.equal(ok.nama, 'lagu.lrc');
    assert.equal(up.ambil(ok.id).ukuranByte, 10);
    assert.equal(fs.readdirSync(dir).length, 1);

    const yatim = path.join(dir, 'abcdef0123456789ab__lama.txt');
    fs.writeFileSync(yatim, 'lama');
    const tua = Date.now() - 48 * 60 * 60 * 1000;
    fs.utimesSync(yatim, new Date(tua), new Date(tua));
    const biasa = path.join(dir, 'bukan-unggahan.txt');
    fs.writeFileSync(biasa, 'jangan dihapus');
    fs.utimesSync(biasa, new Date(tua), new Date(tua));
    up.bersihkanLama();
    assert.equal(fs.existsSync(yatim), false);
    assert.equal(fs.existsSync(biasa), true, 'berkas lain di folder tidak ikut dihapus');
    assert.ok(up.ambil(ok.id), 'unggahan baru tetap tersedia');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dashboard_fitur: pengelola job memangkas hanya job selesai/gagal', () => {
  const jobs = buatPengelolaJob({ maksSimpan: 3 });
  const aktif1 = jobs.buat('video', { judul: 'aktif-1' });
  const aktif2 = jobs.buat('video', { judul: 'aktif-2' });
  const selesai1 = jobs.buat('video', { judul: 'selesai-1' });
  selesai1.status = 'selesai';
  const gagal1 = jobs.buat('osint', { judul: 'gagal-1' });
  gagal1.status = 'gagal';

  const berikut = jobs.buat('osint', { judul: 'selesai-2' });
  berikut.status = 'selesai';
  assert.ok(jobs.ambil(aktif1.id), 'job aktif tidak dipangkas');
  assert.ok(jobs.ambil(aktif2.id), 'job aktif kedua tidak dipangkas');
  assert.equal(jobs.ambil(selesai1.id), null, 'job selesai tertua dipangkas');
  assert.equal(jobs.ambil(gagal1.id), null, 'job gagal ikut dipangkas');
  assert.ok(jobs.ambil(berikut.id), 'job selesai terbaru masih disimpan');
  assert.equal(jobs.daftar().length, 3);

  const aktif3 = jobs.buat('video', { judul: 'aktif-3' });
  assert.ok(jobs.ambil(aktif1.id));
  assert.ok(jobs.ambil(aktif2.id));
  assert.ok(jobs.ambil(aktif3.id));
  assert.equal(jobs.ambil(berikut.id), null, 'saat semua job selesai habis, job aktif tetap aman');
});
