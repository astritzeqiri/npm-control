import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import axios from 'axios';
import { ingressOnly, isHostId } from './security.js';
import { initMqtt, getMqttConf, getClient, haTopics, publish, publishDiscoveryAndStateForHosts } from './mqtt.js';

const app = express();
app.disable('x-powered-by');
app.use(ingressOnly);
app.use(express.json({ limit: '64kb' }));

const OPTIONS_PATH = '/data/options.json';

function getOpts() {
  return JSON.parse(fs.readFileSync(OPTIONS_PATH, 'utf-8'));
}
function getMainDomain() {
  const opts = getOpts();
  return String(opts.main_domain || 'example.com').toLowerCase().trim();
}
function apiBase() {
  return getOpts().npm_base_url.replace(/\/$/, '');
}
function verifySSL() {
  return !!getOpts().verify_ssl;
}

let cachedAuth = { token: null, exp: 0 }; // exp in epoch seconds (0 if unknown)

function decodeJwtExp(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf-8'));
    return Number(payload.exp || 0);
  } catch {
    return 0;
  }
}

async function fetchJwtWithPassword() {
  const { auth } = getOpts();
  if (!auth.identity || !auth.secret) {
    throw new Error('NPM identity/secret not configured');
  }
  const https = await import('https');
  const res = await axios.post(
    `${apiBase()}/api/tokens`,
    { identity: auth.identity, secret: auth.secret },
    {
      timeout: 15000,
      maxRedirects: 0,
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    }
  ).catch((e) => {
    // Never rethrow the original error: it carries the credentials.
    throw new Error(`NPM sign-in failed (${e.response?.status || e.code || 'ERR'})`);
  });
  const token = res.data?.token;
  if (!token) throw new Error('NPM did not return a token');
  return token;
}

async function getAuthHeader(forceRefresh = false) {
  const { auth } = getOpts();

  if (!forceRefresh && cachedAuth.token) {
    const now = Math.floor(Date.now() / 1000);
    if (cachedAuth.exp === 0 || cachedAuth.exp > now + 60) {
      return { Authorization: `Bearer ${cachedAuth.token}` };
    }
  }

  let token;
  if (auth.mode === 'token' && auth.token) {
    token = auth.token;
  } else if (auth.mode === 'password') {
    token = await fetchJwtWithPassword();
  } else {
    throw new Error('Invalid auth configuration');
  }

  cachedAuth = { token, exp: decodeJwtExp(token) };
  return { Authorization: `Bearer ${token}` };
}

async function npmCall(method, path, body) {
  const https = await import('https');
  const doReq = async (headers) =>
    axios.request({
      method,
      url: `${apiBase()}${path}`,
      data: body,
      headers,
      timeout: 20000,
      maxRedirects: 0,
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    });

  // Request errors carry the access token, so only the status leaves this function.
  const fail = (e) => {
    const status = e.response?.status;
    const msg = `NPM ${method} ${path} failed (${status || e.code || 'ERR'})`;
    console.error(msg);
    return new Error(msg);
  };

  const headers = await getAuthHeader(false);
  try {
    return (await doReq(headers)).data;
  } catch (e) {
    if (e.response?.status !== 401) throw fail(e);
  }
  const freshHeaders = await getAuthHeader(true);
  try {
    return (await doReq(freshHeaders)).data;
  } catch (e) {
    throw fail(e);
  }
}

const npmGet  = (p)      => npmCall('GET', p);
const npmPut  = (p, b)   => npmCall('PUT', p, b);
const npmPost = (p, b={})=> npmCall('POST', p, b);

// ---------- MQTT / Home Assistant Discovery ----------

// ---------- Server-Sent Events (for live UI updates) ----------
const sseClients = new Set();

function sseBroadcast(eventName, data) {
  if (!sseClients.size) return;
  const payload = `event: ${eventName}\n` + `data: ${JSON.stringify(data)}\n\n`;
  try { console.log(`[SSE] Broadcast '${eventName}' to ${sseClients.size} client(s):`, data); } catch {}
  for (const res of sseClients) {
    try { res.write(payload); } catch {}
  }
}

// ---------- Simple change version for polling fallback ----------
let stateVersion = Date.now();
function bumpStateVersion(){ stateVersion = Date.now(); }
app.get('/version', (req, res) => { res.json({ v: stateVersion }); });

app.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  try { res.write('retry: 5000\n'); res.write(':ok\n\n'); } catch {}
  sseClients.add(res);
  try { console.log(`[SSE] Client connected. Active: ${sseClients.size}`); } catch {}
  const ping = setInterval(() => {
    try { res.write(':keepalive\n\n'); } catch {}
  }, 25000);
  req.on('close', () => {
    sseClients.delete(res);
    clearInterval(ping);
    try { console.log(`[SSE] Client disconnected. Active: ${sseClients.size}`); } catch {}
    try { res.end(); } catch {}
  });
});

// MQTT helpers moved to mqtt.js

async function fetchAllHosts() {
  return await npmGet('/api/nginx/proxy-hosts');
}

