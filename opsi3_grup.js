const fs = require('fs');
const path = require('path');

const CFG = path.join(__dirname, 'groups_config.json');
const loadG = () => { if (!fs.existsSync(CFG)) fs.writeFileSync(CFG, '{}'); return JSON.parse(fs.readFileSync(CFG, 'utf8')); };
const saveG = (d) => fs.writeFileSync(CFG, JSON.stringify(d, null, 2));

function getG(jid, name = 'Grup') {
  const c = loadG();
  if (!c[jid]) {
    c[jid] = {
      group_jid: jid, group_name: name, is_allowed: true,
      anti_link: true, anti_forward: false, anti_virtex: true,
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

  if (isAdm && /^[!./]/.test(txt)) {
    const args = txt.slice(1).split(/\s+/);
    const cmd = args[0].toLowerCase();
    const prm = args.slice(1).join(' ');
    const mentioned = mc.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quotedSender = mc.extendedTextMessage?.contextInfo?.participant;
    const targetUser = mentioned[0] || quotedSender;

    if (['antilink', 'antiforward', 'antivirtex'].includes(cmd)) {
      if (!['on', 'off'].includes(prm.toLowerCase())) {
        await sock.sendMessage(jid, { text: 'Format: *!' + cmd + ' on* atau *!' + cmd + ' off*' }, { quoted: msg });
        return true;
      }
      const m = { antilink: 'anti_link', antiforward: 'anti_forward', antivirtex: 'anti_virtex' };
      updG(jid, { [m[cmd]]: prm.toLowerCase() === 'on' });
      await sock.sendMessage(jid, { text: '✅ *' + cmd.toUpperCase() + '*: ' + prm.toUpperCase() });
      return true;
    }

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
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* diblokir.' });
      return true;
    }
    if (cmd === 'delbadword' && prm) {
      const l = (st.badwords || '').split(',').map(s => s.trim()).filter(k => k && k !== prm.toLowerCase());
      updG(jid, { badwords: l.join(', ') });
      await sock.sendMessage(jid, { text: '✅ Kata *"' + prm + '"* dihapus dari blokir.' });
      return true;
    }
    if (cmd === 'setwelcome') { updG(jid, { welcome_msg: prm }); await sock.sendMessage(jid, { text: '✅ Welcome message disimpan.' }); return true; }
    if (cmd === 'setleave') { updG(jid, { leave_msg: prm }); await sock.sendMessage(jid, { text: '✅ Leave message disimpan.' }); return true; }

    if (cmd === 'hidetag' || cmd === 'h') {
      const allMembers = meta.participants.map(p => p.id);
      const pesanTag = prm || '📢 Perhatian untuk seluruh anggota grup!';
      await sock.sendMessage(jid, { text: pesanTag, mentions: allMembers });
      return true;
    }

    if (cmd === 'grup' || cmd === 'group') {
      if (prm.toLowerCase() === 'open' || prm.toLowerCase() === 'buka') {
        await sock.groupSettingUpdate(jid, 'not_announcement');
        await sock.sendMessage(jid, { text: '🔓 *Grup Dibuka!* Semua anggota sekarang dapat mengirim pesan.' });
      } else if (prm.toLowerCase() === 'close' || prm.toLowerCase() === 'tutup') {
        await sock.groupSettingUpdate(jid, 'announcement');
        await sock.sendMessage(jid, { text: '🔒 *Grup Ditutup!* Hanya admin yang dapat mengirim pesan.' });
      } else {
        await sock.sendMessage(jid, { text: 'Gunakan: *!grup open* atau *!grup close*' });
      }
      return true;
    }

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

    if (cmd === 'linkgc' || cmd === 'linkgrup') {
      const code = await sock.groupInviteCode(jid).catch(() => null);
      if (code) await sock.sendMessage(jid, { text: '🔗 *Link Grup ' + meta.subject + ':*\nhttps://whatsapp.com' + code });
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
        await sock.sendMessage(jid, { text: 'Format polling: *!vote Pertanyaan | Pilihan 1 | Pilihan 2*' });
        return true;
      }
      await sock.sendMessage(jid, {
        poll: {
          name: bagian[0],
          values: bagian.slice(1),
          selectableCount: 1
        }
      });
      return true;
    }

    if (cmd === 'infogrup') {
      const info = [
        '*⚙️ PENGATURAN GRUP: ' + meta.subject + '*',
        '• Total Anggota : ' + meta.participants.length,
        '• Anti-Link     : ' + (st.anti_link ? 'ON' : 'OFF'),
        '• Anti-Forward  : ' + (st.anti_forward ? 'ON' : 'OFF'),
        '• Anti-Virtex   : ' + (st.anti_virtex ? 'ON' : 'OFF'),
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

  const ctx = mc.extendedTextMessage?.contextInfo || mc.imageMessage?.contextInfo || {};
  let pel = null;
  if (st.anti_virtex && txt.length > 4000) pel = 'Virtex / Teks terlalu panjang';
  if (!pel && st.anti_forward && ctx.isForwarded) pel = 'Pesan Forward dilarang';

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
module.exports = { loadG, getG, updG, prosesGrup, prosesMemberGrup };
