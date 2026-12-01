'use strict';

window.CASNShared = (() => {
  function svgIcon(paths, size = 15) {
    return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  }

  const ICONS = {
    UNIT_LOCKED: svgIcon('<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>', 14),
    REGIONAL_LOCKED: svgIcon('<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/>', 14),
    CLUSTER_CODE: svgIcon('<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>', 14),
    NATIONAL_POOL: svgIcon('<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>', 14),
    HQ_ONLY: svgIcon('<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>', 14),
    GLOBAL_ROTATION: svgIcon('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>', 14),
    MIXED: svgIcon('<polyline points="16 3 21 3 21 8"/><line x1="4" x2="21" y1="20" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" x2="21" y1="15" y2="21"/><line x1="4" x2="9" y1="4" y2="9"/>', 14),
    alert: svgIcon('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/>', 16),
    info: svgIcon('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>', 14),
    check: svgIcon('<path d="M20 6 9 17l-5-5"/>', 14),
    clock: svgIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', 14),
    moon: svgIcon('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>', 14),
    sun: svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>', 14),
    building: svgIcon('<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>', 14),
    graduation: svgIcon('<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5"/>', 14)
  };

  const PLACEMENT_META = {
    UNIT_LOCKED: {
      label: 'Kunci Kantor / UPT',
      shortLabel: 'Kunci Kantor/UPT',
      explain: 'Kamu memilih langsung satuan kerja/UPT/kampus tujuan saat mendaftar (Kemenag, BGN KPPG, Kementan, Polri, sebagian Kemenhut & KKP).'
    },
    REGIONAL_LOCKED: {
      label: 'Kunci Provinsi / Regional',
      shortLabel: 'Provinsi/Regional',
      explain: 'Kamu memilih Provinsi (BPS, BKKBN) atau Regional Pulau/Wilayah (BPK, Kemenhut Gakkum); kantor kab/kota di dalamnya ditentukan instansi.'
    },
    CLUSTER_CODE: {
      label: 'Kode Kluster Tertutup',
      shortLabel: 'Kode Kluster',
      explain: 'Kemenimipas hanya menampilkan kode numerik tertutup (UPT 1..22, Kanwil 1..7) di SSCASN — wajib cek lampiran PDF instansi.'
    },
    NATIONAL_POOL: {
      label: 'Pool Nasional / Eselon I',
      shortLabel: 'Pool Nasional',
      explain: 'Pelamar hanya memilih Jabatan atau Eselon I (Kemenkeu, MA, Kejagung, BPKP, KemenHAM, Kemenkum Kanwil); kantor fisik se-RI ditentukan Pusat.'
    },
    HQ_ONLY: {
      label: 'Kantor Pusat / Unit Utama',
      shortLabel: 'Kantor Pusat',
      explain: 'Penempatan terpusat di unit utama Jakarta / Jabodetabek (BSSN, Kemenkop, Setjen, BPS Pusat).'
    },
    GLOBAL_ROTATION: {
      label: 'Pusat + Rotasi LN',
      shortLabel: 'Rotasi LN',
      explain: 'Khusus Kemenlu: penempatan bergilir antara Kantor Pusat Jakarta dan Perwakilan RI di luar negeri (KBRI/KJRI/PTRI).'
    }
  };

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeSyaratHtml(raw) {
    const escaped = escapeHtml(String(raw ?? '').replace(/\r\n/g, '\n'));
    return escaped
      .replace(/&lt;(\/?(?:b|strong|i|em|u))&gt;/gi, (_, tag) => `<${tag.toLowerCase()}>`)
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/\n/g, '<br>');
  }

  function safeHttpUrl(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      const parsed = new URL(url.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
    } catch {
      return '';
    }
  }

  function formatNum(n) {
    return Number(n || 0).toLocaleString('id-ID');
  }

  function formatRp(min, max) {
    const a = Number(min || 0);
    const b = Number(max || 0);
    if (!a && !b) return '-';
    const fmt = (v) => `Rp ${v.toLocaleString('id-ID')}`;
    if (a && b && a !== b) return `${fmt(a)} – ${fmt(b)}`;
    return fmt(b || a);
  }

  function formatRpCompact(min, max) {
    const a = Number(min || 0);
    const b = Number(max || 0);
    if (!a && !b) return '-';
    const m = (v) =>
      v >= 1000000 ? `${(v / 1000000).toFixed(1).replace(/\.0$/, '')} jt` : formatNum(v);
    if (a && b && a !== b) return `Rp ${m(a)}–${m(b)}`;
    return `Rp ${m(b || a)}`;
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function getInitials(name) {
    const words = String(name || 'CN')
      .replace(/^(Kementerian|Badan|Kepolisian|Kejaksaan)\s+/i, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return 'CN';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function renderPlacementBadge(scope) {
    const meta = PLACEMENT_META[scope] || { label: scope || '-', shortLabel: scope || '-' };
    const icon = ICONS[scope] || ICONS.UNIT_LOCKED;
    return `<span class="badge badge-${escapeHtml(scope || 'UNIT_LOCKED')}" title="${escapeHtml(meta.label)}">${icon}<span>${escapeHtml(meta.shortLabel)}</span></span>`;
  }

  function applyTheme(btn, theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    localStorage.setItem('casn_theme', resolved);
    if (btn) {
      btn.innerHTML =
        resolved === 'dark'
          ? `${ICONS.sun}<span>Terang</span>`
          : `${ICONS.moon}<span>Gelap</span>`;
    }
  }

  function initTheme(btn) {
    const saved = localStorage.getItem('casn_theme') || 'light';
    applyTheme(btn, saved);
    if (btn) {
      btn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(btn, cur === 'dark' ? 'light' : 'dark');
      });
    }
  }

  const isStatic = Boolean(window.CASNStaticApi && window.CASNStaticApi.isStatic);

  function homeUrl(query = '') {
    const cleanQ = String(query || '').replace(/^\?/, '');
    const base = isStatic ? './' : '/';
    return cleanQ ? `${base}?${cleanQ}` : base;
  }

  function instansiListUrl() {
    return isStatic ? './instansi.html' : '/instansi';
  }

  function instansiDetailUrl(slug) {
    const clean = encodeURIComponent(String(slug || ''));
    return isStatic ? `./instansi-detail.html?slug=${clean}` : `/instansi/${clean}`;
  }

  function formasiDetailUrl(id) {
    const clean = encodeURIComponent(String(id || ''));
    return isStatic ? `./detail.html?id=${clean}` : `/formasi/${clean}`;
  }

  function apiFetch(url, options = {}) {
    if (isStatic) {
      return window.CASNStaticApi.fetchJson(url, options);
    }
    return fetch(url, options).then((r) => r.json());
  }

  return {
    isStatic,
    homeUrl,
    instansiListUrl,
    instansiDetailUrl,
    formasiDetailUrl,
    apiFetch,
    ICONS,
    PLACEMENT_META,
    escapeHtml,
    sanitizeSyaratHtml,
    safeHttpUrl,
    formatNum,
    formatRp,
    formatRpCompact,
    formatDateTime,
    getInitials,
    renderPlacementBadge,
    initTheme
  };
})();
