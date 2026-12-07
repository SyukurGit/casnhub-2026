'use strict';

(() => {
  const S = window.CASNShared;
  const DEFAULT_EVENT = 'Seleksi CASN Nasional 2026';

  const state = {
    event: DEFAULT_EVENT,
    q: '',
    search_scope: 'bidang',
    instansi: '',
    placement: '',
    jenjang: '',
    prodi: '',
    provinsi: '',
    jenis_formasi: '',
    syaratFilter: '',
    gaji_min: '',
    sort: 'kuota_desc',
    page: 1,
    limit: 20
  };

  let baseCatalog = {
    events: [],
    instansi: [],
    provinces: [],
    jenisFormasi: [],
    jenjang: []
  };
  let lastSuggestions = [];
  let lastInstansiFacets = [];
  let modalKategori = '';
  let debounceTimer = null;
  let prodiInputTimer = null;
  let syncPollTimer = null;
  let activeFetchController = null;
  let prodiOptions = [];
  let activeProdiIdx = -1;
  let prodiReqSeq = 0;
  let totalUniqueProdiCount = 0;
  let isReadOnlyMode = false;

  const els = {
    modeBadge: document.getElementById('modeBadge'),
    syncMeta: document.getElementById('syncMeta'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    pingApiBtn: document.getElementById('pingApiBtn'),
    syncCacheBtn: document.getElementById('syncCacheBtn'),
    syncLiveBtn: document.getElementById('syncLiveBtn'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    statusToast: document.getElementById('statusToast'),
    statusToastText: document.getElementById('statusToastText'),
    statusToastClose: document.getElementById('statusToastClose'),
    auditTitle: document.getElementById('auditTitle'),
    auditMeta: document.getElementById('auditMeta'),
    auditProgressFill: document.getElementById('auditProgressFill'),
    auditPending: document.getElementById('auditPending'),
    statKuota: document.getElementById('statKuota'),
    statKuotaSub: document.getElementById('statKuotaSub'),
    statRows: document.getElementById('statRows'),
    statRowsSub: document.getElementById('statRowsSub'),
    statInstansi: document.getElementById('statInstansi'),
    statInstansiSub: document.getElementById('statInstansiSub'),
    statMaxGaji: document.getElementById('statMaxGaji'),
    statProdiSub: document.getElementById('statProdiSub'),
    searchForm: document.getElementById('searchForm'),
    searchInput: document.getElementById('searchInput'),
    searchClearBtn: document.getElementById('searchClearBtn'),
    searchScopeGroup: document.getElementById('searchScopeGroup'),
    quickJenjangGroup: document.getElementById('quickJenjangGroup'),
    placementGroup: document.getElementById('placementGroup'),
    placementExplainText: document.getElementById('placementExplainText'),
    toggleAdvFiltersBtn: document.getElementById('toggleAdvFiltersBtn'),
    toggleAdvFiltersLabel: document.getElementById('toggleAdvFiltersLabel'),
    advFilterActiveBadge: document.getElementById('advFilterActiveBadge'),
    advancedFiltersWrap: document.getElementById('advancedFiltersWrap'),
    mobileResetFilterBtn: document.getElementById('mobileResetFilterBtn'),
    instansiSelect: document.getElementById('instansiSelect'),
    jenjangSelect: document.getElementById('jenjangSelect'),
    prodiCombobox: document.getElementById('prodiCombobox'),
    prodiInput: document.getElementById('prodiInput'),
    prodiClearBtn: document.getElementById('prodiClearBtn'),
    prodiDropdown: document.getElementById('prodiDropdown'),
    prodiHint: document.getElementById('prodiHint'),
    provinsiSelect: document.getElementById('provinsiSelect'),
    provinsiHint: document.getElementById('provinsiHint'),
    jenisFormasiSelect: document.getElementById('jenisFormasiSelect'),
    syaratFilterSelect: document.getElementById('syaratFilterSelect'),
    gajiMinSelect: document.getElementById('gajiMinSelect'),
    eventSelect: document.getElementById('eventSelect'),
    sortSelect: document.getElementById('sortSelect'),
    resetFilterBtn: document.getElementById('resetFilterBtn'),
    activeChipsBar: document.getElementById('activeChipsBar'),
    conflictBanner: document.getElementById('conflictBanner'),
    conflictTitle: document.getElementById('conflictTitle'),
    conflictDesc: document.getElementById('conflictDesc'),
    conflictActions: document.getElementById('conflictActions'),
    resultsSummary: document.getElementById('resultsSummary'),
    instansiPopupBtn: document.getElementById('instansiPopupBtn'),
    instansiPopupBtnLabel: document.getElementById('instansiPopupBtnLabel'),
    instansiPopupBtnCount: document.getElementById('instansiPopupBtnCount'),
    limitSelect: document.getElementById('limitSelect'),
    formasiBody: document.getElementById('formasiBody'),
    emptyState: document.getElementById('emptyState'),
    paginationBar: document.getElementById('paginationBar'),
    paginationInfo: document.getElementById('paginationInfo'),
    paginationControls: document.getElementById('paginationControls'),
    instansiModalBackdrop: document.getElementById('instansiModalBackdrop'),
    instansiModalTitle: document.getElementById('instansiModalTitle'),
    instansiModalSub: document.getElementById('instansiModalSub'),
    instansiModalCloseBtn: document.getElementById('instansiModalCloseBtn'),
    instansiModalTabs: document.getElementById('instansiModalTabs'),
    instansiModalTotal: document.getElementById('instansiModalTotal'),
    instansiModalList: document.getElementById('instansiModalList'),
    instansiModalClearBtn: document.getElementById('instansiModalClearBtn'),
    instansiModalDoneBtn: document.getElementById('instansiModalDoneBtn')
  };

  function showToast(msg, type = 'info') {
    if (!msg) {
      els.statusToast.classList.add('hidden');
      return;
    }
    els.statusToast.className = `toast ${type}`;
    els.statusToastText.textContent = msg;
  }

  function readStateFromUrl() {
    const p = new URLSearchParams(location.search);
    state.event = p.get('event') || DEFAULT_EVENT;
    state.q = p.get('q') || '';
    const sc = p.get('search_scope') || 'bidang';
    state.search_scope = ['bidang', 'bidang_desc', 'all'].includes(sc) ? sc : 'bidang';
    state.instansi = p.get('instansi') || '';
    state.placement = p.get('placement') || '';
    state.jenjang = p.get('jenjang') || '';
    state.prodi = p.get('prodi') || '';
    state.provinsi = p.get('provinsi') || '';
    state.jenis_formasi = p.get('jenis_formasi') || '';
    state.syaratFilter = p.get('syaratFilter') || '';
    const rawGaji = p.get('gaji_min') || '';
    state.gaji_min = /^\d+$/.test(rawGaji) ? rawGaji : '';
    state.sort = p.get('sort') || 'kuota_desc';
    state.page = Math.max(1, Number.parseInt(p.get('page') || '1', 10) || 1);
    const lim = Number.parseInt(p.get('limit') || '20', 10) || 20;
    state.limit = [20, 40, 80].includes(lim) ? lim : 20;
  }

  function buildApiParams(includePaging = true) {
    const p = new URLSearchParams();
    p.set('event', state.event);
    if (state.q.trim()) {
      p.set('q', state.q.trim());
      p.set('search_scope', state.search_scope);
    }
    if (state.instansi) p.set('instansi', state.instansi);
    if (state.placement) p.set('placement', state.placement);
    if (state.jenjang) p.set('jenjang', state.jenjang);
    if (state.prodi.trim()) p.set('prodi', state.prodi.trim());
    if (state.provinsi) p.set('provinsi', state.provinsi);
    if (state.jenis_formasi) p.set('jenis_formasi', state.jenis_formasi);
    if (state.syaratFilter === 'str') p.set('str', '1');
    else if (state.syaratFilter === 'no_str') p.set('str', '0');
    else if (state.syaratFilter === 'disabilitas') p.set('disabilitas', '1');
    if (state.gaji_min) p.set('gaji_min', state.gaji_min);
    p.set('sort', state.sort);
    if (includePaging) {
      p.set('page', String(state.page));
      p.set('limit', String(state.limit));
    }
    return p;
  }

  function writeStateToUrl() {
    const p = new URLSearchParams();
    if (state.event !== DEFAULT_EVENT) p.set('event', state.event);
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.search_scope !== 'bidang') p.set('search_scope', state.search_scope);
    if (state.instansi) p.set('instansi', state.instansi);
    if (state.placement) p.set('placement', state.placement);
    if (state.jenjang) p.set('jenjang', state.jenjang);
    if (state.prodi.trim()) p.set('prodi', state.prodi.trim());
    if (state.provinsi) p.set('provinsi', state.provinsi);
    if (state.jenis_formasi) p.set('jenis_formasi', state.jenis_formasi);
    if (state.syaratFilter) p.set('syaratFilter', state.syaratFilter);
    if (state.gaji_min) p.set('gaji_min', state.gaji_min);
    if (state.sort !== 'kuota_desc') p.set('sort', state.sort);
    if (state.page > 1) p.set('page', String(state.page));
    if (state.limit !== 20) p.set('limit', String(state.limit));
    const qs = p.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
    els.exportCsvBtn.href = S.isStatic ? '#export-csv' : `/api/formasi/export.csv?${buildApiParams(false).toString()}`;
  }

  function updatePlacementExplainer(previewScope = null) {
    const targetScope = previewScope !== null ? previewScope : state.placement;
    if (!targetScope) {
      els.placementExplainText.innerHTML =
        '<strong>Semua Model:</strong> Menampilkan seluruh pola penempatan. Arahkan kursor atau pilih salah satu model di atas untuk melihat aturannya.';
    } else if (targetScope === 'CLUSTER_CODE') {
      const meta = S.PLACEMENT_META[targetScope];
      els.placementExplainText.innerHTML =
        `<strong>${S.escapeHtml(meta.label)}:</strong> ${S.escapeHtml(meta.explain)} ` +
        `<span class="explain-links">` +
        `<a class="doc-link-pill doc-link-cluster" href="https://seleksicasn.kemenimipas.go.id/" target="_blank" rel="noopener noreferrer">${S.ICONS.doc}<span>Web / PDF Kemenimipas (SDM/SA.02.01/19/2026)</span>${S.ICONS.external}</a>` +
        `<a class="doc-link-pill" href="https://sscasn.bkn.go.id/daftar-formasi" target="_blank" rel="noopener noreferrer"><span>Cek Formasi SSCASN</span>${S.ICONS.external}</a>` +
        `</span>`;
    } else {
      const meta = S.PLACEMENT_META[targetScope];
      if (meta) {
        els.placementExplainText.innerHTML = `<strong>${S.escapeHtml(meta.label)}:</strong> ${S.escapeHtml(meta.explain)}`;
      }
    }

    if (state.placement === 'NATIONAL_POOL') {
      els.provinsiHint.textContent = 'Pool Nasional hanya memakai wilayah "Nasional (...)", bukan provinsi daerah.';
      els.provinsiHint.className = 'field-micro-hint warn';
    } else if (state.placement === 'CLUSTER_CODE') {
      els.provinsiHint.textContent = 'Kemenimipas memakai Kode Kluster (bukan nama provinsi). Klik link Web/PDF pada hasil.';
      els.provinsiHint.className = 'field-micro-hint warn';
    } else if (state.placement === 'GLOBAL_ROTATION') {
      els.provinsiHint.textContent = 'Kemenlu bersifat Nasional + Perwakilan LN (bukan provinsi daerah).';
      els.provinsiHint.className = 'field-micro-hint warn';
    } else {
      els.provinsiHint.textContent = 'Aceh paling atas; diikuti regional pulau & pool nasional';
      els.provinsiHint.className = 'field-micro-hint';
    }
  }

  function syncControlsFromState() {
    els.searchInput.value = state.q;
    els.searchClearBtn.classList.toggle('hidden', !state.q);
    els.prodiInput.value = state.prodi;
    els.prodiClearBtn.classList.toggle('hidden', !state.prodi);
    els.syaratFilterSelect.value = state.syaratFilter;
    if (els.gajiMinSelect) els.gajiMinSelect.value = state.gaji_min;
    els.sortSelect.value = state.sort;
    els.limitSelect.value = String(state.limit);
    els.eventSelect.value = state.event;

    for (const btn of els.searchScopeGroup.querySelectorAll('.scope-btn')) {
      btn.classList.toggle('active', (btn.dataset.scope || 'bidang') === state.search_scope);
    }

    if (els.quickJenjangGroup) {
      for (const btn of els.quickJenjangGroup.querySelectorAll('.pill-btn[data-quick-jenjang]')) {
        const isActive = (btn.dataset.quickJenjang || '') === state.jenjang;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
    }

    for (const btn of els.placementGroup.querySelectorAll('.pill-btn')) {
      btn.classList.toggle('active', (btn.dataset.placement || '') === state.placement);
    }

    updateAdvFiltersBadge();
    updatePlacementExplainer();
  }

  function setAdvFiltersOpen(isOpen) {
    if (!els.advancedFiltersWrap || !els.toggleAdvFiltersBtn) return;
    els.advancedFiltersWrap.classList.toggle('is-collapsed', !isOpen);
    els.toggleAdvFiltersBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (els.toggleAdvFiltersLabel) {
      els.toggleAdvFiltersLabel.textContent = isOpen ? 'Sembunyikan Filter Lanjutan' : 'Filter Lanjutan (9)';
    }
  }

  function updateAdvFiltersBadge() {
    if (!els.advFilterActiveBadge) return;
    let activeCount = 0;
    if (state.instansi) activeCount += 1;
    if (state.jenjang) activeCount += 1;
    if (state.prodi.trim()) activeCount += 1;
    if (state.provinsi) activeCount += 1;
    if (state.jenis_formasi) activeCount += 1;
    if (state.syaratFilter) activeCount += 1;
    if (state.gaji_min) activeCount += 1;
    if (state.event !== DEFAULT_EVENT) activeCount += 1;
    if (state.sort !== 'kuota_desc') activeCount += 1;
    els.advFilterActiveBadge.textContent = `${activeCount} aktif`;
    els.advFilterActiveBadge.classList.toggle('hidden', activeCount === 0);
  }

  function formatGajiLabel(val) {
    const num = Number.parseInt(val, 10);
    if (!Number.isFinite(num) || num <= 0) return '';
    return `≥ Rp ${(num / 1000000).toFixed(1).replace(/\.0$/, '')} jt`;
  }

  function hasNonProdiScopeFilters() {
    return Boolean(
      state.q.trim() ||
        state.instansi ||
        state.placement ||
        state.jenjang ||
        state.provinsi ||
        state.jenis_formasi ||
        state.syaratFilter ||
        state.gaji_min
    );
  }

  function updateProdiHint() {
    if (!els.prodiHint) return;
    if (hasNonProdiScopeFilters()) {
      els.prodiHint.textContent = 'Saran jurusan otomatis menyesuaikan filter aktif';
    } else if (totalUniqueProdiCount > 0) {
      els.prodiHint.textContent = `Auto-filter saat mengetik atau pilih dari ${S.formatNum(totalUniqueProdiCount)} prodi`;
    } else {
      els.prodiHint.textContent = 'Auto-filter saat mengetik; saran mengikuti filter aktif';
    }
  }

  async function loadAuditAndStatus() {
    try {
      const [statusRes, auditRes] = await Promise.all([
        S.apiFetch(`/api/status?event=${encodeURIComponent(state.event)}`),
        S.apiFetch(`/api/instansi?event=${encodeURIComponent(DEFAULT_EVENT)}`)
      ]);

      if (statusRes.success) {
        const isLive = Number(statusRes.casnLiveRows || 0) > 0;
        isReadOnlyMode = Boolean(statusRes.readOnly);
        els.pingApiBtn.classList.toggle('hidden', isReadOnlyMode);
        els.syncCacheBtn.classList.toggle('hidden', isReadOnlyMode);
        els.syncLiveBtn.classList.toggle('hidden', isReadOnlyMode);

        const badgeLabel = statusRes.staticMode
          ? (isLive ? 'Arsip Statis 24/7' : 'Belum Disync')
          : isReadOnlyMode
            ? (isLive ? 'Snapshot Publik (Read-Only)' : 'Belum Disync')
            : (isLive ? 'Data Live BKN' : 'Belum Disync');
        els.modeBadge.innerHTML = `<span class="status-dot"></span><span>${badgeLabel}</span>`;
        els.modeBadge.className = `mode-badge ${isLive ? 'live' : ''}`;
        const syncAt = statusRes.meta?.last_sync_at ? S.formatDateTime(statusRes.meta.last_sync_at) : '';
        const src = statusRes.meta?.last_sync_source || '';
        els.syncMeta.textContent = syncAt ? `${src} · ${syncAt}` : '';

        els.statInstansi.textContent = `${statusRes.casnLiveInstansi || 0} / ${statusRes.instansiTarget || 24}`;
        els.statMaxGaji.textContent = statusRes.maxGaji ? S.formatRpCompact(0, statusRes.maxGaji) : '-';
        totalUniqueProdiCount = Number(statusRes.uniqueProdiCount || 0);
        els.statProdiSub.textContent = `${S.formatNum(totalUniqueProdiCount)} jurusan unik`;
        updateProdiHint();
        if (!isReadOnlyMode) {
          updateSyncButtons(statusRes.sync);
        }
      }

      if (auditRes.success && auditRes.reconciliation) {
        const rec = auditRes.reconciliation;
        els.auditTitle.textContent = `Rekonsiliasi Kuota CPNS Nasional 2026: ${S.formatNum(rec.totalLiveRegistry)} / ${S.formatNum(rec.nationalTargetQuota)} kursi (${rec.percentSynced}%)`;
        els.auditMeta.textContent = `${rec.liveInstansiCount}/${rec.totalRegistryCount} Instansi Live · Selisih ${S.formatNum(rec.gapToTarget)} kursi`;
        els.auditProgressFill.style.width = `${Math.min(100, rec.percentSynced)}%`;

        if (Array.isArray(rec.pendingInstansi) && rec.pendingInstansi.length > 0) {
          const names = rec.pendingInstansi
            .map((p) => `<a href="${S.instansiDetailUrl(p.slug)}" class="chip chip-mini">${S.escapeHtml(p.singkatan || p.nama_display)}</a>`)
            .join('');
          els.auditPending.innerHTML = `<span><strong>${rec.pendingInstansi.length} instansi belum tayang di API BKN:</strong></span> ${names}`;
          els.auditPending.classList.remove('hidden');
        } else {
          els.auditPending.classList.add('hidden');
        }
      }
    } catch {
      // Ignore transient status errors
    }
  }

  async function loadOptions() {
    try {
      const res = await S.apiFetch(`/api/options?event=${encodeURIComponent(state.event)}`);
      if (!res.success) return;

      baseCatalog = {
        events: res.events || [],
        instansi: res.instansi || [],
        provinces: res.provinces || [],
        jenisFormasi: res.jenisFormasi || [],
        jenjang: res.jenjang || []
      };

      const curEvent = state.event;
      const evOpts = ['<option value="ALL">Semua Event (Semua Program)</option>'];
      for (const ev of baseCatalog.events) {
        evOpts.push(
          `<option value="${S.escapeHtml(ev.nama_event)}">${S.escapeHtml(ev.nama_event)} (${S.formatNum(ev.kuota)})</option>`
        );
      }
      if (!baseCatalog.events.some((e) => e.nama_event === DEFAULT_EVENT)) {
        evOpts.unshift(`<option value="${S.escapeHtml(DEFAULT_EVENT)}">${S.escapeHtml(DEFAULT_EVENT)}</option>`);
      }
      els.eventSelect.innerHTML = evOpts.join('');
      els.eventSelect.value = curEvent;
    } catch {
      // Non-fatal
    }
  }

  function applyFacetsToControls(facets) {
    if (!facets) return;

    // 1. Placement pill live counts
    const pList = facets.placements || [];
    const totalAllPlacements = pList.reduce((acc, p) => acc + Number(p.kuota || 0), 0);
    const allPillBadge = els.placementGroup.querySelector('[data-pill-count="ALL"]');
    if (allPillBadge) allPillBadge.textContent = S.formatNum(totalAllPlacements);

    const pMap = new Map(pList.map((p) => [p.scope, p.kuota]));
    for (const btn of els.placementGroup.querySelectorAll('.pill-btn[data-placement]')) {
      const sc = btn.dataset.placement || '';
      if (!sc) continue;
      const k = Number(pMap.get(sc) || 0);
      const span = btn.querySelector(`[data-pill-count="${sc}"]`);
      if (span) span.textContent = S.formatNum(k);
      btn.classList.toggle('is-zero', k === 0);
    }

    // 2. Instansi select (merge facets onto baseCatalog, preserving selected even if 0)
    const insFacetMap = new Map((facets.instansi || []).map((i) => [i.instansi_slug, i.kuota]));
    const insRows = baseCatalog.instansi.length ? baseCatalog.instansi : (facets.instansi || []);
    const insHtml = ['<option value="">Semua Instansi</option>'];
    const seenIns = new Set();
    for (const item of insRows) {
      seenIns.add(item.instansi_slug);
      const k = insFacetMap.has(item.instansi_slug) ? insFacetMap.get(item.instansi_slug) : 0;
      insHtml.push(
        `<option value="${S.escapeHtml(item.instansi_slug)}">${S.escapeHtml(item.instansi)} (${S.formatNum(k)})</option>`
      );
    }
    if (state.instansi && !seenIns.has(state.instansi)) {
      insHtml.push(`<option value="${S.escapeHtml(state.instansi)}">${S.escapeHtml(state.instansi)} (0)</option>`);
    }
    els.instansiSelect.innerHTML = insHtml.join('');
    els.instansiSelect.value = state.instansi;

    // 3. Jenjang select & Quick Pendidikan buttons (SMA / S-1)
    const jenFacetMap = new Map((facets.jenjang || []).map((j) => [j.name, j.kuota]));
    const jenOrder = baseCatalog.jenjang.length ? baseCatalog.jenjang : (facets.jenjang || []).map((j) => j.name);
    const jenHtml = ['<option value="">Semua Jenjang</option>'];
    for (const lvl of jenOrder) {
      const k = Number(jenFacetMap.get(lvl) || 0);
      jenHtml.push(`<option value="${S.escapeHtml(lvl)}">${S.escapeHtml(lvl)} (${S.formatNum(k)})</option>`);
    }
    els.jenjangSelect.innerHTML = jenHtml.join('');
    els.jenjangSelect.value = state.jenjang;

    if (els.quickJenjangGroup) {
      for (const btn of els.quickJenjangGroup.querySelectorAll('.pill-btn[data-quick-jenjang]')) {
        const lvl = btn.dataset.quickJenjang || '';
        const k = Number(jenFacetMap.get(lvl) || 0);
        const span = btn.querySelector(`[data-quick-jenjang-count="${lvl}"]`);
        if (span) span.textContent = S.formatNum(k);
        btn.classList.toggle('is-zero', k === 0);
      }
    }

    // 3b. Cache active big instansi list for Instansi Besar popup
    lastInstansiFacets = (facets.instansi || []).filter((item) => Number(item.kuota || 0) > 0);
    updateInstansiPopupButton();
    if (els.instansiModalBackdrop && !els.instansiModalBackdrop.classList.contains('hidden')) {
      renderInstansiModal();
    }

    // 4. Wilayah / Provinsi select with optgroups (Aceh placed first in Provinsi)
    const provFacetMap = new Map((facets.provinces || []).map((p) => [p.name, p.kuota]));
    const provBase = baseCatalog.provinces.length ? baseCatalog.provinces : (facets.provinces || []);
    const groups = { provinsi: [], regional: [], nasional: [] };
    const seenProv = new Set();
    for (const p of provBase) {
      seenProv.add(p.name);
      const k = provFacetMap.has(p.name) ? provFacetMap.get(p.name) : 0;
      const g = p.group || 'provinsi';
      (groups[g] || groups.provinsi).push({ name: p.name, kuota: k });
    }
    if (state.provinsi && !seenProv.has(state.provinsi)) {
      groups.provinsi.unshift({ name: state.provinsi, kuota: 0 });
    }

    const renderOptGroup = (label, list, pinAcehFirst = false) => {
      if (!list.length) return '';
      const opts = list
        .sort((a, b) => {
          if (pinAcehFirst) {
            const aAceh = a.name === 'Aceh' ? 0 : 1;
            const bAceh = b.name === 'Aceh' ? 0 : 1;
            if (aAceh !== bAceh) return aAceh - bAceh;
          }
          return b.kuota - a.kuota || a.name.localeCompare(b.name, 'id');
        })
        .map((p) => `<option value="${S.escapeHtml(p.name)}">${S.escapeHtml(p.name)} (${S.formatNum(p.kuota)})</option>`)
        .join('');
      return `<optgroup label="${S.escapeHtml(label)}">${opts}</optgroup>`;
    };

    els.provinsiSelect.innerHTML =
      '<option value="">Semua Wilayah</option>' +
      renderOptGroup('Provinsi (38 Wilayah)', groups.provinsi, true) +
      renderOptGroup('Regional Pulau / Balai', groups.regional) +
      renderOptGroup('Pool Nasional / Kluster / LN', groups.nasional);
    els.provinsiSelect.value = state.provinsi;

    // 5. Jenis Formasi select
    const jfFacetMap = new Map((facets.jenisFormasi || []).map((j) => [j.name, j.kuota]));
    const jfBase = baseCatalog.jenisFormasi.length ? baseCatalog.jenisFormasi : (facets.jenisFormasi || []);
    const jfHtml = ['<option value="">Semua Jalur</option>'];
    const seenJf = new Set();
    for (const jf of jfBase) {
      seenJf.add(jf.name);
      const k = jfFacetMap.has(jf.name) ? jfFacetMap.get(jf.name) : 0;
      jfHtml.push(`<option value="${S.escapeHtml(jf.name)}">${S.escapeHtml(jf.name)} (${S.formatNum(k)})</option>`);
    }
    if (state.jenis_formasi && !seenJf.has(state.jenis_formasi)) {
      jfHtml.push(`<option value="${S.escapeHtml(state.jenis_formasi)}">${S.escapeHtml(state.jenis_formasi)} (0)</option>`);
    }
    els.jenisFormasiSelect.innerHTML = jfHtml.join('');
    els.jenisFormasiSelect.value = state.jenis_formasi;
  }

  function renderActiveChips() {
    const chips = [];
    if (state.q.trim()) {
      const scLabel =
        state.search_scope === 'bidang'
          ? 'Bidang'
          : state.search_scope === 'bidang_desc'
            ? 'Bidang+Tugas'
            : 'Semua';
      chips.push({ key: 'q', label: `${scLabel}: "${state.q.trim()}"` });
    }
    if (state.placement) {
      chips.push({
        key: 'placement',
        label: `Penempatan: ${S.PLACEMENT_META[state.placement]?.shortLabel || state.placement}`
      });
    }
    if (state.instansi) {
      const found = baseCatalog.instansi.find((i) => i.instansi_slug === state.instansi);
      chips.push({ key: 'instansi', label: `Instansi: ${found ? found.instansi : state.instansi}` });
    }
    if (state.jenjang) chips.push({ key: 'jenjang', label: `Jenjang: ${state.jenjang}` });
    if (state.prodi.trim()) chips.push({ key: 'prodi', label: `Prodi: ${state.prodi.trim()}` });
    if (state.provinsi) chips.push({ key: 'provinsi', label: `Wilayah: ${state.provinsi}` });
    if (state.jenis_formasi) chips.push({ key: 'jenis_formasi', label: `Jalur: ${state.jenis_formasi}` });
    if (state.syaratFilter) {
      const lbl =
        state.syaratFilter === 'str'
          ? 'Wajib STR'
          : state.syaratFilter === 'no_str'
            ? 'Tanpa STR'
            : 'Ramah Disabilitas';
      chips.push({ key: 'syaratFilter', label: `Syarat: ${lbl}` });
    }
    if (state.gaji_min) {
      chips.push({ key: 'gaji_min', label: `Gaji: ${formatGajiLabel(state.gaji_min)}` });
    }

    if (!chips.length) {
      els.activeChipsBar.classList.add('hidden');
      els.activeChipsBar.innerHTML = '';
      return;
    }

    els.activeChipsBar.innerHTML =
      `<span class="field-label" style="margin-right:2px;">Filter Aktif:</span>` +
      chips
        .map(
          (c) =>
            `<span class="active-chip"><span>${S.escapeHtml(c.label)}</span><button type="button" data-clear-key="${S.escapeHtml(c.key)}" title="Hapus filter ini">×</button></span>`
        )
        .join('');
    els.activeChipsBar.classList.remove('hidden');
  }

  function describeNonInstansiFilters() {
    const parts = [];
    if (state.provinsi) parts.push(`Wilayah: ${state.provinsi}`);
    if (state.placement) parts.push(`Penempatan: ${S.PLACEMENT_META[state.placement]?.shortLabel || state.placement}`);
    if (state.jenjang) parts.push(`Jenjang: ${state.jenjang}`);
    if (state.prodi.trim()) parts.push(`Prodi: ${state.prodi.trim()}`);
    if (state.q.trim()) parts.push(`Bidang: "${state.q.trim()}"`);
    if (state.jenis_formasi) parts.push(`Jalur: ${state.jenis_formasi}`);
    if (state.syaratFilter) {
      parts.push(
        state.syaratFilter === 'str'
          ? 'Wajib STR'
          : state.syaratFilter === 'no_str'
            ? 'Tanpa STR'
            : 'Ramah Disabilitas'
      );
    }
    if (state.gaji_min) parts.push(`Gaji: ${formatGajiLabel(state.gaji_min)}`);
    return parts;
  }

  function updateInstansiPopupButton() {
    if (!els.instansiPopupBtn) return;
    const activeParts = describeNonInstansiFilters();
    const hasFilter = activeParts.length > 0;
    els.instansiPopupBtnLabel.textContent = hasFilter ? 'Instansi di Filter' : 'Instansi Besar';
    els.instansiPopupBtnCount.textContent = S.formatNum(lastInstansiFacets.length);
    els.instansiPopupBtn.classList.toggle('has-filter', hasFilter);
  }

  function renderInstansiModal() {
    if (!els.instansiModalBackdrop) return;
    const activeParts = describeNonInstansiFilters();
    els.instansiModalSub.textContent = activeParts.length
      ? `Filter aktif: ${activeParts.join(' · ')}`
      : `Seluruh ${state.event === 'ALL' ? 'Semua Event' : state.event} (tanpa filter pengunci)`;

    const allCount = lastInstansiFacets.length;
    const kemCount = lastInstansiFacets.filter((i) => i.kategori === 'kementerian').length;
    const lemCount = lastInstansiFacets.filter((i) => i.kategori === 'lembaga').length;

    for (const btn of els.instansiModalTabs.querySelectorAll('.scope-btn')) {
      const kat = btn.dataset.modalKat || '';
      btn.classList.toggle('active', kat === modalKategori);
      if (kat === '') btn.textContent = `Semua (${allCount})`;
      else if (kat === 'kementerian') btn.textContent = `Kementerian (${kemCount})`;
      else btn.textContent = `Lembaga (${lemCount})`;
    }

    const totalKursiAll = Math.max(
      1,
      lastInstansiFacets.reduce((acc, item) => acc + Number(item.kuota || 0), 0)
    );
    const filteredList = modalKategori
      ? lastInstansiFacets.filter((i) => i.kategori === modalKategori)
      : lastInstansiFacets;

    const shownKursi = filteredList.reduce((acc, item) => acc + Number(item.kuota || 0), 0);
    els.instansiModalTotal.textContent = `${S.formatNum(filteredList.length)} instansi · ${S.formatNum(shownKursi)} kursi`;
    els.instansiModalClearBtn.classList.toggle('hidden', !state.instansi);

    if (!filteredList.length) {
      els.instansiModalList.innerHTML =
        '<div class="empty-state" style="padding:26px 12px;"><h3>Tidak ada instansi di filter ini</h3><p>Lepas salah satu pengunci filter atau periksa panel konflik filter di halaman utama.</p></div>';
      return;
    }

    els.instansiModalList.innerHTML = filteredList
      .map((item) => {
        const avatarHtml = S.renderAvatar(item.logo_url, item.instansi, item.singkatan, 'table', item.instansi_slug);
        const isSelected = state.instansi === item.instansi_slug;
        const pct = Math.round((Number(item.kuota || 0) / totalKursiAll) * 1000) / 10;
        const katLabel = item.kategori === 'lembaga' ? 'Lembaga' : 'Kementerian';
        const titleMain = item.singkatan ? item.singkatan : item.instansi;
        const jabatanTxt = item.jabatan_count ? ` · ${S.formatNum(item.jabatan_count)} jabatan` : '';

        return `
          <div class="modal-instansi-row ${isSelected ? 'is-selected' : ''}" data-slug="${S.escapeHtml(item.instansi_slug)}" role="button" tabindex="0">
            <div class="modal-instansi-main">
              ${avatarHtml}
              <div style="min-width:0; flex:1;">
                <div class="modal-instansi-short">
                  <span>${S.escapeHtml(titleMain)}</span>
                  <span class="chip chip-mini">${S.escapeHtml(katLabel)}</span>
                  ${isSelected ? '<span class="badge badge-status-match">Dipilih</span>' : ''}
                </div>
                ${item.singkatan ? `<div class="modal-instansi-full">${S.escapeHtml(item.instansi)}</div>` : ''}
                <div class="modal-instansi-meta">${S.formatNum(item.rows)} formasi unik${jabatanTxt}</div>
              </div>
            </div>
            <div class="modal-instansi-right">
              <span class="modal-share">${pct}%</span>
              <span class="badge-kuota">${S.formatNum(item.kuota)} kursi</span>
              <a class="modal-profile-link" href="${S.instansiDetailUrl(item.instansi_slug)}" data-modal-profile="1" title="Buka halaman audit instansi ini">Profil ↗</a>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function openInstansiModal() {
    if (!els.instansiModalBackdrop) return;
    modalKategori = '';
    renderInstansiModal();
    els.instansiModalBackdrop.classList.remove('hidden');
    els.instansiModalCloseBtn.focus();
  }

  function closeInstansiModal() {
    if (!els.instansiModalBackdrop || els.instansiModalBackdrop.classList.contains('hidden')) return;
    els.instansiModalBackdrop.classList.add('hidden');
    if (els.instansiPopupBtn) els.instansiPopupBtn.focus();
  }

  function renderDiagnostics(diag) {
    if (!diag || !diag.hasConflict) {
      lastSuggestions = [];
      els.conflictBanner.classList.add('hidden');
      els.conflictActions.innerHTML = '';
      return;
    }

    lastSuggestions = Array.isArray(diag.suggestions) ? diag.suggestions : [];
    els.conflictTitle.textContent = diag.title || 'Kombinasi filter tidak menemukan formasi';
    els.conflictDesc.textContent = diag.explanation || '';

    els.conflictActions.innerHTML = lastSuggestions
      .map((s, idx) => {
        const isReset = Boolean(s.patch?._reset);
        const kuotaTxt =
          s.kuota != null ? `<span class="fix-kuota">→ ${S.formatNum(s.kuota)} kursi</span>` : '';
        return `<button type="button" class="fix-btn ${isReset ? 'fix-btn-secondary' : ''}" data-fix-idx="${idx}"><span>${S.escapeHtml(s.label)}</span>${kuotaTxt}</button>`;
      })
      .join('');

    els.conflictBanner.classList.remove('hidden');
  }

  function renderSkeletonRows() {
    const row = `
      <tr class="vacancy-row skeleton-row">
        <td class="col-no"><div class="skeleton-line" style="width:24px;"></div></td>
        <td class="col-pos"><div class="skeleton-line" style="width:82%;max-width:220px;margin-bottom:6px;"></div><div class="skeleton-line" style="width:60%;max-width:160px;height:11px;"></div></td>
        <td class="col-instansi"><div class="skeleton-line" style="width:72%;max-width:160px;"></div></td>
        <td class="col-loc"><div class="skeleton-line" style="width:76%;max-width:170px;margin-bottom:6px;"></div><div class="skeleton-line" style="width:48%;max-width:110px;height:11px;"></div></td>
        <td class="col-kuota"><div class="skeleton-line" style="width:46px;"></div></td>
        <td class="col-gaji"><div class="skeleton-line" style="width:86px;"></div></td>
        <td class="col-syarat"><div class="skeleton-line" style="width:90px;"></div></td>
        <td class="col-action"><div class="skeleton-line" style="width:52px;"></div></td>
      </tr>
    `;
    els.emptyState.classList.add('hidden');
    els.formasiBody.innerHTML = row.repeat(6);
  }

  async function fetchFormasi() {
    writeStateToUrl();
    renderActiveChips();
    updateAdvFiltersBadge();
    updateProdiHint();

    if (activeFetchController) {
      activeFetchController.abort();
    }
    activeFetchController = new AbortController();
    const signal = activeFetchController.signal;

    renderSkeletonRows();
    const qs = buildApiParams(true).toString();

    try {
      const res = await S.apiFetch(`/api/formasi?${qs}`, { signal });
      if (signal.aborted) return;
      if (!res.success) {
        showToast(res.message || 'Gagal memuat formasi', 'error');
        return;
      }

      els.statKuota.textContent = S.formatNum(res.totalKebutuhan);
      const hasAnyFilter = Boolean(
        state.q.trim() ||
          state.instansi ||
          state.placement ||
          state.jenjang ||
          state.prodi.trim() ||
          state.provinsi ||
          state.jenis_formasi ||
          state.syaratFilter ||
          state.gaji_min
      );
      els.statKuotaSub.textContent = hasAnyFilter
        ? 'Kursi cocok dengan filter aktif'
        : `Total kursi (${state.event === 'ALL' ? 'Semua Event' : 'CASN Nasional'})`;
      els.statRows.textContent = S.formatNum(res.total);
      els.statRowsSub.textContent = `Halaman ${res.page} dari ${res.totalPages}`;

      const startIdx = res.total === 0 ? 0 : (res.page - 1) * res.limit + 1;
      const endIdx = Math.min(res.total, res.page * res.limit);
      els.resultsSummary.textContent =
        res.total === 0
          ? '0 formasi ditemukan — lihat penjelasan konflik di atas'
          : `Menampilkan ${startIdx}–${endIdx} dari ${S.formatNum(res.total)} formasi unik (${S.formatNum(res.totalKebutuhan)} total kursi)`;

      applyFacetsToControls(res.facets);
      renderDiagnostics(res.diagnostics);
      renderTable(res.data || [], startIdx);
      renderPagination(res.page, res.totalPages, res.total);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showToast(`Error memuat data: ${err.message}`, 'error');
    }
  }

  function renderTable(rows, startIdx) {
    if (!rows.length) {
      els.formasiBody.innerHTML = '';
      els.emptyState.classList.remove('hidden');
      return;
    }
    els.emptyState.classList.add('hidden');

    els.formasiBody.innerHTML = rows
      .map((row, idx) => {
        const no = startIdx + idx;
        const logoHtml = S.renderAvatar(row.instansi_logo, row.instansi, row.instansi_singkatan, 'table', row.instansi_slug);

        const prodiSummary =
          row.prodi_count > 1
            ? `${row.prodi_count} jurusan: ${row.nama_pendidikan}`
            : row.nama_pendidikan || row.group_pendidikan || '-';

        const deals = (row.dealbreakers || [])
          .slice(0, 2)
          .map((d) => {
            const cls = /str/i.test(d) ? 'chip-str' : 'chip-warn';
            return `<span class="chip chip-mini ${cls}">${S.escapeHtml(d)}</span>`;
          })
          .join('');
        const extraDeal =
          row.dealbreakers && row.dealbreakers.length > 2
            ? `<span class="chip chip-mini">+${row.dealbreakers.length - 2}</span>`
            : '';

        const isCluster = row.placement_scope === 'CLUSTER_CODE';
        const docInfo = S.resolveDocInfo(row);
        const shouldShowDocInline = isCluster || docInfo.isPdf || Boolean(row.instansi_pengumuman_no);
        const docInlineHtml = shouldShowDocInline ? S.renderDocPill(row, true) : '';
        const docNoSub =
          isCluster && docInfo.no
            ? ` · Lampiran PDF No. ${docInfo.no}`
            : isCluster
              ? ' · Buka web/PDF kluster instansi'
              : '';

        const provTag = row.lokasi_provinsi
          ? `<div class="loc-sub">${S.escapeHtml(row.lokasi_provinsi)}${row.lokasi_kabupaten ? ` · ${S.escapeHtml(row.lokasi_kabupaten)}` : ''}${S.escapeHtml(docNoSub)}</div>`
          : '';

        const usiaBadge =
          row.usia_max > 0 ? `<span class="chip chip-mini">${row.usia_min}–${row.usia_max} th</span>` : '';

        return `
          <tr class="vacancy-row ${isCluster ? 'is-cluster-row' : ''}" data-id="${S.escapeHtml(row.id)}">
            <td class="num-cell col-no" style="color:var(--text-muted); font-weight:600;"><span class="mobile-only-inline">#</span>${no}</td>
            <td class="col-pos">
              <a class="pos-title" href="${S.formasiDetailUrl(row.id)}">${S.escapeHtml(row.nama_jabatan)}</a>
              <div class="pos-prodi" title="${S.escapeHtml(row.nama_pendidikan)}">${S.escapeHtml(prodiSummary)}</div>
              <div class="badge-list" style="margin-top:6px;">
                <span class="chip chip-mini">${S.escapeHtml(row.jenis_formasi)}</span>
                ${row.group_pendidikan ? `<span class="chip chip-mini">${S.escapeHtml(row.group_pendidikan)}</span>` : ''}
                ${usiaBadge}
              </div>
            </td>
            <td class="col-instansi">
              <div class="company-cell">
                ${logoHtml}
                <div>
                  <div class="company-name">${S.escapeHtml(row.instansi_singkatan ? `${row.instansi_singkatan} — ` : '')}${S.escapeHtml(row.instansi)}</div>
                  <div class="company-type">${S.escapeHtml(row.jenis_pengadaan || 'CPNS')}</div>
                </div>
              </div>
            </td>
            <td class="col-loc">
              <div class="badge-list" style="margin-bottom:5px;">
                ${S.renderPlacementBadge(row.placement_scope)}
                ${docInlineHtml}
              </div>
              <div class="loc-main" title="${S.escapeHtml(row.lokasi_formasi)}">${S.escapeHtml(row.unit_penempatan || row.lokasi_formasi)}</div>
              ${provTag}
            </td>
            <td class="num-cell col-kuota"><span class="badge-kuota"><span class="mobile-only-label">Kuota: </span>${S.formatNum(row.jumlah)}</span></td>
            <td class="num-cell col-gaji" style="font-size:13px;"><span class="mobile-only-label mobile-gaji-label">Estimasi Gaji</span>${S.escapeHtml(S.formatRpCompact(row.penghasilan_min, row.penghasilan_max))}</td>
            <td class="col-syarat">
              <div class="chip-list">${deals}${extraDeal || ''}${!deals && !extraDeal ? '<span class="results-sub">Standar</span>' : ''}</div>
            </td>
            <td class="col-action">
              <a class="btn btn-sm col-detail-btn" href="${S.formasiDetailUrl(row.id)}">Detail <span class="mobile-only-inline" aria-hidden="true">→</span></a>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPagination(page, totalPages, total) {
    els.paginationInfo.textContent = `${S.formatNum(total)} hasil · Halaman ${page}/${totalPages}`;
    if (totalPages <= 1) {
      els.paginationControls.innerHTML = '';
      return;
    }

    const pages = [];
    const pushBtn = (label, target, disabled = false, active = false) => {
      pages.push(
        `<button class="page-btn ${active ? 'active' : ''}" type="button" data-page="${target}" ${disabled ? 'disabled' : ''}>${label}</button>`
      );
    };

    pushBtn('«', 1, page <= 1);
    pushBtn('‹', page - 1, page <= 1);

    const delta = window.innerWidth <= 520 ? 1 : 2;
    const start = Math.max(1, page - delta);
    const end = Math.min(totalPages, page + delta);
    for (let i = start; i <= end; i += 1) {
      pushBtn(String(i), i, false, i === page);
    }

    pushBtn('›', page + 1, page >= totalPages);
    pushBtn('»', totalPages, page >= totalPages);
    els.paginationControls.innerHTML = pages.join('');
  }

  // Prodi Autocomplete + Live Auto-Filter (Synced with Active Filters)
  async function loadProdiDropdown(queryText) {
    const seq = ++prodiReqSeq;
    try {
      const p = new URLSearchParams({
        event: state.event,
        q: queryText || '',
        limit: '40'
      });
      if (state.q.trim()) p.set('bidang_q', state.q.trim());
      if (state.instansi) p.set('instansi', state.instansi);
      if (state.placement) p.set('placement', state.placement);
      if (state.jenjang) p.set('jenjang', state.jenjang);
      if (state.provinsi) p.set('provinsi', state.provinsi);
      if (state.jenis_formasi) p.set('jenis_formasi', state.jenis_formasi);
      if (state.syaratFilter === 'str') p.set('str', '1');
      else if (state.syaratFilter === 'no_str') p.set('str', '0');
      else if (state.syaratFilter === 'disabilitas') p.set('disabilitas', '1');
      if (state.gaji_min) p.set('gaji_min', state.gaji_min);

      const res = await S.apiFetch(`/api/prodi?${p.toString()}`);
      if (seq !== prodiReqSeq || !res.success) return;
      prodiOptions = res.data || [];
      activeProdiIdx = -1;
      renderProdiDropdown();
    } catch {
      // Ignore
    }
  }

  function renderProdiDropdown() {
    const scoped = hasNonProdiScopeFilters();
    if (!prodiOptions.length) {
      els.prodiDropdown.innerHTML = `<div class="field-micro-hint" style="padding:10px;text-align:center;">${
        scoped
          ? 'Tidak ada jurusan cocok pada filter aktif — coba longgarkan filter'
          : 'Tidak ada jurusan cocok'
      }</div>`;
      els.prodiDropdown.classList.remove('hidden');
      return;
    }

    const headText = scoped
      ? `Jurusan tersedia untuk filter aktif (${prodiOptions.length}${prodiOptions.length === 40 ? '+' : ''})`
      : `Jurusan terpopuler (${prodiOptions.length}${prodiOptions.length === 40 ? '+' : ''})`;

    els.prodiDropdown.innerHTML =
      `<div class="combobox-meta-head">${S.escapeHtml(headText)}</div>` +
      prodiOptions
        .map(
          (opt, i) => `
          <button type="button" class="combobox-option ${i === activeProdiIdx ? 'active' : ''}" data-prodi="${S.escapeHtml(opt.prodi_nama)}">
            <span class="combobox-city-main">
              <span>${S.escapeHtml(opt.prodi_nama)}</span>
              <span class="combobox-city-meta">${S.escapeHtml(opt.jenjang || 'Umum')} · ${S.formatNum(opt.formasi_count)} formasi</span>
            </span>
            <span class="combobox-count">${S.formatNum(opt.total_kuota)}</span>
          </button>
        `
        )
        .join('');
    els.prodiDropdown.classList.remove('hidden');
  }

  function selectProdi(name) {
    state.prodi = name || '';
    state.page = 1;
    els.prodiInput.value = state.prodi;
    els.prodiClearBtn.classList.toggle('hidden', !state.prodi);
    els.prodiDropdown.classList.add('hidden');
    fetchFormasi();
  }

  function resetAllFilters() {
    state.event = DEFAULT_EVENT;
    state.q = '';
    state.search_scope = 'bidang';
    state.instansi = '';
    state.placement = '';
    state.jenjang = '';
    state.prodi = '';
    state.provinsi = '';
    state.jenis_formasi = '';
    state.syaratFilter = '';
    state.gaji_min = '';
    state.sort = 'kuota_desc';
    state.page = 1;
    syncControlsFromState();
  }

  function applyPatch(patch) {
    if (!patch) return;
    if (patch._reset) {
      resetAllFilters();
      loadOptions().then(fetchFormasi);
      return;
    }
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'str' || k === 'disabilitas') continue;
      if (Object.prototype.hasOwnProperty.call(state, k)) {
        state[k] = v;
      }
    }
    state.page = 1;
    syncControlsFromState();
    fetchFormasi();
  }

  function updateSyncButtons(sync) {
    const running = Boolean(sync && sync.running);
    els.syncCacheBtn.disabled = running;
    els.syncLiveBtn.disabled = running;
    els.pingApiBtn.disabled = running;
  }

  function startSyncPolling() {
    if (syncPollTimer) clearInterval(syncPollTimer);
    syncPollTimer = setInterval(async () => {
      try {
        const res = await fetch('/api/sync/status').then((r) => r.json());
        const sync = res.sync;
        if (!sync) return;
        updateSyncButtons(sync);
        if (sync.running) {
          showToast(sync.message || 'Menarik data CASN 2026...', 'info');
        } else {
          clearInterval(syncPollTimer);
          syncPollTimer = null;
          if (sync.status === 'done') {
            showToast(sync.message, 'success');
            await Promise.all([loadAuditAndStatus(), loadOptions(), fetchFormasi()]);
          } else if (sync.status === 'error') {
            showToast(sync.message || sync.error || 'Sync gagal', 'error');
          }
        }
      } catch {
        // Ignore transient error
      }
    }, 800);
  }

  async function triggerSync(mode) {
    if (isReadOnlyMode) {
      showToast('Mode publik read-only aktif — sync dikunci.', 'warning');
      return;
    }
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode })
      }).then((r) => r.json());

      if (!res.success) {
        showToast(res.message || 'Gagal memulai sync', 'warning');
        return;
      }
      updateSyncButtons(res.sync);
      showToast(res.sync?.message || `Sync (${mode}) dimulai...`, 'info');
      startSyncPolling();
    } catch (err) {
      showToast(`Gagal memulai sync: ${err.message}`, 'error');
    }
  }

  function bindEvents() {
    S.initTheme(els.themeToggleBtn);
    els.statusToastClose.addEventListener('click', () => showToast(''));

    els.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(debounceTimer);
      state.q = els.searchInput.value;
      state.page = 1;
      fetchFormasi();
    });

    els.searchInput.addEventListener('input', () => {
      els.searchClearBtn.classList.toggle('hidden', !els.searchInput.value);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        state.q = els.searchInput.value;
        state.page = 1;
        fetchFormasi();
      }, 210);
    });

    els.searchClearBtn.addEventListener('click', () => {
      els.searchInput.value = '';
      els.searchClearBtn.classList.add('hidden');
      state.q = '';
      state.page = 1;
      fetchFormasi();
    });

    els.searchScopeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.scope-btn');
      if (!btn) return;
      state.search_scope = btn.dataset.scope || 'bidang';
      state.page = 1;
      syncControlsFromState();
      if (state.q.trim()) fetchFormasi();
    });

    if (els.quickJenjangGroup) {
      els.quickJenjangGroup.addEventListener('click', (e) => {
        const btn = e.target.closest('.pill-btn[data-quick-jenjang]');
        if (!btn) return;
        const target = btn.dataset.quickJenjang || '';
        state.jenjang = state.jenjang === target ? '' : target;
        state.page = 1;
        syncControlsFromState();
        fetchFormasi();
      });
    }

    // Placement pills + hover explainer
    els.placementGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-btn');
      if (!btn) return;
      state.placement = btn.dataset.placement || '';
      state.page = 1;
      syncControlsFromState();
      fetchFormasi();
    });

    const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
    if (canHover) {
      els.placementGroup.addEventListener('mouseover', (e) => {
        const btn = e.target.closest('.pill-btn');
        if (btn) updatePlacementExplainer(btn.dataset.placement || '');
      });

      els.placementGroup.addEventListener('mouseleave', () => {
        updatePlacementExplainer(null);
      });
    }

    if (els.toggleAdvFiltersBtn) {
      els.toggleAdvFiltersBtn.addEventListener('click', () => {
        const isCurrentlyOpen = els.toggleAdvFiltersBtn.getAttribute('aria-expanded') === 'true';
        setAdvFiltersOpen(!isCurrentlyOpen);
      });
    }

    if (els.mobileResetFilterBtn) {
      els.mobileResetFilterBtn.addEventListener('click', async () => {
        resetAllFilters();
        await loadOptions();
        fetchFormasi();
      });
    }

    // All dropdown filters auto-apply immediately
    els.instansiSelect.addEventListener('change', () => {
      state.instansi = els.instansiSelect.value;
      state.page = 1;
      fetchFormasi();
    });

    els.jenjangSelect.addEventListener('change', () => {
      state.jenjang = els.jenjangSelect.value;
      state.page = 1;
      syncControlsFromState();
      fetchFormasi();
    });

    els.provinsiSelect.addEventListener('change', () => {
      state.provinsi = els.provinsiSelect.value;
      state.page = 1;
      syncControlsFromState();
      fetchFormasi();
    });

    els.jenisFormasiSelect.addEventListener('change', () => {
      state.jenis_formasi = els.jenisFormasiSelect.value;
      state.page = 1;
      fetchFormasi();
    });

    els.syaratFilterSelect.addEventListener('change', () => {
      state.syaratFilter = els.syaratFilterSelect.value;
      state.page = 1;
      fetchFormasi();
    });

    if (els.gajiMinSelect) {
      els.gajiMinSelect.addEventListener('change', () => {
        state.gaji_min = els.gajiMinSelect.value;
        state.page = 1;
        syncControlsFromState();
        fetchFormasi();
      });
    }

    els.eventSelect.addEventListener('change', async () => {
      state.event = els.eventSelect.value || DEFAULT_EVENT;
      state.page = 1;
      await Promise.all([loadAuditAndStatus(), loadOptions()]);
      fetchFormasi();
    });

    els.sortSelect.addEventListener('change', () => {
      state.sort = els.sortSelect.value;
      state.page = 1;
      fetchFormasi();
    });

    els.limitSelect.addEventListener('change', () => {
      state.limit = Number.parseInt(els.limitSelect.value, 10) || 20;
      state.page = 1;
      fetchFormasi();
    });

    els.resetFilterBtn.addEventListener('click', async () => {
      resetAllFilters();
      await loadOptions();
      fetchFormasi();
    });

    // Prodi combobox: auto-filter on typing AND instant on select
    els.prodiInput.addEventListener('focus', () => {
      loadProdiDropdown(els.prodiInput.value);
    });

    els.prodiInput.addEventListener('input', () => {
      els.prodiClearBtn.classList.toggle('hidden', !els.prodiInput.value);
      clearTimeout(prodiInputTimer);
      prodiInputTimer = setTimeout(() => {
        loadProdiDropdown(els.prodiInput.value);
        state.prodi = els.prodiInput.value;
        state.page = 1;
        fetchFormasi();
      }, 240);
    });

    els.prodiInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && prodiOptions.length > 0) {
        e.preventDefault();
        activeProdiIdx = (activeProdiIdx + 1) % prodiOptions.length;
        renderProdiDropdown();
      } else if (e.key === 'ArrowUp' && prodiOptions.length > 0) {
        e.preventDefault();
        activeProdiIdx = (activeProdiIdx - 1 + prodiOptions.length) % prodiOptions.length;
        renderProdiDropdown();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(prodiInputTimer);
        if (activeProdiIdx >= 0 && prodiOptions[activeProdiIdx]) {
          selectProdi(prodiOptions[activeProdiIdx].prodi_nama);
        } else {
          selectProdi(els.prodiInput.value);
        }
      } else if (e.key === 'Escape') {
        els.prodiDropdown.classList.add('hidden');
      }
    });

    els.prodiDropdown.addEventListener('click', (e) => {
      const opt = e.target.closest('.combobox-option');
      if (opt) {
        clearTimeout(prodiInputTimer);
        selectProdi(opt.dataset.prodi || '');
      }
    });

    els.prodiClearBtn.addEventListener('click', () => {
      clearTimeout(prodiInputTimer);
      selectProdi('');
    });

    document.addEventListener('click', (e) => {
      if (!els.prodiCombobox.contains(e.target)) {
        els.prodiDropdown.classList.add('hidden');
      }
    });

    // Active removable chips
    els.activeChipsBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-clear-key]');
      if (!btn) return;
      const key = btn.dataset.clearKey;
      applyPatch({ [key]: '' });
    });

    // 1-click conflict recovery buttons
    els.conflictActions.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-fix-idx]');
      if (!btn) return;
      const idx = Number.parseInt(btn.dataset.fixIdx, 10);
      const item = lastSuggestions[idx];
      if (item && item.patch) {
        applyPatch(item.patch);
      }
    });

    // Table row click
    els.formasiBody.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const tr = e.target.closest('.vacancy-row');
      if (tr && tr.dataset.id) {
        location.href = S.formasiDetailUrl(tr.dataset.id);
      }
    });

    // Instansi Besar popup modal bindings
    if (els.instansiPopupBtn) {
      els.instansiPopupBtn.addEventListener('click', openInstansiModal);
    }
    if (els.instansiModalCloseBtn) {
      els.instansiModalCloseBtn.addEventListener('click', closeInstansiModal);
    }
    if (els.instansiModalDoneBtn) {
      els.instansiModalDoneBtn.addEventListener('click', closeInstansiModal);
    }
    if (els.instansiModalBackdrop) {
      els.instansiModalBackdrop.addEventListener('click', (e) => {
        if (e.target === els.instansiModalBackdrop) closeInstansiModal();
      });
    }
    if (els.instansiModalTabs) {
      els.instansiModalTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.scope-btn');
        if (!btn) return;
        modalKategori = btn.dataset.modalKat || '';
        renderInstansiModal();
      });
    }
    if (els.instansiModalClearBtn) {
      els.instansiModalClearBtn.addEventListener('click', () => {
        state.instansi = '';
        state.page = 1;
        closeInstansiModal();
        fetchFormasi();
      });
    }
    if (els.instansiModalList) {
      const handleModalRowSelect = (row) => {
        if (!row || !row.dataset.slug) return;
        const slug = row.dataset.slug;
        state.instansi = state.instansi === slug ? '' : slug;
        state.page = 1;
        closeInstansiModal();
        fetchFormasi();
      };
      els.instansiModalList.addEventListener('click', (e) => {
        if (e.target.closest('[data-modal-profile]')) return;
        handleModalRowSelect(e.target.closest('.modal-instansi-row'));
      });
      els.instansiModalList.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('[data-modal-profile]')) return;
        const row = e.target.closest('.modal-instansi-row');
        if (row) {
          e.preventDefault();
          handleModalRowSelect(row);
        }
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.instansiModalBackdrop && !els.instansiModalBackdrop.classList.contains('hidden')) {
        closeInstansiModal();
      }
    });

    els.paginationControls.addEventListener('click', (e) => {
      const btn = e.target.closest('.page-btn');
      if (!btn || btn.disabled) return;
      const target = Number.parseInt(btn.dataset.page, 10);
      if (target > 0 && target !== state.page) {
        state.page = target;
        fetchFormasi();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    els.pingApiBtn.addEventListener('click', async () => {
      if (isReadOnlyMode) {
        showToast('Mode publik read-only aktif — cek koneksi dikunci.', 'warning');
        return;
      }
      showToast('Menguji konektivitas Direct API BKN & Chrome Relay...', 'info');
      try {
        const res = await fetch('/api/ping').then((r) => r.json());
        showToast(res.summary || 'Tes koneksi selesai.', res.directApi?.ok || res.chromeRelay?.ok ? 'success' : 'warning');
      } catch (err) {
        showToast(`Tes koneksi gagal: ${err.message}`, 'error');
      }
    });

    els.syncCacheBtn.addEventListener('click', () => triggerSync('relay-cache'));
    els.syncLiveBtn.addEventListener('click', () => triggerSync('auto'));
    if (S.isStatic && els.exportCsvBtn) {
      els.exportCsvBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          const csv = await window.CASNStaticApi.exportCsv(buildApiParams(false).toString());
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'casnhub-2026-formasi.csv';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        } catch (err) {
          showToast(`Gagal mengekspor CSV: ${err.message}`, 'error');
        }
      });
    }
  }

  async function init() {
    readStateFromUrl();
    setAdvFiltersOpen(false);
    bindEvents();
    syncControlsFromState();
    await Promise.all([loadAuditAndStatus(), loadOptions()]);
    await fetchFormasi();
  }

  init();
})();
