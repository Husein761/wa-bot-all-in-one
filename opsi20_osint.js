// Opsi 20: OSINT Username/Email Scanner — integrasi tool eksternal Python
// `user-scanner` (kaifcodec/user-scanner, MIT) sebagai binary opsional,
// pola yang sama dengan whisper/yt-dlp/adb di repo ini:
//   - Deteksi: binary `user-scanner` di PATH (atau env USER_SCANNER_PATH),
//     fallback `python3 -m user_scanner`.
//   - Scan dijalankan sebagai proses anak (args array, tanpa shell) dengan
//     output JSON ke berkas temp, lalu diringkas untuk terminal/WA.
//   - Modul yang bisa mengirim notifikasi/email ke akun ("loud") dilewati
//     tool secara default (tanpa --allow-loud), dan scan WA memakai
//     --no-nsfw secara default. Gunakan hanya untuk data publik & tujuan sah.
// Install: pip install user-scanner   (butuh Python 3.10+)
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { cobaAmbilGiliran, kunciPenggunaDariPesan, pesanCooldown, catatStatistik, punyaAksesPremium, idUnik, ambilHttp } = require('./util');
const { teksPesan } = require('./opsi2_stiker');

function binaryUserScanner() { return process.env.USER_SCANNER_PATH || 'user-scanner'; }

let cacheDeteksi = null;
async function cekUserScanner(deps = {}) {
  if (cacheDeteksi && !deps.lewatiCache) return cacheDeteksi;
  const coba = (file, args) => new Promise((res) => execFile(file, args, { timeout: 15000, maxBuffer: 256 * 1024 }, (e) => res(!e)));
  const bin = deps.binary || binaryUserScanner();
  if (await coba(bin, ['--help'])) {
    cacheDeteksi = { ada: true, cara: 'binary', perintah: [bin], versi: null };
    return cacheDeteksi;
  }
  const python = deps.python || 'python3';
  if (await coba(python, ['-m', 'user_scanner', '--help'])) {
    cacheDeteksi = { ada: true, cara: 'python-module', perintah: [python, '-m', 'user_scanner'], versi: null };
    return cacheDeteksi;
  }
  // Hasil negatif TIDAK di-cache (pola sama dengan cekFFmpeg/cekYtDlp di opsi
  // lain): dulu {ada:false} dikunci selamanya, jadi `pip install user-scanner`
  // selagi bot jalan tidak pernah terdeteksi dari chat WA sampai bot restart.
  return { ada: false, cara: null, perintah: null, versi: null };
}

function timeoutScanMs() {
  const dtk = parseInt(process.env.OSINT_TIMEOUT_DETIK || '600', 10);
  const aman = Number.isFinite(dtk) && dtk > 0 ? Math.min(dtk, 1800) : 600;
  return aman * 1000;
}

// username: huruf/angka/._- (2-64 karakter, @ di depan dibuang pemanggil)
function validasiUsername(v) {
  const t = String(v || '').trim().replace(/^@/, '');
  return /^[A-Za-z0-9._-]{2,64}$/.test(t) ? t : null;
}
function validasiEmail(v) {
  const t = String(v || '').trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(t) && t.length <= 254 ? t : null;
}

// .osint <username> | .osint email <alamat> | .osintemail <alamat> | .cekuser <username>
// `sisa` = teks setelah target pertama (dipakai mem-parsing kategori secara
// posisional — dulu prosesOsint mencari target dengan indexOf dari awal teks
// sehingga username yang sama dengan kata perintah salah potong).
function uraiPerintahOsint(teks) {
  const t = String(teks || '').trim();
  const pecahTarget = (s) => {
    const token = String(s || '').trim().split(/\s+/).filter(Boolean);
    return { target: token[0] || '', sisa: token.slice(1).join(' ') };
  };
  let m = /^[!.](osintemail|emailosint)(?=\s|$)/i.exec(t);
  if (m) { const p = pecahTarget(t.slice(m[0].length)); return { jenis: 'email', target: p.target, sisa: p.sisa }; }
  m = /^[!.](osint|cekuser|cekusername)(?=\s|$)/i.exec(t);
  if (!m) return null;
  let sisa = t.slice(m[0].length).trim();
  if (/^email\s+/i.test(sisa)) { const p = pecahTarget(sisa.replace(/^email\s+/i, '')); return { jenis: 'email', target: p.target, sisa: p.sisa }; }
  const p = pecahTarget(sisa);
  return { jenis: 'username', target: p.target, sisa: p.sisa };
}

