/**
 * QueueLess – Shared UI Utilities, Theme Manager, QR Generator & Receipt Exporter
 */
(function (window) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function renderStatusBadge(status) {
    const map = {
      Waiting: 'badge-waiting',
      'Almost Your Turn': 'badge-almost',
      'Now Serving': 'badge-serving',
      Completed: 'badge-completed',
      Cancelled: 'badge-cancelled'
    };
    const cls = map[status] || 'badge-neutral';
    return `<span class="badge ${cls}"><span class="badge-dot"></span>${escapeHtml(status)}</span>`;
  }

  /* ========================================================================
     Theme Management (Light / Dark)
     ======================================================================== */
  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    document.querySelectorAll('[data-theme-toggle] i').forEach((icon) => {
      icon.className = resolved === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    });
    document.querySelectorAll('[data-theme-label]').forEach((el) => {
      el.textContent = resolved === 'dark' ? 'Light Mode' : 'Dark Mode';
    });
  }

  function toggleTheme() {
    const settings = window.QLStorage.getSettings();
    const next = settings.theme === 'dark' ? 'light' : 'dark';
    window.QLStorage.saveSettings({ ...settings, theme: next });
    applyTheme(next);
    window.dispatchEvent(new CustomEvent('queueless:themeChanged', { detail: { theme: next } }));
  }

  function initTheme() {
    const settings = window.QLStorage.getSettings();
    applyTheme(settings.theme || 'light');
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', toggleTheme);
    });
  }

  /* ========================================================================
     Navigation & Modals
     ======================================================================== */
  function initNavigation() {
    const mobileBtn = document.getElementById('mobileMenuBtn');
    const mobileDrawer = document.getElementById('mobileNavDrawer');
    if (mobileBtn && mobileDrawer) {
      mobileBtn.addEventListener('click', () => {
        const isOpen = mobileDrawer.classList.toggle('open');
        mobileBtn.setAttribute('aria-expanded', String(isOpen));
      });
    }

    const sidebarToggle = document.getElementById('sidebarToggleBtn');
    const sidebar = document.getElementById('adminSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebarToggle && sidebar && overlay) {
      const closeSidebar = () => {
        sidebar.classList.remove('open');
        overlay.classList.remove('open');
      };
      sidebarToggle.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('open');
      });
      overlay.addEventListener('click', closeSidebar);
    }
  }

  function openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) {
      el.classList.add('open');
      document.body.style.overflow = 'hidden';
    }
  }

  function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) {
      el.classList.remove('open');
      document.body.style.overflow = '';
    }
  }

  function initModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          backdrop.classList.remove('open');
          document.body.style.overflow = '';
        }
      });
    });
  }

  /* ========================================================================
     Pure-JS ISO/IEC 18004 QR Code Generator (Versions 1-5, ECC Level L)
     Generates genuine scannable QR codes completely offline.
     ======================================================================== */
  const QR_VERSIONS = [
    null,
    { size: 21, totalCodewords: 26, dataCodewords: 19, eccCodewords: 7, align: [] },
    { size: 25, totalCodewords: 44, dataCodewords: 34, eccCodewords: 10, align: [6, 18] },
    { size: 29, totalCodewords: 70, dataCodewords: 55, eccCodewords: 15, align: [6, 22] },
    { size: 33, totalCodewords: 100, dataCodewords: 80, eccCodewords: 20, align: [6, 26] },
    { size: 37, totalCodewords: 134, dataCodewords: 108, eccCodewords: 26, align: [6, 30] }
  ];

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeECC(data, eccLen) {
    const gen = rsGeneratorPoly(eccLen);
    const res = new Uint8Array(data.length + eccLen);
    res.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return Array.from(res.slice(data.length));
  }

  function encodeQRMatrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let version = 1;
    while (version <= 5 && bytes.length + 2 > QR_VERSIONS[version].dataCodewords) {
      version++;
    }
    if (version > 5) {
      version = 5;
      bytes.length = QR_VERSIONS[5].dataCodewords - 2;
    }

    const spec = QR_VERSIONS[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    };

    // Byte mode indicator (0100) + 8-bit length
    pushBits(0b0100, 4);
    pushBits(bytes.length, 8);
    bytes.forEach((b) => pushBits(b, 8));

    const maxBits = spec.dataCodewords * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
      dataCodewords.push(byte);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataCodewords.length < spec.dataCodewords) {
      dataCodewords.push(pads[padIdx % 2]);
      padIdx++;
    }

    const ecc = rsComputeECC(dataCodewords, spec.eccCodewords);
    const allCodewords = dataCodewords.concat(ecc);
    const bitStream = [];
    allCodewords.forEach((cw) => {
      for (let i = 7; i >= 0; i--) bitStream.push((cw >> i) & 1);
    });

    const N = spec.size;
    const grid = Array.from({ length: N }, () => new Array(N).fill(null));
    const reserved = Array.from({ length: N }, () => new Array(N).fill(false));

    const setMod = (r, c, val, isFunc = true) => {
      if (r < 0 || c < 0 || r >= N || c >= N) return;
      grid[r][c] = val ? 1 : 0;
      if (isFunc) reserved[r][c] = true;
    };

    const drawFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
          const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const dark =
            inBox &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          setMod(rr, cc, dark, true);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, N - 7);
    drawFinder(N - 7, 0);

    // Timing patterns
    for (let i = 8; i < N - 8; i++) {
      setMod(6, i, i % 2 === 0, true);
      setMod(i, 6, i % 2 === 0, true);
    }

    // Alignment patterns
    if (spec.align.length >= 2) {
      const pos = spec.align;
      for (const r of pos) {
        for (const c of pos) {
          if (reserved[r][c]) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
              setMod(r + dr, c + dc, dark, true);
            }
          }
        }
      }
    }

    // Dark module & reserve format info areas
    setMod(N - 8, 8, 1, true);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        reserved[8][i] = true;
        reserved[i][8] = true;
      }
    }
    for (let i = N - 8; i < N; i++) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }

    // Place data bits (mask pattern 0: (r + c) % 2 === 0)
    let bitIdx = 0;
    let upward = true;
    for (let col = N - 1; col >= 1; col -= 2) {
      if (col === 6) col = 5;
      for (let i = 0; i < N; i++) {
        const row = upward ? N - 1 - i : i;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (!reserved[row][c]) {
            const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            const masked = (row + c) % 2 === 0 ? bit ^ 1 : bit;
            grid[row][c] = masked;
          }
        }
      }
      upward = !upward;
    }

    // Format info for ECC L (01) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x77C4
    const formatBits = 0x77c4;
    const fmt = [];
    for (let i = 14; i >= 0; i--) fmt.push((formatBits >> i) & 1);

    const coords1 = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    const coords2 = [
      [N - 1, 8], [N - 2, 8], [N - 3, 8], [N - 4, 8], [N - 5, 8], [N - 6, 8], [N - 7, 8],
      [8, N - 8], [8, N - 7], [8, N - 6], [8, N - 5], [8, N - 4], [8, N - 3], [8, N - 2], [8, N - 1]
    ];

    for (let i = 0; i < 15; i++) {
      grid[coords1[i][0]][coords1[i][1]] = fmt[i];
      grid[coords2[i][0]][coords2[i][1]] = fmt[i];
    }

    return grid;
  }

  function renderQRCode(canvas, text, pixelSize = 128) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const matrix = encodeQRMatrix(text);
    const count = matrix.length;
    const quiet = 2;
    const scale = Math.max(2, Math.floor(pixelSize / (count + quiet * 2)));
    const actualSize = (count + quiet * 2) * scale;

    canvas.width = actualSize;
    canvas.height = actualSize;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, actualSize, actualSize);
    ctx.fillStyle = '#0F172A';

    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (matrix[r][c] === 1) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
  }

  /* ========================================================================
     Downloadable Digital Token Receipt (High-DPI PNG Export)
     ======================================================================== */
  function downloadTokenReceipt(tokenId) {
    const live = window.QLQueue.getTokenLiveStats(tokenId);
    if (!live || !live.token) {
      if (window.QLNotify) window.QLNotify.showToast('Receipt Error', 'Token details not found.', 'danger');
      return;
    }

    const { token, business, service, peopleAhead, estimatedWait } = live;
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');

    // Background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Card surface
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, 40, 40, 680, 880, 28, true, false);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    roundRect(ctx, 40, 40, 680, 880, 28, false, true);

    // Header gradient banner
    const grad = ctx.createLinearGradient(40, 40, 720, 210);
    grad.addColorStop(0, '#2563EB');
    grad.addColorStop(1, '#7C3AED');
    ctx.fillStyle = grad;
    roundRectTop(ctx, 40, 40, 680, 175, 28);

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '600 18px Inter, Arial, sans-serif';
    ctx.fillText('QUEUELESS DIGITAL TOKEN RECEIPT', 76, 95);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px monospace';
    ctx.fillText(token.tokenNumber, 76, 168);

    ctx.font = '700 20px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(token.status.toUpperCase(), 684, 152);
    ctx.textAlign = 'left';

    // Details
    const rows = [
      ['Customer Name', token.customerName],
      ['Mobile Number', token.customerPhone],
      ['Business', business ? business.name : '—'],
      ['Service', service ? service.name : '—'],
      ['People Ahead', String(peopleAhead)],
      ['Est. Waiting Time', `${estimatedWait} Minutes`],
      ['Booked At', formatDateTime(token.createdAt)]
    ];

    let y = 268;
    rows.forEach(([label, val], idx) => {
      ctx.fillStyle = '#64748B';
      ctx.font = '600 16px Inter, Arial, sans-serif';
      ctx.fillText(label.toUpperCase(), 76, y);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 22px Inter, Arial, sans-serif';
      ctx.fillText(val, 310, y);

      if (idx < rows.length - 1) {
        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(76, y + 20);
        ctx.lineTo(684, y + 20);
        ctx.stroke();
      }
      y += 56;
    });

    // QR section
    const qrCanvas = document.createElement('canvas');
    const qrPayload = `QL|${token.tokenNumber}|${business ? business.name : ''}|${token.customerPhone}`;
    renderQRCode(qrCanvas, qrPayload, 168);

    ctx.fillStyle = '#F1F5F9';
    roundRect(ctx, 76, 665, 608, 195, 16, true, false);
    ctx.drawImage(qrCanvas, 98, 682, 160, 160);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 20px Inter, Arial, sans-serif';
    ctx.fillText('Scan for Quick Verification', 284, 735);
    ctx.fillStyle = '#475569';
    ctx.font = '400 16px Inter, Arial, sans-serif';
    ctx.fillText('Present this digital receipt when your token', 284, 768);
    ctx.fillText('number is called at the service counter.', 284, 792);
    ctx.fillStyle = '#2563EB';
    ctx.font = '600 15px monospace';
    ctx.fillText(`Ref ID: ${token.id}`, 284, 828);

    // Footer
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 14px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Generated by QueueLess – Smart Virtual Queue Management System', 380, 895);

    const link = document.createElement('a');
    link.download = `QueueLess-Token-${token.tokenNumber}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    if (window.QLNotify) {
      window.QLNotify.showToast('Receipt Downloaded', `Saved QueueLess-Token-${token.tokenNumber}.png`, 'success');
    }
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function roundRectTop(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  /* ========================================================================
     Landing Page Live Metrics
     ======================================================================== */
  function initLandingPage() {
    const heroTicket = document.getElementById('landingHeroPreview');
    if (!heroTicket) return;

    const updateLandingPreview = () => {
      const tokens = window.QLStorage.getTokens();
      const businesses = window.QLStorage.getBusinesses();
      const activePreview =
        tokens.find((t) => t.status === 'Waiting' || t.status === 'Almost Your Turn') ||
        tokens.find((t) => t.status === 'Now Serving') ||
        tokens[0];

      const qrEl = document.getElementById('heroPreviewQR');
      if (activePreview) {
        const live = window.QLQueue.getTokenLiveStats(activePreview);
        const setEl = (id, txt) => {
          const el = document.getElementById(id);
          if (el) el.textContent = txt;
        };
        setEl('heroTokenNo', activePreview.tokenNumber);
        setEl('heroCustomer', activePreview.customerName);
        setEl('heroService', live.service ? live.service.name : 'General Consultation');
        setEl('heroBusiness', live.business ? live.business.name : 'CityCare Hospital');
        setEl('heroPeopleAhead', `${live.peopleAhead}`);
        setEl('heroEstWait', `${live.estimatedWait} mins`);
        const statusWrap = document.getElementById('heroStatusBadge');
        if (statusWrap) statusWrap.innerHTML = renderStatusBadge(activePreview.status);
        if (qrEl) renderQRCode(qrEl, `QL|${activePreview.tokenNumber}|DEMO`, 72);
      } else if (qrEl) {
        renderQRCode(qrEl, 'QL|A-025|CityCare', 72);
      }

      const bizCountEl = document.getElementById('statBusinessesCount');
      const tokenCountEl = document.getElementById('statTokensCount');
      if (bizCountEl) bizCountEl.textContent = `${Math.max(businesses.length, 6)}+`;
      if (tokenCountEl) {
        const served = tokens.filter((t) => t.status === 'Completed').length;
        tokenCountEl.textContent = `${1240 + served}+`;
      }
    };

    updateLandingPreview();
    window.QLStorage.onSync(updateLandingPreview);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initNavigation();
    initModals();
    if (window.QLNotify) {
      window.QLNotify.initNotificationBell();
    }
    initLandingPage();
  });

  window.QLApp = {
    escapeHtml,
    formatTime,
    formatDateTime,
    renderStatusBadge,
    applyTheme,
    toggleTheme,
    openModal,
    closeModal,
    renderQRCode,
    downloadTokenReceipt
  };
})(window);
