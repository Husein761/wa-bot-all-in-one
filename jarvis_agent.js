'use strict';
// jarvis_agent.js — otak agen J.A.R.V.I.S yang berjalan di perangkat.
// Dua mesin:
//   1. "native" (selalu ada, offline): perencana intent Bahasa Indonesia ->
//      memilih tool dari jarvis_tools, multi-langkah, tanpa API key.
//   2. "ollama" (opsional, lokal): bila Ollama di 127.0.0.1:11434 hidup,
//      teks bebas yang tidak dikenali perencana native dikirim ke LLM lokal
//      dengan tool-calling (gaya OpenJarvis: lokal dulu, bukan cloud).
// Tanpa Ollama semuanya tetap berfungsi penuh lewat mesin native.
const http = require('http');
const https = require('https');
const {
  daftarTool, ambilTool, jalankanTool, FIELD_BOOLEAN_GRUP, ALIAS_FIELD_GRUP, normalOnOff
} = require('./jarvis_tools');

const UMPAN_BALIK = [
  'Saya J.A.R.V.I.S lokal untuk bot WhatsApp ini. Saya bisa:',
  '• 🔧 Diagnosis & perbaikan instalasi: *diagnosa*, *perbaiki*, *cek_sintaks*, *jalankan_tes*, *pasang_dependensi*',
  '• 👥 Manajemen grup: *daftar_grup*, *info_grup*, *atur_grup* (mis. "aktifkan antilink di grup ini"), *tindakan_grup* (kick/promote/demote)',
  '• 📨 WhatsApp: *kirim_pesan* ("kirim pesan ke 628xxx: halo"), *kirim_spam* ("spam 5x ke 628xxx: tes"), *hentikan_spam*, *broadcast* ("broadcast: info"), *jadwal_broadcast*',
  '• 📄 File & kode: *baca_file*, *cari_kode*, *ganti_kode* (backup + rollback otomatis)',
  '• 🧰 Lainnya: *status_bot*, *statistik*, *backup*, *bersihkan_temp*, wiki/cuaca/hitung/terjemah/waktu/ipinfo/fakta/quote/base64',
  'Ketik *bantuan* untuk daftar tool lengkap, atau *tool key=value* untuk format eksplisit.'
].join('\n');

