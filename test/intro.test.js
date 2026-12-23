'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configPath = path.join(os.tmpdir(), 'wa-intro-test-' + process.pid + '.json');
process.env.WA_GROUPS_CONFIG = configPath;
try { fs.unlinkSync(configPath); } catch (_) {}
let grup = require('../opsi3_grup');
const { FIELD_BOOLEAN_GRUP, LABEL_FIELD_GRUP, validasiUpdateGrup } = require('../dashboard');

const jidGrup = '12345-67890@g.us';
const jidBot = '628111111111@s.whatsapp.net';
const jidAnggota = '628222222222@s.whatsapp.net';

function buatSock(participants = []) {
  const terkirim = [];
  const aksi = [];
  const sock = {
    user: { id: jidBot },
    terkirim,
    aksi,
    sendMessage: async (jid, payload) => { terkirim.push({ jid, payload }); return {}; },
    groupMetadata: async () => ({
      subject: 'Grup Intro',
      participants: [{ id: jidBot, admin: 'admin' }, ...participants]
    }),
    groupParticipantsUpdate: async (jid, targets, action) => {
      aksi.push({ jid, targets, action });
      return targets.map((target) => ({ jid: target, status: '200' }));
    }
  };
  return sock;
}

function resetConfig() {
  grup.saveG({});
}

test('intro: field bisa diatur dari dashboard dan API validasi grup', () => {
  assert.ok(FIELD_BOOLEAN_GRUP.includes('intro_required'));
  assert.match(LABEL_FIELD_GRUP.intro_required, /intro/i);
  assert.deepEqual(validasiUpdateGrup({ intro_required: '1' }).update, { intro_required: true });
});

test('intro: deteksi pesan perkenalan berlabel tanpa menangkap chat biasa', () => {
  assert.equal(grup.pesanIntroTerdeteksi('Nama: Budi\nUmur: 20\nDomisili: Bandung\nHobi: Musik'), true);
  assert.equal(grup.pesanIntroTerdeteksi('▸ Nama Panggilan : Budi\n▸ Umur : 20\n▸ Domisili : Bandung'), true);
  assert.equal(grup.pesanIntroTerdeteksi('▸ Nama Panggilan : Budi\n▸ Umur : 20\n▸ Domisili : Bandung'), true);
  assert.equal(grup.pesanIntroTerdeteksi('Perkenalan: Saya Budi, suka musik dan tinggal di Bandung.'), true);
  assert.equal(grup.pesanIntroTerdeteksi('Halo semua, apa kabar?'), false);
  assert.equal(grup.pesanIntroTerdeteksi('.menu Nama: Budi\nUmur: 20'), false);
});

test('intro: admin bisa mengaktifkan pelacakan dari perintah grup', async () => {
  resetConfig();
  const admin = '628333333333@s.whatsapp.net';
  const sock = buatSock([{ id: admin, admin: 'admin' }]);
  const msg = {
    key: { remoteJid: jidGrup, participant: admin, id: 'intro-toggle', fromMe: false },
    message: { conversation: '.intro on' }
  };
  assert.equal(await grup.prosesGrup(sock, msg, () => {}), true);
  assert.equal(grup.getG(jidGrup).intro_required, true);
  assert.ok(grup.getG(jidGrup).welcome_msg.includes('WAJIB INTRO'));
});

test('intro: anggota baru tersimpan ke groups_config dan tetap ada setelah reload modul', async () => {
  resetConfig();
  grup.updG(jidGrup, { intro_required: true });
  const sock = buatSock([{ id: jidAnggota }]);
  await grup.prosesMemberGrup(sock, { id: jidGrup, participants: [{ id: jidAnggota }], action: 'add' });

  const tersimpan = JSON.parse(fs.readFileSync(configPath, 'utf8'))[jidGrup].intro_pending;
  assert.equal(Object.keys(tersimpan).length, 1);
  assert.equal(Object.values(tersimpan)[0].jid, jidAnggota);
  assert.ok(Number.isFinite(Object.values(tersimpan)[0].joinedAt));

  delete require.cache[require.resolve('../opsi3_grup')];
  grup = require('../opsi3_grup');
  assert.equal(Object.keys(grup.peekG(jidGrup).intro_pending).length, 1);
});

