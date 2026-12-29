/**
 * Shared live-data / mail / health API core for Vite middleware and Azure Functions.
 * Env: N8N_*, TID_*, DASHBOARD_API_KEY (process.env).
 */
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initialWorkflowData } from './data/initialData.js';
import { normalizeControlRows as normalizeControlRowsBase } from './controlRows.js';
import driveFoldersByControlId from './data/driveFoldersByControlId.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isAzureRuntime = Boolean(
  process.env.WEBSITE_INSTANCE_ID ||
    process.env.AZURE_FUNCTIONS_ENVIRONMENT ||
    process.env.FUNCTIONS_WORKER_RUNTIME
);

/** Server-only overlay: remap Drive Link Qn from Control ID (not shipped to client). */
function applyDriveFolderMap(rows) {
  if (!Array.isArray(rows)) return rows;
  const map = driveFoldersByControlId?.default ?? driveFoldersByControlId;
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const controlId = String(row['Control ID'] || '')
      .replace(/\u200b/g, '')
      .trim();
    const folders = map?.[controlId];
    if (!folders) return row;
    const next = { ...row };
    for (const q of ['Q1', 'Q2', 'Q3', 'Q4']) {
      const url = String(folders[q] || '').trim();
      if (url) next[`Drive Link ${q}`] = url;
    }
    return next;
  });
}

function normalizeControlRows(payload) {
  return applyDriveFolderMap(normalizeControlRowsBase(payload));
}

function env() {
  return {
    API_KEY: process.env.N8N_API_KEY || '',
    WORKFLOW_ID: process.env.N8N_WORKFLOW_ID || '',
    N8N_HOST: (process.env.N8N_HOST || '').trim(),
    WEBHOOK_HOST: (process.env.N8N_WEBHOOK_HOST || '').trim(),
    WEBHOOK_PATH: (process.env.N8N_WEBHOOK_PATH || '').trim(),
    WEBHOOK_TEST_PATH: (process.env.N8N_WEBHOOK_TEST_PATH || '').trim(),
    MAIL_WEBHOOK_PATH: (process.env.N8N_MAIL_WEBHOOK_PATH || '').trim(),
    WEBHOOK_AUTH_STATIC: (process.env.N8N_WEBHOOK_AUTH || '').trim(),
    WEBHOOK_HEADER_NAME: (process.env.N8N_WEBHOOK_HEADER_NAME || '').trim(),
    WEBHOOK_HEADER_VALUE: (process.env.N8N_WEBHOOK_HEADER_VALUE || '').trim(),
    TID_TOKEN_URL:
      process.env.TID_TOKEN_URL || 'https://stage.id.trimblecloud.com/oauth/token',
    TID_CLIENT_ID: (process.env.TID_CLIENT_ID || '').trim(),
    TID_CLIENT_SECRET: (process.env.TID_CLIENT_SECRET || '').trim(),
    TID_SCOPE: (process.env.TID_SCOPE || '').trim(),
    DASHBOARD_API_KEY: (process.env.DASHBOARD_API_KEY || '').trim(),
  };
}

const REPO_ROOT = path.resolve(__dirname, '../..');
const BUNDLED_EXAMPLE_PATH = path.join(__dirname, 'data/workflowData.example.json');
const LOCAL_CACHE_PATH = path.join(REPO_ROOT, 'src/data/workflowData.json');
const LOCAL_EXAMPLE_PATH = path.join(REPO_ROOT, 'src/data/workflowData.example.json');

/** @type {{ accessToken: string, expiresAt: number } | null} */
let tidTokenCache = null;
const TOKEN_EXPIRY_SKEW_MS = 60_000;

