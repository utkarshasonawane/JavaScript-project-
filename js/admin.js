/**
 * QueueLess – Admin Authentication, Analytics Dashboard, Queue & Business Management
 */
(function (window, document) {
  'use strict';

  const DEMO_CREDENTIALS = {
    usernames: ['admin', 'admin@queueless.demo'],
    password: 'QueueLess@2026'
  };

  let hourlyChartInstance = null;
  let statusChartInstance = null;

  /* ========================================================================
     Authentication & Route Protection
     ======================================================================== */
  function isAdminAuthenticated() {
    const sess = window.QLStorage.getAdminSession();
    if (!sess || !sess.username) return false;
    if (sess.expiresAt && Date.now() > sess.expiresAt) {
      window.QLStorage.clearAdminSession();
      return false;
    }
    return true;
  }

  function enforceAdminGuard() {
    const isProtected = Boolean(
      document.getElementById('adminDashboardPage') ||
      document.getElementById('queueManagementPage') ||
      document.getElementById('businessManagementPage')
    );
    if (isProtected && !isAdminAuthenticated()) {
      window.location.replace('admin-login.html');
      return false;
    }
    return true;
  }

  function initAdminLoginPage() {
    const form = document.getElementById('adminLoginForm');
    if (!form) return;

    if (isAdminAuthenticated()) {
      window.location.replace('admin-dashboard.html');
      return;
    }

    const userInput = document.getElementById('adminUsername');
    const passInput = document.getElementById('adminPassword');
    const errBox = document.getElementById('adminLoginError');
    const fillBtn = document.getElementById('fillDemoCredsBtn');
    const togglePassBtn = document.getElementById('togglePasswordBtn');

    if (fillBtn) {
      fillBtn.addEventListener('click', () => {
        userInput.value = 'admin';
        passInput.value = DEMO_CREDENTIALS.password;
        if (errBox) errBox.classList.add('hidden');
      });
    }

    if (togglePassBtn) {
      togglePassBtn.addEventListener('click', () => {
        const isPwd = passInput.type === 'password';
        passInput.type = isPwd ? 'text' : 'password';
        togglePassBtn.innerHTML = isPwd
          ? '<i class="fa-regular fa-eye-slash"></i>'
          : '<i class="fa-regular fa-eye"></i>';
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const uname = userInput.value.trim().toLowerCase();
      const pwd = passInput.value;

      if (!uname || !pwd) {
        showLoginError('Please enter both username and password.');
        return;
      }

      if (!DEMO_CREDENTIALS.usernames.includes(uname) || pwd !== DEMO_CREDENTIALS.password) {
        showLoginError('Invalid demo credentials. Use username "admin" and password "QueueLess@2026".');
        return;
      }

      window.QLStorage.saveAdminSession({
        username: uname === 'admin@queueless.demo' ? 'Admin' : 'admin',
        role: 'Queue Administrator',
        loggedInAt: new Date().toISOString(),
        expiresAt: Date.now() + 12 * 60 * 60 * 1000
      });
      window.location.href = 'admin-dashboard.html';
    });

    function showLoginError(msg) {
      if (!errBox) return;
      errBox.textContent = msg;
      errBox.classList.remove('hidden');
    }
  }

  function initAdminShellControls() {
    document.querySelectorAll('[data-admin-logout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.QLStorage.clearAdminSession();
        window.location.href = 'admin-login.html';
      });
    });

    const resetBtn = document.getElementById('resetDemoDataBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (confirm('Reset QueueLess to fresh sample businesses, services, and demo queue tokens?')) {
          window.QLStorage.seedDemoData(true);
          window.QLNotify.showToast('Demo Data Restored', 'Sample businesses and queue tokens have been loaded.', 'success');
          refreshActiveAdminView();
        }
      });
    }

    const clearBtn = document.getElementById('clearDemoDataBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (confirm('Clear all queue tokens, counters, and notifications? Businesses & services will stay ready for new bookings.')) {
          window.QLStorage.clearAllDemoData();
          window.QLNotify.showToast('Queue Cleared', 'All demo tokens and counters have been cleared.', 'info');
          refreshActiveAdminView();
        }
      });
    }
  }

  function populateBusinessFilter(selectEl, includeAll = true) {
    if (!selectEl) return;
    const prevVal = selectEl.value;
    const businesses = window.QLStorage.getBusinesses();
    let html = includeAll ? '<option value="all">All Businesses</option>' : '';
    html += businesses
      .map((b) => `<option value="${window.QLApp.escapeHtml(b.id)}">${window.QLApp.escapeHtml(b.name)}</option>`)
      .join('');
    selectEl.innerHTML = html;
    if (prevVal && (prevVal === 'all' || businesses.some((b) => b.id === prevVal))) {
      selectEl.value = prevVal;
    }
  }

  /* ========================================================================
     Admin Dashboard Overview (KPIs + Chart.js + Snapshot)
     ======================================================================== */
  function initDashboardPage() {
    if (!document.getElementById('adminDashboardPage')) return;

    const bizFilter = document.getElementById('dashBusinessFilter');
    populateBusinessFilter(bizFilter, true);

    if (bizFilter) {
      bizFilter.addEventListener('change', renderDashboard);
    }

    const callNextBtn = document.getElementById('dashCallNextBtn');
    if (callNextBtn) {
      callNextBtn.addEventListener('click', () => {
        const bizId = bizFilter ? bizFilter.value : 'all';
        handleCallNextAction(bizId, 'all');
      });
    }

    window.addEventListener('queueless:themeChanged', () => renderCharts(getCurrentDashBiz()));
    renderDashboard();
  }

  function getCurrentDashBiz() {
    const el = document.getElementById('dashBusinessFilter');
    return el ? el.value : 'all';
  }

  function renderDashboard() {
    if (!document.getElementById('adminDashboardPage')) return;
    const bizFilter = document.getElementById('dashBusinessFilter');
    populateBusinessFilter(bizFilter, true);

    const bizId = getCurrentDashBiz();
    const stats = window.QLQueue.getDashboardStats(bizId);

    setText('kpiTotalToday', stats.totalToday);
    setText('kpiWaiting', stats.waitingCount);
    setText('kpiServed', stats.servedCount);
    setText('kpiCancelled', stats.cancelledCount);
    setText('kpiAvgWait', `${stats.avgWaitTime}m`);

    renderCharts(bizId);
    renderDashboardSnapshotTable(bizId);
  }

  function renderCharts(bizId) {
    if (typeof window.Chart === 'undefined') return;
    const stats = window.QLQueue.getDashboardStats(bizId);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#CBD5E1' : '#475569';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.2)';

    const hourlyCanvas = document.getElementById('hourlyQueueChart');
    if (hourlyCanvas) {
      if (hourlyChartInstance) hourlyChartInstance.destroy();
      hourlyChartInstance = new window.Chart(hourlyCanvas, {
        type: 'bar',
        data: {
          labels: stats.hourlyLabels,
          datasets: [
            {
              label: 'Tokens Issued',
              data: stats.hourlyCounts,
              backgroundColor: 'rgba(37, 99, 235, 0.78)',
              borderColor: '#2563EB',
              borderWidth: 1,
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: textColor } }
          },
          scales: {
            x: { ticks: { color: textColor }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: { stepSize: 1, color: textColor },
              grid: { color: gridColor }
            }
          }
        }
      });
    }

    const statusCanvas = document.getElementById('statusBreakdownChart');
    if (statusCanvas) {
      if (statusChartInstance) statusChartInstance.destroy();
      const s = stats.statusCounts;
      const values = [s.Waiting, s['Almost Your Turn'], s['Now Serving'], s.Completed, s.Cancelled];
      statusChartInstance = new window.Chart(statusCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Waiting', 'Almost Your Turn', 'Now Serving', 'Completed', 'Cancelled'],
          datasets: [
            {
              data: values,
              backgroundColor: ['#0EA5E9', '#F59E0B', '#7C3AED', '#10B981', '#EF4444'],
              borderWidth: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: textColor, boxWidth: 12, padding: 14 }
            }
          }
        }
      });
    }
  }

  function renderDashboardSnapshotTable(bizId) {
    const tbody = document.getElementById('dashLiveTableBody');
    if (!tbody) return;

    const today = window.QLStorage.getTodayKey();
    const tokens = window.QLStorage
      .getTokens()
      .filter((t) => t.dateKey === today && (bizId === 'all' || t.businessId === bizId))
      .sort((a, b) => {
        const rank = { 'Now Serving': 0, 'Almost Your Turn': 1, Waiting: 2, Completed: 3, Cancelled: 4 };
        const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
        if (diff !== 0) return diff;
        return (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence);
      })
      .slice(0, 8);

    if (!tokens.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:2.5rem; color:var(--text-muted);">
            No tokens booked today. Customers can book via the <a href="customer.html" style="color:var(--primary); font-weight:600;">Customer Portal</a> or you can reload demo data.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = tokens.map((t) => buildQueueRowHtml(t)).join('');
    attachTableActionListeners(tbody);
  }

  /* ========================================================================
     Queue Management Page
     ======================================================================== */
  function initQueueManagementPage() {
    if (!document.getElementById('queueManagementPage')) return;

    const bizSel = document.getElementById('qmBusinessFilter');
    const srvSel = document.getElementById('qmServiceFilter');
    const statusSel = document.getElementById('qmStatusFilter');
    const searchInput = document.getElementById('qmSearchInput');
    const callNextBtn = document.getElementById('qmCallNextBtn');
    const walkinForm = document.getElementById('walkinTokenForm');
    const walkinBizSel = document.getElementById('walkinBusiness');

    populateBusinessFilter(bizSel, true);
    populateQmServiceFilter();

    if (bizSel) {
      bizSel.addEventListener('change', () => {
        populateQmServiceFilter();
        renderQueueManagement();
      });
    }
    if (srvSel) srvSel.addEventListener('change', renderQueueManagement);
    if (statusSel) statusSel.addEventListener('change', renderQueueManagement);
    if (searchInput) searchInput.addEventListener('input', renderQueueManagement);

    if (callNextBtn) {
      callNextBtn.addEventListener('click', () => {
        handleCallNextAction(bizSel ? bizSel.value : 'all', srvSel ? srvSel.value : 'all');
      });
    }

    const openWalkinBtn = document.getElementById('openWalkinModalBtn');
    if (openWalkinBtn) {
      openWalkinBtn.addEventListener('click', () => {
        populateBusinessFilter(walkinBizSel, false);
        populateWalkinServices();
        window.QLApp.openModal('walkinModal');
      });
    }

    if (walkinBizSel) {
      walkinBizSel.addEventListener('change', populateWalkinServices);
    }

    if (walkinForm) {
      walkinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('walkinName').value;
        const phone = document.getElementById('walkinPhone').value;
        const businessId = document.getElementById('walkinBusiness').value;
        const serviceId = document.getElementById('walkinService').value;

        const res = window.QLQueue.generateToken({
          customerName: name,
          customerPhone: phone,
          businessId,
          serviceId,
          source: 'admin'
        });

        if (!res.success) {
          window.QLNotify.showToast('Walk-In Error', res.error, 'danger');
          return;
        }
        walkinForm.reset();
        window.QLApp.closeModal('walkinModal');
        renderQueueManagement();
      });
    }

    renderQueueManagement();
  }

  function populateQmServiceFilter() {
    const bizSel = document.getElementById('qmBusinessFilter');
    const srvSel = document.getElementById('qmServiceFilter');
    if (!srvSel) return;

    const bizId = bizSel ? bizSel.value : 'all';
    const prev = srvSel.value;
    const services = window.QLStorage
      .getServices()
      .filter((s) => bizId === 'all' || s.businessId === bizId);

    srvSel.innerHTML =
      '<option value="all">All Services</option>' +
      services
        .map((s) => `<option value="${window.QLApp.escapeHtml(s.id)}">${window.QLApp.escapeHtml(s.name)} (${s.prefix})</option>`)
        .join('');

    if (prev && (prev === 'all' || services.some((s) => s.id === prev))) {
      srvSel.value = prev;
    }
  }

  function populateWalkinServices() {
    const bizSel = document.getElementById('walkinBusiness');
    const srvSel = document.getElementById('walkinService');
    if (!bizSel || !srvSel) return;

    const services = window.QLQueue.getServicesForBusiness(bizSel.value, true);
    if (!services.length) {
      srvSel.innerHTML = '<option value="">No active services available</option>';
      return;
    }
    srvSel.innerHTML = services
      .map((s) => `<option value="${window.QLApp.escapeHtml(s.id)}">${window.QLApp.escapeHtml(s.name)} (${s.avgDuration}m)</option>`)
      .join('');
  }

  function renderQueueManagement() {
    if (!document.getElementById('queueManagementPage')) return;

    const bizSel = document.getElementById('qmBusinessFilter');
    const srvSel = document.getElementById('qmServiceFilter');
    const statusSel = document.getElementById('qmStatusFilter');
    const searchInput = document.getElementById('qmSearchInput');

    populateBusinessFilter(bizSel, true);
    populateQmServiceFilter();

    const bizId = bizSel ? bizSel.value : 'all';
    const srvId = srvSel ? srvSel.value : 'all';
    const statusVal = statusSel ? statusSel.value : 'all';
    const query = (searchInput ? searchInput.value : '').trim().toLowerCase();

    const today = window.QLStorage.getTodayKey();
    const allToday = window.QLStorage.getTokens().filter((t) => {
      if (t.dateKey !== today) return false;
      if (bizId !== 'all' && t.businessId !== bizId) return false;
      if (srvId !== 'all' && t.serviceId !== srvId) return false;
      return true;
    });

    // Update Now Serving & Next Up Spotlight
    const servingList = allToday.filter((t) => t.status === 'Now Serving');
    const nextWaiting = allToday
      .filter((t) => window.QLQueue.WAITING_STATUSES.includes(t.status))
      .sort((a, b) => (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence));

    setText(
      'qmNowServingDisplay',
      servingList.length ? servingList.map((t) => t.tokenNumber).join(', ') : 'None'
    );
    setText(
      'qmNextUpDisplay',
      nextWaiting.length
        ? `${nextWaiting[0].tokenNumber} (${nextWaiting[0].customerName})`
        : 'Queue Empty'
    );
    setText('qmWaitingBadgeCount', `${nextWaiting.length} waiting`);

    const filtered = allToday
      .filter((t) => {
        if (statusVal !== 'all' && t.status !== statusVal) return false;
        if (query) {
          const hay = `${t.tokenNumber} ${t.customerName} ${t.customerPhone}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rank = { 'Now Serving': 0, 'Almost Your Turn': 1, Waiting: 2, Completed: 3, Cancelled: 4 };
        const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
        if (diff !== 0) return diff;
        return (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence);
      });

    const tbody = document.getElementById('qmTableBody');
    if (!tbody) return;

    if (!filtered.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:2.5rem; color:var(--text-muted);">
            No tokens match the current filters.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map((t) => buildQueueRowHtml(t)).join('');
    attachTableActionListeners(tbody);
  }

  function buildQueueRowHtml(t) {
    const biz = window.QLQueue.getBusinessById(t.businessId);
    const srv = window.QLQueue.getServiceById(t.serviceId);
    const live = window.QLQueue.getTokenLiveStats(t);
    const isWaiting = window.QLQueue.WAITING_STATUSES.includes(t.status);
    const isServing = t.status === 'Now Serving';

    return `
      <tr>
        <td>
          <strong class="mono" style="font-size:0.98rem; color:var(--primary);">${window.QLApp.escapeHtml(t.tokenNumber)}</strong>
          ${t.skippedCount ? `<div style="font-size:0.72rem; color:var(--warning-text);">Skipped ×${t.skippedCount}</div>` : ''}
        </td>
        <td>
          <div style="font-weight:600;">${window.QLApp.escapeHtml(t.customerName)}</div>
          ${isWaiting && live ? `<div style="font-size:0.76rem; color:var(--text-muted);">Ahead: ${live.peopleAhead} • ~${live.estimatedWait}m</div>` : ''}
        </td>
        <td class="mono" style="font-size:0.84rem;">${window.QLApp.escapeHtml(t.customerPhone)}</td>
        <td>
          <div style="font-weight:600; font-size:0.86rem;">${window.QLApp.escapeHtml(srv ? srv.name : '—')}</div>
          <div style="font-size:0.75rem; color:var(--text-muted);">${window.QLApp.escapeHtml(biz ? biz.name : '')}</div>
        </td>
        <td style="font-size:0.84rem; color:var(--text-secondary);">${window.QLApp.formatTime(t.createdAt)}</td>
        <td>${window.QLApp.renderStatusBadge(t.status)}</td>
        <td>
          <div class="table-actions">
            ${
              isWaiting
                ? `<button type="button" class="btn btn-sm btn-primary" data-act="serve" data-id="${t.id}" title="Call / Serve Now">
                    <i class="fa-solid fa-bullhorn"></i> Serve
                   </button>`
                : ''
            }
            ${
              isServing || isWaiting
                ? `<button type="button" class="btn btn-sm btn-success" data-act="complete" data-id="${t.id}" title="Mark Completed">
                    <i class="fa-solid fa-check"></i>
                   </button>`
                : ''
            }
            ${
              isServing || isWaiting
                ? `<button type="button" class="btn btn-sm btn-secondary" data-act="skip" data-id="${t.id}" title="Skip Token">
                    <i class="fa-solid fa-forward-step"></i>
                   </button>`
                : ''
            }
            ${
              isServing || isWaiting
                ? `<button type="button" class="btn btn-sm btn-danger-outline" data-act="cancel" data-id="${t.id}" title="Cancel Token">
                    <i class="fa-solid fa-xmark"></i>
                   </button>`
                : ''
            }
            <button type="button" class="btn btn-sm btn-ghost" data-act="receipt" data-id="${t.id}" title="Download Receipt">
              <i class="fa-solid fa-receipt"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }

  function attachTableActionListeners(tbody) {
    tbody.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        const id = btn.getAttribute('data-id');
        if (act === 'serve') {
          const res = window.QLQueue.serveSpecificToken(id);
          if (!res.success) window.QLNotify.showToast('Error', res.error, 'danger');
        } else if (act === 'complete') {
          const res = window.QLQueue.completeToken(id);
          if (res.success) window.QLNotify.showToast('Completed', `Token ${res.token.tokenNumber} marked completed.`, 'success');
        } else if (act === 'skip') {
          window.QLQueue.skipToken(id);
        } else if (act === 'cancel') {
          if (confirm('Cancel this token?')) {
            window.QLQueue.cancelToken(id, 'admin');
          }
        } else if (act === 'receipt') {
          window.QLApp.downloadTokenReceipt(id);
        }
        refreshActiveAdminView();
      });
    });
  }

  function handleCallNextAction(bizId, srvId) {
    const res = window.QLQueue.callNextToken(bizId, srvId);
    if (!res.success) {
      if (res.hasServingOnly && res.servingToken) {
        if (confirm(`${res.error} Mark ${res.servingToken.tokenNumber} as Completed?`)) {
          window.QLQueue.completeToken(res.servingToken.id);
          window.QLNotify.showToast('Completed', `${res.servingToken.tokenNumber} marked completed.`, 'success');
          refreshActiveAdminView();
        }
      } else {
        window.QLNotify.showToast('Queue Empty', res.error, 'warning');
      }
      return;
    }
    window.QLNotify.showToast(
      `Now Serving ${res.token.tokenNumber}`,
      `Called ${res.token.customerName} to counter.`,
      'success'
    );
    refreshActiveAdminView();
  }

  /* ========================================================================
     Business & Service Management Page
     ======================================================================== */
  function initBusinessManagementPage() {
    if (!document.getElementById('businessManagementPage')) return;

    const addBizBtn = document.getElementById('openAddBusinessBtn');
    const bizForm = document.getElementById('businessForm');
    const srvForm = document.getElementById('serviceForm');

    if (addBizBtn) {
      addBizBtn.addEventListener('click', () => openBusinessModal(null));
    }

    if (bizForm) {
      bizForm.addEventListener('submit', handleBusinessSave);
    }

    if (srvForm) {
      srvForm.addEventListener('submit', handleServiceSave);
    }

    renderBusinessManagement();
  }

  function openBusinessModal(businessId) {
    const titleEl = document.getElementById('bizModalTitle');
    const idEl = document.getElementById('bizEditId');
    const nameEl = document.getElementById('bizName');
    const catEl = document.getElementById('bizCategory');
    const addrEl = document.getElementById('bizAddress');
    const phoneEl = document.getElementById('bizPhone');
    const openEl = document.getElementById('bizOpenTime');
    const closeEl = document.getElementById('bizCloseTime');
    const capEl = document.getElementById('bizMaxCapacity');
    const descEl = document.getElementById('bizDescription');
    const activeEl = document.getElementById('bizActive');

    catEl.innerHTML = window.QLStorage.CATEGORIES
      .map((c) => `<option value="${window.QLApp.escapeHtml(c.id)}">${window.QLApp.escapeHtml(c.label)}</option>`)
      .join('');

    if (businessId) {
      const biz = window.QLQueue.getBusinessById(businessId);
      if (!biz) return;
      titleEl.textContent = 'Edit Business Details';
      idEl.value = biz.id;
      nameEl.value = biz.name;
      catEl.value = biz.category;
      addrEl.value = biz.address || '';
      phoneEl.value = biz.phone || '';
      openEl.value = biz.openTime || '09:00';
      closeEl.value = biz.closeTime || '18:00';
      capEl.value = biz.maxCapacity || 50;
      descEl.value = biz.description || '';
      activeEl.checked = Boolean(biz.active);
    } else {
      titleEl.textContent = 'Add New Business';
      idEl.value = '';
      nameEl.value = '';
      catEl.value = window.QLStorage.CATEGORIES[0].id;
      addrEl.value = '';
      phoneEl.value = '';
      openEl.value = '09:00';
      closeEl.value = '18:00';
      capEl.value = 50;
      descEl.value = '';
      activeEl.checked = true;
    }

    window.QLApp.openModal('businessModal');
  }

  function handleBusinessSave(e) {
    e.preventDefault();
    const id = document.getElementById('bizEditId').value;
    const name = document.getElementById('bizName').value.trim();
    const category = document.getElementById('bizCategory').value;
    const address = document.getElementById('bizAddress').value.trim();
    const phone = document.getElementById('bizPhone').value.trim();
    const openTime = document.getElementById('bizOpenTime').value;
    const closeTime = document.getElementById('bizCloseTime').value;
    const maxCapacity = Number(document.getElementById('bizMaxCapacity').value);
    const description = document.getElementById('bizDescription').value.trim();
    const active = document.getElementById('bizActive').checked;

    if (name.length < 2) {
      window.QLNotify.showToast('Validation Error', 'Business name must be at least 2 characters.', 'warning');
      return;
    }
    if (!maxCapacity || maxCapacity < 1) {
      window.QLNotify.showToast('Validation Error', 'Maximum capacity must be at least 1.', 'warning');
      return;
    }

    const list = window.QLStorage.getBusinesses();
    if (id) {
      const updated = list.map((b) =>
        b.id === id
          ? { ...b, name, category, address, phone, openTime, closeTime, maxCapacity, description, active }
          : b
      );
      window.QLStorage.saveBusinesses(updated);
      window.QLNotify.showToast('Business Updated', `${name} has been updated.`, 'success');
    } else {
      const newBiz = {
        id: 'biz-' + Date.now(),
        name,
        category,
        address,
        phone,
        openTime,
        closeTime,
        maxCapacity,
        description,
        active
      };
      list.push(newBiz);
      window.QLStorage.saveBusinesses(list);
      window.QLNotify.showToast('Business Added', `${name} created. Now add services for it!`, 'success');
    }

    window.QLApp.closeModal('businessModal');
    renderBusinessManagement();
  }

  function openServiceModal(businessId, serviceId = null) {
    const titleEl = document.getElementById('srvModalTitle');
    const bizIdEl = document.getElementById('srvBusinessId');
    const srvIdEl = document.getElementById('srvEditId');
    const nameEl = document.getElementById('srvName');
    const prefixEl = document.getElementById('srvPrefix');
    const durEl = document.getElementById('srvDuration');
    const capEl = document.getElementById('srvCapacity');
    const descEl = document.getElementById('srvDescription');
    const activeEl = document.getElementById('srvActive');

    bizIdEl.value = businessId;
    if (serviceId) {
      const srv = window.QLQueue.getServiceById(serviceId);
      if (!srv) return;
      titleEl.textContent = 'Edit Service';
      srvIdEl.value = srv.id;
      nameEl.value = srv.name;
      prefixEl.value = srv.prefix;
      durEl.value = srv.avgDuration;
      capEl.value = srv.maxCapacity;
      descEl.value = srv.description || '';
      activeEl.checked = Boolean(srv.active);
    } else {
      titleEl.textContent = 'Add Service';
      srvIdEl.value = '';
      nameEl.value = '';
      prefixEl.value = 'S';
      durEl.value = 10;
      capEl.value = 30;
      descEl.value = '';
      activeEl.checked = true;
    }

    window.QLApp.openModal('serviceModal');
  }

  function handleServiceSave(e) {
    e.preventDefault();
    const businessId = document.getElementById('srvBusinessId').value;
    const serviceId = document.getElementById('srvEditId').value;
    const name = document.getElementById('srvName').value.trim();
    const prefix = document.getElementById('srvPrefix').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    const avgDuration = Number(document.getElementById('srvDuration').value);
    const maxCapacity = Number(document.getElementById('srvCapacity').value);
    const description = document.getElementById('srvDescription').value.trim();
    const active = document.getElementById('srvActive').checked;

    if (name.length < 2) {
      window.QLNotify.showToast('Validation Error', 'Service name must be at least 2 characters.', 'warning');
      return;
    }
    if (!prefix) {
      window.QLNotify.showToast('Validation Error', 'Please provide a 1–3 character token prefix (e.g., A).', 'warning');
      return;
    }
    if (!avgDuration || avgDuration < 1) {
      window.QLNotify.showToast('Validation Error', 'Service duration must be at least 1 minute.', 'warning');
      return;
    }

    const list = window.QLStorage.getServices();
    if (serviceId) {
      const updated = list.map((s) =>
        s.id === serviceId
          ? { ...s, name, prefix, avgDuration, maxCapacity, description, active }
          : s
      );
      window.QLStorage.saveServices(updated);
      window.QLNotify.showToast('Service Updated', `${name} updated (${avgDuration}m).`, 'success');
    } else {
      list.push({
        id: 'srv-' + Date.now(),
        businessId,
        name,
        prefix,
        avgDuration,
        maxCapacity,
        description,
        active
      });
      window.QLStorage.saveServices(list);
      window.QLNotify.showToast('Service Added', `${name} (${prefix}) added.`, 'success');
    }

    window.QLApp.closeModal('serviceModal');
    renderBusinessManagement();
  }

  function renderBusinessManagement() {
    const grid = document.getElementById('businessListGrid');
    if (!grid) return;

    const businesses = window.QLStorage.getBusinesses();
    if (!businesses.length) {
      grid.innerHTML = `
        <div class="card empty-state" style="grid-column:1/-1;">
          <div class="empty-state-icon"><i class="fa-solid fa-store"></i></div>
          <h3>No Businesses Added</h3>
          <p style="margin:0.4rem 0 1.25rem;">Add your first business and configure services to start issuing tokens.</p>
          <button type="button" class="btn btn-primary" id="emptyAddBizBtn"><i class="fa-solid fa-plus"></i> Add Business</button>
        </div>
      `;
      const emptyBtn = document.getElementById('emptyAddBizBtn');
      if (emptyBtn) emptyBtn.addEventListener('click', () => openBusinessModal(null));
      return;
    }

    grid.innerHTML = businesses
      .map((biz) => {
        const services = window.QLQueue.getServicesForBusiness(biz.id, false);
        const activeCount = window.QLQueue.getBusinessActiveCount(biz.id);
        return `
          <div class="card business-card">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.75rem;">
              <div>
                <span class="badge badge-neutral" style="margin-bottom:0.45rem;">${window.QLApp.escapeHtml(biz.category)}</span>
                <h3 style="font-size:1.15rem;">${window.QLApp.escapeHtml(biz.name)}</h3>
                <p style="font-size:0.82rem; color:var(--text-muted); margin-top:0.2rem;">${window.QLApp.escapeHtml(biz.address || biz.description || '')}</p>
              </div>
              <span class="badge ${biz.active ? 'badge-completed' : 'badge-cancelled'}">
                ${biz.active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div style="display:flex; flex-wrap:wrap; gap:0.85rem; font-size:0.82rem; color:var(--text-secondary); background:var(--bg-muted); padding:0.7rem 0.9rem; border-radius:var(--radius-sm);">
              <span><i class="fa-regular fa-clock"></i> ${biz.openTime} – ${biz.closeTime}</span>
              <span><i class="fa-solid fa-users"></i> Cap: ${activeCount}/${biz.maxCapacity}</span>
            </div>

            <div style="display:flex; flex-direction:column; gap:0.55rem;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong style="font-size:0.86rem;">Services (${services.length})</strong>
                <button type="button" class="btn btn-sm btn-soft" data-add-srv="${biz.id}">
                  <i class="fa-solid fa-plus"></i> Add Service
                </button>
              </div>
              ${
                services.length
                  ? services
                      .map(
                        (s) => `
                    <div class="service-list-item">
                      <div style="min-width:0;">
                        <div style="font-weight:600; font-size:0.88rem; display:flex; align-items:center; gap:0.4rem;">
                          <span class="badge badge-neutral mono">${window.QLApp.escapeHtml(s.prefix)}</span>
                          <span>${window.QLApp.escapeHtml(s.name)}</span>
                        </div>
                        <div class="service-meta">
                          ${s.avgDuration}m avg • Max ${s.maxCapacity} • ${window.QLQueue.getServiceWaitingCount(s.id)} waiting
                        </div>
                      </div>
                      <div style="display:flex; align-items:center; gap:0.5rem;">
                        <label class="toggle-switch" title="${s.active ? 'Deactivate service' : 'Activate service'}">
                          <input type="checkbox" ${s.active ? 'checked' : ''} data-toggle-srv="${s.id}">
                          <span class="toggle-slider"></span>
                        </label>
                        <button type="button" class="btn btn-sm btn-ghost" data-edit-srv="${s.id}" data-biz-id="${biz.id}" title="Edit Service">
                          <i class="fa-solid fa-pen"></i>
                        </button>
                      </div>
                    </div>
                  `
                      )
                      .join('')
                  : '<p style="font-size:0.82rem; color:var(--text-muted);">No services added yet.</p>'
              }
            </div>

            <div style="display:flex; gap:0.5rem; margin-top:auto; padding-top:0.5rem; border-top:1px solid var(--border-color);">
              <button type="button" class="btn btn-sm btn-secondary" style="flex:1;" data-edit-biz="${biz.id}">
                <i class="fa-solid fa-pen-to-square"></i> Edit Business
              </button>
              <button type="button" class="btn btn-sm btn-danger-outline" data-delete-biz="${biz.id}" title="Delete Business">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-edit-biz]').forEach((btn) => {
      btn.addEventListener('click', () => openBusinessModal(btn.getAttribute('data-edit-biz')));
    });

    grid.querySelectorAll('[data-delete-biz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-delete-biz');
        const biz = window.QLQueue.getBusinessById(id);
        if (confirm(`Delete "${biz ? biz.name : 'this business'}" and its services?`)) {
          window.QLStorage.saveBusinesses(window.QLStorage.getBusinesses().filter((b) => b.id !== id));
          window.QLStorage.saveServices(window.QLStorage.getServices().filter((s) => s.businessId !== id));
          window.QLNotify.showToast('Business Deleted', 'Business and its services were removed.', 'info');
          renderBusinessManagement();
        }
      });
    });

    grid.querySelectorAll('[data-add-srv]').forEach((btn) => {
      btn.addEventListener('click', () => openServiceModal(btn.getAttribute('data-add-srv'), null));
    });

    grid.querySelectorAll('[data-edit-srv]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openServiceModal(btn.getAttribute('data-biz-id'), btn.getAttribute('data-edit-srv'))
      );
    });

    grid.querySelectorAll('[data-toggle-srv]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const srvId = chk.getAttribute('data-toggle-srv');
        const services = window.QLStorage.getServices().map((s) =>
          s.id === srvId ? { ...s, active: chk.checked } : s
        );
        window.QLStorage.saveServices(services);
        window.QLNotify.showToast(
          chk.checked ? 'Service Activated' : 'Service Deactivated',
          'Customers will immediately see the updated availability.',
          chk.checked ? 'success' : 'warning'
        );
        renderBusinessManagement();
      });
    });
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function refreshActiveAdminView() {
    renderDashboard();
    renderQueueManagement();
    renderBusinessManagement();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!enforceAdminGuard()) return;
    initAdminLoginPage();
    initAdminShellControls();
    initDashboardPage();
    initQueueManagementPage();
    initBusinessManagementPage();

    window.QLStorage.onSync(refreshActiveAdminView);
  });
})(window, document);
