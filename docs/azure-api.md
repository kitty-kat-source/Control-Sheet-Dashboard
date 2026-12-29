# Azure Functions API (`api/`)

Stage Static Web App routes `/api/*` to Function App **`itgcdashboard-api-dev`**. The SPA already calls:

- `GET /api/live-data`
- `POST /api/send-incomplete-mail`
- `GET /api/health`

## Ownership

| Owner | Responsibility |
|-------|----------------|
| App team | Function code under [`api/`](../api/) and shared core [`api/src/liveDataCore.js`](../api/src/liveDataCore.js) |
| SRE | Deploy `api/` to `itgcdashboard-api-dev` and keep app settings in sync |

Local Vite continues to serve the same routes via middleware that imports the shared core (see [`vite.config.js`](../vite.config.js)).

## Required app settings (Function App)

Same names as local `.env` (server-only — never `VITE_*`):

- `N8N_WEBHOOK_HOST`, `N8N_WEBHOOK_PATH` (and optional `N8N_WEBHOOK_TEST_PATH`, `N8N_MAIL_WEBHOOK_PATH`)
- `N8N_WEBHOOK_HEADER_NAME`, `N8N_WEBHOOK_HEADER_VALUE`
- `TID_TOKEN_URL`, `TID_CLIENT_ID`, `TID_CLIENT_SECRET`, `TID_SCOPE`
- Optional: `N8N_HOST`, `N8N_WORKFLOW_ID`, `N8N_API_KEY`

Copy [`api/local.settings.json.example`](../api/local.settings.json.example) to `api/local.settings.json` for Core Tools (gitignored).

## Local verify

```bash
# Vite (shared core)
npm run dev
# → https://localhost:3000/api/health

# Optional Azure Functions Core Tools
cd api && npm install && func start
# → http://localhost:7071/api/health
```

## After SRE deploy

`https://audit.stage.bsys.trimble.com/api/live-data` should return JSON (`success` / `data[]`), not an HTML 404 page.