// ---------- Util parsing ----------

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseKeyValue(teks) {
  const arg = {};
  const re = /([a-zA-Z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let m;
  while ((m = re.exec(String(teks || '')))) {
    arg[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4];
  }
  return arg;
}

function ambilTarget(teks) {
  const jid = /([0-9A-Za-z._-]+@(?:g\.us|s\.whatsapp\.net|lid))/i.exec(teks);
  if (jid) return jid[1];
  const digit = /(?:^|[^\d])(\d{9,15})(?=$|[^\d])/.exec(teks);
  return digit ? digit[1] : '';
}

function ambilPesan(teks, target) {
  const kutip = /["“'‘]([^"”'’]{1,800})["”'’]/.exec(teks);
  if (kutip && kutip[1].trim()) return kutip[1].trim();
  if (target) {
    const idx = teks.indexOf(target);
    if (idx >= 0) {
      const sisa = teks.slice(idx + target.length).replace(/^[\s:,.\-–—]+/, '').trim();
      if (sisa) return sisa.replace(/^["'“”]|["'“”]$/g, '').trim();
    }
  }
  const m = /(?:pesan|isi|berisi|text|teks)\s*[:=]\s*([\s\S]{1,800})$/i.exec(teks);
  return m ? m[1].trim() : '';
}

function ambilJumlah(teks, bawaan) {
  const m = /(\d+)\s*(?:x|kali|times)\b/i.exec(teks);
  if (m) return parseInt(m[1], 10);
  const m2 = /(?:jumlah|sebanyak)\s*[:=]?\s*(\d+)/i.exec(teks);
  if (m2) return parseInt(m2[1], 10);
  return bawaan;
}

function deteksiOnOff(teks) {
  const t = String(teks || '').toLowerCase();
  if (/\b(off|matikan|nonaktif|non-aktif|disable|disabled|mati|jangan)\b/.test(t)) return false;
  if (/\b(on|aktifkan|nyalakan|enable|enabled|hidupkan|aktif)\b/.test(t)) return true;
  return null;
}

const ALIAS_URUT = Object.keys(ALIAS_FIELD_GRUP).sort((a, b) => b.length - a.length);

// Temukan field grup yang disebut + nilainya dari teks bebas.
function ekstrakFieldGrup(teks) {
  let sisa = ' ' + String(teks || '').toLowerCase() + ' ';
  const hasil = [];
  const onOffGlobal = deteksiOnOff(teks);
  for (const alias of ALIAS_URUT) {
    const pola = escapeRegex(alias).replace(/\\?\s+/g, '\\s+').replace(/_/g, '[\\s_]+');
    const re = new RegExp('(^|[^a-z0-9_])' + pola + '([^a-z0-9_]|$)', 'i');
    const m = re.exec(sisa);
    if (!m) continue;
    const field = ALIAS_FIELD_GRUP[alias];
    // Hindari alias pendek menelan kata umum: butuh on/off atau pola nilai khusus.
    let nilai = onOffGlobal;
    const sesudah = sisa.slice(m.index + m[0].length);
    if (field === 'max_warns') {
      const mn = /\s*(?:jadi|=|:)?\s*(\d{1,3})/.exec(sisa.slice(m.index + m[0].length - 1));
      if (!mn) continue;
      nilai = parseInt(mn[1], 10);
    } else if (field === 'expired_date') {
      const md = /\s*(?:jadi|=|:)?\s*(\d{4}-\d{2}-\d{2}|off|permanen)/i.exec(sisa.slice(m.index));
      if (!md) continue;
      nilai = md[1];
    } else if (field === 'badwords') {
      const mb = /[:=]\s*([^\n]+)$/i.exec(sisa.slice(m.index + m[0].length - 1));
      if (mb) nilai = mb[1].trim();
      else if (nilai === null) continue;
    } else if (field === 'welcome_msg' || field === 'leave_msg') {
      const msg = /(?:jadi|=|:)\s*([^\n]+)$/i.exec(sisa.slice(m.index + m[0].length - 1));
      if (msg) nilai = msg[1].trim();
      else if (nilai === null) continue;
    } else if (nilai === null) {
      // Lihat nilai tepat setelah alias: "welcome off", "anti link = on"
      const dekat = /^\s*(?:[:=]\s*)?(on|off|aktif|nonaktif|on|enable|disable)\b/i.exec(sesudah);
      if (dekat) nilai = normalOnOff(dekat[1]);
    }
    if (nilai === null || nilai === undefined) continue;
    if (!hasil.some((h) => h.field === field)) hasil.push({ field, nilai, alias });
    sisa = sisa.slice(0, m.index) + ' ' + sisa.slice(m.index + m[0].length);
  }
  return hasil;
}

function perluFieldGrup(teks) {
  const t = String(teks || '').toLowerCase();
  if (!/\b(on|off|aktif|aktifkan|nyalakan|matikan|enable|disable|nonaktif|set|ubah|jadi)\b/.test(t)) return false;
  return ALIAS_URUT.some((a) => {
    const pola = escapeRegex(a).replace(/\\?\s+/g, '\\s+').replace(/_/g, '[\\s_]+');
    return new RegExp('(^|[^a-z0-9_])' + pola + '([^a-z0-9_]|$)', 'i').test(t);
  });
}

function targetGrupDariTeks(teks) {
  const jid = /([0-9A-Za-z._-]+@g\.us)/i.exec(teks);
  if (jid) return jid[1];
  const kg = /\bgrup\s*=\s*([^\s]+)/i.exec(teks);
  if (kg) return kg[1];
  return '';
}

function balasanKurang(teks) {
  return { langkah: [], balasan: teks };
}

// =====================================================================
// PERENCANA NATIVE: teks bebas -> daftar langkah tool
// =====================================================================
function rencanakan(teksAsli, ctx = {}) {
  const teks = String(teksAsli || '').trim();
  if (!teks) return { langkah: [], balasan: UMPAN_BALIK };
  const t = teks.toLowerCase().replace(/\s+/g, ' ').trim();

  // 0) Panggilan tool eksplisit: "tool key=value ..." atau "tool: ..."
  const kataPertama = t.split(/\s+/)[0].replace(/:$/, '');
  const toolLangsung = ambilTool(kataPertama);
  // "terjemah en halo" harus lewat aturan bahasa alami (kode bahasa opsional),
  // kecuali format eksplisit berisi key=value.
  const adaKeyValue = Object.keys(parseKeyValue(teks.slice(kataPertama.length))).length > 0;
  if (toolLangsung && (kataPertama !== 'terjemah' || adaKeyValue)) {
    const sisaAsli = teks.slice(kataPertama.length).replace(/^[\s:]+/, '');
    const arg = parseKeyValue(sisaAsli);
    if (!Object.keys(arg).length && sisaAsli) {
      // Argumen tunggal alami untuk tool berparameter utama.
      const utama = toolLangsung.parameter && toolLangsung.parameter.find((p) => p.wajib);
      if (utama) {
        if (utama.nama === 'aksi' && ['encode', 'decode'].includes(sisaAsli.toLowerCase())) arg.aksi = sisaAsli.toLowerCase();
        else arg[utama.nama] = sisaAsli.replace(/^["']|["']$/g, '');
      }
    }
    return { langkah: [{ tool: toolLangsung.nama, arg }], ringkas: kataPertama + (sisaAsli ? ': ' + sisaAsli : '') };
  }

  // 1) Bantuan
  if (/^(bantuan|help|tools?|daftar tool|bisa apa( saja)?|fitur( bot)?( apa)?|apa yang bisa( kamu)?( lakukan)?)$/.test(t)) {
    return { langkah: [{ tool: 'bantuan', arg: {} }] };
  }

  // 2) Hentikan spam (sebelum deteksi spam umum)
  if (/\b(stop\s*spam|hentikan\s+(semua\s+)?spam|matikan\s+spam|batal(kan)?\s+spam)\b/.test(t)) {
    return { langkah: [{ tool: 'hentikan_spam', arg: {} }] };
  }

  // 3) Reset panel / semua fitur grup
  if (/\breset\s+(panel|fitur|grup|semua)\b/.test(t)) {
    const pengaturan = {};
    for (const f of FIELD_BOOLEAN_GRUP) {
      if (f.startsWith('anti_') || f.startsWith('kick_') || f === 'auto_approve') pengaturan[f] = false;
    }
    pengaturan.welcome_msg = '';
    pengaturan.leave_msg = '';
    return { langkah: [{ tool: 'atur_grup', arg: { grup: targetGrupDariTeks(teks), pengaturan } }] };
  }
  if (/\b(nyalakan|aktifkan|matikan|nonaktifkan)\s+semua\s+(anti|fitur|panel)\b/.test(t)) {
    const on = deteksiOnOff(t) !== false;
    const pengaturan = {};
    for (const f of FIELD_BOOLEAN_GRUP) {
      if (f.startsWith('anti_') || f.startsWith('kick_')) pengaturan[f] = on;
    }
    return { langkah: [{ tool: 'atur_grup', arg: { grup: targetGrupDariTeks(teks), pengaturan } }] };
  }

  // 4) Pengaturan grup (field + on/off atau nilai khusus)
  if (perluFieldGrup(t) && !/\b(broadcast|kirim pesan|kirim ke|spam \d|spam ke)\b/.test(t)) {
    const fields = ekstrakFieldGrup(teks);
    if (fields.length) {
      const grup = targetGrupDariTeks(teks);
      const langkah = fields.map((f) => ({ tool: 'atur_grup', arg: { grup, field: f.field, nilai: String(f.nilai) } }));
      return { langkah, ringkas: 'Ubah ' + fields.map((f) => f.field + '=' + f.nilai).join(', ') };
    }
  }

  // 5) Perbaiki (bisa multi-langkah)
  if (/\b(perbaiki|fix|betulkan|repair|beresin|atasi)\b/.test(t)) {
    const langkah = [];
    if (/\b(instal|install|dependensi|npm)\b/.test(t)) langkah.push({ tool: 'pasang_dependensi', arg: {} });
    else langkah.push({ tool: 'perbaiki', arg: { instal: /\binstal|install\b/.test(t) ? 'true' : 'false' } });
    if (/\b(cek\s+sintaks|syntax|node --check)\b/.test(t)) langkah.push({ tool: 'cek_sintaks', arg: {} });
    if (/\b(tes|test|unit)\b/.test(t)) langkah.push({ tool: 'jalankan_tes', arg: {} });
    return { langkah };
  }

  // 6) Cek sintaks / tes / pasang dependensi
  if (/\b(cek|periksa)\s+(sintaks|syntax|kode)\b|node --check|npm run check/.test(t)) {
    return { langkah: [{ tool: 'cek_sintaks', arg: {} }] };
  }
  if (/\b(jalankan|run)\s+(tes|test|unit)\b|npm test/.test(t)) {
    return { langkah: [{ tool: 'jalankan_tes', arg: {} }] };
  }
  if (/\b(pasang|install|install ulang)\s+(dependensi|deps|npm|modul)\b|npm install/.test(t)) {
    return { langkah: [{ tool: 'pasang_dependensi', arg: {} }] };
  }

  // 7) Info sistem & diagnosa instalasi
  if (/\b(sysinfo|info sistem|kondisi sistem|spesifikasi perangkat)\b/.test(t)) {
    return { langkah: [{ tool: 'sysinfo', arg: {} }] };
  }
  if (/^ip\s+publik\b|\balamat\s+ip\s+publik\b/.test(t)) {
    return { langkah: [{ tool: 'ip_publik', arg: {} }] };
  }
  if (!/^(cari|grep)\b/.test(t) && /\b(diagnos(a|is|e)|dokter|doctor|cek\s+(instalasi|sistem|kondisi|kesehatan)|periksa\s+(instalasi|sistem)|kenapa\s+(bot\s+)?(error|gagal)|bot\s+(tidak|gak|nggak)\s+(bisa\s+)?(jalan|start|nyala)|bantu\s+(instalasi|pasang)|cara\s+(instal|pasang))\b/.test(t)) {
    return { langkah: [{ tool: 'diagnosa', arg: {} }] };
  }

  // 8) Daftar / info / tindakan grup
  if (/\b(daftar|list|lihat|semua|cari)\s+grup\b|\bgrup\s+apa\s+saja\b/.test(t)) {
    return { langkah: [{ tool: 'daftar_grup', arg: {} }] };
  }
  if (/\b(info|pengaturan|setting|config|panel)\s+(grup|bot)?\b|\bpanel\b/.test(t)) {
    const grup = targetGrupDariTeks(teks);
    return { langkah: [{ tool: 'info_grup', arg: { grup } }] };
  }
  if (/\b(kick|tendang|keluarkan)\b/.test(t)) {
    const target = ambilTarget(teks);
    if (!target) return balasanKurang('Siapa yang mau dikeluarkan? Contoh: "kick 628123456789 dari grup" (JID grup opsional: @g.us).');
    return { langkah: [{ tool: 'tindakan_grup', arg: { grup: targetGrupDariTeks(teks), aksi: 'kick', target } }] };
  }
  if (/\b(promote|jadikan admin)\b/.test(t)) {
    const target = ambilTarget(teks);
    if (!target) return balasanKurang('Siapa yang mau dijadikan admin? Contoh: "promote 628123456789".');
    return { langkah: [{ tool: 'tindakan_grup', arg: { grup: targetGrupDariTeks(teks), aksi: 'promote', target } }] };
  }
  if (/\b(demote|turunkan admin)\b/.test(t)) {
    const target = ambilTarget(teks);
    if (!target) return balasanKurang('Siapa yang mau diturunkan dari admin? Contoh: "demote 628123456789".');
    return { langkah: [{ tool: 'tindakan_grup', arg: { grup: targetGrupDariTeks(teks), aksi: 'demote', target } }] };
  }

  // 9) Broadcast
  if (/\b(broadcast|bcgc)\b|sebarkan?\s+(pesan\s+)?ke\s+semua\s+grup/.test(t)) {
    let pesan = ambilPesan(teks, '');
    if (!pesan) pesan = teks.replace(/^.*?\b(broadcast|bcgc)\b\s*[:\-]?\s*/i, '').trim();
    if (!pesan || /^broadcast$/i.test(pesan)) return balasanKurang('Broadcast butuh isi pesan. Contoh: "broadcast: Info penting untuk semua grup" atau "broadcast: \\"Isi pesan\\"".');
    return { langkah: [{ tool: 'broadcast', arg: { pesan } }] };
  }

  // 10) Jadwal broadcast
  if (/\bjadwal\b/.test(t)) {
    if (/\b(hapus|delete|remove)\b/.test(t)) {
      const id = /\b(?:id\s*)?#?(\d+)\b/.exec(t);
      return { langkah: [{ tool: 'jadwal_broadcast', arg: { aksi: 'hapus', id: id ? id[1] : '' } }] };
    }
    const jam = /\b(\d{1,2}:\d{2})\b/.exec(t);
    if (jam) {
      const setelah = teks.slice(teks.indexOf(jam[1]) + jam[1].length).replace(/^[\s:,\-–—]+/, '').trim();
      return { langkah: [{ tool: 'jadwal_broadcast', arg: { aksi: 'tambah', jam: jam[1], pesan: setelah } }] };
    }
    return { langkah: [{ tool: 'jadwal_broadcast', arg: { aksi: 'daftar' } }] };
  }

  // 11) Spam
  if (/\bspam\b/.test(t)) {
    const target = ambilTarget(teks);
    if (!target) return balasanKurang('Target spam belum disebut. Contoh: "spam 5x ke 628123456789: halo".');
    const pesan = ambilPesan(teks, target);
    if (!pesan) return balasanKurang('Isi pesan spam belum disebut. Contoh: "spam 5x ke 628123456789: halo".');
    const jumlah = ambilJumlah(t, 5);
    return { langkah: [{ tool: 'kirim_spam', arg: { target, pesan, jumlah } }] };
  }

  // 12) Kirim pesan
  if (/\b(kirim|send)\b/.test(t) && !/\b(file|kode|pesan ke grup ini)\b/.test(t)) {
    let target = ambilTarget(teks);
    if (!target && /\b(grup ini|ke sini|di sini)\b/.test(t) && ctx.jid) target = ctx.jid;
    if (!target) return balasanKurang('Target belum disebut. Contoh: "kirim pesan ke 628123456789: halo" atau "kirim pesan ke 123456@g.us: halo".');
    const pesan = ambilPesan(teks, target);
    if (!pesan) return balasanKurang('Isi pesan belum disebut. Contoh: "kirim pesan ke 628123456789: halo".');
    const jumlah = ambilJumlah(t, 1);
    return { langkah: [{ tool: 'kirim_pesan', arg: { target, pesan, jumlah } }] };
  }

  // 13) Backup & bersih-bersih
  if (/\bbackup\b/.test(t)) return { langkah: [{ tool: 'backup', arg: {} }] };
  if (/\b(bersihkan|hapus)\s+(folder\s+)?(temp|cache|file sementara)\b/.test(t)) {
    const hari = /(\d+)\s*hari/.exec(t);
    return { langkah: [{ tool: 'bersihkan_temp', arg: { hari: hari ? hari[1] : 1 } }] };
  }

  // 14) File & kode
  if (/\b(ganti|ubah)\b/.test(t) && /\.(json|ya?ml|js|md|txt|css|html|env)\b/i.test(t) && /\b(jadi|dengan|->|menjadi)\b/.test(t)) {
    const file = /([\w./-]+\.(?:json|ya?ml|js|md|txt|css|html)|(?:^|\s)\.env\b)/i.exec(teks);
    const kutip = [...teks.matchAll(/["“'‘]([^"”'’]+)["”'’]/g)].map((m) => m[1]);
    if (file && kutip.length >= 2) {
      return { langkah: [{ tool: 'ganti_kode', arg: { file: file[1].trim(), cari: kutip[0], ganti: kutip[1], semua: /\bsemua\b/.test(t) ? 'true' : 'false' } }] };
    }
  }
  if (/\b(baca|lihat|tampilkan|open)\s+(isi\s+)?(file\s+)?/.test(t)) {
    const file = /([\w./-]+\.(?:json|ya?ml|js|md|txt|css|html)|(?:^|\s)\.env\b)/i.exec(teks);
    if (file) return { langkah: [{ tool: 'baca_file', arg: { file: file[1].trim() } }] };
  }
  if (/^(cari|grep)\b/.test(t)) {
    let pola = teks.replace(/^(cari|grep)\s+/i, '').replace(/^(kode|fungsi|teks)\s+/i, '').trim();
    const kutip = /^["'“](.+?)["'”]$/.exec(pola);
    if (kutip) pola = kutip[1];
    const diFile = /\s+di\s+(?:file\s+)?([\w./-]+\.(?:json|ya?ml|js|md|txt))\b/i.exec(pola);
    if (diFile) pola = pola.replace(diFile[0], '').trim();
    else pola = pola.replace(/\s+di\s+(?:kode|proyek|semua file|source)\b.*$/i, '').trim();
    if (pola) return { langkah: [{ tool: 'cari_kode', arg: { pola } }] };
  }

  // 15) Status & statistik
  if (/\b(status( bot)?|uptime|kondisi bot|kesehatan bot|spam aktif)\b/.test(t)) {
    return { langkah: [{ tool: 'status_bot', arg: {} }] };
  }
  if (/\bstatistik\b/.test(t)) return { langkah: [{ tool: 'statistik', arg: {} }] };

  // 16) Pengetahuan umum
  let m;
  if ((m = /^wiki(?:pedia)?\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'wiki', arg: { query: m[1].trim() } }] };
  if ((m = /^cuaca\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'cuaca', arg: { kota: m[1].trim() } }] };
  if ((m = /^(?:hitung|kalkulator|calc)\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'hitung', arg: { ekspresi: m[1].trim() } }] };
  if (/^(waktu( sekarang)?|jam berapa( sekarang)?|time)$/i.test(t)) return { langkah: [{ tool: 'waktu', arg: {} }] };
  if ((m = /^(?:terjemah(?:kan)?|tr)\s+(?:ke\s+)?([a-z]{2})\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'terjemah', arg: { ke: m[1].toLowerCase(), teks: m[2].trim() } }] };
  if ((m = /^(?:terjemah(?:kan)?|translate)\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'terjemah', arg: { teks: m[1].trim() } }] };
  if ((m = /^ip(?:\s*info)?\s*(.*)$/i.exec(teks)) && /^ip(info)?\b/i.test(t)) return { langkah: [{ tool: 'ipinfo', arg: { target: m[1].trim() } }] };
  if (/^(fakta|fact)( acak)?$/i.test(t)) return { langkah: [{ tool: 'fakta', arg: {} }] };
  if (/^(quote|kutipan)( hari ini| acak)?$/i.test(t)) return { langkah: [{ tool: 'quote', arg: {} }] };
  if (/^(joke|lelucon|lawak)( acak)?$/i.test(t)) return { langkah: [{ tool: 'joke', arg: {} }] };
  if ((m = /^(?:buat\s+)?qr\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'qr', arg: { teks: m[1].trim() } }] };
  if ((m = /^(?:konversi|convert)\s+(.+)$/i.exec(teks))) return { langkah: [{ tool: 'konversi', arg: { input: m[1].trim() } }] };
  if ((m = /^(unbase64|decode64|base64)\s+(.+)$/i.exec(teks))) {
    const aksi = /^base64/i.test(m[1]) ? 'encode' : 'decode';
    return { langkah: [{ tool: 'base64', arg: { aksi, teks: m[2].trim() } }] };
  }

  return { langkah: [], balasan: UMPAN_BALIK, tidakDikenal: true };
}

// =====================================================================
// EKSEKUSI RENCANA
// =====================================================================
function deskripsiLangkah(langkah) {
  return langkah.map((l, i) => (i + 1) + '. ' + l.tool + ' ' + JSON.stringify(l.arg || {})).join('\n');
}

// Jalankan daftar langkah. Bila ada langkah berisiko yang butuh konfirmasi,
// ctx.konfirmasi(deskripsi) dipanggil sekali untuk semuanya. Nilai balik
// konfirmasi: true = lanjut, false = batal, 'tunda' = ditunda (kanal WA
// menyimpan langkah dan menunggu balasan YA).
async function jalankanRencana(rencana, ctx = {}, opsi = {}) {
  const langkah = Array.isArray(rencana && rencana.langkah) ? rencana.langkah : [];
  if (!langkah.length) {
    return { ok: true, teks: (rencana && rencana.balasan) || UMPAN_BALIK, langkah: [] };
  }

  const adaKonfirmasi = langkah.some((l) => {
    const tool = ambilTool(l.tool);
    if (!tool) return false;
    return tool.konfirmasi !== undefined ? Boolean(tool.konfirmasi) : (tool.risiko !== 'baca');
  });
  if (adaKonfirmasi && !opsi.dikonfirmasi) {
    const konfirmasi = typeof ctx.konfirmasi === 'function' ? await ctx.konfirmasi(deskripsiLangkah(langkah)) : false;
    if (konfirmasi === 'tunda') {
      return {
        ok: false, tertunda: true, langkah,
        teks: '⏸️ Aksi ini butuh konfirmasi:\n' + deskripsiLangkah(langkah) + '\n\nBalas *YA* untuk melanjutkan atau *BATAL* untuk membatalkan (berlaku 2 menit).'
      };
    }
    if (konfirmasi !== true) return { ok: false, batal: true, teks: '⏹️ Dibatalkan oleh pengguna.' };
  }

  const keluaran = [];
  const hasilLangkah = [];
  let semuaOk = true;
  for (const l of langkah) {
    const hasil = await jalankanTool(l.tool, l.arg || {}, Object.assign({}, ctx, { dikonfirmasi: true }));
    hasilLangkah.push({ tool: l.tool, hasil });
    if (keluaran.length && hasil.teks) keluaran.push('———');
    if (hasil.teks) keluaran.push(hasil.teks);
    if (!hasil.ok) semuaOk = false;
    if (hasil.batal || hasil.tertunda) break;
  }
  return { ok: semuaOk, teks: keluaran.join('\n') || '(tidak ada keluaran)', langkah: hasilLangkah };
}

function prosesAgen(teks, ctx = {}, opsi = {}) {
  const rencana = rencanakan(teks, ctx);
  return jalankanRencana(rencana, ctx, opsi);
}

// =====================================================================
// MESIN OLLAMA OPSIONAL (lokal, tanpa cloud)
// =====================================================================
const stateOllama = { cek: 0, tersedia: false };

function urlOllama() {
  return String(process.env.JARVIS_OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
}
function modelOllama() {
  return String(process.env.JARVIS_OLLAMA_MODEL || 'llama3.1').trim() || 'llama3.1';
}

function httpJson(method, url, body, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { return reject(e); }
    const lib = u.protocol === 'https:' ? https : http;
    const payload = body ? JSON.stringify(body) : null;
    const req = lib.request(u, {
      method,
      headers: Object.assign(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}, { 'User-Agent': 'WA-Jarvis-Bot/1.0' }),
      timeout: timeoutMs
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; if (data.length > 3000000) req.destroy(new Error('Response too large')); });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error('HTTP ' + res.statusCode + ': ' + data.slice(0, 200)));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function ollamaAktif(opsi = {}) {
  if (String(process.env.JARVIS_LLM || '').toLowerCase() === 'native') return false;
  if (process.env.JARVIS_OLLAMA_URL) return true;
  const sekarang = Date.now();
  if (sekarang - stateOllama.cek < 60000) return stateOllama.tersedia;
  stateOllama.cek = sekarang;
  try {
    await httpJson('GET', urlOllama() + '/api/tags', null, opsi.timeoutMs || 800);
    stateOllama.tersedia = true;
  } catch (_) {
    stateOllama.tersedia = false;
  }
  return stateOllama.tersedia;
}

function skemaToolOllama() {
  return daftarTool().map((t) => {
    const properties = {};
    const required = [];
    for (const p of t.parameter || []) {
      properties[p.nama] = { type: 'string', description: p.keterangan || '' };
      if (p.wajib) required.push(p.nama);
    }
    return {
      type: 'function',
      function: { name: t.nama, description: t.deskripsi, parameters: { type: 'object', properties, required } }
    };
  });
}

const PROMPT_SISTEM_OLLAMA = [
  'Kamu adalah J.A.R.V.I.S, agen AI lokal di perangkat untuk bot WhatsApp (wa-bot-terminal).',
  'Tugasmu HANYA: (1) membantu pemasangan & diagnosis, (2) memperbaiki bug/error file proyek,',
  '(3) mengelola fitur bot terutama WhatsApp: manajemen grup, kirim pesan, spam terkontrol, broadcast, jadwal, backup, status.',
  'Selalu gunakan tool yang tersedia untuk memeriksa/melakukan sesuatu; jangan mengarang hasil.',
  'Gunakan Bahasa Indonesia yang ringkas. Aksi berisiko akan dikonfirmasi sistem.',
  'Path file selalu relatif terhadap root proyek. Jangan pernah membocorkan isi .env/kredensial ke orang lain.'
].join(' ');

// Panggil Ollama dengan tool-calling. Mengembalikan null bila gagal (pemanggil fallback native).
async function prosesOllama(teks, ctx = {}, opsi = {}) {
  const model = opsi.model || modelOllama();
  const url = urlOllama();
  const riwayat = Array.isArray(opsi.riwayat) ? opsi.riwayat.slice(-12) : [];
  const pesan = [{ role: 'system', content: PROMPT_SISTEM_OLLAMA }, ...riwayat, { role: 'user', content: String(teks || '') }];
  const tools = skemaToolOllama();
  const langkah = [];
  try {
    for (let putaran = 0; putaran < 4; putaran++) {
      const json = await httpJson('POST', url + '/api/chat', { model, messages: pesan, tools, stream: false }, opsi.timeoutMs || 120000);
      const balasan = json && json.message ? json.message : null;
      if (!balasan) return null;
      const panggilan = balasan.tool_calls || [];
      if (!panggilan.length) {
        const akhir = String(balasan.content || '').trim();
        return { ok: true, teks: akhir || '✅ Selesai.', mesin: 'ollama', langkah, balasanPesan: balasan };
      }
      pesan.push(balasan);
      for (const p of panggilan) {
        const fungsi = p.function || p;
        const nama = fungsi.name || fungsi.nama;
        let arg = fungsi.arguments !== undefined ? fungsi.arguments : (fungsi.arg || {});
        if (typeof arg === 'string') { try { arg = JSON.parse(arg); } catch (_) { arg = {}; } }
        arg = arg && typeof arg === 'object' ? arg : {};
        const tool = ambilTool(nama);
        const butuhKonfirmasi = tool && (tool.konfirmasi !== undefined ? Boolean(tool.konfirmasi) : tool.risiko !== 'baca');
        if (butuhKonfirmasi) {
          const setuju = typeof ctx.konfirmasi === 'function' ? await ctx.konfirmasi(nama + ' ' + JSON.stringify(arg).slice(0, 300)) : false;
          if (setuju !== true) {
            if (setuju === 'tunda') {
              return { ok: false, tertunda: true, teks: '⏸️ Aksi ' + nama + ' butuh konfirmasi. Balas *YA* untuk lanjut atau *BATAL*.', langkah: [{ tool: nama, arg }], mesin: 'ollama' };
            }
            pesan.push({ role: 'tool', tool_name: nama, content: 'Dibatalkan oleh pengguna.' });
            continue;
          }
        }
        const hasil = await jalankanTool(nama, arg, Object.assign({}, ctx, { dikonfirmasi: true }));
        langkah.push({ tool: nama, arg, hasil });
        pesan.push({ role: 'tool', tool_name: nama, content: String(hasil.teks || '').slice(0, 6000) });
      }
    }
    return { ok: true, teks: '⚠️ Agen mencapai batas putaran tool. Coba perjelas permintaan.', mesin: 'ollama', langkah };
  } catch (e) {
    if (opsi.log) opsi.log('[JARVIS] Ollama gagal (' + e.message + '), pakai mesin native.');
    return null;
  }
}

// Titik masuk utama: native dulu (deterministik); bila tidak dikenali dan
// Ollama lokal tersedia, serahkan ke LLM lokal dengan tool-calling.
async function prosesAgenCerdas(teks, ctx = {}, opsi = {}) {
  const paksaOllama = opsi.mesin === 'ollama' || opsi.paksaOllama === true;
  if (!paksaOllama) {
    const rencana = rencanakan(teks, ctx);
    if (!rencana.tidakDikenal) return jalankanRencana(rencana, ctx, opsi);
    if (await ollamaAktif(opsi)) {
      const r = await prosesOllama(teks, ctx, opsi);
      if (r) return r;
    }
    return jalankanRencana(rencana, ctx, opsi);
  }
  const r = await prosesOllama(teks, ctx, opsi);
  if (r) return r;
  return { ok: false, teks: '❌ Ollama tidak bisa dihubungi di ' + urlOllama() + '. Pastikan `ollama serve` berjalan dan model tersedia (JARVIS_OLLAMA_MODEL). Mesin native tetap bisa dipakai tanpa Ollama.' };
}

module.exports = {
  rencanakan, jalankanRencana, prosesAgen, prosesAgenCerdas,
  prosesOllama, ollamaAktif, urlOllama, modelOllama,
  parseKeyValue, UMPAN_BALIK
};
