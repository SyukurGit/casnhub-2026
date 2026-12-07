'use strict';

(() => {
  const S = window.CASNShared;
  let allItems = [];

  const els = {
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    auditTitle: document.getElementById('auditTitle'),
    auditMeta: document.getElementById('auditMeta'),
    auditProgressFill: document.getElementById('auditProgressFill'),
    auditPending: document.getElementById('auditPending'),
    searchInput: document.getElementById('searchInput'),
    statusFilter: document.getElementById('statusFilter'),
    kategoriFilter: document.getElementById('kategoriFilter'),
    scopeFilter: document.getElementById('scopeFilter'),
    resultsSummary: document.getElementById('resultsSummary'),
    instansiGrid: document.getElementById('instansiGrid'),
    emptyState: document.getElementById('emptyState'),
    resetInstansiFilterBtn: document.getElementById('resetInstansiFilterBtn')
  };

  S.initTheme(els.themeToggleBtn);

  function statusBadge(item) {
    if (item.sync_status === 'match') {
      return `<span class="badge badge-status-match">${S.ICONS.check} Cocok Target (${S.formatNum(item.kuota_live)})</span>`;
    }
    if (item.sync_status === 'partial') {
      const sign = item.diff_from_target > 0 ? '+' : '';
      return `<span class="badge badge-status-partial">${S.ICONS.alert} Parsial (${sign}${S.formatNum(item.diff_from_target)})</span>`;
    }
    if (item.sync_status === 'live') {
      return `<span class="badge badge-status-live">${S.ICONS.info} Live (${S.formatNum(item.kuota_live)})</span>`;
    }
    return `<span class="badge badge-status-pending">${S.ICONS.clock} Belum Tayang</span>`;
  }

  function render() {
    const q = els.searchInput.value.trim().toLowerCase();
    const status = els.statusFilter.value;
    const kat = els.kategoriFilter.value;
    const scope = els.scopeFilter.value;

    const filtered = allItems.filter((item) => {
      if (status === 'live' && item.kuota_live <= 0) return false;
      if (status === 'pending' && item.kuota_live > 0) return false;
      if (kat && item.kategori !== kat) return false;
      if (scope && item.default_placement_scope !== scope) return false;
      if (q) {
        const hay = `${item.nama_display} ${item.singkatan} ${item.klaster_prioritas} ${item.placement_summary} ${item.catatan_kritis}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    els.resultsSummary.textContent = `Menampilkan ${filtered.length} dari ${allItems.length} instansi`;

    if (!filtered.length) {
      els.instansiGrid.innerHTML = '';
      els.emptyState.classList.remove('hidden');
      return;
    }
    els.emptyState.classList.add('hidden');

    els.instansiGrid.innerHTML = filtered
      .map((item) => {
        const logoHtml = S.renderAvatar(item.logo_url, item.nama_display, item.singkatan, 'table', item.slug);

        const targetStr =
          item.kuota_target_resmi != null
            ? `Target: ${S.formatNum(item.kuota_target_resmi)}`
            : 'Target PDF: Menunggu';

        const scopeBadge =
          item.default_placement_scope === 'MIXED'
            ? `<span class="badge badge-neutral">${S.ICONS.MIXED} Campuran UPT / Pool</span>`
            : S.renderPlacementBadge(item.default_placement_scope);

        const gajiStr = item.max_gaji > 0 ? S.formatRpCompact(item.min_gaji, item.max_gaji) : '-';
        const docPill = S.renderDocPill(item, true);

        return `
          <article class="org-card ${item.default_placement_scope === 'CLUSTER_CODE' ? 'org-card-cluster' : ''}">
            <a class="org-card-link" href="${S.instansiDetailUrl(item.slug)}">
              <div class="org-card-head">
                ${logoHtml}
                <div style="min-width:0; flex:1;">
                  <div class="badge-list">${statusBadge(item)} ${scopeBadge}</div>
                  <h3 class="org-card-title">${S.escapeHtml(item.nama_display)}${item.singkatan ? ` (${S.escapeHtml(item.singkatan)})` : ''}</h3>
                  <div class="results-sub">${S.escapeHtml(item.klaster_prioritas)}</div>
                </div>
              </div>
              <p class="org-card-desc" style="margin:10px 0 0;">${S.escapeHtml(item.placement_summary)}</p>
            </a>
            <div class="org-card-footer">
              <div>
                <strong>${S.formatNum(item.kuota_live)} kursi</strong>
                <span class="results-sub">(${S.escapeHtml(targetStr)})</span>
                <div class="results-sub">${item.rows ? `${S.formatNum(item.rows)} baris · ${S.escapeHtml(gajiStr)}` : 'Menunggu API'}</div>
              </div>
              <div class="org-card-actions">
                ${docPill}
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function init() {
    try {
      const res = await S.apiFetch('/api/instansi');
      if (!res.success) return;
      allItems = res.instansi || [];
      const rec = res.reconciliation;
      if (rec) {
        els.auditTitle.textContent = `Rekonsiliasi Kuota Nasional 2026: ${S.formatNum(rec.totalLiveRegistry)} / ${S.formatNum(rec.nationalTargetQuota)} kursi (${rec.percentSynced}%)`;
        els.auditMeta.textContent = `${rec.liveInstansiCount}/${rec.totalRegistryCount} Instansi Live • Selisih ${S.formatNum(rec.gapToTarget)} kursi`;
        els.auditProgressFill.style.width = `${Math.min(100, rec.percentSynced)}%`;
        if (rec.pendingInstansi?.length) {
          els.auditPending.innerHTML =
            `<span><strong>${rec.pendingInstansi.length} Instansi Belum Tayang:</strong></span> ` +
            rec.pendingInstansi
              .map((p) => `<a href="${S.instansiDetailUrl(p.slug)}" class="chip chip-mini">${S.escapeHtml(p.singkatan || p.nama_display)}</a>`)
              .join('');
          els.auditPending.classList.remove('hidden');
        }
      }
      render();
    } catch {
      els.resultsSummary.textContent = 'Gagal memuat audit instansi.';
    }
  }

  els.searchInput.addEventListener('input', render);
  els.statusFilter.addEventListener('change', render);
  els.kategoriFilter.addEventListener('change', render);
  els.scopeFilter.addEventListener('change', render);
  if (els.resetInstansiFilterBtn) {
    els.resetInstansiFilterBtn.addEventListener('click', () => {
      els.searchInput.value = '';
      els.statusFilter.value = '';
      els.kategoriFilter.value = '';
      els.scopeFilter.value = '';
      render();
    });
  }

  init();
})();
