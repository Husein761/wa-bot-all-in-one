// Opsi 12: Media Downloader Sosial Media (!tt / !ig / !yt) via binary
// eksternal `yt-dlp` — sama pola opsionalnya dengan whisper di opsi 10:
// bila yt-dlp tidak terinstall, bot membalas cara installnya dan fitur lain
// tetap berjalan normal (tidak ada dependensi npm baru).
// Binary bisa diganti lewat env YTDLP_PATH.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { teksPesan } = require('./opsi2_stiker');
const { idUnik, cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium } = require('./util');

function binaryYtDlp() { return process.env.YTDLP_PATH || 'yt-dlp'; }

let ytDlpOk = null;
async function cekYtDlp() {
  if (ytDlpOk) return true;
  ytDlpOk = await new Promise((res) => execFile(binaryYtDlp(), ['--version'], { timeout: 15000, maxBuffer: 256 * 1024 }, (e) => res(!e)));
  return ytDlpOk;
}

// Maks ukuran unduhan (byte). Default 50 MB, diganti lewat DOWNLOADER_MAKS_MB.
function maksUnduhanByte() {
  const mb = parseInt(process.env.DOWNLOADER_MAKS_MB || '50', 10);
  const aman = Number.isFinite(mb) && mb > 0 ? Math.min(mb, 200) : 50;
  return aman * 1024 * 1024;
}

const PERINTAH_DOWNLOADER = {
  tt: { jenis: 'tiktok', format: 'video' },
  tiktok: { jenis: 'tiktok', format: 'video' },
  ig: { jenis: 'instagram', format: 'video' },
  instagram: { jenis: 'instagram', format: 'video' },
  yt: { jenis: 'youtube', format: 'video' },
  youtube: { jenis: 'youtube', format: 'video' },
  ytmp4: { jenis: 'youtube', format: 'video' },
  ytmp3: { jenis: 'youtube', format: 'audio' },
  mp3: { jenis: 'youtube', format: 'audio' }
};

const HOST_PER_JENIS = {
  tiktok: ['tiktok.com'],
  instagram: ['instagram.com'],
  youtube: ['youtube.com', 'youtu.be']
};

function hostCocok(hostname, jenis) {
  const h = String(hostname || '').toLowerCase();
  return (HOST_PER_JENIS[jenis] || []).some((d) => h === d || h.endsWith('.' + d));
}

function labelJenis(jenis) {
  return jenis === 'tiktok' ? 'TikTok' : jenis === 'instagram' ? 'Instagram Reels' : 'YouTube';
}

// Urai "!tt <url>" / "!ig <url>" / "!yt <url>" / "!ytmp3 <url>" dsb.
// Mengembalikan null bila bukan perintah downloader. URL diambil dari token
// pertama yang berawalan http(s):// — bila tidak ada, url = '' (handler
// membalas format pemakaian, bukan diam saja).
function uraiPerintahDownloader(teks) {
  const m = /^[!.](tt|tiktok|ig|instagram|yt|youtube|ytmp4|ytmp3|mp3)(?=\s|$)/i.exec(String(teks || '').trim());
  if (!m) return null;
  const perintah = m[1].toLowerCase();
  const sisa = String(teks || '').trim().slice(m[0].length).trim();
  const tokenUrl = sisa.split(/\s+/).find((t) => /^https?:\/\//i.test(t)) || '';
  const info = PERINTAH_DOWNLOADER[perintah];
  return { perintah, jenis: info.jenis, format: info.format, url: tokenUrl };
}

// Validasi URL terhadap platform perintahnya (hostname harus domain platform
// tsb — cegah perintah !tt dipakai mengunduh URL sembarang lewat yt-dlp).
function urlDownloaderValid(url, jenis) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return hostCocok(u.hostname, jenis);
  } catch (_) {
    return false;
  }
}

// Unduh satu URL dengan yt-dlp ke folder keluar. Mengembalikan
// { filePath, judul } — judul diambil dari nama berkas hasil unduhan.
async function unduhDenganYtDlp({ url, format, dirKeluar, maksByte, binary }) {
  fs.mkdirSync(dirKeluar, { recursive: true });
  const id = idUnik();
  const template = path.join(dirKeluar, id + '_%(title).150s.%(ext)s');
  const args = format === 'audio'
    ? ['-x', '--audio-format', 'mp3', '--audio-quality', '0', '--no-playlist', '--restrict-filenames', '-o', template, url]
    : ['-f', 'bv*[height<=720]+ba/b[height<=720]/b', '--merge-output-format', 'mp4', '--no-playlist', '--restrict-filenames', '-o', template, url];
  if (maksByte) args.splice(args.length - 1, 0, '--max-filesize', String(maksByte));
  await new Promise((res, rej) => execFile(binary || binaryYtDlp(), args, { timeout: 180000, maxBuffer: 4 * 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; return rej(e); }
    return res();
  }));
  const berkas = fs.readdirSync(dirKeluar).filter((f) => f.startsWith(id + '_'));
  if (!berkas.length) throw new Error('yt-dlp selesai tanpa menghasilkan berkas');
  berkas.sort((a, b) => fs.statSync(path.join(dirKeluar, b)).size - fs.statSync(path.join(dirKeluar, a)).size);
  const filePath = path.join(dirKeluar, berkas[0]);
  const judul = berkas[0].slice(id.length + 1).replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  return { filePath, judul };
}

