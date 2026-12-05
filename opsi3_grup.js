const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const CFG = path.join(__dirname, 'groups_config.json');
const loadG = () => { if (!fs.existsSync(CFG)) fs.writeFileSync(CFG, '{}'); return JSON.parse(fs.readFileSync(CFG, 'utf8')); };
const saveG = (d) => fs.writeFileSync(CFG, JSON.stringify(d, null, 2));

// Penyimpanan sementara di memori untuk Anti-Delete & Anti-Spam
const cachePesan = new Map();
const trackerSpam = new Map();

function getG(jid, name = 'Grup') {
  const c = loadG();
  if (!c[jid]) {
    c[jid] = {
      group_jid: jid, group_name: name, is_allowed: true,
      anti_link: true, anti_channel: true, anti_forward: false,
      anti_virtex: true, anti_spam: false, anti_delete: false,
      badwords: '', max_warns: 3,
      welcome_msg: 'Selamat datang @{user} di {group}!',
      leave_msg: 'Sampai jumpa @{user}.', warnings: {}
    };
    saveG(c);
  } else if (name && c[jid].group_name !== name) {
    c[jid].group_name = name;
    saveG(c);
  }
  return c[jid];
}

function updG(jid, u) {
  const c = loadG();
  c[jid] = { ...getG(jid), ...u };
  saveG(c);
  return c[jid];
}

async function streamToBuf(stream) {
  let buf = Buffer.from([]);
  for await (const chunk of stream) buf = Buffer.concat([buf, chunk]);
  return buf;
}

// =========================================================================
// HANDLER ANTI-DELETE (MENAMPILKAN KEMBALI PESAN YANG DIHAPUS DI GRUP)
// =========================================================================
async function prosesPesanDihapus(sock, updates) {
  for (const item of updates) {
    const jid = item.key?.remoteJid;
    if (!jid || !jid.endsWith('@g.us')) continue;
    const st = getG(jid);
    if (!st.is_allowed || !st.anti_delete) continue;

    // Deteksi event revoke/hapus pesan oleh pengirim
    if (item.update?.message === null || item.update?.messageStubType === 1) {
      const saved = cachePesan.get(item.key.id);
      if (saved && saved.text) {
        const tag = saved.sender.split('@')[0];
        await sock.sendMessage(jid, {
          text: '👁️ *ANTI-DELETE TERDETEKSI*\n• Pengirim : @' + tag + '\n• Isi Pesan : ' + saved.text,
          mentions: [saved.sender]
        }).catch(() => {});
        cachePesan.delete(item.key.id);
      }
    }
  }
}

