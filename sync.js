'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { getDb, replaceAllFormasi, reclassifyAllInPlace, getGlobalStats } = require('./db');

const execFileAsync = promisify(execFile);

const SPF_URL = 'https://api-rekrutmen.bkn.go.id/portal/api/spf';
const SSCASN_LIST_URL = 'https://sscasn.bkn.go.id/daftar-formasi/';
const RELAY_PORT = Number.parseInt(process.env.RELAY_PORT || '9225', 10) || 9225;
const RELAY_HTTP = `http://127.0.0.1:${RELAY_PORT}`;
const RELAY_WS = `ws://127.0.0.1:${RELAY_PORT}/cdp`;
const ENSURE_RELAY_SCRIPT = path.resolve(__dirname, '..', 'scripts', 'ensure-relay.ps1');

const syncState = {
  running: false,
  mode: 'idle',
  status: 'idle',
  source: '',
  startedAt: null,
  finishedAt: null,
  totalRows: 0,
  casnRows: 0,
  casnKuota: 0,
  deltaKuota: 0,
  bknFetchedAt: null,
  error: null,
  message: ''
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchDirectFromBkn(timeoutMs = 15000) {
  const t0 = Date.now();
  const res = await fetch(SPF_URL, {
    headers: {
      Accept: 'application/json, text/plain, */*',
      Origin: 'https://sscasn.bkn.go.id',
      Referer: 'https://sscasn.bkn.go.id/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    },
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${res.statusText}) dari BKN API`);
  }

  const json = await res.json();
  if (!json || json.error !== false || !Array.isArray(json.data) || json.data.length === 0) {
    throw new Error(json?.message || 'Payload BKN API tidak valid atau kosong');
  }

  return {
    rows: json.data,
    source: 'direct',
    bknFetchedAt: new Date().toISOString(),
    ms: Date.now() - t0
  };
}

async function getRelayVersion(timeoutMs = 1500) {
  const res = await fetch(`${RELAY_HTTP}/json/version`, {
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    throw new Error(`Relay HTTP ${res.status}`);
  }
  return res.json();
}

async function ensureChromeRelayAvailable() {
  try {
    return await getRelayVersion(1500);
  } catch {
    if (fs.existsSync(ENSURE_RELAY_SCRIPT)) {
      try {
        await execFileAsync(
          'pwsh',
          ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ENSURE_RELAY_SCRIPT, '-Port', String(RELAY_PORT), '-WaitSec', '12'],
          { timeout: 15000 }
        );
      } catch {
        // Fallback check below will emit descriptive error
      }
      try {
        return await getRelayVersion(1500);
      } catch {
        // Fall through
      }
    }
    throw new Error(
      `AGY Chrome Relay (127.0.0.1:${RELAY_PORT}) belum terhubung. Pastikan Chrome terbuka dengan ekstensi 'agy relay' aktif.`
    );
  }
}

function createCdpClient(wsUrl, connectTimeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 1;
    const pending = new Map();
    let settled = false;

    const connectTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
        reject(new Error(`Timeout koneksi CDP WebSocket ke ${wsUrl}`));
      }
    }, connectTimeoutMs);

    function cleanupAll(err) {
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.rej(err);
      }
      pending.clear();
    }

    ws.onopen = () => {
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        resolve({
          send(method, params = {}, sessionId = null, timeoutMs = 20000) {
            const id = seq++;
            const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
            return new Promise((res, rej) => {
              const timer = setTimeout(() => {
                pending.delete(id);
                rej(new Error(`CDP timeout pada ${method}`));
              }, timeoutMs);
              pending.set(id, { res, rej, timer });
              ws.send(JSON.stringify(msg));
            });
          },
          close() {
            cleanupAll(new Error('CDP ditutup'));
            try {
              ws.close();
            } catch {
              // Ignore
            }
          }
        });
      }
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.rej(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          entry.res(msg.result);
        }
      }
    };

    ws.onerror = () => {
      const err = new Error('Koneksi CDP WebSocket error');
      if (!settled) {
        settled = true;
        clearTimeout(connectTimer);
        reject(err);
      } else {
        cleanupAll(err);
      }
    };

    ws.onclose = () => {
      cleanupAll(new Error('Koneksi CDP WebSocket terputus'));
    };
  });
}

async function cdpEvalValue(cdp, sessionId, expression, timeoutMs = 20000) {
  const res = await cdp.send(
    'Runtime.evaluate',
    {
      expression,
      awaitPromise: true,
      returnByValue: true
    },
    sessionId,
    timeoutMs
  );
  if (res?.exceptionDetails) {
    const desc =
      res.exceptionDetails.exception?.description ||
      res.exceptionDetails.text ||
      'Runtime.evaluate gagal';
    throw new Error(desc);
  }
  return res?.result?.value;
}

async function cdpEvalChunkedJson(cdp, sessionId, setupExpression, timeoutMs = 30000, chunkSize = 2000000) {
  try {
    const metaJson = await cdpEvalValue(cdp, sessionId, setupExpression, timeoutMs);
    const meta = JSON.parse(metaJson || '{}');
    if (!meta.ok) {
      throw new Error(meta.error || 'Gagal mengambil data dari browser tab');
    }
    const len = Number(meta.len || 0);
    if (len <= 0) {
      throw new Error('Data browser kosong (0 bytes)');
    }

    const parts = [];
    for (let offset = 0; offset < len; offset += chunkSize) {
      const slice = await cdpEvalValue(
        cdp,
        sessionId,
        `window.__casnhubExport.slice(${offset}, ${offset + chunkSize})`,
        15000
      );
      parts.push(slice || '');
    }

    return JSON.parse(parts.join(''));
  } finally {
    await cdpEvalValue(cdp, sessionId, 'delete window.__casnhubExport; true', 5000).catch(() => {});
  }
}

async function fetchViaChromeRelay({ mode = 'auto', liveTimeoutMs = 12000 } = {}) {
  const t0 = Date.now();
  await ensureChromeRelayAvailable();
  const cdp = await createCdpClient(RELAY_WS, 6000);
  let sessionId = null;
  let createdTargetId = null;

  try {
    const { targetInfos } = await cdp.send('Target.getTargets', {});
    const targets = Array.isArray(targetInfos) ? targetInfos : [];
    let sscasnTarget =
      targets.find((t) => /sscasn\.bkn\.go\.id\/daftar-formasi/i.test(t.url || '')) ||
      targets.find((t) => /sscasn\.bkn\.go\.id/i.test(t.url || ''));

    if (!sscasnTarget) {
      const created = await cdp.send('Target.createTarget', {
        url: SSCASN_LIST_URL,
        background: true
      });
      createdTargetId = created.targetId;
      sscasnTarget = { targetId: createdTargetId, url: SSCASN_LIST_URL };
      // Wait for SPA to finish initial hydration and IndexedDB cache fetch
      await sleep(5000);
    }

    const attached = await cdp.send('Target.attachToTarget', {
      targetId: sscasnTarget.targetId,
      flatten: true
    });
    sessionId = attached.sessionId;

    if (createdTargetId) {
      for (let i = 0; i < 12; i += 1) {
        const ready = await cdpEvalValue(
          cdp,
          sessionId,
          `document.readyState === 'complete'`,
          5000
        ).catch(() => false);
        if (ready) break;
        await sleep(1000);
      }
    }

    const setupExpr = `(async () => {
      const mode = ${JSON.stringify(mode)};
      const spfUrl = ${JSON.stringify(SPF_URL)};
      const liveTimeoutMs = ${Number(liveTimeoutMs) || 12000};

      async function readIdbCache() {
        const db = await new Promise((res, rej) => {
          const req = indexedDB.open('portal-sscasn', 1);
          req.onsuccess = () => res(req.result);
          req.onerror = () => rej(req.error || new Error('IndexedDB open error'));
        });
        try {
          if (!db.objectStoreNames.contains('kv')) return null;
          const raw = await new Promise((res, rej) => {
            const tx = db.transaction('kv', 'readonly');
            const req = tx.objectStore('kv').get('formasi-cache');
            req.onsuccess = () => res(req.result);
            req.onerror = () => rej(req.error || new Error('IndexedDB get error'));
          });
          if (!raw) return null;
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          const data = parsed?.state?.data;
          if (!Array.isArray(data) || data.length === 0) return null;
          return {
            data,
            fetchedAt: parsed?.state?.fetchedAt ? new Date(parsed.state.fetchedAt).toISOString() : null,
            wasString: typeof raw === 'string',
            parsed
          };
        } finally {
          db.close();
        }
      }

      async function writeIdbCache(data, nowMs) {
        try {
          const db = await new Promise((res, rej) => {
            const req = indexedDB.open('portal-sscasn', 1);
            req.onupgradeneeded = () => {
              if (!req.result.objectStoreNames.contains('kv')) {
                req.result.createObjectStore('kv');
              }
            };
            req.onsuccess = () => res(req.result);
            req.onerror = () => rej(req.error);
          });
          try {
            const prevRaw = await new Promise((res) => {
              const req = db.transaction('kv', 'readonly').objectStore('kv').get('formasi-cache');
              req.onsuccess = () => res(req.result);
              req.onerror = () => res(null);
            });
            const wasString = typeof prevRaw === 'string';
            const prevObj = prevRaw ? (wasString ? JSON.parse(prevRaw) : prevRaw) : { state: {}, version: 0 };
            const nextObj = {
              ...prevObj,
              state: { ...(prevObj.state || {}), data, fetchedAt: nowMs }
            };
            const toStore = wasString || !prevRaw ? JSON.stringify(nextObj) : nextObj;
            await new Promise((res, rej) => {
              const req = db.transaction('kv', 'readwrite').objectStore('kv').put(toStore, 'formasi-cache');
              req.onsuccess = () => res();
              req.onerror = () => rej(req.error);
            });
          } finally {
            db.close();
          }
        } catch {
          // Non-fatal if IndexedDB write fails
        }
      }

      let liveErr = null;
      if (mode === 'live' || mode === 'auto') {
        try {
          const res = await fetch(spfUrl, {
            cache: 'no-store',
            signal: AbortSignal.timeout(liveTimeoutMs)
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const json = await res.json();
          if (json && json.error === false && Array.isArray(json.data) && json.data.length > 0) {
            const nowMs = Date.now();
            await writeIdbCache(json.data, nowMs);
            const serialized = JSON.stringify({
              source: 'relay-live',
              fetchedAt: new Date(nowMs).toISOString(),
              rows: json.data
            });
            window.__casnhubExport = serialized;
            return JSON.stringify({ ok: true, len: serialized.length });
          }
          liveErr = json?.message || 'Payload BKN kosong';
        } catch (err) {
          liveErr = err?.message || 'Live fetch gagal';
        }
        if (mode === 'live') {
          return JSON.stringify({ ok: false, error: 'Live fetch via Chrome gagal: ' + liveErr });
        }
      }

      const cached = await readIdbCache();
      if (cached) {
        const serialized = JSON.stringify({
          source: 'relay-cache',
          fetchedAt: cached.fetchedAt,
          liveFallbackReason: liveErr,
          rows: cached.data
        });
        window.__casnhubExport = serialized;
        return JSON.stringify({ ok: true, len: serialized.length });
      }

      return JSON.stringify({
        ok: false,
        error: liveErr
          ? 'Live fetch gagal (' + liveErr + ') dan cache IndexedDB SSCASN masih kosong. Buka/muat ulang https://sscasn.bkn.go.id/daftar-formasi/ di Chrome.'
          : 'Cache IndexedDB portal-sscasn kosong. Muat https://sscasn.bkn.go.id/daftar-formasi/ di Chrome terlebih dahulu.'
      });
    })()`;

    const extracted = await cdpEvalChunkedJson(
      cdp,
      sessionId,
      setupExpr,
      Math.max(30000, liveTimeoutMs + 15000)
    );

    if (!Array.isArray(extracted.rows) || extracted.rows.length === 0) {
      throw new Error('Tidak ada baris data formasi dari Chrome Relay');
    }

    return {
      rows: extracted.rows,
      source: extracted.source || 'relay-cache',
      bknFetchedAt: extracted.fetchedAt || new Date().toISOString(),
      liveFallbackReason: extracted.liveFallbackReason || null,
      ms: Date.now() - t0
    };
  } finally {
    if (sessionId) {
      await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
    if (createdTargetId) {
      await cdp.send('Target.closeTarget', { targetId: createdTargetId }).catch(() => {});
    }
    cdp.close();
  }
}

function loadFromJsonFile(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  if (!fs.existsSync(resolved)) {
    throw new Error(`File JSON tidak ditemukan: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
  if (rows.length === 0) {
    throw new Error('File JSON tidak mengandung array formasi');
  }
  return {
    rows,
    source: 'json-file',
    bknFetchedAt: raw?.fetchedAt || new Date().toISOString(),
    ms: 0
  };
}

function importPayload(payload, source = 'json-import') {
  const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
  if (rows.length === 0) {
    throw new Error('Payload import kosong');
  }
  getDb();
  const res = replaceAllFormasi(rows, {
    source,
    bknFetchedAt: payload?.fetchedAt || new Date().toISOString()
  });
  return res;
}

async function syncCasn({ mode = 'auto', filePath = '' } = {}) {
  if (syncState.running) {
    throw new Error('Proses sync sedang berjalan.');
  }

  getDb();
  syncState.running = true;
  syncState.mode = mode;
  syncState.status = 'running';
  syncState.source = '';
  syncState.startedAt = new Date().toISOString();
  syncState.finishedAt = null;
  syncState.error = null;
  syncState.message =
    mode === 'relay-cache'
      ? 'Membaca snapshot lengkap dari IndexedDB Chrome SSCASN...'
      : mode === 'relay-live'
        ? 'Menarik data live BKN lewat Chrome Relay...'
        : mode === 'direct'
          ? 'Menghubungi API BKN secara langsung...'
          : 'Menarik data CASN 2026 (Direct API → fallback Chrome Relay)...';

  try {
    let fetched;
    let directFailReason = null;

    if (mode === 'file') {
      fetched = loadFromJsonFile(filePath);
    } else if (mode === 'direct') {
      fetched = await fetchDirectFromBkn(20000);
    } else if (mode === 'relay-live') {
      fetched = await fetchViaChromeRelay({ mode: 'live', liveTimeoutMs: 25000 });
    } else if (mode === 'relay-cache') {
      fetched = await fetchViaChromeRelay({ mode: 'cache', liveTimeoutMs: 0 });
    } else {
      // 'auto': fast direct probe (6s), fallback gracefully to Chrome relay (live -> cache)
      try {
        fetched = await fetchDirectFromBkn(6000);
      } catch (directErr) {
        directFailReason = directErr.message;
        syncState.message = `Direct API gagal (${directFailReason}) — beralih ke Chrome Relay...`;
        fetched = await fetchViaChromeRelay({ mode: 'auto', liveTimeoutMs: 12000 });
      }
    }

    syncState.message = `Mengindeks ${fetched.rows.length.toLocaleString('id-ID')} formasi ke SQLite FTS5...`;
    const dbRes = replaceAllFormasi(fetched.rows, {
      source: fetched.source,
      bknFetchedAt: fetched.bknFetchedAt
    });

    const deltaKuota = dbRes.newCasnKuota - dbRes.prevCasnKuota;
    const stats = getGlobalStats();

    syncState.source = fetched.source;
    syncState.totalRows = dbRes.newRows;
    syncState.casnRows = dbRes.newCasnRows;
    syncState.casnKuota = dbRes.newCasnKuota;
    syncState.deltaKuota = deltaKuota;
    syncState.bknFetchedAt = fetched.bknFetchedAt;
    syncState.status = 'done';
    syncState.finishedAt = new Date().toISOString();

    const sourceLabel =
      fetched.source === 'direct'
        ? 'Direct API BKN'
        : fetched.source === 'relay-live'
          ? 'Chrome Relay (Live Fetch)'
          : fetched.source === 'relay-cache'
            ? 'Chrome Relay (Cache SSCASN)'
            : fetched.source;
    const sec = (Math.max(50, fetched.ms) / 1000).toFixed(1);
    const deltaNote =
      dbRes.prevCasnKuota > 0 && deltaKuota !== 0
        ? ` • perubahan kuota ${deltaKuota > 0 ? '+' : ''}${deltaKuota.toLocaleString('id-ID')}`
        : '';

    syncState.message = `Sync sukses via ${sourceLabel} (${sec} dtk): ${dbRes.newCasnRows.toLocaleString('id-ID')} formasi CASN Nasional (${dbRes.newCasnKuota.toLocaleString('id-ID')} kuota, ${stats.casnLiveInstansi}/${stats.instansiTarget} instansi) + ${(dbRes.newRows - dbRes.newCasnRows).toLocaleString('id-ID')} Sekolah Rakyat${deltaNote}.`;

    return {
      ok: true,
      ...dbRes,
      source: fetched.source,
      directFailReason,
      liveFallbackReason: fetched.liveFallbackReason || null,
      ms: fetched.ms,
      message: syncState.message
    };
  } catch (err) {
    syncState.status = 'error';
    syncState.error = err.message;
    syncState.finishedAt = new Date().toISOString();
    syncState.message = `Sync gagal: ${err.message}`;
    throw err;
  } finally {
    syncState.running = false;
  }
}

async function pingSources() {
  const directPromise = (async () => {
    const t0 = Date.now();
    try {
      const res = await fetch(SPF_URL, {
        method: 'HEAD',
        headers: {
          Origin: 'https://sscasn.bkn.go.id',
          Referer: 'https://sscasn.bkn.go.id/'
        },
        signal: AbortSignal.timeout(5000)
      });
      return {
        ok: res.ok,
        status: res.status,
        ms: Date.now() - t0,
        error: res.ok ? null : `HTTP ${res.status}`
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        ms: Date.now() - t0,
        error: err.message
      };
    }
  })();

  const relayPromise = (async () => {
    const t0 = Date.now();
    try {
      const ver = await getRelayVersion(1800);
      const list = await fetch(`${RELAY_HTTP}/json/list`, {
        signal: AbortSignal.timeout(1800)
      }).then((r) => r.json());
      const tabs = Array.isArray(list) ? list : [];
      const sscasnTab = tabs.find((t) => /sscasn\.bkn\.go\.id/i.test(t.url || ''));

      let cacheCount = 0;
      let cacheFetchedAt = null;
      if (sscasnTab) {
        const cdp = await createCdpClient(RELAY_WS, 3000);
        let sessionId = null;
        try {
          const att = await cdp.send('Target.attachToTarget', {
            targetId: sscasnTab.id,
            flatten: true
          });
          sessionId = att.sessionId;
          const infoStr = await cdpEvalValue(
            cdp,
            sessionId,
            `(async () => {
              const db = await new Promise((res, rej) => {
                const req = indexedDB.open('portal-sscasn', 1);
                req.onsuccess = () => res(req.result);
                req.onerror = () => rej(req.error);
              });
              try {
                if (!db.objectStoreNames.contains('kv')) return JSON.stringify({ count: 0 });
                const raw = await new Promise((res) => {
                  const req = db.transaction('kv', 'readonly').objectStore('kv').get('formasi-cache');
                  req.onsuccess = () => res(req.result);
                  req.onerror = () => res(null);
                });
                const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
                return JSON.stringify({
                  count: Array.isArray(p?.state?.data) ? p.state.data.length : 0,
                  fetchedAt: p?.state?.fetchedAt ? new Date(p.state.fetchedAt).toISOString() : null
                });
              } finally { db.close(); }
            })()`,
            5000
          );
          const info = JSON.parse(infoStr || '{}');
          cacheCount = Number(info.count || 0);
          cacheFetchedAt = info.fetchedAt || null;
        } finally {
          if (sessionId) await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
          cdp.close();
        }
      }

      return {
        ok: true,
        ms: Date.now() - t0,
        browser: ver.Browser || 'Chrome',
        hasSscasnTab: Boolean(sscasnTab),
        cacheCount,
        cacheFetchedAt,
        error: null
      };
    } catch (err) {
      return {
        ok: false,
        ms: Date.now() - t0,
        browser: null,
        hasSscasnTab: false,
        cacheCount: 0,
        cacheFetchedAt: null,
        error: err.message
      };
    }
  })();

  const [directApi, chromeRelay] = await Promise.all([directPromise, relayPromise]);

  let summary = '';
  if (directApi.ok) {
    summary = `Direct API BKN siap (${directApi.ms} ms) — bisa Sync Live langsung tanpa browser.`;
  } else if (chromeRelay.ok && chromeRelay.cacheCount > 0) {
    summary = `Direct API dari CLI terblokir/timeout, namun Chrome Relay (${chromeRelay.browser}) siap dengan ${chromeRelay.cacheCount.toLocaleString('id-ID')} formasi di cache SSCASN — siap Sync Cepat < 2 dtk.`;
  } else if (chromeRelay.ok) {
    summary = `Chrome Relay (${chromeRelay.browser}) terhubung, tab SSCASN ${chromeRelay.hasSscasnTab ? 'terbuka (cache kosong)' : 'belum terbuka'}. Klik Sync Live untuk menarik via Chrome.`;
  } else {
    summary = 'Direct API gagal dan Chrome Relay belum aktif. Buka Chrome dengan ekstensi agy relay aktif.';
  }

  return {
    checkedAt: new Date().toISOString(),
    summary,
    directApi,
    chromeRelay
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const hasFlag = (flag) => args.includes(flag);
  const getArg = (flag, fallback = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
  };

  (async () => {
    if (hasFlag('--test')) {
      const ping = await pingSources();
      console.log(JSON.stringify(ping, null, 2));
      return;
    }

    if (hasFlag('--reclassify')) {
      const res = reclassifyAllInPlace();
      console.log(
        `[CASNHub Reclassify] ${res.updatedRows.toLocaleString('id-ID')} baris diproses (${res.casnRows.toLocaleString('id-ID')} CASN Nasional, ${res.casnKuota.toLocaleString('id-ID')} kursi).`
      );
      return;
    }

    const filePath = getArg('--file');
    const mode = filePath ? 'file' : getArg('--mode', 'auto');
    const res = await syncCasn({ mode, filePath });
    console.log(`[CASNHub Sync] ${res.message}`);
  })().catch((err) => {
    console.error('[CASNHub Sync ERROR]', err.message);
    process.exit(1);
  });
}

module.exports = {
  SPF_URL,
  syncState,
  syncCasn,
  importPayload,
  pingSources
};
