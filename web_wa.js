// web_wa.js — Website lokal bergaya WhatsApp untuk mengirim/menerima pesan
// lewat sesi bot yang sama, dengan gerbang login: halaman /wa hanya bisa
// dibuka setelah WhatsApp benar-benar terhubung (ONLINE) dan sesi cookie
// HttpOnly yang sah. Semua pengecekan status dilakukan di server agar
// redirect pertama setelah login tidak lagi meminta login ulang.
const crypto = require('crypto');
const {
  normJid, jidDariTarget, sudahTerhubungWA, normalisasiNomor
} = require('./util');

const NAMA_COOKIE_SESI = 'wa_web_sesi';
const TTL_SESI_MS = 12 * 60 * 60 * 1000;
const MAKS_BODY_WEB_BYTE = 64 * 1024;
const MAKS_PESAN_WEB = 4096;
// Batas memori Web WA untuk paket kecil: maksimum 40 juta karakter teks
// (100 chat × 100 pesan × 4.000); UTF-16 terburuk sekitar 80 MB + overhead.
const MAKS_PESAN_PER_CHAT = 100;
const MAKS_CHAT = 100;
const MAKS_PANJANG_PESAN = 4000;

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function jsonJsAman(v) {
  return JSON.stringify(v)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function tambahToken(path, token, params) {
  const u = new URL(path, 'http://localhost');
  if (token) u.searchParams.set('token', token);
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
    }
  }
  return u.pathname + (u.search ? u.search : '');
}

function parseCookies(header) {
  const hasil = {};
  for (const bagian of String(header || '').split(';')) {
    const i = bagian.indexOf('=');
    if (i < 0) continue;
    const k = bagian.slice(0, i).trim();
    const v = bagian.slice(i + 1).trim();
    if (!k) continue;
    try { hasil[k] = decodeURIComponent(v); } catch (_) { hasil[k] = v; }
  }
  return hasil;
}

function bacaBody(req) {
  return new Promise((resolve, reject) => {
    const potongan = [];
    let total = 0;
    let selesai = false;
    let buang = false;
    const gagal = (e) => { if (!selesai) { selesai = true; reject(e); } };
    req.on('data', (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      total += buf.length;
      if (buang) {
        if (total > 2000000) req.destroy();
        return;
      }
      if (total > MAKS_BODY_WEB_BYTE) { buang = true; potongan.length = 0; return; }
      potongan.push(buf);
    });
    req.on('end', () => {
      if (selesai) return;
      if (buang) {
        const e = new Error('body terlalu besar (maks ' + MAKS_BODY_WEB_BYTE + ' byte)');
        e.statusCode = 413;
        return gagal(e);
      }
      selesai = true;
      const data = Buffer.concat(potongan).toString('utf8');
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (ct.includes('application/json')) {
        try { resolve({ json: data ? JSON.parse(data) : {}, form: new URLSearchParams(data) }); }
        catch (e) { e.statusCode = 400; reject(new Error('JSON tidak valid')); }
      } else resolve({ json: null, form: new URLSearchParams(data) });
    });
    req.on('error', gagal);
  });
}

function kirimJson(res, status, obj, headersTambahan) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, headersTambahan || {}));
  return res.end(JSON.stringify(obj));
}

function kirimTeks(res, status, teks, headersTambahan) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, headersTambahan || {}));
  return res.end(teks);
}

function kirimHtml(res, status, html, headersTambahan) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN'
  }, headersTambahan || {}));
  return res.end(html);
}

function redirectRes(res, status, location, headersTambahan) {
  res.writeHead(status, Object.assign({
    'Location': location,
    'Cache-Control': 'no-store'
  }, headersTambahan || {}));
  return res.end();
}

function headerCookieSesi(nilai, req, maxAgeDetik) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const aman = Boolean(req.socket && req.socket.encrypted) || proto === 'https';
  return NAMA_COOKIE_SESI + '=' + encodeURIComponent(nilai) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeDetik +
    (aman ? '; Secure' : '');
}

// ---------- Ekstraksi pesan Baileys ----------
function bukaPesanPembungkus(msg) {
  let m = msg && msg.message ? msg.message : msg;
  for (let i = 0; i < 4 && m && typeof m === 'object'; i++) {
    if (m.ephemeralMessage && m.ephemeralMessage.message) m = m.ephemeralMessage.message;
    else if (m.viewOnceMessage && m.viewOnceMessage.message) m = m.viewOnceMessage.message;
    else if (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) m = m.viewOnceMessageV2.message;
    else if (m.viewOnceMessageV2Extension && m.viewOnceMessageV2Extension.message) m = m.viewOnceMessageV2Extension.message;
    else if (m.documentWithCaptionMessage && m.documentWithCaptionMessage.message) m = m.documentWithCaptionMessage.message;
    else if (m.editedMessage && m.editedMessage.message) m = m.editedMessage.message;
    else break;
  }
  return m;
}

function ekstrakTeksPesan(msg) {
  const m = bukaPesanPembungkus(msg);
  if (!m || typeof m !== 'object') return '';
  if (typeof m.conversation === 'string') return m.conversation;
  if (m.extendedTextMessage && typeof m.extendedTextMessage.text === 'string') return m.extendedTextMessage.text;
  if (m.imageMessage) return String(m.imageMessage.caption || '📷 Foto');
  if (m.videoMessage) return String(m.videoMessage.caption || '🎬 Video');
  if (m.audioMessage) return m.audioMessage.ptt ? '🎤 Pesan suara' : '🎵 Audio';
  if (m.stickerMessage) return '🩵 Stiker';
  if (m.documentMessage) return String(m.documentMessage.caption || ('📄 ' + (m.documentMessage.fileName || 'Dokumen')));
  if (m.locationMessage) return '📍 Lokasi';
  if (m.liveLocationMessage) return '📍 Lokasi langsung';
  if (m.contactMessage) return '👤 ' + (m.contactMessage.displayName || 'Kontak');
  if (m.contactsArrayMessage) return '👥 Kontak';
  if (m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3) return '📊 Polling';
  if (m.reactionMessage || m.protocolMessage || m.senderKeyDistributionMessage) return '';
  return '';
}

function jenisPesanDari(msg) {
  const m = bukaPesanPembungkus(msg);
  if (!m || typeof m !== 'object') return 'teks';
  if (m.imageMessage) return 'gambar';
  if (m.videoMessage) return 'video';
  if (m.audioMessage) return 'audio';
  if (m.stickerMessage) return 'stiker';
  if (m.documentMessage) return 'dokumen';
  if (m.locationMessage || m.liveLocationMessage) return 'lokasi';
  return 'teks';
}

function waktuPesanMs(msg) {
  const mentah = msg && msg.messageTimestamp;
  let t = NaN;
  if (mentah && typeof mentah === 'object') {
    if (typeof mentah.toNumber === 'function') t = Number(mentah.toNumber());
    else if (typeof mentah.low === 'number') t = (Number(mentah.high) || 0) * 4294967296 + (mentah.low >>> 0);
  } else {
    t = Number(mentah);
  }
  if (!Number.isFinite(t) || t <= 0) return Date.now();
  return t < 1e12 ? t * 1000 : t;
}

function namaDariJid(jid) {
  const j = String(jid || '');
  const lokal = j.split('@')[0].split(':')[0];
  if (j.endsWith('@g.us')) return 'Grup ' + lokal;
  if (j.endsWith('@lid')) return 'Pengguna ' + lokal.slice(-6);
  const nomor = normalisasiNomor(lokal);
  if (nomor) return '+' + nomor;
  return lokal || j || 'Kontak';
}

