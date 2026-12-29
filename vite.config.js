import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildHealthPayload,
  fetchLatestWorkflowData,
  readJsonBody,
  requireDashboardApiKey,
  triggerIncompleteMailWebhook,
  warnMissingEnv,
} from './api/src/liveDataCore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** Load local secrets from `.env` (Vite middleware only). */
function loadDotEnv() {
  try {
    const envPath = path.resolve(__dirname, '.env');
    if (!fs.existsSync(envPath)) return;
    for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  } catch {
    // ignore missing/unreadable .env
  }
}
loadDotEnv();
warnMissingEnv();

function n8nLiveApiPlugin() {
  return {
    name: 'n8n-live-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, `http://${req.headers.host}`);

        if (url.pathname === '/api/live-data') {
          res.setHeader('Content-Type', 'application/json');
          if (req.method === 'OPTIONS') {
            res.statusCode = 204;
            res.end();
            return;
          }
          if (!requireDashboardApiKey(req, res)) return;

          try {
            const result = await fetchLatestWorkflowData();
            res.end(JSON.stringify(result));
          } catch (err) {
            console.error('[Live Sync Error]', err.message);
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                success: false,
                live: false,
                source: 'error',
                error: err.message,
                message: err.message,
                data: [],
                timestamp: new Date().toISOString(),
              })
            );
          }
          return;
        }

        if (url.pathname === '/api/send-incomplete-mail') {
          res.setHeader('Content-Type', 'application/json');
          if (req.method === 'OPTIONS') {
            res.statusCode = 204;
            res.end();
            return;
          }
          if (!requireDashboardApiKey(req, res)) return;
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ success: false, error: 'POST required' }));
            return;
          }

          try {
            const payload = await readJsonBody(req);
            const upstream = await triggerIncompleteMailWebhook(payload);
            res.end(
              JSON.stringify({
                success: true,
                source: 'n8n_mail_webhook',
                ownerName: payload.ownerName,
                incompleteCount: payload.incompleteCount,
                upstreamStatus: upstream.statusCode,
                message: `Reminder queued for ${payload.ownerName}`,
                timestamp: new Date().toISOString(),
              })
            );
          } catch (err) {
            console.error('[Mail Webhook Error]', err.message);
            const status =
              err.code === 'MAIL_NOT_CONFIGURED' || err.code === 'MAIL_BAD_PAYLOAD'
                ? 400
                : err.statusCode && err.statusCode < 600
                  ? err.statusCode
                  : 502;
            res.statusCode = status;
            res.end(
              JSON.stringify({
                success: false,
                error: err.message,
                message: err.message,
                timestamp: new Date().toISOString(),
              })
            );
          }
          return;
        }

        if (url.pathname === '/api/health') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(buildHealthPayload()));
          return;
        }

        next();
      });
    },
  };
}

// https://vite.dev/config/
// HTTPS is required so Trimble Assist (embedded.aws-stage.trimble-ai.com) can
// iframe into this app — stage Chat UI CSP frame-ancestors exclude http://localhost.
export default defineConfig({
  plugins: [react(), tailwindcss(), basicSsl(), n8nLiveApiPlugin()],
  optimizeDeps: {
    // Prefer the iframe TypeScript SDK (ESM). The React chat package ships a
    // Rolldown bundle that calls require("react") and crashes in the browser.
    exclude: ['@trimble-agentic-external-npm-local/agentic-chat-react'],
    include: [
      'react',
      'react/jsx-dev-runtime',
      'react-dom',
      'react-dom/client',
      '@trimble-agentic-external-npm-local/agentic-platform-sdk-iframe-typescript',
      'zod',
    ],
  },
  server: {
    port: 3000,
    strictPort: true,
    open: false,
    host: true,
    // https provided by @vitejs/plugin-basic-ssl
    // Browser → Agents API with the SPA *user* token (avoids localhost CORS).
    // Target follows VITE_ASSIST_ENVIRONMENT (prod → agents.ai.trimble.com).
    proxy: {
      '/api/agents-proxy': {
        target:
          String(process.env.VITE_ASSIST_ENVIRONMENT || '')
            .toLowerCase()
            .match(/^(prod|production)$/)
            ? 'https://agents.ai.trimble.com'
            : 'https://agents.stage.trimble-ai.com',
        changeOrigin: true,
        secure: true,
        rewrite: (p) => p.replace(/^\/api\/agents-proxy/, ''),
      },
    },
  },
});