async function prosesGrup(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  if (!jid || !jid.endsWith('@g.us') || msg.key.fromMe) return false;
  const sender = msg.key.participant || msg.participant;
  const meta = await sock.groupMetadata(jid).catch(() => null);
  if (!meta) return false;

  const st = getG(jid, meta.subject || jid);
  if (!st.is_allowed) return true;

  const part = meta.participants.find(p => p.id === sender);
  const isAdm = part?.admin === 'admin' || part?.admin === 'superadmin';
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();

  // Simpan teks ke cache untuk fitur Anti-Delete
  if (txt && msg.key?.id) {
    cachePesan.set(msg.key.id, { sender, text: txt, time: Date.now() });
    if (cachePesan.size > 300) cachePesan.delete(cachePesan.keys().next().value);
  }

    if (/^[.!\/](menu|help|bantuan)$/i.test(txt)) {
    const daftarMenu = [
      "*🤖 DAFTAR PERINTAH WA-BOT ALL-IN-ONE*",
      "",
      "*🛡️ MANAJEMEN GRUP (Admin Grup)*",
      "• *.antilink on/off* — Blokir tautan/link",
      "• *.antichannel on/off* — Blokir link saluran WA",
      "• *.antitoxic on/off* — Filter kata kasar",
      "• *.antispam on/off* — Cegah spam pesan beruntun",
      "• *.antiforward on/off* — Blokir pesan terusan",
      "• *.antivirtex on/off* — Cegah pesan panjang/bug",
      "• *.antidelete on/off* — Lihat pesan yang dihapus",
      "• *.welcome on/off* — Pesan sambutan masuk/keluar",
      "• *.setwelcome <teks>* — Ubah teks welcome ({user}, {group})",
      "• *.setleave <teks>* — Ubah teks leave ({user}, {group})",
      "• *.setwarn <angka>* — Atur batas warn sebelum kick",
      "• *.addbadword <kata>* — Tambah kata terlarang",
      "• *.delbadword <kata>* — Hapus kata terlarang",
      "• *.warn @user* / *.resetwarn @user* — Beri/reset warn",
      "• *.tagall <pesan>* — Tag semua anggota grup",
      "• *.hidetag <pesan>* — Tag tersembunyi semua anggota",
      "• *.group open/close* — Buka atau tutup grup",
      "• *.gcname <nama>* / *.gcdesk <teks>* — Ubah nama/deskripsi",
      "• *.add 628xxx* / *.kick @user* — Tambah/keluarkan anggota",
      "• *.promote @user* / *.demote @user* — Atur admin grup",
      "• *.linkgc* / *.resetlink* — Ambil/reset link undangan",
      "• *.ownergc* — Cek pembuat asli grup",
      "• *.vote Judul | Opsi1 | Opsi2* — Buat polling grup",
      "• *.infogrup* — Cek status pengaturan grup",
      "• *.leave* — Keluarkan bot dari grup",
      "",
      "*🎨 STIKER & MEDIA (Semua Anggota)*",
      "• *.rvo* — Buka foto/video sekali lihat (ViewOnce)",
      "• *!s* — Ubah foto menjadi stiker",
      "• *!a* — Ubah video (<25dtk) menjadi stiker bersuara",
      "",
      "*🧠 J.A.R.V.I.S & UTILITAS*",
      "• *!sysinfo* / *!ip* — Cek status server & IP publik",
      "• *!wiki <topik>* — Cari ringkasan Wikipedia",
      "• *!cuaca <kota>* — Cek prakiraan cuaca",
      "• *!hitung <rumus>* — Kalkulator cepat",
      "• *!qr <teks/link>* — Buat gambar QR Code",
      "• *!joke* — Lelucon acak"
    ].join("\n");
    await sock.sendMessage(jid, { text: daftarMenu }, { quoted: msg });
    return true;
  }

// =====================================================================
  // FITUR ANTI-VIEWONCE (.rvo / !rvo) - BUKA FOTO/VIDEO SEKALI LIHAT
  // =====================================================================
  if (/^[.!\/](rvo|readviewonce)$/i.test(txt)) {
    const quoted = mc.extendedTextMessage?.contextInfo?.quotedMessage;
    const voMsg = quoted?.viewOnceMessageV2?.message || quoted?.viewOnceMessage?.message || quoted?.viewOnceMessageV2Extension?.message || quoted;

    if (voMsg?.imageMessage) {
      const buf = await streamToBuf(await downloadContentFromMessage(voMsg.imageMessage, 'image'));
      await sock.sendMessage(jid, { image: buf, caption: '🔓 *Anti-ViewOnce:* ' + (voMsg.imageMessage.caption || '') }, { quoted: msg });
      return true;
    }
    if (voMsg?.videoMessage) {
      const buf = await streamToBuf(await downloadContentFromMessage(voMsg.videoMessage, 'video'));
      await sock.sendMessage(jid, { video: buf, caption: '🔓 *Anti-ViewOnce:* ' + (voMsg.videoMessage.caption || '') }, { quoted: msg });
      return true;
    }
    await sock.sendMessage(jid, { text: 'Balas pesan foto/video sekali lihat (ViewOnce) dengan perintah *.rvo*' }, { quoted: msg });
    return true;
  }

  // =====================================================================
  // PERINTAH MANAJEMEN GRUP (KHUSUS ADMIN GRUP - SUPPORT . DAN !)
  // =====================================================================
  if (isAdm && /^[!./]/.test(txt)) {
    const args = txt.slice(1).split(/\s+/);
    const cmd = args[0].toLowerCase();
    const prm = args.slice(1).join(' ');
    const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quotedSender = mc.extendedTextMessage?.contextInfo?.participant;
    const targetUser = mentioned[0] || quotedSender;

    // 1. Toggle Keamanan Otomatis (Anti-Link, Anti-Channel, Anti-Toxic, Anti-Spam, Anti-Delete, Welcome)
    const toggleMap = {
      antilink: 'anti_link',
      antichannel: 'anti_channel',
      antiforward: 'anti_forward',
      antivirtex: 'anti_virtex',
      antispam: 'anti_spam',
      antidelete: 'anti_delete',
      antitoxic: 'anti_toxic'
    };

    if (toggleMap[cmd]) {
      if (!['on', 'off'].includes(prm.toLowerCase())) {
        await sock.sendMessage(jid, { text: 'Format: *.' + cmd + ' on* atau *.' + cmd + ' off*' }, { quoted: msg });
        return true;
      }
      const statusOn = prm.toLowerCase() === 'on';
      if (cmd === 'antitoxic' && statusOn && !st.badwords) {
        updG(jid, { badwords: 'anjing, babi, bangsat, kontol, memek, tolol, goblok' });
      } else if (cmd === 'antitoxic' && !statusOn) {
        updG(jid, { badwords: '' });
      } else {
        updG(jid, { [toggleMap[cmd]]: statusOn });
      }
      await sock.sendMessage(jid, { text: '✅ Fitur *' + cmd.toUpperCase() + '*: ' + (statusOn ? 'AKTIF (ON)' : 'NONAKTIF (OFF)') });
      return true;
    }

    if (cmd === 'welcome') {
      if (prm.toLowerCase() === 'off') {
        updG(jid, { welcome_msg: '', leave_msg: '' });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message dimatikan.' });
      } else if (prm.toLowerCase() === 'on') {
        updG(jid, { welcome_msg: 'Selamat datang @{user} di {group}!', leave_msg: 'Sampai jumpa @{user}.' });
        await sock.sendMessage(jid, { text: '✅ Welcome & Leave Message diaktifkan.' });
      } else {
        await sock.sendMessage(jid, { text: 'Gunakan *.welcome on* / *.welcome off* atau *.setwelcome <teks>*' });
      }
      return true;
    }

    // 2. Pengaturan Warn, Badwords, Welcome & Leave Custom
    if (cmd === 'setwarn') {
      const n = parseInt(prm, 10) || 3;
      updG(jid, { max_warns: n });
      await sock.sendMessage(jid, { text: '✅ Batas warn diatur ke *' + n + 'x*' });
      return true;
    }
    if (cmd === 'addbadword' && prm) {
      const l = st.badwords ? st.badwords.split(',').map(s => s.trim()).filter(Boolean) : [];
      if (!l.includes(prm.toLowerCase())) l.push(prm.toLowerCase());
      updG(jid, { badwords: l.join(', ') });
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* ditambahkan ke filter.' });
      return true;
    }
    if (cmd === 'delbadword' && prm) {
      const l = (st.badwords || '').split(',').map(s => s.trim()).filter(k => k && k !== prm.toLowerCase());
      updG(jid, { badwords: l.join(', ') });
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* dihapus dari filter.' });
      return true;
    }
    if (cmd === 'setwelcome') { updG(jid, { welcome_msg: prm }); await sock.sendMessage(jid, { text: '✅ Welcome message disimpan.' }); return true; }
    if (cmd === 'setleave') { updG(jid, { leave_msg: prm }); await sock.sendMessage(jid, { text: '✅ Leave message disimpan.' }); return true; }

    // 3. Tag All (.tagall) & Hidetag (.hidetag)
    if (cmd === 'tagall') {
      const allMembers = meta.participants.map(p => p.id);
      let teks = '📢 *TAG ALL ANGGOTA GRUP*\n';
      if (prm) teks += 'Pesan: ' + prm + '\n\n';
      allMembers.forEach((idMember, idx) => {
        teks += (idx + 1) + '. @' + idMember.split('@')[0] + '\n';
      });
      await sock.sendMessage(jid, { text: teks, mentions: allMembers });
      return true;
    }

    if (cmd === 'hidetag' || cmd === 'h') {
      const allMembers = meta.participants.map(p => p.id);
      const pesanTag = prm || '📢 Perhatian untuk seluruh anggota grup!';
      await sock.sendMessage(jid, { text: pesanTag, mentions: allMembers });
      return true;
    }

    // 4. Buka / Tutup Grup (.group open/close atau .grup open/close)
    if (cmd === 'grup' || cmd === 'group') {
      if (prm.toLowerCase() === 'open' || prm.toLowerCase() === 'buka') {
        await sock.groupSettingUpdate(jid, 'not_announcement');
        await sock.sendMessage(jid, { text: '🔓 *Grup Dibuka!* Semua anggota sekarang dapat mengirim pesan.' });
      } else if (prm.toLowerCase() === 'close' || prm.toLowerCase() === 'tutup') {
        await sock.groupSettingUpdate(jid, 'announcement');
        await sock.sendMessage(jid, { text: '🔒 *Grup Ditutup!* Hanya admin yang dapat mengirim pesan.' });
      } else {
        await sock.sendMessage(jid, { text: 'Gunakan: *.group open* atau *.group close*' });
      }
      return true;
    }

    // 5. Ubah Nama & Deskripsi Grup
    if (cmd === 'gcname' || cmd === 'setname') {
      if (!prm) return true;
      await sock.groupUpdateSubject(jid, prm);
      updG(jid, { group_name: prm });
      await sock.sendMessage(jid, { text: '✅ Nama grup diubah menjadi: *' + prm + '*' });
      return true;
    }
    if (cmd === 'gcdesk' || cmd === 'setdesc') {

if (!prm) return true;
await sock.groupUpdateDescription(jid, prm);
await sock.sendMessage(jid, { text: '✅ Deskripsi grup berhasil diperbarui.' });
return true;
}
// 6. Kontrol Anggota (.add, .kick, .promote, .demote)
if (cmd === 'add' && prm) {
const nomor = prm.replace(/[^0-9]/g, '') + '@s.whatsapp.net';
await sock.groupParticipantsUpdate(jid, [nomor], 'add').catch(() => {});
await sock.sendMessage(jid, { text: '✅ Mengundang @' + nomor.split('@')[0] + ' ke grup.', mentions: [nomor] });
return true;
}
if (cmd === 'kick' && targetUser) {
await sock.groupParticipantsUpdate(jid, [targetUser], 'remove').catch(() => {});
await sock.sendMessage(jid, { text: '👢 @' + targetUser.split('@')[0] + ' dikeluarkan dari grup.', mentions: [targetUser] });
return true;
}
if (cmd === 'promote' && targetUser) {
await sock.groupParticipantsUpdate(jid, [targetUser], 'promote').catch(() => {});
await sock.sendMessage(jid, { text: '👑 @' + targetUser.split('@')[0] + ' sekarang menjadi Admin Grup.', mentions: [targetUser] });
return true;
}
if (cmd === 'demote' && targetUser) {
await sock.groupParticipantsUpdate(jid, [targetUser], 'demote').catch(() => {});
await sock.sendMessage(jid, { text: '⬇️ Jabatan admin @' + targetUser.split('@')[0] + ' dicabut.', mentions: [targetUser] });
return true;
}
// 7. Warn Manual & Reset Warn
if (cmd === 'warn' && targetUser) {
const c = loadG();
if (!c[jid].warnings) c[jid].warnings = {};
const w = (c[jid].warnings[targetUser] || 0) + 1;
c[jid].warnings[targetUser] = w;
saveG(c);
if (w >= st.max_warns) {
await sock.sendMessage(jid, { text: '🚫 @' + targetUser.split('@')[0] + ' mencapai batas warn (' + w + '/' + st.max_warns + ') dan dikeluarkan.', mentions: [targetUser] });
await sock.groupParticipantsUpdate(jid, [targetUser], 'remove').catch(() => {});
delete c[jid].warnings[targetUser];
saveG(c);
} else {
await sock.sendMessage(jid, { text: '⚠️ Peringatan (' + w + '/' + st.max_warns + ') untuk @' + targetUser.split('@')[0] + '.', mentions: [targetUser] });
}
return true;
}
if (cmd === 'resetwarn' && targetUser) {
const c = loadG();
if (c[jid]?.warnings) delete c[jid].warnings[targetUser];
saveG(c);
await sock.sendMessage(jid, { text: '✅ Peringatan @' + targetUser.split('@')[0] + ' direset ke 0.', mentions: [targetUser] });
return true;
}
// 8. Link Grup, Reset Link, Owner Grup, Leave & Vote
if (cmd === 'linkgc' || cmd === 'linkgrup') {
const code = await sock.groupInviteCode(jid).catch(() => null);
if (code) await sock.sendMessage(jid, { text: '🔗 Link Grup ' + meta.subject + ':\nwhatsapp.com' + code });
return true;
}
if (cmd === 'resetlink') {
await sock.groupRevokeInvite(jid).catch(() => {});
await sock.sendMessage(jid, { text: '🔄 Link undangan grup berhasil direset.' });
return true;
}
if (cmd === 'ownergc') {
const owner = meta.owner || meta.participants.find(p => p.admin === 'superadmin')?.id;
if (owner) await sock.sendMessage(jid, { text: '👑 Pembuat/Owner grup ini adalah @' + owner.split('@')[0], mentions: [owner] });
return true;
}
if (cmd === 'leave') {
await sock.sendMessage(jid, { text: '👋 Bot keluar dari grup. Sampai jumpa!' });
await sock.groupLeave(jid).catch(() => {});
return true;
}
if (cmd === 'vote' || cmd === 'poll') {
const bagian = prm.split('|').map(s => s.trim()).filter(Boolean);
if (bagian.length < 3) {
await sock.sendMessage(jid, { text: 'Format polling: .vote Pertanyaan | Pilihan 1 | Pilihan 2' });
return true;
}
await sock.sendMessage(jid, {
poll: { name: bagian[0], values: bagian.slice(1), selectableCount: 1 }
});
return true;
}
// 9. Info Pengaturan Grup
if (cmd === 'infogrup') {
const info = [
'⚙️ PENGATURAN GRUP: ' + meta.subject + '',
'• Total Anggota : ' + meta.participants.length,
'• Anti-Link     : ' + (st.anti_link ? 'ON' : 'OFF'),
'• Anti-Channel  : ' + (st.anti_channel ? 'ON' : 'OFF'),
'• Anti-Forward  : ' + (st.anti_forward ? 'ON' : 'OFF'),
'• Anti-Virtex   : ' + (st.anti_virtex ? 'ON' : 'OFF'),
'• Anti-Spam     : ' + (st.anti_spam ? 'ON' : 'OFF'),
'• Anti-Delete   : ' + (st.anti_delete ? 'ON' : 'OFF'),
'• Batas Warn    : ' + st.max_warns + 'x',
'• Badwords      : ' + (st.badwords || '-'),
'• Welcome Msg   : ' + (st.welcome_msg || '-'),
'• Leave Msg     : ' + (st.leave_msg || '-')
].join('\n');
await sock.sendMessage(jid, { text: info });
return true;
}
return false;
}
if (isAdm) return false;
// =====================================================================
// MODERASI OTOMATIS UNTUK ANGGOTA NON-ADMIN
// =====================================================================
const ctx = mc.extendedTextMessage?.contextInfo || mc.imageMessage?.contextInfo || {};
let pel = null;
// Cek Anti-Spam (lebih dari 5 pesan dalam 6 detik)
if (st.anti_spam) {
const keySpam = jid + ':' + sender;
const now = Date.now();
const rec = trackerSpam.get(keySpam) || { count: 0, start: now };
if (now - rec.start < 6000) {
rec.count += 1;
} else {
rec.count = 1;
rec.start = now;
}
trackerSpam.set(keySpam, rec);
if (rec.count > 5) pel = 'Spam pesan beruntun';
}
if (!pel && st.anti_virtex && txt.length > 4000) pel = 'Virtex / Teks terlalu panjang';
if (!pel && st.anti_forward && ctx.isForwarded) pel = 'Pesan Forward dilarang';
if (!pel && st.anti_channel && new RegExp('whatsapp\.com/channel/', 'i').test(txt)) pel = 'Promosi Saluran/Channel WhatsApp dilarang';
if (!pel && st.anti_link && new RegExp('(https?://|www\.|chat\.whatsapp\.com/|wa\.me/)', 'i').test(txt)) pel = 'Link tanpa izin';
if (!pel && st.badwords) {
const bw = st.badwords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean).find(k => txt.toLowerCase().includes(k));
if (bw) pel = 'Kata terlarang (' + bw + ')';
}
if (pel) {
await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
const c = loadG();
if (!c[jid].warnings) c[jid].warnings = {};
const w = (c[jid].warnings[sender] || 0) + 1;
c[jid].warnings[sender] = w;
saveG(c);
log('[OPSI 3] ' + st.group_name + ': @' + sender.split('@')[0] + ' (' + pel + ') [' + w + '/' + st.max_warns + ']');
if (w >= st.max_warns) {
await sock.groupParticipantsUpdate(jid, [sender], 'remove').catch(() => {});
delete c[jid].warnings[sender];
saveG(c);
} else {
await sock.sendMessage(jid, { text: '⚠️ WARN (' + w + '/' + st.max_warns + ') @' + sender.split('@')[0] + ': ' + pel, mentions: [sender] });
}
return true;
}
return false;
}
async function prosesMemberGrup(sock, { id, participants, action }) {
const st = getG(id);
if (!st.is_allowed) return;
const meta = await sock.groupMetadata(id).catch(() => null);
const gn = meta?.subject || 'Grup';
for (const u of participants) {
const jidUser = typeof u === 'string' ? u : (u?.id || u?.jid || '');
if (!jidUser) continue;
const tag = jidUser.split('@')[0];
if (action === 'add' && st.welcome_msg) await sock.sendMessage(id, { text: st.welcome_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
if (action === 'remove' && st.leave_msg) await sock.sendMessage(id, { text: st.leave_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
}
}
module.exports = { loadG, getG, updG, prosesGrup, prosesMemberGrup, prosesPesanDihapus };
