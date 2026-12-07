'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { ACTIVE_EVENT } = require('./classifier');
const {
  getDb,
  searchFormasi,
  getFormasiById,
  getInstansiAudit,
  getInstansiDetail,
  getFilterOptions,
  searchProdiOptions,
  getGlobalStats,
  exportFormasiCsv
} = require('./db');
const { syncState, syncCasn, importPayload, pingSources } = require('./sync');

const HOST = '127.0.0.1';
const PORT = Number.parseInt(process.env.PORT || '3002', 10) || 3002;
const PUBLIC_DIR = path.resolve(path.join(__dirname, 'public'));
const FORCE_READ_ONLY =
  process.argv.includes('--read-only') ||
  ['1', 'true', 'yes'].includes(String(process.env.READ_ONLY || process.env.CASNHUB_READ_ONLY || '').toLowerCase());

const PROXY_HEADERS = [
  'cf-connecting-ip',
  'cf-ray',
  'cf-visitor',
  'cdn-loop',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'forwarded',
  'via'
];

/** Return true when request arrived through a tunnel/reverse proxy or non-loopback Host header. */
function isProxyOrTunnelRequest(req) {
  const headers = req.headers || {};
  for (const name of PROXY_HEADERS) {
    if (headers[name]) return true;
  }
  const rawHost = String(headers.host || '').trim().toLowerCase();
  if (!rawHost) return true;
  const hostname = rawHost.startsWith('[')
    ? rawHost.slice(0, rawHost.indexOf(']') + 1)
    : rawHost.split(':')[0];
  return hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '[::1]';
}

/** Determine whether mutating and local-probe endpoints must be blocked for this request. */
function isReadOnlyRequest(req) {
  return FORCE_READ_ONLY || isProxyOrTunnelRequest(req);
}