const TEKS_BANTUAN_DOWNLOADER = '📥 *Media Downloader*\n• *!tt <link TikTok>* — unduh video TikTok\n• *!ig <link Instagram>* — unduh Reels/video Instagram\n• *!yt <link YouTube>* — unduh video (maks 720p, MP4)\n• *!ytmp3 <link YouTube>* — unduh audio MP3\nContoh: !tt https://www.tiktok.com/@user/video/123…';

const TEKS_TANPA_YTDLP = '❌ yt-dlp belum terinstall di server — downloader butuh binary itu.\nInstall: *pip install yt-dlp* / *sudo apt install -y yt-dlp* / unduh binary resmi dari https://github.com/yt-dlp/yt-dlp/releases, lalu restart bot.\nAtau set env YTDLP_PATH ke binary-mu.';

async function prosesDownloader(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = teksPesan(mc);
  const cmd = uraiPerintahDownloader(teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});

  if (!cmd.url) { await balas('Format: *' + '!' + cmd.perintah + ' <link ' + labelJenis(cmd.jenis) + '>*\nContoh: !' + cmd.perintah + ' https://…\n\n' + TEKS_BANTUAN_DOWNLOADER); return true; }
  if (!urlDownloaderValid(cmd.url, cmd.jenis)) {
    await balas('❌ Link itu bukan link ' + labelJenis(cmd.jenis) + ' yang valid. Periksa kembali URL-nya ya.\n' + TEKS_BANTUAN_DOWNLOADER);
    return true;
  }
  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':downloader', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const cek = deps.cekYtDlp || cekYtDlp;
  if (!(await cek())) { await balas(TEKS_TANPA_YTDLP); return true; }

  const dirKeluar = path.join(__dirname, 'temp', 'dl_' + idUnik());
  const maksByte = maksUnduhanByte();
  try {
    await balas('⏳ Mengunduh dari ' + labelJenis(cmd.jenis) + '… (' + (cmd.format === 'audio' ? 'audio MP3' : 'video MP4') + ', maks ' + Math.round(maksByte / 1048576) + ' MB)');
    const unduh = deps.unduhFile || unduhDenganYtDlp;
    const hasil = await unduh({ url: cmd.url, format: cmd.format, dirKeluar, maksByte });
    const buf = fs.readFileSync(hasil.filePath);
    if (!buf.length) throw new Error('berkas hasil unduhan kosong');
    if (buf.length > maksByte) { await balas('❌ Hasil unduhan terlalu besar (' + Math.round(buf.length / 1048576) + ' MB, maks ' + Math.round(maksByte / 1048576) + ' MB).'); return true; }
    const namaBerkas = path.basename(hasil.filePath);
    if (cmd.format === 'audio') {
      await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mpeg', fileName: namaBerkas }, { quoted: msg });
    } else {
      await sock.sendMessage(jid, { video: buf, mimetype: 'video/mp4', fileName: namaBerkas, caption: '📥 ' + labelJenis(cmd.jenis) + (hasil.judul ? ': ' + hasil.judul.slice(0, 120) : '') }, { quoted: msg });
    }
    catatStatistik('downloader');
    log('[OPSI 12] Downloader ' + cmd.jenis + '/' + cmd.format + ' terkirim ke ' + jid + ' (' + Math.round(buf.length / 1024) + ' KB)');
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 12] Gagal downloader: ' + detail);
    await balas('❌ Gagal mengunduh dari ' + labelJenis(cmd.jenis) + '. Link mungkin privat/sudah dihapus/format tidak didukung.\n' + detail.slice(0, 180));
    return true;
  } finally {
    try { fs.rmSync(dirKeluar, { recursive: true, force: true }); } catch (_) {}
  }
}

module.exports = { prosesDownloader, uraiPerintahDownloader, urlDownloaderValid, cekYtDlp, unduhDenganYtDlp, maksUnduhanByte, binaryYtDlp, TEKS_BANTUAN_DOWNLOADER };
