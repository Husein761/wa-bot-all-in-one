// Opsi 13: AI Chatbot Opsional (.ai / .gpt / .gemini) — panggilan HTTP
// langsung ke Gemini / OpenAI TANPA SDK npm. Tanpa API key di .env fitur ini
// nonaktif dengan pesan penjelasan, dan fitur bot lain tetap berjalan:
//   .ai <pertanyaan>     -> Gemini bila ada key-nya, lalu OpenAI
//   .gemini <pertanyaan> -> khusus Gemini (GEMINI_API_KEY / GEMINI_MODEL)
//   .gpt <pertanyaan>    -> khusus OpenAI (OPENAI_API_KEY / OPENAI_MODEL)
//   .ai <teks> (foto)    -> AI Vision: balas/kirim foto bertanya tentangnya
//   .ocr (balas foto)    -> ekstrak teks dari foto/struk (model multimodal)
//   .transkrip (balas VN)-> voice note jadi teks via whisper lokal (opsi10)
//   .tts <teks>          -> teks jadi voice note (Google Translate TTS)
//   .aiauto on|off       -> auto-reply AI per grup/chat (default OFF)
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { execFile } = require('child_process');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, streamKeBuffer, idUnik, punyaAksesPremium, jedaRateLimitMs } = require('./util');
const { mediaDariPesan, teksPesan } = require('./opsi2_stiker');
const { sumberMediaDariPesan, transkripOtomatis, uraiSrt, cekWhisper } = require('./opsi10_video');
const { updG, peekG } = require('./opsi3_grup');
const { gameAktif } = require('./opsi14_games');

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

// --- AI Vision: gambar { buffer, mimeType } + prompt -----------------------
async function panggilGeminiGambar(prompt, gambar, deps = {}) {
  const kunci = deps.apiKey || geminiKey();
  if (!kunci) throw new Error('GEMINI_API_KEY belum diisi di .env');
  const model = modelAman(deps.model || process.env.GEMINI_MODEL, 'gemini-2.0-flash');
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const json = await (deps.fetchJsonPost || fetchJsonPost)(url, {
    contents: [{
      parts: [
        { text: prompt },
        { inlineData: { mimeType: gambar.mimeType || 'image/jpeg', data: Buffer.from(gambar.buffer).toString('base64') } }
      ]
    }],
    generationConfig: { maxOutputTokens: 800 }
  }, { 'x-goog-api-key': kunci });
  const teks = (json.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!teks) throw new Error('respons Gemini kosong');
  return teks;
}

async function panggilOpenAIGambar(prompt, gambar, deps = {}) {
  const kunci = deps.apiKey || openaiKey();
  if (!kunci) throw new Error('OPENAI_API_KEY belum diisi di .env');
  const model = modelAman(deps.model || process.env.OPENAI_MODEL, 'gpt-4o-mini');
  const dataUri = 'data:' + (gambar.mimeType || 'image/jpeg') + ';base64,' + Buffer.from(gambar.buffer).toString('base64');
  const json = await (deps.fetchJsonPost || fetchJsonPost)('https://api.openai.com/v1/chat/completions', {
    model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: dataUri } }
      ]
    }],
    max_tokens: 800
  }, { Authorization: 'Bearer ' + kunci });
  const isi = json.choices?.[0]?.message?.content;
  const teks = Array.isArray(isi) ? isi.map((b) => b.text || '').join('').trim() : String(isi || '').trim();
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