function statusPositif(status) {
  return ['found', 'registered'].includes(String(status || '').toLowerCase());
}

// Ringkas hasil JSON user-scanner menjadi teks terminal/WA.
function formatHasilOsint(hasil, target, opsi = {}) {
  const semua = Array.isArray(hasil) ? hasil : [];
  const positif = semua.filter((r) => statusPositif(r.status));
  const error = semua.filter((r) => String(r.status || '').toLowerCase() === 'error');
  const maksBaris = opsi.maksBaris || 40;
  const baris = positif.slice(0, maksBaris).map((r) => {
    const extra = r.extra && typeof r.extra === 'object' ? r.extra : {};
    const nama = extra.name || extra.fullname || extra.display_name || '';
    const pengikut = extra.followers || extra.follower_count || extra.subscribers || '';
    const rincian = [nama, pengikut ? String(pengikut) + ' pengikut/subscriber' : ''].filter(Boolean).join(' • ');
    return '• *' + (r.site_name || '?') + '* (' + (r.category || '?') + ')' + (r.url ? ' — ' + r.url : '') + (rincian ? '\n   ' + rincian : '');
  });
  const sisa = positif.length - baris.length;
  return [
    '🔎 *OSINT: ' + target + '*',
    'Ditemukan/didaftar di *' + positif.length + ' platform* dari ' + semua.length + ' yang diperiksa' + (error.length ? ' (' + error.length + ' error/terlewat)' : '') + ':',
    '',
    ...(baris.length ? baris : ['(tidak ada yang ditemukan pada scan ini)']),
    ...(sisa > 0 ? ['…dan ' + sisa + ' lainnya (persingkat dengan kategori tertentu, contoh: kategori social, dev)'] : []),
    '',
    '_Sumber: user-scanner (data profil publik) — gunakan dengan bijak hanya untuk data publik & tujuan sah._'
  ].join('\n');
}

