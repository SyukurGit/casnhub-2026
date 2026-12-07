'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const {
  NATIONAL_TARGET_QUOTA,
  PHTC_TARGET_QUOTA,
  OTHER_PRIORITY_TARGET_QUOTA,
  ACTIVE_EVENT,
  INSTANSI_LIST,
  PLACEMENT_SCOPES,
  JENJANG_ORDER,
  normalizeWhitespace,
  getInstansiMeta,
  classifyWilayahGroup,
  normalizeBknRecord
} = require('./classifier');

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'casnhub.db');

let dbInstance = null;

function safeJsonParse(str, fallback) {
  if (Array.isArray(str) || (str && typeof str === 'object')) return str;
  if (typeof str !== 'string' || !str.trim()) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function getDb() {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS formasi (
      id TEXT PRIMARY KEY,
      event_id TEXT DEFAULT '',
      nama_event TEXT NOT NULL,
      rekrutmen_id TEXT DEFAULT '',
      instansi TEXT NOT NULL,
      instansi_slug TEXT NOT NULL,
      jenis_pengadaan TEXT DEFAULT '',
      jenis_formasi TEXT DEFAULT 'UMUM',
      periode INTEGER DEFAULT 1,
      jabatan_kode TEXT DEFAULT '',
      nama_jabatan TEXT NOT NULL,
      group_pendidikan TEXT DEFAULT '',
      nama_pendidikan TEXT DEFAULT '',
      jenjang_json TEXT DEFAULT '[]',
      jenjang_text TEXT DEFAULT '',
      prodi_count INTEGER DEFAULT 0,
      lokasi_formasi TEXT DEFAULT '',
      unit_eselon1 TEXT DEFAULT '',
      unit_penempatan TEXT DEFAULT '',
      placement_scope TEXT DEFAULT 'UNIT_LOCKED',
      placement_label TEXT DEFAULT '',
      placement_note TEXT DEFAULT '',
      lokasi_kabupaten TEXT DEFAULT '',
      city_key TEXT DEFAULT '',
      lokasi_provinsi TEXT DEFAULT '',
      regional_label TEXT DEFAULT '',
      is_disabilitas INTEGER DEFAULT 0,
      is_butuh_str INTEGER DEFAULT 0,
      jumlah INTEGER DEFAULT 0,
      usia_min INTEGER DEFAULT 0,
      usia_max INTEGER DEFAULT 0,
      penghasilan_min INTEGER DEFAULT 0,
      penghasilan_max INTEGER DEFAULT 0,
      jobdesc TEXT DEFAULT '',
      persyaratan_json TEXT DEFAULT '[]',
      persyaratan_text TEXT DEFAULT '',
      dealbreakers_json TEXT DEFAULT '[]',
      dealbreakers_text TEXT DEFAULT '',
      synced_at TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_f_event ON formasi(nama_event);
    CREATE INDEX IF NOT EXISTS idx_f_instansi ON formasi(instansi_slug);
    CREATE INDEX IF NOT EXISTS idx_f_scope ON formasi(placement_scope);
    CREATE INDEX IF NOT EXISTS idx_f_prov ON formasi(lokasi_provinsi);
    CREATE INDEX IF NOT EXISTS idx_f_jenis ON formasi(jenis_formasi);
    CREATE INDEX IF NOT EXISTS idx_f_jumlah ON formasi(jumlah DESC);
    CREATE INDEX IF NOT EXISTS idx_f_gaji ON formasi(penghasilan_max DESC);
    CREATE INDEX IF NOT EXISTS idx_f_prodi_cnt ON formasi(prodi_count ASC);
    CREATE INDEX IF NOT EXISTS idx_f_str ON formasi(is_butuh_str);
    CREATE INDEX IF NOT EXISTS idx_f_dis ON formasi(is_disabilitas);

    CREATE TABLE IF NOT EXISTS formasi_pendidikan (
      formasi_id TEXT NOT NULL,
      prodi_norm TEXT NOT NULL,
      prodi_nama TEXT NOT NULL,
      jenjang TEXT DEFAULT '',
      PRIMARY KEY (formasi_id, prodi_norm)
    );

    CREATE INDEX IF NOT EXISTS idx_fp_norm ON formasi_pendidikan(prodi_norm);
    CREATE INDEX IF NOT EXISTS idx_fp_jenjang ON formasi_pendidikan(jenjang);
    CREATE INDEX IF NOT EXISTS idx_fp_fid ON formasi_pendidikan(formasi_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS formasi_fts USING fts5(
      id UNINDEXED,
      nama_jabatan,
      instansi,
      lokasi_formasi,
      unit_penempatan,
      lokasi_kabupaten,
      lokasi_provinsi,
      nama_pendidikan,
      jenjang_text,
      jenis_formasi,
      placement_label,
      jobdesc,
      persyaratan_text,
      dealbreakers_text,
      tokenize='unicode61 remove_diacritics 2'
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  dbInstance = db;
  return dbInstance;
}

function getMeta(key) {
  const db = getDb();
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(String(key));
  return row ? row.value : null;
}

function setMeta(key, value) {
  const db = getDb();
  db.prepare(`
    INSERT INTO meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(String(key), value == null ? '' : String(value));
}

function getAllMeta() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM meta').all();
  const out = {};
  for (const row of rows) {
    out[row.key] = row.value;
  }
  return out;
}

function buildFtsQuery(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!cleaned) return '';

  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);

  if (tokens.length === 0) return '';
  return tokens.map((tok) => `"${tok}"*`).join(' ');
}

function writeNormalizedRows(db, normalized, metaUpdates = {}) {
  const insertFormasi = db.prepare(`
    INSERT INTO formasi (
      id, event_id, nama_event, rekrutmen_id, instansi, instansi_slug,
      jenis_pengadaan, jenis_formasi, periode, jabatan_kode, nama_jabatan,
      group_pendidikan, nama_pendidikan, jenjang_json, jenjang_text, prodi_count,
      lokasi_formasi, unit_eselon1, unit_penempatan,
      placement_scope, placement_label, placement_note,
      lokasi_kabupaten, city_key, lokasi_provinsi, regional_label,
      is_disabilitas, is_butuh_str, jumlah, usia_min, usia_max,
      penghasilan_min, penghasilan_max, jobdesc,
      persyaratan_json, persyaratan_text, dealbreakers_json, dealbreakers_text, synced_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?
    )
  `);

  const insertProdi = db.prepare(`
    INSERT OR IGNORE INTO formasi_pendidikan (formasi_id, prodi_norm, prodi_nama, jenjang)
    VALUES (?, ?, ?, ?)
  `);

  const insertFts = db.prepare(`
    INSERT INTO formasi_fts (
      id, nama_jabatan, instansi, lokasi_formasi, unit_penempatan,
      lokasi_kabupaten, lokasi_provinsi, nama_pendidikan, jenjang_text,
      jenis_formasi, placement_label, jobdesc, persyaratan_text, dealbreakers_text
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const setMetaStmt = db.prepare(`
    INSERT INTO meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  const eventsSet = new Set();
  let newCasnKuota = 0;
  let newCasnRows = 0;

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM formasi_pendidikan; DELETE FROM formasi_fts; DELETE FROM formasi;');

    for (const r of normalized) {
      eventsSet.add(r.nama_event);
      if (r.nama_event === ACTIVE_EVENT) {
        newCasnKuota += r.jumlah;
        newCasnRows += 1;
      }

      insertFormasi.run(
        r.id, r.event_id, r.nama_event, r.rekrutmen_id, r.instansi, r.instansi_slug,
        r.jenis_pengadaan, r.jenis_formasi, r.periode, r.jabatan_kode, r.nama_jabatan,
        r.group_pendidikan, r.nama_pendidikan, r.jenjang_json, r.jenjang_text, r.prodi_count,
        r.lokasi_formasi, r.unit_eselon1, r.unit_penempatan,
        r.placement_scope, r.placement_label, r.placement_note,
        r.lokasi_kabupaten, r.city_key, r.lokasi_provinsi, r.regional_label,
        r.is_disabilitas, r.is_butuh_str, r.jumlah, r.usia_min, r.usia_max,
        r.penghasilan_min, r.penghasilan_max, r.jobdesc,
        r.persyaratan_json, r.persyaratan_text, r.dealbreakers_json, r.dealbreakers_text, r.synced_at
      );

      for (const p of r.prodi_list) {
        insertProdi.run(r.id, p.prodi_norm, p.prodi_nama, p.jenjang);
      }

      insertFts.run(
        r.id, r.nama_jabatan, r.instansi, r.lokasi_formasi, r.unit_penempatan,
        r.lokasi_kabupaten, r.lokasi_provinsi, r.nama_pendidikan, r.jenjang_text,
        r.jenis_formasi, r.placement_label, r.jobdesc, r.persyaratan_text, r.dealbreakers_text
      );
    }

    setMetaStmt.run('last_total_rows', String(normalized.length));
    setMetaStmt.run('last_casn_rows', String(newCasnRows));
    setMetaStmt.run('last_casn_kuota', String(newCasnKuota));
    for (const [k, v] of Object.entries(metaUpdates)) {
      if (v != null) setMetaStmt.run(k, String(v));
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { newCasnKuota, newCasnRows, eventsCount: eventsSet.size };
}

function replaceAllFormasi(rawRows, { source = 'relay-cache', bknFetchedAt = null } = {}) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new Error('Payload BKN kosong (0 baris) — menolak menimpa database lokal.');
  }

  const db = getDb();
  const prevRow = db.prepare('SELECT COUNT(*) AS cnt FROM formasi').get();
  const prevCasn = db
    .prepare('SELECT COALESCE(SUM(jumlah), 0) AS kuota FROM formasi WHERE nama_event = ?')
    .get(ACTIVE_EVENT);
  const prevRows = Number(prevRow?.cnt || 0);
  const prevCasnKuota = Number(prevCasn?.kuota || 0);

  const syncedAt = new Date().toISOString();
  const normalized = [];
  for (const raw of rawRows) {
    if (!raw || !raw.id || !raw.nama_jabatan) continue;
    normalized.push(normalizeBknRecord(raw, syncedAt));
  }

  if (normalized.length === 0) {
    throw new Error('Tidak ada baris formasi valid di payload.');
  }

  const stats = writeNormalizedRows(db, normalized, {
    last_sync_at: syncedAt,
    last_sync_source: String(source),
    bkn_fetched_at: bknFetchedAt ? String(bknFetchedAt) : syncedAt
  });

  return {
    prevRows,
    newRows: normalized.length,
    prevCasnKuota,
    newCasnKuota: stats.newCasnKuota,
    newCasnRows: stats.newCasnRows,
    eventsCount: stats.eventsCount,
    syncedAt
  };
}

function reclassifyAllInPlace() {
  const db = getDb();
  const existing = db
    .prepare(`
      SELECT id, event_id, nama_event, rekrutmen_id, instansi, jenis_pengadaan,
             jenis_formasi, periode, jabatan_kode, nama_jabatan, group_pendidikan,
             nama_pendidikan, lokasi_formasi, is_disabilitas, is_butuh_str, jumlah,
             usia_min, usia_max, penghasilan_min, penghasilan_max, jobdesc,
             persyaratan_json, synced_at
      FROM formasi
    `)
    .all();

  if (existing.length === 0) {
    return { updatedRows: 0, casnRows: 0, casnKuota: 0 };
  }

  const fallbackSync = new Date().toISOString();
  const normalized = existing.map((row) =>
    normalizeBknRecord(
      {
        ...row,
        is_disabilitas: String(row.is_disabilitas ?? ''),
        is_butuh_str: Number(row.is_butuh_str) === 1 ? '1' : null,
        persyaratan: safeJsonParse(row.persyaratan_json, [])
      },
      row.synced_at || fallbackSync
    )
  );

  const stats = writeNormalizedRows(db, normalized, {});
  return {
    updatedRows: normalized.length,
    casnRows: stats.newCasnRows,
    casnKuota: stats.newCasnKuota
  };
}

function parseProdiQuery(rawProdi) {
  const clean = normalizeWhitespace(rawProdi);
  if (!clean) return null;
  const upper = clean.toUpperCase();
  const m = upper.match(/^(SLTA\/SMK|SLTA|SMA|SMK|DIPLOMA\s*(?:III|3|IV|4)|D-?(?:III|3|IV|4)|S-?[123]|PROFESI)\b(.*)$/);
  if (!m) {
    return { canonUpper: upper, targetJenjang: '', rest: upper, hasPrefix: false };
  }

  const rawPrefix = m[1].replace(/\s+/g, ' ');
  const rest = normalizeWhitespace(m[2] || '');
  let canonPrefix = rawPrefix;
  let targetJenjang = '';

  if (/^S-?1$/.test(rawPrefix)) {
    canonPrefix = 'S-1';
    targetJenjang = 'S-1';
  } else if (/^S-?2$/.test(rawPrefix)) {
    canonPrefix = 'S-2';
    targetJenjang = 'S-2';
  } else if (/^S-?3$/.test(rawPrefix)) {
    canonPrefix = 'S-3';
    targetJenjang = 'S-3';
  } else if (/^(D-?III|D-?3|DIPLOMA\s*(?:III|3))$/.test(rawPrefix)) {
    canonPrefix = 'D-III';
    targetJenjang = 'D-III';
  } else if (/^(D-?IV|D-?4|DIPLOMA\s*(?:IV|4))$/.test(rawPrefix)) {
    canonPrefix = 'D-IV';
    targetJenjang = 'D-IV';
  } else if (rawPrefix === 'PROFESI') {
    canonPrefix = 'PROFESI';
    targetJenjang = 'Profesi';
  } else {
    targetJenjang = 'SLTA/SMK';
  }

  const canonUpper = rest ? `${canonPrefix} ${rest}` : canonPrefix;
  return { canonUpper, targetJenjang, rest, hasPrefix: true };
}

function buildOrderClause(sort, hasFts) {
  const s = String(sort || 'kuota_desc');
  if (s === 'relevance' && hasFts) {
    return 'ORDER BY bm25(formasi_fts) ASC, v.jumlah DESC, v.penghasilan_max DESC';
  }
  if (s === 'gaji_desc') {
    return 'ORDER BY v.penghasilan_max DESC, v.penghasilan_min DESC, v.jumlah DESC';
  }
  if (s === 'gaji_asc') {
    return 'ORDER BY (CASE WHEN v.penghasilan_max <= 0 THEN 999999999 ELSE v.penghasilan_min END) ASC, v.jumlah DESC';
  }
  if (s === 'prodi_asc') {
    return 'ORDER BY (CASE WHEN v.prodi_count <= 0 THEN 9999 ELSE v.prodi_count END) ASC, v.jumlah DESC';
  }
  if (s === 'instansi_asc') {
    return 'ORDER BY v.instansi ASC, v.nama_jabatan ASC, v.jumlah DESC';
  }
  return 'ORDER BY v.jumlah DESC, v.penghasilan_max DESC, v.instansi ASC';
}

function buildWhereClause({
  event = ACTIVE_EVENT,
  q = '',
  search_scope = 'bidang',
  instansi = '',
  placement = '',
  jenjang = '',
  prodi = '',
  provinsi = '',
  jenis_formasi = '',
  str = '',
  disabilitas = '',
  gaji_min = ''
} = {}) {
  const ftsQuery = buildFtsQuery(q);
  const cleanScope = String(search_scope || 'bidang').toLowerCase();
  const conditions = [];
  const params = [];

  let fromClause = 'FROM formasi v';
  if (ftsQuery) {
    fromClause += ' JOIN formasi_fts f ON f.id = v.id';
    conditions.push('formasi_fts MATCH ?');
    let scopedFts = ftsQuery;
    if (cleanScope === 'bidang') {
      scopedFts = `{nama_jabatan nama_pendidikan}: ${ftsQuery}`;
    } else if (cleanScope === 'bidang_desc') {
      scopedFts = `{nama_jabatan nama_pendidikan jobdesc}: ${ftsQuery}`;
    }
    params.push(scopedFts);
  }

  const cleanEvent = normalizeWhitespace(event);
  if (cleanEvent && cleanEvent.toUpperCase() !== 'ALL') {
    conditions.push('v.nama_event = ?');
    params.push(cleanEvent);
  }

  const cleanInstansi = normalizeWhitespace(instansi);
  if (cleanInstansi) {
    const meta = getInstansiMeta(cleanInstansi);
    if (meta) {
      conditions.push('(v.instansi_slug = ? OR LOWER(v.instansi) = LOWER(?))');
      params.push(meta.slug, meta.api_name);
    } else {
      conditions.push('(v.instansi_slug = ? OR LOWER(v.instansi) = LOWER(?))');
      params.push(cleanInstansi.toLowerCase(), cleanInstansi);
    }
  }

  const cleanPlacement = normalizeWhitespace(placement).toUpperCase();
  if (cleanPlacement && PLACEMENT_SCOPES[cleanPlacement]) {
    conditions.push('v.placement_scope = ?');
    params.push(cleanPlacement);
  }

  const cleanJenjang = normalizeWhitespace(jenjang);
  if (cleanJenjang) {
    conditions.push('v.jenjang_json LIKE ?');
    params.push(`%"${cleanJenjang}"%`);
  }

  const parsedProdi = parseProdiQuery(prodi);
  if (parsedProdi) {
    if (parsedProdi.hasPrefix && parsedProdi.targetJenjang) {
      const db = getDb();
      const exactHit = db
        .prepare('SELECT 1 FROM formasi_pendidikan WHERE prodi_norm = ? LIMIT 1')
        .get(parsedProdi.canonUpper);

      if (exactHit) {
        conditions.push(
          'EXISTS (SELECT 1 FROM formasi_pendidikan fp WHERE fp.formasi_id = v.id AND (fp.prodi_norm = ? OR (fp.prodi_norm LIKE ? AND fp.jenjang = ?)))'
        );
        params.push(parsedProdi.canonUpper, '%SEMUA JURUSAN%', parsedProdi.targetJenjang);
      } else if (parsedProdi.rest) {
        conditions.push(
          'EXISTS (SELECT 1 FROM formasi_pendidikan fp WHERE fp.formasi_id = v.id AND fp.jenjang = ? AND (fp.prodi_norm LIKE ? OR fp.prodi_norm LIKE ?))'
        );
        params.push(parsedProdi.targetJenjang, `%${parsedProdi.rest}%`, '%SEMUA JURUSAN%');
      } else {
        conditions.push(
          'EXISTS (SELECT 1 FROM formasi_pendidikan fp WHERE fp.formasi_id = v.id AND fp.jenjang = ?)'
        );
        params.push(parsedProdi.targetJenjang);
      }
    } else {
      conditions.push(
        'EXISTS (SELECT 1 FROM formasi_pendidikan fp WHERE fp.formasi_id = v.id AND fp.prodi_norm LIKE ?)'
      );
      params.push(`%${parsedProdi.canonUpper}%`);
    }
  }

  const cleanProv = normalizeWhitespace(provinsi);
  if (cleanProv) {
    conditions.push('v.lokasi_provinsi = ?');
    params.push(cleanProv);
  }

  const cleanJenis = normalizeWhitespace(jenis_formasi).toUpperCase();
  if (cleanJenis) {
    conditions.push('v.jenis_formasi = ?');
    params.push(cleanJenis);
  }

  if (str === '1' || str === 'true') {
    conditions.push('v.is_butuh_str = 1');
  } else if (str === '0' || str === 'false') {
    conditions.push('v.is_butuh_str = 0');
  }

  if (disabilitas === '1' || disabilitas === 'true') {
    conditions.push('v.is_disabilitas = 1');
  }

  const minSalary = Number.parseInt(gaji_min, 10);
  if (Number.isFinite(minSalary) && minSalary > 0) {
    conditions.push('v.penghasilan_max >= ?');
    params.push(minSalary);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { fromClause, whereClause, params, ftsQuery };
}

function formatSummaryRow(row) {
  const meta = getInstansiMeta(row.instansi);
  return {
    id: row.id,
    nama_event: row.nama_event,
    instansi: row.instansi,
    instansi_slug: row.instansi_slug,
    instansi_singkatan: meta?.singkatan || '',
    instansi_logo: meta?.logo_url || '',
    instansi_portal_url: meta?.portal_url || '',
    instansi_pengumuman_url: meta?.pengumuman_url || meta?.portal_url || '',
    instansi_pengumuman_no: meta?.pengumuman_no || '',
    instansi_pdf_label: meta?.pdf_label || '',
    jenis_pengadaan: row.jenis_pengadaan,
    jenis_formasi: row.jenis_formasi,
    jabatan_kode: row.jabatan_kode,
    nama_jabatan: row.nama_jabatan,
    group_pendidikan: row.group_pendidikan,
    nama_pendidikan: row.nama_pendidikan,
    jenjang: safeJsonParse(row.jenjang_json, []),
    prodi_count: Number(row.prodi_count || 0),
    lokasi_formasi: row.lokasi_formasi,
    unit_eselon1: row.unit_eselon1,
    unit_penempatan: row.unit_penempatan,
    placement_scope: row.placement_scope,
    placement_label: row.placement_label,
    placement_note: row.placement_note,
    lokasi_kabupaten: row.lokasi_kabupaten,
    lokasi_provinsi: row.lokasi_provinsi,
    regional_label: row.regional_label,
    is_disabilitas: Number(row.is_disabilitas) === 1,
    is_butuh_str: Number(row.is_butuh_str) === 1,
    jumlah: Number(row.jumlah || 0),
    usia_min: Number(row.usia_min || 0),
    usia_max: Number(row.usia_max || 0),
    penghasilan_min: Number(row.penghasilan_min || 0),
    penghasilan_max: Number(row.penghasilan_max || 0),
    dealbreakers: safeJsonParse(row.dealbreakers_json, []),
    synced_at: row.synced_at
  };
}

function countMatching(db, filters) {
  const { fromClause, whereClause, params } = buildWhereClause(filters);
  const r = db
    .prepare(`SELECT COUNT(*) AS rows, COALESCE(SUM(v.jumlah), 0) AS kuota ${fromClause} ${whereClause}`)
    .get(...params);
  return { rows: Number(r?.rows || 0), kuota: Number(r?.kuota || 0) };
}

function computeFacets(db, filters = {}) {
  // 1. Placement scopes (excluding self placement)
  const pCtx = buildWhereClause({ ...filters, placement: '' });
  const pRows = db
    .prepare(`SELECT v.placement_scope AS scope, COUNT(*) AS rows, COALESCE(SUM(v.jumlah), 0) AS kuota ${pCtx.fromClause} ${pCtx.whereClause} GROUP BY v.placement_scope`)
    .all(...pCtx.params);
  const pMap = new Map(pRows.map((r) => [r.scope, { rows: Number(r.rows || 0), kuota: Number(r.kuota || 0) }]));
  const placements = Object.values(PLACEMENT_SCOPES).map((meta) => ({
    scope: meta.code,
    label: meta.label,
    shortLabel: meta.shortLabel,
    rows: pMap.get(meta.code)?.rows || 0,
    kuota: pMap.get(meta.code)?.kuota || 0
  }));

  // 2. Provinces / Wilayah (excluding self provinsi)
  const provCtx = buildWhereClause({ ...filters, provinsi: '' });
  const provWhere = provCtx.whereClause
    ? `${provCtx.whereClause} AND v.lokasi_provinsi != ''`
    : `WHERE v.lokasi_provinsi != ''`;
  const provinces = db
    .prepare(`SELECT v.lokasi_provinsi AS name, COUNT(*) AS rows, COALESCE(SUM(v.jumlah), 0) AS kuota ${provCtx.fromClause} ${provWhere} GROUP BY v.lokasi_provinsi ORDER BY CASE WHEN v.lokasi_provinsi = 'Aceh' THEN 0 ELSE 1 END, kuota DESC, v.lokasi_provinsi ASC`)
    .all(...provCtx.params)
    .map((r) => ({
      name: r.name,
      group: classifyWilayahGroup(r.name),
      rows: Number(r.rows || 0),
      kuota: Number(r.kuota || 0)
    }));

  // 3. Instansi (excluding self instansi)
  const insCtx = buildWhereClause({ ...filters, instansi: '' });
  const instansi = db
    .prepare(`SELECT v.instansi_slug, MIN(v.instansi) AS instansi, COUNT(*) AS rows, COUNT(DISTINCT v.nama_jabatan) AS jabatan_count, COALESCE(SUM(v.jumlah), 0) AS kuota ${insCtx.fromClause} ${insCtx.whereClause} GROUP BY v.instansi_slug ORDER BY kuota DESC, instansi ASC`)
    .all(...insCtx.params)
    .map((r) => {
      const meta = getInstansiMeta(r.instansi_slug || r.instansi);
      return {
        instansi_slug: r.instansi_slug,
        instansi: r.instansi,
        singkatan: meta?.singkatan || '',
        kategori: meta?.kategori || 'kementerian',
        logo_url: meta?.logo_url || '',
        rows: Number(r.rows || 0),
        jabatan_count: Number(r.jabatan_count || 0),
        kuota: Number(r.kuota || 0)
      };
    });

  // 4. Jenjang (excluding self jenjang) — single aggregate scan
  const jenCtx = buildWhereClause({ ...filters, jenjang: '' });
  const jenSelects = JENJANG_ORDER.map((lvl, idx) => {
    const safeLit = `%"${lvl}"%`;
    return `COALESCE(SUM(CASE WHEN v.jenjang_json LIKE '${safeLit}' THEN v.jumlah ELSE 0 END), 0) AS k_${idx}, COALESCE(SUM(CASE WHEN v.jenjang_json LIKE '${safeLit}' THEN 1 ELSE 0 END), 0) AS r_${idx}`;
  }).join(', ');
  const jenRow = db
    .prepare(`SELECT ${jenSelects} ${jenCtx.fromClause} ${jenCtx.whereClause}`)
    .get(...jenCtx.params);
  const jenjang = JENJANG_ORDER.map((lvl, idx) => ({
    name: lvl,
    kuota: Number(jenRow?.[`k_${idx}`] || 0),
    rows: Number(jenRow?.[`r_${idx}`] || 0)
  }));

  // 5. Jenis Formasi (excluding self jenis_formasi)
  const jfCtx = buildWhereClause({ ...filters, jenis_formasi: '' });
  const jenisFormasi = db
    .prepare(`SELECT v.jenis_formasi AS name, COUNT(*) AS rows, COALESCE(SUM(v.jumlah), 0) AS kuota ${jfCtx.fromClause} ${jfCtx.whereClause} GROUP BY v.jenis_formasi ORDER BY kuota DESC`)
    .all(...jfCtx.params)
    .map((r) => ({
      name: r.name,
      rows: Number(r.rows || 0),
      kuota: Number(r.kuota || 0)
    }));

  return { placements, provinces, instansi, jenjang, jenisFormasi };
}

function computeConflictDiagnostics(db, filters = {}, total = 0) {
  if (total > 0) {
    return { hasConflict: false, title: '', explanation: '', suggestions: [] };
  }

  const cleanPlacement = normalizeWhitespace(filters.placement).toUpperCase();
  const cleanProv = normalizeWhitespace(filters.provinsi);
  const cleanInstansi = normalizeWhitespace(filters.instansi);
  const cleanJenjang = normalizeWhitespace(filters.jenjang);
  const cleanProdi = normalizeWhitespace(filters.prodi);
  const cleanJenis = normalizeWhitespace(filters.jenis_formasi);
  const cleanQ = normalizeWhitespace(filters.q);
  const cleanScope = String(filters.search_scope || 'bidang').toLowerCase();
  const cleanEvent = normalizeWhitespace(filters.event || ACTIVE_EVENT);

  let title = 'Kombinasi filter tidak menemukan formasi (0 hasil)';
  let explanation =
    'Tidak ada formasi yang memenuhi seluruh kriteria secara bersamaan. Pilih salah satu perbaikan 1-klik di bawah untuk langsung membuka hasil yang tersedia.';

  const insMeta = cleanInstansi ? getInstansiMeta(cleanInstansi) : null;
  const insDisplay = insMeta ? insMeta.nama_display : cleanInstansi;

  // 1-5: Domain placement vs region contradictions
  if (cleanPlacement === 'NATIONAL_POOL' && cleanProv && !/^Nasional/i.test(cleanProv)) {
    title = 'Konflik Filter: Pool Nasional tidak memakai Provinsi Daerah';
    explanation = `Kamu memilih Pool Nasional (lokasi kantor fisik di seluruh RI ditentukan Pusat), namun memfilter wilayah "${cleanProv}". Formasi Pool Nasional hanya terdaftar pada wilayah pool nasional, bukan provinsi daerah.`;
  } else if (cleanPlacement === 'CLUSTER_CODE' && cleanProv && cleanProv !== 'Kode Kluster (Cek PDF)') {
    title = 'Konflik Filter: Kode Kluster Kemenimipas bukan Nama Provinsi';
    explanation = `Formasi Kode Kluster (Kemenimipas) di SSCASN memakai kode numerik tertutup (UPT 1..22 / Kanwil 1..7), sehingga tidak terindeks sebagai provinsi "${cleanProv}".`;
  } else if (cleanPlacement === 'GLOBAL_ROTATION' && cleanProv && cleanProv !== 'Nasional + Luar Negeri') {
    title = 'Konflik Filter: Rotasi Luar Negeri tidak dikunci per Provinsi';
    explanation = `Formasi Pusat + Rotasi LN (Kemenlu) mencakup kantor pusat Jakarta dan Perwakilan RI di luar negeri, bukan wilayah "${cleanProv}".`;
  } else if (cleanPlacement === 'HQ_ONLY' && cleanProv && cleanProv !== 'DKI Jakarta' && cleanProv !== 'Jawa Barat') {
    title = `Konflik Filter: Kantor Pusat tidak berada di "${cleanProv}"`;
    explanation = `Formasi Kantor Pusat pada CASN 2026 berlokasi di DKI Jakarta / Jabodetabek (Depok/Bogor), sehingga tidak tersedia di "${cleanProv}".`;
  } else if (cleanPlacement === 'REGIONAL_LOCKED' && cleanProv && /^(Nasional|Kode Kluster)/i.test(cleanProv)) {
    title = 'Konflik Filter: Provinsi/Regional vs Wilayah Pool Nasional';
    explanation = `Penempatan Provinsi/Regional memilih provinsi atau regional pulau tertentu, bukan pool "${cleanProv}".`;
  } else if (cleanInstansi) {
    // 6. Inspect real inventory of the selected instansi in current event
    const eventCond = cleanEvent && cleanEvent.toUpperCase() !== 'ALL' ? 'AND nama_event = ?' : '';
    const insArgs = cleanEvent && cleanEvent.toUpperCase() !== 'ALL'
      ? [insMeta ? insMeta.slug : cleanInstansi.toLowerCase(), cleanEvent]
      : [insMeta ? insMeta.slug : cleanInstansi.toLowerCase()];

    const invRows = db
      .prepare(`SELECT placement_scope, placement_label, lokasi_provinsi, jenjang_json FROM formasi WHERE instansi_slug = ? ${eventCond}`)
      .all(...insArgs);

    if (invRows.length === 0) {
      title = `${insDisplay} belum menayangkan formasi di event ini`;
      explanation = `Instansi ${insDisplay} saat ini masih 0 formasi pada "${cleanEvent}". Cek tab Audit 24 Instansi atau sync ulang secara berkala s.d. 9 Desember 2026.`;
    } else {
      const availScopes = [...new Set(invRows.map((r) => r.placement_label).filter(Boolean))];
      const availProvs = [...new Set(invRows.map((r) => r.lokasi_provinsi).filter(Boolean))];
      const availJenjangSet = new Set();
      for (const r of invRows) {
        for (const j of safeJsonParse(r.jenjang_json, [])) availJenjangSet.add(j);
      }
      const availJenjang = JENJANG_ORDER.filter((j) => availJenjangSet.has(j));

      if (cleanJenjang && !availJenjangSet.has(cleanJenjang)) {
        title = `${insDisplay} tidak membuka jenjang ${cleanJenjang}`;
        explanation = `Pada CASN 2026, ${insDisplay} hanya membuka jenjang: ${availJenjang.join(', ') || '-'}.`;
      } else if (cleanPlacement && !invRows.some((r) => r.placement_scope === cleanPlacement)) {
        const wantedLabel = PLACEMENT_SCOPES[cleanPlacement]?.label || cleanPlacement;
        title = `${insDisplay} tidak memakai sistem "${wantedLabel}"`;
        explanation = `Seluruh formasi di ${insDisplay} memakai sistem: ${availScopes.join(', ')}.`;
      } else if (cleanProv && !availProvs.includes(cleanProv)) {
        title = `${insDisplay} tidak membuka penempatan di "${cleanProv}"`;
        const previewProvs = availProvs.slice(0, 4).join(', ') + (availProvs.length > 4 ? `, +${availProvs.length - 4} wilayah lain` : '');
        explanation = `Lokasi yang tersedia di ${insDisplay}: ${previewProvs}.`;
      }
    }
  }

  // Generate 1-click recovery suggestions by dropping each active filter one by one
  const candidates = [];
  if (cleanProv) {
    candidates.push({ id: 'drop_prov', label: `Lepas wilayah "${cleanProv}"`, patch: { provinsi: '' } });
  }
  if (cleanPlacement) {
    const pLabel = PLACEMENT_SCOPES[cleanPlacement]?.shortLabel || cleanPlacement;
    candidates.push({ id: 'drop_placement', label: `Ganti penempatan "${pLabel}" → Semua`, patch: { placement: '' } });
  }
  if (cleanInstansi) {
    candidates.push({ id: 'drop_instansi', label: `Lepas instansi "${insMeta?.singkatan || insDisplay}"`, patch: { instansi: '' } });
  }
  if (cleanJenjang) {
    candidates.push({ id: 'drop_jenjang', label: `Lepas jenjang "${cleanJenjang}"`, patch: { jenjang: '' } });
  }
  if (cleanProdi) {
    candidates.push({ id: 'drop_prodi', label: `Lepas jurusan "${cleanProdi}"`, patch: { prodi: '' } });
  }
  if (cleanJenis) {
    candidates.push({ id: 'drop_jenis', label: `Lepas jenis "${cleanJenis}"`, patch: { jenis_formasi: '' } });
  }
  if (filters.str === '1' || filters.str === '0' || filters.disabilitas === '1') {
    candidates.push({ id: 'drop_syarat', label: 'Lepas filter Syarat & Akses', patch: { str: '', disabilitas: '', syaratFilter: '' } });
  }
  const minSalary = Number.parseInt(filters.gaji_min, 10);
  if (Number.isFinite(minSalary) && minSalary > 0) {
    const jt = (minSalary / 1000000).toFixed(1).replace(/\.0$/, '');
    candidates.push({ id: 'drop_gaji', label: `Lepas gaji minimal (Rp ${jt} jt)`, patch: { gaji_min: '' } });
  }
  if (cleanQ) {
    candidates.push({ id: 'drop_q', label: `Hapus kata bidang "${cleanQ}"`, patch: { q: '' } });
    if (cleanScope !== 'all') {
      candidates.push({
        id: 'expand_scope',
        label: `Cari "${cleanQ}" di semua teks (termasuk instansi/kantor)`,
        patch: { search_scope: 'all' }
      });
    }
  }

  const suggestions = [];
  for (const c of candidates) {
    const testRes = countMatching(db, { ...filters, ...c.patch });
    if (testRes.rows > 0) {
      suggestions.push({ ...c, rows: testRes.rows, kuota: testRes.kuota });
    }
  }

  suggestions.sort((a, b) => b.kuota - a.kuota || b.rows - a.rows);
  const topSuggestions = suggestions.slice(0, 5);

  if (candidates.length > 1) {
    topSuggestions.push({
      id: 'reset_all',
      label: 'Reset semua filter',
      patch: { _reset: true },
      rows: null,
      kuota: null
    });
  }

  return {
    hasConflict: true,
    title,
    explanation,
    suggestions: topSuggestions
  };
}

function searchFormasi(filters = {}) {
  const db = getDb();
  const safePage = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(5, Number.parseInt(filters.limit, 10) || 20));
  const offset = (safePage - 1) * safeLimit;
  const { fromClause, whereClause, params, ftsQuery } = buildWhereClause(filters);
  const orderClause = buildOrderClause(filters.sort, Boolean(ftsQuery));

  const aggRow = db
    .prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(v.jumlah), 0) AS totalKebutuhan ${fromClause} ${whereClause}`)
    .get(...params);

  const total = Number(aggRow?.total || 0);
  const totalKebutuhan = Number(aggRow?.totalKebutuhan || 0);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  const rows =
    total > 0
      ? db
          .prepare(`
            SELECT
              v.id, v.nama_event, v.instansi, v.instansi_slug, v.jenis_pengadaan, v.jenis_formasi,
              v.jabatan_kode, v.nama_jabatan, v.group_pendidikan, v.nama_pendidikan,
              v.jenjang_json, v.prodi_count, v.lokasi_formasi, v.unit_eselon1, v.unit_penempatan,
              v.placement_scope, v.placement_label, v.placement_note,
              v.lokasi_kabupaten, v.lokasi_provinsi, v.regional_label,
              v.is_disabilitas, v.is_butuh_str, v.jumlah, v.usia_min, v.usia_max,
              v.penghasilan_min, v.penghasilan_max, v.dealbreakers_json, v.synced_at
            ${fromClause}
            ${whereClause}
            ${orderClause}
            LIMIT ? OFFSET ?
          `)
          .all(...params, safeLimit, offset)
      : [];

  const includeFacets = filters.includeFacets !== false;
  const facets = includeFacets ? computeFacets(db, filters) : null;
  const diagnostics = computeConflictDiagnostics(db, filters, total);

  return {
    data: rows.map(formatSummaryRow),
    total,
    totalKebutuhan,
    page: safePage,
    limit: safeLimit,
    totalPages,
    facets,
    diagnostics
  };
}

function getFormasiById(id) {
  if (!id || typeof id !== 'string') return null;
  const db = getDb();
  const row = db.prepare('SELECT * FROM formasi WHERE id = ?').get(id.trim());
  if (!row) return null;

  const base = formatSummaryRow(row);
  const meta = getInstansiMeta(row.instansi);

  const rawPersyaratan = safeJsonParse(row.persyaratan_json, []);
  const persyaratan = [...rawPersyaratan];
  if (Number(row.is_butuh_str) === 1) {
    persyaratan.push({
      id: 'hardcode-str',
      nama: 'Surat Tanda Register (STR) Tenaga Kesehatan',
      mandatory: 1,
      wajib_label: 'Wajib Sesuai SE Dirjen SDM Kesehatan Nomor HK.02.02/F/4023/2026'
    });
  }
  if (String(row.jenis_formasi || '').toUpperCase() === 'PENYANDANG DISABILITAS') {
    persyaratan.push(
      {
        id: 'hardcode-penyandang-disabilitas',
        nama: 'Surat Keterangan Disabilitas dari Unit Kesehatan Pemerintah + Surat Disabilitas',
        mandatory: 1,
        jenis_formasi_id: 'penyandang-disabilitas',
        jenis_formasi_nama: 'PENYANDANG DISABILITAS'
      },
      {
        id: 'hardcode-video-disabilitas',
        nama: 'Link Video Disabilitas',
        mandatory: 1,
        jenis_formasi_id: 'penyandang-disabilitas',
        jenis_formasi_nama: 'PENYANDANG DISABILITAS'
      }
    );
  }

  const prodiList = db
    .prepare('SELECT prodi_nama, jenjang FROM formasi_pendidikan WHERE formasi_id = ? ORDER BY prodi_nama ASC')
    .all(row.id);

  // Siblings for Optimization / PermenPANRB 18/2026 Pasal 40 map
  const sibAgg = db
    .prepare(`
      SELECT COUNT(*) AS units, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      WHERE nama_event = ? AND instansi_slug = ? AND nama_jabatan = ? AND id != ?
    `)
    .get(row.nama_event, row.instansi_slug, row.nama_jabatan, row.id);

  const sibSamples = db
    .prepare(`
      SELECT id, lokasi_formasi, lokasi_provinsi, jenis_formasi, jumlah, placement_scope
      FROM formasi
      WHERE nama_event = ? AND instansi_slug = ? AND nama_jabatan = ? AND id != ?
      ORDER BY jumlah DESC, lokasi_formasi ASC
      LIMIT 15
    `)
    .all(row.nama_event, row.instansi_slug, row.nama_jabatan, row.id);

  return {
    ...base,
    event_id: row.event_id,
    rekrutmen_id: row.rekrutmen_id,
    periode: Number(row.periode || 1),
    jobdesc: row.jobdesc,
    persyaratan,
    prodi_list: prodiList,
    instansi_meta: meta || null,
    optimization_siblings: {
      otherUnitsCount: Number(sibAgg?.units || 0),
      otherUnitsKuota: Number(sibAgg?.kuota || 0),
      samples: sibSamples.map((s) => ({
        id: s.id,
        lokasi_formasi: s.lokasi_formasi,
        lokasi_provinsi: s.lokasi_provinsi,
        jenis_formasi: s.jenis_formasi,
        jumlah: Number(s.jumlah || 0),
        placement_scope: s.placement_scope
      }))
    }
  };
}

function getInstansiAudit(event = ACTIVE_EVENT) {
  const db = getDb();
  const cleanEvent = normalizeWhitespace(event);
  const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
  const whereEvent = isAll ? '' : 'WHERE nama_event = ?';
  const args = isAll ? [] : [cleanEvent];

  const aggRows = db
    .prepare(`
      SELECT
        instansi_slug,
        MIN(instansi) AS api_name,
        COUNT(*) AS rows,
        COALESCE(SUM(jumlah), 0) AS kuota_live,
        COUNT(DISTINCT lokasi_formasi) AS unique_lokasi,
        COUNT(DISTINCT nama_jabatan) AS unique_jabatan,
        MIN(CASE WHEN penghasilan_min > 0 THEN penghasilan_min END) AS min_gaji,
        MAX(penghasilan_max) AS max_gaji,
        SUM(CASE WHEN is_butuh_str = 1 THEN 1 ELSE 0 END) AS str_rows
      FROM formasi
      ${whereEvent}
      GROUP BY instansi_slug
    `)
    .all(...args);

  const scopeRows = db
    .prepare(`
      SELECT instansi_slug, placement_scope, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent}
      GROUP BY instansi_slug, placement_scope
    `)
    .all(...args);

  const scopeMap = new Map();
  for (const sr of scopeRows) {
    if (!scopeMap.has(sr.instansi_slug)) scopeMap.set(sr.instansi_slug, {});
    scopeMap.get(sr.instansi_slug)[sr.placement_scope] = Number(sr.kuota || 0);
  }

  const liveMap = new Map();
  for (const ar of aggRows) {
    liveMap.set(ar.instansi_slug, ar);
  }

  const merged = [];
  const seenSlugs = new Set();

  for (const reg of INSTANSI_LIST) {
    seenSlugs.add(reg.slug);
    const live = liveMap.get(reg.slug);
    const kuotaLive = Number(live?.kuota_live || 0);
    const target = reg.kuota_target_resmi;
    let syncStatus = 'pending';
    if (live && kuotaLive > 0) {
      if (target != null) {
        syncStatus = kuotaLive === target ? 'match' : 'partial';
      } else {
        syncStatus = 'live';
      }
    }

    merged.push({
      ...reg,
      rows: Number(live?.rows || 0),
      kuota_live: kuotaLive,
      unique_lokasi: Number(live?.unique_lokasi || 0),
      unique_jabatan: Number(live?.unique_jabatan || 0),
      min_gaji: Number(live?.min_gaji || 0),
      max_gaji: Number(live?.max_gaji || 0),
      str_rows: Number(live?.str_rows || 0),
      scope_breakdown: scopeMap.get(reg.slug) || {},
      sync_status: syncStatus,
      diff_from_target: target != null ? kuotaLive - target : null
    });
  }

  // Include non-24 instansi (e.g. Kementerian Sosial for Sekolah Rakyat when event != CASN Nasional)
  for (const ar of aggRows) {
    if (seenSlugs.has(ar.instansi_slug)) continue;
    merged.push({
      slug: ar.instansi_slug,
      api_name: ar.api_name,
      nama_display: ar.api_name,
      singkatan: '',
      kategori: 'kementerian',
      klaster_prioritas: 'Event Lainnya',
      kuota_target_resmi: null,
      default_placement_scope: 'UNIT_LOCKED',
      placement_summary: 'Instansi pada event seleksi non-CASN Nasional (Sekolah Rakyat).',
      catatan_kritis: '',
      logo_url: '',
      portal_url: 'https://sscasn.bkn.go.id/daftar-formasi',
      rows: Number(ar.rows || 0),
      kuota_live: Number(ar.kuota_live || 0),
      unique_lokasi: Number(ar.unique_lokasi || 0),
      unique_jabatan: Number(ar.unique_jabatan || 0),
      min_gaji: Number(ar.min_gaji || 0),
      max_gaji: Number(ar.max_gaji || 0),
      str_rows: Number(ar.str_rows || 0),
      scope_breakdown: scopeMap.get(ar.instansi_slug) || {},
      sync_status: 'live',
      diff_from_target: null
    });
  }

  const totalLiveRegistry = merged
    .filter((m) => seenSlugs.has(m.slug))
    .reduce((acc, m) => acc + m.kuota_live, 0);
  const liveRegistryItems = merged.filter((m) => seenSlugs.has(m.slug) && m.kuota_live > 0);
  const pendingRegistryItems = merged.filter((m) => seenSlugs.has(m.slug) && m.kuota_live === 0);

  return {
    event: isAll ? 'ALL' : cleanEvent,
    instansi: merged,
    reconciliation: {
      nationalTargetQuota: NATIONAL_TARGET_QUOTA,
      phtcTargetQuota: PHTC_TARGET_QUOTA,
      otherPriorityTargetQuota: OTHER_PRIORITY_TARGET_QUOTA,
      totalLiveRegistry,
      gapToTarget: Math.max(0, NATIONAL_TARGET_QUOTA - totalLiveRegistry),
      percentSynced: Math.round((totalLiveRegistry / NATIONAL_TARGET_QUOTA) * 1000) / 10,
      liveInstansiCount: liveRegistryItems.length,
      totalRegistryCount: INSTANSI_LIST.length,
      pendingInstansi: pendingRegistryItems.map((p) => ({
        slug: p.slug,
        singkatan: p.singkatan,
        nama_display: p.nama_display,
        klaster_prioritas: p.klaster_prioritas
      }))
    }
  };
}

function getInstansiDetail(slugOrName, event = ACTIVE_EVENT) {
  const db = getDb();
  const reg = getInstansiMeta(slugOrName);
  const targetSlug = reg ? reg.slug : String(slugOrName || '').trim().toLowerCase();

  const cleanEvent = normalizeWhitespace(event);
  const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
  const whereClause = isAll ? 'WHERE instansi_slug = ?' : 'WHERE instansi_slug = ? AND nama_event = ?';
  const args = isAll ? [targetSlug] : [targetSlug, cleanEvent];

  const agg = db
    .prepare(`
      SELECT
        MIN(instansi) AS api_name,
        COUNT(*) AS rows,
        COALESCE(SUM(jumlah), 0) AS kuota_live,
        COUNT(DISTINCT lokasi_formasi) AS unique_lokasi,
        COUNT(DISTINCT nama_jabatan) AS unique_jabatan,
        MIN(CASE WHEN penghasilan_min > 0 THEN penghasilan_min END) AS min_gaji,
        MAX(penghasilan_max) AS max_gaji,
        SUM(CASE WHEN is_butuh_str = 1 THEN 1 ELSE 0 END) AS str_rows,
        SUM(CASE WHEN is_disabilitas = 1 THEN jumlah ELSE 0 END) AS disabilitas_kuota
      FROM formasi
      ${whereClause}
    `)
    .get(...args);

  if (!reg && (!agg || Number(agg.rows || 0) === 0)) {
    return null;
  }

  const jabatanTop = db
    .prepare(`
      SELECT nama_jabatan, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota,
             MIN(CASE WHEN penghasilan_min > 0 THEN penghasilan_min END) AS min_gaji,
             MAX(penghasilan_max) AS max_gaji
      FROM formasi
      ${whereClause}
      GROUP BY nama_jabatan
      ORDER BY kuota DESC, rows DESC
      LIMIT 60
    `)
    .all(...args);

  const placementBreakdown = db
    .prepare(`
      SELECT placement_scope, placement_label, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereClause}
      GROUP BY placement_scope, placement_label
      ORDER BY kuota DESC
    `)
    .all(...args);

  const provinceBreakdown = db
    .prepare(`
      SELECT lokasi_provinsi, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereClause}
      GROUP BY lokasi_provinsi
      ORDER BY kuota DESC
      LIMIT 45
    `)
    .all(...args);

  const jenisBreakdown = db
    .prepare(`
      SELECT jenis_formasi, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereClause}
      GROUP BY jenis_formasi
      ORDER BY kuota DESC
    `)
    .all(...args);

  const groupPendBreakdown = db
    .prepare(`
      SELECT group_pendidikan, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereClause}
      GROUP BY group_pendidikan
      ORDER BY kuota DESC
    `)
    .all(...args);

  return {
    instansi: {
      ...(reg || {
        slug: targetSlug,
        api_name: agg.api_name,
        nama_display: agg.api_name,
        singkatan: '',
        kategori: 'kementerian',
        klaster_prioritas: '',
        kuota_target_resmi: null,
        default_placement_scope: 'UNIT_LOCKED',
        placement_summary: '',
        catatan_kritis: '',
        logo_url: '',
        portal_url: 'https://sscasn.bkn.go.id/daftar-formasi'
      }),
      rows: Number(agg?.rows || 0),
      kuota_live: Number(agg?.kuota_live || 0),
      unique_lokasi: Number(agg?.unique_lokasi || 0),
      unique_jabatan: Number(agg?.unique_jabatan || 0),
      min_gaji: Number(agg?.min_gaji || 0),
      max_gaji: Number(agg?.max_gaji || 0),
      str_rows: Number(agg?.str_rows || 0),
      disabilitas_kuota: Number(agg?.disabilitas_kuota || 0)
    },
    jabatanTop,
    placementBreakdown,
    provinceBreakdown,
    jenisBreakdown,
    groupPendBreakdown
  };
}

function getFilterOptions(event = ACTIVE_EVENT) {
  const db = getDb();
  const events = db
    .prepare(`
      SELECT nama_event, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      GROUP BY nama_event
      ORDER BY kuota DESC
    `)
    .all();

  const cleanEvent = normalizeWhitespace(event);
  const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
  const whereEvent = isAll ? '' : 'WHERE nama_event = ?';
  const args = isAll ? [] : [cleanEvent];

  const instansiCounts = db
    .prepare(`
      SELECT instansi_slug, MIN(instansi) AS instansi, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent}
      GROUP BY instansi_slug
      ORDER BY kuota DESC
    `)
    .all(...args);

  const provinces = db
    .prepare(`
      SELECT lokasi_provinsi AS name, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent ? `${whereEvent} AND` : 'WHERE'} lokasi_provinsi != ''
      GROUP BY lokasi_provinsi
      ORDER BY CASE WHEN lokasi_provinsi = 'Aceh' THEN 0 ELSE 1 END, kuota DESC, lokasi_provinsi ASC
    `)
    .all(...args)
    .map((p) => ({ ...p, group: classifyWilayahGroup(p.name) }));

  const jenisFormasi = db
    .prepare(`
      SELECT jenis_formasi AS name, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent}
      GROUP BY jenis_formasi
      ORDER BY kuota DESC
    `)
    .all(...args);

  const placements = db
    .prepare(`
      SELECT placement_scope AS scope, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent}
      GROUP BY placement_scope
      ORDER BY kuota DESC
    `)
    .all(...args);

  return {
    events,
    instansi: instansiCounts,
    provinces,
    jenisFormasi,
    placements: placements.map((p) => ({
      ...p,
      ...(PLACEMENT_SCOPES[p.scope] || { label: p.scope, shortLabel: p.scope, badgeText: p.scope })
    })),
    jenjang: JENJANG_ORDER
  };
}

function searchProdiOptions(filters = {}) {
  const db = getDb();
  const safeLimit = Math.min(100, Math.max(10, Number.parseInt(filters.limit, 10) || 50));
  const parsedProdi = parseProdiQuery(filters.q || '');

  const { fromClause, whereClause, params } = buildWhereClause({
    ...filters,
    q: filters.bidang_q || '',
    prodi: ''
  });

  const fpConds = [];
  const fpParams = [];
  const cleanJenjang = normalizeWhitespace(filters.jenjang);
  if (cleanJenjang) {
    fpConds.push("(fp.jenjang = ? OR fp.jenjang = '')");
    fpParams.push(cleanJenjang);
  }
  if (parsedProdi) {
    if (parsedProdi.targetJenjang && parsedProdi.rest) {
      fpConds.push(
        "(fp.prodi_norm LIKE ? OR (fp.jenjang = ? AND (fp.prodi_norm LIKE ? OR fp.prodi_norm LIKE '%SEMUA JURUSAN%')))"
      );
      fpParams.push(`%${parsedProdi.canonUpper}%`, parsedProdi.targetJenjang, `%${parsedProdi.rest}%`);
    } else if (parsedProdi.targetJenjang && !parsedProdi.rest) {
      fpConds.push('fp.jenjang = ?');
      fpParams.push(parsedProdi.targetJenjang);
    } else {
      fpConds.push('fp.prodi_norm LIKE ?');
      fpParams.push(`%${parsedProdi.canonUpper}%`);
    }
  }

  const fpWhere = fpConds.length > 0 ? `WHERE ${fpConds.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT fp.prodi_norm, MIN(fp.prodi_nama) AS prodi_nama, MIN(fp.jenjang) AS jenjang,
             COUNT(DISTINCT fp.formasi_id) AS formasi_count,
             COALESCE(SUM(matched.jumlah), 0) AS total_kuota
      FROM formasi_pendidikan fp
      JOIN (SELECT v.id, v.jumlah ${fromClause} ${whereClause}) matched ON matched.id = fp.formasi_id
      ${fpWhere}
      GROUP BY fp.prodi_norm
      ORDER BY total_kuota DESC, formasi_count DESC, fp.prodi_norm ASC
      LIMIT ?
    `)
    .all(...params, ...fpParams, safeLimit);

  return rows;
}

function getGlobalStats(event = ACTIVE_EVENT) {
  const db = getDb();
  const cleanEvent = normalizeWhitespace(event);
  const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
  const whereEvent = isAll ? '' : 'WHERE nama_event = ?';
  const args = isAll ? [] : [cleanEvent];

  const row = db
    .prepare(`
      SELECT
        COUNT(*) AS totalRows,
        COALESCE(SUM(jumlah), 0) AS totalKuota,
        COUNT(DISTINCT instansi_slug) AS instansiLive,
        MAX(penghasilan_max) AS maxGaji,
        ROUND(AVG(CASE WHEN penghasilan_max > 0 THEN penghasilan_max END)) AS avgGajiMax,
        COUNT(DISTINCT CASE WHEN lokasi_provinsi != '' THEN lokasi_provinsi END) AS provinceCount
      FROM formasi
      ${whereEvent}
    `)
    .get(...args);

  const prodiRow = db
    .prepare(
      isAll
        ? 'SELECT COUNT(DISTINCT prodi_norm) AS cnt FROM formasi_pendidikan'
        : 'SELECT COUNT(DISTINCT fp.prodi_norm) AS cnt FROM formasi_pendidikan fp JOIN formasi f ON f.id = fp.formasi_id WHERE f.nama_event = ?'
    )
    .get(...args);

  const casnRow = db
    .prepare('SELECT COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota, COUNT(DISTINCT instansi_slug) AS instansiLive FROM formasi WHERE nama_event = ?')
    .get(ACTIVE_EVENT);

  const scopeRows = db
    .prepare(`
      SELECT placement_scope, COUNT(*) AS rows, COALESCE(SUM(jumlah), 0) AS kuota
      FROM formasi
      ${whereEvent}
      GROUP BY placement_scope
    `)
    .all(...args);

  const scopeCounts = {};
  for (const s of scopeRows) {
    scopeCounts[s.placement_scope] = { rows: Number(s.rows || 0), kuota: Number(s.kuota || 0) };
  }

  return {
    event: isAll ? 'ALL' : cleanEvent,
    totalRows: Number(row?.totalRows || 0),
    totalKuota: Number(row?.totalKuota || 0),
    instansiLive: Number(row?.instansiLive || 0),
    instansiTarget: INSTANSI_LIST.length,
    nationalTarget: NATIONAL_TARGET_QUOTA,
    casnLiveRows: Number(casnRow?.rows || 0),
    casnLiveKuota: Number(casnRow?.kuota || 0),
    casnLiveInstansi: Number(casnRow?.instansiLive || 0),
    maxGaji: Number(row?.maxGaji || 0),
    avgGajiMax: Number(row?.avgGajiMax || 0),
    provinceCount: Number(row?.provinceCount || 0),
    uniqueProdiCount: Number(prodiRow?.cnt || 0),
    scopeCounts,
    meta: getAllMeta()
  };
}

function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportFormasiCsv(filters = {}) {
  const db = getDb();
  const { fromClause, whereClause, params, ftsQuery } = buildWhereClause(filters);
  const orderClause = buildOrderClause(filters.sort, Boolean(ftsQuery));

  const rows = db
    .prepare(`
      SELECT
        v.instansi, v.nama_jabatan, v.jumlah, v.jenis_formasi,
        v.placement_label, v.lokasi_provinsi, v.lokasi_formasi,
        v.group_pendidikan, v.prodi_count, v.nama_pendidikan,
        v.penghasilan_min, v.penghasilan_max, v.usia_min, v.usia_max,
        v.is_butuh_str, v.dealbreakers_text
      ${fromClause}
      ${whereClause}
      ${orderClause}
      LIMIT 25000
    `)
    .all(...params);

  const header = [
    'Instansi',
    'Jabatan',
    'Kuota',
    'Jenis Formasi',
    'Sistem Penempatan',
    'Provinsi / Wilayah',
    'Lokasi Penempatan',
    'Jenjang',
    'Jumlah Prodi',
    'Kualifikasi Pendidikan',
    'Gaji Min',
    'Gaji Max',
    'Usia Min',
    'Usia Max',
    'Wajib STR',
    'Syarat Kritis'
  ].join(',');

  const lines = [header];
  for (const r of rows) {
    lines.push(
      [
        r.instansi,
        r.nama_jabatan,
        r.jumlah,
        r.jenis_formasi,
        r.placement_label,
        r.lokasi_provinsi,
        r.lokasi_formasi,
        r.group_pendidikan,
        r.prodi_count,
        r.nama_pendidikan,
        r.penghasilan_min,
        r.penghasilan_max,
        r.usia_min,
        r.usia_max,
        Number(r.is_butuh_str) === 1 ? 'Ya' : 'Tidak',
        r.dealbreakers_text
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

module.exports = {
  DB_PATH,
  getDb,
  getMeta,
  setMeta,
  getAllMeta,
  replaceAllFormasi,
  reclassifyAllInPlace,
  searchFormasi,
  getFormasiById,
  getInstansiAudit,
  getInstansiDetail,
  getFilterOptions,
  searchProdiOptions,
  getGlobalStats,
  exportFormasiCsv
};
