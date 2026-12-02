/**
 * QueueLess – Live Queue Tracking Controller
 * Auto-syncs with Admin actions in real time across tabs and refreshes.
 */
(function (window, document) {
  'use strict';

  let trackedTokenId = null;

  function init() {
    if (!document.getElementById('trackingSearchForm')) return;

    resolveInitialToken();
    bindEvents();
    renderTrackingView();
    renderQuickChips();

    window.QLStorage.onSync(() => {
      renderTrackingView();
      renderQuickChips();
    });

    // Live polling fallback so any cross-tab update reflects seamlessly
    setInterval(() => {
      renderTrackingView();
      renderQuickChips();
    }, 1500);
  }

  function resolveInitialToken() {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token');
    const tokens = window.QLStorage.getTokens();
    const today = window.QLStorage.getTodayKey();

    if (tokenParam) {
      const found = tokens.find(
        (t) => t.tokenNumber.toUpperCase() === tokenParam.trim().toUpperCase() && t.dateKey === today
      ) || tokens.find((t) => t.id === tokenParam || t.tokenNumber.toUpperCase() === tokenParam.trim().toUpperCase());
      if (found) {
        trackedTokenId = found.id;
        return;
      }
    }

    const session = window.QLStorage.getCustomerSession();
    if (session && session.activeTokenId) {
      const fromSess = tokens.find((t) => t.id === session.activeTokenId);
      if (fromSess) {
        trackedTokenId = fromSess.id;
        return;
      }
    }

    // Default to an active demo token so the live view is immediately informative
    const defaultActive =
      tokens.find((t) => t.dateKey === today && window.QLQueue.WAITING_STATUSES.includes(t.status)) ||
      tokens.find((t) => t.dateKey === today && t.status === 'Now Serving') ||
      tokens[0];
    if (defaultActive) {
      trackedTokenId = defaultActive.id;
    }
  }

  function bindEvents() {
    const form = document.getElementById('trackingSearchForm');
    const input = document.getElementById('trackingQueryInput');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const query = input.value.trim();
      if (!query) {
        window.QLNotify.showToast('Enter Token or Phone', 'Please type a token number (e.g. A-021) or 10-digit mobile number.', 'warning');
        return;
      }

      const tokens = window.QLStorage.getTokens();
      const today = window.QLStorage.getTodayKey();
      const upper = query.toUpperCase();
      const digits = window.QLQueue.normalizePhone(query);

      const match =
        tokens.find((t) => t.dateKey === today && t.tokenNumber.toUpperCase() === upper) ||
        (digits.length >= 10
          ? tokens.find(
              (t) =>
                t.dateKey === today &&
                window.QLQueue.normalizePhone(t.customerPhone) === digits &&
                window.QLQueue.ACTIVE_STATUSES.includes(t.status)
            ) || tokens.find((t) => t.dateKey === today && window.QLQueue.normalizePhone(t.customerPhone) === digits)
          : null) ||
        tokens.find((t) => t.tokenNumber.toUpperCase() === upper);

      if (!match) {
        window.QLNotify.showToast('Token Not Found', `No queue token matched "${query}".`, 'danger');
        return;
      }

      trackedTokenId = match.id;
      renderTrackingView();
      renderQuickChips();
      window.QLNotify.showToast('Tracking Updated', `Now tracking token ${match.tokenNumber}.`, 'success');
    });

    const notifBtn = document.getElementById('trackingNotifBtn');
    if (notifBtn) {
      notifBtn.addEventListener('click', () => window.QLNotify.requestBrowserPermission());
    }
  }

  function renderQuickChips() {
    const wrap = document.getElementById('quickActiveTokens');
    if (!wrap) return;

    const today = window.QLStorage.getTodayKey();
    const active = window.QLStorage
      .getTokens()
      .filter((t) => t.dateKey === today && window.QLQueue.ACTIVE_STATUSES.includes(t.status))
      .slice(0, 8);

    if (!active.length) {
      wrap.innerHTML = `<span style="font-size:0.82rem; color:var(--text-muted);">No active tokens right now.</span>`;
      return;
    }

    wrap.innerHTML = active
      .map(
        (t) => `
      <button type="button"
        class="category-pill ${t.id === trackedTokenId ? 'active' : ''}"
        data-pick-token="${window.QLApp.escapeHtml(t.id)}">
        <span class="mono">${window.QLApp.escapeHtml(t.tokenNumber)}</span>
        <span>• ${window.QLApp.escapeHtml(t.customerName.split(' ')[0])}</span>
      </button>
    `
      )
      .join('');

    wrap.querySelectorAll('[data-pick-token]').forEach((btn) => {
      btn.addEventListener('click', () => {
        trackedTokenId = btn.getAttribute('data-pick-token');
        renderTrackingView();
        renderQuickChips();
      });
    });
  }

  function renderTrackingView() {
    const container = document.getElementById('trackingMainContent');
    if (!container) return;

    const live = trackedTokenId ? window.QLQueue.getTokenLiveStats(trackedTokenId) : null;
    if (!live || !live.token) {
      container.innerHTML = `
        <div class="card empty-state">
          <div class="empty-state-icon"><i class="fa-solid fa-magnifying-glass"></i></div>
          <h3>No Token Selected</h3>
          <p style="max-width:400px; margin:0.4rem auto 1.25rem;">
            Search for a token number above or book a new digital token from the Customer Portal.
          </p>
          <a href="customer.html" class="btn btn-primary">
            <i class="fa-solid fa-ticket"></i> Book a Token
          </a>
        </div>
      `;
      return;
    }

    const { token, business, service, currentServing, waitingQueue, peopleAhead, estimatedWait, avgDuration, progressPercent } = live;
    const isActive = window.QLQueue.ACTIVE_STATUSES.includes(token.status);

    // Evaluate alerts if user has tracking open
    if (isActive && window.QLNotify) {
      window.QLNotify.evaluateQueueNotifications(token, peopleAhead, service ? service.name : '');
    }

    const stepState = (stepIdx) => {
      if (token.status === 'Cancelled') return '';
      if (token.status === 'Completed') return 'done';
      if (token.status === 'Now Serving') return stepIdx < 3 ? 'done' : 'active';
      if (token.status === 'Almost Your Turn') return stepIdx < 2 ? 'done' : stepIdx === 2 ? 'active' : '';
      return stepIdx === 0 ? 'done' : stepIdx === 1 ? 'active' : '';
    };

    container.innerHTML = `
      <div class="tracking-hero-grid">
        <!-- Current Serving Spotlight -->
        <div class="now-serving-spotlight">
          <div>
            <div class="live-pulse-pill">LIVE COUNTER STATUS</div>
            <div style="margin-top:1.15rem; font-size:0.9rem; opacity:0.9;">
              ${window.QLApp.escapeHtml(business ? business.name : 'Service Center')} — ${window.QLApp.escapeHtml(service ? service.name : '')}
            </div>
            <div class="spotlight-token">${currentServing ? window.QLApp.escapeHtml(currentServing.tokenNumber) : 'Ready'}</div>
            <div style="font-size:0.95rem; opacity:0.92;">
              ${
                currentServing
                  ? `Currently serving: <strong>${window.QLApp.escapeHtml(currentServing.customerName)}</strong>`
                  : 'Waiting for admin to call the next token'
              }
            </div>
          </div>
          <div style="margin-top:1.5rem; padding-top:1rem; border-top:1px solid rgba(255,255,255,0.2); display:flex; justify-content:space-between; font-size:0.85rem;">
            <span>Active Waiting: <strong>${waitingQueue.length}</strong></span>
            <span>Avg Service Time: <strong>${avgDuration} mins</strong></span>
          </div>
        </div>

        <!-- Your Token Card -->
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:1rem; margin-bottom:1rem;">
            <div>
              <span style="font-size:0.78rem; text-transform:uppercase; letter-spacing:0.06em; color:var(--text-muted); font-weight:700;">Your Token Number</span>
              <div class="mono" style="font-size:2.4rem; font-weight:800; line-height:1.1; color:var(--primary);">${window.QLApp.escapeHtml(token.tokenNumber)}</div>
              <div style="font-size:0.9rem; color:var(--text-secondary); margin-top:0.2rem;">
                ${window.QLApp.escapeHtml(token.customerName)} • ${window.QLApp.escapeHtml(token.customerPhone)}
              </div>
            </div>
            ${window.QLApp.renderStatusBadge(token.status)}
          </div>

          <div class="hero-preview-metrics">
            <div class="mini-metric">
              <div class="mini-metric-label">People Ahead</div>
              <div class="mini-metric-val">${isActive ? peopleAhead : '0'}</div>
            </div>
            <div class="mini-metric">
              <div class="mini-metric-label">Est. Waiting Time</div>
              <div class="mini-metric-val">${token.status === 'Now Serving' ? 'Now!' : isActive ? `${estimatedWait} mins` : '—'}</div>
            </div>
          </div>

          <div class="progress-wrap">
            <div class="progress-header">
              <span>Queue Progress</span>
              <span>${progressPercent}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${progressPercent}%;"></div>
            </div>
          </div>

          <div class="milestone-steps">
            <div class="milestone-step ${stepState(0)}"><i class="fa-solid fa-ticket"></i> Booked</div>
            <div class="milestone-step ${stepState(1)}"><i class="fa-solid fa-clock"></i> Waiting</div>
            <div class="milestone-step ${stepState(2)}"><i class="fa-solid fa-bolt"></i> Almost Turn</div>
            <div class="milestone-step ${stepState(3)}"><i class="fa-solid fa-bell-concierge"></i> ${token.status === 'Completed' ? 'Completed' : 'Serving'}</div>
          </div>
        </div>
      </div>

      <div class="customer-layout" style="grid-template-columns: 1.15fr 0.85fr; padding-bottom:0;">
        <!-- Live Lineup -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Live Queue Lineup</h2>
              <p class="card-subtitle">Auto-updates in real time as the admin calls tokens</p>
            </div>
            <span class="badge badge-neutral"><i class="fa-solid fa-rotate"></i> Live Sync</span>
          </div>
          <div id="liveLineupList" style="display:flex; flex-direction:column; gap:0.65rem;">
            ${renderLineupHtml(currentServing, waitingQueue, token.id)}
          </div>
        </div>

        <!-- QR & Actions -->
        <div class="card">
          <h2 class="card-title" style="margin-bottom:0.85rem;">Digital Ticket & Actions</h2>
          <div class="ticket-qr-box" style="margin-top:0;">
            <div class="qr-canvas-wrap">
              <canvas id="trackingQrCanvas"></canvas>
            </div>
            <div>
              <div style="font-weight:700;">Token ${window.QLApp.escapeHtml(token.tokenNumber)}</div>
              <div style="font-size:0.82rem; color:var(--text-secondary); margin-top:0.2rem;">
                Booked at ${window.QLApp.formatTime(token.createdAt)}
              </div>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:0.65rem;">
            <button type="button" id="trackDownloadReceiptBtn" class="btn btn-secondary">
              <i class="fa-solid fa-download"></i> Download Token Receipt (PNG)
            </button>
            ${
              isActive
                ? `<button type="button" id="trackCancelTokenBtn" class="btn btn-danger-outline">
                    <i class="fa-solid fa-ban"></i> Cancel My Token
                   </button>`
                : `<a href="customer.html" class="btn btn-primary">
                    <i class="fa-solid fa-plus"></i> Book Another Token
                   </a>`
            }
          </div>
        </div>
      </div>
    `;

    const qrCanvas = document.getElementById('trackingQrCanvas');
    window.QLApp.renderQRCode(
      qrCanvas,
      `QL|${token.tokenNumber}|${business ? business.name : ''}|${token.customerPhone}`,
      110
    );

    const dlBtn = document.getElementById('trackDownloadReceiptBtn');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => window.QLApp.downloadTokenReceipt(token.id));
    }

    const cancelBtn = document.getElementById('trackCancelTokenBtn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (confirm(`Cancel token ${token.tokenNumber}? This cannot be undone.`)) {
          window.QLQueue.cancelToken(token.id, 'customer');
          renderTrackingView();
          renderQuickChips();
        }
      });
    }
  }

  function renderLineupHtml(currentServing, waitingQueue, trackedId) {
    const items = [];
    if (currentServing) {
      items.push({ token: currentServing, posLabel: 'Serving Now' });
    }
    waitingQueue.forEach((t, idx) => {
      items.push({ token: t, posLabel: `#${idx + 1} in line` });
    });

    if (!items.length) {
      return `<div class="empty-state" style="padding:1.5rem;"><p>No active customers currently in this service queue.</p></div>`;
    }

    return items
      .map(({ token, posLabel }) => {
        const isMe = token.id === trackedId;
        return `
          <div class="service-list-item" style="${isMe ? 'border-color:var(--primary); background:var(--primary-light);' : ''}">
            <div style="display:flex; align-items:center; gap:0.75rem;">
              <strong class="mono" style="font-size:1rem;">${window.QLApp.escapeHtml(token.tokenNumber)}</strong>
              <div>
                <div style="font-weight:600; font-size:0.9rem;">
                  ${window.QLApp.escapeHtml(token.customerName)}
                  ${isMe ? '<span class="badge badge-neutral" style="margin-left:0.35rem;">You</span>' : ''}
                </div>
                <div class="service-meta">${posLabel} • Booked ${window.QLApp.formatTime(token.createdAt)}</div>
              </div>
            </div>
            ${window.QLApp.renderStatusBadge(token.status)}
          </div>
        `;
      })
      .join('');
  }

  document.addEventListener('DOMContentLoaded', init);
})(window, document);