export function warnMissingEnv() {
  const {
    WEBHOOK_HOST,
    WEBHOOK_PATH,
    TID_CLIENT_ID,
    TID_CLIENT_SECRET,
    WEBHOOK_AUTH_STATIC,
  } = env();
  if (!WEBHOOK_HOST || !WEBHOOK_PATH) {
    console.warn(
      '[env] Missing N8N_WEBHOOK_HOST or N8N_WEBHOOK_PATH — live webhook sync will fail.'
    );
  }
  if (!TID_CLIENT_ID || !TID_CLIENT_SECRET) {
    if (WEBHOOK_AUTH_STATIC) {
      console.warn(
        '[env] TID_CLIENT_ID / TID_CLIENT_SECRET missing — using static N8N_WEBHOOK_AUTH (no auto-refresh).'
      );
    } else {
      console.warn(
        '[env] Missing TID_CLIENT_ID or TID_CLIENT_SECRET — production webhook auth not configured.'
      );
    }
  }
}

function httpsRequest(
  pathString,
  {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 30000,
    hostname,
  } = {}
) {
  const { N8N_HOST } = env();
  const host = hostname || N8N_HOST;
  return new Promise((resolve, reject) => {
    const options = {
      hostname: host,
      port: 443,
      path: pathString,
      method,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/json',
        ...headers,
      },
      rejectUnauthorized: false,
    };

    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => {
        raw += chunk;
      });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = raw ? JSON.parse(raw) : null;
        } catch {
          parsed = raw;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ statusCode: res.statusCode, body: parsed, raw });
        } else {
          const msg =
            (parsed &&
              (parsed.message ||
                parsed.error_description ||
                parsed.error ||
                parsed.hint)) ||
            (typeof raw === 'string' ? raw.substring(0, 200) : '') ||
            `HTTP ${res.statusCode}`;
          const err = new Error(`HTTP ${res.statusCode}: ${msg}`);
          err.statusCode = res.statusCode;
          err.body = parsed;
          reject(err);
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms for ${pathString}`));
    });
    if (body != null) {
      const payload = typeof body === 'string' ? body : JSON.stringify(body);
      req.write(payload);
    }
    req.end();
  });
}

function invalidateTidToken() {
  tidTokenCache = null;
}

async function mintTrimbleIdToken() {
  const { TID_CLIENT_ID, TID_CLIENT_SECRET, TID_TOKEN_URL, TID_SCOPE } = env();
  if (!TID_CLIENT_ID || !TID_CLIENT_SECRET) {
    const err = new Error(
      'Auth not configured: missing TID_CLIENT_ID or TID_CLIENT_SECRET'
    );
    err.code = 'AUTH_NOT_CONFIGURED';
    throw err;
  }

  let tokenUrl;
  try {
    tokenUrl = new URL(TID_TOKEN_URL);
  } catch {
    const err = new Error(`Invalid TID_TOKEN_URL: ${TID_TOKEN_URL}`);
    err.code = 'AUTH_CONFIG';
    throw err;
  }

  const basic = Buffer.from(`${TID_CLIENT_ID}:${TID_CLIENT_SECRET}`).toString(
    'base64'
  );
  const formBody = new URLSearchParams({
    grant_type: 'client_credentials',
    scope: TID_SCOPE,
  }).toString();

  try {
    const response = await httpsRequest(tokenUrl.pathname + tokenUrl.search, {
      method: 'POST',
      hostname: tokenUrl.hostname,
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(formBody),
      },
      body: formBody,
      timeoutMs: 20000,
    });

    const accessToken = response.body?.access_token;
    const expiresIn = Number(response.body?.expires_in) || 3600;
    if (!accessToken) {
      const err = new Error('Token response missing access_token');
      err.code = 'AUTH_TOKEN';
      throw err;
    }

    tidTokenCache = {
      accessToken,
      expiresAt: Date.now() + expiresIn * 1000,
    };
    return accessToken;
  } catch (err) {
    if (err.statusCode === 401 || err.statusCode === 403) {
      err.code = 'AUTH_CREDENTIALS';
      err.message = `Invalid client credentials: ${err.message}`;
    } else if (err.statusCode === 400) {
      err.code = 'AUTH_SCOPE';
      err.message = `Token request rejected (check scope): ${err.message}`;
    }
    throw err;
  }
}

async function getAccessToken(forceRefresh = false) {
  const { TID_CLIENT_ID, TID_CLIENT_SECRET, WEBHOOK_AUTH_STATIC } = env();
  if (!forceRefresh && tidTokenCache?.accessToken) {
    if (Date.now() < tidTokenCache.expiresAt - TOKEN_EXPIRY_SKEW_MS) {
      return tidTokenCache.accessToken;
    }
  }

  if (TID_CLIENT_ID && TID_CLIENT_SECRET) {
    return mintTrimbleIdToken();
  }

  if (WEBHOOK_AUTH_STATIC) {
    const raw = WEBHOOK_AUTH_STATIC.replace(/^Bearer\s+/i, '').trim();
    if (raw) return raw;
  }

  const err = new Error(
    'Auth not configured: set TID_CLIENT_ID / TID_CLIENT_SECRET (or N8N_WEBHOOK_AUTH)'
  );
  err.code = 'AUTH_NOT_CONFIGURED';
  throw err;
}

function cacheItems(items) {
  if (isAzureRuntime) return;
  try {
    fs.writeFileSync(LOCAL_CACHE_PATH, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Live Sync] Cache write failed:', err.message);
  }
}

function readJsonFileIfPresent(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.warn(`[Live Sync] Could not read ${filePath}:`, err.message);
    return null;
  }
}

function ensureWorkflowCacheSeeded() {
  if (isAzureRuntime) return;
  if (fs.existsSync(LOCAL_CACHE_PATH)) return;
  try {
    const example =
      readJsonFileIfPresent(LOCAL_EXAMPLE_PATH) ||
      readJsonFileIfPresent(BUNDLED_EXAMPLE_PATH);
    const seed =
      example && normalizeControlRows(example).length
        ? example
        : initialWorkflowData;
    fs.writeFileSync(LOCAL_CACHE_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    console.warn(
      '[Live Sync] Seeded src/data/workflowData.json from synthetic example (gitignored).'
    );
  } catch (err) {
    console.warn('[Live Sync] Cache seed failed:', err.message);
  }
}

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') {
    return String(headers.get(name) || '').trim();
  }
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (String(key).toLowerCase() === lower) {
      return String(Array.isArray(value) ? value[0] : value || '').trim();
    }
  }
  return '';
}

/**
 * @param {Headers | Record<string, string | string[] | undefined>} headers
 * @returns {{ ok: true } | { ok: false, status: number, body: object }}
 */
export function checkDashboardApiKey(headers) {
  const { DASHBOARD_API_KEY } = env();
  if (!DASHBOARD_API_KEY) return { ok: true };
  const provided = readHeader(headers, 'x-dashboard-key');
  if (provided && provided === DASHBOARD_API_KEY) return { ok: true };
  return {
    ok: false,
    status: 401,
    body: {
      success: false,
      error: 'Unauthorized',
      message: 'Missing or invalid X-Dashboard-Key',
      timestamp: new Date().toISOString(),
    },
  };
}

/** Node/Connect middleware helper (Vite). */
export function requireDashboardApiKey(req, res) {
  const result = checkDashboardApiKey(req.headers || {});
  if (result.ok) return true;
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(result.body));
  return false;
}

function buildResult({ live, source, message, items, executionId = null, extra = {} }) {
  return {
    success: true,
    live,
    source,
    message: message || undefined,
    executionId,
    count: items.length,
    completedCount: items.filter((it) => it.isCompleted).length,
    data: items,
    timestamp: new Date().toISOString(),
    ...extra,
  };
}

async function callWebhookOnce(pathString, bearerToken) {
  const {
    API_KEY,
    WEBHOOK_HOST,
    WEBHOOK_HEADER_NAME,
    WEBHOOK_HEADER_VALUE,
  } = env();
  const headers = {
    Authorization: `Bearer ${bearerToken}`,
  };
  if (API_KEY) headers['X-N8N-API-KEY'] = API_KEY;
  if (WEBHOOK_HEADER_NAME && WEBHOOK_HEADER_VALUE) {
    headers[WEBHOOK_HEADER_NAME] = WEBHOOK_HEADER_VALUE;
  }

  try {
    return await httpsRequest(pathString, {
      method: 'GET',
      headers,
      hostname: WEBHOOK_HOST,
      timeoutMs: 45000,
    });
  } catch (getErr) {
    if (getErr.statusCode === 404 || getErr.statusCode === 405) {
      return httpsRequest(pathString, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: {},
        hostname: WEBHOOK_HOST,
        timeoutMs: 45000,
      });
    }
    throw getErr;
  }
}

async function fetchFromProductionWebhook() {
  const {
    WEBHOOK_HOST,
    WEBHOOK_PATH,
    TID_CLIENT_ID,
    TID_CLIENT_SECRET,
  } = env();
  if (!WEBHOOK_HOST || !WEBHOOK_PATH) {
    const err = new Error(
      'Webhook not configured — set N8N_WEBHOOK_HOST and N8N_WEBHOOK_PATH in .env'
    );
    err.code = 'WEBHOOK_NOT_CONFIGURED';
    throw err;
  }

  const label = 'n8n_webhook_production';
  let bearer = await getAccessToken(false);

  let response;
  try {
    response = await callWebhookOnce(WEBHOOK_PATH, bearer);
  } catch (err) {
    if (err.statusCode === 401 && TID_CLIENT_ID && TID_CLIENT_SECRET) {
      console.warn(
        '[Live Sync] Webhook 401 — refreshing Trimble ID token and retrying once'
      );
      invalidateTidToken();
      bearer = await getAccessToken(true);
      try {
        response = await callWebhookOnce(WEBHOOK_PATH, bearer);
      } catch (retryErr) {
        if (retryErr.statusCode === 401 || retryErr.statusCode === 403) {
          retryErr.code = 'WEBHOOK_HEADER_AUTH';
          retryErr.message = `Webhook header auth rejected: ${retryErr.message}`;
        }
        throw retryErr;
      }
    } else if (err.statusCode === 401 || err.statusCode === 403) {
      err.code = 'WEBHOOK_AUTH';
      throw err;
    } else {
      throw err;
    }
  }

  const items = normalizeControlRows(response.body);
  if (!items.length) {
    const err = new Error(`${label} returned no control rows`);
    err.code = 'EMPTY_ROWS';
    throw err;
  }
  if (items.length === 1) {
    const err = new Error(
      `${label} returned only 1 row — set Respond to Webhook to return all items as a JSON array`
    );
    err.code = 'PARTIAL_ROWS';
    throw err;
  }

  cacheItems(items);

  return buildResult({
    live: true,
    source: label,
    message: `Live webhook synced ${items.length} controls`,
    items,
    executionId: response.body?.executionId || null,
  });
}

function loadCachedSnapshot(priorErrors = []) {
  ensureWorkflowCacheSeeded();

  const candidates = [];
  if (!isAzureRuntime) candidates.push(LOCAL_CACHE_PATH);
  if (!isAzureRuntime) candidates.push(LOCAL_EXAMPLE_PATH);
  candidates.push(BUNDLED_EXAMPLE_PATH);

  for (const filePath of candidates) {
    const localData = readJsonFileIfPresent(filePath);
    if (!localData) continue;
    const items = normalizeControlRows(localData);
    if (!items.length) continue;
    let source = 'example_snapshot';
    if (filePath === LOCAL_CACHE_PATH) source = 'cached_snapshot';
    else if (filePath === BUNDLED_EXAMPLE_PATH && isAzureRuntime) {
      source = 'bundled_example_snapshot';
    }
    return buildResult({
      live: false,
      source,
      message:
        'Live fetch error, served snapshot' +
        (priorErrors.length ? `: ${priorErrors.join(' | ')}` : ''),
      items,
    });
  }

  const bundled = normalizeControlRows(initialWorkflowData);
  if (bundled.length) {
    return buildResult({
      live: false,
      source: 'bundled_initial_data',
      message:
        'Live and cache unavailable, served synthetic bundled snapshot' +
        (priorErrors.length ? `: ${priorErrors.join(' | ')}` : ''),
      items: bundled,
    });
  }

  const err = new Error(
    priorErrors.length
      ? priorErrors.join(' | ')
      : 'No live, cached, or bundled control data available'
  );
  err.code = 'NO_DATA';
  throw err;
}

export async function fetchLatestWorkflowData() {
  const errors = [];

  try {
    return await fetchFromProductionWebhook();
  } catch (err) {
    errors.push(`prod webhook: ${err.message}`);
    console.warn('[Live Sync] Production webhook failed:', err.message);
  }

  return loadCachedSnapshot(errors);
}

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export async function triggerIncompleteMailWebhook(payload) {
  const {
    MAIL_WEBHOOK_PATH,
    WEBHOOK_HOST,
    WEBHOOK_HEADER_NAME,
    WEBHOOK_HEADER_VALUE,
    TID_CLIENT_ID,
    TID_CLIENT_SECRET,
  } = env();

  if (!MAIL_WEBHOOK_PATH) {
    const err = new Error(
      'Mail webhook not configured — set N8N_MAIL_WEBHOOK_PATH in .env'
    );
    err.code = 'MAIL_NOT_CONFIGURED';
    throw err;
  }
  if (!payload?.ownerName || !Array.isArray(payload.controls) || !payload.controls.length) {
    const err = new Error('Mail payload must include ownerName and incomplete controls');
    err.code = 'MAIL_BAD_PAYLOAD';
    throw err;
  }

  let bearer = await getAccessToken(false);
  const headers = {
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
  };
  if (WEBHOOK_HEADER_NAME && WEBHOOK_HEADER_VALUE) {
    headers[WEBHOOK_HEADER_NAME] = WEBHOOK_HEADER_VALUE;
  }

  const postOnce = async (token) =>
    httpsRequest(MAIL_WEBHOOK_PATH, {
      method: 'POST',
      hostname: WEBHOOK_HOST,
      headers: { ...headers, Authorization: `Bearer ${token}` },
      body: payload,
      timeoutMs: 60000,
    });

  try {
    return await postOnce(bearer);
  } catch (err) {
    if (err.statusCode === 401 && TID_CLIENT_ID && TID_CLIENT_SECRET) {
      invalidateTidToken();
      bearer = await getAccessToken(true);
      return postOnce(bearer);
    }
    throw err;
  }
}

export function buildHealthPayload() {
  const {
    WORKFLOW_ID,
    N8N_HOST,
    WEBHOOK_HOST,
    WEBHOOK_PATH,
    WEBHOOK_TEST_PATH,
    MAIL_WEBHOOK_PATH,
    TID_CLIENT_ID,
    TID_CLIENT_SECRET,
    WEBHOOK_AUTH_STATIC,
    DASHBOARD_API_KEY,
  } = env();

  return {
    status: 'ok',
    workflowId: WORKFLOW_ID,
    webhookProduction: WEBHOOK_HOST && WEBHOOK_PATH
      ? `https://${WEBHOOK_HOST}${WEBHOOK_PATH}`
      : null,
    webhookTest: WEBHOOK_HOST && WEBHOOK_TEST_PATH
      ? `https://${WEBHOOK_HOST}${WEBHOOK_TEST_PATH}`
      : null,
    mailWebhook: MAIL_WEBHOOK_PATH
      ? /^https?:\/\//i.test(MAIL_WEBHOOK_PATH)
        ? MAIL_WEBHOOK_PATH
        : WEBHOOK_HOST
          ? `https://${WEBHOOK_HOST}${MAIL_WEBHOOK_PATH}`
          : MAIL_WEBHOOK_PATH
      : null,
    tidConfigured: Boolean(TID_CLIENT_ID && TID_CLIENT_SECRET),
    staticWebhookAuth: Boolean(WEBHOOK_AUTH_STATIC),
    dashboardApiKeyRequired: Boolean(DASHBOARD_API_KEY),
    targetUrl: N8N_HOST && WORKFLOW_ID
      ? `https://${N8N_HOST}/workflow/${WORKFLOW_ID}`
      : null,
    runtime: isAzureRuntime ? 'azure-functions' : 'local',
    time: new Date().toISOString(),
  };
}