async function jawabAIGambar(prompt, penyedia, gambar, deps = {}) {
  const konfigurasi = deps.konfigurasi || aiTerkonfigurasi();
  const pakaiGemini = deps.panggilGeminiGambar || panggilGeminiGambar;
  const pakaiOpenAI = deps.panggilOpenAIGambar || panggilOpenAIGambar;
  if (penyedia === 'gpt') {
    if (!konfigurasi.openai) { const e = new Error('OPENAI_API_KEY belum diisi'); e.kode = 'TIDAK_ADA_KEY'; throw e; }
    return { teks: await pakaiOpenAI(prompt, gambar, deps), penyediaDipakai: 'OpenAI' };
  }
  if (penyedia === 'gemini') {
    if (!konfigurasi.gemini) { const e = new Error('GEMINI_API_KEY belum diisi'); e.kode = 'TIDAK_ADA_KEY'; throw e; }
    return { teks: await pakaiGemini(prompt, gambar, deps), penyediaDipakai: 'Gemini' };
  }
  if (konfigurasi.gemini) return { teks: await pakaiGemini(prompt, gambar, deps), penyediaDipakai: 'Gemini' };
  if (konfigurasi.openai) return { teks: await pakaiOpenAI(prompt, gambar, deps), penyediaDipakai: 'OpenAI' };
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
function uraiOcr(teks) {
  const m = /^[!.]ocr(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { perintah: 'ocr', penyedia: 'ai', prompt: String(teks || '').trim().slice(m[0].length).trim() } : null;
}
const PROMPT_OCR = 'Ekstrak semua teks yang terlihat pada gambar/struk ini persis apa adanya (jaga urutan baris dan angka). Bila tidak ada teks, jawab tidak ada teks yang terbaca. Jangan menambahkan penjelasan selain hasil ekstrak.';
const PROMPT_VISION_DEFAULT = 'Jelaskan isi gambar ini secara singkat dan jelas dalam Bahasa Indonesia.';

const TEKS_TANPA_KEY_AI = '🤖 AI chatbot bersifat opsional dan belum dikonfigurasi di server ini.\nIsi salah satu di file *.env* lalu restart bot:\n• GEMINI_API_KEY=… (untuk .ai, .gemini, .ocr & AI Vision)\n• OPENAI_API_KEY=… (untuk .ai & .gpt)\nBot tetap berjalan normal tanpa AI — fitur lain (stiker, grup, Jarvis, video lirik, downloader) tidak terpengaruh.';

function balasTanpaKey(cmd) {
  return cmd.perintah === 'gpt'
    ? '🤖 .gpt butuh *OPENAI_API_KEY* di file .env server (belum diisi). .gemini/.ai bisa dipakai bila GEMINI_API_KEY terisi.\n' + TEKS_TANPA_KEY_AI
    : cmd.perintah === 'gemini'
      ? '🤖 .gemini butuh *GEMINI_API_KEY* di file .env server (belum diisi). .gpt/.ai bisa dipakai bila OPENAI_API_KEY terisi.\n' + TEKS_TANPA_KEY_AI
      : TEKS_TANPA_KEY_AI;
}

async function ambilGambarDariPesan(mc, deps = {}) {
  const media = mediaDariPesan(mc);
  if (!media || media.jenis !== 'image') return null;
  const unduh = deps.unduhMedia || downloadContentFromMessage;
  const buf = await streamKeBuffer(await unduh(media.node, media.tipeDownload));
  if (!buf.length) throw new Error('unduhan gambar kosong');
  if (buf.length > 10 * 1024 * 1024) throw new Error('gambar terlalu besar (maks 10 MB)');
  return { buffer: buf, mimeType: String(media.node.mimetype || 'image/jpeg').split(';')[0] };
}

async function prosesAI(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim()
    || (teksPesan(mc) || '').trim()
    || (mc.audioMessage?.caption || '').trim();
  const cmd = uraiPerintahAI(teks) || uraiOcr(teks) || uraiPerintahSuara(teks) || uraiTts(teks);
  // .transkrip/.tts ditangani fungsi khusus di bawah (tetap satu pintu handler).
  if (cmd && cmd.perintah === 'transkrip') return prosesTranskrip(sock, msg, log, deps, teks);
  if (cmd && cmd.perintah === 'tts') return prosesTts(sock, msg, log, deps, teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const adalahOcr = cmd.perintah === 'ocr';

  // Vision/OCR: prompt boleh kosong bila ada foto (default dipakai).
  let gambar = null;
  try { gambar = await ambilGambarDariPesan(mc, deps); } catch (e) {
    await balas('❌ Gagal mengambil gambar: ' + String(e.message || e).trim().split('\n')[0].slice(0, 160));
    return true;
  }
  let prompt = cmd.prompt;
  if (adalahOcr && !gambar) {
    await balas('📷 *OCR butuh foto.* Balas foto/struk dengan *.ocr*, atau kirim foto dengan caption *.ocr*.');
    return true;
  }
  if (!prompt) {
    if (gambar) prompt = adalahOcr ? PROMPT_OCR : PROMPT_VISION_DEFAULT;
    else {
      await balas('🤖 *AI Chatbot* — contoh:\n• *.ai Jelaskan fotosintesis singkat*\n• *.ai Ringkas teks ini: …*\n• *.gpt <pertanyaan>* / *.gemini <pertanyaan>*\n• Balas foto dengan *.ai jelaskan gambar ini* / *.ocr* untuk ekstrak teks\n' + ((!aiTerkonfigurasi().gemini && !aiTerkonfigurasi().openai) ? '\n' + TEKS_TANPA_KEY_AI : ''));
      return true;
    }
  }
  if (adalahOcr && !gambar) {
    await balas('📷 *OCR butuh foto.* Balas foto/struk dengan *.ocr*, atau kirim foto dengan caption *.ocr*.');
    return true;
  }
  if (prompt.length > 3000) { await balas('❌ Pertanyaan terlalu panjang (maks 3000 karakter).'); return true; }
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':ai', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  try {
    await balas('🤖 ' + (gambar ? 'Melihat gambar' : 'Berpikir') + '…');
    const hasil = gambar
      ? await jawabAIGambar(prompt, cmd.penyedia, gambar, deps)
      : await jawabAI(prompt, cmd.penyedia, deps);
    const jawaban = String(hasil.teks || '').trim();
    if (!jawaban) throw new Error('respons AI kosong');
    const tampil = jawaban.length > 3500 ? jawaban.slice(0, 3500) + '…' : jawaban;
    await balas('🤖 *AI (' + hasil.penyediaDipakai + (gambar ? ' Vision' : '') + '):*\n' + tampil);
    catatStatistik('ai');
    log('[OPSI 13] AI ' + hasil.penyediaDipakai + (gambar ? ' Vision' : '') + ' menjawab ke ' + jid + ' (' + jawaban.length + ' karakter)');
    return true;
  } catch (e) {
    if (e.kode === 'TIDAK_ADA_KEY' || /belum diisi/.test(String(e.message || ''))) {
      await balas(balasTanpaKey({ perintah: adalahOcr ? 'ai' : cmd.perintah }));
      return true;
    }
    const detail = String(e.message || e).trim().split('\n')[0].slice(0, 180);
    log('[OPSI 13] Gagal AI: ' + detail);
    await balas('❌ Gagal menghubungi AI (' + detail + '). Coba lagi nanti ya.');
    return true;
  }
}

// ---------- Voice-to-Text (.transkrip via whisper opsi10) ----------
function uraiPerintahSuara(teks) {
  const m = /^[!.](transkrip|transcribe|stt)(?=\s|$)/i.exec(String(teks || '').trim());
  return m ? { perintah: 'transkrip' } : null;
}
const EXT_SUARA = { 'audio/ogg': '.ogg', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/opus': '.ogg', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/webm': '.webm', 'video/mp4': '.mp4', 'video/webm': '.webm' };

async function prosesTranskrip(sock, msg, log = console.log, deps = {}, _teks = '') {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const sumber = sumberMediaDariPesan(mc);
  if (!sumber) { await balas('🎙️ Balas *pesan suara/audio* dengan *.transkrip* untuk mengubahnya jadi teks.'); return true; }
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':transkrip', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const cek = deps.cekWhisper || cekWhisper;
  if (!deps.transkripDanWhisper && !(await cek())) {
    await balas('❌ Binary `whisper` belum terinstall di server. Install: *pip install openai-whisper*, lalu restart bot. (Transkrip memakai whisper lokal yang sama dengan video lirik.)');
    return true;
  }
  const dirTemp = path.join(__dirname, 'temp');
  fs.mkdirSync(dirTemp, { recursive: true });
  const ext = EXT_SUARA[String(sumber.node.mimetype || '').toLowerCase().split(';')[0]] || '.ogg';
  const fileIn = path.join(dirTemp, idUnik() + '_vn' + ext);
  try {
    await balas('🎧 Mentranskrip suara (whisper, bisa beberapa menit untuk audio panjang)…');
    const unduh = deps.unduhMedia || downloadContentFromMessage;
    const buf = await streamKeBuffer(await unduh(sumber.node, sumber.tipeDownload));
    if (!buf.length) throw new Error('unduhan audio kosong');
    if (buf.length > 25 * 1024 * 1024) { await balas('❌ Audio terlalu besar (maks 25 MB).'); return true; }
    fs.writeFileSync(fileIn, buf);
    const srt = deps.transkripDanWhisper
      ? await deps.transkripDanWhisper(fileIn, dirTemp)
      : await transkripOtomatis(fileIn, dirTemp);
    const baris = uraiSrt(srt).map((b) => b.teks).filter(Boolean);
    const hasil = baris.length ? baris.join('\n') : String(srt || '').trim();
    if (!hasil) { await balas('ℹ️ Tidak ada teks yang terbaca dari audio itu (mungkin terlalu pelan/berisik).'); return true; }
    await balas('📝 *Transkrip:*\n' + (hasil.length > 3500 ? hasil.slice(0, 3500) + '…' : hasil));
    catatStatistik('ai');
    log('[OPSI 13] Transkrip terkirim ke ' + jid + ' (' + hasil.length + ' karakter)');
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 13] Gagal transkrip: ' + detail);
    await balas('❌ Gagal mentranskrip suara: ' + detail.slice(0, 180));
    return true;
  } finally {
    for (const f of [fileIn]) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
  }
}

// ---------- Text-to-Speech (.tts via Google Translate TTS) ----------
function uraiTts(teks) {
  const m = /^[!.]tts(?=\s|$)/i.exec(String(teks || '').trim());
  if (!m) return null;
  let sisa = String(teks || '').trim().slice(m[0].length).trim();
  let bahasa = 'id';
  const kode = /^([a-z]{2}(?:-[a-z]{2})?)\s*:\s*/i.exec(sisa);
  if (kode) { bahasa = kode[1].toLowerCase(); sisa = sisa.slice(kode[0].length).trim(); }
  return { perintah: 'tts', bahasa, teks: sisa };
}
function potongTts(teks, maks = 180) {
  const kataArr = String(teks || '').split(/\s+/).filter(Boolean);
  const potongan = [];
  let kini = '';
  for (const kata of kataArr) {
    if ((kini + ' ' + kata).trim().length > maks && kini) { potongan.push(kini); kini = kata; }
    else kini = (kini + ' ' + kata).trim();
    while (kini.length > maks) { potongan.push(kini.slice(0, maks)); kini = kini.slice(maks); }
  }
  if (kini) potongan.push(kini);
  return potongan;
}
function fetchBufferGet(url, maksByte = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.get(u, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://translate.google.com/' }, timeout: 20000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(fetchBufferGet(new URL(res.headers.location, u).href, maksByte)); }
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const chunks = [];
      let total = 0;
      res.on('data', (c) => { total += c.length; if (total > maksByte) req.destroy(new Error('respons TTS terlalu besar')); chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('timeout', () => req.destroy(new Error('Request timeout')));
    req.on('error', reject);
  });
}
async function unduhTtsGoogle(teks, bahasa = 'id', deps = {}) {
  const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + encodeURIComponent(bahasa) + '&q=' + encodeURIComponent(teks);
  return (deps.unduhTts || fetchBufferGet)(url);
}

async function prosesTts(sock, msg, log = console.log, deps = {}, teks = '') {
  const jid = msg.key.remoteJid;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const cmd = uraiTts(teks);
  if (!cmd || !cmd.teks) { await balas('🔊 Format: *.tts <teks>* — teks diubah jadi voice note.\nBahasa lain: *.tts en: hello there* (kode bahasa di depan titik dua).'); return true; }
  if (cmd.teks.length > 1000) { await balas('❌ Teks TTS terlalu panjang (maks 1000 karakter).'); return true; }
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':tts', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const dirTemp = path.join(__dirname, 'temp');
  fs.mkdirSync(dirTemp, { recursive: true });
  const id = idUnik();
  const berkas = [];
  try {
    await balas('🔊 Membuat voice note…');
    const potongan = potongTts(cmd.teks);
    const buffers = [];
    for (const pot of potongan) buffers.push(await unduhTtsGoogle(pot, cmd.bahasa, deps));
    let kirim;
    if (buffers.length === 1) {
      kirim = buffers[0];
    } else {
      // Gabung potongan MP3 dengan ffmpeg concat (format sama, copy stream).
      const fileList = path.join(dirTemp, id + '_list.txt');
      const fileOut = path.join(dirTemp, id + '_tts.mp3');
      const filePot = buffers.map((b, i) => {
        const f = path.join(dirTemp, id + '_b' + i + '.mp3');
        fs.writeFileSync(f, b);
        berkas.push(f);
        return f;
      });
      fs.writeFileSync(fileList, filePot.map((f) => "file '" + f.replace(/'/g, "'\\''") + "'").join('\n'));
      berkas.push(fileList, fileOut);
      await new Promise((res, rej) => execFile('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', fileList, '-c', 'copy', fileOut], { timeout: 60000, maxBuffer: 1024 * 1024 }, (e, _so, stderr) => {
        if (e) { e.stderr = stderr || ''; return rej(e); }
        return res();
      }));
      kirim = fs.readFileSync(fileOut);
    }
    if (!kirim || !kirim.length) throw new Error('audio TTS kosong');
    await sock.sendMessage(jid, { audio: kirim, mimetype: 'audio/mpeg', ptt: true, caption: '🔊 TTS (' + cmd.bahasa + '): ' + cmd.teks.slice(0, 120) }, { quoted: msg });
    catatStatistik('ai');
    log('[OPSI 13] TTS terkirim ke ' + jid + ' (' + buffers.length + ' potongan)');
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 13] Gagal TTS: ' + detail);
    await balas('❌ Gagal membuat voice note TTS: ' + detail.slice(0, 160) + '\n(Layanan TTS Google bisa membatasi request — coba lagi nanti dengan teks lebih pendek.)');
    return true;
  } finally {
    for (const f of berkas) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {} }
  }
}

// ---------- Auto-Reply AI per chat (.aiauto) ----------
function uraiAutoAI(teks) {
  const m = /^[!.]aiauto(?=\s|$)/i.exec(String(teks || '').trim());
  if (!m) return null;
  return { perintah: 'aiauto', arg: String(teks || '').trim().slice(m[0].length).trim().toLowerCase() };
}
function nomorSama(a, b) {
  const norm = (v) => String(v || '').replace(/:\d+@/, '@').split('@')[0].split(':')[0];
  return norm(a) && norm(a) === norm(b);
}
async function pengirimAdminGrup(sock, jid, sender) {
  try {
    const meta = await sock.groupMetadata(jid);
    const p = (meta.participants || []).find((x) => [x.id, x.lid, x.phoneNumber].some((v) => v && nomorSama(v, sender)));
    return p?.admin === 'admin' || p?.admin === 'superadmin';
  } catch (_) { return false; }
}

async function prosesAutoAI(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim();
  const sender = msg.key.participant || msg.key.participantPn || jid;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});
  const cmd = uraiAutoAI(teks);

  if (cmd) {
    const st = peekG(jid) || { ai_auto: false };
    if (!cmd.arg) {
      await balas('🤖 *Auto-Reply AI* di chat ini: ' + (st.ai_auto ? 'NYALA 🟢' : 'MATI ⚪') + '\nAtur: *.aiauto on* / *.aiauto off*' + (jid.endsWith('@g.us') ? ' (khusus admin grup)' : ''));
      return true;
    }
    const mauNyala = ['on', 'nyala', 'enable', '1'].includes(cmd.arg);
    const mauMati = ['off', 'mati', 'disable', '0'].includes(cmd.arg);
    if (!mauNyala && !mauMati) { await balas('Format: *.aiauto on* / *.aiauto off*'); return true; }
    if (jid.endsWith('@g.us')) {
      const adm = deps.cekAdmin ? await deps.cekAdmin(sock, jid, sender) : await pengirimAdminGrup(sock, jid, sender);
      if (!adm) { await balas('⛔ Hanya admin grup yang bisa mengatur auto-reply AI di grup ini.'); return true; }
    }
    updG(jid, { ai_auto: mauNyala });
    await balas(mauNyala
      ? '✅ Auto-Reply AI *NYALA* di chat ini — bot akan membalas pesan biasa secara otomatis (tanpa perlu diawali .ai). Matikan: .aiauto off'
      : '✅ Auto-Reply AI *MATI* di chat ini. Perintah .ai tetap bisa dipakai seperti biasa.');
    return true;
  }

  // Auto-reply: hanya teks biasa, chat yang diaktifkan, AI terkonfigurasi,
  // dan tidak sedang ada game aktif (jawaban game jangan ditelan AI).
  // peekG: membaca status untuk SETIAP pesan tidak boleh membuat entri
  // config baru untuk chat yang belum pernah diatur.
  const st = peekG(jid) || { ai_auto: false };
  if (!st.ai_auto) return false;
  if (!teks || /^[!./]/.test(teks) || teks.length < 2 || teks.length > 2000) return false;
  if (jid.endsWith('@g.us') && gameAktif.has(jid)) return false;
  const konfigurasi = deps.konfigurasi || aiTerkonfigurasi();
  if (!konfigurasi.gemini && !konfigurasi.openai) return false;
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const jeda = deps.rateLimitMs !== undefined ? deps.rateLimitMs : Math.max(jedaRateLimitMs(), 8000);
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':aiauto', jeda);
    if (!giliran.boleh) return false; // diam lebih baik daripada spam cooldown
  }
  try {
    const hasil = await jawabAI(teks, 'ai', deps);
    const jawaban = String(hasil.teks || '').trim();
    if (!jawaban) return false;
    await sock.sendMessage(jid, { text: '🤖 *AI:* ' + (jawaban.length > 3500 ? jawaban.slice(0, 3500) + '…' : jawaban) }, { quoted: msg }).catch(() => {});
    catatStatistik('ai');
    log('[OPSI 13] Auto-reply AI ke ' + jid + ' (' + hasil.penyediaDipakai + ')');
    return true;
  } catch (e) {
    log('[OPSI 13] Auto-reply gagal (dilewati): ' + String(e.message || e).trim().split('\n')[0].slice(0, 160));
    return false;
  }
}

module.exports = {
  prosesAI, prosesAutoAI, prosesTranskrip, prosesTts, jawabAI, jawabAIGambar,
  panggilGemini, panggilOpenAI, panggilGeminiGambar, panggilOpenAIGambar,
  fetchJsonPost, fetchBufferGet, uraiPerintahAI, uraiOcr, uraiTts, uraiAutoAI, uraiPerintahSuara,
  potongTts, aiTerkonfigurasi, modelAman, TEKS_TANPA_KEY_AI, PROMPT_OCR, PROMPT_VISION_DEFAULT
};
