import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './server/app.ts';
import { deploymentConfig, loadLocalProviderKeys } from './server/deployment.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const config = deploymentConfig();
  if (config.errors.length) throw new Error(config.errors.join(' '));
  loadLocalProviderKeys();
  const app = createApiApp();

  // Mount Vite dev server or production static build
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  const host = process.env.STUDIO_BIND_HOST || '127.0.0.1';
  app.listen(PORT, host, () => {
    console.log(`Tube Miner (${config.mode}) running on http://${host}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