function buatTokoChatWa(opsi = {}) {
  const maksPesan = opsi.maksPesanPerChat || MAKS_PESAN_PER_CHAT;
  const maksChat = opsi.maksChat || MAKS_CHAT;
  const chats = new Map();

  function pastikanChat(jidMentah, nama) {
    const jid = normJid(String(jidMentah || '').trim());
    if (!jid) return null;
    let chat = chats.get(jid);
    if (!chat) {
      chat = { jid, nama: String(nama || '').trim() || namaDariJid(jid), pesan: [], terakhir: null, waktu: 0, belumDibaca: 0 };
      chats.set(jid, chat);
      if (chats.size > maksChat) {
        let tertuaJid = null;
        let tertuaWaktu = Infinity;
        for (const [k, c] of chats) {
          if (k === jid) continue;
          const w = c.waktu || 0;
          if (w < tertuaWaktu || (w === tertuaWaktu && k !== jid)) { tertuaWaktu = w; tertuaJid = k; }
        }
        if (tertuaJid && tertuaJid !== jid) chats.delete(tertuaJid);
      }
    } else if (nama && String(nama).trim() && chat.nama === namaDariJid(jid)) {
      chat.nama = String(nama).trim();
    }
    return chat;
  }

  function aturNama(jidMentah, nama) {
    const chat = pastikanChat(jidMentah);
    if (!chat) return null;
    const bersih = String(nama || '').trim();
    if (bersih) chat.nama = bersih.slice(0, 120);
    return chat;
  }

  function catatPesan(data = {}) {
    const jid = normJid(String(data.jid || '').trim());
    if (!jid) return null;
    const teks = String(data.teks ?? '');
    if (!teks) return null;
    const chat = pastikanChat(jid, data.nama);
    if (!chat) return null;
    const id = data.id ? String(data.id) : (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8));
    if (data.id) {
      const ada = chat.pesan.find((p) => p.id === id);
      if (ada) return ada;
    }
    const item = {
      id,
      jid,
      dariSaya: Boolean(data.dariSaya),
      pengirim: data.pengirim ? String(data.pengirim) : null,
      pengirimNama: data.pengirimNama ? String(data.pengirimNama).slice(0, 120) : null,
      teks: teks.slice(0, MAKS_PANJANG_PESAN),
      waktu: Number(data.waktu) || Date.now(),
      jenis: data.jenis || 'teks'
    };
    chat.pesan.push(item);
    if (chat.pesan.length > maksPesan) chat.pesan.splice(0, chat.pesan.length - maksPesan);
    if (!chat.terakhir || item.waktu >= chat.terakhir.waktu) {
      chat.terakhir = item;
      chat.waktu = item.waktu;
    }
    if (!item.dariSaya && !data.sudahDibaca) chat.belumDibaca = (chat.belumDibaca || 0) + 1;
    return item;
  }

  function catatBatch(messages, opsiBatch = {}) {
    let jumlah = 0;
    for (const msg of Array.isArray(messages) ? messages : []) {
      try {
        const jidMentah = msg && msg.key && msg.key.remoteJid;
        if (!jidMentah) continue;
        const jid = normJid(String(jidMentah));
        if (!jid || jid.endsWith('@broadcast') || jid.endsWith('@newsletter')) continue;
        const teks = ekstrakTeksPesan(msg);
        if (!teks) continue;
        const dariSaya = Boolean(msg.key.fromMe);
        const grup = jid.endsWith('@g.us');
        const pengirimMentah = grup ? (msg.key.participant || msg.participant || msg.key.participantAlt || null) : (dariSaya ? null : jid);
        const pengirim = pengirimMentah ? normJid(String(pengirimMentah)) : null;
        const namaPengirim = msg.pushName ? String(msg.pushName).trim().slice(0, 120) : null;
        let namaChatBaru = null;
        if (!grup && !dariSaya && namaPengirim) namaChatBaru = namaPengirim;
        const chat = pastikanChat(jid, namaChatBaru);
        if (chat && !grup && !dariSaya && namaPengirim && chat.nama === namaDariJid(jid)) chat.nama = namaPengirim;
        if (grup && opsiBatch.namaGrup && opsiBatch.namaGrup[jid]) {
          const c = pastikanChat(jid);
          if (c) c.nama = String(opsiBatch.namaGrup[jid]);
        }
        const tercatat = catatPesan({
          jid,
          id: msg.key.id,
          dariSaya,
          pengirim,
          pengirimNama: namaPengirim,
          teks,
          waktu: waktuPesanMs(msg),
          jenis: jenisPesanDari(msg)
        });
        if (tercatat) jumlah++;
      } catch (_) {}
    }
    return jumlah;
  }

  function daftarChat() {
    return [...chats.values()]
      .map((c) => ({
        jid: c.jid,
        nama: c.nama || namaDariJid(c.jid),
        waktu: c.waktu || 0,
        belumDibaca: c.belumDibaca || 0,
        terakhir: c.terakhir ? {
          id: c.terakhir.id, teks: c.terakhir.teks, waktu: c.terakhir.waktu,
          dariSaya: c.terakhir.dariSaya, pengirimNama: c.terakhir.pengirimNama || null,
          jenis: c.terakhir.jenis || 'teks'
        } : null,
        belumAdaPesan: c.pesan.length === 0
      }))
      .sort((a, b) => {
        if (a.belumAdaPesan !== b.belumAdaPesan) return a.belumAdaPesan ? 1 : -1;
        return (b.waktu || 0) - (a.waktu || 0);
      })
      .map(({ belumAdaPesan, ...sisa }) => sisa);
  }

  function ambilPesan(jidMentah, opsiAmbil = {}) {
    const jid = normJid(String(jidMentah || '').trim());
    const chat = chats.get(jid);
    if (!chat) return [];
    const daftar = chat.pesan.slice();
    const batas = parseInt(opsiAmbil.limit, 10);
    if (Number.isFinite(batas) && batas > 0) return daftar.slice(-batas);
    return daftar;
  }

  function infoChat(jidMentah) {
    const jid = normJid(String(jidMentah || '').trim());
    const chat = chats.get(jid);
    if (!chat) return null;
    return { jid: chat.jid, nama: chat.nama || namaDariJid(chat.jid), belumDibaca: chat.belumDibaca || 0 };
  }

  function tandaiDibaca(jidMentah) {
    const jid = normJid(String(jidMentah || '').trim());
    const chat = chats.get(jid);
    if (!chat) return false;
    chat.belumDibaca = 0;
    return true;
  }

  function hapusChat(jidMentah) {
    const jid = normJid(String(jidMentah || '').trim());
    return chats.delete(jid);
  }

  function bersihkan() {
    chats.clear();
  }

  return { pastikanChat, aturNama, catatPesan, catatBatch, daftarChat, ambilPesan, infoChat, tandaiDibaca, hapusChat, bersihkan };
}

