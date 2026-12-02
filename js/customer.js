/**
 * QueueLess – Customer Dashboard Controller
 * Manages customer registration, category/business/service selection,
 * token booking, digital ticket rendering, QR code, and cancellation.
 */
(function (window, document) {
  'use strict';

  let selectedCategory = 'All';
  let selectedBusinessId = '';
  let selectedServiceId = '';
  let displayedTokenId = null;
  let pendingCancelTokenId = null;

  function init() {
    if (!document.getElementById('customerBookingForm')) return;

    const params = new URLSearchParams(window.location.search);
    const catParam = params.get('category');
    if (catParam) {
      selectedCategory = catParam;
    }

    restoreCustomerSession();
    bindEvents();
    renderNotificationBanner();
    renderAll();

    window.QLStorage.onSync(() => {
      renderBusinesses();
      renderServices();
      renderActiveTicket();
      renderCustomerHistory();
    });

    // Periodic refresh so live wait estimates & status stay fresh
    setInterval(() => {
      renderActiveTicket();
      renderCustomerHistory();
    }, 2500);
  }

  function restoreCustomerSession() {
    const session = window.QLStorage.getCustomerSession();
    if (session) {
      const nameInput = document.getElementById('custName');
      const phoneInput = document.getElementById('custPhone');
      if (nameInput && session.name) nameInput.value = session.name;
      if (phoneInput && session.phone) phoneInput.value = session.phone;
      if (session.activeTokenId) {
        displayedTokenId = session.activeTokenId;
      }
    }
  }

  function bindEvents() {
    const form = document.getElementById('customerBookingForm');
    form.addEventListener('submit', handleTokenSubmit);

    const bizSelect = document.getElementById('businessSelect');
    bizSelect.addEventListener('change', (e) => {
      selectedBusinessId = e.target.value;
      selectedServiceId = '';
      renderServices();
    });

    const nameInput = document.getElementById('custName');
    const phoneInput = document.getElementById('custPhone');

    nameInput.addEventListener('input', () => clearFieldError('custName', 'custNameError'));
    phoneInput.addEventListener('input', () => {
      clearFieldError('custPhone', 'custPhoneError');
      const digits = window.QLQueue.normalizePhone(phoneInput.value);
      if (digits.length >= 10) {
        saveDraftProfile();
        renderCustomerHistory();
      }
    });

    const fillDemoBtn = document.getElementById('fillDemoCustomerBtn');
    if (fillDemoBtn) {
      fillDemoBtn.addEventListener('click', () => {
        nameInput.value = 'Rahul Sharma';
        phoneInput.value = '9876543210';
        clearFieldError('custName', 'custNameError');
        clearFieldError('custPhone', 'custPhoneError');
        saveDraftProfile();
        renderCustomerHistory();
        window.QLNotify.showToast('Demo Customer Filled', 'Rahul Sharma (9876543210) is ready to book.', 'info');
      });
    }

    const findExistingBtn = document.getElementById('findMyTokenBtn');
    if (findExistingBtn) {
      findExistingBtn.addEventListener('click', () => {
        const digits = window.QLQueue.normalizePhone(phoneInput.value);
        if (digits.length < 10) {
          setFieldError('custPhone', 'custPhoneError', 'Enter your 10-digit mobile number to look up your active token.');
          return;
        }
        saveDraftProfile();
        const match = findLatestTokenForPhone(digits);
        if (match) {
          displayedTokenId = match.id;
          renderActiveTicket();
          renderCustomerHistory();
          window.QLNotify.showToast('Token Found', `Loaded token ${match.tokenNumber}.`, 'success');
        } else {
          window.QLNotify.showToast('No Tokens Found', 'No tokens found for this mobile number today.', 'warning');
        }
      });
    }

    const enableNotifBtn = document.getElementById('enableNotifBannerBtn');
    if (enableNotifBtn) {
      enableNotifBtn.addEventListener('click', async () => {
        await window.QLNotify.requestBrowserPermission();
        renderNotificationBanner();
      });
    }

    const confirmCancelBtn = document.getElementById('confirmCancelTokenBtn');
    if (confirmCancelBtn) {
      confirmCancelBtn.addEventListener('click', () => {
        if (!pendingCancelTokenId) return;
        const res = window.QLQueue.cancelToken(pendingCancelTokenId, 'customer');
        window.QLApp.closeModal('cancelConfirmModal');
        if (res.success) {
          renderActiveTicket();
          renderServices();
          renderCustomerHistory();
        } else {
          window.QLNotify.showToast('Cancel Failed', res.error, 'danger');
        }
        pendingCancelTokenId = null;
      });
    }
  }

  function saveDraftProfile() {
    const name = document.getElementById('custName').value.trim();
    const phone = document.getElementById('custPhone').value.trim();
    const prev = window.QLStorage.getCustomerSession() || {};
    window.QLStorage.saveCustomerSession({
      ...prev,
      name,
      phone,
      activeTokenId: displayedTokenId || prev.activeTokenId || null,
      savedAt: new Date().toISOString()
    });
  }

  function setFieldError(inputId, errId, message) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) input.classList.add('is-invalid');
    if (err) err.textContent = message;
  }

  function clearFieldError(inputId, errId) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) input.classList.remove('is-invalid');
    if (err) err.textContent = '';
  }

  function renderNotificationBanner() {
    const banner = document.getElementById('notifPermissionBanner');
    if (!banner) return;
    const perm = window.QLNotify.getPermissionState();
    banner.classList.toggle('hidden', perm === 'granted' || perm === 'unsupported');
  }

  function renderAll() {
    renderCategoryPills();
    renderBusinesses();
    renderServices();
    renderActiveTicket();
    renderCustomerHistory();
  }

  function renderCategoryPills() {
    const container = document.getElementById('categoryPills');
    if (!container) return;

    const allCats = [{ id: 'All', label: 'All Categories', icon: 'fa-layer-group' }, ...window.QLStorage.CATEGORIES];
    container.innerHTML = allCats
      .map(
        (cat) => `
      <button type="button"
        class="category-pill ${selectedCategory === cat.id ? 'active' : ''}"
        data-cat="${window.QLApp.escapeHtml(cat.id)}">
        <i class="fa-solid ${cat.icon}"></i>
        <span>${window.QLApp.escapeHtml(cat.label)}</span>
      </button>
    `
      )
      .join('');

    container.querySelectorAll('.category-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCategory = btn.getAttribute('data-cat');
        selectedBusinessId = '';
        selectedServiceId = '';
        renderCategoryPills();
        renderBusinesses();
        renderServices();
      });
    });
  }

  function renderBusinesses() {
    const bizSelect = document.getElementById('businessSelect');
    const bizInfo = document.getElementById('businessMetaBox');
    if (!bizSelect) return;

    const businesses = window.QLStorage
      .getBusinesses()
      .filter((b) => b.active && (selectedCategory === 'All' || b.category === selectedCategory));

    if (!businesses.length) {
      bizSelect.innerHTML = `<option value="">No active businesses in this category</option>`;
      selectedBusinessId = '';
      if (bizInfo) bizInfo.innerHTML = '';
      return;
    }

    if (!businesses.some((b) => b.id === selectedBusinessId)) {
      selectedBusinessId = businesses[0].id;
    }

    bizSelect.innerHTML = businesses
      .map(
        (b) =>
          `<option value="${window.QLApp.escapeHtml(b.id)}" ${b.id === selectedBusinessId ? 'selected' : ''}>
            ${window.QLApp.escapeHtml(b.name)} (${window.QLApp.escapeHtml(b.category)})
          </option>`
      )
      .join('');

    const activeBiz = businesses.find((b) => b.id === selectedBusinessId);
    if (bizInfo && activeBiz) {
      const activeCount = window.QLQueue.getBusinessActiveCount(activeBiz.id);
      const isOpen = window.QLQueue.isBusinessWithinHours(activeBiz);
      bizInfo.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem; align-items:center; justify-content:space-between; font-size:0.83rem; color:var(--text-secondary); background:var(--bg-muted); padding:0.7rem 0.9rem; border-radius:var(--radius-sm);">
          <span><i class="fa-regular fa-clock"></i> Hours: <strong>${activeBiz.openTime} – ${activeBiz.closeTime}</strong></span>
          <span><i class="fa-solid fa-users"></i> Queue Load: <strong>${activeCount} / ${activeBiz.maxCapacity}</strong></span>
          <span class="badge ${isOpen ? 'badge-completed' : 'badge-almost'}">${isOpen ? 'Open Now' : 'After Hours'}</span>
        </div>
      `;
    }
  }

  function renderServices() {
    const grid = document.getElementById('servicesGrid');
    const errEl = document.getElementById('serviceSelectError');
    if (!grid) return;

    if (!selectedBusinessId) {
      grid.innerHTML = `<div class="empty-state" style="padding:1.5rem; grid-column:1/-1;"><p>Select a business to view available services.</p></div>`;
      return;
    }

    const services = window.QLQueue.getServicesForBusiness(selectedBusinessId, false);
    if (!services.length) {
      grid.innerHTML = `<div class="empty-state" style="padding:1.5rem; grid-column:1/-1;"><p>No services configured for this business yet.</p></div>`;
      return;
    }

    if (!services.some((s) => s.id === selectedServiceId && s.active)) {
      const firstActive = services.find((s) => s.active);
      selectedServiceId = firstActive ? firstActive.id : '';
    }

    grid.innerHTML = services
      .map((srv) => {
        const waitingCount = window.QLQueue.getServiceWaitingCount(srv.id);
        const activeCount = window.QLQueue.getServiceActiveCount(srv.id);
        const full = activeCount >= Number(srv.maxCapacity);
        const disabled = !srv.active || full;
        const estNextWait = activeCount * Number(srv.avgDuration);
        const isSelected = selectedServiceId === srv.id && !disabled;

        return `
          <button type="button"
            class="service-option-card ${isSelected ? 'selected' : ''} ${disabled ? 'disabled' : ''}"
            data-srv-id="${window.QLApp.escapeHtml(srv.id)}"
            ${disabled ? 'disabled' : ''}>
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.45rem;">
              <span style="font-weight:700; font-size:0.96rem; color:var(--text-primary);">${window.QLApp.escapeHtml(srv.name)}</span>
              <span class="badge ${!srv.active ? 'badge-cancelled' : full ? 'badge-almost' : 'badge-neutral'} mono">
                ${!srv.active ? 'Inactive' : full ? 'Full' : srv.prefix}
              </span>
            </div>
            <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:0.65rem;">${window.QLApp.escapeHtml(srv.description || '')}</p>
            <div style="display:flex; justify-content:space-between; font-size:0.78rem; color:var(--text-secondary); font-weight:600;">
              <span><i class="fa-regular fa-hourglass-half"></i> ~${srv.avgDuration}m / person</span>
              <span>${waitingCount} waiting (~${estNextWait}m)</span>
            </div>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll('.service-option-card:not(.disabled)').forEach((card) => {
      card.addEventListener('click', () => {
        selectedServiceId = card.getAttribute('data-srv-id');
        if (errEl) errEl.textContent = '';
        renderServices();
      });
    });
  }

  async function handleTokenSubmit(e) {
    e.preventDefault();
    const nameInput = document.getElementById('custName');
    const phoneInput = document.getElementById('custPhone');
    const serviceErr = document.getElementById('serviceSelectError');
    const formAlert = document.getElementById('bookingFormAlert');

    clearFieldError('custName', 'custNameError');
    clearFieldError('custPhone', 'custPhoneError');
    if (serviceErr) serviceErr.textContent = '';
    if (formAlert) formAlert.classList.add('hidden');

    if (!selectedBusinessId) {
      window.QLNotify.showToast('Select Business', 'Please choose a business first.', 'warning');
      return;
    }
    if (!selectedServiceId) {
      if (serviceErr) serviceErr.textContent = 'Please select an active service.';
      return;
    }

    // Request browser notification permission gently on booking if default
    if (window.QLNotify.getPermissionState() === 'default') {
      window.QLNotify.requestBrowserPermission().then(renderNotificationBanner);
    }

    const result = window.QLQueue.generateToken({
      customerName: nameInput.value,
      customerPhone: phoneInput.value,
      businessId: selectedBusinessId,
      serviceId: selectedServiceId,
      source: 'customer'
    });

    if (!result.success) {
      if (result.field === 'name') {
        setFieldError('custName', 'custNameError', result.error);
      } else if (result.field === 'phone') {
        setFieldError('custPhone', 'custPhoneError', result.error);
      } else if (result.duplicateToken) {
        displayedTokenId = result.duplicateToken.id;
        renderActiveTicket();
        if (formAlert) {
          formAlert.innerHTML = `
            <i class="fa-solid fa-circle-info"></i>
            <span>${window.QLApp.escapeHtml(result.error)} Your existing digital ticket is displayed on the right.</span>
          `;
          formAlert.classList.remove('hidden');
        }
        window.QLNotify.showToast('Duplicate Prevented', result.error, 'warning');
      } else {
        window.QLNotify.showToast('Booking Error', result.error, 'danger');
      }
      return;
    }

    displayedTokenId = result.token.id;
    renderServices();
    renderBusinesses();
    renderActiveTicket();
    renderCustomerHistory();
  }

  function findLatestTokenForPhone(phoneDigits) {
    const today = window.QLStorage.getTodayKey();
    const tokens = window.QLStorage
      .getTokens()
      .filter((t) => t.dateKey === today && window.QLQueue.normalizePhone(t.customerPhone) === phoneDigits);

    const active = tokens.find((t) => window.QLQueue.ACTIVE_STATUSES.includes(t.status));
    return active || tokens[tokens.length - 1] || null;
  }

  function renderActiveTicket() {
    const container = document.getElementById('digitalTicketContainer');
    if (!container) return;

    const tokens = window.QLStorage.getTokens();
    let token = displayedTokenId ? tokens.find((t) => t.id === displayedTokenId) : null;

    if (!token) {
      const phoneInput = document.getElementById('custPhone');
      const digits = phoneInput ? window.QLQueue.normalizePhone(phoneInput.value) : '';
      if (digits.length >= 10) {
        token = findLatestTokenForPhone(digits);
        if (token) displayedTokenId = token.id;
      }
    }

    if (!token) {
      container.innerHTML = `
        <div class="card empty-state">
          <div class="empty-state-icon"><i class="fa-solid fa-ticket"></i></div>
          <h3 style="margin-bottom:0.4rem;">No Active Digital Ticket</h3>
          <p style="font-size:0.9rem; max-width:300px; margin:0 auto;">
            Enter your details, select a service on the left, and click <strong>Generate Digital Token</strong> to skip the physical queue.
          </p>
        </div>
      `;
      return;
    }

    const live = window.QLQueue.getTokenLiveStats(token);
    const { business, service, currentServing, peopleAhead, estimatedWait, progressPercent } = live;
    const isActive = window.QLQueue.ACTIVE_STATUSES.includes(token.status);

    container.innerHTML = `
      <div class="digital-ticket">
        <div class="ticket-top-banner">
          <div>
            <div style="font-size:0.75rem; text-transform:uppercase; letter-spacing:0.08em; opacity:0.85;">Digital Queue Token</div>
            <div class="ticket-number-lg">${window.QLApp.escapeHtml(token.tokenNumber)}</div>
            <div style="font-size:0.85rem; opacity:0.9; margin-top:0.25rem;">
              ${window.QLApp.escapeHtml(business ? business.name : 'Service Center')}
            </div>
          </div>
          <div style="text-align:right;">
            ${window.QLApp.renderStatusBadge(token.status)}
            <div style="font-size:0.76rem; opacity:0.85; margin-top:0.5rem;">
              Booked ${window.QLApp.formatTime(token.createdAt)}
            </div>
          </div>
        </div>

        <div class="ticket-body">
          <div class="ticket-detail-grid">
            <div>
              <div class="ticket-field-label">Customer</div>
              <div class="ticket-field-val">${window.QLApp.escapeHtml(token.customerName)}</div>
            </div>
            <div>
              <div class="ticket-field-label">Service</div>
              <div class="ticket-field-val">${window.QLApp.escapeHtml(service ? service.name : '—')}</div>
            </div>
            <div>
              <div class="ticket-field-label">People Ahead</div>
              <div class="ticket-field-val">${isActive ? peopleAhead : '—'}</div>
            </div>
            <div>
              <div class="ticket-field-label">Estimated Waiting Time</div>
              <div class="ticket-field-val">${token.status === 'Now Serving' ? 'Your Turn Now!' : isActive ? `${estimatedWait} Minutes` : '—'}</div>
            </div>
          </div>

          <div class="progress-wrap">
            <div class="progress-header">
              <span>Queue Progress</span>
              <span>Now Serving: <strong class="mono">${currentServing ? window.QLApp.escapeHtml(currentServing.tokenNumber) : 'None yet'}</strong></span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${progressPercent}%;"></div>
            </div>
          </div>

          <div class="ticket-qr-box">
            <div class="qr-canvas-wrap">
              <canvas id="ticketQrCanvas" aria-label="Token QR Code"></canvas>
            </div>
            <div>
              <div style="font-weight:700; font-size:0.92rem;">Digital Verification QR</div>
              <p style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.2rem;">
                Show this QR code at the desk when <strong>${window.QLApp.escapeHtml(token.tokenNumber)}</strong> is called.
              </p>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:0.65rem;">
            <a href="tracking.html?token=${encodeURIComponent(token.tokenNumber)}" class="btn btn-primary" style="flex:1;">
              <i class="fa-solid fa-satellite-dish"></i> Live Tracking
            </a>
            <button type="button" id="downloadReceiptBtn" class="btn btn-secondary">
              <i class="fa-solid fa-download"></i> Receipt
            </button>
            ${
              isActive
                ? `<button type="button" id="cancelTicketBtn" class="btn btn-danger-outline">
                    <i class="fa-solid fa-ban"></i> Cancel
                   </button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const qrCanvas = document.getElementById('ticketQrCanvas');
    const qrPayload = `QL|${token.tokenNumber}|${business ? business.name : ''}|${token.customerPhone}`;
    window.QLApp.renderQRCode(qrCanvas, qrPayload, 112);

    const downloadBtn = document.getElementById('downloadReceiptBtn');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => window.QLApp.downloadTokenReceipt(token.id));
    }

    const cancelBtn = document.getElementById('cancelTicketBtn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        pendingCancelTokenId = token.id;
        const label = document.getElementById('cancelModalTokenNum');
        if (label) label.textContent = token.tokenNumber;
        window.QLApp.openModal('cancelConfirmModal');
      });
    }
  }

  function renderCustomerHistory() {
    const wrap = document.getElementById('customerTokensHistory');
    if (!wrap) return;

    const phoneInput = document.getElementById('custPhone');
    const digits = phoneInput ? window.QLQueue.normalizePhone(phoneInput.value) : '';
    const today = window.QLStorage.getTodayKey();
    const tokens = window.QLStorage.getTokens().filter((t) => {
      if (t.dateKey !== today) return false;
      if (digits.length >= 10) return window.QLQueue.normalizePhone(t.customerPhone) === digits;
      return t.id === displayedTokenId;
    });

    if (!tokens.length) {
      wrap.innerHTML = `<p style="font-size:0.88rem; color:var(--text-muted);">No tokens booked under this mobile number today.</p>`;
      return;
    }

    wrap.innerHTML = tokens
      .slice()
      .reverse()
      .map((t) => {
        const srv = window.QLQueue.getServiceById(t.serviceId);
        const biz = window.QLQueue.getBusinessById(t.businessId);
        const isCurrent = t.id === displayedTokenId;
        return `
          <div class="service-list-item" style="${isCurrent ? 'border-color:var(--primary); background:var(--primary-light);' : ''}">
            <div>
              <div style="display:flex; align-items:center; gap:0.5rem;">
                <strong class="mono">${window.QLApp.escapeHtml(t.tokenNumber)}</strong>
                ${window.QLApp.renderStatusBadge(t.status)}
              </div>
              <div class="service-meta">
                ${window.QLApp.escapeHtml(srv ? srv.name : '')} • ${window.QLApp.escapeHtml(biz ? biz.name : '')} • ${window.QLApp.formatTime(t.createdAt)}
              </div>
            </div>
            <div style="display:flex; gap:0.4rem;">
              <button type="button" class="btn btn-sm btn-secondary" data-view-token="${t.id}">View</button>
              <a href="tracking.html?token=${encodeURIComponent(t.tokenNumber)}" class="btn btn-sm btn-soft">Track</a>
            </div>
          </div>
        `;
      })
      .join('');

    wrap.querySelectorAll('[data-view-token]').forEach((btn) => {
      btn.addEventListener('click', () => {
        displayedTokenId = btn.getAttribute('data-view-token');
        renderActiveTicket();
        renderCustomerHistory();
      });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window, document);
