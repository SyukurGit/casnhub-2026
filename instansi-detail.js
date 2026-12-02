'use strict';

(() => {
  const S = window.CASNShared;
  const themeBtn = document.getElementById('themeToggleBtn');
  const filterFormasiBtn = document.getElementById('filterFormasiBtn');
  const container = document.getElementById('detailContainer');

  S.initTheme(themeBtn);

  function getSlug() {
    const qSlug = new URLSearchParams(location.search).get('slug');
    if (qSlug) return qSlug.trim();
    const m = location.pathname.match(/\/instansi\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function renderBars(rows, total, labelKey, subFormatter) {
    if (!rows || !rows.length) return '<p class="results-sub">Belum ada data live untuk rincian ini.</p>';
    const denom = Math.max(1, total);
    return rows
      .map((r) => {
        const pct = Math.round((Number(r.kuota || 0) / denom) * 1000) / 10;
        const label = r[labelKey] || '-';
        return `
          <div class="bar-row">
            <div style="min-width:0;font-weight:600;">${S.escapeHtml(label)}${subFormatter ? `<div class="results-sub">${subFormatter(r)}</div>` : ''}</div>
            <div class="progress-track" style="margin:0;"><div class="progress-fill" style="width:${Math.min(100, pct)}%"></div></div>
            <div class="num-cell" style="font-size:12.5px;">${S.formatNum(r.kuota)} (${pct}%)</div>
          </div>
        `;
      })
      .join('');
  }

  function render(data) {
    const ins = data.instansi;
    document.title = `${ins.nama_display} — Audit CASN 2026`;

    if (ins.rows > 0) {
      filterFormasiBtn.href = S.homeUrl(`instansi=${encodeURIComponent(ins.slug)}`);
      filterFormasiBtn.classList.remove('hidden');
    }

    const logoHtml = S.renderAvatar(ins.logo_url, ins.nama_display, ins.singkatan, 'detail', ins.slug);
    const docInfo = S.resolveDocInfo(ins);
    const portalSafe = docInfo.portalUrl;
    const pengumumanBtn =
      docInfo.url && docInfo.url !== portalSafe
        ? `<a class="btn btn-primary" href="${S.escapeHtml(docInfo.url)}" target="_blank" rel="noopener noreferrer">${S.ICONS.doc}<span>${S.escapeHtml(docInfo.isPdf ? 'Unduh PDF Pengumuman ↗' : 'Pengumuman Resmi ↗')}</span></a>`
        : '';
    const portalBtn = portalSafe
      ? `<a class="btn ${ins.default_placement_scope === 'CLUSTER_CODE' ? 'btn-warning' : ''}" href="${S.escapeHtml(portalSafe)}" target="_blank" rel="noopener noreferrer">${S.ICONS.doc}<span>${ins.default_placement_scope === 'CLUSTER_CODE' ? 'Web & PDF Kluster ↗' : 'Portal Instansi ↗'}</span></a>`
      : '';

    const targetStr =
      ins.kuota_target_resmi != null ? S.formatNum(ins.kuota_target_resmi) : 'Menunggu PDF';

    const jabRows = (data.jabatanTop || [])
      .map(
        (j) => `
          <tr>
            <td><a href="${S.homeUrl(`instansi=${encodeURIComponent(ins.slug)}&q=${encodeURIComponent(j.nama_jabatan)}`)}" style="font-weight:600;color:var(--primary);">${S.escapeHtml(j.nama_jabatan)}</a></td>
            <td class="num-cell">${S.formatNum(j.rows)}</td>
            <td class="num-cell"><span class="badge-kuota">${S.formatNum(j.kuota)}</span></td>
            <td class="num-cell" style="font-size:12.5px;">${S.escapeHtml(S.formatRpCompact(j.min_gaji, j.max_gaji))}</td>
          </tr>
        `
      )
      .join('');

    container.innerHTML = `
      <section class="card detail-hero">
        <div class="detail-hero-row">
          <div class="detail-identity">
            ${logoHtml}
            <div>
              <h1 class="detail-title">${S.escapeHtml(ins.nama_display)}${ins.singkatan ? ` (${S.escapeHtml(ins.singkatan)})` : ''}</h1>
              <div class="detail-company">${S.escapeHtml(ins.kategori === 'lembaga' ? 'Lembaga Negara' : 'Kementerian')} • ${S.escapeHtml(ins.klaster_prioritas)}</div>
              <div class="badge-list">
                ${ins.default_placement_scope === 'MIXED' ? `<span class="badge badge-neutral">${S.ICONS.MIXED} Campuran UPT / Pool</span>` : S.renderPlacementBadge(ins.default_placement_scope)}
                ${ins.rows > 0 ? `<span class="badge badge-status-match">${S.ICONS.check} Live di SSCASN</span>` : `<span class="badge badge-status-pending">${S.ICONS.clock} Belum Tayang di API BKN</span>`}
              </div>
            </div>
          </div>
          <div class="nav-actions">
            ${pengumumanBtn}
            ${portalBtn}
          </div>
        </div>
      </section>

      <section class="metrics-grid">
        <div class="card metric-card">
          <div class="stat-label">Kuota Live / Target</div>
          <div class="metric-value">${S.formatNum(ins.kuota_live)} / ${S.escapeHtml(targetStr)}</div>
          <div class="metric-sub">${S.formatNum(ins.rows)} baris formasi unik</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Variasi Jabatan &amp; Lokasi</div>
          <div class="metric-value">${S.formatNum(ins.unique_jabatan)} / ${S.formatNum(ins.unique_lokasi)}</div>
          <div class="metric-sub">Jabatan unik / Lokasi unik BKN</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Rentang Gaji</div>
          <div class="metric-value" style="font-size:17px;">${S.escapeHtml(S.formatRpCompact(ins.min_gaji, ins.max_gaji))}</div>
          <div class="metric-sub">Estimasi penghasilan SSCASN</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">STR &amp; Disabilitas</div>
          <div class="metric-value" style="font-size:17px;">${S.formatNum(ins.str_rows)} STR • ${S.formatNum(ins.disabilitas_kuota)} Disab.</div>
          <div class="metric-sub">Baris wajib STR / Kursi disabilitas</div>
        </div>
      </section>

      <section class="card detail-section">
        <h2 class="section-title">Analisis Sistem Penempatan &amp; Catatan Kritis</h2>
        <p style="margin:0 0 10px; font-size:13.5px;"><strong>Mekanisme Penempatan:</strong> ${S.escapeHtml(ins.placement_summary || '-')}</p>
        ${
          docInfo.url
            ? `<div class="callout ${ins.default_placement_scope === 'CLUSTER_CODE' ? 'callout-warning' : 'callout-info'}" style="margin-bottom:10px;">
                <strong>Portal / Pengumuman PDF Resmi${docInfo.no ? ` (${S.escapeHtml(docInfo.no)})` : ''}:</strong>
                <a href="${S.escapeHtml(docInfo.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600;text-decoration:underline;word-break:break-all;">${S.escapeHtml(docInfo.url)} ↗</a>
              </div>`
            : ''
        }
        ${ins.catatan_kritis ? `<div class="callout callout-info"><strong>Catatan Kritis:</strong> ${S.escapeHtml(ins.catatan_kritis)}</div>` : ''}
      </section>

      <div class="detail-grid">
        <section class="card detail-section">
          <h2 class="section-title">Top Jabatan &amp; Kuota (${(data.jabatanTop || []).length})</h2>
          ${
            jabRows
              ? `<div class="table-wrap"><table class="vacancy-table compact-top-table"><thead><tr><th>Jabatan (Klik untuk cari)</th><th>Unit/Baris</th><th>Kuota</th><th>Gaji</th></tr></thead><tbody>${jabRows}</tbody></table></div>`
              : '<p class="results-sub">Instansi ini belum menayangkan rincian formasi di API SSCASN per snapshot terakhir.</p>'
          }
        </section>

        <div>
          <section class="card detail-section">
            <h2 class="section-title">Sebaran Model Penempatan</h2>
            ${renderBars(data.placementBreakdown, ins.kuota_live, 'placement_label')}
          </section>

          <section class="card detail-section">
            <h2 class="section-title">Sebaran Jenjang &amp; Jenis</h2>
            ${renderBars(data.groupPendBreakdown, ins.kuota_live, 'group_pendidikan')}
            <div style="margin-top:12px;border-top:1px solid var(--border);padding-top:12px;">
              ${renderBars(data.jenisBreakdown, ins.kuota_live, 'jenis_formasi')}
            </div>
          </section>

          <section class="card detail-section">
            <h2 class="section-title">Sebaran Wilayah / Provinsi (Top 45)</h2>
            ${renderBars(data.provinceBreakdown, ins.kuota_live, 'lokasi_provinsi')}
          </section>
        </div>
      </div>
    `;
  }

  async function init() {
    const slug = getSlug();
    try {
      const res = await S.apiFetch(`/api/instansi/${encodeURIComponent(slug)}`);
      if (!res.success || !res.instansi) {
        container.innerHTML = `<div class="card detail-section">${S.escapeHtml(res.message || 'Instansi tidak ditemukan.')}</div>`;
        return;
      }
      render(res);
    } catch (err) {
      container.innerHTML = `<div class="card detail-section">Gagal memuat: ${S.escapeHtml(err.message)}</div>`;
    }
  }

  init();
})();