async function fetchHostById(id) {
  try {
    return await npmGet(`/api/nginx/proxy-hosts/${id}`);
  } catch {
    const all = await fetchAllHosts();
    return all.find(x => Number(x.id) === Number(id));
  }
}

function normalizeDomain(d) {
  return String(d || '').toLowerCase().trim();
}

function isLanDomain(d, mainDomain) {
  const suffix = `.lan.${mainDomain}`;
  return d === `lan.${mainDomain}` || d.endsWith(suffix);
}

function shouldDisableHost(host, opts) {
  if (!host || !host.enabled) return false;
  const domains = (host.domain_names || []).map(normalizeDomain);
  const mainDomain = opts.mainDomain;
  const haOut = `ha.out.${mainDomain}`;
  const hasHaOut = domains.includes(haOut);
  const hasLan = domains.some(d => isLanDomain(d, mainDomain));
  if (!opts.disableHaOut && hasHaOut) return false;
  if (!opts.disableLan && hasLan) return false;
  return true;
}

async function setHostEnabled(id, desiredEnabled) {
  if (desiredEnabled) {
    try { await npmPost(`/api/nginx/proxy-hosts/${id}/enable`); }
    catch { await npmPut(`/api/nginx/proxy-hosts/${id}`, { enabled: true }); }
  } else {
    try { await npmPost(`/api/nginx/proxy-hosts/${id}/disable`); }
    catch { await npmPut(`/api/nginx/proxy-hosts/${id}`, { enabled: false }); }
  }
  try {
    const t = haTopics(id);
    publish(t.state, desiredEnabled ? 'ON' : 'OFF', true, 1);
    sseBroadcast('state', { id, enabled: desiredEnabled, source: 'local' });
    setTimeout(async () => {
      try {
        const h2 = await fetchHostById(id);
        const enabled2 = !!(h2 && h2.enabled);
        publish(t.state, enabled2 ? 'ON' : 'OFF', true, 1);
        sseBroadcast('state', { id, enabled: enabled2, source: 'local' });
      } catch {}
    }, 500);
  } catch {}
}

// subscribeCommandWildcards handled in mqtt.js

// handleCommand handled in mqtt.js

// initMqtt handled in mqtt.js

// ---------- Minimal UI ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_PATH = path.join(PUBLIC_DIR, 'index.html');
app.use(express.static(PUBLIC_DIR, { index: false }));

app.get('/', async (req, res) => {
  try {
    const html = fs.readFileSync(INDEX_PATH, 'utf-8');
    res.type('html').send(html);
  } catch (e) {
    res.status(500).send('Unable to load application');
  }
});

app.get('/ui-config', (req, res) => {
  res.json({ mainDomain: getMainDomain() });
});

