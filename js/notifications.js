/**
 * QueueLess – In-App & Browser Notification Engine
 * Handles toast alerts, persistent notification log, and Web Notification API.
 */
(function (window) {
  'use strict';

  function getToastContainer() {
    let el = document.getElementById('qlToastContainer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'qlToastContainer';
      el.className = 'toast-container';
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(title, message, type = 'info', duration = 4500) {
    const container = getToastContainer();
    const icons = {
      success: 'fa-circle-check',
      warning: 'fa-triangle-exclamation',
      danger: 'fa-circle-xmark',
      info: 'fa-bell'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
      <div class="toast-icon"><i class="fa-solid ${icons[type] || icons.info}"></i></div>
      <div class="toast-body">
        <div class="toast-title">${escapeSafe(title)}</div>
        ${message ? `<div class="toast-msg">${escapeSafe(message)}</div>` : ''}
      </div>
      <button class="toast-close" aria-label="Dismiss notification">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;

    const closeBtn = toast.querySelector('.toast-close');
    const removeToast = () => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 200);
    };

    closeBtn.addEventListener('click', removeToast);
    container.appendChild(toast);

    if (duration > 0) {
      setTimeout(removeToast, duration);
    }
  }

  function escapeSafe(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function addNotification({ title, message, type = 'info', tokenNumber = null, showToastAlert = true }) {
    const list = window.QLStorage.getNotifications();
    const item = {
      id: 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      title,
      message,
      type,
      tokenNumber,
      createdAt: new Date().toISOString(),
      read: false
    };
    const updated = [item, ...list].slice(0, 30);
    window.QLStorage.saveNotifications(updated);

    if (showToastAlert) {
      showToast(title, message, type);
    }
    renderNotificationUI();
    return item;
  }

  function isBrowserSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  function getPermissionState() {
    if (!isBrowserSupported()) return 'unsupported';
    return Notification.permission; // 'default' | 'granted' | 'denied'
  }

  async function requestBrowserPermission() {
    if (!isBrowserSupported()) {
      showToast('Browser Alerts Unavailable', 'Your browser does not support desktop notifications. In-app alerts remain active.', 'warning');
      return 'unsupported';
    }
    if (Notification.permission === 'granted') {
      const settings = window.QLStorage.getSettings();
      window.QLStorage.saveSettings({ ...settings, notificationsEnabled: true });
      showToast('Notifications Enabled', 'You will receive live queue alerts in your browser.', 'success');
      return 'granted';
    }
    if (Notification.permission === 'denied') {
      showToast('Permission Blocked', 'Browser notifications are blocked in site settings. In-app alerts will still appear.', 'warning');
      return 'denied';
    }
    try {
      const result = await Notification.requestPermission();
      const settings = window.QLStorage.getSettings();
      window.QLStorage.saveSettings({ ...settings, notificationsEnabled: result === 'granted' });
      if (result === 'granted') {
        showToast('Notifications Enabled', 'You will receive browser alerts when your turn approaches.', 'success');
        sendBrowserNotification('QueueLess Alerts Active', 'We will notify you when your token is approaching.');
      } else {
        showToast('In-App Alerts Active', 'Browser notification permission was not granted; in-app notifications remain active.', 'info');
      }
      return result;
    } catch (err) {
      console.error('Notification permission error:', err);
      return 'denied';
    }
  }

  function sendBrowserNotification(title, body, tag = 'queueless') {
    if (!isBrowserSupported() || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(title, {
        body,
        icon: 'assets/images/logo.svg',
        tag
      });
      setTimeout(() => n.close(), 6000);
    } catch (e) {
      // Ignore environments that disallow new Notification()
    }
  }

  function markEventOnce(tokenId, eventKey) {
    const map = window.QLStorage.getNotifiedEvents();
    const composite = `${tokenId}__${eventKey}`;
    if (map[composite]) return false;
    map[composite] = Date.now();
    window.QLStorage.saveNotifiedEvents(map);
    return true;
  }

  function notifyTokenEvent(token, eventKey, title, message, type = 'info') {
    if (!token || !markEventOnce(token.id, eventKey)) return;
    addNotification({
      title,
      message,
      type,
      tokenNumber: token.tokenNumber,
      showToastAlert: true
    });
    sendBrowserNotification(title, message, `ql-${token.id}-${eventKey}`);
  }

  function evaluateQueueNotifications(token, peopleAhead, serviceName) {
    if (!token) return;
    if (token.status === 'Now Serving') {
      notifyTokenEvent(
        token,
        'now_serving',
        `Token ${token.tokenNumber} is Now Being Served!`,
        `Please proceed to the ${serviceName || 'service'} counter immediately.`,
        'success'
      );
    } else if (token.status === 'Almost Your Turn') {
      notifyTokenEvent(
        token,
        'almost_turn',
        `Your Turn is Approaching (${token.tokenNumber})`,
        `Only ${peopleAhead} ${peopleAhead === 1 ? 'person' : 'people'} ahead for ${serviceName || 'your service'}.`,
        'warning'
      );
    } else if (token.status === 'Waiting' && peopleAhead === 3) {
      notifyTokenEvent(
        token,
        'three_ahead',
        `Only 3 People Ahead (${token.tokenNumber})`,
        `Your queue is moving quickly. Please stay nearby.`,
        'info'
      );
    }
  }

  function markAllRead() {
    const list = window.QLStorage.getNotifications().map((n) => ({ ...n, read: true }));
    window.QLStorage.saveNotifications(list);
    renderNotificationUI();
  }

  function clearNotifications() {
    window.QLStorage.saveNotifications([]);
    renderNotificationUI();
  }

  function renderNotificationUI() {
    const badges = document.querySelectorAll('[data-notif-count]');
    const lists = document.querySelectorAll('[data-notif-list]');
    const items = window.QLStorage.getNotifications();
    const unreadCount = items.filter((i) => !i.read).length;

    badges.forEach((badge) => {
      badge.textContent = unreadCount;
      badge.classList.toggle('hidden', unreadCount === 0);
    });

    lists.forEach((container) => {
      if (!items.length) {
        container.innerHTML = `
          <div class="empty-state" style="padding: 2rem 1rem;">
            <i class="fa-regular fa-bell-slash" style="font-size: 1.5rem; margin-bottom: 0.5rem;"></i>
            <p style="font-size: 0.85rem;">No notifications yet</p>
          </div>
        `;
        return;
      }

      container.innerHTML = items.map((item) => {
        const timeStr = new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const iconMap = {
          success: 'fa-circle-check',
          warning: 'fa-hourglass-half',
          danger: 'fa-circle-xmark',
          info: 'fa-ticket'
        };
        return `
          <div class="notif-item ${item.read ? '' : 'unread'}">
            <div class="notif-item-icon">
              <i class="fa-solid ${iconMap[item.type] || 'fa-bell'}"></i>
            </div>
            <div style="flex:1; min-width:0;">
              <div style="font-weight: 600; color: var(--text-primary);">${escapeSafe(item.title)}</div>
              <div style="color: var(--text-secondary); font-size: 0.8rem; margin-top: 0.15rem;">${escapeSafe(item.message)}</div>
              <div style="color: var(--text-muted); font-size: 0.72rem; margin-top: 0.25rem;">${timeStr}</div>
            </div>
          </div>
        `;
      }).join('');
    });
  }

  function initNotificationBell() {
    document.querySelectorAll('[data-notif-toggle]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wrapper = btn.closest('.notif-wrapper');
        const dropdown = wrapper ? wrapper.querySelector('.notif-dropdown') : null;
        if (dropdown) {
          const willOpen = !dropdown.classList.contains('open');
          dropdown.classList.toggle('open', willOpen);
          if (willOpen) {
            markAllRead();
          }
        }
      });
    });

    document.querySelectorAll('[data-notif-clear]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearNotifications();
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.notif-wrapper')) {
        document.querySelectorAll('.notif-dropdown.open').forEach((d) => d.classList.remove('open'));
      }
    });

    renderNotificationUI();
  }

  window.QLNotify = {
    showToast,
    addNotification,
    getPermissionState,
    requestBrowserPermission,
    sendBrowserNotification,
    notifyTokenEvent,
    evaluateQueueNotifications,
    markAllRead,
    clearNotifications,
    renderNotificationUI,
    initNotificationBell
  };
})(window);
