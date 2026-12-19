import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  attachGeminiLiveWs,
  handleVoiceHttpRequest,
} from './server/geminiVoiceBridge.mjs';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

async function startDevServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const customerDisplayByBranch = new Map();

  // Mount Gemini Live WebSocket bridge (/api/voice-live)
  attachGeminiLiveWs(httpServer);

  // Voice & AI HTTP endpoints
  app.use(async (req, res, next) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (pathname.startsWith('/api/voice-') || pathname === '/api/verify-slip') {
        const handled = await handleVoiceHttpRequest(req, res, pathname);
        if (handled) return;
      }
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
      }
      return;
    }
    next();
  });

  // In-memory Customer Display sync & health routes in dev
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/customer-display', (req, res) => {
    const branchId = String(req.query.branchId || '');
    res.json({ state: branchId ? customerDisplayByBranch.get(branchId) || null : null });
  });

  app.post('/api/customer-display', (req, res) => {
    const branchId = req.body?.branchId;
    if (typeof branchId !== 'string' || !branchId) {
      res.status(400).json({ error: 'branchId required' });
      return;
    }
    customerDisplayByBranch.set(branchId, req.body);
    res.json({ ok: true });
  });

  app.get('/api/local-display-autostart', (_req, res) => {
    res.json({ supported: false, enabled: false, screen2Running: false });
  });

  app.get(['/healthz', '/health', '/_ah/health'], (_req, res) => {
    res.json({ status: 'ok', mode: 'dev', port: PORT, lanUrls: [], lanInterfaces: [] });
  });

  // Mount Vite middlewares in dev (never inside vite.config.ts)
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);

  httpServer.listen(PORT, HOST, () => {
    console.log(`[Lody Coffee Shop] Dev server + Voice Live WS listening on http://${HOST}:${PORT}`);
  });
}

startDevServer().catch((err) => {
  console.error('[Lody Coffee Shop] Failed to start dev server:', err);
  process.exit(1);
});
