// Konfigurasi PM2 — jalankan 24/7 & restart otomatis bila bot crash:
//   npm install -g pm2
//   cp .env.example .env   # lalu isi bila perlu
//   pm2 start ecosystem.config.js
//   pm2 save && pm2 startup   # agar ikut jalan setelah server reboot
// Log: pm2 logs wa-bot-terminal | Hentikan: pm2 stop wa-bot-terminal
module.exports = {
  apps: [
    {
      name: 'wa-bot-terminal',
      script: 'terminal.js',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      // Backoff restart: 2 dtk, 4 dtk, … sampai maks 60 dtk (anti-loop crash).
      exp_backoff_restart_delay: 2000,
      max_restarts: 50,
      min_uptime: '10s',
      restart_delay: 3000,
      kill_timeout: 10000,
      // Nilai di .env dibaca sendiri oleh env.js saat bot start;
      // variabel di blok ini hanya contoh default (di luar rahasia).
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