// ---------- Halaman login/connect ----------
function halamanLoginWebWa(info = {}) {
  const token = info.token || '';
  const status = info.status || '-';
  const akun = info.akun || '-';
  const terhubung = Boolean(info.terhubung);
  const error = info.error || '';
  const aksiMasuk = tambahToken('/wa/login', token);
  const aksiDashboard = tambahToken('/', token);
  const statusClass = terhubung ? 'ok' : (/menghubung|qr|pairing|menunggu/i.test(status) ? 'warn' : 'bad');
  const cfgJs = jsonJsAman({ token, terhubung, autoMasuk: info.autoMasuk !== false });
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Masuk WhatsApp Web — WA Bot Terminal</title>
<style>
*{box-sizing:border-box}
:root{--bg:#0b141a;--panel:#111b21;--card:#202c33;--card2:#182229;--line:#2a3942;--line2:#374851;--text:#e9edef;--muted:#8696a0;--muted2:#aebac1;--green:#00a884;--green2:#25d366;--danger:#f87171;--warn:#f59e0b;--radius:16px}
html,body{min-height:100%}
body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Ubuntu,Arial,sans-serif;background:radial-gradient(900px 500px at 50% -10%,rgba(0,168,132,.16),transparent 65%),var(--bg);color:var(--text);line-height:1.45}
a{color:#7ee8a8;text-decoration:none}
a:hover{text-decoration:underline}
.login-shell{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:26px 16px 38px;gap:14px}
.login-card{width:100%;max-width:470px;background:linear-gradient(180deg,#1a2831 0%,var(--card) 100%);border:1px solid var(--line);border-radius:22px;padding:26px 24px 22px;box-shadow:0 24px 64px rgba(0,0,0,.38)}
.brand{display:flex;align-items:center;gap:14px;margin-bottom:18px}
.brand-logo{width:56px;height:56px;border-radius:17px;background:linear-gradient(135deg,var(--green2),var(--green));display:flex;align-items:center;justify-content:center;font-size:28px;box-shadow:0 10px 24px rgba(0,168,132,.3);flex:0 0 auto}
.brand h1{margin:0;font-size:22px;letter-spacing:.1px}
.brand p{margin:3px 0 0;font-size:12.5px;color:var(--muted2)}
.status-card{display:flex;gap:12px;align-items:flex-start;padding:13px 14px;border:1px solid var(--line);border-radius:13px;background:#0f1a20;margin-bottom:16px}
.status-dot{width:11px;height:11px;border-radius:50%;margin-top:4px;background:var(--green2);box-shadow:0 0 0 4px rgba(37,211,102,.13);flex:0 0 auto}
.status-dot.ok{background:var(--green2)}
.status-dot.warn{background:var(--warn);box-shadow:0 0 0 4px rgba(245,158,11,.14)}
.status-dot.bad{background:var(--danger);box-shadow:0 0 0 4px rgba(248,113,113,.14)}
.status-card b{display:block;font-size:13.5px;word-break:break-word}
.status-card small{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.alert{padding:11px 13px;border-radius:11px;background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);color:#fca5a5;font-size:13px;margin-bottom:14px;white-space:pre-wrap}
.section-title{display:flex;align-items:center;gap:8px;font-size:14.5px;margin:0 0 6px}
.hint{font-size:12.5px;color:var(--muted);margin:0 0 14px}
.form-masuk{margin:0 0 16px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:11px;padding:12px 16px;background:linear-gradient(135deg,var(--green2),var(--green));color:#06251c;font-weight:800;font-size:14.5px;cursor:pointer;font-family:inherit;transition:filter .15s ease,transform .05s ease}
.btn:hover{filter:brightness(1.06)}
.btn:active{transform:translateY(1px)}
.btn:disabled{opacity:.55;cursor:progress}
.btn-secondary{background:#24343d;color:var(--text);border:1px solid var(--line2)}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:14px}
.tab{border:1px solid var(--line2);background:#172229;color:var(--muted2);border-radius:10px;padding:9px 6px;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.tab.aktif{background:rgba(0,168,132,.15);border-color:rgba(0,168,132,.55);color:#9cf0cb}
.panel-connect{display:block}
.panel-connect[hidden],.terhubung-box[hidden],.qr-area[hidden],.pairing-area[hidden],.alert[hidden]{display:none!important}
label{display:block;font-size:12px;color:var(--muted2);margin:9px 0 5px;font-weight:600}
input{width:100%;background:#0f1a20;border:1px solid #30414b;color:var(--text);border-radius:10px;padding:10px 12px;font:inherit;font-size:13.5px}
input:focus{outline:none;border-color:var(--green);box-shadow:0 0 0 3px rgba(0,168,132,.16)}
.form-connect{margin:0}
.form-connect .btn{margin-top:12px}
.qr-area{margin-top:16px;text-align:center;padding:14px;border:1px dashed var(--line2);border-radius:13px;background:#0d171c}
.qr-frame{display:inline-block;background:#fff;padding:9px;border-radius:12px;box-shadow:0 8px 22px rgba(0,0,0,.3)}
.qr-frame img{display:block;width:210px;height:210px;max-width:100%;object-fit:contain}
.qr-area p{margin:9px 0 0;font-size:12px;color:var(--muted)}
.pairing-area{margin-top:14px;padding:11px 13px;border-radius:11px;background:#10261f;border:1px solid #255243;text-align:center;font-size:13px;color:#a7e9c8}
.pairing-area b{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:16px;letter-spacing:1.5px;color:#fff;margin-left:6px}
.log{font-size:12px;color:var(--muted2);margin-top:12px;white-space:pre-wrap;min-height:18px}
.log.gagal{color:#fca5a5}
.terhubung-box{padding:15px;border:1px solid rgba(37,211,102,.35);border-radius:13px;background:rgba(0,168,132,.1);margin-bottom:14px}
.terhubung-box h2{margin:0 0 4px;font-size:15px;color:#9cf0cb}
.terhubung-box p{margin:0 0 12px;font-size:12.5px;color:var(--muted2)}
.login-foot{font-size:12px;color:var(--muted);margin:0;text-align:center}
.divider{height:1px;background:var(--line);margin:17px 0 15px}
@media(max-width:420px){.login-card{padding:20px 16px 18px;border-radius:18px}.brand-logo{width:48px;height:48px;font-size:24px}}
</style></head>
<body>
<main class="login-shell">
  <section class="login-card">
    <div class="brand">
      <div class="brand-logo" aria-hidden="true">💬</div>
      <div>
        <h1>WhatsApp Web</h1>
        <p>WA Bot Terminal — kirim pesan dari browser lokal</p>
      </div>
    </div>

    <div class="status-card" role="status" aria-live="polite">
      <span class="status-dot ${statusClass}" id="statusDot"></span>
      <div>
        <b id="statusText">${escHtml(terhubung ? 'WhatsApp terhubung' : status)}</b>
        <small id="statusAkun">Akun: ${escHtml(akun)}</small>
      </div>
    </div>

    <div class="alert" id="pesanError" role="alert"${error ? '' : ' hidden'}>${escHtml(error)}</div>

    <div class="terhubung-box" id="terhubungBox"${terhubung ? '' : ' hidden'}>
      <h2>✅ WhatsApp sudah terhubung</h2>
      <p id="terhubungTeks">Sesi WhatsApp aktif. Masuk ke Web WA untuk mulai mengirim dan menerima pesan.</p>
      <form id="formMasuk" class="form-masuk" method="POST" action="${escHtml(aksiMasuk)}">
        <button type="submit" class="btn" id="btnMasuk">Masuk ke Web WA →</button>
      </form>
    </div>

    <div id="panelConnect"${terhubung ? ' hidden' : ''}>
      <h2 class="section-title">📲 Hubungkan WhatsApp dulu</h2>
      <p class="hint">Web WA hanya terbuka setelah perangkat WhatsApp terhubung (status <b>ONLINE</b>). Pilih QR, pairing code, atau Cloud API.</p>
      <div class="tabs" role="tablist" aria-label="Metode menghubungkan WhatsApp">
        <button type="button" class="tab aktif" data-metode="qr">Scan QR</button>
        <button type="button" class="tab" data-metode="pairing">Pairing Code</button>
        <button type="button" class="tab" data-metode="cloud">Cloud API</button>
      </div>

      <div class="panel-connect" id="panelQr">
        <form class="form-connect" id="formQr">
          <button type="submit" class="btn" id="btnMintaQr">Tampilkan QR Login</button>
        </form>
      </div>

      <div class="panel-connect" id="panelPairing" hidden>
        <form class="form-connect" id="formPairing">
          <label for="inputNomorPairing">Nomor WhatsApp Bot</label>
          <input id="inputNomorPairing" name="nomor" inputmode="numeric" autocomplete="off" placeholder="contoh: 628123456789" required>
          <button type="submit" class="btn" id="btnMintaPairing">Minta Kode Pairing</button>
        </form>
      </div>

      <div class="panel-connect" id="panelCloud" hidden>
        <form class="form-connect" id="formCloud">
          <label for="inputPhoneId">Phone Number ID</label>
          <input id="inputPhoneId" name="phoneId" autocomplete="off" placeholder="dari Meta for Developers" required>
          <label for="inputCloudToken">Access Token</label>
          <input id="inputCloudToken" name="token" type="password" autocomplete="off" placeholder="token Cloud API" required>
          <button type="submit" class="btn" id="btnSimpanCloud">Simpan Kredensial Cloud API</button>
        </form>
      </div>

      <div class="qr-area" id="qrArea" hidden>
        <div class="qr-frame"><img id="qrImg" alt="QR login WhatsApp" width="210" height="210"></div>
        <p>Buka WhatsApp → Perangkat Tertaut → Tautkan Perangkat, lalu pindai QR ini.</p>
      </div>
      <div class="pairing-area" id="pairingArea" hidden>Kode pairing: <b id="pairingCode">-</b></div>
      <div class="log" id="logHubung" role="status" aria-live="polite"></div>
      <div class="divider"></div>
    </div>

    <p class="login-foot">Halaman ini hanya bisa diakses setelah WhatsApp terhubung. <a href="${escHtml(aksiDashboard)}">← Dashboard</a></p>
  </section>
</main>
<script>
var WA_WEB = ${cfgJs};
(function(){
  'use strict';
  var token = WA_WEB.token || '';
  function withToken(url) {
    if (!token) return url;
    var pemisah = url.indexOf('?') >= 0 ? '&' : '?';
    return url + pemisah + 'token=' + encodeURIComponent(token);
  }
  function el(id) { return document.getElementById(id); }
  function postJson(url, data) {
    return fetch(withToken(url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {}),
      credentials: 'same-origin'
    }).then(function(res) {
      return res.json().catch(function(){ return {}; }).then(function(body) {
        if (!res.ok) throw new Error(body.pesan || ('Gagal (' + res.status + ')'));
        return body;
      });
    });
  }
  function getJson(url) {
    return fetch(withToken(url), { credentials: 'same-origin', cache: 'no-store' })
      .then(function(res) { return res.json().catch(function(){ return {}; }).then(function(body) {
        if (!res.ok && res.status !== 401) throw new Error(body.pesan || ('Gagal (' + res.status + ')'));
        if (res.status === 401) throw new Error('Unauthorized');
        return body;
      }); });
  }
  function setLog(teks, gagal) {
    var log = el('logHubung');
    if (!log) return;
    log.textContent = teks || '';
    log.className = 'log' + (gagal ? ' gagal' : '');
  }
  function setError(teks) {
    var e = el('pesanError');
    if (!e) return;
    e.textContent = teks || '';
    if (teks) e.hidden = false; else e.hidden = true;
  }
  var sudahAutoMasuk = false;
  var formMasuk = el('formMasuk');
  function terapkanStatus(data) {
    var dot = el('statusDot');
    var teks = el('statusText');
    var akunEl = el('statusAkun');
    var box = el('terhubungBox');
    var connect = el('panelConnect');
    var terhubung = Boolean(data && data.terhubung);
    if (teks) teks.textContent = terhubung ? 'WhatsApp terhubung' : ((data && data.status) || 'Belum terhubung');
    if (akunEl) akunEl.textContent = 'Akun: ' + ((data && data.akun) || '-');
    if (dot) dot.className = 'status-dot ' + (terhubung ? 'ok' : (/menghubung|qr|pairing|menunggu/i.test(String((data && data.status) || '')) ? 'warn' : 'bad'));
    if (box) box.hidden = !terhubung;
    if (connect) connect.hidden = terhubung;
    if (terhubung && formMasuk) {
      var btn = el('btnMasuk');
      if (btn) btn.disabled = false;
      if (!sudahAutoMasuk && WA_WEB.autoMasuk !== false) {
        sudahAutoMasuk = true;
        setError('');
        setTimeout(function(){ try { formMasuk.submit(); } catch (_) {} }, 180);
      }
    }
  }
  var timerStatus = null;
  var timerQr = null;
  function hentikanPoll() {
    if (timerStatus) { clearInterval(timerStatus); timerStatus = null; }
    if (timerQr) { clearInterval(timerQr); timerQr = null; }
  }
  function muatStatus() {
    return getJson('/api/wa/status').then(function(data) {
      terapkanStatus(data);
      if (data && data.terhubung) { hentikanPoll(); return; }
      return null;
    }).catch(function(e) { setError(e.message || 'Gagal memeriksa status'); });
  }
  function muatQr() {
    return getJson('/api/qr').then(function(data) {
      var area = el('qrArea');
      var img = el('qrImg');
      var pairingArea = el('pairingArea');
      var pairingCode = el('pairingCode');
      if (data && data.qrDataUrl) {
        if (img) img.src = data.qrDataUrl;
        if (area) area.hidden = false;
      } else if (area) {
        area.hidden = true;
        if (img) img.removeAttribute('src');
      }
      if (data && data.kodePairing) {
        if (pairingCode) pairingCode.textContent = data.kodePairing;
        if (pairingArea) pairingArea.hidden = false;
      } else if (pairingArea) {
        pairingArea.hidden = true;
      }
      return null;
    }).catch(function(){});
  }
  // Tab metode
  var tabs = document.querySelectorAll('.tab');
  var panel = { qr: el('panelQr'), pairing: el('panelPairing'), cloud: el('panelCloud') };
  function pilihMetode(metode) {
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var aktif = t.getAttribute('data-metode') === metode;
      if (aktif) t.classList.add('aktif'); else t.classList.remove('aktif');
      t.setAttribute('aria-selected', aktif ? 'true' : 'false');
    }
    Object.keys(panel).forEach(function(k){ if (panel[k]) panel[k].hidden = k !== metode; });
  }
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function(){ pilihMetode(this.getAttribute('data-metode')); setLog(''); });
  }
  function prosesHubung(payload, tombol, labelSibuk) {
    if (tombol) tombol.disabled = true;
    setLog(labelSibuk || 'Memproses…');
    return postJson('/api/akun/hubungkan', payload).then(function(r) {
      setLog((r && r.pesan) || 'Perintah dikirim.');
      muatQr();
      muatStatus();
      return r;
    }).catch(function(e) {
      setLog(e.message || 'Gagal menghubungkan', true);
      setError(e.message || 'Gagal menghubungkan');
    }).then(function(r) { if (tombol) tombol.disabled = false; return r; });
  }
  var formQr = el('formQr');
  if (formQr) formQr.addEventListener('submit', function(ev) {
    ev.preventDefault();
    prosesHubung({ metode: 'qr' }, el('btnMintaQr'), 'Menyiapkan QR login…');
  });
  var formPairing = el('formPairing');
  if (formPairing) formPairing.addEventListener('submit', function(ev) {
    ev.preventDefault();
    var nomor = (el('inputNomorPairing') && el('inputNomorPairing').value || '').trim();
    if (!nomor) { setLog('Nomor pairing wajib diisi.', true); return; }
    prosesHubung({ metode: 'pairing', nomor: nomor }, el('btnMintaPairing'), 'Meminta kode pairing…');
  });
  var formCloud = el('formCloud');
  if (formCloud) formCloud.addEventListener('submit', function(ev) {
    ev.preventDefault();
    var phoneId = (el('inputPhoneId') && el('inputPhoneId').value || '').trim();
    var tokenCloud = (el('inputCloudToken') && el('inputCloudToken').value || '').trim();
    if (!phoneId || !tokenCloud) { setLog('Phone Number ID dan Access Token wajib diisi.', true); return; }
    prosesHubung({ metode: 'cloud', phoneId: phoneId, token: tokenCloud }, el('btnSimpanCloud'), 'Menyimpan kredensial Cloud API…');
  });
  if (formMasuk) formMasuk.addEventListener('submit', function() {
    var btn = el('btnMasuk');
    if (btn) { btn.disabled = true; btn.textContent = 'Membuka Web WA…'; }
  });
  muatStatus();
  muatQr();
  timerStatus = setInterval(muatStatus, 2000);
  timerQr = setInterval(function(){ if (!sudahAutoMasuk) muatQr(); }, 2500);
  window.addEventListener('beforeunload', hentikanPoll);
})();
</script>
</body></html>`;
}

// ---------- Halaman aplikasi chat ----------
function halamanChatWebWa(info = {}) {
  const token = info.token || '';
  const akun = info.akun || '-';
  const status = info.status || '-';
  const cfgJs = jsonJsAman({ token, akun, status });
  const urlDashboard = tambahToken('/', token);
  const aksiLogout = tambahToken('/wa/logout', token);
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#111b21">
<title>WhatsApp Web — WA Bot Terminal</title>
<style>
*{box-sizing:border-box}
:root{--bg:#0b141a;--panel:#111b21;--panel2:#202c33;--panel3:#182229;--header:#202c33;--line:#2a3942;--line2:#374851;--text:#e9edef;--muted:#8696a0;--muted2:#aebac1;--green:#00a884;--green2:#25d366;--bubble-out:#005c4b;--bubble-in:#202c33;--danger:#f87171;--warn:#f59e0b;--radius:14px}
html,body{height:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,'Segoe UI',Roboto,Ubuntu,Arial,sans-serif;line-height:1.42;overflow:hidden}
button,input,textarea{font:inherit}
button{cursor:pointer}
a{color:#7ee8a8;text-decoration:none}
a:hover{text-decoration:underline}
[hidden]{display:none!important}
.app{display:flex;height:100vh;height:100dvh;width:100%;background:var(--bg);overflow:hidden}
.sidebar{width:min(380px,36vw);min-width:300px;max-width:420px;display:flex;flex-direction:column;background:var(--panel);border-right:1px solid var(--line);flex:0 0 auto}
.side-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 12px;background:var(--header);border-bottom:1px solid var(--line);flex:0 0 auto}
.me{display:flex;align-items:center;gap:10px;min-width:0}
.avatar{width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;color:#fff;flex:0 0 auto;user-select:none;letter-spacing:.3px}
.avatar.kecil{width:34px;height:34px;font-size:12px}
.me-txt{min-width:0}
.me-txt b{display:block;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px}
.me-txt small{display:block;font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px}
.side-actions{display:flex;gap:5px;align-items:center;flex:0 0 auto}
.icon-btn{width:36px;height:36px;border-radius:10px;border:1px solid transparent;background:transparent;color:var(--muted2);display:inline-flex;align-items:center;justify-content:center;font-size:17px;text-decoration:none;padding:0}
.icon-btn:hover{background:rgba(255,255,255,.07);color:var(--text);text-decoration:none}
.search-wrap{padding:9px 11px;background:var(--panel);border-bottom:1px solid var(--line);flex:0 0 auto}
.search-wrap input{width:100%;background:var(--panel2);border:1px solid transparent;border-radius:10px;padding:9px 13px 9px 36px;color:var(--text);font-size:13px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%238696a0' stroke-width='2.2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m20 20-3.2-3.2'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:12px center}
.search-wrap input:focus{outline:none;border-color:rgba(0,168,132,.55);background-color:#0f1a20}
.chat-list{flex:1 1 auto;overflow-y:auto;overscroll-behavior:contain}
.chat-list::-webkit-scrollbar,.messages::-webkit-scrollbar{width:6px}
.chat-list::-webkit-scrollbar-thumb,.messages::-webkit-scrollbar-thumb{background:#374851;border-radius:99px}
.chat-item{display:flex;gap:11px;align-items:center;padding:11px 12px;border-bottom:1px solid rgba(42,57,66,.6);cursor:pointer;background:transparent;border-left:0;border-right:0;border-top:0;width:100%;text-align:left;color:inherit}
.chat-item:hover{background:var(--panel2)}
.chat-item.aktif{background:#2a3942}
.chat-item .avatar{width:46px;height:46px;font-size:15px}
.chat-item-body{flex:1;min-width:0}
.chat-item-top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.chat-item-nama{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text)}
.chat-item-waktu{font-size:10.5px;color:var(--muted);flex:0 0 auto}
.chat-item-bawah{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:2px}
.chat-item-preview{font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.badge-unread{background:var(--green2);color:#06251c;font-size:10.5px;font-weight:800;border-radius:99px;min-width:19px;height:19px;display:inline-flex;align-items:center;justify-content:center;padding:0 6px;flex:0 0 auto}
.list-empty{padding:30px 18px;text-align:center;color:var(--muted);font-size:12.5px}
.side-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 13px;border-top:1px solid var(--line);font-size:11.5px;color:var(--muted);background:#0d171d;flex:0 0 auto}
.koneksi{display:inline-flex;align-items:center;gap:6px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--green2);flex:0 0 auto}
.dot.off{background:var(--danger)}
.dot.warn{background:var(--warn)}
.chat-pane{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;background:#0b141a;position:relative}
.empty-pane{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:30px;gap:6px;background:radial-gradient(700px 420px at 50% 35%,rgba(0,168,132,.1),transparent 70%)}
.empty-art{width:90px;height:90px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(0,168,132,.13);border:1px solid rgba(0,168,132,.25);font-size:42px;margin-bottom:8px}
.empty-pane h2{margin:0;font-size:22px;font-weight:600}
.empty-pane p{margin:0;color:var(--muted);font-size:13px;max-width:380px}
.active-pane{flex:1;min-height:0;display:flex;flex-direction:column}
.chat-head{display:flex;align-items:center;gap:11px;padding:10px 14px;background:var(--header);border-bottom:1px solid var(--line);flex:0 0 auto;min-height:60px}
.back-btn{display:none;border:0;background:transparent;color:var(--muted2);font-size:21px;padding:4px 6px;border-radius:8px}
.back-btn:hover{background:rgba(255,255,255,.06)}
.chat-title{min-width:0;flex:1}
.chat-title b{display:block;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chat-title small{display:block;font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pill{font-size:10.5px;padding:4px 9px;border-radius:99px;background:rgba(0,168,132,.15);border:1px solid rgba(0,168,132,.35);color:#9cf0cb;white-space:nowrap;flex:0 0 auto}
.messages{flex:1 1 auto;min-height:0;overflow-y:auto;padding:18px 5% 12px;display:flex;flex-direction:column;gap:3px;background-image:radial-gradient(rgba(255,255,255,.035) 1px,transparent 1px);background-size:22px 22px;overscroll-behavior:contain}
.msg-row{display:flex;width:100%;margin:1px 0}
.msg-row.keluar{justify-content:flex-end}
.msg-row.masuk{justify-content:flex-start}
.bubble{max-width:min(78%,620px);padding:7px 10px 5px;border-radius:10px;box-shadow:0 1px 1px rgba(0,0,0,.2);position:relative;word-break:break-word;overflow-wrap:anywhere}
.msg-row.masuk .bubble{background:var(--bubble-in);border-top-left-radius:3px}
.msg-row.keluar .bubble{background:var(--bubble-out);border-top-right-radius:3px}
.bubble-pengirim{font-size:11.5px;font-weight:700;color:#7ee8a8;margin-bottom:2px}
.bubble-teks{font-size:13.8px;line-height:1.42;white-space:pre-wrap}
.bubble-meta{display:flex;justify-content:flex-end;align-items:center;gap:5px;font-size:10.5px;color:rgba(233,237,239,.58);margin-top:2px;line-height:1.1}
.tanggal-sep{align-self:center;background:var(--panel2);color:var(--muted2);font-size:11px;padding:5px 11px;border-radius:8px;margin:9px 0;border:1px solid rgba(255,255,255,.04)}
.pesan-kosong{align-self:center;text-align:center;color:var(--muted);font-size:12.5px;background:rgba(17,27,33,.75);padding:12px 16px;border-radius:12px;margin:auto;max-width:340px;line-height:1.55}
.composer{display:flex;align-items:flex-end;gap:8px;padding:10px 14px 12px;background:var(--header);border-top:1px solid var(--line);flex:0 0 auto}
.composer textarea{flex:1;resize:none;min-height:42px;max-height:130px;background:var(--panel2);border:1px solid transparent;border-radius:12px;padding:10px 13px;color:var(--text);font-size:13.5px;line-height:1.4;outline:none}
.composer textarea:focus{border-color:rgba(0,168,132,.55)}
.send-btn{width:43px;height:43px;border-radius:50%;border:0;background:var(--green);color:#fff;font-size:17px;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;transition:filter .15s ease,transform .05s ease}
.send-btn:hover:not(:disabled){filter:brightness(1.08)}
.send-btn:active:not(:disabled){transform:scale(.96)}
.send-btn:disabled{opacity:.5;cursor:progress}
.toast-wrap{position:fixed;right:15px;bottom:15px;z-index:70;display:flex;flex-direction:column;gap:8px;max-width:min(360px,calc(100vw - 30px))}
.toast{background:var(--panel2);border:1px solid var(--line2);border-left:4px solid var(--green2);border-radius:10px;padding:10px 13px;font-size:12.5px;box-shadow:0 10px 30px rgba(0,0,0,.35);word-break:break-word}
.toast.gagal{border-left-color:var(--danger)}
.dialog{border:1px solid var(--line2);border-radius:16px;background:var(--panel2);color:var(--text);padding:20px;max-width:400px;width:calc(100vw - 30px);box-shadow:0 24px 60px rgba(0,0,0,.5)}
.dialog::backdrop{background:rgba(0,0,0,.6)}
.dialog h3{margin:0 0 6px;font-size:16px}
.dialog p{margin:0 0 13px;font-size:12.5px;color:var(--muted2)}
.dialog label{display:block;font-size:12px;color:var(--muted2);margin:8px 0 5px;font-weight:600}
.dialog input{width:100%;background:#0f1a20;border:1px solid #30414b;color:var(--text);border-radius:10px;padding:10px 12px;font-size:13.5px}
.dialog input:focus{outline:none;border-color:var(--green);box-shadow:0 0 0 3px rgba(0,168,132,.15)}
.dialog-aksi{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.btn{border:0;border-radius:10px;padding:10px 15px;font-size:13px;font-weight:700;background:var(--green);color:#05231a}
.btn:hover{filter:brightness(1.07)}
.btn.secondary{background:#2a3942;color:var(--text);border:1px solid var(--line2)}
.btn.danger{background:#8f2f2f;color:#fff}
.btn:disabled{opacity:.55;cursor:progress}
@media(max-width:760px){
  .sidebar{width:100%;max-width:none;min-width:0;border-right:0}
  .chat-pane{display:none}
  .app.chat-terbuka .sidebar{display:none}
  .app.chat-terbuka .chat-pane{display:flex}
  .back-btn{display:inline-flex}
  .bubble{max-width:86%}
  .messages{padding:14px 10px 10px}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
</style></head>
<body>
<div class="app" id="app">
  <aside class="sidebar" aria-label="Daftar obrolan">
    <header class="side-head">
      <div class="me">
        <div class="avatar" id="avatarSaya" aria-hidden="true">WA</div>
        <div class="me-txt"><b>WhatsApp Web</b><small id="akunLabel">${escHtml(akun)}</small></div>
      </div>
      <div class="side-actions">
        <button type="button" class="icon-btn" id="btnChatBaru" title="Chat baru" aria-label="Chat baru">＋</button>
        <a class="icon-btn" href="${escHtml(urlDashboard)}" title="Dashboard" aria-label="Dashboard">⚙</a>
        <form method="POST" action="${escHtml(aksiLogout)}" style="margin:0"><button type="submit" class="icon-btn" title="Keluar" aria-label="Keluar">⎋</button></form>
      </div>
    </header>
    <div class="search-wrap">
      <input id="cariChat" type="search" placeholder="Cari atau mulai chat baru…" autocomplete="off" aria-label="Cari obrolan">
    </div>
    <div class="chat-list" id="daftarChat" role="list"></div>
    <footer class="side-foot">
      <span class="koneksi"><span class="dot" id="koneksiDot"></span><span id="koneksiTeks">Terhubung</span></span>
      <span id="jumlahChat">0 chat</span>
    </footer>
  </aside>

  <main class="chat-pane" id="ruangChat">
    <div class="empty-pane" id="emptyPane">
      <div class="empty-art" aria-hidden="true">💬</div>
      <h2>WhatsApp Web</h2>
      <p>Pilih obrolan di sebelah kiri, atau klik <b>＋</b> untuk memulai chat baru dengan nomor atau ID grup.</p>
    </div>
    <div class="active-pane" id="activePane" hidden>
      <header class="chat-head">
        <button type="button" class="back-btn" id="btnKembali" aria-label="Kembali">←</button>
        <div class="avatar kecil" id="chatAvatar" aria-hidden="true">?</div>
        <div class="chat-title"><b id="chatNama">-</b><small id="chatJid">-</small></div>
        <span class="pill" id="chatInfo">WhatsApp</span>
      </header>
      <div class="messages" id="pesanArea" role="log" aria-live="polite"></div>
      <form class="composer" id="formKirim" autocomplete="off">
        <textarea id="inputPesan" rows="1" placeholder="Ketik pesan" aria-label="Tulis pesan" maxlength="4096"></textarea>
        <button type="submit" class="send-btn" id="btnKirim" title="Kirim" aria-label="Kirim pesan">➤</button>
      </form>
    </div>
  </main>
</div>

<dialog class="dialog" id="dialogBaru">
  <h3>💬 Chat Baru</h3>
  <p>Masukkan nomor WhatsApp (contoh <b>628123456789</b>) atau ID grup (<b>…@g.us</b>).</p>
  <form id="formBaru">
    <label for="inputTargetBaru">Nomor / ID Grup</label>
    <input id="inputTargetBaru" name="target" required autocomplete="off" placeholder="628123456789 atau 120207…@g.us">
    <div class="dialog-aksi">
      <button type="button" class="btn secondary" id="btnBatalBaru">Batal</button>
      <button type="submit" class="btn" id="btnBukaBaru">Buka Chat</button>
    </div>
  </form>
</dialog>

<div class="toast-wrap" id="toastWrap" role="status" aria-live="polite"></div>

<script>
var WA_WEB = ${cfgJs};
(function(){
  'use strict';
  var token = WA_WEB.token || '';
  var state = { chats: [], chatsTampil: [], aktif: null, namaAktif: '', pesan: [], tandaPesan: '', timerChat: null, timerPesan: null, mengirim: false, sudahMuatChat: false };
  function el(id) { return document.getElementById(id); }
  function withToken(url) {
    if (!token) return url;
    var pemisah = url.indexOf('?') >= 0 ? '&' : '?';
    return url + pemisah + 'token=' + encodeURIComponent(token);
  }
  function halamanLogin(alasan) {
    var u = '/wa/login';
    var q = [];
    if (token) q.push('token=' + encodeURIComponent(token));
    if (alasan) q.push('alasan=' + encodeURIComponent(alasan));
    if (q.length) u += '?' + q.join('&');
    window.location.replace(u);
  }
  function apiFetch(url, opts) {
    return fetch(withToken(url), Object.assign({ credentials: 'same-origin', cache: 'no-store' }, opts || {})).then(function(res) {
      return res.json().catch(function(){ return {}; }).then(function(body) {
        if (res.status === 401) { halamanLogin('sesi'); throw Object.assign(new Error(body.pesan || 'Sesi tidak valid'), { redirect: true }); }
        if (res.status === 409 && body && body.terhubung === false) { halamanLogin('terputus'); throw Object.assign(new Error(body.pesan || 'WhatsApp belum terhubung'), { redirect: true }); }
        if (!res.ok) throw new Error((body && body.pesan) || ('Permintaan gagal (' + res.status + ')'));
        return body;
      });
    });
  }
  function toast(teks, gagal) {
    var wrap = el('toastWrap');
    if (!wrap) return;
    var d = document.createElement('div');
    d.className = 'toast' + (gagal ? ' gagal' : '');
    d.textContent = String(teks || '');
    wrap.appendChild(d);
    setTimeout(function(){ try { d.remove(); } catch (_) {} }, 3800);
  }
  function inisial(nama) {
    var s = String(nama || '').replace(/^\\+/, '').trim();
    if (!s) return '?';
    var bagian = s.split(/[\\s._-]+/).filter(Boolean);
    if (bagian.length >= 2) return (bagian[0].charAt(0) + bagian[1].charAt(0)).toUpperCase();
    return s.slice(0, 2).toUpperCase();
  }
  function warnaAvatar(jid) {
    var palet = ['#00a884','#0ea5e9','#8b5cf6','#f59e0b','#ec4899','#14b8a6','#6366f1','#ef4444','#84cc16','#f97316'];
    var h = 0;
    var s = String(jid || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return palet[h % palet.length];
  }
  function pasangAvatar(node, nama, jid) {
    node.textContent = inisial(nama);
    node.style.background = 'linear-gradient(135deg,' + warnaAvatar(jid) + ',rgba(255,255,255,.08))';
  }
  function formatJam(waktu) {
    var d = new Date(Number(waktu) || Date.now());
    if (isNaN(d.getTime())) return '';
    try { return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }); }
    catch (_) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  }
  function labelTanggal(waktu) {
    var d = new Date(Number(waktu) || Date.now());
    if (isNaN(d.getTime())) return '';
    var hariIni = new Date();
    var kemarin = new Date(); kemarin.setDate(kemarin.getDate() - 1);
    function samaHari(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
    if (samaHari(d, hariIni)) return 'Hari ini';
    if (samaHari(d, kemarin)) return 'Kemarin';
    try { return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (_) { return d.toLocaleDateString(); }
  }
  function formatWaktuDaftar(waktu) {
    if (!waktu) return '';
    var d = new Date(Number(waktu));
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    if (d.toDateString() === now.toDateString()) return formatJam(waktu);
    try { return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' }); }
    catch (_) { return d.toLocaleDateString(); }
  }

  function renderChats() {
    var wadah = el('daftarChat');
    if (!wadah) return;
    var cari = String((el('cariChat') && el('cariChat').value) || '').trim().toLowerCase();
    var semua = state.chats.slice();
    var tersaring = !cari ? semua : semua.filter(function(c) {
      return String(c.nama || '').toLowerCase().indexOf(cari) >= 0 || String(c.jid || '').toLowerCase().indexOf(cari) >= 0 || String((c.terakhir && c.terakhir.teks) || '').toLowerCase().indexOf(cari) >= 0;
    });
    state.chatsTampil = tersaring;
    wadah.textContent = '';
    if (!tersaring.length) {
      var kosong = document.createElement('div');
      kosong.className = 'list-empty';
      kosong.textContent = cari ? 'Tidak ada obrolan yang cocok.' : 'Belum ada obrolan. Klik ＋ untuk memulai chat baru.';
      wadah.appendChild(kosong);
    } else {
      tersaring.forEach(function(c) {
        var tombol = document.createElement('button');
        tombol.type = 'button';
        tombol.className = 'chat-item' + (state.aktif === c.jid ? ' aktif' : '');
        tombol.setAttribute('role', 'listitem');
        tombol.setAttribute('data-jid', c.jid);
        var av = document.createElement('div');
        av.className = 'avatar';
        pasangAvatar(av, c.nama, c.jid);
        var body = document.createElement('div');
        body.className = 'chat-item-body';
        var top = document.createElement('div');
        top.className = 'chat-item-top';
        var nama = document.createElement('span');
        nama.className = 'chat-item-nama';
        nama.textContent = c.nama || c.jid;
        var waktu = document.createElement('span');
        waktu.className = 'chat-item-waktu';
        waktu.textContent = formatWaktuDaftar((c.terakhir && c.terakhir.waktu) || c.waktu || 0);
        top.appendChild(nama); top.appendChild(waktu);
        var bawah = document.createElement('div');
        bawah.className = 'chat-item-bawah';
        var prev = document.createElement('span');
        prev.className = 'chat-item-preview';
        var teksPrev = c.terakhir ? String(c.terakhir.teks || '') : 'Belum ada pesan';
        if (c.terakhir && c.terakhir.dariSaya) teksPrev = 'Anda: ' + teksPrev;
        prev.textContent = teksPrev;
        bawah.appendChild(prev);
        if (c.belumDibaca > 0 && state.aktif !== c.jid) {
          var badge = document.createElement('span');
          badge.className = 'badge-unread';
          badge.textContent = c.belumDibaca > 99 ? '99+' : String(c.belumDibaca);
          bawah.appendChild(badge);
        }
        body.appendChild(top); body.appendChild(bawah);
        tombol.appendChild(av); tombol.appendChild(body);
        tombol.addEventListener('click', function(){ bukaChat(c.jid, c.nama); });
        wadah.appendChild(tombol);
      });
    }
    var jml = el('jumlahChat');
    if (jml) jml.textContent = semua.length + ' chat';
  }

  function renderPesan(paksaScroll) {
    var area = el('pesanArea');
    if (!area) return;
    var dekatBawah = true;
    if (area.scrollHeight > area.clientHeight + 40) {
      dekatBawah = (area.scrollHeight - area.scrollTop - area.clientHeight) < 90;
    }
    area.textContent = '';
    if (!state.pesan.length) {
      var kosong = document.createElement('div');
      kosong.className = 'pesan-kosong';
      kosong.textContent = 'Belum ada pesan di obrolan ini. Tulis pesan pertama di kotak bawah.';
      area.appendChild(kosong);
    } else {
      var tanggalTerakhir = '';
      state.pesan.forEach(function(p) {
        var label = labelTanggal(p.waktu);
        if (label && label !== tanggalTerakhir) {
          tanggalTerakhir = label;
          var sep = document.createElement('div');
          sep.className = 'tanggal-sep';
          sep.textContent = label;
          area.appendChild(sep);
        }
        var row = document.createElement('div');
        row.className = 'msg-row ' + (p.dariSaya ? 'keluar' : 'masuk');
        var bubble = document.createElement('div');
        bubble.className = 'bubble';
        if (!p.dariSaya && (p.pengirimNama || state.aktif && String(state.aktif).endsWith('@g.us'))) {
          var peng = document.createElement('div');
          peng.className = 'bubble-pengirim';
          peng.textContent = p.pengirimNama || String(p.pengirim || '').split('@')[0] || '';
          if (peng.textContent) bubble.appendChild(peng);
        }
        var teks = document.createElement('div');
        teks.className = 'bubble-teks';
        teks.textContent = String(p.teks || '');
        var meta = document.createElement('div');
        meta.className = 'bubble-meta';
        var jam = document.createElement('span');
        jam.textContent = formatJam(p.waktu);
        meta.appendChild(jam);
        bubble.appendChild(teks); bubble.appendChild(meta);
        row.appendChild(bubble);
        area.appendChild(row);
      });
    }
    if (paksaScroll || dekatBawah) {
      area.scrollTop = area.scrollHeight;
    }
  }

  function tampilkanPanelAktif() {
    var app = el('app');
    var empty = el('emptyPane');
    var active = el('activePane');
    if (state.aktif) {
      if (empty) empty.hidden = true;
      if (active) active.hidden = false;
      if (app) app.classList.add('chat-terbuka');
    } else {
      if (empty) empty.hidden = false;
      if (active) active.hidden = true;
      if (app) app.classList.remove('chat-terbuka');
    }
  }

  function bukaChat(jid, nama) {
    if (!jid) return;
    var ganti = state.aktif !== jid;
    state.aktif = jid;
    state.namaAktif = nama || namaSiapa(jid);
    if (ganti) { state.pesan = []; state.tandaPesan = ''; }
    var nm = el('chatNama');
    var jidEl = el('chatJid');
    var av = el('chatAvatar');
    if (nm) nm.textContent = state.namaAktif || jid;
    if (jidEl) jidEl.textContent = jid;
    if (av) pasangAvatar(av, state.namaAktif, jid);
    tampilkanPanelAktif();
    renderChats();
    muatPesan(true);
    var input = el('inputPesan');
    if (input && window.innerWidth > 760) { try { input.focus(); } catch (_) {} }
  }
  function namaSiapa(jid) {
    for (var i = 0; i < state.chats.length; i++) if (state.chats[i].jid === jid) return state.chats[i].nama;
    return jid;
  }
  function tutupChatMobile() {
    var app = el('app');
    if (app && window.innerWidth <= 760) app.classList.remove('chat-terbuka');
  }

  function muatChats() {
    return apiFetch('/api/wa/chats').then(function(data) {
      state.chats = Array.isArray(data.chats) ? data.chats : [];
      state.sudahMuatChat = true;
      if (state.aktif) {
        var ketemu = null;
        for (var i = 0; i < state.chats.length; i++) if (state.chats[i].jid === state.aktif) ketemu = state.chats[i];
        if (ketemu) {
          state.namaAktif = ketemu.nama || state.namaAktif;
          var nm = el('chatNama'); if (nm) nm.textContent = state.namaAktif;
          var av = el('chatAvatar'); if (av) pasangAvatar(av, state.namaAktif, state.aktif);
        }
      }
      renderChats();
      return data;
    }).catch(function(e) {
      if (!e.redirect) toast(e.message || 'Gagal memuat daftar chat', true);
      throw e;
    });
  }
  function tandaTanganPesan(daftar) {
    var p = daftar[daftar.length - 1];
    return daftar.length + '|' + (p ? String(p.id || '') + '|' + String(p.waktu || '') + '|' + String(p.teks || '').length : '');
  }
  function muatPesan(paksaScroll) {
    if (!state.aktif) return Promise.resolve();
    var jidAktif = state.aktif;
    return apiFetch('/api/wa/pesan?jid=' + encodeURIComponent(jidAktif)).then(function(data) {
      if (state.aktif !== jidAktif) return;
      var daftar = Array.isArray(data.pesan) ? data.pesan : [];
      var tanda = tandaTanganPesan(daftar);
      if (data.nama && data.nama !== state.namaAktif) {
        state.namaAktif = data.nama;
        var nm = el('chatNama'); if (nm) nm.textContent = state.namaAktif;
        var av = el('chatAvatar'); if (av) pasangAvatar(av, state.namaAktif, state.aktif);
      }
      if (paksaScroll || tanda !== state.tandaPesan) {
        state.pesan = daftar;
        state.tandaPesan = tanda;
        renderPesan(paksaScroll);
      }
      return data;
    }).catch(function(e) {
      if (!e.redirect) toast(e.message || 'Gagal memuat pesan', true);
    });
  }

  function sesuaikanTinggiInput() {
    var ta = el('inputPesan');
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 130) + 'px';
  }
  function kirimPesan(ev) {
    if (ev) ev.preventDefault();
    if (state.mengirim || !state.aktif) return;
    var ta = el('inputPesan');
    var teks = ta ? String(ta.value || '').trim() : '';
    if (!teks) return;
    if (teks.length > 4096) { toast('Pesan terlalu panjang (maks 4096 karakter)', true); return; }
    var jid = state.aktif;
    state.mengirim = true;
    var btn = el('btnKirim');
    if (btn) btn.disabled = true;
    apiFetch('/api/wa/kirim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jid: jid, pesan: teks })
    }).then(function(data) {
      if (state.aktif === jid && ta) { ta.value = ''; sesuaikanTinggiInput(); }
      if (data && data.pesanBaru) {
        var sudah = false;
        for (var i = 0; i < state.pesan.length; i++) if (state.pesan[i].id === data.pesanBaru.id) { sudah = true; break; }
        if (state.aktif === jid && !sudah) {
          state.pesan.push(data.pesanBaru);
          state.tandaPesan = tandaTanganPesan(state.pesan);
          renderPesan(true);
        }
      }
      muatChats().catch(function(){});
      muatPesan(true);
    }).catch(function(e) {
      if (!e.redirect) toast(e.message || 'Gagal mengirim pesan', true);
    }).then(function() {
      state.mengirim = false;
      if (btn) btn.disabled = false;
      if (ta && state.aktif === jid) { try { ta.focus(); } catch (_) {} }
    });
  }

  // Event listeners
  var ta = el('inputPesan');
  if (ta) {
    ta.addEventListener('input', sesuaikanTinggiInput);
    ta.addEventListener('keydown', function(ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); kirimPesan(); }
    });
  }
  var formKirim = el('formKirim');
  if (formKirim) formKirim.addEventListener('submit', kirimPesan);
  var btnKembali = el('btnKembali');
  if (btnKembali) btnKembali.addEventListener('click', tutupChatMobile);
  var cari = el('cariChat');
  if (cari) cari.addEventListener('input', renderChats);

  var dialogBaru = el('dialogBaru');
  var formBaru = el('formBaru');
  function bukaDialogBaru() {
    if (!dialogBaru) return;
    if (typeof dialogBaru.showModal === 'function') { try { dialogBaru.showModal(); } catch (_) { dialogBaru.setAttribute('open', ''); } }
    else dialogBaru.setAttribute('open', '');
    var input = el('inputTargetBaru');
    if (input) { input.value = ''; setTimeout(function(){ try { input.focus(); } catch (_) {} }, 30); }
  }
  function tutupDialogBaru() {
    if (!dialogBaru) return;
    if (typeof dialogBaru.close === 'function') { try { dialogBaru.close(); } catch (_) {} }
    dialogBaru.removeAttribute('open');
  }
  var btnChatBaru = el('btnChatBaru');
  if (btnChatBaru) btnChatBaru.addEventListener('click', bukaDialogBaru);
  var btnBatalBaru = el('btnBatalBaru');
  if (btnBatalBaru) btnBatalBaru.addEventListener('click', tutupDialogBaru);
  if (formBaru) formBaru.addEventListener('submit', function(ev) {
    ev.preventDefault();
    var target = String((el('inputTargetBaru') && el('inputTargetBaru').value) || '').trim();
    if (!target) return;
    var btn = el('btnBukaBaru');
    if (btn) btn.disabled = true;
    apiFetch('/api/wa/pesan?target=' + encodeURIComponent(target)).then(function(data) {
      if (!data || !data.jid) throw new Error('Tujuan tidak valid');
      tutupDialogBaru();
      state.chats = state.chats.filter(function(c){ return c.jid !== data.jid; });
      state.chats.unshift({ jid: data.jid, nama: data.nama || data.jid, waktu: Date.now(), belumDibaca: 0, terakhir: null });
      bukaChat(data.jid, data.nama || data.jid);
      renderChats();
      muatChats().catch(function(){});
      return data;
    }).catch(function(e) {
      if (!e.redirect) toast(e.message || 'Gagal membuka chat', true);
    }).then(function(){ if (btn) btn.disabled = false; });
  });

  function avatarSaya() {
    var av = el('avatarSaya');
    if (av) pasangAvatar(av, WA_WEB.akun || 'WA', WA_WEB.akun || 'wa');
  }
  avatarSaya();
  muatChats().catch(function(){});
  state.timerChat = setInterval(function(){ muatChats().catch(function(){}); }, 4500);
  state.timerPesan = setInterval(function(){ if (state.aktif && !state.mengirim) muatPesan(false); }, 2200);
})();
</script>
</body></html>`;
}

// ---------- Layanan web (routing, sesi, API) ----------
function buatLayananWebWa(opsi = {}) {
  const token = opsi.token || '';
  const log = typeof opsi.log === 'function' ? opsi.log : () => {};
  const toko = opsi.toko || buatTokoChatWa();
  const secret = opsi.sesiSecret ? Buffer.from(String(opsi.sesiSecret)) : crypto.randomBytes(32);
  const sesi = new Map();

  function getState() {
    try { return (typeof opsi.getState === 'function' ? opsi.getState() : opsi.getState) || {}; }
    catch (_) { return {}; }
  }
  function getSock() {
    try { return typeof opsi.getSock === 'function' ? opsi.getSock() : opsi.getSock || null; }
    catch (_) { return null; }
  }
  function terhubung() {
    try {
      if (typeof opsi.terhubung === 'function') return Boolean(opsi.terhubung());
    } catch (_) { return false; }
    const st = getState();
    return sudahTerhubungWA(st.status);
  }

  function tandaTangan(id) {
    return crypto.createHmac('sha256', secret).update(String(id)).digest('hex');
  }
  function buatSesi() {
    const id = crypto.randomBytes(24).toString('hex');
    sesi.set(id, { dibuat: Date.now(), terakhir: Date.now() });
    // Bersihkan sesi kedaluwarsa.
    const batas = Date.now() - TTL_SESI_MS;
    for (const [k, v] of sesi) if (v.terakhir < batas) sesi.delete(k);
    return id + '.' + tandaTangan(id);
  }
  function idSesiDariReq(req) {
    const cookies = parseCookies(req.headers && req.headers.cookie);
    const mentah = cookies[NAMA_COOKIE_SESI];
    if (!mentah) return null;
    const titik = mentah.lastIndexOf('.');
    if (titik <= 0) return null;
    const id = mentah.slice(0, titik);
    const sig = mentah.slice(titik + 1);
    const benar = tandaTangan(id);
    try {
      if (sig.length !== benar.length) return null;
      if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(benar))) return null;
    } catch (_) { return null; }
    const data = sesi.get(id);
    if (!data) return null;
    if (Date.now() - data.terakhir > TTL_SESI_MS) { sesi.delete(id); return null; }
    data.terakhir = Date.now();
    return id;
  }
  function adaSesi(req) { return Boolean(idSesiDariReq(req)); }
  function hapusSesi(req) {
    const id = idSesiDariReq(req);
    if (id) sesi.delete(id);
  }

  async function daftarGrupOpsional() {
    if (typeof opsi.daftarGrup !== 'function') return [];
    try {
      const r = await opsi.daftarGrup();
      return Array.isArray(r) ? r : [];
    } catch (_) { return []; }
  }
  async function namaChatUntuk(jid, fallback) {
    try {
      if (typeof opsi.namaChat === 'function') {
        const n = await opsi.namaChat(jid);
        if (n) return String(n);
      }
    } catch (_) {}
    const info = toko.infoChat(jid);
    if (info && info.nama) return info.nama;
    const grup = (await daftarGrupOpsional()).find((g) => normJid(g.jid || g.group_jid) === jid);
    if (grup && (grup.nama || grup.group_name)) return String(grup.nama || grup.group_name);
    return fallback || namaDariJid(jid);
  }

  function mintaJson(req) {
    const ct = String(req.headers && req.headers['content-type'] || '').toLowerCase();
    const accept = String(req.headers && req.headers.accept || '').toLowerCase();
    return ct.includes('application/json') || (accept.includes('application/json') && !accept.includes('text/html'));
  }

  function renderLogin(res, statusCode, data = {}) {
    const st = getState();
    const html = halamanLoginWebWa({
      token,
      terhubung: terhubung(),
      status: st.status || '-',
      akun: st.akun || '-',
      error: data.error || '',
      autoMasuk: data.autoMasuk !== undefined ? data.autoMasuk : opsi.autoMasuk
    });
    return kirimHtml(res, statusCode, html);
  }

  async function tangani(req, res, url) {
    const pathname = url.pathname;
    if (!(pathname === '/wa' || pathname === '/wa/' || pathname.startsWith('/wa/') || pathname.startsWith('/api/wa/'))) return false;
    const method = String(req.method || 'GET').toUpperCase();

    // ---------- Halaman login/connect ----------
    if (pathname === '/wa/login') {
      if (method === 'GET' || method === 'HEAD') {
        if (adaSesi(req) && terhubung()) {
          return redirectRes(res, 303, tambahToken('/wa', token));
        }
        const keluar = url.searchParams.get('keluar') === '1';
        return renderLogin(res, 200, { autoMasuk: keluar ? false : undefined });
      }
      if (method === 'POST') {
        let body = {};
        try {
          const baca = await bacaBody(req);
          if (baca.json) body = baca.json;
          else body = Object.fromEntries(baca.form.entries());
        } catch (e) {
          if (mintaJson(req)) return kirimJson(res, e.statusCode || 400, { pesan: e.message || 'Body tidak valid' });
          return renderLogin(res, e.statusCode || 400, { error: e.message || 'Body tidak valid' });
        }
        if (!terhubung()) {
          const pesan = 'WhatsApp belum terhubung — selesaikan scan QR/pairing atau Cloud API terlebih dahulu.';
          if (mintaJson(req)) return kirimJson(res, 409, { pesan, terhubung: false });
          return renderLogin(res, 409, { error: pesan });
        }
        const nilaiCookie = buatSesi();
        const cookie = headerCookieSesi(nilaiCookie, req, Math.floor(TTL_SESI_MS / 1000));
        const tujuan = tambahToken('/wa', token);
        if (mintaJson(req)) {
          return kirimJson(res, 200, { ok: true, pesan: 'Berhasil masuk ke Web WA', redirect: tujuan }, { 'Set-Cookie': cookie });
        }
        return redirectRes(res, 303, tujuan, { 'Set-Cookie': cookie });
      }
      return kirimTeks(res, 405, '405 Method Not Allowed', { Allow: 'GET, POST' });
    }

    if (pathname === '/wa/logout') {
      if (method !== 'POST') return kirimTeks(res, 405, '405 Method Not Allowed', { Allow: 'POST' });
      try { await bacaBody(req); } catch (_) {}
      hapusSesi(req);
      const cookieHapus = headerCookieSesi('', req, 0);
      // Penanda keluar=1 mencegah halaman login langsung auto-masuk lagi
      // selama WhatsApp masih ONLINE setelah pengguna menekan tombol keluar.
      const tujuan = tambahToken('/wa/login', token, { keluar: '1' });
      if (mintaJson(req)) return kirimJson(res, 200, { ok: true, pesan: 'Keluar dari Web WA', redirect: tujuan }, { 'Set-Cookie': cookieHapus });
      return redirectRes(res, 303, tujuan, { 'Set-Cookie': cookieHapus });
    }

    if (pathname === '/wa' || pathname === '/wa/') {
      if (method !== 'GET' && method !== 'HEAD') return kirimTeks(res, 405, '405 Method Not Allowed', { Allow: 'GET' });
      if (!adaSesi(req)) {
        return redirectRes(res, 303, tambahToken('/wa/login', token));
      }
      if (!terhubung()) {
        return redirectRes(res, 303, tambahToken('/wa/login', token, { alasan: 'belum-terhubung' }));
      }
      const st = getState();
      // Bersihkan parameter query session lama; cukup token yang dipertahankan.
      return kirimHtml(res, 200, halamanChatWebWa({
        token, akun: (st.akun || getSock()?.user?.name || 'WhatsApp'), status: st.status || 'ONLINE'
      }));
    }

    // ---------- API status (boleh sebelum login untuk polling halaman login) ----------
    if (pathname === '/api/wa/status') {
      if (method !== 'GET' && method !== 'HEAD') return kirimJson(res, 405, { pesan: 'Method tidak diizinkan' });
      const st = getState();
      return kirimJson(res, 200, {
        terhubung: terhubung(),
        login: adaSesi(req),
        status: st.status || '-',
        akun: st.akun || null,
        qrAktif: Boolean(st.qr),
        kodePairing: st.kodePairing || null
      });
    }

    // ---------- API chat (wajib sesi + WA ONLINE) ----------
    if (pathname.startsWith('/api/wa/')) {
      if (!adaSesi(req)) {
        return kirimJson(res, 401, { pesan: 'Sesi Web WA tidak valid atau kedaluwarsa — silakan masuk lagi.', login: false });
      }
      if (!terhubung()) {
        return kirimJson(res, 409, { pesan: 'WhatsApp belum terhubung — hubungkan perangkat dulu.', terhubung: false });
      }

      if (pathname === '/api/wa/chats' && (method === 'GET' || method === 'HEAD')) {
        const peta = new Map();
        for (const c of toko.daftarChat()) {
          peta.set(c.jid, c);
          if (typeof opsi.namaChat === 'function' && String(c.jid).endsWith('@g.us')) {
            try {
              const nm = await opsi.namaChat(c.jid);
              if (nm) c.nama = String(nm);
            } catch (_) {}
          }
        }
        const grup = await daftarGrupOpsional();
        for (const g of grup) {
          const jid = normJid(String(g.jid || g.group_jid || ''));
          if (!jid || !jid.endsWith('@g.us')) continue;
          const nama = String(g.nama || g.group_name || namaDariJid(jid));
          if (peta.has(jid)) {
            const c = peta.get(jid);
            if (!c.terakhir) c.nama = nama;
          } else {
            peta.set(jid, { jid, nama, waktu: 0, belumDibaca: 0, terakhir: null });
          }
        }
        const chats = [...peta.values()].sort((a, b) => (b.waktu || 0) - (a.waktu || 0)).slice(0, 250);
        return kirimJson(res, 200, { chats });
      }

      if (pathname === '/api/wa/pesan' && (method === 'GET' || method === 'HEAD')) {
        const mentah = String(url.searchParams.get('jid') || url.searchParams.get('target') || '').trim();
        const jid = jidDariTarget(mentah);
        if (!jid) return kirimJson(res, 400, { pesan: 'Nomor/ID tujuan tidak valid (perlu 9-15 digit, contoh 628123456789, atau JID grup @g.us).' });
        if (url.searchParams.get('baca') !== '0') toko.tandaiDibaca(jid);
        if (!toko.infoChat(jid)) toko.pastikanChat(jid, null);
        const nama = await namaChatUntuk(jid, null);
        if (nama) toko.aturNama(jid, nama);
        const pesan = toko.ambilPesan(jid);
        return kirimJson(res, 200, { jid, nama: nama || namaDariJid(jid), pesan });
      }

      if (pathname === '/api/wa/kirim' && method === 'POST') {
        let data = {};
        try {
          const baca = await bacaBody(req);
          data = baca.json || Object.fromEntries(baca.form.entries());
        } catch (e) {
          return kirimJson(res, e.statusCode || 400, { pesan: e.message || 'Body tidak valid' });
        }
        const mentah = String(data.jid || data.target || '').trim();
        const jid = jidDariTarget(mentah);
        if (!jid) return kirimJson(res, 400, { pesan: 'Nomor/ID tujuan tidak valid (perlu 9-15 digit, contoh 628123456789, atau JID grup @g.us).' });
        const teks = String(data.pesan ?? data.teks ?? '').trim();
        if (!teks) return kirimJson(res, 400, { pesan: 'Pesan wajib diisi' });
        if (teks.length > MAKS_PESAN_WEB) return kirimJson(res, 400, { pesan: 'Pesan terlalu panjang (maks ' + MAKS_PESAN_WEB + ' karakter)' });
        if (!terhubung()) return kirimJson(res, 409, { pesan: 'WhatsApp belum terhubung.', terhubung: false });
        let hasil = null;
        try {
          if (typeof opsi.kirimChat === 'function') {
            hasil = await opsi.kirimChat({ jid, teks, target: mentah });
          } else {
            const sock = getSock();
            if (!sock || typeof sock.sendMessage !== 'function') {
              return kirimJson(res, 503, { pesan: 'Bot belum terhubung ke WhatsApp — jalankan bot (npm start) atau hubungkan perangkat dulu.' });
            }
            hasil = await sock.sendMessage(jid, { text: teks });
          }
        } catch (e) {
          const pesan = String((e && e.message) || e || 'Gagal mengirim').slice(0, 300);
          log('[WEB-WA] Gagal kirim ke ' + jid + ': ' + pesan);
          return kirimJson(res, 502, { pesan: 'Gagal mengirim pesan: ' + pesan });
        }
        const idPesan = (hasil && ((hasil.key && hasil.key.id) || hasil.id)) || null;
        const nama = await namaChatUntuk(jid, null);
        if (nama) toko.aturNama(jid, nama);
        const waktu = Date.now();
        const pesanBaru = toko.catatPesan({
          jid, id: idPesan, dariSaya: true, teks, waktu, jenis: 'teks', nama, sudahDibaca: true
        });
        log('[WEB-WA] Terkirim ke ' + jid + ' (' + teks.length + ' karakter)');
        return kirimJson(res, 201, {
          pesan: 'Terkirim',
          jid,
          nama: nama || namaDariJid(jid),
          pesanBaru: pesanBaru || { id: idPesan || String(waktu), jid, dariSaya: true, teks, waktu, jenis: 'teks' }
        });
      }

      if (pathname === '/api/wa/baca' && method === 'POST') {
        let data = {};
        try {
          const baca = await bacaBody(req);
          data = baca.json || Object.fromEntries(baca.form.entries());
        } catch (e) {
          return kirimJson(res, e.statusCode || 400, { pesan: e.message || 'Body tidak valid' });
        }
        const jid = jidDariTarget(String(data.jid || '').trim());
        if (!jid) return kirimJson(res, 400, { pesan: 'JID tidak valid' });
        toko.tandaiDibaca(jid);
        return kirimJson(res, 200, { ok: true });
      }

      return kirimJson(res, 404, { pesan: 'Endpoint Web WA tidak ditemukan' });
    }

    return false;
  }

  return { tangani, toko, terhubung, adaSesi, hapusSesi, namaCookie: NAMA_COOKIE_SESI };
}

module.exports = {
  buatTokoChatWa,
  buatLayananWebWa,
  halamanLoginWebWa,
  halamanChatWebWa,
  ekstrakTeksPesan,
  jenisPesanDari,
  namaDariJid,
  parseCookies,
  tambahToken,
  NAMA_COOKIE_SESI
};
