import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db';
import { attachWebSocketServer } from './server/realtime';
import { createApiRouter } from './server/routes';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  initDatabase();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // Mount SIPENA backend API
  app.use('/api', createApiRouter());

  const server = http.createServer(app);
  attachWebSocketServer(server);

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      plugins: [
        {
          name: 'sipena-attach-vite-hmr',
          config() {
            return {
              server: {
                hmr: {
                  server,
                  path: '/__vite_hmr',
                },
                watch: process.env.DISABLE_HMR === 'true' ? null : {},
              },
            };
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SIPENA SMAS Kristen Amahai berjalan pada port ${PORT} (HTTP + WebSocket /ws)`);
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server SIPENA:', err);
  process.exit(1);
});
