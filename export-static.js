'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { getDb, getAllMeta } = require('./db');
const {
  NATIONAL_TARGET_QUOTA,
  PHTC_TARGET_QUOTA,
  OTHER_PRIORITY_TARGET_QUOTA,
  ACTIVE_EVENT,
  INSTANSI_LIST,
  PLACEMENT_SCOPES,
  JENJANG_ORDER,
  classifyWilayahGroup
} = require('./classifier');

const PUBLIC_DIR = path.join(__dirname, 'public');
const DIST_DIR = path.join(__dirname, 'dist');
const DIST_DATA_DIR = path.join(DIST_DIR, 'data');

function safeJsonParse(str, fallback) {
  if (Array.isArray(str) || (str && typeof str === 'object')) return str;
  if (typeof str !== 'string' || !str.trim()) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

/** Intern unique primitive/JSON values into a lookup array and return its index. */
function createInterner(keyFn = (v) => String(v)) {
  const map = new Map();
  const list = [];
  return {
    list,
    intern(val) {
      const k = keyFn(val);
      if (map.has(k)) return map.get(k);
      const idx = list.length;
      map.set(k, idx);
      list.push(val);
      return idx;
    }
  };
}

function buildSnapshotPayload() {
  const db = getDb();
  const meta = getAllMeta();
  const builtAt = new Date().toISOString();

  const events = createInterner();
  const instansiNames = createInterner();
  const instansiSlugs = createInterner();
  const jenisPengadaan = createInterner();
  const jenisFormasi = createInterner();
  const groupPend = createInterner();
  const pendidikans = createInterner();
  const placements = createInterner((v) => v.join('\x00'));
  const provinsis = createInterner((v) => v[0]);
  const regionals = createInterner();
  const jobdescs = createInterner();
  const syarats = createInterner((v) => JSON.stringify(v));
  const prodis = createInterner((v) => `${v[0]}\x00${v[1]}\x00${v[2]}`);

  const prodiLinksByFormasi = new Map();
  for (const link of db.prepare('SELECT formasi_id, prodi_norm, prodi_nama, jenjang FROM formasi_pendidikan ORDER BY prodi_nama ASC').all()) {
    const pIdx = prodis.intern([link.prodi_norm || '', link.prodi_nama || '', link.jenjang || '']);
    let arr = prodiLinksByFormasi.get(link.formasi_id);
    if (!arr) {
      arr = [];
      prodiLinksByFormasi.set(link.formasi_id, arr);
    }
    arr.push(pIdx);
  }

  const rawRows = db.prepare('SELECT * FROM formasi').all();
  const rows = [];

  for (const r of rawRows) {
    const parsedSyarats = safeJsonParse(r.persyaratan_json, []);
    const jenjangArr = safeJsonParse(r.jenjang_json, []);
    const dealbreakersArr = safeJsonParse(r.dealbreakers_json, []);
    const provName = r.lokasi_provinsi || '';
    const wilGroup = provName ? classifyWilayahGroup(provName) : 'Lainnya';

    rows.push([
      r.id,
      r.event_id || '',
      r.rekrutmen_id || '',
      Number(r.periode || 1),
      events.intern(r.nama_event || ACTIVE_EVENT),
      instansiNames.intern(r.instansi || ''),
      instansiSlugs.intern(r.instansi_slug || ''),
      jenisPengadaan.intern(r.jenis_pengadaan || ''),
      jenisFormasi.intern(r.jenis_formasi || 'UMUM'),
      r.jabatan_kode || '',
      r.nama_jabatan || '',
      groupPend.intern(r.group_pendidikan || ''),
      pendidikans.intern(r.nama_pendidikan || ''),
      jenjangArr,
      Number(r.prodi_count || 0),
      r.lokasi_formasi || '',
      r.unit_eselon1 || '',
      r.unit_penempatan || '',
      placements.intern([r.placement_scope || 'UNIT_LOCKED', r.placement_label || '', r.placement_note || '']),
      r.lokasi_kabupaten || '',
      provinsis.intern([provName, wilGroup]),
      regionals.intern(r.regional_label || ''),
      Number(r.is_disabilitas) === 1 ? 1 : 0,
      Number(r.is_butuh_str) === 1 ? 1 : 0,
      Number(r.jumlah || 0),
      Number(r.usia_min || 0),
      Number(r.usia_max || 0),
      Number(r.penghasilan_min || 0),
      Number(r.penghasilan_max || 0),
      jobdescs.intern(r.jobdesc || ''),
      syarats.intern(parsedSyarats),
      dealbreakersArr,
      r.synced_at || '',
      prodiLinksByFormasi.get(r.id) || []
    ]);
  }

  return {
    v: 1,
    builtAt,
    activeEvent: ACTIVE_EVENT,
    nationalTarget: NATIONAL_TARGET_QUOTA,
    phtcTarget: PHTC_TARGET_QUOTA,
    otherPriorityTarget: OTHER_PRIORITY_TARGET_QUOTA,
    placementScopes: PLACEMENT_SCOPES,
    jenjangOrder: JENJANG_ORDER,
    meta: { ...meta, static_built_at: builtAt },
    registry: INSTANSI_LIST,
    events: events.list,
    instansiNames: instansiNames.list,
    instansiSlugs: instansiSlugs.list,
    jenisPengadaan: jenisPengadaan.list,
    jenisFormasi: jenisFormasi.list,
    groupPend: groupPend.list,
    pendidikans: pendidikans.list,
    placements: placements.list,
    provinsis: provinsis.list,
    regionals: regionals.list,
    jobdescs: jobdescs.list,
    syarats: syarats.list,
    prodis: prodis.list,
    rows
  };
}

/** Rewrite root-relative asset and navigation links in static HTML for subpath hosting compatibility. */
function transformHtmlForStatic(html) {
  return html
    .replace(/href="\/styles\.css"/g, 'href="./styles.css"')
    .replace(/href="\/instansi"/g, 'href="./instansi.html"')
    .replace(/href="\/"/g, 'href="./"')
    .replace(/<script src="\/shared\.js"><\/script>/g, '<script src="./static-api.js"></script>\n  <script src="./shared.js"></script>')
    .replace(/src="\/([a-z0-9._-]+\.js)"/gi, 'src="./$1"');
}

function copyPublicToDist() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DATA_DIR, { recursive: true });

  const entries = fs.readdirSync(PUBLIC_DIR, { withFileTypes: true });
  for (const ent of entries) {
    const srcPath = path.join(PUBLIC_DIR, ent.name);
    const dstPath = path.join(DIST_DIR, ent.name);

    if (ent.isDirectory()) {
      fs.cpSync(srcPath, dstPath, { recursive: true });
      continue;
    }

    if (ent.name.endsWith('.html')) {
      const rawHtml = fs.readFileSync(srcPath, 'utf8');
      fs.writeFileSync(dstPath, transformHtmlForStatic(rawHtml), 'utf8');
    } else if (ent.name === 'styles.css') {
      const rawCss = fs.readFileSync(srcPath, 'utf8').replace(/url\("\/fonts\//g, 'url("fonts/');
      fs.writeFileSync(dstPath, rawCss, 'utf8');
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }

  fs.writeFileSync(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');
}

function buildStaticSite() {
  const t0 = Date.now();
  copyPublicToDist();
  const payload = buildSnapshotPayload();
  const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const snapshotPath = path.join(DIST_DATA_DIR, 'snapshot.json');
  fs.writeFileSync(snapshotPath, jsonBuf);

  const gzipBytes = zlib.gzipSync(jsonBuf).length;
  const rawMb = (jsonBuf.length / 1048576).toFixed(2);
  const gzMb = (gzipBytes / 1048576).toFixed(2);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);

  console.log(
    `[CASNHub Static Build] OK (${elapsed}s) -> ${DIST_DIR}\n` +
      `  rows=${payload.rows.length.toLocaleString('id-ID')}, prodis=${payload.prodis.length.toLocaleString('id-ID')}, jobdescs=${payload.jobdescs.length}, syarats=${payload.syarats.length}\n` +
      `  snapshot.json: ${rawMb} MB raw / ${gzMb} MB gzip`
  );
  return { snapshotPath, rawBytes: jsonBuf.length, gzipBytes, rows: payload.rows.length };
}

if (require.main === module) {
  buildStaticSite();
}

module.exports = { buildStaticSite };
