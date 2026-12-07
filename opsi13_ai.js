// Opsi 13: AI Chatbot Opsional (.ai / .gpt / .gemini) — panggilan HTTP
// langsung ke Gemini / OpenAI TANPA SDK npm. Tanpa API key di .env fitur ini
// nonaktif dengan pesan penjelasan, dan fitur bot lain tetap berjalan:
//   .ai <pertanyaan>     -> Gemini bila ada key-nya, lalu OpenAI
//   .gemini <pertanyaan> -> khusus Gemini (GEMINI_API_KEY / GEMINI_MODEL)
//   .gpt <pertanyaan>    -> khusus OpenAI (OPENAI_API_KEY / OPENAI_MODEL)
const https = require('https');
const http = require('http');
const { cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik } = require('./util');

function modelAman(nilai, bawaan) {
  const v = String(nilai || '').trim();
  return /^[A-Za-z0-9._-]+$/.test(v) ? v : bawaan;
}
function geminiKey() { return String(process.env.GEMINI_API_KEY || '').trim(); }
function openaiKey() { return String(process.env.OPENAI_API_KEY || '').trim(); }
function aiTerkonfigurasi() { return { gemini: Boolean(geminiKey()), openai: Boolean(openaiKey()) }; }

// POST JSON -> objek JSON hasil. Batas respons 2 MB & timeout 30 dtk (pola
// fetchText di opsi4_jarvis). Dipakai panggilGemini/panggilOpenAI dan bisa
// diganti lewat deps saat test.
function fetchJsonPost(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    const lib = u.protocol === 'http:' ? http : https;
    const payload = JSON.stringify(body);
    const req = lib.request(u, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), 'User-Agent': 'WA-Jarvis-Bot/1.0' }, headers),
      timeout: 30000
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; if (data.length > 2000000) req.destroy(new Error('Response too large')); });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error('HTTP ' + res.statusCode + ': ' + data.slice(0, 300)));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function panggilGemini(prompt, deps = {}) {
  const kunci = deps.apiKey || geminiKey();
  if (!kunci) throw new Error('GEMINI_API_KEY belum diisi di .env');
  const model = modelAman(deps.model || process.env.GEMINI_MODEL, 'gemini-2.0-flash');
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const json = await (deps.fetchJsonPost || fetchJsonPost)(url, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 800 }
  }, { 'x-goog-api-key': kunci });
  const teks = (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!teks) throw new Error('respons Gemini kosong');
  return teks;
}

async function panggilOpenAI(prompt, deps = {}) {
  const kunci = deps.apiKey || openaiKey();
  if (!kunci) throw new Error('OPENAI_API_KEY belum diisi di .env');
  const model = modelAman(deps.model || process.env.OPENAI_MODEL, 'gpt-4o-mini');
  const json = await (deps.fetchJsonPost || fetchJsonPost)('https://api.openai.com/v1/chat/completions', {
    model,
    messages: [
      { role: 'system', content: 'Kamu asisten J.A.R.V.I.S di WhatsApp. Jawab singkat, jelas, dalam Bahasa Indonesia kecuali pengguna memakai bahasa lain.' },
      { role: 'user', content: prompt }
    ],
    max_tokens: 800
  }, { Authorization: 'Bearer ' + kunci });
  const teks = String(json.choices?.[0]?.message?.content || '').trim();
  if (!teks) throw new Error('respons OpenAI kosong');
  return teks;
}

// Pilih penyedia berdasarkan perintah: gpt = OpenAI saja, gemini = Gemini
// saja, ai = Gemini dulu lalu OpenAI (yang ada key-nya).
async function jawabAI(prompt, penyedia, deps = {}) {
  const konfigurasi = deps.konfigurasi || aiTerkonfigurasi();
  const pakaiGemini = deps.panggilGemini || panggilGemini;
  const pakaiOpenAI = deps.panggilOpenAI || panggilOpenAI;
  if (penyedia === 'gpt') {
    if (!konfigurasi.openai) { const e = new Error('OPENAI_API_KEY belum diisi'); e.kode = 'TIDAK_ADA_KEY'; throw e; }
    return { teks: await pakaiOpenAI(prompt, deps), penyediaDipakai: 'OpenAI' };
  }
  if (penyedia === 'gemini') {
    if (!konfigurasi.gemini) { const e = new Error('GEMINI_API_KEY belum diisi'); e.kode = 'TIDAK_ADA_KEY'; throw e; }
    return { teks: await pakaiGemini(prompt, deps), penyediaDipakai: 'Gemini' };
  }
  if (konfigurasi.gemini) return { teks: await pakaiGemini(prompt, deps), penyediaDipakai: 'Gemini' };
  if (konfigurasi.openai) return { teks: await pakaiOpenAI(prompt, deps), penyediaDipakai: 'OpenAI' };
  const e = new Error('API key AI belum diisi'); e.kode = 'TIDAK_ADA_KEY';
  throw e;
}

