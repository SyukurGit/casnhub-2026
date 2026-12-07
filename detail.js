'use strict';

(() => {
  const S = window.CASNShared;
  const themeBtn = document.getElementById('themeToggleBtn');
  const backBtn = document.getElementById('backBtn');
  const instansiLinkBtn = document.getElementById('instansiLinkBtn');
  const container = document.getElementById('detailContainer');

  S.initTheme(themeBtn);
  backBtn.addEventListener('click', () => {
    if (history.length > 1 && document.referrer.startsWith(location.origin)) {
      history.back();
    } else {
      location.href = S.homeUrl();
    }
  });

  function getIdFromPath() {
    const qId = new URLSearchParams(location.search).get('id');
    if (qId) return qId.trim();
    const m = location.pathname.match(/\/formasi\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function renderDetail(item) {
    document.title = `${item.nama_jabatan} — ${item.instansi} | CASNHub 2026`;
    if (item.instansi_slug) {
      instansiLinkBtn.href = S.instansiDetailUrl(item.instansi_slug);
      instansiLinkBtn.classList.remove('hidden');
    }

    const logoHtml = S.renderAvatar(item.instansi_logo, item.instansi, item.instansi_singkatan, 'detail', item.instansi_slug);
    const docInfo = S.resolveDocInfo(item);
    const docBtn = docInfo.url
      ? `<a class="btn ${item.placement_scope === 'CLUSTER_CODE' ? 'btn-warning' : ''}" href="${S.escapeHtml(docInfo.url)}" target="_blank" rel="noopener noreferrer">${S.ICONS.doc}<span>${S.escapeHtml(docInfo.isPdf ? 'Buka PDF Pengumuman ↗' : item.placement_scope === 'CLUSTER_CODE' ? 'Web & PDF Kluster ↗' : 'Portal / PDF Resmi ↗')}</span></a>`
      : '';

    const isActiveCasn = /casn nasional/i.test(item.nama_event || '');
    const applyBtn = isActiveCasn
      ? `<a class="btn btn-primary" href="https://daftar-sscasn.bkn.go.id/login" target="_blank" rel="noopener noreferrer">Daftar di SSCASN ↗</a>`
      : `<span class="badge badge-neutral">Pendaftaran Event Ini Selesai</span>`;

    const hierarchyParts = String(item.lokasi_formasi || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const hierarchyHtml = hierarchyParts.length
      ? hierarchyParts.map((part) => `<span class="chip">${S.escapeHtml(part)}</span>`).join('<span style="color:var(--text-muted);align-self:center;">→</span>')
      : `<span class="chip">${S.escapeHtml(item.lokasi_formasi || '-')}</span>`;

    const prodiHtml = (item.prodi_list || []).length
      ? item.prodi_list
          .map(
            (p) =>
              `<a class="chip chip-prodi" href="${S.homeUrl(`prodi=${encodeURIComponent(p.prodi_nama)}`)}" title="Cari formasi lain untuk jurusan ini">${S.escapeHtml(p.prodi_nama)}</a>`
          )
          .join('')
      : `<span class="results-sub">${S.escapeHtml(item.nama_pendidikan || 'Tidak dirinci')}</span>`;

    const dealHtml = (item.dealbreakers || []).length
      ? item.dealbreakers
          .map((d) => `<span class="chip ${/str/i.test(d) ? 'chip-str' : 'chip-warn'}">${S.escapeHtml(d)}</span>`)
          .join('')
      : '<span class="chip">Persyaratan Standar</span>';

    const syaratHtml = (item.persyaratan || []).length
      ? `<ol class="syarat-list">
          ${item.persyaratan
            .map((p, idx) => {
              let badge = '';
              if (p.jenis_formasi_id && p.jenis_formasi_nama) {
                badge = `<span class="chip chip-mini chip-str" style="margin-top:6px;display:inline-block;">Wajib bagi formasi ${S.escapeHtml(p.jenis_formasi_nama)}</span>`;
              } else if (Number(p.mandatory) === 1) {
                badge = `<span class="chip chip-mini chip-str" style="margin-top:6px;display:inline-block;">${S.escapeHtml(p.wajib_label || 'WAJIB')}</span>`;
              } else {
                badge = `<span class="chip chip-mini" style="margin-top:6px;display:inline-block;">Opsional / Nilai Tambah</span>`;
              }
              return `
                <li class="syarat-item">
                  <span class="syarat-num">${idx + 1}</span>
                  <div style="flex:1; min-width:0;">
                    <div style="line-height:1.5;">${S.sanitizeSyaratHtml(p.nama)}</div>
                    ${badge}
                  </div>
                </li>
              `;
            })
            .join('')}
        </ol>`
      : '<p class="results-sub">Tidak ada dokumen persyaratan tercatat.</p>';

    const sib = item.optimization_siblings || { otherUnitsCount: 0, otherUnitsKuota: 0, samples: [] };
    const sibHtml =
      sib.otherUnitsCount > 0
        ? `
          <div style="margin-top:12px;">
            <div class="info-item-label" style="margin-bottom:6px;">Peta Optimalisasi (Pasal 40 PermenPANRB 18/2026)</div>
            <p class="results-sub" style="margin:0 0 8px;">
              Jabatan <strong>${S.escapeHtml(item.nama_jabatan)}</strong> di <strong>${S.escapeHtml(item.instansi)}</strong> juga dibuka pada
              <strong>${S.formatNum(sib.otherUnitsCount)} unit/lokasi lain</strong> (${S.formatNum(sib.otherUnitsKuota)} kursi).
              Jika formasi kosong setelah SKD+SKB, peserta berperingkat bisa dialihkan ke unit lain dengan jabatan &amp; prodi sama.
            </p>
            <div class="info-list" style="gap:0;border-top:1px solid var(--border);">
              ${sib.samples
                .map(
                  (s) => `
                    <a href="${S.formasiDetailUrl(s.id)}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid var(--border);font-size:13px;">
                      <span style="min-width:0;max-width:70ch;">${S.escapeHtml(s.lokasi_formasi)} <span class="results-sub">(${S.escapeHtml(s.jenis_formasi)})</span></span>
                      <span class="badge-kuota" style="flex-shrink:0;">${S.formatNum(s.jumlah)} kursi</span>
                    </a>
                  `
                )
                .join('')}
            </div>
          </div>
        `
        : '';

    const clusterDocCallout =
      item.placement_scope === 'CLUSTER_CODE' && docInfo.url
        ? `<div class="callout callout-warning">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
              <div>
                <strong>Lampiran PDF Kode Kluster${docInfo.no ? ` (${S.escapeHtml(docInfo.no)})` : ''}:</strong>
                Cek daftar lengkap Lapas, Kanim, &amp; kota penempatan untuk <em>${S.escapeHtml(item.unit_penempatan || item.lokasi_formasi)}</em> langsung di portal pengumuman instansi:
                <div style="margin-top:4px;font-family:var(--font-mono);font-size:12.5px;">${S.escapeHtml(docInfo.url)}</div>
              </div>
              <a class="btn btn-sm btn-warning" href="${S.escapeHtml(docInfo.url)}" target="_blank" rel="noopener noreferrer">${S.ICONS.doc}<span>Buka Web / PDF Resmi ↗</span></a>
            </div>
          </div>`
        : '';

    const instansiNoteHtml = item.instansi_meta?.catatan_kritis
      ? `<div class="callout callout-info"><strong>Catatan Kritis Instansi (${S.escapeHtml(item.instansi_meta.singkatan || item.instansi)}):</strong> ${S.escapeHtml(item.instansi_meta.catatan_kritis)}</div>`
      : '';

    container.innerHTML = `
      <section class="card detail-hero">
        <div class="detail-hero-row">
          <div class="detail-identity">
            ${logoHtml}
            <div>
              <h1 class="detail-title">${S.escapeHtml(item.nama_jabatan)}</h1>
              <div class="detail-company">${S.escapeHtml(item.instansi)} • ${S.escapeHtml(item.nama_event)}</div>
              <div class="badge-list">
                ${S.renderPlacementBadge(item.placement_scope)}
                <span class="badge badge-neutral">${S.escapeHtml(item.jenis_pengadaan || 'CPNS')} • ${S.escapeHtml(item.jenis_formasi)}</span>
                ${item.jabatan_kode ? `<span class="badge badge-neutral">Kode: ${S.escapeHtml(item.jabatan_kode)}</span>` : ''}
                ${docInfo.no ? `<span class="badge badge-neutral">Ref: ${S.escapeHtml(docInfo.no)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="nav-actions">
            ${docBtn}
            ${applyBtn}
          </div>
        </div>
      </section>

      <section class="metrics-grid-6">
        <div class="card metric-card">
          <div class="stat-label">Kebutuhan / Kuota</div>
          <div class="metric-value">${S.formatNum(item.jumlah)} orang</div>
          <div class="metric-sub">Jenis: ${S.escapeHtml(item.jenis_formasi)}</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Estimasi Gaji</div>
          <div class="metric-value" style="font-size:17px;">${S.escapeHtml(S.formatRp(item.penghasilan_min, item.penghasilan_max))}</div>
          <div class="metric-sub">Sesuai data resmi BKN</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Rentang Usia</div>
          <div class="metric-value">${item.usia_max ? `${item.usia_min} – ${item.usia_max} tahun` : '-'}</div>
          <div class="metric-sub">Saat pendaftaran</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Jenjang Pendidikan</div>
          <div class="metric-value" style="font-size:16px;">${S.escapeHtml(item.group_pendidikan || '-')}</div>
          <div class="metric-sub">${S.formatNum(item.prodi_count)} program studi eligible</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Status STR Nakes</div>
          <div class="metric-value" style="font-size:16px;">${item.is_butuh_str ? `<span style="display:inline-flex;align-items:center;gap:6px;color:var(--danger);">${S.ICONS.alert} Wajib STR</span>` : 'Tidak Wajib STR'}</div>
          <div class="metric-sub">${item.is_butuh_str ? 'SE HK.02.02/F/4023/2026' : 'Non-STR'}</div>
        </div>
        <div class="card metric-card">
          <div class="stat-label">Wilayah Terdeteksi</div>
          <div class="metric-value" style="font-size:16px;">${S.escapeHtml(item.lokasi_provinsi || '-')}</div>
          <div class="metric-sub">${S.escapeHtml(item.lokasi_kabupaten || item.regional_label || 'Lihat analisis penempatan')}</div>
        </div>
      </section>

      <div class="detail-grid">
        <div>
          <section class="card detail-section">
            <h2 class="section-title">Analisis Sistem Penempatan (Kritis)</h2>
            <div style="margin-bottom:10px;">${S.renderPlacementBadge(item.placement_scope)} <strong style="margin-left:6px;">${S.escapeHtml(item.placement_label)}</strong></div>
            <p style="margin:0 0 12px; font-size:13.5px;">${S.escapeHtml(item.placement_note || '-')}</p>
            <div class="info-item-label" style="margin-bottom:6px;">Hierarki Lokasi Penempatan BKN</div>
            <div class="chip-list">${hierarchyHtml}</div>
            <div class="callout callout-warning">
              <strong>Aturan Ikatan Dinas (PermenPANRB No. 18/2026 Pasal 55):</strong> CPNS wajib menandatangani pernyataan bersedia mengabdi &amp; dilarang mengajukan pindah instansi dengan alasan pribadi minimal <strong>5 tahun</strong> sejak diangkat (jika mengajukan pindah sebelumnya dianggap mengundurkan diri). Untuk instansi vertikal pusat, rotasi internal NKRI tetap berlaku.
            </div>
            ${clusterDocCallout}
            ${instansiNoteHtml}
            ${sibHtml}
          </section>
        </div>

        <aside>
          <section class="card detail-section">
            <h2 class="section-title">Filter Kritis / Deal-Breakers</h2>
            <div class="chip-list" style="margin-bottom:14px;">${dealHtml}</div>
            <div class="info-list">
              <div>
                <div class="info-item-label">Instansi</div>
                <div class="info-item-value"><a href="${S.instansiDetailUrl(item.instansi_slug)}" style="color:var(--primary);font-weight:600;">${S.escapeHtml(item.instansi)}</a></div>
              </div>
              <div>
                <div class="info-item-label">Unit Eselon I</div>
                <div class="info-item-value">${S.escapeHtml(item.unit_eselon1 || '-')}</div>
              </div>
              <div>
                <div class="info-item-label">Unit Penempatan</div>
                <div class="info-item-value">${S.escapeHtml(item.unit_penempatan || '-')}</div>
              </div>
              <div>
                <div class="info-item-label">Disabilitas</div>
                <div class="info-item-value">${item.is_disabilitas ? 'Ya / Tersedia akses disabilitas' : 'Formasi non-disabilitas / standar'}</div>
              </div>
              <div>
                <div class="info-item-label">ID Formasi BKN</div>
                <div class="info-item-value" style="font-family:var(--font-mono);font-size:12.5px;word-break:break-all;">${S.escapeHtml(item.id)}</div>
              </div>
              <div>
                <div class="info-item-label">Sinkronisasi Terakhir</div>
                <div class="info-item-value">${S.escapeHtml(S.formatDateTime(item.synced_at))}</div>
              </div>
            </div>
          </section>

          <section class="card detail-section">
            <h2 class="section-title">Kualifikasi Pendidikan (${S.formatNum(item.prodi_count)} jurusan)</h2>
            <p class="results-sub" style="margin:0 0 10px;">Klik salah satu program studi untuk mencari semua formasi lain yang cocok:</p>
            <div class="chip-list">${prodiHtml}</div>
          </section>
        </aside>
      </div>

      <section class="card detail-section">
        <h2 class="section-title">Deskripsi Pekerjaan</h2>
        <div class="prose">
          ${
            item.jobdesc
              ? `<p style="white-space:pre-line; margin:0;">${S.escapeHtml(item.jobdesc)}</p>`
              : `<p style="margin:0;">Deskripsi pekerjaan belum diisi pada data SSCASN untuk formasi ini — periksa ${
                  docInfo.url
                    ? `<a href="${S.escapeHtml(docInfo.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600;text-decoration:underline;">lampiran PDF/web pengumuman resmi instansi ↗</a>`
                    : 'lampiran PDF resmi instansi'
                }${docInfo.no ? ` (No. ${S.escapeHtml(docInfo.no)})` : ''}.</p>`
          }
        </div>
      </section>

      <section class="card detail-section">
        <h2 class="section-title">Persyaratan Administrasi (${(item.persyaratan || []).length} dokumen)</h2>
        ${syaratHtml}
      </section>
    `;
  }

  async function loadDetail() {
    const id = getIdFromPath();
    if (!id) {
      container.innerHTML = '<div class="card detail-section">ID formasi tidak valid.</div>';
      return;
    }
    try {
      const res = await S.apiFetch(`/api/formasi/${encodeURIComponent(id)}`);
      if (!res.success || !res.data) {
        container.innerHTML = `<div class="card detail-section">${S.escapeHtml(res.message || 'Formasi tidak ditemukan.')}</div>`;
        return;
      }
      renderDetail(res.data);
    } catch (err) {
      container.innerHTML = `<div class="card detail-section">Gagal memuat detail: ${S.escapeHtml(err.message)}</div>`;
    }
  }

  loadDetail();
})();
