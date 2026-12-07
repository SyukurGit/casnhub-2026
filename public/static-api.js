'use strict';

window.CASNStaticApi = (() => {
  let snapshotPromise = null;

  function normalizeWs(str) {
    return String(str || '').trim().replace(/\s+/g, ' ');
  }

  function tokenizeSearch(raw) {
    if (!raw || typeof raw !== 'string') return [];
    const cleaned = raw.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!cleaned) return [];
    return cleaned
      .split(/\s+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 12);
  }

  function normHaystack(raw) {
    return ' ' + String(raw || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  }

  function hydrateSnapshot(raw) {
    const metaBySlug = new Map();
    const metaByKey = new Map();
    for (const item of raw.registry || []) {
      metaBySlug.set(item.slug, item);
      metaByKey.set(normalizeWs(item.api_name).toLowerCase(), item);
      metaByKey.set(normalizeWs(item.nama_display).toLowerCase(), item);
      if (item.singkatan) metaByKey.set(normalizeWs(item.singkatan).toLowerCase(), item);
      for (const alias of item.aliases || []) {
        metaByKey.set(normalizeWs(alias).toLowerCase(), item);
      }
    }

    const getInstansiMeta = (nameOrSlug) => {
      const clean = normalizeWs(nameOrSlug);
      if (!clean) return null;
      return metaBySlug.get(clean) || metaByKey.get(clean.toLowerCase()) || null;
    };

    const rowById = new Map();
    const rows = raw.rows.map((t) => {
      const pl = raw.placements[t[18]] || ['UNIT_LOCKED', '', ''];
      const pv = raw.provinsis[t[20]] || ['', 'Lainnya'];
      const instansi = raw.instansiNames[t[5]] || '';
      const instansiSlug = raw.instansiSlugs[t[6]] || '';
      const meta = getInstansiMeta(instansiSlug || instansi);
      const jenjang = Array.isArray(t[13]) ? t[13] : [];
      const jenjangText = jenjang.join(' ');
      const jenisFormasi = raw.jenisFormasi[t[8]] || 'UMUM';
      const namaPendidikan = raw.pendidikans[t[12]] || '';
      const jobdesc = raw.jobdescs[t[29]] || '';
      const syaratArr = raw.syarats[t[30]] || [];
      const dealbreakers = Array.isArray(t[31]) ? t[31] : [];
      const pi = Array.isArray(t[33]) ? t[33] : [];

      const sBidang = normHaystack(`${t[10]} ${namaPendidikan}`);
      const sBidangDesc = normHaystack(`${t[10]} ${namaPendidikan} ${jobdesc}`);
      const syaratText = syaratArr.map((s) => s?.nama || '').join(' ');
      const sAll = normHaystack(
        `${t[10]} ${instansi} ${t[15]} ${t[17]} ${t[19]} ${pv[0]} ${namaPendidikan} ${jenjangText} ${jenisFormasi} ${pl[1]} ${jobdesc} ${syaratText} ${dealbreakers.join(' ')}`
      );

      const obj = {
        id: t[0],
        event_id: t[1],
        rekrutmen_id: t[2],
        periode: t[3],
        nama_event: raw.events[t[4]] || '',
        instansi,
        instansi_slug: instansiSlug,
        instansi_singkatan: meta?.singkatan || '',
        instansi_logo: meta?.logo_url || '',
        instansi_portal_url: meta?.portal_url || '',
        instansi_pengumuman_url: meta?.pengumuman_url || meta?.portal_url || '',
        instansi_pengumuman_no: meta?.pengumuman_no || '',
        instansi_pdf_label: meta?.pdf_label || '',
        jenis_pengadaan: raw.jenisPengadaan[t[7]] || '',
        jenis_formasi: jenisFormasi,
        jabatan_kode: t[9],
        nama_jabatan: t[10],
        group_pendidikan: raw.groupPend[t[11]] || '',
        nama_pendidikan: namaPendidikan,
        jenjang,
        jenjangSet: new Set(jenjang),
        prodi_count: t[14],
        lokasi_formasi: t[15],
        unit_eselon1: t[16],
        unit_penempatan: t[17],
        placement_scope: pl[0],
        placement_label: pl[1],
        placement_note: pl[2],
        lokasi_kabupaten: t[19],
        lokasi_provinsi: pv[0],
        wilayah_group: pv[1],
        regional_label: raw.regionals[t[21]] || '',
        is_disabilitas: t[22] === 1,
        is_butuh_str: t[23] === 1,
        jumlah: t[24],
        usia_min: t[25],
        usia_max: t[26],
        penghasilan_min: t[27],
        penghasilan_max: t[28],
        jobdesc,
        syaratArr,
        dealbreakers,
        dealbreakers_text: dealbreakers.join(' | '),
        synced_at: t[32],
        pi,
        piSet: new Set(pi),
        _sJabatan: normHaystack(t[10]),
        _sBidang: sBidang,
        _sBidangDesc: sBidangDesc,
        _sAll: sAll
      };
      rowById.set(obj.id, obj);
      return obj;
    });

    const prodiNormSet = new Set((raw.prodis || []).map((p) => p[0]));
    return { raw, rows, rowById, getInstansiMeta, prodiNormSet };
  }

  async function loadSnapshot() {
    if (!snapshotPromise) {
      snapshotPromise = fetch('./data/snapshot.json')
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status} memuat snapshot.json`);
          return r.json();
        })
        .then(hydrateSnapshot);
    }
    return snapshotPromise;
  }

  function parseProdiQuery(rawProdi) {
    const clean = normalizeWs(rawProdi);
    if (!clean) return null;
    const upper = clean.toUpperCase();
    const m = upper.match(/^(SLTA\/SMK|SLTA|SMA|SMK|DIPLOMA\s*(?:III|3|IV|4)|D-?(?:III|3|IV|4)|S-?[123]|PROFESI)\b(.*)$/);
    if (!m) {
      return { canonUpper: upper, targetJenjang: '', rest: upper, hasPrefix: false };
    }

    const rawPrefix = m[1].replace(/\s+/g, ' ');
    const rest = normalizeWs(m[2] || '');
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

  function buildProdiMatcher(snap, rawProdi) {
    const parsed = parseProdiQuery(rawProdi);
    if (!parsed) return null;

    const matchedIds = new Set();
    const prodis = snap.raw.prodis;
    const isExact = Boolean(parsed.hasPrefix && parsed.targetJenjang && snap.prodiNormSet.has(parsed.canonUpper));

    for (let i = 0; i < prodis.length; i += 1) {
      const pNorm = prodis[i][0];
      const pJenjang = prodis[i][2];
      let ok = false;
      if (parsed.hasPrefix && parsed.targetJenjang) {
        if (isExact) {
          ok = pNorm === parsed.canonUpper || (pNorm.includes('SEMUA JURUSAN') && pJenjang === parsed.targetJenjang);
        } else if (parsed.rest) {
          ok = pJenjang === parsed.targetJenjang && (pNorm.includes(parsed.rest) || pNorm.includes('SEMUA JURUSAN'));
        } else {
          ok = pJenjang === parsed.targetJenjang;
        }
      } else {
        ok = pNorm.includes(parsed.canonUpper);
      }
      if (ok) matchedIds.add(i);
    }

    if (matchedIds.size === 0) return () => false;
    if (matchedIds.size === 1) {
      const singleIdx = matchedIds.values().next().value;
      return (row) => row.piSet.has(singleIdx);
    }
    return (row) => row.pi.some((idx) => matchedIds.has(idx));
  }

  function prepareFilterSpec(snap, filters = {}) {
    const cleanEvent = normalizeWs(filters.event ?? snap.raw.activeEvent);
    const filterAllEvents = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
    const tokens = tokenizeSearch(filters.q);
    const cleanScope = String(filters.search_scope || 'bidang').toLowerCase();

    const cleanInstansi = normalizeWs(filters.instansi);
    const insMeta = cleanInstansi ? snap.getInstansiMeta(cleanInstansi) : null;
    const insTargetSlug = insMeta ? insMeta.slug : cleanInstansi.toLowerCase();
    const insTargetLower = cleanInstansi.toLowerCase();

    const cleanPlacement = normalizeWs(filters.placement).toUpperCase();
    const validPlacement = cleanPlacement && snap.raw.placementScopes[cleanPlacement] ? cleanPlacement : '';
    const cleanJenjang = normalizeWs(filters.jenjang);
    const prodiMatchFn = buildProdiMatcher(snap, filters.prodi);
    const cleanProv = normalizeWs(filters.provinsi);
    const cleanJenis = normalizeWs(filters.jenis_formasi).toUpperCase();
    const strFilter = filters.str === '1' || filters.str === 'true' ? 1 : filters.str === '0' || filters.str === 'false' ? 0 : -1;
    const disabOnly = filters.disabilitas === '1' || filters.disabilitas === 'true';
    const minSalary = Number.parseInt(filters.gaji_min, 10);
    const hasMinSalary = Number.isFinite(minSalary) && minSalary > 0;

    return {
      cleanEvent, filterAllEvents, tokens, cleanScope,
      cleanInstansi, insTargetSlug, insTargetLower,
      validPlacement, cleanJenjang, prodiMatchFn, cleanProv, cleanJenis,
      strFilter, disabOnly, minSalary, hasMinSalary
    };
  }

  function matchesBaseFilters(r, spec) {
    if (!spec.filterAllEvents && r.nama_event !== spec.cleanEvent) return false;
    if (spec.strFilter === 1 && !r.is_butuh_str) return false;
    if (spec.strFilter === 0 && r.is_butuh_str) return false;
    if (spec.disabOnly && !r.is_disabilitas) return false;
    if (spec.hasMinSalary && r.penghasilan_max < spec.minSalary) return false;
    if (spec.prodiMatchFn && !spec.prodiMatchFn(r)) return false;

    if (spec.tokens.length > 0) {
      const hay = spec.cleanScope === 'all' ? r._sAll : spec.cleanScope === 'bidang_desc' ? r._sBidangDesc : r._sBidang;
      for (const tok of spec.tokens) {
        if (!hay.includes(' ' + tok)) return false;
      }
    }
    return true;
  }

  function filterRows(snap, filters = {}) {
    const spec = prepareFilterSpec(snap, filters);
    const matched = [];
    for (const r of snap.rows) {
      if (!matchesBaseFilters(r, spec)) continue;
      if (spec.cleanInstansi && r.instansi_slug !== spec.insTargetSlug && r.instansi.toLowerCase() !== spec.insTargetLower) continue;
      if (spec.validPlacement && r.placement_scope !== spec.validPlacement) continue;
      if (spec.cleanJenjang && !r.jenjangSet.has(spec.cleanJenjang)) continue;
      if (spec.cleanProv && r.lokasi_provinsi !== spec.cleanProv) continue;
      if (spec.cleanJenis && r.jenis_formasi !== spec.cleanJenis) continue;
      matched.push(r);
    }
    return { matched, tokens: spec.tokens };
  }

  function filterAndFacetRows(snap, filters = {}) {
    const spec = prepareFilterSpec(snap, filters);
    const matched = [];
    let totalKebutuhan = 0;

    const pMap = new Map();
    const provMap = new Map();
    const insMap = new Map();
    const jenMap = new Map(snap.raw.jenjangOrder.map((j) => [j, { name: j, kuota: 0, rows: 0 }]));
    const jfMap = new Map();

    for (const r of snap.rows) {
      if (!matchesBaseFilters(r, spec)) continue;

      const okIns = !spec.cleanInstansi || r.instansi_slug === spec.insTargetSlug || r.instansi.toLowerCase() === spec.insTargetLower;
      const okPl = !spec.validPlacement || r.placement_scope === spec.validPlacement;
      const okJen = !spec.cleanJenjang || r.jenjangSet.has(spec.cleanJenjang);
      const okProv = !spec.cleanProv || r.lokasi_provinsi === spec.cleanProv;
      const okJf = !spec.cleanJenis || r.jenis_formasi === spec.cleanJenis;

      const fails = (!okIns ? 1 : 0) + (!okPl ? 1 : 0) + (!okJen ? 1 : 0) + (!okProv ? 1 : 0) + (!okJf ? 1 : 0);
      if (fails > 1) continue;

      if (fails === 0) {
        matched.push(r);
        totalKebutuhan += r.jumlah;
      }

      if (okIns && okJen && okProv && okJf) {
        const cur = pMap.get(r.placement_scope) || { rows: 0, kuota: 0 };
        cur.rows += 1;
        cur.kuota += r.jumlah;
        pMap.set(r.placement_scope, cur);
      }

      if (okIns && okPl && okJen && okJf && r.lokasi_provinsi) {
        let cur = provMap.get(r.lokasi_provinsi);
        if (!cur) {
          cur = { name: r.lokasi_provinsi, group: r.wilayah_group, rows: 0, kuota: 0 };
          provMap.set(r.lokasi_provinsi, cur);
        }
        cur.rows += 1;
        cur.kuota += r.jumlah;
      }

      if (okPl && okJen && okProv && okJf) {
        let cur = insMap.get(r.instansi_slug);
        if (!cur) {
          const meta = snap.getInstansiMeta(r.instansi_slug || r.instansi);
          cur = {
            instansi_slug: r.instansi_slug,
            instansi: r.instansi,
            singkatan: meta?.singkatan || '',
            kategori: meta?.kategori || 'kementerian',
            logo_url: meta?.logo_url || '',
            rows: 0,
            jabSet: new Set(),
            kuota: 0
          };
          insMap.set(r.instansi_slug, cur);
        }
        cur.rows += 1;
        cur.kuota += r.jumlah;
        cur.jabSet.add(r.nama_jabatan);
      }

      if (okIns && okPl && okProv && okJf) {
        for (const j of r.jenjang) {
          const entry = jenMap.get(j);
          if (entry) {
            entry.rows += 1;
            entry.kuota += r.jumlah;
          }
        }
      }

      if (okIns && okPl && okJen && okProv) {
        const cur = jfMap.get(r.jenis_formasi) || { name: r.jenis_formasi, rows: 0, kuota: 0 };
        cur.rows += 1;
        cur.kuota += r.jumlah;
        jfMap.set(r.jenis_formasi, cur);
      }
    }

    const placements = Object.values(snap.raw.placementScopes).map((meta) => ({
      scope: meta.code,
      label: meta.label,
      shortLabel: meta.shortLabel,
      rows: pMap.get(meta.code)?.rows || 0,
      kuota: pMap.get(meta.code)?.kuota || 0
    }));

    const provinces = [...provMap.values()].sort(
      (a, b) => (b.name === 'Aceh') - (a.name === 'Aceh') || b.kuota - a.kuota || a.name.localeCompare(b.name, 'id')
    );

    const instansi = [...insMap.values()]
      .map((x) => ({
        instansi_slug: x.instansi_slug,
        instansi: x.instansi,
        singkatan: x.singkatan,
        kategori: x.kategori,
        logo_url: x.logo_url,
        rows: x.rows,
        jabatan_count: x.jabSet.size,
        kuota: x.kuota
      }))
      .sort((a, b) => b.kuota - a.kuota || a.instansi.localeCompare(b.instansi));

    const jenjang = [...jenMap.values()];
    const jenisFormasi = [...jfMap.values()].sort((a, b) => b.kuota - a.kuota);

    return {
      matched,
      totalKebutuhan,
      tokens: spec.tokens,
      facets: { placements, provinces, instansi, jenjang, jenisFormasi }
    };
  }

  function toSummaryDto(r) {
    return {
      id: r.id,
      nama_event: r.nama_event,
      instansi: r.instansi,
      instansi_slug: r.instansi_slug,
      instansi_singkatan: r.instansi_singkatan,
      instansi_logo: r.instansi_logo,
      instansi_portal_url: r.instansi_portal_url,
      instansi_pengumuman_url: r.instansi_pengumuman_url,
      instansi_pengumuman_no: r.instansi_pengumuman_no,
      instansi_pdf_label: r.instansi_pdf_label,
      jenis_pengadaan: r.jenis_pengadaan,
      jenis_formasi: r.jenis_formasi,
      jabatan_kode: r.jabatan_kode,
      nama_jabatan: r.nama_jabatan,
      group_pendidikan: r.group_pendidikan,
      nama_pendidikan: r.nama_pendidikan,
      jenjang: r.jenjang,
      prodi_count: r.prodi_count,
      lokasi_formasi: r.lokasi_formasi,
      unit_eselon1: r.unit_eselon1,
      unit_penempatan: r.unit_penempatan,
      placement_scope: r.placement_scope,
      placement_label: r.placement_label,
      placement_note: r.placement_note,
      lokasi_kabupaten: r.lokasi_kabupaten,
      lokasi_provinsi: r.lokasi_provinsi,
      regional_label: r.regional_label,
      is_disabilitas: r.is_disabilitas,
      is_butuh_str: r.is_butuh_str,
      jumlah: r.jumlah,
      usia_min: r.usia_min,
      usia_max: r.usia_max,
      penghasilan_min: r.penghasilan_min,
      penghasilan_max: r.penghasilan_max,
      dealbreakers: r.dealbreakers,
      synced_at: r.synced_at
    };
  }

  function sortMatchedRows(matched, sort, tokens = []) {
    const s = String(sort || 'kuota_desc');
    matched.sort((a, b) => {
      if (s === 'relevance' && tokens.length > 0) {
        let sa = 0;
        let sb = 0;
        for (const tok of tokens) {
          if (a._sJabatan.includes(' ' + tok)) sa += 2;
          if (b._sJabatan.includes(' ' + tok)) sb += 2;
        }
        if (sb !== sa) return sb - sa;
      } else if (s === 'gaji_desc') {
        if (b.penghasilan_max !== a.penghasilan_max) return b.penghasilan_max - a.penghasilan_max;
        if (b.penghasilan_min !== a.penghasilan_min) return b.penghasilan_min - a.penghasilan_min;
      } else if (s === 'gaji_asc') {
        const va = a.penghasilan_max <= 0 ? 999999999 : a.penghasilan_min;
        const vb = b.penghasilan_max <= 0 ? 999999999 : b.penghasilan_min;
        if (va !== vb) return va - vb;
      } else if (s === 'prodi_asc') {
        const pa = a.prodi_count <= 0 ? 9999 : a.prodi_count;
        const pb = b.prodi_count <= 0 ? 9999 : b.prodi_count;
        if (pa !== pb) return pa - pb;
      } else if (s === 'instansi_asc') {
        const c1 = a.instansi.localeCompare(b.instansi);
        if (c1 !== 0) return c1;
        const c2 = a.nama_jabatan.localeCompare(b.nama_jabatan);
        if (c2 !== 0) return c2;
      }
      if (b.jumlah !== a.jumlah) return b.jumlah - a.jumlah;
      if (b.penghasilan_max !== a.penghasilan_max) return b.penghasilan_max - a.penghasilan_max;
      return a.instansi.localeCompare(b.instansi);
    });
  }

  function extractFormasiFilters(sp, defaultEvent) {
    return {
      event: sp.get('event') ?? defaultEvent,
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

  function computeConflictDiagnostics(snap, filters, total) {
    if (total > 0) return { hasConflict: false, title: '', explanation: '', suggestions: [] };

    const cleanPlacement = normalizeWs(filters.placement).toUpperCase();
    const cleanProv = normalizeWs(filters.provinsi);
    const cleanInstansi = normalizeWs(filters.instansi);
    const cleanJenjang = normalizeWs(filters.jenjang);
    const cleanProdi = normalizeWs(filters.prodi);
    const cleanJenis = normalizeWs(filters.jenis_formasi);
    const cleanQ = normalizeWs(filters.q);
    const cleanScope = String(filters.search_scope || 'bidang').toLowerCase();
    const cleanEvent = normalizeWs(filters.event || snap.raw.activeEvent);

    let title = 'Kombinasi filter tidak menemukan formasi (0 hasil)';
    let explanation =
      'Tidak ada formasi yang memenuhi seluruh kriteria secara bersamaan. Pilih salah satu perbaikan 1-klik di bawah untuk langsung membuka hasil yang tersedia.';

    const insMeta = cleanInstansi ? snap.getInstansiMeta(cleanInstansi) : null;
    const insDisplay = insMeta ? insMeta.nama_display : cleanInstansi;
    const scopes = snap.raw.placementScopes;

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
      const targetSlug = insMeta ? insMeta.slug : cleanInstansi.toLowerCase();
      const allEvents = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
      const invRows = snap.rows.filter((r) => r.instansi_slug === targetSlug && (allEvents || r.nama_event === cleanEvent));
      if (!invRows.length) {
        title = `${insDisplay} belum menayangkan formasi di event ini`;
        explanation = `Instansi ${insDisplay} saat ini masih 0 formasi pada "${cleanEvent}". Cek tab Audit 24 Instansi.`;
      } else {
        const availScopes = [...new Set(invRows.map((r) => r.placement_label).filter(Boolean))];
        const availProvs = [...new Set(invRows.map((r) => r.lokasi_provinsi).filter(Boolean))];
        const availJenjangSet = new Set();
        for (const r of invRows) for (const j of r.jenjang) availJenjangSet.add(j);
        const availJenjang = snap.raw.jenjangOrder.filter((j) => availJenjangSet.has(j));

        if (cleanJenjang && !availJenjangSet.has(cleanJenjang)) {
          title = `${insDisplay} tidak membuka jenjang ${cleanJenjang}`;
          explanation = `Pada CASN 2026, ${insDisplay} hanya membuka jenjang: ${availJenjang.join(', ') || '-'}.`;
        } else if (cleanPlacement && !invRows.some((r) => r.placement_scope === cleanPlacement)) {
          const wantedLabel = scopes[cleanPlacement]?.label || cleanPlacement;
          title = `${insDisplay} tidak memakai sistem "${wantedLabel}"`;
          explanation = `Seluruh formasi di ${insDisplay} memakai sistem: ${availScopes.join(', ')}.`;
        } else if (cleanProv && !availProvs.includes(cleanProv)) {
          title = `${insDisplay} tidak membuka penempatan di "${cleanProv}"`;
          const preview = availProvs.slice(0, 4).join(', ') + (availProvs.length > 4 ? `, +${availProvs.length - 4} wilayah lain` : '');
          explanation = `Lokasi yang tersedia di ${insDisplay}: ${preview}.`;
        }
      }
    }

    const candidates = [];
    if (cleanProv) candidates.push({ id: 'drop_prov', label: `Lepas wilayah "${cleanProv}"`, patch: { provinsi: '' } });
    if (cleanPlacement) {
      const pLabel = scopes[cleanPlacement]?.shortLabel || cleanPlacement;
      candidates.push({ id: 'drop_placement', label: `Ganti penempatan "${pLabel}" → Semua`, patch: { placement: '' } });
    }
    if (cleanInstansi) candidates.push({ id: 'drop_instansi', label: `Lepas instansi "${insMeta?.singkatan || insDisplay}"`, patch: { instansi: '' } });
    if (cleanJenjang) candidates.push({ id: 'drop_jenjang', label: `Lepas jenjang "${cleanJenjang}"`, patch: { jenjang: '' } });
    if (cleanProdi) candidates.push({ id: 'drop_prodi', label: `Lepas jurusan "${cleanProdi}"`, patch: { prodi: '' } });
    if (cleanJenis) candidates.push({ id: 'drop_jenis', label: `Lepas jenis "${cleanJenis}"`, patch: { jenis_formasi: '' } });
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
        candidates.push({ id: 'expand_scope', label: `Cari "${cleanQ}" di semua teks (termasuk instansi/kantor)`, patch: { search_scope: 'all' } });
      }
    }

    const suggestions = [];
    for (const c of candidates) {
      const testMatched = filterRows(snap, { ...filters, ...c.patch }).matched;
      if (testMatched.length > 0) {
        let kuota = 0;
        for (const r of testMatched) kuota += r.jumlah;
        suggestions.push({ ...c, rows: testMatched.length, kuota });
      }
    }
    suggestions.sort((a, b) => b.kuota - a.kuota || b.rows - a.rows);
    const topSuggestions = suggestions.slice(0, 5);
    if (candidates.length > 1) {
      topSuggestions.push({ id: 'reset_all', label: 'Reset semua filter', patch: { _reset: true }, rows: null, kuota: null });
    }
    return { hasConflict: true, title, explanation, suggestions: topSuggestions };
  }

  function searchFormasi(snap, sp) {
    const filters = extractFormasiFilters(sp, snap.raw.activeEvent);
    const safePage = Math.max(1, Number.parseInt(filters.page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(5, Number.parseInt(filters.limit, 10) || 20));
    const { matched, totalKebutuhan, tokens, facets } = filterAndFacetRows(snap, filters);

    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    sortMatchedRows(matched, filters.sort, tokens);

    const offset = (safePage - 1) * safeLimit;
    const paged = matched.slice(offset, offset + safeLimit).map(toSummaryDto);
    const diagnostics = computeConflictDiagnostics(snap, filters, total);

    return {
      success: true,
      data: paged,
      total,
      totalKebutuhan,
      page: safePage,
      limit: safeLimit,
      totalPages,
      facets,
      diagnostics
    };
  }

  function getFormasiById(snap, id) {
    const r = snap.rowById.get(String(id || '').trim());
    if (!r) return { success: false, message: 'Formasi tidak ditemukan' };

    const meta = snap.getInstansiMeta(r.instansi);
    const persyaratan = [...r.syaratArr];
    if (r.is_butuh_str) {
      persyaratan.push({
        id: 'hardcode-str',
        nama: 'Surat Tanda Register (STR) Tenaga Kesehatan',
        mandatory: 1,
        wajib_label: 'Wajib Sesuai SE Dirjen SDM Kesehatan Nomor HK.02.02/F/4023/2026'
      });
    }
    if (r.jenis_formasi === 'PENYANDANG DISABILITAS') {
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

    const prodiList = r.pi.map((idx) => ({
      prodi_nama: snap.raw.prodis[idx][1],
      jenjang: snap.raw.prodis[idx][2]
    }));

    const siblings = snap.rows.filter(
      (o) => o.nama_event === r.nama_event && o.instansi_slug === r.instansi_slug && o.nama_jabatan === r.nama_jabatan && o.id !== r.id
    );
    let sibKuota = 0;
    for (const s of siblings) sibKuota += s.jumlah;
    siblings.sort((a, b) => b.jumlah - a.jumlah || a.lokasi_formasi.localeCompare(b.lokasi_formasi));

    return {
      success: true,
      data: {
        ...toSummaryDto(r),
        event_id: r.event_id,
        rekrutmen_id: r.rekrutmen_id,
        periode: r.periode,
        jobdesc: r.jobdesc,
        persyaratan,
        prodi_list: prodiList,
        instansi_meta: meta || null,
        optimization_siblings: {
          otherUnitsCount: siblings.length,
          otherUnitsKuota: sibKuota,
          samples: siblings.slice(0, 15).map((s) => ({
            id: s.id,
            lokasi_formasi: s.lokasi_formasi,
            lokasi_provinsi: s.lokasi_provinsi,
            jenis_formasi: s.jenis_formasi,
            jumlah: s.jumlah,
            placement_scope: s.placement_scope
          }))
        }
      }
    };
  }

  function getGlobalStats(snap, eventParam) {
    const cleanEvent = normalizeWs(eventParam ?? snap.raw.activeEvent);
    const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
    let totalRows = 0;
    let totalKuota = 0;
    let maxGaji = 0;
    let sumGajiMax = 0;
    let gajiCnt = 0;
    const instSet = new Set();
    const provSet = new Set();
    const prodiSet = new Set();
    const scopeCounts = {};

    let casnLiveRows = 0;
    let casnLiveKuota = 0;
    const casnInstSet = new Set();

    for (const r of snap.rows) {
      if (r.nama_event === snap.raw.activeEvent) {
        casnLiveRows += 1;
        casnLiveKuota += r.jumlah;
        casnInstSet.add(r.instansi_slug);
      }
      if (!isAll && r.nama_event !== cleanEvent) continue;
      totalRows += 1;
      totalKuota += r.jumlah;
      instSet.add(r.instansi_slug);
      if (r.lokasi_provinsi) provSet.add(r.lokasi_provinsi);
      if (r.penghasilan_max > maxGaji) maxGaji = r.penghasilan_max;
      if (r.penghasilan_max > 0) {
        sumGajiMax += r.penghasilan_max;
        gajiCnt += 1;
      }
      for (const pIdx of r.pi) prodiSet.add(snap.raw.prodis[pIdx][0]);
      if (!scopeCounts[r.placement_scope]) scopeCounts[r.placement_scope] = { rows: 0, kuota: 0 };
      scopeCounts[r.placement_scope].rows += 1;
      scopeCounts[r.placement_scope].kuota += r.jumlah;
    }

    return {
      success: true,
      readOnly: true,
      staticMode: true,
      event: isAll ? 'ALL' : cleanEvent,
      totalRows,
      totalKuota,
      instansiLive: instSet.size,
      instansiTarget: snap.raw.registry.length,
      nationalTarget: snap.raw.nationalTarget,
      casnLiveRows,
      casnLiveKuota,
      casnLiveInstansi: casnInstSet.size,
      maxGaji,
      avgGajiMax: gajiCnt ? Math.round(sumGajiMax / gajiCnt) : 0,
      provinceCount: provSet.size,
      uniqueProdiCount: prodiSet.size,
      scopeCounts,
      meta: snap.raw.meta,
      sync: { running: false, status: 'locked' }
    };
  }

  function getInstansiAudit(snap, eventParam) {
    const cleanEvent = normalizeWs(eventParam ?? snap.raw.activeEvent);
    const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';

    const aggMap = new Map();
    for (const r of snap.rows) {
      if (!isAll && r.nama_event !== cleanEvent) continue;
      let a = aggMap.get(r.instansi_slug);
      if (!a) {
        a = {
          api_name: r.instansi,
          rows: 0,
          kuota_live: 0,
          locSet: new Set(),
          jabSet: new Set(),
          min_gaji: 0,
          max_gaji: 0,
          str_rows: 0,
          scope_breakdown: {}
        };
        aggMap.set(r.instansi_slug, a);
      }
      a.rows += 1;
      a.kuota_live += r.jumlah;
      a.locSet.add(r.lokasi_formasi);
      a.jabSet.add(r.nama_jabatan);
      if (r.penghasilan_min > 0 && (a.min_gaji === 0 || r.penghasilan_min < a.min_gaji)) a.min_gaji = r.penghasilan_min;
      if (r.penghasilan_max > a.max_gaji) a.max_gaji = r.penghasilan_max;
      if (r.is_butuh_str) a.str_rows += 1;
      a.scope_breakdown[r.placement_scope] = (a.scope_breakdown[r.placement_scope] || 0) + r.jumlah;
    }

    const merged = [];
    const seenSlugs = new Set();
    for (const reg of snap.raw.registry) {
      seenSlugs.add(reg.slug);
      const live = aggMap.get(reg.slug);
      const kuotaLive = live ? live.kuota_live : 0;
      const target = reg.kuota_target_resmi;
      let syncStatus = 'pending';
      if (live && kuotaLive > 0) {
        syncStatus = target != null ? (kuotaLive === target ? 'match' : 'partial') : 'live';
      }
      merged.push({
        ...reg,
        rows: live ? live.rows : 0,
        kuota_live: kuotaLive,
        unique_lokasi: live ? live.locSet.size : 0,
        unique_jabatan: live ? live.jabSet.size : 0,
        min_gaji: live ? live.min_gaji : 0,
        max_gaji: live ? live.max_gaji : 0,
        str_rows: live ? live.str_rows : 0,
        scope_breakdown: live ? live.scope_breakdown : {},
        sync_status: syncStatus,
        diff_from_target: target != null ? kuotaLive - target : null
      });
    }

    for (const [slug, live] of aggMap.entries()) {
      if (seenSlugs.has(slug)) continue;
      merged.push({
        slug,
        api_name: live.api_name,
        nama_display: live.api_name,
        singkatan: '',
        kategori: 'kementerian',
        klaster_prioritas: 'Event Lainnya',
        kuota_target_resmi: null,
        default_placement_scope: 'UNIT_LOCKED',
        placement_summary: 'Instansi pada event seleksi non-CASN Nasional (Sekolah Rakyat).',
        catatan_kritis: '',
        logo_url: '',
        portal_url: 'https://sscasn.bkn.go.id/daftar-formasi',
        rows: live.rows,
        kuota_live: live.kuota_live,
        unique_lokasi: live.locSet.size,
        unique_jabatan: live.jabSet.size,
        min_gaji: live.min_gaji,
        max_gaji: live.max_gaji,
        str_rows: live.str_rows,
        scope_breakdown: live.scope_breakdown,
        sync_status: 'live',
        diff_from_target: null
      });
    }

    const totalLiveRegistry = merged.filter((m) => seenSlugs.has(m.slug)).reduce((acc, m) => acc + m.kuota_live, 0);
    const liveRegistryItems = merged.filter((m) => seenSlugs.has(m.slug) && m.kuota_live > 0);
    const pendingRegistryItems = merged.filter((m) => seenSlugs.has(m.slug) && m.kuota_live === 0);

    return {
      success: true,
      event: isAll ? 'ALL' : cleanEvent,
      instansi: merged,
      reconciliation: {
        nationalTargetQuota: snap.raw.nationalTarget,
        phtcTargetQuota: snap.raw.phtcTarget,
        otherPriorityTargetQuota: snap.raw.otherPriorityTarget,
        totalLiveRegistry,
        gapToTarget: Math.max(0, snap.raw.nationalTarget - totalLiveRegistry),
        percentSynced: Math.round((totalLiveRegistry / snap.raw.nationalTarget) * 1000) / 10,
        liveInstansiCount: liveRegistryItems.length,
        totalRegistryCount: snap.raw.registry.length,
        pendingInstansi: pendingRegistryItems.map((p) => ({
          slug: p.slug,
          singkatan: p.singkatan,
          nama_display: p.nama_display,
          klaster_prioritas: p.klaster_prioritas
        }))
      }
    };
  }

  function getInstansiDetail(snap, slugOrName, eventParam) {
    const reg = snap.getInstansiMeta(slugOrName);
    const targetSlug = reg ? reg.slug : String(slugOrName || '').trim().toLowerCase();
    const cleanEvent = normalizeWs(eventParam ?? snap.raw.activeEvent);
    const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';

    const matched = snap.rows.filter((r) => r.instansi_slug === targetSlug && (isAll || r.nama_event === cleanEvent));
    if (!reg && matched.length === 0) return { success: false, message: 'Instansi tidak ditemukan' };

    let kuotaLive = 0;
    let minGaji = 0;
    let maxGaji = 0;
    let strRows = 0;
    let disabKuota = 0;
    const locSet = new Set();
    const jabMap = new Map();
    const plMap = new Map();
    const provMap = new Map();
    const jenisMap = new Map();
    const gpMap = new Map();

    for (const r of matched) {
      kuotaLive += r.jumlah;
      locSet.add(r.lokasi_formasi);
      if (r.penghasilan_min > 0 && (minGaji === 0 || r.penghasilan_min < minGaji)) minGaji = r.penghasilan_min;
      if (r.penghasilan_max > maxGaji) maxGaji = r.penghasilan_max;
      if (r.is_butuh_str) strRows += 1;
      if (r.is_disabilitas) disabKuota += r.jumlah;

      let jb = jabMap.get(r.nama_jabatan);
      if (!jb) {
        jb = { nama_jabatan: r.nama_jabatan, rows: 0, kuota: 0, min_gaji: 0, max_gaji: 0 };
        jabMap.set(r.nama_jabatan, jb);
      }
      jb.rows += 1;
      jb.kuota += r.jumlah;
      if (r.penghasilan_min > 0 && (jb.min_gaji === 0 || r.penghasilan_min < jb.min_gaji)) jb.min_gaji = r.penghasilan_min;
      if (r.penghasilan_max > jb.max_gaji) jb.max_gaji = r.penghasilan_max;

      const plKey = `${r.placement_scope}|${r.placement_label}`;
      const plE = plMap.get(plKey) || { placement_scope: r.placement_scope, placement_label: r.placement_label, rows: 0, kuota: 0 };
      plE.rows += 1;
      plE.kuota += r.jumlah;
      plMap.set(plKey, plE);

      const pvE = provMap.get(r.lokasi_provinsi) || { lokasi_provinsi: r.lokasi_provinsi, rows: 0, kuota: 0 };
      pvE.rows += 1;
      pvE.kuota += r.jumlah;
      provMap.set(r.lokasi_provinsi, pvE);

      const jnE = jenisMap.get(r.jenis_formasi) || { jenis_formasi: r.jenis_formasi, rows: 0, kuota: 0 };
      jnE.rows += 1;
      jnE.kuota += r.jumlah;
      jenisMap.set(r.jenis_formasi, jnE);

      const gpE = gpMap.get(r.group_pendidikan) || { group_pendidikan: r.group_pendidikan, rows: 0, kuota: 0 };
      gpE.rows += 1;
      gpE.kuota += r.jumlah;
      gpMap.set(r.group_pendidikan, gpE);
    }

    const firstApiName = matched[0]?.instansi || targetSlug;
    return {
      success: true,
      instansi: {
        ...(reg || {
          slug: targetSlug,
          api_name: firstApiName,
          nama_display: firstApiName,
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
        rows: matched.length,
        kuota_live: kuotaLive,
        unique_lokasi: locSet.size,
        unique_jabatan: jabMap.size,
        min_gaji: minGaji,
        max_gaji: maxGaji,
        str_rows: strRows,
        disabilitas_kuota: disabKuota
      },
      jabatanTop: [...jabMap.values()].sort((a, b) => b.kuota - a.kuota || b.rows - a.rows).slice(0, 60),
      placementBreakdown: [...plMap.values()].sort((a, b) => b.kuota - a.kuota),
      provinceBreakdown: [...provMap.values()].sort((a, b) => b.kuota - a.kuota).slice(0, 45),
      jenisBreakdown: [...jenisMap.values()].sort((a, b) => b.kuota - a.kuota),
      groupPendBreakdown: [...gpMap.values()].sort((a, b) => b.kuota - a.kuota)
    };
  }

  function getFilterOptions(snap, eventParam) {
    const evMap = new Map();
    for (const r of snap.rows) {
      const e = evMap.get(r.nama_event) || { nama_event: r.nama_event, rows: 0, kuota: 0 };
      e.rows += 1;
      e.kuota += r.jumlah;
      evMap.set(r.nama_event, e);
    }
    const events = [...evMap.values()].sort((a, b) => b.kuota - a.kuota);

    const cleanEvent = normalizeWs(eventParam ?? snap.raw.activeEvent);
    const isAll = !cleanEvent || cleanEvent.toUpperCase() === 'ALL';
    const insMap = new Map();
    const provMap = new Map();
    const jfMap = new Map();
    const plMap = new Map();

    for (const r of snap.rows) {
      if (!isAll && r.nama_event !== cleanEvent) continue;
      const ie = insMap.get(r.instansi_slug) || { instansi_slug: r.instansi_slug, instansi: r.instansi, rows: 0, kuota: 0 };
      ie.rows += 1;
      ie.kuota += r.jumlah;
      insMap.set(r.instansi_slug, ie);

      if (r.lokasi_provinsi) {
        const pe = provMap.get(r.lokasi_provinsi) || { name: r.lokasi_provinsi, group: r.wilayah_group, rows: 0, kuota: 0 };
        pe.rows += 1;
        pe.kuota += r.jumlah;
        provMap.set(r.lokasi_provinsi, pe);
      }

      const je = jfMap.get(r.jenis_formasi) || { name: r.jenis_formasi, rows: 0, kuota: 0 };
      je.rows += 1;
      je.kuota += r.jumlah;
      jfMap.set(r.jenis_formasi, je);

      const ple = plMap.get(r.placement_scope) || { scope: r.placement_scope, rows: 0, kuota: 0 };
      ple.rows += 1;
      ple.kuota += r.jumlah;
      plMap.set(r.placement_scope, ple);
    }

    return {
      success: true,
      events,
      instansi: [...insMap.values()].sort((a, b) => b.kuota - a.kuota),
      provinces: [...provMap.values()].sort(
        (a, b) => (b.name === 'Aceh') - (a.name === 'Aceh') || b.kuota - a.kuota || a.name.localeCompare(b.name, 'id')
      ),
      jenisFormasi: [...jfMap.values()].sort((a, b) => b.kuota - a.kuota),
      placements: [...plMap.values()]
        .sort((a, b) => b.kuota - a.kuota)
        .map((p) => ({
          ...p,
          ...(snap.raw.placementScopes[p.scope] || { label: p.scope, shortLabel: p.scope, badgeText: p.scope })
        })),
      jenjang: snap.raw.jenjangOrder
    };
  }

  function searchProdiOptions(snap, sp) {
    const filters = extractFormasiFilters(sp, snap.raw.activeEvent);
    filters.q = sp.get('bidang_q') || '';
    filters.prodi = '';
    const cleanJenjang = normalizeWs(filters.jenjang);
    const parsedProdi = parseProdiQuery(sp.get('q') || '');
    const safeLimit = Math.min(100, Math.max(10, Number.parseInt(sp.get('limit') || '50', 10) || 50));

    const { matched } = filterRows(snap, filters);
    const agg = new Map();
    for (const r of matched) {
      for (const pIdx of r.pi) {
        const pTuple = snap.raw.prodis[pIdx];
        if (cleanJenjang && pTuple[2] !== cleanJenjang && pTuple[2] !== '') continue;
        if (parsedProdi) {
          const pNorm = pTuple[0];
          const pJenjang = pTuple[2];
          let ok = false;
          if (parsedProdi.targetJenjang && parsedProdi.rest) {
            ok = pNorm.includes(parsedProdi.canonUpper) || (pJenjang === parsedProdi.targetJenjang && (pNorm.includes(parsedProdi.rest) || pNorm.includes('SEMUA JURUSAN')));
          } else if (parsedProdi.targetJenjang && !parsedProdi.rest) {
            ok = pJenjang === parsedProdi.targetJenjang;
          } else {
            ok = pNorm.includes(parsedProdi.canonUpper);
          }
          if (!ok) continue;
        }
        let cur = agg.get(pTuple[0]);
        if (!cur) {
          cur = { prodi_norm: pTuple[0], prodi_nama: pTuple[1], jenjang: pTuple[2], formasi_count: 0, total_kuota: 0 };
          agg.set(pTuple[0], cur);
        }
        cur.formasi_count += 1;
        cur.total_kuota += r.jumlah;
      }
    }

    return {
      success: true,
      data: [...agg.values()]
        .sort((a, b) => b.total_kuota - a.total_kuota || b.formasi_count - a.formasi_count || a.prodi_norm.localeCompare(b.prodi_norm))
        .slice(0, safeLimit)
    };
  }

  function csvCell(val) {
    const s = String(val ?? '').replace(/\r?\n/g, ' ');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  async function exportCsv(queryString) {
    const snap = await loadSnapshot();
    const sp = new URLSearchParams(queryString || '');
    const filters = extractFormasiFilters(sp, snap.raw.activeEvent);
    const { matched, tokens } = filterRows(snap, filters);
    sortMatchedRows(matched, filters.sort, tokens);

    const header = [
      'Instansi', 'Jabatan', 'Kuota', 'Jenis Formasi', 'Sistem Penempatan',
      'Provinsi / Wilayah', 'Lokasi Penempatan', 'Jenjang', 'Jumlah Prodi',
      'Kualifikasi Pendidikan', 'Gaji Min', 'Gaji Max', 'Usia Min', 'Usia Max',
      'Wajib STR', 'Syarat Kritis'
    ].join(',');
    const lines = [header];
    for (const r of matched.slice(0, 25000)) {
      lines.push(
        [
          r.instansi, r.nama_jabatan, r.jumlah, r.jenis_formasi, r.placement_label,
          r.lokasi_provinsi, r.lokasi_formasi, r.group_pendidikan, r.prodi_count,
          r.nama_pendidikan, r.penghasilan_min, r.penghasilan_max, r.usia_min, r.usia_max,
          r.is_butuh_str ? 'Ya' : 'Tidak', r.dealbreakers_text
        ]
          .map(csvCell)
          .join(',')
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  async function fetchJson(url) {
    const parsed = new URL(url, 'http://local.static');
    const pathname = parsed.pathname;
    const sp = parsed.searchParams;
    const snap = await loadSnapshot();

    if (pathname === '/api/formasi') return searchFormasi(snap, sp);
    if (pathname.startsWith('/api/formasi/')) {
      const id = decodeURIComponent(pathname.slice('/api/formasi/'.length)).replace(/\/+$/, '');
      return getFormasiById(snap, id);
    }
    if (pathname === '/api/instansi') return getInstansiAudit(snap, sp.get('event'));
    if (pathname.startsWith('/api/instansi/')) {
      const slug = decodeURIComponent(pathname.slice('/api/instansi/'.length)).replace(/\/+$/, '');
      return getInstansiDetail(snap, slug, sp.get('event'));
    }
    if (pathname === '/api/options') return getFilterOptions(snap, sp.get('event'));
    if (pathname === '/api/prodi') return searchProdiOptions(snap, sp);
    if (pathname === '/api/status') return getGlobalStats(snap, sp.get('event'));

    return { success: false, readOnly: true, message: 'Endpoint dikunci pada mode statis.' };
  }

  return {
    isStatic: true,
    fetchJson,
    exportCsv
  };
})();
