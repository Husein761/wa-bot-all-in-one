const os = require('os');
const fs = require('fs');
const path = require('path');
const https = require('https');
const QRCode = require('qrcode');

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'WA-Jarvis-Bot/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(fetchText(res.headers.location));
      }
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

function getSystemStatus() {
  const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
  const freeMem = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
  const usedMem = (totalMem - freeMem).toFixed(2);
  const cpus = os.cpus();
  const uptimeMenit = Math.floor(os.uptime() / 60);

  return [
    '*🖥️ STATUS SISTEM J.A.R.V.I.S*',
    '• OS / Platform : ' + os.type() + ' (' + os.arch() + ')',
    '• CPU           : ' + (cpus[0]?.model || 'Unknown') + ' (' + cpus.length + ' Core)',
    '• RAM Terpakai  : ' + usedMem + ' GB / ' + totalMem + ' GB',
    '• Uptime Sistem : ' + uptimeMenit + ' menit',
    '• Waktu Server  : ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
  ].join('\n');
}

async function getPublicIP() {
  try {
    const ip = await fetchText('https://ipify.org');
    return '🌐 *Alamat IP Publik Server:* ' + ip.trim();
  } catch (e) {
    return '❌ Gagal mengambil IP publik.';
  }
}

async function getWikipedia(query) {
  try {
    const url = 'https://wikipedia.org' + encodeURIComponent(query.trim());
    const raw = await fetchText(url);
    const json = JSON.parse(raw);
    if (json.extract) {
      return '*📚 WIKIPEDIA: ' + json.title + '*\n\n' + json.extract;
    }
    return '❌ Artikel "' + query + '" tidak ditemukan di Wikipedia.';
  } catch (e) {
    return '❌ Gagal mencari di Wikipedia.';
  }
}

async function getCuaca(kota) {
  try {
    const url = 'https://wttr.in' + encodeURIComponent(kota.trim()) + '?format=3&lang=id';
    const hasil = await fetchText(url);
    return '🌦️ *Info Cuaca:* ' + hasil.trim();
  } catch (e) {
    return '❌ Gagal mengambil data cuaca untuk "' + kota + '".';
  }
}

function hitungMatematika(ekspresi) {
  const bersih = ekspresi.replace(/[^0-9+\-*/().%\s]/g, '');
  if (!bersih) return '❌ Masukkan rumus angka yang valid. Contoh: !hitung 25 * 4 + 10';
  try {
    const hasil = Function('"use strict"; return (' + bersih + ')')();
    return '🧮 *Hasil:* ' + bersih + ' = *' + hasil + '*';
  } catch (e) {
    return '❌ Rumus matematika tidak valid.';
  }
}

function getJoke() {
  const jokes = [
    'Kenapa programmer lebih suka mode gelap? Karena cahaya menarik bug!',
    'Ada 10 jenis orang di dunia: yang paham bilangan biner dan yang tidak.',
    'Error 404: Motivasi kerja tidak ditemukan pada hari Senin.',
    'Programmer tidak pernah menua, mereka hanya naik versi.'
  ];
  return '😄 *J.A.R.V.I.S Joke:*\n' + jokes[Math.floor(Math.random() * jokes.length)];
}

async function prosesJarvis(sock, msg, log = console.log) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const txt = (mc.conversation || mc.extendedTextMessage?.text || '').trim();
  if (!/^[!./]/.test(txt)) return false;

  const args = txt.slice(1).split(/\s+/);
  const cmd = args[0].toLowerCase();
  const prm = args.slice(1).join(' ');

  if (cmd === 'sysinfo' || cmd === 'jarvis') {
    await sock.sendMessage(jid, { text: getSystemStatus() }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Cek sysinfo oleh ' + jid);
    return true;
  }
  if (cmd === 'ip') {
    await sock.sendMessage(jid, { text: await getPublicIP() }, { quoted: msg });
    return true;
  }
  if (cmd === 'wiki') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!wiki Indonesia*' }, { quoted: msg }); return true; }
    await sock.sendMessage(jid, { text: await getWikipedia(prm) }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Wiki: ' + prm);
    return true;
  }
  if (cmd === 'cuaca') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!cuaca Cianjur*' }, { quoted: msg }); return true; }
    await sock.sendMessage(jid, { text: await getCuaca(prm) }, { quoted: msg });
    log('[OPSI 4 - JARVIS] Cuaca: ' + prm);
    return true;
  }
  if (cmd === 'hitung' || cmd === 'kalkulator') {
    await sock.sendMessage(jid, { text: hitungMatematika(prm) }, { quoted: msg });
    return true;
  }
  if (cmd === 'joke') {
    await sock.sendMessage(jid, { text: getJoke() }, { quoted: msg });
    return true;
  }
  if (cmd === 'qr') {
    if (!prm) { await sock.sendMessage(jid, { text: 'Contoh: *!qr https://github.com*' }, { quoted: msg }); return true; }
    const outPath = path.join(__dirname, 'temp', 'qr_' + Date.now() + '.png');
    if (!fs.existsSync(path.dirname(outPath))) fs.mkdirSync(path.dirname(outPath), { recursive: true });
    await QRCode.toFile(outPath, prm, { width: 400 });
    await sock.sendMessage(jid, { image: fs.readFileSync(outPath), caption: '✅ *QR Code untuk:* ' + prm }, { quoted: msg });
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    log('[OPSI 4 - JARVIS] Generate QR: ' + prm);
    return true;
  }

  return false;
}

module.exports = {
  getSystemStatus,
  getPublicIP,
  getWikipedia,
  getCuaca,
  hitungMatematika,
  getJoke,
  prosesJarvis
};
