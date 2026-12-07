'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, 'data');
const CITIES_PATH = path.join(DATA_DIR, 'indonesia-cities.json');
const INSTANSI_PATH = path.join(DATA_DIR, 'instansi-2026.json');

const registryRaw = JSON.parse(fs.readFileSync(INSTANSI_PATH, 'utf8'));
const NATIONAL_TARGET_QUOTA = Number(registryRaw.national_target_quota || 154052);
const PHTC_TARGET_QUOTA = Number(registryRaw.phtc_target_quota || 118208);
const OTHER_PRIORITY_TARGET_QUOTA = Number(registryRaw.other_priority_target_quota || 35844);
const ACTIVE_EVENT = String(registryRaw.active_event || 'Seleksi CASN Nasional 2026');
const INSTANSI_LIST = Array.isArray(registryRaw.instansi) ? registryRaw.instansi : [];

const INSTANSI_BY_SLUG = new Map();
const INSTANSI_BY_KEY = new Map();

function normalizeWhitespace(str) {
  return String(str || '').trim().replace(/\s+/g, ' ');
}

function slugify(str) {
  return normalizeWhitespace(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

for (const item of INSTANSI_LIST) {
  INSTANSI_BY_SLUG.set(item.slug, item);
  INSTANSI_BY_KEY.set(normalizeWhitespace(item.api_name).toLowerCase(), item);
  INSTANSI_BY_KEY.set(normalizeWhitespace(item.nama_display).toLowerCase(), item);
  if (item.singkatan) {
    INSTANSI_BY_KEY.set(normalizeWhitespace(item.singkatan).toLowerCase(), item);
  }
  for (const alias of item.aliases || []) {
    INSTANSI_BY_KEY.set(normalizeWhitespace(alias).toLowerCase(), item);
  }
}

function getInstansiMeta(nameOrSlug) {
  const clean = normalizeWhitespace(nameOrSlug);
  if (!clean) return null;
  return INSTANSI_BY_SLUG.get(clean) || INSTANSI_BY_KEY.get(clean.toLowerCase()) || null;
}

function getInstansiSlug(name) {
  const meta = getInstansiMeta(name);
  return meta ? meta.slug : slugify(name);
}

const PLACEMENT_SCOPES = {
  UNIT_LOCKED: {
    code: 'UNIT_LOCKED',
    label: 'Kunci Kantor / UPT',
    shortLabel: 'Kunci Kantor/UPT',
    badgeText: '📍 Kunci Kantor/UPT'
  },
  REGIONAL_LOCKED: {
    code: 'REGIONAL_LOCKED',
    label: 'Kunci Provinsi / Regional',
    shortLabel: 'Provinsi/Regional',
    badgeText: '🗺️ Provinsi/Regional'
  },
  CLUSTER_CODE: {
    code: 'CLUSTER_CODE',
    label: 'Kode Kluster Tertutup',
    shortLabel: 'Kode Kluster',
    badgeText: '🧩 Kode Kluster'
  },
  NATIONAL_POOL: {
    code: 'NATIONAL_POOL',
    label: 'Pool Nasional / Eselon I',
    shortLabel: 'Pool Nasional',
    badgeText: '🇮🇩 Pool Nasional'
  },
  HQ_ONLY: {
    code: 'HQ_ONLY',
    label: 'Kantor Pusat / Unit Utama',
    shortLabel: 'Kantor Pusat',
    badgeText: '🏢 Kantor Pusat'
  },
  GLOBAL_ROTATION: {
    code: 'GLOBAL_ROTATION',
    label: 'Pusat + Rotasi LN',
    shortLabel: 'Rotasi LN',
    badgeText: '🌍 Pusat + Rotasi LN'
  }
};

// ======================= PENDIDIKAN & JENJANG =======================

const JENJANG_ORDER = [
  'SLTA/SMK',
  'D-III',
  'D-IV',
  'S-1',
  'Profesi',
  'S-2',
  'Subspesialis',
  'S-3'
];

function detectJenjangToken(token) {
  const upper = normalizeWhitespace(token).toUpperCase();
  if (!upper) return '';
  if (/\bSUB[\s-]*SPESIALIS\b/.test(upper)) return 'Subspesialis';
  if (/^(S-?3|DOKTOR)\b|\bS-?3\b/.test(upper)) return 'S-3';
  if (/^(S-?2|MAGISTER|PASCA\s*SARJANA|SPESIALIS)\b|\bS-?2\b/.test(upper)) return 'S-2';
  if (/^(PROFESI|DOKTER|NERS|APOTEKER|BIDAN|PSIKOLOG|MEDIK VETERINER)\b/.test(upper)) return 'Profesi';
  if (/^(D-?IV|D-?4|DIPLOMA\s*(IV|4)|SARJANA TERAPAN)\b|\bD-?IV\b|\bD-?4\b/.test(upper)) return 'D-IV';
  if (/^(S-?1|S1|SARJANA)\b|\bS-?1\b/.test(upper)) return 'S-1';
  if (/^(D-?III|D-?3|DIPLOMA\s*(III|3)|AHLI MADYA|AKADEMI)\b|\bD-?III\b|\bD-?3\b/.test(upper)) return 'D-III';
  if (/^(SLTA|SMA|SMU|SMK|MA|SPP|SUPM|MADRASAH ALIYAH|PAKET C|PERSAMAAN SLTA|SEKOLAH MENENGAH)\b/.test(upper)) {
    return 'SLTA/SMK';
  }
  return '';
}

function splitPendidikan(raw) {
  const input = String(raw || '');
  if (!input.trim()) return [];
  const parts = [];
  let depth = 0;
  let buf = '';

  for (const ch of input) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if ((ch === '|' || ch === '/') && depth === 0) {
      parts.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  parts.push(buf);

  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const clean = normalizeWhitespace(part);
    if (!clean) continue;
    const norm = clean.toUpperCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push({
      prodi_norm: norm,
      prodi_nama: clean,
      jenjang: detectJenjangToken(clean)
    });
  }
  return out;
}

function buildJenjangSearchTokens(level) {
  switch (level) {
    case 'SLTA/SMK':
      return 'slta sma smk ma kejuruan sederajat';
    case 'D-III':
      return 'd3 d-iii diploma3 diploma 3';
    case 'D-IV':
      return 'd4 d-iv diploma4 diploma 4 sarjana terapan';
    case 'S-1':
      return 's1 s-1 sarjana';
    case 'Profesi':
      return 'profesi';
    case 'S-2':
      return 's2 s-2 magister spesialis';
    case 'Subspesialis':
      return 'subspesialis sp2';
    case 'S-3':
      return 's3 s-3 doktor';
    default:
      return String(level || '').toLowerCase();
  }
}

function parseJenjang(groupPendidikan, prodiList = []) {
  const set = new Set();
  const rawGroup = String(groupPendidikan || '');

  if (/slta|sma|smk|kejuruan|keguruan/i.test(rawGroup)) set.add('SLTA/SMK');
  if (/diploma\s*iii|d-?iii|sarjana muda/i.test(rawGroup)) set.add('D-III');
  if (/diploma\s*iv|d-?iv/i.test(rawGroup)) set.add('D-IV');
  if (/s-?1|sarjana(?!\s*muda)/i.test(rawGroup)) set.add('S-1');
  if (/profesi/i.test(rawGroup)) set.add('Profesi');
  if (/s-?2|magister/i.test(rawGroup)) set.add('S-2');
  if (/subspesialis/i.test(rawGroup)) set.add('Subspesialis');
  if (/s-?3|doktor/i.test(rawGroup)) set.add('S-3');

  for (const item of prodiList) {
    if (item && item.jenjang) set.add(item.jenjang);
  }

  const ordered = JENJANG_ORDER.filter((j) => set.has(j));
  return {
    jenjang: ordered,
    jenjang_text: ordered.map(buildJenjangSearchTokens).join(' ')
  };
}

// ======================= GEO EXTRACTOR =======================

const citiesRaw = fs.existsSync(CITIES_PATH)
  ? JSON.parse(fs.readFileSync(CITIES_PATH, 'utf8'))
  : [];

const PROVINCE_SET = new Set();
const EXACT_CITY_MAP = new Map();
const STRIPPED_CITY_LIST = [];

const AMBIGUOUS_CITY_CORES = new Set([
  'batu',
  'solo',
  'kuningan',
  'metro',
  'banjar',
  'baru',
  'jaya',
  'timur',
  'barat',
  'utara',
  'selatan',
  'tengah',
  'pusat'
]);

for (const c of citiesRaw) {
  if (!c || !c.name || !c.province) continue;
  const name = normalizeWhitespace(c.name);
  const province = normalizeWhitespace(c.province);
  PROVINCE_SET.add(province);
  EXACT_CITY_MAP.set(name.toLowerCase(), { name, province, key: c.key || name.toLowerCase() });

  const core = name
    .replace(/^(Kab\.\s*Adm\.|Kota\s*Adm\.|Kab\.|Kota|Kabupaten)\s+/i, '')
    .trim();
  const coreLower = core.toLowerCase();
  if (core.length >= 4 && !AMBIGUOUS_CITY_CORES.has(coreLower) && !PROVINCE_SET.has(core)) {
    STRIPPED_CITY_LIST.push({
      core,
      coreLower,
      regex: new RegExp(`\\b${coreLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
      name,
      province,
      key: c.key || name.toLowerCase()
    });
  }
}

// Sort longest first so "Halmahera Utara" / "Aceh Besar" / "Penajam Paser Utara" match before shorter substrings;
// when ambiguous between "Kota X" and "Kab. X" without explicit prefix, prefer "Kota X".
STRIPPED_CITY_LIST.sort(
  (a, b) =>
    b.coreLower.length - a.coreLower.length ||
    (a.name.startsWith('Kota ') === b.name.startsWith('Kota ') ? 0 : a.name.startsWith('Kota ') ? -1 : 1)
);

const PROVINCE_MATCHERS = Array.from(PROVINCE_SET)
  .sort((a, b) => b.length - a.length)
  .map((prov) => ({
    prov,
    regex: new RegExp(`\\b${prov.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
  }));

// Explicit abbreviations, Polda/BKKBN/Kemenhut/Kementan/Kemenag/Polri/KKP/BGN landmarks
const GEO_ALIASES = [
  { re: /\bKPPG\b.*\bMETRO\b/i, prov: 'Lampung', city: 'Kota Metro' },
  { re: /\bSUMUT\b|\bMEDAN\b|\bDELI SERDANG\b|\bTARUTUNG\b/i, prov: 'Sumatera Utara' },
  { re: /\bSUMBAR\b|\bPADANG\b|\bBUKITTINGGI\b|\bBATUSANGKAR\b|\bBUNGUS\b/i, prov: 'Sumatera Barat' },
  { re: /\bSUMSEL\b|\bPALEMBANG\b|\bSEMBILANG\b|\bSEMBAWA\b/i, prov: 'Sumatera Selatan' },
  { re: /\bJABAR\b|\bBANDUNG\b|\bBOGOR\b|\bCIANJUR\b|\bSUBANG\b|\bPALABUHANRATU\b|\bUNIVERSITAS ISLAM INTERNASIONAL INDONESIA\b/i, prov: 'Jawa Barat' },
  { re: /\bJATENG\b|\bSEMARANG\b|\bAMBARAWA\b|\bKLATEN\b|\bPEMALANG\b|\bKENDAL\b|\bTEMANGGUNG\b|\bPURWOKERTO\b/i, prov: 'Jawa Tengah' },
  { re: /\bJATIM\b|\bSURABAYA\b|\bSINGOSARI\b|\bPONOROGO\b|\bTULUNGAGUNG\b|\bKEDIRI\b|\bJEMBER\b|\bBROMO\b|\bMERU BETIRI\b|\bALAS PURWO\b|\bMADURA\b|\bPRIGI\b/i, prov: 'Jawa Timur' },
  { re: /\bMETRO JAYA\b|\bDKI JAKARTA\b|\bJAKARTA\b/i, prov: 'DKI Jakarta' },
  { re: /\bYOGYAKARTA\b|\bD\.?I\.?\s*YOGYAKARTA\b|\bDIY\b|\bSLEMAN\b|\bBANTUL\b|\bGUNUNGKIDUL\b|\bKULON PROGO\b/i, prov: 'Daerah Istimewa Yogyakarta' },
  { re: /\bBANTEN\b|\bSERANG\b|\bTANGERANG\b|\bUJUNG KULON\b/i, prov: 'Banten' },
  { re: /\bACEH\b|\bMEULABOH\b|\bBANDA ACEH\b|\bSABANG\b|\bLHOKSEUMAWE\b|\bGUNUNG LEUSER\b|\bTAKENGON\b|\bLAMPULO\b/i, prov: 'Aceh' },
  { re: /\bKEPRI\b|\bKEPULAUAN RIAU\b|\bBATAM\b|\bTANJUNGPINANG\b|\bNATUNA\b/i, prov: 'Kepulauan Riau' },
  { re: /\bRIAU\b|\bPEKANBARU\b|\bTESSO NILO\b|\bDUMAI\b/i, prov: 'Riau' },
  { re: /\bJAMBI\b|\bBERBAK\b|\bKERINCI SEBLAT\b/i, prov: 'Jambi' },
  { re: /\bBENGKULU\b|\bMUKO\s*MUKO\b|\bCURUP\b/i, prov: 'Bengkulu' },
  { re: /\bLAMPUNG\b|\bWAY KAMBAS\b|\bBUKIT BARISAN SELATAN\b/i, prov: 'Lampung' },
  { re: /\bBABEL\b|\bBANGKA BELITUNG\b|\bSUNGAILIAT\b|\bPANGKALPINANG\b/i, prov: 'Kepulauan Bangka Belitung' },
  { re: /\bKALBAR\b|\bPONTIANAK\b|\bBETUNG KERIHUN\b|\bDANAU SENTARUM\b|\bGUNUNG PALUNG\b/i, prov: 'Kalimantan Barat' },
  { re: /\bKALTENG\b|\bPALANGKARAYA\b|\bPALANGKA RAYA\b|\bTANJUNG PUTING\b|\bSEBANGAU\b/i, prov: 'Kalimantan Tengah' },
  { re: /\bKALSEL\b|\bBANJARMASIN\b|\bBANJARBARU\b/i, prov: 'Kalimantan Selatan' },
  { re: /\bKALTIM\b|\bSAMARINDA\b|\bBALIKPAPAN\b|\bKUTAI\b/i, prov: 'Kalimantan Timur' },
  { re: /\bKALTARA\b|\bTARAKAN\b|\bKAYAN MENTARANG\b/i, prov: 'Kalimantan Utara' },
  { re: /\bSULUT\b|\bMANADO\b|\bBITUNG\b|\bBUNAKEN\b|\bSIAU TAGULANDANG BIARO\b|\bTAHUNA\b/i, prov: 'Sulawesi Utara' },
  { re: /\bSULTENG\b|\bPALU\b|\bLORE LINDU\b|\bTOGEAN\b|\bTOLI[\s-]*TOLI\b/i, prov: 'Sulawesi Tengah' },
  { re: /\bSULSEL\b|\bMAKASSAR\b|\bBANTIMURUNG\b|\bTAKA BONERATE\b|\bTORAJA\b/i, prov: 'Sulawesi Selatan' },
  { re: /\bSULTRA\b|\bKENDARI\b|\bWAKATOBI\b|\bRAWA AOPA\b/i, prov: 'Sulawesi Tenggara' },
  { re: /\bSULBAR\b|\bMAMUJU\b/i, prov: 'Sulawesi Barat' },
  { re: /\bGORONTALO\b|\bBOGANI NANI\b/i, prov: 'Gorontalo' },
  { re: /\bBALI\b|\bDENPASAR\b|\bBALI BARAT\b|\bMPU KUTURAN\b|\bBENOA\b/i, prov: 'Bali' },
  { re: /\bNTB\b|\bMATARAM\b|\bRINJANI\b|\bTAMBORA\b|\bMOYO\b/i, prov: 'Nusa Tenggara Barat' },
  { re: /\bNTT\b|\bKUPANG\b|\bKOMODO\b|\bKELIMUTU\b|\bMANUPEU\b/i, prov: 'Nusa Tenggara Timur' },
  { re: /\bMALUT\b|\bMALUKU UTARA\b|\bTERNATE\b|\bAKETAJAWE\b|\bHALMAHERA\b/i, prov: 'Maluku Utara' },
  { re: /\bMALUKU\b|\bAMBON\b|\bMANUSELA\b/i, prov: 'Maluku' },
  { re: /\bPAPUA BARAT DAYA\b|\bSORONG\b|\bRAJA AMPAT\b/i, prov: 'Papua Barat Daya' },
  { re: /\bPAPUA BARAT\b|\bMANOKWARI\b|\bTELUK CENDERAWASIH\b|\bFAK[\s-]*FAK\b/i, prov: 'Papua Barat' },
  { re: /\bPAPUA TENGAH\b|\bNABIRE\b|\bMIMIKA\b|\bTIMIKA\b|\bLORENTZ\b/i, prov: 'Papua Tengah' },
  { re: /\bPAPUA SELATAN\b|\bMERAUKE\b|\bWASUR\b/i, prov: 'Papua Selatan' },
  { re: /\bPAPUA PEGUNUNGAN\b|\bWAMENA\b|\bJAYAWIJAYA\b/i, prov: 'Papua Pegunungan' },
  { re: /\bPAPUA\b|\bJAYAPURA\b|\bBIAK\b|\bSENTANI\b/i, prov: 'Papua' }
];

// Wilayah kerja berangka Romawi untuk UPT Kementerian Kehutanan (BPKH/BPHL/BP2SDM/BPTH).
// Regex mengurutkan token terpanjang lebih dahulu agar 'II'/'IV'/'IX' tidak tertangkap awalan 'I'.
const ROMAN_WILAYAH_TOKEN = '(XXII|XXI|XX|XIX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)';

const ROMAN_WILAYAH_TABLES = [
  {
    re: new RegExp(`Balai\\s+Pemantapan\\s+Kawasan\\s+Hutan(?:\\s+dan\\s+Tata\\s+Lingkungan)?\\s+Wilayah\\s+${ROMAN_WILAYAH_TOKEN}\\b`, 'i'),
    map: {
      I: { prov: 'Sumatera Utara', city: 'Kota Medan' },
      II: { prov: 'Sumatera Selatan', city: 'Kota Palembang' },
      III: { prov: 'Kalimantan Barat', city: 'Kota Pontianak' },
      IV: { prov: 'Kalimantan Timur', city: 'Kota Samarinda' },
      V: { prov: 'Kalimantan Selatan', city: 'Kota Banjarbaru' },
      VI: { prov: 'Sulawesi Utara', city: 'Kota Manado' },
      VII: { prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
      VIII: { prov: 'Bali', city: 'Kota Denpasar' },
      IX: { prov: 'Maluku', city: 'Kota Ambon' },
      X: { prov: 'Papua', city: 'Kota Jayapura' },
      XI: { prov: 'Daerah Istimewa Yogyakarta', city: 'Kota Yogyakarta' },
      XII: { prov: 'Kepulauan Riau', city: 'Kota Tanjung Pinang' },
      XIII: { prov: 'Kepulauan Bangka Belitung', city: 'Kota Pangkal Pinang' },
      XIV: { prov: 'Nusa Tenggara Timur', city: 'Kota Kupang' },
      XV: { prov: 'Gorontalo', city: 'Kota Gorontalo' },
      XVI: { prov: 'Sulawesi Tengah', city: 'Kota Palu' },
      XVII: { prov: 'Papua Barat', city: 'Kab. Manokwari' },
      XVIII: { prov: 'Aceh', city: 'Kota Banda Aceh' },
      XIX: { prov: 'Riau', city: 'Kota Pekanbaru' },
      XX: { prov: 'Lampung', city: 'Kota Bandar Lampung' },
      XXI: { prov: 'Kalimantan Tengah', city: 'Kota Palangkaraya' },
      XXII: { prov: 'Sulawesi Tenggara', city: 'Kota Kendari' }
    }
  },
  {
    re: new RegExp(`Balai\\s+Pengelolaan\\s+Hutan\\s+Lestari\\s+Wilayah\\s+${ROMAN_WILAYAH_TOKEN}\\b`, 'i'),
    map: {
      I: { prov: 'Aceh', city: 'Kota Banda Aceh' },
      II: { prov: 'Sumatera Utara', city: 'Kota Medan' },
      III: { prov: 'Riau', city: 'Kota Pekanbaru' },
      IV: { prov: 'Jambi', city: 'Kota Jambi' },
      V: { prov: 'Sumatera Selatan', city: 'Kota Palembang' },
      VI: { prov: 'Lampung', city: 'Kota Bandar Lampung' },
      VII: { prov: 'Jawa Barat', city: 'Kab. Ciamis' },
      VIII: { prov: 'Jawa Timur', city: 'Kota Surabaya' },
      IX: { prov: 'Nusa Tenggara Barat', city: 'Kota Mataram' },
      X: { prov: 'Kalimantan Barat', city: 'Kota Pontianak' },
      XI: { prov: 'Kalimantan Selatan', city: 'Kota Banjarbaru' },
      XII: { prov: 'Kalimantan Tengah', city: 'Kota Palangkaraya' },
      XIII: { prov: 'Kalimantan Timur', city: 'Kota Samarinda' },
      XIV: { prov: 'Sulawesi Tengah', city: 'Kota Palu' },
      XV: { prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
      XVI: { prov: 'Maluku', city: 'Kota Ambon' },
      XVII: { prov: 'Papua', city: 'Kota Jayapura' },
      XVIII: { prov: 'Papua Barat', city: 'Kab. Manokwari' }
    }
  },
  {
    re: new RegExp(`Balai\\s+Penyuluhan\\s+dan\\s+Pengembangan\\s+Sumber\\s+Daya\\s+Manusia\\s+Wilayah\\s+${ROMAN_WILAYAH_TOKEN}\\b`, 'i'),
    map: {
      I: { prov: 'Sumatera Utara', city: 'Kota Pematangsiantar' },
      II: { prov: 'Riau', city: 'Kota Pekanbaru' },
      III: { prov: 'Jawa Barat', city: 'Kab. Bogor' },
      IV: { prov: 'Jawa Barat', city: 'Kab. Majalengka' },
      V: { prov: 'Kalimantan Timur', city: 'Kota Samarinda' },
      VI: { prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
      VII: { prov: 'Nusa Tenggara Timur', city: 'Kota Kupang' }
    }
  },
  {
    re: new RegExp(`Balai\\s+Perbenihan\\s+Tanaman\\s+Hutan\\s+Wilayah\\s+${ROMAN_WILAYAH_TOKEN}\\b`, 'i'),
    map: {
      I: { prov: 'Sumatera Selatan', city: 'Kota Palembang' },
      II: { prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
      III: { prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Sleman' }
    }
  },
  {
    re: new RegExp(`(?:Lembaga\\s+Layanan\\s+Pendidikan\\s+Tinggi|LLDikti)\\s+Wilayah\\s+${ROMAN_WILAYAH_TOKEN}\\b`, 'i'),
    map: {
      I: { prov: 'Sumatera Utara', city: 'Kota Medan' },
      II: { prov: 'Sumatera Selatan', city: 'Kota Palembang' },
      III: { prov: 'DKI Jakarta', city: 'Kota Adm. Jakarta Timur' },
      IV: { prov: 'Jawa Barat', city: 'Kota Bandung' },
      V: { prov: 'Daerah Istimewa Yogyakarta', city: 'Kota Yogyakarta' },
      VI: { prov: 'Jawa Tengah', city: 'Kota Semarang' },
      VII: { prov: 'Jawa Timur', city: 'Kota Surabaya' },
      VIII: { prov: 'Bali', city: 'Kota Denpasar' },
      IX: { prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
      X: { prov: 'Sumatera Barat', city: 'Kota Padang' },
      XI: { prov: 'Kalimantan Selatan', city: 'Kota Banjarmasin' },
      XII: { prov: 'Maluku', city: 'Kota Ambon' },
      XIII: { prov: 'Aceh', city: 'Kota Banda Aceh' },
      XIV: { prov: 'Papua', city: 'Kab. Biak Numfor' },
      XV: { prov: 'Nusa Tenggara Timur', city: 'Kota Kupang' },
      XVI: { prov: 'Gorontalo', city: 'Kota Gorontalo' },
      XVII: { prov: 'Riau', city: 'Kota Pekanbaru' }
    }
  }
];

// Kamus geografis spesifik unit kerja & variasi ejaan yang tidak tertangkap nama kota/provinsi langsung
const UNIT_GEO_RULES = [
  // A. Typo / alias kota BGN, Polri, Kemensos Sekolah Rakyat
  { re: /\bKPPG\b.*\bKUNINGAN\b/i, prov: 'Jawa Barat', city: 'Kab. Kuningan' },
  { re: /\bBAUBAU\b|\bBAU[\s-]*BAU\b/i, prov: 'Sulawesi Tenggara', city: 'Kota Bau Bau' },
  { re: /\bBUKITTINGG?I\b/i, prov: 'Sumatera Barat', city: 'Kota Bukittinggi' },
  { re: /\bPEMATANG\s*SIANTAR\b/i, prov: 'Sumatera Utara', city: 'Kota Pematangsiantar' },
  { re: /\bTOJO\s+UNA[\s-]*UNA\b/i, prov: 'Sulawesi Tengah', city: 'Kab. Tojo Una Una' },
  { re: /\bPANGKAJENE\s*(?:DAN\s*)?KEPULAUAN\b/i, prov: 'Sulawesi Selatan', city: 'Kab. Pangkajene dan Kepulauan' },
  { re: /\bAKPOL\s+LEMDIKLAT\s+POLRI\b/i, prov: 'Jawa Tengah', city: 'Kota Semarang' },
  { re: /\bSETUKPA\s+LEMDIKLAT\s+POLRI\b/i, prov: 'Jawa Barat', city: 'Kota Sukabumi' },

  // B. Kemenhut — 12 Taman Nasional
  { re: /\bTELUK\s+CEND(?:E)?RAWASIH\b/i, prov: 'Papua Barat', city: 'Kab. Manokwari' },
  { re: /\bBUKIT\s+BAKA\s+BUKIT\s+RAYA\b/i, prov: 'Kalimantan Barat', city: 'Kab. Sintang' },
  { re: /\bBUKIT\s+TIGA\s*PULUH\b/i, prov: 'Riau', city: 'Kab. Indragiri Hulu' },
  { re: /\bGUNUNG\s+GEDE\s+PANGRANGO\b/i, prov: 'Jawa Barat', city: 'Kab. Cianjur' },
  { re: /\bSIBERUT\b/i, prov: 'Sumatera Barat', city: 'Kab. Kepulauan Mentawai' },
  { re: /\bBUKIT\s+DUA\s*BELAS\b/i, prov: 'Jambi', city: 'Kab. Sarolangun' },
  { re: /\bGUNUNG\s+HALIMUN[\s-]*SALAK\b/i, prov: 'Jawa Barat', city: 'Kab. Sukabumi' },
  { re: /\bGUNUNG\s+CIREMAI\b/i, prov: 'Jawa Barat', city: 'Kab. Kuningan' },
  { re: /\bKARIMUNJAWA\b/i, prov: 'Jawa Tengah', city: 'Kab. Jepara' },
  { re: /\bGUNUNG\s+MERBABU\b/i, prov: 'Jawa Tengah', city: 'Kab. Boyolali' },
  { re: /\bBALURAN\b/i, prov: 'Jawa Timur', city: 'Kab. Situbondo' },
  { re: /\bGUNUNG\s+MERAPI\b/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Sleman' },

  // D. Kemenhut — 25 BPDAS (nama DAS -> lokasi kantor balai)
  { re: /\bAKE\s+MALAMO\b/i, prov: 'Maluku Utara', city: 'Kota Ternate' },
  { re: /\bBARITO\b/i, prov: 'Kalimantan Selatan', city: 'Kota Banjarbaru' },
  { re: /\bJENEBERANG\s+SADDANG\b/i, prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
  { re: /\bKETAHUN\b/i, prov: 'Bengkulu', city: 'Kota Bengkulu' },
  { re: /\bTONDANO\b/i, prov: 'Sulawesi Utara', city: 'Kota Manado' },
  { re: /\bM[AE]MBERAMO\b/i, prov: 'Papua', city: 'Kota Jayapura' },
  { re: /\bSEI\s+JANG\s+DURIANGKANG\b/i, prov: 'Kepulauan Riau', city: 'Kota Tanjung Pinang' },
  { re: /\bREMU\s+RANSIKI\b/i, prov: 'Papua Barat', city: 'Kab. Manokwari' },
  { re: /\bKAHAYAN\b/i, prov: 'Kalimantan Tengah', city: 'Kota Palangkaraya' },
  { re: /\bCITARUM\s+CILIWUNG\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bUNDA\s+ANYAR\b/i, prov: 'Bali', city: 'Kota Denpasar' },
  { re: /\bDODOKAN\s+MOYOSARI\b/i, prov: 'Nusa Tenggara Barat', city: 'Kota Mataram' },
  { re: /\bINDRAGIRI\s+ROKAN\b/i, prov: 'Riau', city: 'Kota Pekanbaru' },
  { re: /\bWAY\s+SEPUTIH\s+WAY\s+SEKAMPUNG\b/i, prov: 'Lampung', city: 'Kota Bandar Lampung' },
  { re: /\bKARAMA\b/i, prov: 'Sulawesi Barat', city: 'Kab. Mamuju' },
  { re: /\bPEMALI\s+JRATUN\b/i, prov: 'Jawa Tengah', city: 'Kota Semarang' },
  { re: /\bWAEHAPU\s+BATU\s+MERAH\b/i, prov: 'Maluku', city: 'Kota Ambon' },
  { re: /\bBENAIN\s+NOELMINA\b/i, prov: 'Nusa Tenggara Timur', city: 'Kota Kupang' },
  { re: /\bKONAWEHA\b/i, prov: 'Sulawesi Tenggara', city: 'Kota Kendari' },
  { re: /\bBRANTAS\s+SAMPEAN\b/i, prov: 'Jawa Timur', city: 'Kota Surabaya' },
  { re: /\bCIMANUK\s+CITANDUY\b/i, prov: 'Jawa Barat', city: 'Kota Bandung' },
  { re: /\bWAMPU\s+SEI\s+ULAR\b/i, prov: 'Sumatera Utara', city: 'Kota Medan' },
  { re: /\bDAERAH\s+ALIRAN\s+SUNGAI\s+MUSI\b/i, prov: 'Sumatera Selatan', city: 'Kota Palembang' },
  { re: /\bDAERAH\s+ALIRAN\s+SUNGAI\s+SOLO\b/i, prov: 'Jawa Tengah', city: 'Kota Surakarta' },
  { re: /\bSERAYU\s+OPAK\s+PROGO\b/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Sleman' },

  // E. Kementerian Pertanian — 42 Balai/UPT
  { re: /\bPELATIHAN\s+MANAJEMEN\s+DAN\s+KEPEMIMPINAN\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kab. Bogor' },
  { re: /\bPELATIHAN\s+PETERNAKAN\s+BATU\b/i, prov: 'Jawa Timur', city: 'Kota Batu' },
  { re: /\bBATURRADEN\b/i, prov: 'Jawa Tengah', city: 'Kab. Banyumas' },
  { re: /\bPOLITEKNIK\s+ENJINIRING\s+PERTANIAN\s+INDONESIA\b/i, prov: 'Banten', city: 'Kab. Tangerang' },
  { re: /\bPELAIHARI\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Tanah Laut' },
  { re: /\bPERAMALAN\s+ORGANISME\s+PENGGANGGU\s+TUMBUHAN\b/i, prov: 'Jawa Barat', city: 'Kab. Karawang' },
  { re: /\bPUSVETMA\b/i, prov: 'Jawa Timur', city: 'Kota Surabaya' },
  { re: /\bTANAMAN\s+ANEKA\s+UMBI\b/i, prov: 'Sulawesi Selatan', city: 'Kab. Sidenreng Rappang' },
  { re: /\bCINAGARA\b/i, prov: 'Jawa Barat', city: 'Kab. Bogor' },
  { re: /\bMODERNISASI\s+PERTANIAN\s+TANAMAN\s+PADI\b/i, prov: 'Jawa Barat', city: 'Kab. Subang' },
  { re: /\bBINUANG\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Tapin' },
  { re: /\bRUMINANSIA\s+KECIL\b/i, prov: 'Sumatera Utara', city: 'Kab. Deli Serdang' },
  { re: /\bSIBORONGBORONG\b/i, prov: 'Sumatera Utara', city: 'Kab. Tapanuli Utara' },
  { re: /\bPENGUJIAN\s+MUTU\s+DAN\s+SERTIFIKASI\s+PAKAN\b/i, prov: 'Jawa Barat', city: 'Kab. Bekasi' },
  { re: /\bBIOTEKNOLOGI\s+DAN\s+SUMBER\s+DAYA\s+GENETIK\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bPENGUJIAN\s+MUTU\s+DAN\s+SERTIFIKASI\s+PRODUK\s+HEWAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bSUMBER\s+DAYA\s+LAHAN\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bTANAMAN\s+ANEKA\s+KACANG\b/i, prov: 'Jawa Timur', city: 'Kab. Malang' },
  { re: /\bPENGUJIAN\s+MUTU\s+SERTIFIKASI\s+OBAT\s+HEWAN\b/i, prov: 'Jawa Barat', city: 'Kab. Bogor' },
  { re: /\bMUSEUM\s+TANAH\s+DAN\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bAGROKLIMAT\s+DAN\s+HIDROLOGI\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bRUMINANSIA\s+BESAR\b/i, prov: 'Jawa Timur', city: 'Kab. Pasuruan' },
  { re: /\bTANAMAN\s+SEREALIA\b/i, prov: 'Sulawesi Selatan', city: 'Kab. Maros' },
  { re: /\bTANAMAN\s+PALMA\b/i, prov: 'Sulawesi Utara', city: 'Kab. Minahasa Utara' },
  { re: /\bTANAMAN\s+REMPAH,\s*OBAT,\s*DAN\s+AROMATIK\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bPASCAPANEN\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bVETERINER\s+WATES\b/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Kulon Progo' },
  { re: /\bPERPUSTAKAAN\s+DAN\s+LITERASI\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bPENGELOLA\s+HASIL\s+PERAKITAN\s+DAN\s+MODERNISASI\s+PERTANIAN\b/i, prov: 'Jawa Barat', city: 'Kota Bogor' },
  { re: /\bLINGKUNGAN\s+PERTANIAN\b/i, prov: 'Jawa Tengah', city: 'Kab. Pati' },
  { re: /\bPERTANIAN\s+LAHAN\s+RAWA\b/i, prov: 'Kalimantan Selatan', city: 'Kota Banjarbaru' },
  { re: /\bTANAMAN\s+BUAH\s+TROPIKA\b/i, prov: 'Sumatera Barat', city: 'Kab. Solok' },
  { re: /\bTANAMAN\s+SAYURAN\b/i, prov: 'Jawa Barat', city: 'Kab. Bandung Barat' },
  { re: /\bINDRAPURI\b/i, prov: 'Aceh', city: 'Kab. Aceh Besar' },
  { re: /\bBATANGKALUKU\b/i, prov: 'Sulawesi Selatan', city: 'Kab. Gowa' },
  { re: /\bTANAMAN\s+HIAS\b/i, prov: 'Jawa Barat', city: 'Kab. Cianjur' },
  { re: /\bTANAMAN\s+JERUK\s+DAN\s+BUAH\s+SUBTROPIKA\b/i, prov: 'Jawa Timur', city: 'Kota Batu' },
  { re: /\bUNGGAS\s+DAN\s+ANEKA\s+TERNAK\b/i, prov: 'Jawa Barat', city: 'Kab. Bogor' },
  { re: /\bPENGUJIAN\s+MUTU\s+BENIH\s+TANAMAN\s+PANGAN\s+DAN\s+HORTIKULTURA\b/i, prov: 'Jawa Barat', city: 'Kota Depok' },
  { re: /\bPENGUJIAN\s+MUTU\s+PRODUK\s+TANAMAN\b/i, prov: 'DKI Jakarta', city: 'Kota Adm. Jakarta Selatan' },
  { re: /\bLEMBANG\b/i, prov: 'Jawa Barat', city: 'Kab. Bandung Barat' },
  { re: /\bTANAMAN\s+INDUSTRI\s+DAN\s+PENYEGAR\b/i, prov: 'Jawa Barat', city: 'Kab. Sukabumi' },

  // F. KKP — 21 Balai/Pelabuhan/Stasiun
  { re: /\bPENGUJIAN\s+PENERAPAN\s+PRODUK\s+KELAUTAN\s+DAN\s+PERIKANAN\b/i, prov: 'DKI Jakarta', city: 'Kota Adm. Jakarta Timur' },
  { re: /\bBELAWAN\b/i, prov: 'Sumatera Utara', city: 'Kota Medan' },
  { re: /\bPENGUJIAN\s+KESEHATAN\s+IKAN\s+DAN\s+LINGKUNGAN\b/i, prov: 'Banten', city: 'Kab. Serang' },
  { re: /\bPENGELOLAAN\s+INFORMASI\s+SUMBER\s+DAYA\s+KELAUTAN\s+DAN\s+PERIKANAN\b/i, prov: 'Bali', city: 'Kab. Jembrana' },
  { re: /\bSEI\s+GELAM\b/i, prov: 'Jambi', city: 'Kab. Muaro Jambi' },
  { re: /\bBALAI\s+BESAR\s+PERIKANAN\s+BUDIDAYA\s+AIR\s+TAWAR\b/i, prov: 'Jawa Barat', city: 'Kota Sukabumi' },
  { re: /\bKWANDANG\b/i, prov: 'Gorontalo', city: 'Kab. Gorontalo Utara' },
  { re: /\bPEMANGKAT\b/i, prov: 'Kalimantan Barat', city: 'Kab. Sambas' },
  { re: /\bENTIKONG\b/i, prov: 'Kalimantan Barat', city: 'Kab. Sanggau' },
  { re: /\bMERAK\b/i, prov: 'Banten', city: 'Kota Cilegon' },
  { re: /\bUJUNG\s+BATEE\b/i, prov: 'Aceh', city: 'Kab. Aceh Besar' },
  { re: /\bLOMBOK\b/i, prov: 'Nusa Tenggara Barat', city: 'Kab. Lombok Barat' },
  { re: /\bINDUK\s+UDANG\s+UNGGUL\s+DAN\s+KEKERANGAN\b/i, prov: 'Bali', city: 'Kab. Karangasem' },
  { re: /\bTANJUNG\s+PANDAN\b/i, prov: 'Kepulauan Bangka Belitung', city: 'Kab. Belitung' },
  { re: /\bKARANGANTU\b/i, prov: 'Banten', city: 'Kota Serang' },
  { re: /\bBALAI\s+BESAR\s+PERIKANAN\s+BUDIDAYA\s+AIR\s+PAYAU\b/i, prov: 'Jawa Tengah', city: 'Kab. Jepara' },
  { re: /\bBALAI\s+BESAR\s+PERIKANAN\s+BUDIDAYA\s+LAUT\b/i, prov: 'Lampung', city: 'Kab. Pesawaran' },
  { re: /\bLAYANAN\s+USAHA\s+PRODUKSI\s+PERIKANAN\s+BUDIDAYA\b/i, prov: 'Jawa Barat', city: 'Kab. Karawang' },
  { re: /\bMANDIANGIN\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Banjar' },
  { re: /\bTATELU\b/i, prov: 'Sulawesi Utara', city: 'Kab. Minahasa Utara' },
  { re: /\bKEJAWANAN\b/i, prov: 'Jawa Barat', city: 'Kota Cirebon' },

  // G. Kementerian Kesehatan — Faskes/Puskesmas/RSUP/RSUD Pengampuan lintas provinsi
  { re: /\bKAB\.?\s*PAHUWATO\b|\bPAHUWATO\b/i, prov: 'Gorontalo', city: 'Kab. Pohuwato' },
  { re: /\bTANJUNG\s+BALAI\b/i, prov: 'Sumatera Utara', city: 'Kota Tanjungbalai' },
  { re: /\bIBU\s+KOTA\s+NUSANTARA\b|\bRSUP\s+IKN\b/i, prov: 'Kalimantan Timur', city: 'Kab. Penajam Paser Utara' },
  { re: /\bRATATOTOK\s+BUYAT\b/i, prov: 'Sulawesi Utara', city: 'Kab. Minahasa Tenggara' },
  { re: /\bRADJIMAN\s+WEDIODININGRAT\b|\bRS\s+UMUM\s+DAERAH\s+LAWANG\b|\bRS\s+RADJIMAN\s+LAWANG\b/i, prov: 'Jawa Timur', city: 'Kab. Malang' },
  // Aceh RSUD pengampuan (diampu RSUP H. Adam Malik Medan)
  { re: /\bDR\.?\s*MUCHTAR\s+HASBI\b/i, prov: 'Aceh', city: 'Kab. Aceh Utara' },
  { re: /\bH\.?\s*SAHUDIN\s+KUTACANE\b|\bSAHUDIN\s+KUTACANE\b/i, prov: 'Aceh', city: 'Kab. Aceh Tenggara' },
  { re: /\bSULTAN\s+ABDUL\s+AZIZ\s+SYAH\s+PEUREULAK\b/i, prov: 'Aceh', city: 'Kab. Aceh Timur' },
  { re: /\bTGK\.?\s*ABDULLAH\s+SYAFII\s+BEUREUNEUN\b/i, prov: 'Aceh', city: 'Kab. Pidie' },
  // Kalimantan RSUD pengampuan (diampu RS Jakarta: Soeharto Heerdjan, Fatmawati, Persahabatan)
  { re: /\bAJI\s+MUHAMMAD\s+SALEHUDDIN\s+II\b|\bDAYAKU\s+RAJA\b/i, prov: 'Kalimantan Timur', city: 'Kab. Kutai Kartanegara' },
  { re: /\bKANUJOSO\s+DJATIWIBOWO\b/i, prov: 'Kalimantan Timur', city: 'Kota Balikpapan' },
  { re: /\bMANGKU\s+JAYA\s+LINGGANG\b/i, prov: 'Kalimantan Timur', city: 'Kab. Kutai Barat' },
  { re: /\bMUARA\s+BENGKAL\b|\bSANGKULIRANG\b/i, prov: 'Kalimantan Timur', city: 'Kab. Kutai Timur' },
  { re: /\bPANGLIMA\s+SEBAYA\b|\bRS\s+UMUM\s+DAERAH\s+KERANG\b/i, prov: 'Kalimantan Timur', city: 'Kab. Paser' },
  { re: /\bRATU\s+AJI\s+PUTRI\s+BOTUNG\b/i, prov: 'Kalimantan Timur', city: 'Kab. Penajam Paser Utara' },
  { re: /\bTALISAYAN\b/i, prov: 'Kalimantan Timur', city: 'Kab. Berau' },
  { re: /\bGERBANG\s+SEHAT\s+MAHULU\b/i, prov: 'Kalimantan Timur', city: 'Kab. Mahakam Ulu' },
  { re: /\bAKHMAD\s+BERAHIM\b/i, prov: 'Kalimantan Utara', city: 'Kab. Tana Tidung' },
  { re: /\bDR\.?\s*H\.?\s*JUSUF\s+SK\b/i, prov: 'Kalimantan Utara', city: 'Kota Tarakan' },
  { re: /\bRS\s+UMUM\s+SEBATIK\b/i, prov: 'Kalimantan Utara', city: 'Kab. Nunukan' },
  { re: /\bSOEMARNO\s+SOSROATMODJO\b/i, prov: 'Kalimantan Utara', city: 'Kab. Bulungan' },
  { re: /\bSOEMARNO\s+SOSROAATMOJO\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Kapuas' },
  { re: /\bHASAN\s+BASRY\s+KANDANGAN\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Hulu Sungai Selatan' },
  { re: /\bDATU\s+KANDANG\s+HAJI\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Balangan' },
  { re: /\bDATU\s+SANGGUL\s+RANTAU\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Tapin' },
  { re: /\bDAMANHURI\s+BARABAI\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Hulu Sungai Tengah' },
  { re: /\bPAMBALAH\s+BATUNG\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Hulu Sungai Utara' },
  { re: /\bKH\.?\s*MANSYUR\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Tanah Laut' },
  { re: /\bSENGAYAM\b/i, prov: 'Kalimantan Selatan', city: 'Kab. Kotabaru' },
  { re: /\bTUAN\s+BESAR\s+SYARIF\s+IDRUS\b/i, prov: 'Kalimantan Barat', city: 'Kab. Kubu Raya' },
  { re: /\bBADAU\b|\bPUTUSSIBAU\b|\bSEMITAU\b/i, prov: 'Kalimantan Barat', city: 'Kab. Kapuas Hulu' },
  { re: /\bRS\s+UMUM\s+DAERAH\s+BELIMBING\b/i, prov: 'Kalimantan Barat', city: 'Kab. Melawi' },
  { re: /\bSERAWAI\b/i, prov: 'Kalimantan Barat', city: 'Kab. Sintang' },
  { re: /\bTELUK\s+KERAMAT\b/i, prov: 'Kalimantan Barat', city: 'Kab. Sambas' },
  { re: /\bSULTAN\s+MUHAMMAD\s+JAMALUDIN\b/i, prov: 'Kalimantan Barat', city: 'Kab. Kayong Utara' },
  { re: /\bMURJANI\s+SAMPIT\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Kotawaringin Timur' },
  { re: /\bHANAU\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Seruyan' },
  { re: /\bJARAGA\s+SASAMEH\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Barito Selatan' },
  { re: /\bKUALA\s+KURUN\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Gunung Mas' },
  { re: /\bMAS\s+AMSYAR\s+KASONGAN\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Katingan' },
  { re: /\bMUARA\s+TEWEH\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Barito Utara' },
  { re: /\bPURUK\s+CAHU\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Murung Raya' },
  { re: /\bSULTAN\s+IMANUDDIN\b/i, prov: 'Kalimantan Tengah', city: 'Kab. Kotawaringin Barat' },

  // H. Kemendikdasmen — BBPPMPV / BPPMPV / BP3 / PPSDM
  { re: /VOKASI\s+BIDANG\s+BANGUNAN\s+DAN\s+LISTRIK/i, prov: 'Sumatera Utara', city: 'Kota Medan' },
  { re: /VOKASI\s+BIDANG\s+MESIN\s+DAN\s+TEKNIK\s+INDUSTRI/i, prov: 'Jawa Barat', city: 'Kota Cimahi' },
  { re: /VOKASI\s+BIDANG\s+OTOMOTIF\s+DAN\s+ELEKTRONIKA/i, prov: 'Jawa Timur', city: 'Kota Malang' },
  { re: /VOKASI\s+BIDANG\s+PERTANIAN/i, prov: 'Jawa Barat', city: 'Kab. Cianjur' },
  { re: /VOKASI\s+BISNIS\s+DAN\s+PARIWISATA/i, prov: 'Jawa Barat', city: 'Kota Depok' },
  { re: /VOKASI\s+BIDANG\s+SENI\s+DAN\s+BUDAYA/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Sleman' },
  { re: /VOKASI\s+BIDANG\s+KELAUTAN,\s*PERIKANAN,\s*DAN\s+TEKNOLOGI\s+INFORMASI/i, prov: 'Sulawesi Selatan', city: 'Kab. Gowa' },
  { re: /\bBALAI\s+PENGELOLAAN\s+PENGUJIAN\s+PENDIDIKAN\b/i, prov: 'DKI Jakarta', city: 'Kota Adm. Jakarta Selatan' },

  // I. Kemdiktisaintek — 44 Kampus Utama PTN / Politeknik / ISI (PSDKU yang menyebut nama kota tetap diprioritaskan di tahap 2-4)
  { re: /\bUNIVERSITAS\s+HASANUDDIN\b/i, prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
  { re: /\bUNIVERSITAS\s+GADJAH\s+MADA\b/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Sleman' },
  { re: /\bUNIVERSITAS\s+DIPONEGORO\b/i, prov: 'Jawa Tengah', city: 'Kota Semarang' },
  { re: /\bUNIVERSITAS\s+BRAWIJAYA\b/i, prov: 'Jawa Timur', city: 'Kota Malang' },
  { re: /\bUNIVERSITAS\s+AIRLANGGA\b/i, prov: 'Jawa Timur', city: 'Kota Surabaya' },
  { re: /\bUNIVERSITAS\s+UDAYANA\b/i, prov: 'Bali', city: 'Kab. Badung' },
  { re: /\bUNIVERSITAS\s+SEBELAS\s+MARET\b/i, prov: 'Jawa Tengah', city: 'Kota Surakarta' },
  { re: /\bUNIVERSITAS\s+SULTAN\s+AGENG\s+TIRTAYASA\b/i, prov: 'Banten', city: 'Kota Serang' },
  { re: /\bUNIVERSITAS\s+ANDALAS\b/i, prov: 'Sumatera Barat', city: 'Kota Padang' },
  { re: /\bUNIVERSITAS\s+INDONESIA\b/i, prov: 'Jawa Barat', city: 'Kota Depok' },
  { re: /\bINSTITUT\s+TEKNOLOGI\s+SUMATERA\b/i, prov: 'Lampung', city: 'Kab. Lampung Selatan' },
  { re: /\bUNIVERSITAS\s+NUSA\s+CENDANA\b/i, prov: 'Nusa Tenggara Timur', city: 'Kota Kupang' },
  { re: /\bUNIVERSITAS\s+PENDIDIKAN\s+GANESHA\b/i, prov: 'Bali', city: 'Kab. Buleleng' },
  { re: /\bUNIVERSITAS\s+TADULAKO\b/i, prov: 'Sulawesi Tengah', city: 'Kota Palu' },
  { re: /\bUNIVERSITAS\s+TEUKU\s+UMAR\b/i, prov: 'Aceh', city: 'Kab. Aceh Barat' },
  { re: /\bINSTITUT\s+TEKNOLOGI\s+KALIMANTAN\b/i, prov: 'Kalimantan Timur', city: 'Kota Balikpapan' },
  { re: /\bUNIVERSITAS\s+TANJUNGPURA\b/i, prov: 'Kalimantan Barat', city: 'Kota Pontianak' },
  { re: /\bUNIVERSITAS\s+MULAWARMAN\b/i, prov: 'Kalimantan Timur', city: 'Kota Samarinda' },
  { re: /\bUNIVERSITAS\s+SRIWIJAYA\b/i, prov: 'Sumatera Selatan', city: 'Kab. Ogan Ilir' },
  { re: /\bUNIVERSITAS\s+TIDAR\b/i, prov: 'Jawa Tengah', city: 'Kota Magelang' },
  { re: /\bINSTITUT\s+TEKNOLOGI\s+SEPULUH\s+NOPEMBER\b/i, prov: 'Jawa Timur', city: 'Kota Surabaya' },
  { re: /\bUNIVERSITAS\s+PATTIMURA\b/i, prov: 'Maluku', city: 'Kota Ambon' },
  { re: /\bUNIVERSITAS\s+JENDERAL\s+SOEDIRMAN\b/i, prov: 'Jawa Tengah', city: 'Kab. Banyumas' },
  { re: /\bINSTITUT\s+SENI\s+INDONESIA\s+PADANGPANJANG\b/i, prov: 'Sumatera Barat', city: 'Kota Padang Panjang' },
  { re: /\bUNIVERSITAS\s+SYIAH\s+KUALA\b/i, prov: 'Aceh', city: 'Kota Banda Aceh' },
  { re: /\bPOLITEKNIK\s+NEGERI\s+SRIWIJAYA\b/i, prov: 'Sumatera Selatan', city: 'Kota Palembang' },
  { re: /\bUNIVERSITAS\s+TERBUKA\b/i, prov: 'Banten', city: 'Kota Tangerang Selatan' },
  { re: /\bUNIVERSITAS\s+PADJADJARAN\b/i, prov: 'Jawa Barat', city: 'Kab. Sumedang' },
  { re: /\bUNIVERSITAS\s+PENDIDIKAN\s+INDONESIA\b/i, prov: 'Jawa Barat', city: 'Kota Bandung' },
  { re: /\bUNIVERSITAS\s+SILIWANGI\b/i, prov: 'Jawa Barat', city: 'Kota Tasikmalaya' },
  { re: /\bUNIVERSITAS\s+SAM\s+RATULANGI\b/i, prov: 'Sulawesi Utara', city: 'Kota Manado' },
  { re: /\bPOLITEKNIK\s+NEGERI\s+UJUNG\s+PANDANG\b/i, prov: 'Sulawesi Selatan', city: 'Kota Makassar' },
  { re: /\bINSTITUT\s+TEKNOLOGI\s+BACHARUDDIN\s+JUSUF\s+HABIBIE\b/i, prov: 'Sulawesi Selatan', city: 'Kota Parepare' },
  { re: /\bUNIVERSITAS\s+HALU\s+OLEO\b/i, prov: 'Sulawesi Tenggara', city: 'Kota Kendari' },
  { re: /\bUNIVERSITAS\s+MUSAMUS\b/i, prov: 'Papua Selatan', city: 'Kab. Merauke' },
  { re: /\bPOLITEKNIK\s+NEGERI\s+MEDIA\s+KREATIF\b/i, prov: 'DKI Jakarta', city: 'Kota Adm. Jakarta Selatan' },
  { re: /\bUNIVERSITAS\s+MALIKUSSALEH\b/i, prov: 'Aceh', city: 'Kab. Aceh Utara' },
  { re: /\bUNIVERSITAS\s+CENDERAWASIH\b/i, prov: 'Papua', city: 'Kota Jayapura' },
  { re: /\bUNIVERSITAS\s+LAMBUNG\s+MANGKURAT\b/i, prov: 'Kalimantan Selatan', city: 'Kota Banjarmasin' },
  { re: /\bUNIVERSITAS\s+KHAIRUN\b/i, prov: 'Maluku Utara', city: 'Kota Ternate' },
  { re: /\bUNIVERSITAS\s+TIMOR\b/i, prov: 'Nusa Tenggara Timur', city: 'Kab. Timor Tengah Utara' },
  { re: /\bUNIVERSITAS\s+MARITIM\s+RAJA\s+ALI\s+HAJI\b/i, prov: 'Kepulauan Riau', city: 'Kota Tanjung Pinang' },
  { re: /\bUNIVERSITAS\s+SAMUDRA\b/i, prov: 'Aceh', city: 'Kota Langsa' },
  { re: /\bPOLITEKNIK\s+MARITIM\s+NEGERI\s+INDONESIA\b/i, prov: 'Jawa Tengah', city: 'Kota Semarang' }
];

// Jebakan nama pahlawan/kelurahan pada RSUD Kemenkes & PTN yang beririsan dengan nama kota/provinsi lain
const EXPLICIT_GEO_OVERRIDES = [
  { re: /\bNYI\s+AGENG\s+SERANG\b/i, prov: 'Daerah Istimewa Yogyakarta', city: 'Kab. Kulon Progo' },
  { re: /\bSUMBERSARI\s+BANTUL\b/i, prov: 'Lampung', city: 'Kota Metro' },
  { re: /\bUNIVERSITAS\s+PAPUA\b/i, prov: 'Papua Barat', city: 'Kab. Manokwari' },
  { re: /\bUNIVERSITAS\s+BANGKA\s+BELITUNG\b/i, prov: 'Kepulauan Bangka Belitung', city: 'Kab. Bangka' }
];

function extractUnitGeo(text) {
  for (const tbl of ROMAN_WILAYAH_TABLES) {
    const m = text.match(tbl.re);
    if (m) {
      const hit = tbl.map[m[1].toUpperCase()];
      if (hit) return hit;
    }
  }
  for (const rule of UNIT_GEO_RULES) {
    if (rule.re.test(text)) {
      return { prov: rule.prov, city: rule.city || '' };
    }
  }
  return null;
}

function extractGeo(lokasiFormasi) {
  const text = normalizeWhitespace(lokasiFormasi);
  let lokasi_kabupaten = '';
  let city_key = '';
  let lokasi_provinsi = '';
  let regional_label = '';

  // 1. Check Regional strings (BPK / Balai Gakkum)
  const regionalMatch = text.match(/\b(Regional\s+[^|]+|Wilayah\s+[A-Za-z,\s]+)\b/i);
  if (regionalMatch) {
    regional_label = normalizeWhitespace(regionalMatch[1]);
  }

  // 1b. Explicit geo overrides sebelum pencocokan kota/provinsi umum
  for (const ov of EXPLICIT_GEO_OVERRIDES) {
    if (ov.re.test(text)) {
      return {
        lokasi_kabupaten: ov.city,
        city_key: ov.city.toLowerCase().replace(/\./g, ''),
        lokasi_provinsi: ov.prov,
        regional_label
      };
    }
  }

  // 2. Exact Kab./Kota prefix match
  const prefixMatch = text.match(/\b(Kab\.?\s*Adm\.?|Kota\s*Adm\.?|Kabupaten|Kab\.?|Kota)\s+([A-Za-z][A-Za-z.\s-]{2,35})/i);
  if (prefixMatch) {
    const rawCandidate = `${prefixMatch[1].replace(/kabupaten/i, 'Kab.').replace(/\s+/g, ' ')} ${prefixMatch[2]}`.trim();
    const words = rawCandidate.split(/\s+/);
    for (let len = Math.min(words.length, 5); len >= 2; len -= 1) {
      const slice = words.slice(0, len).join(' ').toLowerCase().replace(/^kab\s+/, 'kab. ');
      const hit = EXACT_CITY_MAP.get(slice) || EXACT_CITY_MAP.get(slice.replace(/^kab\./, 'kabupaten'));
      if (hit) {
        lokasi_kabupaten = hit.name;
        city_key = hit.key;
        lokasi_provinsi = hit.province;
        break;
      }
    }
  }

  // 3. Stripped city match (longest first) if still no city
  if (!lokasi_kabupaten) {
    for (const c of STRIPPED_CITY_LIST) {
      if (c.regex.test(text)) {
        lokasi_kabupaten = c.name;
        city_key = c.key;
        lokasi_provinsi = c.province;
        break;
      }
    }
  }

  // 4. Explicit province match
  if (!lokasi_provinsi) {
    for (const p of PROVINCE_MATCHERS) {
      if (p.regex.test(text)) {
        lokasi_provinsi = p.prov;
        break;
      }
    }
  }

  // 5. Kamus unit kerja spesifik (Taman Nasional, Balai Wilayah Romawi, BPDAS, Kementan, KKP, typo kota)
  if (!lokasi_provinsi) {
    const unitHit = extractUnitGeo(text);
    if (unitHit) {
      lokasi_provinsi = unitHit.prov;
      if (!lokasi_kabupaten && unitHit.city) {
        lokasi_kabupaten = unitHit.city;
        city_key = unitHit.city.toLowerCase().replace(/\./g, '');
      }
    }
  }

  // 6. Geo alias fallback (Polda, Singosari, Ambarawa, Komodo, etc.)
  if (!lokasi_provinsi) {
    for (const a of GEO_ALIASES) {
      if (a.re.test(text)) {
        lokasi_provinsi = a.prov;
        if (!lokasi_kabupaten && a.city) {
          lokasi_kabupaten = a.city;
          city_key = a.city.toLowerCase().replace(/\./g, '');
        }
        break;
      }
    }
  }

  return {
    lokasi_kabupaten,
    city_key,
    lokasi_provinsi,
    regional_label
  };
}

// ======================= PLACEMENT CLASSIFIER =======================

function parseHierarchy(lokasiFormasi) {
  let parts = String(lokasiFormasi || '')
    .split('|')
    .map((p) => normalizeWhitespace(p))
    .filter(Boolean);
  if (parts.length > 1 && /^\d+$/.test(parts[0])) {
    parts = parts.slice(1);
  }
  if (parts.length <= 1) {
    return {
      unit_eselon1: parts[0] || '',
      unit_penempatan: parts[0] || ''
    };
  }
  const startIdx = /^(kementerian|badan|kejaksaan|kepolisian|mahkamah)/i.test(parts[0]) ? 1 : 0;
  return {
    unit_eselon1: parts[startIdx] || parts[0],
    unit_penempatan: parts[parts.length - 1]
  };
}

function makePlacement(scopeKey, note, geoOverride = null) {
  const meta = PLACEMENT_SCOPES[scopeKey] || PLACEMENT_SCOPES.UNIT_LOCKED;
  return {
    placement_scope: meta.code,
    placement_label: meta.label,
    placement_note: note,
    geoOverride
  };
}

function classifyPlacement(instansi, lokasiFormasi, geo) {
  const ins = normalizeWhitespace(instansi);
  const lok = normalizeWhitespace(lokasiFormasi);
  const insLower = ins.toLowerCase();
  const lokLower = lok.toLowerCase();

  // 1. Kementerian Luar Negeri -> Global Rotation
  if (insLower.includes('luar negeri')) {
    return makePlacement(
      'GLOBAL_ROTATION',
      'Pool nasional Kemenlu: penempatan bergilir di Kantor Pusat Jakarta serta Perwakilan RI luar negeri (KBRI/KJRI/PTRI).',
      { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional + Luar Negeri', regional_label: 'Jakarta & Perwakilan RI LN' }
    );
  }

  // 2. Kemenimipas -> Closed Cluster Codes
  if (insLower.includes('imigrasi dan pemasyarakatan')) {
    if (/^(upt|kantor wilayah|unit pusat)\b.*\d+$/i.test(lok)) {
      return makePlacement(
        'CLUSTER_CODE',
        `SSCASN hanya menampilkan kode kluster numerik ("${lok}"). Wajib cek lampiran PDF Kemenimipas untuk daftar kota/Lapas/Kanim di dalam kluster ini.`,
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Kode Kluster (Cek PDF)', regional_label: lok }
      );
    }
  }

  // 3. BPS -> Provinsi Locked vs BPS Pusat
  if (insLower === 'badan pusat statistik') {
    if (lokLower === 'bps pusat') {
      return makePlacement(
        'HQ_ONLY',
        'Kunci Kantor Pusat BPS di Jakarta.',
        { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
      );
    }
    return makePlacement(
      'REGIONAL_LOCKED',
      `Kunci tingkat ${lok}; unit BPS Kabupaten/Kota di dalam provinsi tersebut ditentukan oleh BPS.`,
      { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: geo.lokasi_provinsi || lok.replace(/^Provinsi\s+/i, ''), regional_label: lok }
    );
  }

  // 4. BPK -> 4 Regional Pulau vs Unit Pusat / Perwakilan
  if (insLower === 'badan pemeriksa keuangan') {
    if (/^regional\s+/i.test(lok)) {
      return makePlacement(
        'REGIONAL_LOCKED',
        `Pilih ${lok}; penempatan ke BPK Perwakilan Provinsi di dalam regional ini ditentukan BPK Pusat.`,
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: lok, regional_label: lok }
      );
    }
    if (geo.lokasi_provinsi && geo.lokasi_provinsi !== 'DKI Jakarta') {
      return makePlacement(
        'UNIT_LOCKED',
        `Kunci langsung ke kantor/unit spesifik: ${lok}.`,
        null
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Penempatan di Kantor Pusat BPK RI Jakarta (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 5. Mahkamah Agung -> National Pool Codes
  if (insLower.includes('mahkamah agung')) {
    return makePlacement(
      'NATIONAL_POOL',
      `Pool nasional berkode jabatan (${lok.split(' - ')[0]}); penempatan ke Pengadilan (PN/PA/PTUN) seluruh Indonesia ditentukan MA Pusat.`,
      { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Seluruh RI)', regional_label: 'Pool Nasional MA' }
    );
  }

  // 6. Kementerian Keuangan -> Eselon I National Pool
  if (insLower === 'kementerian keuangan') {
    return makePlacement(
      'NATIONAL_POOL',
      `Memilih Unit Eselon I (${lok}); lokasi kantor fisik KPP/KPPBC/Kanwil di seluruh NKRI ditentukan oleh Kementerian Keuangan.`,
      { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Seluruh RI)', regional_label: lok }
    );
  }

  // 7. Kejaksaan RI -> National Pool vs RS Adhyaksa
  if (insLower.includes('kejaksaan')) {
    if (/rumah sakit adhyaksa/i.test(lok)) {
      return makePlacement(
        'UNIT_LOCKED',
        `Kunci langsung ke unit fasilitas kesehatan spesifik: ${lok}.`,
        null
      );
    }
    return makePlacement(
      'NATIONAL_POOL',
      'Pool nasional Kejaksaan RI: penempatan Kejaksaan Tinggi / Kejaksaan Negeri seluruh Indonesia ditetapkan oleh SK Jambin.',
      { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Seluruh RI)', regional_label: 'Pool Nasional Kejaksaan' }
    );
  }

  // 8. BPKP -> Pool Nasional vs Sekretariat/Pusdiklatwas
  if (insLower.includes('pengawasan keuangan dan pembangunan')) {
    if (lokLower === insLower) {
      return makePlacement(
        'NATIONAL_POOL',
        'Pool nasional BPKP (98,4% kuota); penempatan Kantor Pusat atau Perwakilan BPKP Provinsi seluruh Indonesia ditentukan Pusat.',
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Seluruh RI)', regional_label: 'Pool Nasional BPKP' }
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Pusat/Diklat BPKP: ${lok}.`,
      {
        lokasi_kabupaten: geo.lokasi_kabupaten || 'Kab. Bogor',
        city_key: geo.city_key || 'kab bogor',
        lokasi_provinsi: geo.lokasi_provinsi || (/pusat pendidikan/i.test(lok) ? 'Jawa Barat' : 'DKI Jakarta'),
        regional_label: ''
      }
    );
  }

  // 9. Kementerian Hukum -> Pool Kanwil vs Unit Utama vs Unit Spesifik
  if (insLower === 'kementerian hukum') {
    if (/kantor wilayah/i.test(lok)) {
      return makePlacement(
        'NATIONAL_POOL',
        'Pool Kantor Wilayah Kementerian Hukum; provinsi penempatan ditentukan oleh Kementerian Hukum Pusat.',
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Seluruh Kanwil RI)', regional_label: 'Pool Kanwil Kemenkum' }
      );
    }
    if (/politeknik pengayoman/i.test(lok)) {
      return makePlacement(
        'UNIT_LOCKED',
        `Kunci langsung ke Politeknik Pengayoman Indonesia (${lok}).`,
        { lokasi_kabupaten: 'Kota Tangerang', city_key: 'kota tangerang', lokasi_provinsi: 'Banten', regional_label: '' }
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Penempatan Unit Utama / Direktorat Pusat Kementerian Hukum di Jakarta (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Selatan', city_key: 'kota adm jakarta selatan', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 10. Kementerian HAM -> National Pool vs Setjen
  if (insLower === 'kementerian hak asasi manusia') {
    if (lokLower === insLower) {
      return makePlacement(
        'NATIONAL_POOL',
        'Pool nasional Kementerian HAM; penempatan unit pusat maupun wilayah ditentukan instansi.',
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Pusat & Wilayah)', regional_label: 'Pool Nasional KemenHAM' }
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Penempatan unit pusat ${lok}.`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Selatan', city_key: 'kota adm jakarta selatan', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 11. BSSN -> HQ Only
  if (insLower.includes('siber dan sandi negara')) {
    return makePlacement(
      'HQ_ONLY',
      'Penempatan terpusat di lingkungan Badan Siber dan Sandi Negara (Jakarta/Depok/Bogor).',
      { lokasi_kabupaten: 'Kota Depok', city_key: 'kota depok', lokasi_provinsi: 'Jawa Barat', regional_label: 'Pusat (Jabodetabek)' }
    );
  }

  // 12. Kementerian Koperasi -> HQ Only
  if (insLower === 'kementerian koperasi') {
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Kementerian Koperasi (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Selatan', city_key: 'kota adm jakarta selatan', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 13. Kemendukbangga / BKKBN -> Perwakilan Provinsi vs Pusat/UPT Diklat
  if (insLower.includes('bkkbn') || insLower.includes('kependudukan')) {
    if (/perwakilan bkkbn provinsi/i.test(lok)) {
      return makePlacement(
        'REGIONAL_LOCKED',
        `Kunci tingkat provinsi di ${geo.lokasi_provinsi || lok}; penempatan kabupaten/kota di dalam provinsi mengikuti kebutuhan Perwakilan BKKBN.`,
        null
      );
    }
    if (/balai diklat|upt\./i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci unit UPT Balai Diklat: ${lok}.`, null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Kemendukbangga/BKKBN (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Timur', city_key: 'kota adm jakarta timur', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 14. Kementerian Kehutanan -> Regional Gakkum & Karhutla vs UPT Tapak vs HQ
  if (insLower === 'kementerian kehutanan') {
    if (/balai (penegakan hukum kehutanan|pengendalian kebakaran hutan) wilayah/i.test(lok)) {
      const isKarhutla = /kebakaran hutan/i.test(lok);
      let regionalProv = 'Regional Kehutanan';
      if (/maluku dan papua/i.test(lok)) regionalProv = 'Regional Maluku & Papua';
      else if (/jawa,\s*bali/i.test(lok)) regionalProv = 'Regional Jawa, Bali & Nusa Tenggara';
      else if (/kalimantan/i.test(lok)) regionalProv = 'Regional Kalimantan';
      else if (/sumatera/i.test(lok)) regionalProv = 'Regional Sumatera';
      else if (/sulawesi/i.test(lok)) regionalProv = 'Regional Sulawesi';

      const scopeUnitDesc = isKarhutla
        ? 'Balai Pengendalian Karhutla / Manggala Agni'
        : 'Balai Gakkum & Seksi Wilayah';

      return makePlacement(
        'REGIONAL_LOCKED',
        `Kunci regional ${regionalProv} (${scopeUnitDesc}); titik pos lapangan diatur Kepala Balai.`,
        {
          lokasi_kabupaten: '',
          city_key: '',
          lokasi_provinsi: regionalProv,
          regional_label: regionalProv
        }
      );
    }
    if (/\bbalai\b|taman nasional|\bupt\b/i.test(lok)) {
      return makePlacement(
        'UNIT_LOCKED',
        'Kunci Unit Pelaksana Teknis (UPT/Balai) spesifik; titik pos/resort di dalam kawasan kerja UPT diatur Kepala Balai.',
        null
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Kementerian Kehutanan (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 15. KKP -> Mixed UPT vs Pool Eselon I
  if (insLower.includes('kelautan dan perikanan')) {
    if (!lok.includes('|') && /^(direktorat jenderal|badan )/i.test(lok)) {
      return makePlacement(
        'NATIONAL_POOL',
        `Pool Eselon I (${lok}) tanpa nama UPT spesifik; penempatan unit kerja di bawah Eselon I ditentukan KKP Pusat.`,
        { lokasi_kabupaten: '', city_key: '', lokasi_provinsi: 'Nasional (Pool Eselon I KKP)', regional_label: lok }
      );
    }
    if (/\b(balai|pelabuhan|stasiun|pangkalan|loka|sekolah|politeknik|akademi)\b/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke UPT/satuan kerja spesifik: ${lok}.`, null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat KKP (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 16. Kementerian Pertanian -> Balai/UPT vs Ditjen Pusat
  if (insLower === 'kementerian pertanian') {
    if (/\b(balai|loka|stasiun|politeknik|sekolah|kebun|museum|karantina)\b/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke Balai/UPT spesifik: ${lok}.`, null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Kementerian Pertanian Jakarta (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Selatan', city_key: 'kota adm jakarta selatan', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 17. Badan Gizi Nasional -> KPPG Kab/Kota vs Pusat
  if (insLower === 'badan gizi nasional') {
    if (/kppg/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke satuan pelayanan daerah: ${lok}.`, null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Badan Gizi Nasional (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 18. Kementerian Agama -> Campus/Prodi Locked
  if (insLower === 'kementerian agama') {
    if (/uin|iain|iahn|stain|stahn|iakn|stakn|stakpn|stkh|universitas|institut|politeknik|akademi|lldikti/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', 'Kunci langsung hingga kampus PTKN, fakultas, dan program studi yang dilamar.', null);
    }
  }

  // 18b. Kemdiktisaintek -> Kampus PTN/Politeknik/ISI, SMA Unggul Garuda, LLDikti I-XVII, atau Unit Pusat Jakarta
  if (insLower.includes('pendidikan tinggi')) {
    if (/lembaga\s+layanan\s+pendidikan\s+tinggi|\blldikti\b/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke kantor LLDikti wilayah tujuan (${lok}).`, null);
    }
    if (/sma\s+unggul\s+garuda/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke unit SMA Unggul Garuda tujuan (${lok}).`, null);
    }
    if (/\b(universitas|institut|politeknik|akademi)\b/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', 'Kunci langsung hingga kampus PTN/Politeknik, fakultas, dan program studi yang dilamar.', null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Kemdiktisaintek Jakarta (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 19. Polri PNS -> Polda / Rumkit / Satker
  if (insLower.includes('kepolisian')) {
    if (/polda|polres|rumkit|bhayangkara/i.test(lok) && !/pusdokkes polri$/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci spesifik ke satuan kerja/Polda/Rumkit: ${lok}.`, null);
    }
    if (/polda/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci spesifik satuan kerja di Polda: ${lok}.`, null);
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci satuan kerja Mabes/Lemdiklat/Pusdokkes Polri Pusat (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Selatan', city_key: 'kota adm jakarta selatan', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 19b. Kementerian Sosial -> Sekolah Rakyat PPPK Teknis (Wilayah I-IV)
  if (insLower === 'kementerian sosial') {
    const srMatch = lok.match(/pusat pendidikan.*wilayah\s+(IV|III|II|I)\b/i);
    if (srMatch) {
      const rom = srMatch[1].toUpperCase();
      const SR_REGIONS = {
        I: { prov: 'Regional Sumatera', reg: 'Wilayah I (Sumatera)' },
        II: { prov: 'Regional Jawa, Bali & NTB', reg: 'Wilayah II (Jawa, Bali & NTB)' },
        III: { prov: 'Regional Kalimantan & Sulawesi', reg: 'Wilayah III (Kalimantan & Sulawesi)' },
        IV: { prov: 'Regional Maluku, NTT & Papua', reg: 'Wilayah IV (Maluku, NTT & Papua)' }
      };
      const hit = SR_REGIONS[rom];
      if (hit) {
        return makePlacement(
          'REGIONAL_LOCKED',
          `Kunci regional ${hit.reg} untuk tenaga teknis Sekolah Rakyat Kementerian Sosial.`,
          {
            lokasi_kabupaten: '',
            city_key: '',
            lokasi_provinsi: hit.prov,
            regional_label: hit.reg
          }
        );
      }
    }
  }

  // 19c. Kementerian Kesehatan -> 100% UNIT_LOCKED (Puskesmas + RSUP + RSUD Pengampuan)
  if (insLower === 'kementerian kesehatan') {
    const parts = lok.split('|').map((s) => normalizeWhitespace(s)).filter(Boolean);
    const parentUnit = parts[2] || '';
    const last = parts[parts.length - 1] || '';
    let geoOverride = null;
    if (parts.length >= 4 && !/sekretariat direktorat jenderal/i.test(parentUnit)) {
      const leafGeo = extractGeo(last);
      if (leafGeo.lokasi_provinsi) geoOverride = leafGeo;
    }

    let note = `Kunci langsung ke Rumah Sakit Vertikal Kemenkes: ${parentUnit || lok}.`;
    if (/puskesmas/i.test(last)) {
      note = `Kunci langsung ke Puskesmas spesifik: ${last}.`;
    } else if (/\b(rs\s+umum\s+daerah|rsud|rs\s+daerah|rs\s+umum\s+(?!pusat)|rs\s+mandalika|rs\s+bahteramas|rs\s+benyamin)\b/i.test(last)) {
      note = `Kunci langsung ke RSUD penempatan pengampuan (${last}) di bawah binaan ${parentUnit}.`;
    }
    return makePlacement('UNIT_LOCKED', note, geoOverride);
  }

  // 19d. Badan Intelijen Negara -> Binda (Pool Nasional) vs STIN (Bogor) vs Kantor Pusat Jaksel
  if (insLower === 'badan intelijen negara') {
    if (/badan intelijen negara di daerah/i.test(lok)) {
      return makePlacement(
        'NATIONAL_POOL',
        'Pool Badan Intelijen Negara di Daerah (Binda); penempatan provinsi/wilayah operasi seluruh RI ditentukan BIN Pusat.',
        {
          lokasi_kabupaten: '',
          city_key: '',
          lokasi_provinsi: 'Nasional (Seluruh Binda RI)',
          regional_label: 'Pool Binda BIN'
        }
      );
    }
    if (/sekolah tinggi intelijen negara/i.test(lok)) {
      return makePlacement(
        'UNIT_LOCKED',
        'Kunci langsung ke kampus Sekolah Tinggi Intelijen Negara (STIN), Sentul, Kab. Bogor.',
        {
          lokasi_kabupaten: 'Kab. Bogor',
          city_key: 'kab bogor',
          lokasi_provinsi: 'Jawa Barat',
          regional_label: ''
        }
      );
    }
    return makePlacement(
      'HQ_ONLY',
      `Kunci unit Kantor Pusat Badan Intelijen Negara di Jakarta Selatan (${lok}).`,
      {
        lokasi_kabupaten: 'Kota Adm. Jakarta Selatan',
        city_key: 'kota adm jakarta selatan',
        lokasi_provinsi: 'DKI Jakarta',
        regional_label: ''
      }
    );
  }

  // 19e. Kemendikdasmen -> SNT Regional I-IV vs UPT BBPMP/BPMP/BGTK/KGTK/BBPPMPV/Balai Bahasa vs Pusat Jakarta/Depok
  if (insLower === 'kementerian pendidikan dasar dan menengah') {
    const sntMatch = lok.match(/sekolah\s+nasional\s+terintegrasi\s+regional\s+(III\s*&\s*IV|IV|III|II|I)\b/i);
    if (sntMatch) {
      const regKey = sntMatch[1].replace(/\s+/g, ' ').toUpperCase();
      const SNT_REGIONS = {
        I: {
          prov: 'Regional Sumatera (SNT)',
          reg: 'Regional I (Sumatera — 14 titik Kab/Kota)',
          note: 'Pool Regional I Sekolah Nasional Terintegrasi (SNT): penempatan di unit SNT wilayah Sumatera (Aceh, Sumut, Sumbar, Riau, Jambi, Babel, Lampung).'
        },
        II: {
          prov: 'Regional Jawa & Kalimantan (SNT)',
          reg: 'Regional II (Jawa & Kalimantan — 11 titik)',
          note: 'Pool Regional II Sekolah Nasional Terintegrasi (SNT): penempatan di unit SNT wilayah Jawa, Sambas, Tarakan, atau Otorita IKN.'
        },
        III: {
          prov: 'Regional Sulawesi (SNT)',
          reg: 'Regional III (Sulawesi — 7 titik Kab/Kota)',
          note: 'Pool Regional III Sekolah Nasional Terintegrasi (SNT): penempatan di unit SNT wilayah Sulawesi (Gowa, Bone Bolango, Donggala, Sigi, Bolmong, Minut, Buton Tengah).'
        },
        IV: {
          prov: 'Regional Maluku, NTT & Papua (SNT)',
          reg: 'Regional IV (NTT, Maluku & Papua — 5 titik Kab/Kota)',
          note: 'Pool Regional IV Sekolah Nasional Terintegrasi (SNT): penempatan di unit SNT wilayah NTT (Kupang/Sumba), Maluku Utara (Tidore), dan Papua Selatan (Mappi).'
        },
        'III & IV': {
          prov: 'Regional Sulawesi, Maluku, NTT & Papua (SNT)',
          reg: 'Regional III & IV (Gabungan Indonesia Timur)',
          note: 'Pool gabungan Regional III & IV Sekolah Nasional Terintegrasi (SNT): cakupan Sulawesi, Nusa Tenggara Timur, Maluku, dan Papua.'
        }
      };
      const hit = SNT_REGIONS[regKey];
      if (hit) {
        return makePlacement('REGIONAL_LOCKED', hit.note, {
          lokasi_kabupaten: '',
          city_key: '',
          lokasi_provinsi: hit.prov,
          regional_label: hit.reg
        });
      }
    }

    if (/\b(balai\s+(?:besar|pengembangan|pengelolaan|guru|penjaminan|bahasa)|kantor\s+guru\s+dan\s+tenaga\s+kependidikan)\b/i.test(lok)) {
      return makePlacement('UNIT_LOCKED', `Kunci langsung ke UPT Kemendikdasmen: ${lok}.`, null);
    }

    if (/pusat\s+pelatihan\s+sumber\s+daya\s+manusia/i.test(lok)) {
      return makePlacement(
        'HQ_ONLY',
        `Kunci unit PPSDM Kemendikdasmen di Bojongsari, Depok (${lok}).`,
        { lokasi_kabupaten: 'Kota Depok', city_key: 'kota depok', lokasi_provinsi: 'Jawa Barat', regional_label: '' }
      );
    }

    return makePlacement(
      'HQ_ONLY',
      `Kunci Unit Utama / Direktorat Pusat Kemendikdasmen Jakarta (${lok}).`,
      { lokasi_kabupaten: 'Kota Adm. Jakarta Pusat', city_key: 'kota adm jakarta pusat', lokasi_provinsi: 'DKI Jakarta', regional_label: '' }
    );
  }

  // 20. Fallback for Kemenpora, etc.
  if (geo.lokasi_kabupaten || /balai|rsup|poltekkes|sekolah|upt|bbkk|kab\.|kota /i.test(lok)) {
    return makePlacement('UNIT_LOCKED', `Kunci lokasi/unit penempatan: ${lok}.`, null);
  }
  if (geo.lokasi_provinsi) {
    return makePlacement('REGIONAL_LOCKED', `Kunci tingkat wilayah ${geo.lokasi_provinsi}.`, null);
  }
  return makePlacement('HQ_ONLY', `Kunci unit penempatan: ${lok}.`, null);
}

// ======================= DEALBREAKER EXTRACTOR =======================

function extractDealbreakers(persyaratanArr, isButuhStr, jenisFormasi, usiaMin, usiaMax) {
  const flags = [];
  const seen = new Set();
  const addFlag = (label) => {
    if (!seen.has(label)) {
      seen.add(label);
      flags.push(label);
    }
  };

  if (String(isButuhStr) === '1') addFlag('Wajib STR');
  if (String(jenisFormasi || '').toUpperCase().includes('DISABILITAS')) {
    addFlag('Khusus Disabilitas (Video+Ket)');
  }
  if (Number(usiaMax) > 0 && Number(usiaMax) < 35) {
    addFlag(`Batas Usia ${usiaMin || 18}–${usiaMax} th`);
  }

  const joined = (Array.isArray(persyaratanArr) ? persyaratanArr : [])
    .map((p) => String(p?.nama || ''))
    .join('\n');

  if (/toefl|ielts|toeic|kemampuan bahasa asing/i.test(joined)) addFlag('TOEFL/IELTS');
  if (/tinggi badan|body mass index|\bbmi\b/i.test(joined)) addFlag('Tinggi & BMI');
  if (/belum menikah|belum pernah menikah/i.test(joined)) addFlag('Belum Menikah');
  if (/bela diri|beladiri/i.test(joined)) addFlag('Sertifikat Bela Diri');
  if (/buta warna/i.test(joined)) addFlag('Tidak Buta Warna');
  if (/skck|catatan kepolisian/i.test(joined)) addFlag('Wajib SKCK');
  if (/pengendalian kebakaran hutan|karhutla/i.test(joined)) addFlag('Sertifikat Karhutla');
  if (/scan rapor/i.test(joined)) addFlag('Scan Rapor Asli');
  if (/kesediaan penempatan|tidak mengajukan mutasi/i.test(joined)) addFlag('Pernyataan Penempatan');
  if (/bebas.*permasalahan hukum/i.test(joined)) addFlag('Bebas Masalah Hukum');
  if (/pengalaman mengajar/i.test(joined)) addFlag('Pengalaman Mengajar');

  return flags;
}

// ======================= FULL ROW NORMALIZER =======================

function normalizeBknRecord(raw, syncedAt = new Date().toISOString()) {
  const id = normalizeWhitespace(raw.id);
  const instansi = normalizeWhitespace(raw.instansi);
  const instansi_slug = getInstansiSlug(instansi);
  const lokasi_formasi = normalizeWhitespace(raw.lokasi_formasi);

  const prodiList = splitPendidikan(raw.nama_pendidikan);
  const { jenjang, jenjang_text } = parseJenjang(raw.group_pendidikan, prodiList);

  const baseGeo = extractGeo(lokasi_formasi);
  const placement = classifyPlacement(instansi, lokasi_formasi, baseGeo);
  const finalGeo = placement.geoOverride || baseGeo;
  const hierarchy = parseHierarchy(lokasi_formasi);

  const persyaratan = Array.isArray(raw.persyaratan) ? raw.persyaratan : [];
  const persyaratan_text = persyaratan
    .map((p) => normalizeWhitespace(String(p?.nama || '').replace(/<[^>]+>/g, ' ')))
    .filter(Boolean)
    .join('\n');

  const is_butuh_str = String(raw.is_butuh_str) === '1' ? 1 : 0;
  const is_disabilitas =
    String(raw.is_disabilitas) === '1' ||
    String(raw.jenis_formasi || '').toUpperCase().includes('DISABILITAS')
      ? 1
      : 0;

  const usia_min = raw.usia_min != null ? Number.parseInt(raw.usia_min, 10) || 0 : 0;
  const usia_max = raw.usia_max != null ? Number.parseInt(raw.usia_max, 10) || 0 : 0;
  const penghasilan_min = Math.max(0, Number.parseInt(raw.penghasilan_min || 0, 10) || 0);
  const penghasilan_max = Math.max(penghasilan_min, Number.parseInt(raw.penghasilan_max || 0, 10) || 0);
  const jumlah = Math.max(0, Number.parseInt(raw.jumlah || 0, 10) || 0);

  const dealbreakers = extractDealbreakers(persyaratan, is_butuh_str, raw.jenis_formasi, usia_min, usia_max);

  return {
    id,
    event_id: normalizeWhitespace(raw.event_id),
    nama_event: normalizeWhitespace(raw.nama_event),
    rekrutmen_id: normalizeWhitespace(raw.rekrutmen_id),
    instansi,
    instansi_slug,
    jenis_pengadaan: normalizeWhitespace(raw.jenis_pengadaan),
    jenis_formasi: normalizeWhitespace(raw.jenis_formasi || 'UMUM'),
    periode: Number.parseInt(raw.periode || 1, 10) || 1,
    jabatan_kode: normalizeWhitespace(raw.jabatan_kode),
    nama_jabatan: normalizeWhitespace(raw.nama_jabatan),
    group_pendidikan: normalizeWhitespace(raw.group_pendidikan),
    nama_pendidikan: prodiList.map((p) => p.prodi_nama).join(' | '),
    prodi_list: prodiList,
    prodi_count: prodiList.length,
    jenjang_json: JSON.stringify(jenjang),
    jenjang_text,
    lokasi_formasi,
    unit_eselon1: hierarchy.unit_eselon1,
    unit_penempatan: hierarchy.unit_penempatan,
    placement_scope: placement.placement_scope,
    placement_label: placement.placement_label,
    placement_note: placement.placement_note,
    lokasi_kabupaten: finalGeo.lokasi_kabupaten || '',
    city_key: finalGeo.city_key || '',
    lokasi_provinsi: finalGeo.lokasi_provinsi || '',
    regional_label: finalGeo.regional_label || '',
    is_disabilitas,
    is_butuh_str,
    jumlah,
    usia_min,
    usia_max,
    penghasilan_min,
    penghasilan_max,
    jobdesc: String(raw.jobdesc || '').trim(),
    persyaratan_json: JSON.stringify(persyaratan),
    persyaratan_text,
    dealbreakers_json: JSON.stringify(dealbreakers),
    dealbreakers_text: dealbreakers.join(' | '),
    synced_at: syncedAt
  };
}

function classifyWilayahGroup(provName) {
  const s = normalizeWhitespace(provName);
  if (/^(Nasional|Kode Kluster)/i.test(s)) return 'nasional';
  if (/^Regional\s+/i.test(s)) return 'regional';
  return 'provinsi';
}

module.exports = {
  NATIONAL_TARGET_QUOTA,
  PHTC_TARGET_QUOTA,
  OTHER_PRIORITY_TARGET_QUOTA,
  ACTIVE_EVENT,
  INSTANSI_LIST,
  PLACEMENT_SCOPES,
  JENJANG_ORDER,
  normalizeWhitespace,
  getInstansiMeta,
  getInstansiSlug,
  splitPendidikan,
  parseJenjang,
  extractGeo,
  classifyPlacement,
  classifyWilayahGroup,
  extractDealbreakers,
  normalizeBknRecord
};