/** Reject sync/import/probe requests with 403 when serving in read-only or tunnel mode. */
function rejectIfReadOnly(req, res) {
  if (!isReadOnlyRequest(req)) return false;
  sendJson(res, 403, {
    success: false,
    readOnly: true,
    message: 'Endpoint dikunci (mode read-only / akses publik).'
  });
  return true;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let total = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new Error(`Payload melebihi batas ${Math.round(maxBytes / (1024 * 1024))} MB`));
        return;
      }
      if (chunks.length === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (err) {
        reject(new Error(`JSON tidak valid: ${err.message}`));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function sendFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
}

function extractFormasiFilters(sp) {
  return {
    event: sp.get('event') ?? ACTIVE_EVENT,
    q: sp.get('q') || '',
    search_scope: sp.get('search_scope') || 'bidang',
    instansi: sp.get('instansi') || '',
    placement: sp.get('placement') || '',
    jenjang: sp.get('jenjang') || '',
    prodi: sp.get('prodi') || '',
    provinsi: sp.get('provinsi') || '',
    jenis_formasi: sp.get('jenis_formasi') || '',
    str: sp.get('str') || '',
    disabilitas: sp.get('disabilitas') || '',
    gaji_min: sp.get('gaji_min') || '',
    sort: sp.get('sort') || 'kuota_desc',
    page: sp.get('page') || '1',
    limit: sp.get('limit') || '20'
  };
}

async function handleRequest(req, res) {
  const method = (req.method || 'GET').toUpperCase();
  const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;
  const sp = parsedUrl.searchParams;

  if (method === 'GET' && pathname === '/api/formasi') {
    const result = searchFormasi(extractFormasiFilters(sp));
    sendJson(res, 200, { success: true, ...result });
    return;
  }

  if (method === 'GET' && pathname === '/api/formasi/export.csv') {
    const csv = exportFormasiCsv(extractFormasiFilters(sp));
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="casnhub-2026-formasi.csv"',
      'Cache-Control': 'no-store'
    });
    res.end(csv);
    return;
  }

  if (method === 'GET' && pathname.startsWith('/api/formasi/')) {
    const id = decodeURIComponent(pathname.slice('/api/formasi/'.length)).replace(/\/+$/, '');
    if (!id || id.includes('/')) {
      sendJson(res, 404, { success: false, message: 'Formasi tidak ditemukan' });
      return;
    }
    const item = getFormasiById(id);
    if (!item) {
      sendJson(res, 404, { success: false, message: 'Formasi tidak ditemukan' });
      return;
    }
    sendJson(res, 200, { success: true, data: item });
    return;
  }

  if (method === 'GET' && pathname === '/api/instansi') {
    const event = sp.get('event') ?? ACTIVE_EVENT;
    const data = getInstansiAudit(event);
    sendJson(res, 200, { success: true, ...data });
    return;
  }

  if (method === 'GET' && pathname.startsWith('/api/instansi/')) {
    const slug = decodeURIComponent(pathname.slice('/api/instansi/'.length)).replace(/\/+$/, '');
    if (!slug || slug.includes('/')) {
      sendJson(res, 404, { success: false, message: 'Instansi tidak ditemukan' });
      return;
    }
    const event = sp.get('event') ?? ACTIVE_EVENT;
    const detail = getInstansiDetail(slug, event);
    if (!detail) {
      sendJson(res, 404, { success: false, message: 'Instansi tidak ditemukan' });
      return;
    }
    sendJson(res, 200, { success: true, ...detail });
    return;
  }

  if (method === 'GET' && pathname === '/api/options') {
    const event = sp.get('event') ?? ACTIVE_EVENT;
    sendJson(res, 200, { success: true, ...getFilterOptions(event) });
    return;
  }

  if (method === 'GET' && pathname === '/api/prodi') {
    const data = searchProdiOptions({
      event: sp.get('event') ?? ACTIVE_EVENT,
      q: sp.get('q') || '',
      bidang_q: sp.get('bidang_q') || '',
      instansi: sp.get('instansi') || '',
      placement: sp.get('placement') || '',
      jenjang: sp.get('jenjang') || '',
      provinsi: sp.get('provinsi') || '',
      jenis_formasi: sp.get('jenis_formasi') || '',
      str: sp.get('str') || '',
      disabilitas: sp.get('disabilitas') || '',
      gaji_min: sp.get('gaji_min') || '',
      limit: sp.get('limit') || '50'
    });
    sendJson(res, 200, { success: true, data });
    return;
  }

  if (method === 'GET' && pathname === '/api/status') {
    const event = sp.get('event') ?? ACTIVE_EVENT;
    const readOnly = isReadOnlyRequest(req);
    sendJson(res, 200, {
      success: true,
      readOnly,
      ...getGlobalStats(event),
      sync: readOnly ? { running: false, status: 'locked' } : syncState
    });
    return;
  }

  if (method === 'GET' && pathname === '/api/ping') {
    if (rejectIfReadOnly(req, res)) return;
    const result = await pingSources();
    sendJson(res, 200, { success: true, ...result });
    return;
  }

  if (method === 'GET' && pathname === '/api/sync/status') {
    if (rejectIfReadOnly(req, res)) return;
    sendJson(res, 200, { success: true, sync: syncState });
    return;
  }

  if (method === 'POST' && pathname === '/api/sync') {
    if (rejectIfReadOnly(req, res)) return;
    if (syncState.running) {
      sendJson(res, 409, {
        success: false,
        message: 'Proses sync masih berjalan.',
        sync: syncState
      });
      return;
    }
    let body = {};
    try {
      body = await readJsonBody(req, 65536);
    } catch {
      body = {};
    }
    const mode = String(body.mode || sp.get('mode') || 'auto').toLowerCase();
    const allowedModes = new Set(['auto', 'relay-cache', 'relay-live', 'direct']);
    const resolvedMode = allowedModes.has(mode) ? mode : 'auto';

    syncCasn({ mode: resolvedMode }).catch((err) => {
      console.error('[server] Background sync error:', err.message);
    });

    sendJson(res, 202, {
      success: true,
      message: `Sync CASN 2026 (${resolvedMode}) dimulai.`,
      sync: syncState
    });
    return;
  }

  if (method === 'POST' && pathname === '/api/import') {
    if (rejectIfReadOnly(req, res)) return;
    let body;
    try {
      body = await readJsonBody(req, 45 * 1024 * 1024);
    } catch (err) {
      sendJson(res, 400, { success: false, message: err.message });
      return;
    }
    try {
      const result = importPayload(body, 'json-import');
      sendJson(res, 200, { success: true, ...result, ...getGlobalStats(ACTIVE_EVENT) });
    } catch (err) {
      sendJson(res, 400, { success: false, message: err.message });
    }
    return;
  }

  if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
    return;
  }

  if (method === 'GET' && pathname.startsWith('/formasi/')) {
    sendFile(res, path.join(PUBLIC_DIR, 'detail.html'));
    return;
  }

  if (method === 'GET' && (pathname === '/instansi' || pathname === '/instansi/')) {
    sendFile(res, path.join(PUBLIC_DIR, 'instansi.html'));
    return;
  }

  if (method === 'GET' && pathname.startsWith('/instansi/')) {
    sendFile(res, path.join(PUBLIC_DIR, 'instansi-detail.html'));
    return;
  }

  if (method === 'GET') {
    const cleanRel = pathname.replace(/^\/+/, '');
    if (cleanRel && !cleanRel.includes('..')) {
      const candidate = path.join(PUBLIC_DIR, cleanRel);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        sendFile(res, candidate);
        return;
      }
    }
  }

  sendJson(res, 404, { success: false, message: 'Endpoint tidak ditemukan' });
}

function startServer() {
  getDb();
  const stats = getGlobalStats(ACTIVE_EVENT);

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[server] Unhandled error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { success: false, message: 'Internal Server Error' });
      }
    });
  });

  server.listen(PORT, HOST, () => {
    const modeTag = FORCE_READ_ONLY ? ' [READ-ONLY]' : ' [AUTO TUNNEL-LOCK]';
    console.log(
      `[CASNHub 2026 Lokal]${modeTag} http://${HOST}:${PORT} | ${stats.casnLiveRows.toLocaleString('id-ID')} formasi CASN (${stats.casnLiveKuota.toLocaleString('id-ID')} kuota, ${stats.casnLiveInstansi}/${stats.instansiTarget} instansi)`
    );
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