function dirHasilOsint() {
  const dir = path.join(__dirname, 'hasil_osint');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------- Scanner bawaan JS (fallback tanpa Python — jalan juga di APK) --
// Dipakai bila binary user-scanner tidak terinstall. Platform dipilih yang
// pemeriksaannya andal (API JSON dengan 404 jelas, atau halaman profil
// dengan status 404 / penanda "tidak ditemukan" yang khas). Situs yang
// memblokir bot (403/login-wall) dilaporkan Error, bukan ditebak Found.
const PLATFORM_OSINT_BUILTIN = [
  { nama: 'GitHub', kategori: 'Dev', url: 'https://api.github.com/users/{u}', tipe: 'json', ada: (j) => Boolean(j && j.login) },
  { nama: 'GitLab', kategori: 'Dev', url: 'https://gitlab.com/api/v4/users?username={u}', tipe: 'json', ada: (j) => Array.isArray(j) && j.length > 0 },
  { nama: 'Bitbucket', kategori: 'Dev', url: 'https://bitbucket.org/{u}/' },
  { nama: 'Codeberg', kategori: 'Dev', url: 'https://codeberg.org/{u}' },
  { nama: 'npm', kategori: 'Dev', url: 'https://registry.npmjs.org/~{u}', tipe: 'json', ada: (j) => Boolean(j && j.name) },
  { nama: 'PyPI', kategori: 'Dev', url: 'https://pypi.org/user/{u}/' },
  { nama: 'Docker Hub', kategori: 'Dev', url: 'https://hub.docker.com/v2/users/{u}/', tipe: 'json', ada: (j) => Boolean(j && j.username) },
  { nama: 'Hugging Face', kategori: 'Dev', url: 'https://huggingface.co/{u}' },
  { nama: 'Stack Overflow', kategori: 'Dev', url: 'https://stackoverflow.com/users/{u}' },
  { nama: 'Reddit', kategori: 'Social', url: 'https://www.reddit.com/user/{u}/about.json', tipe: 'json', ada: (j) => Boolean(j && j.data && j.data.name) },
  { nama: 'Mastodon', kategori: 'Social', url: 'https://mastodon.social/api/v1/accounts/lookup?acct={u}', tipe: 'json', ada: (j) => Boolean(j && j.id) },
  { nama: 'Bluesky', kategori: 'Social', url: 'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor={u}.bsky.social', tipe: 'json', ada: (j) => Boolean(j && j.handle) },
  { nama: 'YouTube', kategori: 'Social', url: 'https://www.youtube.com/@{u}' },
  { nama: 'TikTok', kategori: 'Social', url: 'https://www.tiktok.com/@{u}', tolak: ["Couldn't find this account", 'Tidak dapat menemukan akun ini', 'account doesn.t exist'] },
  { nama: 'Twitch', kategori: 'Gaming', url: 'https://www.twitch.tv/{u}' },
  { nama: 'Kick', kategori: 'Gaming', url: 'https://kick.com/{u}' },
  { nama: 'Steam', kategori: 'Gaming', url: 'https://steamcommunity.com/id/{u}', tolak: ['The specified profile could not be found'] },
  { nama: 'Roblox', kategori: 'Gaming', url: 'https://www.roblox.com/users/{u}/profile' },
  { nama: 'Lichess', kategori: 'Gaming', url: 'https://lichess.org/api/user/{u}', tipe: 'json', ada: (j) => Boolean(j && (j.id || j.username || j.name)) },
  { nama: 'Chess.com', kategori: 'Gaming', url: 'https://www.chess.com/member/{u}' },
  { nama: 'Telegram', kategori: 'Social', url: 'https://t.me/{u}', tolak: ['If you have Telegram, you can contact'] },
  { nama: 'Pinterest', kategori: 'Social', url: 'https://www.pinterest.com/{u}/' },
  { nama: 'Medium', kategori: 'Social', url: 'https://medium.com/@{u}' },
  { nama: 'dev.to', kategori: 'Dev', url: 'https://dev.to/{u}' },
  { nama: 'Spotify', kategori: 'Music', url: 'https://open.spotify.com/user/{u}' },
  { nama: 'SoundCloud', kategori: 'Music', url: 'https://soundcloud.com/{u}' },
  { nama: 'Vimeo', kategori: 'Video', url: 'https://vimeo.com/{u}' },
  { nama: 'Dribbble', kategori: 'Design', url: 'https://dribbble.com/{u}' },
  { nama: 'Behance', kategori: 'Design', url: 'https://www.behance.net/{u}' },
  { nama: 'Flickr', kategori: 'Foto', url: 'https://www.flickr.com/photos/{u}/' },
  { nama: 'Linktree', kategori: 'Social', url: 'https://linktr.ee/{u}' },
  { nama: 'About.me', kategori: 'Social', url: 'https://about.me/{u}' },
  { nama: 'Keybase', kategori: 'Dev', url: 'https://keybase.io/{u}' },
  // API list=users mengembalikan entri {name, missing:""} untuk username yang
  // tidak ada — users.length > 0 saja berarti SEMUA username "Found".
  { nama: 'Wikipedia', kategori: 'Info', url: 'https://en.wikipedia.org/w/api.php?action=query&list=users&uusers={u}&format=json', tipe: 'json', ada: (j) => Boolean(j?.query?.users?.some((u) => u && !('missing' in u))) },
  { nama: 'Patreon', kategori: 'Creator', url: 'https://www.patreon.com/{u}' },
  { nama: 'Ko-fi', kategori: 'Creator', url: 'https://ko-fi.com/{u}' },
  { nama: 'Gumroad', kategori: 'Creator', url: 'https://gumroad.com/{u}' },
  { nama: 'BuyMeACoffee', kategori: 'Creator', url: 'https://buymeacoffee.com/{u}' },
  { nama: 'Letterboxd', kategori: 'Film', url: 'https://letterboxd.com/{u}/' },
  { nama: 'AniList', kategori: 'Anime', url: 'https://anilist.co/user/{u}' },
  { nama: 'MyAnimeList', kategori: 'Anime', url: 'https://myanimelist.net/profile/{u}', tolak: ['profile not found', 'does not exist'] },
  { nama: 'Codeforces', kategori: 'Dev', url: 'https://codeforces.com/profile/{u}' },
  { nama: 'LeetCode', kategori: 'Dev', url: 'https://leetcode.com/u/{u}/' }
];

// Lewat ambilHttp bersama (redirect dibatasi 5 — implementasi lama mengikuti
// redirect sampai URL berubah, loop A->B->A menggantung scan selamanya).
// Status apa pun (termasuk 404) dikembalikan sebagai {status, body} seperti
// kontrak lama; hanya error jaringan/redirect/ukuran yang melempar.
async function fetchTeksUrl(url, opsi = {}) {
  const res = await ambilHttp(url, {
    timeoutMs: opsi.timeoutMs || 9000,
    maksByte: 1500000,
    headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36', Accept: 'text/html,application/json,*/*' }
  });
  return { status: res.status, body: res.body.toString('utf8') };
}

function ekstraDariJson(j) {
  if (!j || typeof j !== 'object') return {};
  const kunci = ['name', 'login', 'display_name', 'fullname', 'username', 'handle', 'followers', 'follower_count', 'subscribers', 'avatar_url', 'avatar', 'created_at', 'public_repos'];
  const extra = {};
  for (const k of kunci) if (j[k] !== undefined && j[k] !== '') extra[k] = j[k];
  return extra;
}

async function periksaSatuPlatform(target, p, deps = {}) {
  const url = p.url.replace('{u}', encodeURIComponent(target));
  const hasilDasar = { site_name: p.nama, category: p.kategori, url, extra: {} };
  try {
    const resp = await (deps.fetchTeks || fetchTeksUrl)(url, { timeoutMs: deps.timeoutMs });
    if (resp.status === 404 || resp.status === 410) return { ...hasilDasar, status: 'Not Found', reason: '' };
    if (resp.status !== 200) return { ...hasilDasar, status: 'Error', reason: 'HTTP ' + resp.status };
    if (p.tipe === 'json') {
      let json = null;
      try { json = JSON.parse(resp.body); } catch (_) { return { ...hasilDasar, status: 'Error', reason: 'respons JSON tidak valid' }; }
      const ada = p.ada ? p.ada(json) : Boolean(json);
      return ada
        ? { ...hasilDasar, status: 'Found', reason: '', extra: ekstraDariJson(json) }
        : { ...hasilDasar, status: 'Not Found', reason: '' };
    }
    const bodyRendah = String(resp.body || '').toLowerCase();
    if ((p.tolak || []).some((m) => bodyRendah.includes(String(m).toLowerCase()))) {
      return { ...hasilDasar, status: 'Not Found', reason: '' };
    }
    return { ...hasilDasar, status: 'Found', reason: '' };
  } catch (e) {
    return { ...hasilDasar, status: 'Error', reason: String(e.message || e).slice(0, 120) };
  }
}

// Scan bawaan: username saja (email hanya Gravatar — lihat scanEmailBawaan).
async function scanBawaanOsint(target, deps = {}) {
  const daftarKategori = deps.category ? String(deps.category).toLowerCase().split(',').map((s) => s.trim()) : null;
  const daftar = (deps.platforms || PLATFORM_OSINT_BUILTIN)
    .filter((p) => !daftarKategori || daftarKategori.includes(String(p.kategori).toLowerCase()));
  const hasil = [];
  for (let i = 0; i < daftar.length; i += 8) {
    const batch = daftar.slice(i, i + 8);
    hasil.push(...await Promise.all(batch.map((p) => periksaSatuPlatform(target, p, deps))));
  }
  return hasil;
}

async function scanEmailBawaan(email, deps = {}) {
  const { createHash } = require('crypto');
  const hash = createHash('md5').update(String(email).trim().toLowerCase()).digest('hex');
  const url = 'https://www.gravatar.com/avatar/' + hash + '?d=404';
  try {
    const resp = await (deps.fetchTeks || fetchTeksUrl)(url, { timeoutMs: deps.timeoutMs });
    const ditemukan = resp.status === 200;
    return [{
      site_name: 'Gravatar', category: 'Profil', url: 'https://gravatar.com/' + hash,
      status: ditemukan ? 'Found' : (resp.status === 404 ? 'Not Found' : 'Error'),
      reason: ditemukan ? '' : (resp.status === 404 ? '' : 'HTTP ' + resp.status), extra: {}
    }];
  } catch (e) {
    return [{ site_name: 'Gravatar', category: 'Profil', url, status: 'Error', reason: String(e.message || e).slice(0, 120), extra: {} }];
  }
}

// Jalankan satu scan; mengembalikan { hasil (array JSON), fileJson, modeBawaan }.
async function jalankanScanOsint(target, jenis, opsi = {}, deps = {}) {
  const deteksi = deps.deteksi || opsi.deteksi || (await cekUserScanner(deps));
  if (!deteksi.ada) {
    if (opsi.modeBawaan === false) throw new Error('user-scanner tidak ditemukan');
    const hasil = jenis === 'email'
      ? await scanEmailBawaan(target, deps)
      : await scanBawaanOsint(target, { ...deps, category: opsi.category });
    return { hasil, fileJson: null, modeBawaan: true };
  }
  const outPath = path.join(dirHasilOsint(), idUnik() + '_osint.json');
  // perintah deteksi sudah memuat awalan lengkap ([binary] atau
  // [python3, '-m', 'user_scanner']) — argsExec mengambil slice(1)-nya.
  const args = [];
  args.push(jenis === 'email' ? '-e' : '-u', target, '-f', 'json', '-o', outPath, '--no-nsfw');
  if (opsi.category) args.push('-c', String(opsi.category));
  if (opsi.semua) args.push('--all');
  if (opsi.verbose) args.push('-v');
  const file = deteksi.perintah[0];
  const argsExec = [...deteksi.perintah.slice(1), ...args];
  await new Promise((res, rej) => execFile(file, argsExec, { timeout: opsi.timeoutMs || timeoutScanMs(), maxBuffer: 16 * 1024 * 1024 }, (e, _so, stderr) => {
    if (e) { e.stderr = stderr || ''; return rej(e); }
    return res();
  }));
  if (!fs.existsSync(outPath)) throw new Error('user-scanner selesai tanpa berkas hasil JSON');
  const hasil = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  return { hasil: Array.isArray(hasil) ? hasil : [hasil], fileJson: outPath, modeBawaan: false };
}

const TEKS_TANPA_SCANNER = '🔎 *OSINT Scanner belum terinstall di server.*\nScannernya adalah tool Python `user-scanner` (kaifcodec/user-scanner, MIT) — bot menjalankannya sebagai binary eksternal.\nInstall di server:\n• *pip install user-scanner* (butuh Python 3.10+), atau\n• set env *USER_SCANNER_PATH* ke binary-nya bila terpasang di lokasi lain.\nRepo: https://github.com/kaifcodec/user-scanner';

async function prosesOsint(sock, msg, log = console.log, deps = {}) {
  const jid = msg.key.remoteJid;
  const mc = msg.message || {};
  const teks = (mc.conversation || mc.extendedTextMessage?.text || '').trim() || (teksPesan(mc) || '').trim();
  const cmd = uraiPerintahOsint(teks);
  if (!cmd) return false;
  const balas = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg }).catch(() => {});

  const targetBersih = cmd.jenis === 'email' ? validasiEmail(cmd.target) : validasiUsername(cmd.target);
  if (!targetBersih) {
    await balas(cmd.jenis === 'email'
      ? 'Format: *.osintemail nama@contoh.com*'
      : 'Format: *.osint <username>* (2-64 karakter huruf/angka/._-)\nContoh: .osint johndoe · Scan email: .osintemail nama@contoh.com\nScan per kategori: .osint <username> social (social/dev/forum/dll — kategori terpisah koma)');
    return true;
  }
  // Kategori opsional: kata setelah target (sisa posisional dari parser).
  const tokenSisa = String(cmd.sisa || '').trim();
  const kategori = /^[a-z]+(,[a-z]+)*$/i.test(tokenSisa) ? tokenSisa : null;

  if (!deps.tanpaRateLimit && !punyaAksesPremium(msg)) {
    const giliran = cobaAmbilGiliran(kunciPenggunaDariPesan(msg) + ':osint', deps.rateLimitMs);
    if (!giliran.boleh) { await balas(pesanCooldown(giliran.sisaMs)); return true; }
  }
  const deteksi = deps.deteksi || (deps.cekScanner ? await deps.cekScanner() : await cekUserScanner(deps));
  // Tanpa user-scanner Python, scan tetap jalan dengan mode bawaan JS
  // (platform utama) — termasuk di APK. Scanner penuh tetap direkomendasikan.

  try {
    await balas('🔎 Memindai ' + cmd.jenis + ' *' + targetBersih + '* ' + (deteksi.ada ? 'di ribuan platform' : 'dengan scanner bawaan bot (platform utama)') + '… (bisa beberapa menit, mohon tunggu)');
    const scan = deps.jalankanScan
      ? await deps.jalankanScan(targetBersih, cmd.jenis, { category: kategori, deteksi })
      : await jalankanScanOsint(targetBersih, cmd.jenis, { category: kategori, deteksi }, deps);
    const ringkas = formatHasilOsint(scan.hasil, targetBersih).slice(0, 3300);
    await balas(ringkas + (scan.modeBawaan
      ? '\n\nℹ️ Mode bawaan JS (tanpa Python — berfungsi juga di APK). Untuk cakupan 2.500+ platform install di server: *pip install user-scanner*'
      : '\n\n📄 JSON lengkap: ' + path.basename(scan.fileJson || 'hasil_osint')));
    catatStatistik('osint');
    log('[OPSI 20] OSINT ' + cmd.jenis + ' ' + targetBersih + ' -> ' + scan.hasil.length + ' hasil ke ' + jid);
    return true;
  } catch (e) {
    const detail = String(e.stderr || e.message || e).trim().split('\n').filter(Boolean).pop() || 'error tidak diketahui';
    log('[OPSI 20] Gagal scan: ' + detail);
    await balas('❌ Scan OSINT gagal: ' + detail.slice(0, 180) + '\nCoba lagi nanti, atau persempit dengan kategori: .osint ' + targetBersih + ' social');
    return true;
  }
}

module.exports = {
  prosesOsint, cekUserScanner, jalankanScanOsint, formatHasilOsint,
  uraiPerintahOsint, validasiUsername, validasiEmail, statusPositif,
  scanBawaanOsint, scanEmailBawaan, periksaSatuPlatform, PLATFORM_OSINT_BUILTIN, fetchTeksUrl,
  binaryUserScanner, TEKS_TANPA_SCANNER, _resetCacheDeteksi: () => { cacheDeteksi = null; }
};