// Enable/Disable endpoints
// NOTE: More 5 routes
app.post('/toggle/all/disable', async (req, res) => {
  try {
    const hosts = await fetchAllHosts();
    const hostList = Array.isArray(hosts) ? hosts : hosts?.data;
    if (!Array.isArray(hostList)) {
      throw new Error('Unexpected proxy-hosts response');
    }
    const enabledHosts = hostList.filter(h => h && h.enabled);
    const opts = {
      disableHaOut: !!req.body?.disableHaOut,
      disableLan: !!req.body?.disableLan,
      mainDomain: getMainDomain()
    };
    const targets = enabledHosts.filter(h => shouldDisableHost(h, opts));
    const results = [];
    for (const h of targets) {
      const id = Number(h.id);
      if (!Number.isFinite(id)) {
        results.push({ id: h.id, ok: false, error: 'invalid id' });
        continue;
      }
      try {
        await setHostEnabled(id, false);
        results.push({ id, ok: true });
      } catch (e) {
        results.push({ id, ok: false, error: String(e?.message || e) });
      }
    }
    const failures = results.filter(r => !r.ok);
    res.json({ ok: true, total: targets.length, failed: failures.length, failures });
  } catch (e) {
    try { console.error('[toggle/all/disable]', e?.message || e); } catch {}
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post('/toggle/:id/:action', async (req, res) => {
  if (!isHostId(req.params.id)) return res.status(400).json({ error: 'Invalid host id' });
  const id = Number(req.params.id);
  const action = req.params.action;
  try {
    const desiredEnabled = action === 'enable';
    if (action !== 'enable' && action !== 'disable') {
      return res.status(400).json({ error: 'bad action' });
    }
    await setHostEnabled(id, desiredEnabled);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Token status/refresh
app.get('/auth/status', (req, res) => {
  res.json({ hasToken: !!cachedAuth.token, exp: cachedAuth.exp || 0 });
});
app.post('/auth/refresh', async (req, res) => {
  try {
    await getAuthHeader(true);
    res.json({ ok: true, exp: cachedAuth.exp || 0 });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Hosts JSON proxy (used by UI)
app.get('/hosts', async (req, res) => {
  try {
    const hosts = await npmGet('/api/nginx/proxy-hosts');
    res.json(hosts);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Certificates list (for SSL dropdown)
app.get('/certificates', async (req, res) => {
  try {
    const certs = await npmGet('/api/nginx/certificates');
    res.json(Array.isArray(certs) ? certs : []);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Create new proxy host
app.post('/proxy-hosts', async (req, res) => {
  try {
    const body = req.body || {};

    // Validate required fields
    if (!body.domain_names || !Array.isArray(body.domain_names) || body.domain_names.length === 0) {
      return res.status(400).json({ error: 'domain_names is required' });
    }
    if (!body.forward_host) {
      return res.status(400).json({ error: 'forward_host is required' });
    }
    if (!body.forward_port || body.forward_port < 1 || body.forward_port > 65535) {
      return res.status(400).json({ error: 'forward_port must be between 1 and 65535' });
    }

    // Build payload for NPM API
    const payload = {
      domain_names: body.domain_names,
      forward_scheme: body.forward_scheme || 'http',
      forward_host: body.forward_host,
      forward_port: Number(body.forward_port),
      certificate_id: body.certificate_id === 'new' ? 'new' : Number(body.certificate_id || 0),
      ssl_forced: !!body.ssl_forced,
      http2_support: !!body.http2_support,
      hsts_enabled: !!body.hsts_enabled,
      hsts_subdomains: !!body.hsts_subdomains,
      block_exploits: !!body.block_exploits,
      caching_enabled: !!body.caching_enabled,
      allow_websocket_upgrade: !!body.allow_websocket_upgrade,
      access_list_id: Number(body.access_list_id || 0),
      advanced_config: body.advanced_config || '',
      meta: body.meta || {},
      locations: body.locations || []
    };

    // Call NPM API to create proxy host
    const result = await npmPost('/api/nginx/proxy-hosts', payload);

    // Publish MQTT discovery for new host if MQTT is enabled
    try {
      const cfg = getMqttConf();
      const client = getClient();
      if (cfg.enabled && client && result && result.id) {
        await publishDiscoveryAndStateForHosts([result]);
      }
    } catch {}

    // Broadcast state update via SSE
    try {
      sseBroadcast('state', { id: result.id, enabled: result.enabled, source: 'local', action: 'created' });
      bumpStateVersion();
    } catch {}

    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

// Rediscovery endpoint
app.post('/ha/rediscover', async (req, res) => {
  try {
    const cfg = getMqttConf();
    const client = getClient();
    if (!cfg.enabled || !client) return res.status(400).json({ error: 'mqtt disabled' });
    const hosts = await fetchAllHosts();
    await publishDiscoveryAndStateForHosts(hosts);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

const LOCAL_CONFIG_PATH = path.join(__dirname, 'config.json');
const LOCAL_PACKAGE_PATH = path.join(__dirname, 'package.json');
const UPDATE_CHECK_URL = 'https://raw.githubusercontent.com/astritzeqiri/npm-control/master/config.json';

function normalizeVersion(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

function parseVersion(v) {
  const cleaned = normalizeVersion(v);
  if (!cleaned) return [];
  return cleaned.split('.').map((part) => {
    const num = parseInt(part, 10);
    return Number.isFinite(num) ? num : 0;
  });
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const av = pa[i] || 0;
    const bv = pb[i] || 0;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }
  return 0;
}

function getLocalVersion() {
  try {
    const cfg = JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, 'utf-8'));
    if (cfg && cfg.version) return String(cfg.version).trim();
  } catch {}
  try {
    const pkg = JSON.parse(fs.readFileSync(LOCAL_PACKAGE_PATH, 'utf-8'));
    if (pkg && pkg.version) return String(pkg.version).trim();
  } catch {}
  return '';
}

function getRemoteVersion(data) {
  if (!data) return '';
  if (typeof data.version === 'string' || typeof data.version === 'number') {
    return String(data.version).trim();
  }
  return '';
}

app.get('/update/check', async (req, res) => {
  try {
    const url = UPDATE_CHECK_URL;
    if (!url) {
      return res.json({ available: false, error: 'update_check_url not configured' });
    }
    const headers = {
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache'
    };
    const cacheBust = url.includes('?') ? '&t=' : '?t=';
    const fetchUrl = `${url}${cacheBust}${Date.now()}`;
    const remoteRes = await axios.get(fetchUrl, { timeout: 15000, headers });
    const remoteVersion = getRemoteVersion(remoteRes.data);
    if (!remoteVersion) {
      return res.json({ available: false, error: 'Unable to read remote version' });
    }
    const localVersion = getLocalVersion();
    if (!localVersion) {
      return res.json({ available: false, remoteVersion, error: 'Local version unavailable' });
    }
    const available = compareVersions(remoteVersion, localVersion) > 0;
    res.json({ available, localVersion, remoteVersion });
  } catch (e) {
    res.status(500).json({ available: false, error: String(e?.message || e) });
  }
});

const PORT = 8080;
app.listen(PORT, '0.0.0.0', () => console.log(`NPM Control JS listening on ${PORT}`));

initMqtt({
  getOpts,
  npmGet,
  npmPost,
  npmPut,
  sseBroadcast,
  bumpStateVersion
});


