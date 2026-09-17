// Start: pm2 start ecosystem.config.cjs   (nicht direkt server/index.js starten – ESM)
module.exports = {
  apps: [
    {
      name: 'abi-app',
      cwd: __dirname,
      script: 'npm',
      args: 'start',
      env: {
        NODE_ENV: 'production',
        PORT: '3010',
        HOST: '127.0.0.1',
        ORIGIN: 'https://abi.mwermke.de',
        DB_PFAD: 'daten/abi.db',
      },
    },
  ],
};
