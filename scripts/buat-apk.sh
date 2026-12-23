#!/usr/bin/env bash
# scripts/buat-apk.sh — Build APK Android (arm64) WA Bot Terminal yang bisa
# berjalan di latar belakang lewat Foreground Service.
#
# Yang dilakukan:
#   1. Siapkan Android SDK (platform 35 + build-tools) bila belum ada.
#   2. Unduh binary Node.js ARM64 yang dipin versi+checksum (lanyi233/node-android-build),
#      taruh sebagai jniLibs libwa_node.so.
#   3. Stage berkas bot (JS + node_modules produksi) ke assets/bot APK.
#   4. ./gradlew assembleDebug -> dist/wa-bot-terminal.apk (universal multi-ABI, debug-signed,
#      langsung bisa diinstall via adb / file manager).
#
# Kebutuhan: JDK 17+, bash, curl, unzip, node+npm (untuk npm ci staging),
#            koneksi internet saat pertama kali (SDK + Node + dependensi npm).
# Env opsional: ANDROID_SDK_ROOT/ANDROID_HOME, GRADLE_USER_HOME.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/android-app"
DIST_DIR="$ROOT_DIR/dist"
CACHE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/wa-bot-apk"
mkdir -p "$CACHE_DIR" "$DIST_DIR"

NODE_TAR="node-android-arm64-24.22.1.tar.xz"
NODE_URL="https://github.com/lanyi233/node-android-build/releases/download/node-android-arm64-24/node-android-arm64-24.22.1.tar.xz"
NODE_SHA256="1b5940109ef3354593c163e765fdc96f10ec36151769d3128fd075e89bbc8f76"

echo "== [1/5] Android SDK =="
SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Android/Sdk}}"
export ANDROID_SDK_ROOT="$SDK_ROOT"
SDKMGR="$SDK_ROOT/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$SDKMGR" ]; then
  echo "   Mengunduh Android command-line tools ke $SDK_ROOT ..."
  mkdir -p "$SDK_ROOT/cmdline-tools"
  curl -fsSL -o "$CACHE_DIR/cmdline-tools.zip" \
    "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  unzip -q -o "$CACHE_DIR/cmdline-tools.zip" -d "$SDK_ROOT/cmdline-tools"
  mv "$SDK_ROOT/cmdline-tools/cmdline-tools" "$SDK_ROOT/cmdline-tools/latest"
fi
if [ ! -f "$SDK_ROOT/platforms/android-35/android.jar" ]; then
  echo "   Memasang platform android-35 + build-tools (sekali saja) ..."
  yes | "$SDKMGR" --sdk_root="$SDK_ROOT" --licenses >/dev/null 2>&1 || true
  "$SDKMGR" --sdk_root="$SDK_ROOT" "platform-tools" "platforms;android-35" "build-tools;35.0.0" >/dev/null
fi
printf "sdk.dir=%s\n" "$SDK_ROOT" > "$APP_DIR/local.properties"

GRADLE_CACHE_ZIP="$CACHE_DIR/gradle-8.9-bin.zip"
GRADLE_CACHE_DIR="$CACHE_DIR/gradle-8.9"
ensure_gradle89() {
  # Fallback bila `gradle wrapper` gagal memverifikasi URL distribusi
  # (mis. di sandbox dengan egress terbatas): unduh zip distribusi langsung.
  if [ ! -x "$GRADLE_CACHE_DIR/bin/gradle" ]; then
    echo "   Mengunduh Gradle 8.9 ke cache ..."
    curl -fsSL -o "$GRADLE_CACHE_ZIP" \
      "https://github.com/gradle/gradle-distributions/releases/download/v8.9.0/gradle-8.9-bin.zip"
    unzip -q -o "$GRADLE_CACHE_ZIP" -d "$CACHE_DIR"
  fi
}
if [ ! -x "$APP_DIR/gradlew" ]; then
  echo "== Membuat gradle wrapper (8.9.0) =="
  # Best-effort: task `wrapper` memvalidasi URL distribusi via jaringan Java
  # yang bisa gagal di sandbox tertentu. Bila gagal, build tetap lanjut
  # memakai binary Gradle dari cache pada langkah [4/5].
  if command -v gradle >/dev/null 2>&1 && (cd "$APP_DIR" && gradle wrapper --gradle-version 8.9.0 --distribution-type bin >/dev/null 2>&1); then
    :
  else
    ensure_gradle89
    (cd "$APP_DIR" && "$GRADLE_CACHE_DIR/bin/gradle" wrapper --gradle-version 8.9.0 --distribution-type bin >/dev/null 2>&1) || \
      echo "   (wrapper tidak dibuat — langkah build memakai Gradle cache langsung)"
  fi
fi

