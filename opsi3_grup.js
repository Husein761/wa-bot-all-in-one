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
  const st = getG(jid, meta?.subject || jid);
  if (!st.is_allowed) return true;

  const part = meta?.participants.find(p => p.id === sender);
  const isAdm = part?.admin === 'admin' || part?.admin === 'superadmin';
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();

  if (isAdm && /^[!./]/.test(txt)) {
    const args = txt.slice(1).split(/\s+/);
    const cmd = args[0].toLowerCase();
    const prm = args.slice(1).join(' ');

    if (['antilink', 'antiforward', 'antivirtex'].includes(cmd)) {
      const m = { antilink: 'anti_link', antiforward: 'anti_forward', antivirtex: 'anti_virtex' };
      updG(jid, { [m[cmd]]: prm.toLowerCase() === 'on' });
      await sock.sendMessage(jid, { text: `✅ ${cmd.toUpperCase()}: ${prm.toUpperCase()}` });
      return true;
    }
    if (cmd === 'setwarn') {
      updG(jid, { max_warns: +prm || 3 });
      await sock.sendMessage(jid, { text: `✅ Max warn: ${+prm || 3}` });
      return true;
    }
    if (cmd === 'addbadword' && prm) {
      const l = st.badwords ? st.badwords.split(',').map(s => s.trim()) : [];
      if (!l.includes(prm.toLowerCase())) l.push(prm.toLowerCase());
      updG(jid, { badwords: l.join(', ') });
      await sock.sendMessage(jid, { text: `✅ Kata "${prm}" diblokir.` });
      return true;
    }
    if (cmd === 'setwelcome') { updG(jid, { welcome_msg: prm }); await sock.sendMessage(jid, { text: '✅ Welcome disimpan.' }); return true; }
    if (cmd === 'setleave') { updG(jid, { leave_msg: prm }); await sock.sendMessage(jid, { text: '✅ Leave disimpan.' }); return true; }
    if (cmd === 'infogrup') {
      await sock.sendMessage(jid, { text: `*INFO GRUP*\nLink:${st.anti_link} | Fwd:${st.anti_forward} | Virtex:${st.anti_virtex}\nMaxWarn:${st.max_warns} | Badwords:${st.badwords || '-'}` });
      return true;
    }
    const tgt = (mc.extendedTextMessage?.contextInfo?.mentionedJid || [])[0];
    if (cmd === 'kick' && tgt) { await sock.groupParticipantsUpdate(jid, [tgt], 'remove').catch(() => {}); return true; }
    return false;
  }
  if (isAdm) return false;

  const ctx = mc.extendedTextMessage?.contextInfo || mc.imageMessage?.contextInfo || {};
  let pel = null;
  if (st.anti_virtex && txt.length > 4000) pel = 'Virtex / Teks terlalu panjang';
  if (!pel && st.anti_forward && ctx.isForwarded) pel = 'Pesan Forward dilarang';
  if (!pel && st.anti_link && /(https?:\/\/[^\s]+|www\.[^\s]+|chat\.whatsapp\.com\/[^\s]+|wa\.me\/[^\s]+)/i.test(txt)) pel = 'Link tanpa izin';
  if (!pel && st.badwords) {
    const bw = st.badwords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean).find(k => txt.toLowerCase().includes(k));
    if (bw) pel = `Kata terlarang (${bw})`;
  }

  if (pel) {
    await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
    const c = loadG();
    if (!c[jid].warnings) c[jid].warnings = {};
    const w = (c[jid].warnings[sender] || 0) + 1;
    c[jid].warnings[sender] = w;
    saveG(c);
    log(`[OPSI 3] ${st.group_name}: @${sender.split('@')[0]} (${pel}) [${w}/${st.max_warns}]`);

    if (w >= st.max_warns) {
      await sock.groupParticipantsUpdate(jid, [sender], 'remove').catch(() => {});
      delete c[jid].warnings[sender];
      saveG(c);
    } else {
      await sock.sendMessage(jid, { text: `⚠️ WARN (${w}/${st.max_warns}) @${sender.split('@')[0]}: ${pel}`, mentions: [sender] });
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
    const jidUser = typeof u === "string" ? u : (u?.id || u?.jid || "");
    if (!jidUser) continue;
    const tag = jidUser.split("@")[0];
    if (action === "add" && st.welcome_msg) await sock.sendMessage(id, { text: st.welcome_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
    if (action === "remove" && st.leave_msg) await sock.sendMessage(id, { text: st.leave_msg.replace(/{user}/g, tag).replace(/{group}/g, gn), mentions: [jidUser] }).catch(() => {});
  }
}

module.exports = { loadG, getG, updG, prosesGrup, prosesMemberGrup };