// .ai/.gpt/.gemini <teks> — batas kata di akhir agar ".aixyz" tidak tertangkap.
function uraiPerintahAI(teks) {
  const m = /^[!.](ai|gpt|gemini)(?=\s|$)/i.exec(String(teks || '').trim());
  if (!m) return null;
  const perintah = m[1].toLowerCase();
  return { perintah, penyedia: perintah === 'ai' ? 'ai' : perintah, prompt: String(teks || '').trim().slice(m[0].length).trim() };
}

const TEKS_TANPA_KEY_AI = '🤖 AI chatbot bersifat opsional dan belum dikonfigurasi di server ini.\nIsi salah satu di file *.env* lalu restart bot:\n• GEMINI_API_KEY=… (untuk .ai & .gemini)\n• OPENAI_API_KEY=… (untuk .ai & .gpt)\nBot tetap berjalan normal tanpa AI — fitur lain (stiker, grup, Jarvis, video lirik, downloader) tidak terpengaruh.';

async function prosesAI(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || mc.imageMessage?.caption || mc.videoMessage?.caption || '').trim();
  const cmd = uraiPerintahAI(teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});

  if (!cmd.prompt) {
    await balas('🤖 *AI Chatbot* — contoh:\n• *.ai Jelaskan fotosintesis singkat*\n• *.ai Ringkas teks ini: …*\n• *.gpt <pertanyaan>* / *.gemini <pertanyaan>*\n' + ((!aiTerkonfigurasi().gemini && !aiTerkonfigurasi().openai) ? '\n' + TEKS_TANPA_KEY_AI : ''));
    return true;
  }
  if (cmd.prompt.length > 3000) { await balas('❌ Pertanyaan terlalu panjang (maks 3000 karakter).'); return true; }
  if (!deps.tanpaRateLimit) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':ai', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  try {
    const hasil = await jawabAI(cmd.prompt, cmd.penyedia, deps);
    const jawaban = String(hasil.teks || '').trim();
    if (!jawaban) throw new Error('respons AI kosong');
    const tampil = jawaban.length > 3500 ? jawaban.slice(0, 3500) + '…' : jawaban;
    await balas('🤖 *AI (' + hasil.penyediaDipakai + '):*\n' + tampil);
    catatStatistik('ai');
    log('[OPSI 13] AI ' + hasil.penyediaDipakai + ' menjawab ke ' + jid + ' (' + jawaban.length + ' karakter)');
    return true;
  } catch (e) {
    if (e.kode === 'TIDAK_ADA_KEY' || /belum diisi/.test(String(e.message || ''))) {
      await balas(cmd.perintah === 'gpt'
        ? '🤖 .gpt butuh *OPENAI_API_KEY* di file .env server (belum diisi). .gemini/.ai bisa dipakai bila GEMINI_API_KEY terisi.\n' + TEKS_TANPA_KEY_AI
        : cmd.perintah === 'gemini'
          ? '🤖 .gemini butuh *GEMINI_API_KEY* di file .env server (belum diisi). .gpt/.ai bisa dipakai bila OPENAI_API_KEY terisi.\n' + TEKS_TANPA_KEY_AI
          : TEKS_TANPA_KEY_AI);
      return true;
    }
    const detail = String(e.message || e).trim().split('\n')[0].slice(0, 180);
    log('[OPSI 13] Gagal AI: ' + detail);
    await balas('❌ Gagal menghubungi AI (' + detail + '). Coba lagi nanti ya.');
    return true;
  }
}

module.exports = { prosesAI, jawabAI, panggilGemini, panggilOpenAI, fetchJsonPost, uraiPerintahAI, aiTerkonfigurasi, modelAman, TEKS_TANPA_KEY_AI };