test('intro: format perkenalan menghapus status pending walau tracking dimatikan dan membalas konfirmasi', async () => {
  grup.updG(jidGrup, { intro_required: false, intro_pending: { [jidAnggota]: { jid: jidAnggota, aliases: [jidAnggota], joinedAt: Date.now(), terakhirCoba: 0 } } });
  const sock = buatSock([{ id: jidAnggota }]);
  const msg = {
    key: { remoteJid: jidGrup, participant: jidAnggota, id: 'intro-message', fromMe: false },
    message: { conversation: 'Nama: Budi\nUmur: 20\nDomisili: Bandung\nHobi: Musik' }
  };
  await grup.prosesGrup(sock, msg, () => {});
  assert.deepEqual(grup.peekG(jidGrup).intro_pending, {});
  assert.ok(sock.terkirim.some((m) => /Intro .* diterima dan dicatat/.test(m.payload.text || '')));
});

test('intro: pending lewat 24 jam dikick, data dibersihkan, dan perlu bot admin', async () => {
  const joinedAt = Date.now() - 25 * 60 * 60 * 1000;
  grup.updG(jidGrup, {
    intro_required: true,
    intro_pending: { [jidAnggota]: { jid: jidAnggota, aliases: [jidAnggota], joinedAt, terakhirCoba: 0 } }
  });
  const sock = buatSock([{ id: jidAnggota }]);
  const n = await grup.prosesIntroKedaluwarsa(sock, () => {}, Date.now());
  assert.equal(n, 1);
  assert.deepEqual(sock.aksi[0], { jid: jidGrup, targets: [jidAnggota], action: 'remove' });
  assert.deepEqual(grup.peekG(jidGrup).intro_pending, {});

  grup.updG(jidGrup, {
    intro_required: true,
    intro_pending: { [jidAnggota]: { jid: jidAnggota, aliases: [jidAnggota], joinedAt, terakhirCoba: 0 } }
  });
  const bukanAdmin = buatSock([{ id: jidAnggota }]);
  bukanAdmin.groupMetadata = async () => ({ subject: 'Grup Intro', participants: [{ id: jidBot }, { id: jidAnggota }] });
  assert.equal(await grup.prosesIntroKedaluwarsa(bukanAdmin, () => {}, Date.now()), 0);
  assert.equal(bukanAdmin.aksi.length, 0);
  assert.equal(Object.keys(grup.peekG(jidGrup).intro_pending).length, 1);
});

test('metadata grup: socket baru tidak memakai cache admin socket lama', async () => {
  const jid = '98765-43210@g.us';
  let panggilanA = 0;
  let panggilanB = 0;
  const sockA = { groupMetadata: async () => { panggilanA++; return { participants: [{ id: jidBot, admin: 'admin' }] }; } };
  const sockB = { groupMetadata: async () => { panggilanB++; return { participants: [{ id: jidBot }] }; } };
  const a = await grup.ambilMetadataGrup(sockA, jid);
  const b = await grup.ambilMetadataGrup(sockB, jid);
  assert.equal(a.participants[0].admin, 'admin');
  assert.equal(b.participants[0].admin, undefined);
  assert.equal(panggilanA, 1);
  assert.equal(panggilanB, 1);
});

test('intro: migrasi template welcome bawaan menyalakan lacak intro sekali', () => {
  const data = { [jidGrup]: { welcome_msg: grup.PESAN_WELCOME_BAWAAN } };
  assert.equal(grup.migrasiTemplateGrup(data), true);
  assert.equal(data[jidGrup].intro_required, true);
  assert.equal(grup.migrasiTemplateGrup(data), false);
  const legacy = { [jidGrup]: { welcome_msg: 'Selamat datang @{user} di {group}!' } };
  assert.equal(grup.migrasiTemplateGrup(legacy), true);
  assert.equal(legacy[jidGrup].intro_required, true);
});

test.after(() => {
  try { fs.unlinkSync(configPath); } catch (_) {}
});
