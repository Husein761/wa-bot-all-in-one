# WA Bot Terminal — Docker
# Build & jalan:
#   docker build -t wa-bot-terminal .
#   docker run -d --name wa-bot-terminal \
#     -v wa-sesi:/home/bot/wa-sesi-pribadi \
#     -v ./groups_config.json:/app/groups_config.json \
#     -v ./backup:/app/backup \
#     -e WA_RATE_LIMIT_MS=4000 \
#     wa-bot-terminal
# Login QR otomatis tampil di log pada mode non-TTY: docker logs -f wa-bot-terminal
# Menu CLI interaktif memerlukan TTY (-it); tanpa TTY bot tetap hidup setelah
# stdin EOF dan dashboard bisa diakses melalui port publik yang dikonfigurasi.
# Untuk dashboard publik set WA_DASHBOARD_TOKEN + WA_DASHBOARD_PORT (atau PORT).
FROM node:20-bookworm-slim

# ffmpeg wajib (stiker + video lirik); yt-dlp opsional untuk downloader
# !tt/!ig/!yt diambil dari rilis resmi agar versinya mutakhir.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl python3-minimal \
 && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
 && chmod a+rx /usr/local/bin/yt-dlp \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Folder sesi di luar /app agar bisa dipasang sebagai volume terpisah.
RUN mkdir -p /home/bot/wa-sesi-pribadi /app/backup /app/temp /app/hasil_video /app/hasil_adb \
 && chown -R node:node /app /home/bot
USER node
ENV HOME=/home/bot NODE_ENV=production

# Volume: sesi WA persisten di wa-sesi-pribadi (default kode: ~/wa-sesi-pribadi).
VOLUME ["/home/bot/wa-sesi-pribadi", "/app/backup"]

CMD ["node", "terminal.js"]