echo "== [2/5] Binary Node.js multi-ABI (dipin + checksum) =="
# Satu APK universal untuk SEMUA perangkat: ARM64 (HP modern), ARM 32-bit
# (HP lama), x86_64 (emulator/Chromebook) — cukup sekali ketuk install.
NODE_SPECS=(
  "arm64-v8a node-android-arm64-24 node-android-arm64-24.22.1.tar.xz 1b5940109ef3354593c163e765fdc96f10ec36151769d3128fd075e89bbc8f76"
  "armeabi-v7a node-android-arm-24 node-android-arm-24.22.1.tar.xz d41722768d6f7c75ef9aea59f6ec9c97c745116710520c9de0ba9ae25a3381f4"
  "x86_64 node-android-x64-24 node-android-x64-24.22.1.tar.xz bd8d583de8b63e0362d2c6c66779e448ed32c00362f513d150052574c8e67c93"
)
for SPEK in "${NODE_SPECS[@]}"; do
  # shellcheck disable=SC2086
  set -- $SPEK
  ABI_NAMA="$1"; TAG_NAMA="$2"; TAR_NAMA="$3"; SHA_NAMA="$4"
  TAR_PATH="$CACHE_DIR/$TAR_NAMA"
  if [ ! -f "$TAR_PATH" ]; then
    curl -fsSL -o "$TAR_PATH" "https://github.com/lanyi233/node-android-build/releases/download/$TAG_NAMA/$TAR_NAMA"
  fi
  echo "$SHA_NAMA  $TAR_PATH" | sha256sum -c - >/dev/null
  echo "   checksum OK ($ABI_NAMA): $TAR_NAMA"
  EXTRACT_DIR="$(mktemp -d)"
  tar -xJf "$TAR_PATH" -C "$EXTRACT_DIR"
  NODE_BIN="$(find "$EXTRACT_DIR" -type f -path "*/bin/node" | head -1)"
  LIB_DIR="$APP_DIR/app/src/main/jniLibs/$ABI_NAMA"
  mkdir -p "$LIB_DIR"
  cp "$NODE_BIN" "$LIB_DIR/libwa_node.so"
  chmod +x "$LIB_DIR/libwa_node.so"
  rm -rf "$EXTRACT_DIR"
done

echo "== [3/5] Stage berkas bot ke assets APK =="
STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT
cp "$ROOT_DIR/package.json" "$ROOT_DIR/package-lock.json" "$STAGE_DIR/"
(cd "$STAGE_DIR" && npm ci --omit=dev --ignore-scripts >/dev/null)
# Salin semua modul bot di root (termasuk dashboard_fitur, jarvis_*, tui_*)
# agar fitur yang baru ditambahkan ikut terbundel di APK.
for f in "$ROOT_DIR"/terminal.js "$ROOT_DIR"/handler.js "$ROOT_DIR"/env.js "$ROOT_DIR"/util.js \
  "$ROOT_DIR"/dashboard.js "$ROOT_DIR"/dashboard_fitur.js "$ROOT_DIR"/web_wa.js "$ROOT_DIR"/opsi*.js \
  "$ROOT_DIR"/jarvis_*.js "$ROOT_DIR"/tui_*.js; do
  cp "$f" "$STAGE_DIR/"
done
printf "%s\n" "$(date +%Y%m%d%H%M%S)" > "$STAGE_DIR/VERSI_APK.txt"
ASSETS_BOT="$APP_DIR/app/src/main/assets/bot"
rm -rf "$ASSETS_BOT"
mkdir -p "$ASSETS_BOT"
cp -R "$STAGE_DIR"/. "$ASSETS_BOT/"
rm -f "$ASSETS_BOT/package-lock.json"
touch "$ASSETS_BOT/.gitkeep"

echo "== [4/5] Gradle assembleDebug =="
# ./gradlew normalnya mengunduh distribusi sendiri. Bila gagal (egress
# terbatas), pakai binary Gradle 8.9 dari cache sebagai gantinya.
if (cd "$APP_DIR" && timeout 180 ./gradlew --version >/dev/null 2>&1); then
  (cd "$APP_DIR" && ./gradlew assembleDebug --no-daemon -q)
else
  echo "   gradlew tidak bisa mengunduh distribusi — memakai Gradle cache ..."
  ensure_gradle89
  (cd "$APP_DIR" && "$GRADLE_CACHE_DIR/bin/gradle" assembleDebug --no-daemon -q)
fi

echo "== [5/5] Selesai =="
APK_SRC="$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"
cp "$APK_SRC" "$DIST_DIR/wa-bot-terminal.apk"
ls -lh "$DIST_DIR/wa-bot-terminal.apk"
echo "--- isi APK (node multi-ABI + bot):"
unzip -l "$DIST_DIR/wa-bot-terminal.apk" | grep -E "libwa_node|assets/bot/(terminal|handler)\.js" || true
cat <<'EOF'

Install ke HP — TANPA ADB, cukup ketuk file APK-nya (universal semua CPU,
Android 7+): salin wa-bot-terminal.apk ke HP lalu buka dari file manager
(izinkan "install dari sumber tak dikenal" sekali saja bila diminta Android).
Via USB bila mau: adb install -r dist/wa-bot-terminal.apk

Lalu: buka aplikasi "WA Bot Terminal" -> Mulai Bot -> di log muncul menu tanpa WA;
ketik 6 lalu 4 untuk menghubungkan perangkat (1 = scan QR tampil di log / 2 = pairing).
Setelah ONLINE semua opsi menu terbuka otomatis. Bot berjalan di latar belakang dan
menyala lagi setelah reboot bila terakhir ditekan Mulai.
Catatan: ffmpeg/yt-dlp tidak dibundel (fitur stiker/video/downloader menampilkan
pesan install di dalam bot), sesi tersimpan di folder internal aplikasi.
EOF
