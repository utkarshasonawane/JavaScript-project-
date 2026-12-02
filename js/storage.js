/**
 * QueueLess – LocalStorage Persistence & Cross-Tab Sync Layer
 * Manages businesses, services, tokens, counters, sessions, settings, and demo data.
 */
(function (window) {
  'use strict';

  const KEYS = {
    INITIALIZED: 'queueless_initialized',
    BUSINESSES: 'queueless_businesses',
    SERVICES: 'queueless_services',
    TOKENS: 'queueless_tokens',
    COUNTERS: 'queueless_counters',
    CUSTOMER_SESSION: 'queueless_customer_session',
    ADMIN_SESSION: 'queueless_admin_session',
    SETTINGS: 'queueless_settings',
    NOTIFICATIONS: 'queueless_notifications',
    NOTIFIED_EVENTS: 'queueless_notified_events'
  };

  const CATEGORIES = [
    { id: 'Hospitals & Clinics', label: 'Hospitals & Clinics', icon: 'fa-hospital' },
    { id: 'Salons & Beauty Parlours', label: 'Salons & Beauty Parlours', icon: 'fa-scissors' },
    { id: 'Banks', label: 'Banks', icon: 'fa-building-columns' },
    { id: 'Government Service Centres', label: 'Government Service Centres', icon: 'fa-landmark' },
    { id: 'Restaurants', label: 'Restaurants', icon: 'fa-utensils' },
    { id: 'Other Services', label: 'Other Services', icon: 'fa-briefcase' }
  ];

  const syncChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('queueless_sync_channel')
    : null;

  function getTodayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.error(`QLStorage read error for ${key}:`, err);
      return fallback;
    }
  }

  function safeWrite(key, value, broadcast = true) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (broadcast) {
        notifySync(key);
      }
      return true;
    } catch (err) {
      console.error(`QLStorage write error for ${key}:`, err);
      return false;
    }
  }

  function notifySync(key) {
    if (syncChannel) {
      try {
        syncChannel.postMessage({ key, timestamp: Date.now() });
      } catch (e) {
        // Ignore channel errors
      }
    }
    window.dispatchEvent(new CustomEvent('queueless:dataChanged', { detail: { key } }));
  }

  function onSync(callback) {
    window.addEventListener('storage', (e) => {
      if (e.key && e.key.startsWith('queueless_')) {
        callback(e.key);
      }
    });
    window.addEventListener('queueless:dataChanged', (e) => {
      callback(e.detail ? e.detail.key : 'all');
    });
    if (syncChannel) {
      syncChannel.addEventListener('message', (e) => {
        callback(e.data ? e.data.key : 'all');
      });
    }
  }

  function isoAtMinutesAgo(minsAgo) {
    return new Date(Date.now() - minsAgo * 60000).toISOString();
  }

  function buildDemoBusinesses() {
    return [
      {
        id: 'biz-citycare',
        name: 'CityCare General Hospital',
        category: 'Hospitals & Clinics',
        address: '240 Health Park Ave, Downtown',
        phone: '9876500101',
        openTime: '08:00',
        closeTime: '21:00',
        maxCapacity: 80,
        active: true,
        description: 'Multi-specialty outpatient clinic, dental care, and diagnostics.'
      },
      {
        id: 'biz-luxeglow',
        name: 'LuxeGlow Salon & Spa',
        category: 'Salons & Beauty Parlours',
        address: '18 Velvet Lane, Midtown Plaza',
        phone: '9876500202',
        openTime: '09:30',
        closeTime: '20:30',
        maxCapacity: 40,
        active: true,
        description: 'Hair styling, grooming, and rejuvenation skincare studio.'
      },
      {
        id: 'biz-metrobank',
        name: 'MetroTrust Bank – Main Branch',
        category: 'Banks',
        address: '55 Finance District Blvd',
        phone: '9876500303',
        openTime: '09:00',
        closeTime: '17:30',
        maxCapacity: 60,
        active: true,
        description: 'Retail banking, teller services, and personal loan advisory.'
      },
      {
        id: 'biz-civicone',
        name: 'CivicOne Seva Kendra',
        category: 'Government Service Centres',
        address: '101 Civic Center Road',
        phone: '9876500404',
        openTime: '09:00',
        closeTime: '18:00',
        maxCapacity: 100,
        active: true,
        description: 'Citizen identity services, permits, and document attestation.'
      },
      {
        id: 'biz-saffron',
        name: 'Saffron & Sage Bistro',
        category: 'Restaurants',
        address: '72 Riverwalk Promenade',
        phone: '9876500505',
        openTime: '11:00',
        closeTime: '23:00',
        maxCapacity: 50,
        active: true,
        description: 'Contemporary dining with virtual table & takeaway queues.'
      },
      {
        id: 'biz-quickfix',
        name: 'QuickFix Device & Auto Hub',
        category: 'Other Services',
        address: '309 Tech Park Arcade',
        phone: '9876500606',
        openTime: '10:00',
        closeTime: '20:00',
        maxCapacity: 35,
        active: true,
        description: 'Express smartphone diagnostics and warranty service desk.'
      }
    ];
  }

  function buildDemoServices() {
    return [
      {
        id: 'srv-gen-consult',
        businessId: 'biz-citycare',
        name: 'General Consultation',
        prefix: 'A',
        avgDuration: 5,
        maxCapacity: 35,
        active: true,
        description: 'Primary physician consultation & vitals check.'
      },
      {
        id: 'srv-dental',
        businessId: 'biz-citycare',
        name: 'Dental Care',
        prefix: 'D',
        avgDuration: 15,
        maxCapacity: 20,
        active: true,
        description: 'Routine dental screening and hygiene.'
      },
      {
        id: 'srv-diagnostics',
        businessId: 'biz-citycare',
        name: 'Lab & Diagnostics',
        prefix: 'L',
        avgDuration: 8,
        maxCapacity: 25,
        active: true,
        description: 'Blood work, ECG, and imaging sample collection.'
      },
      {
        id: 'srv-haircut',
        businessId: 'biz-luxeglow',
        name: 'Haircut & Styling',
        prefix: 'H',
        avgDuration: 20,
        maxCapacity: 20,
        active: true,
        description: 'Signature haircut, wash, and blow-dry.'
      },
      {
        id: 'srv-facial',
        businessId: 'biz-luxeglow',
        name: 'Facial & Skincare',
        prefix: 'F',
        avgDuration: 25,
        maxCapacity: 15,
        active: true,
        description: 'Hydrating facial and skin wellness treatment.'
      },
      {
        id: 'srv-teller',
        businessId: 'biz-metrobank',
        name: 'Cash Counter & Teller',
        prefix: 'B',
        avgDuration: 6,
        maxCapacity: 35,
        active: true,
        description: 'Deposits, withdrawals, and demand drafts.'
      },
      {
        id: 'srv-loans',
        businessId: 'biz-metrobank',
        name: 'Account & Loan Desk',
        prefix: 'K',
        avgDuration: 15,
        maxCapacity: 20,
        active: true,
        description: 'New account KYC and personal/home loan consultation.'
      },
      {
        id: 'srv-passport',
        businessId: 'biz-civicone',
        name: 'ID & Passport Desk',
        prefix: 'G',
        avgDuration: 10,
        maxCapacity: 50,
        active: true,
        description: 'Biometric enrollment and ID card renewals.'
      },
      {
        id: 'srv-docs',
        businessId: 'biz-civicone',
        name: 'Document Verification',
        prefix: 'V',
        avgDuration: 8,
        maxCapacity: 40,
        active: true,
        description: 'Certificate attestation and official stamps.'
      },
      {
        id: 'srv-table',
        businessId: 'biz-saffron',
        name: 'Table Check-In',
        prefix: 'R',
        avgDuration: 10,
        maxCapacity: 30,
        active: true,
        description: 'Dine-in party seating queue for 2–6 guests.'
      },
      {
        id: 'srv-takeaway',
        businessId: 'biz-saffron',
        name: 'Express Takeaway Pickup',
        prefix: 'T',
        avgDuration: 5,
        maxCapacity: 20,
        active: true,
        description: 'Counter pickup for pre-ordered meals.'
      },
      {
        id: 'srv-repair',
        businessId: 'biz-quickfix',
        name: 'Express Device Repair',
        prefix: 'E',
        avgDuration: 12,
        maxCapacity: 20,
        active: true,
        description: 'Screen, battery, and diagnostics check-in.'
      }
    ];
  }

  function buildDemoTokens() {
    const today = getTodayKey();
    return [
      // CityCare General Consultation (Prefix A) - 2 Completed, 1 Now Serving (A-020), 4 Waiting/Almost (A-021..A-024)
      {
        id: 'tok-demo-1',
        tokenNumber: 'A-018',
        sequence: 18,
        queueOrder: 18,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Ananya Verma',
        customerPhone: '9811223344',
        status: 'Completed',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(140),
        calledAt: isoAtMinutesAgo(125),
        completedAt: isoAtMinutesAgo(118),
        dateKey: today
      },
      {
        id: 'tok-demo-2',
        tokenNumber: 'A-019',
        sequence: 19,
        queueOrder: 19,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Vikram Nair',
        customerPhone: '9822334455',
        status: 'Completed',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(110),
        calledAt: isoAtMinutesAgo(95),
        completedAt: isoAtMinutesAgo(89),
        dateKey: today
      },
      {
        id: 'tok-demo-3',
        tokenNumber: 'A-020',
        sequence: 20,
        queueOrder: 20,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Meera Kapoor',
        customerPhone: '9833445566',
        status: 'Now Serving',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(55),
        calledAt: isoAtMinutesAgo(3),
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-4',
        tokenNumber: 'A-021',
        sequence: 21,
        queueOrder: 21,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Arjun Mehta',
        customerPhone: '9844556677',
        status: 'Almost Your Turn',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(40),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-5',
        tokenNumber: 'A-022',
        sequence: 22,
        queueOrder: 22,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Priya Iyer',
        customerPhone: '9855667788',
        status: 'Almost Your Turn',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(28),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-6',
        tokenNumber: 'A-023',
        sequence: 23,
        queueOrder: 23,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Rohan Malhotra',
        customerPhone: '9866778899',
        status: 'Waiting',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(18),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-7',
        tokenNumber: 'A-024',
        sequence: 24,
        queueOrder: 24,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Sneha Kulkarni',
        customerPhone: '9877889900',
        status: 'Waiting',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(9),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      // Cancelled example
      {
        id: 'tok-demo-8',
        tokenNumber: 'A-017',
        sequence: 17,
        queueOrder: 17,
        businessId: 'biz-citycare',
        serviceId: 'srv-gen-consult',
        customerName: 'Karan Joshi',
        customerPhone: '9800112233',
        status: 'Cancelled',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(160),
        calledAt: null,
        completedAt: null,
        cancelledAt: isoAtMinutesAgo(145),
        dateKey: today
      },
      // LuxeGlow Salon
      {
        id: 'tok-demo-9',
        tokenNumber: 'H-004',
        sequence: 4,
        queueOrder: 4,
        businessId: 'biz-luxeglow',
        serviceId: 'srv-haircut',
        customerName: 'Neha Sharma',
        customerPhone: '9911223344',
        status: 'Now Serving',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(45),
        calledAt: isoAtMinutesAgo(8),
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-10',
        tokenNumber: 'H-005',
        sequence: 5,
        queueOrder: 5,
        businessId: 'biz-luxeglow',
        serviceId: 'srv-haircut',
        customerName: 'Kabir Bose',
        customerPhone: '9922334455',
        status: 'Almost Your Turn',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(20),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      // MetroTrust Bank
      {
        id: 'tok-demo-11',
        tokenNumber: 'B-011',
        sequence: 11,
        queueOrder: 11,
        businessId: 'biz-metrobank',
        serviceId: 'srv-teller',
        customerName: 'Suresh Menon',
        customerPhone: '9711223344',
        status: 'Completed',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(75),
        calledAt: isoAtMinutesAgo(68),
        completedAt: isoAtMinutesAgo(61),
        dateKey: today
      },
      {
        id: 'tok-demo-12',
        tokenNumber: 'B-012',
        sequence: 12,
        queueOrder: 12,
        businessId: 'biz-metrobank',
        serviceId: 'srv-teller',
        customerName: 'Divya Rao',
        customerPhone: '9722334455',
        status: 'Now Serving',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(32),
        calledAt: isoAtMinutesAgo(2),
        completedAt: null,
        dateKey: today
      },
      {
        id: 'tok-demo-13',
        tokenNumber: 'B-013',
        sequence: 13,
        queueOrder: 13,
        businessId: 'biz-metrobank',
        serviceId: 'srv-teller',
        customerName: 'Amit Patel',
        customerPhone: '9733445566',
        status: 'Almost Your Turn',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(14),
        calledAt: null,
        completedAt: null,
        dateKey: today
      },
      // Saffron & Sage Bistro
      {
        id: 'tok-demo-14',
        tokenNumber: 'R-008',
        sequence: 8,
        queueOrder: 8,
        businessId: 'biz-saffron',
        serviceId: 'srv-table',
        customerName: 'Ishaan Gupta',
        customerPhone: '9611223344',
        status: 'Waiting',
        skippedCount: 0,
        createdAt: isoAtMinutesAgo(12),
        calledAt: null,
        completedAt: null,
        dateKey: today
      }
    ];
  }

  function buildDemoCounters() {
    const today = getTodayKey();
    return {
      [`biz-citycare__srv-gen-consult__${today}`]: 24,
      [`biz-luxeglow__srv-haircut__${today}`]: 5,
      [`biz-metrobank__srv-teller__${today}`]: 13,
      [`biz-saffron__srv-table__${today}`]: 8
    };
  }

  function getDefaultSettings() {
    return {
      theme: 'light',
      demoMode: true,
      notificationsEnabled: false,
      almostTurnThreshold: 2
    };
  }

  function seedDemoData(preserveTheme = true) {
    const currentSettings = safeRead(KEYS.SETTINGS, getDefaultSettings());
    const theme = preserveTheme && currentSettings.theme ? currentSettings.theme : 'light';

    safeWrite(KEYS.BUSINESSES, buildDemoBusinesses(), false);
    safeWrite(KEYS.SERVICES, buildDemoServices(), false);
    safeWrite(KEYS.TOKENS, buildDemoTokens(), false);
    safeWrite(KEYS.COUNTERS, buildDemoCounters(), false);
    safeWrite(KEYS.SETTINGS, { ...getDefaultSettings(), theme, demoMode: true }, false);
    safeWrite(KEYS.NOTIFICATIONS, [
      {
        id: 'notif-welcome',
        title: 'Demo Environment Ready',
        message: 'Sample businesses, services, and active queue tokens are loaded.',
        type: 'info',
        tokenNumber: 'A-020',
        createdAt: new Date().toISOString(),
        read: false
      }
    ], false);
    safeWrite(KEYS.NOTIFIED_EVENTS, {}, false);
    localStorage.setItem(KEYS.INITIALIZED, 'true');
    notifySync('all');
  }

  function clearAllDemoData() {
    const currentSettings = safeRead(KEYS.SETTINGS, getDefaultSettings());
    safeWrite(KEYS.TOKENS, [], false);
    safeWrite(KEYS.COUNTERS, {}, false);
    safeWrite(KEYS.NOTIFICATIONS, [], false);
    safeWrite(KEYS.NOTIFIED_EVENTS, {}, false);
    localStorage.removeItem(KEYS.CUSTOMER_SESSION);
    safeWrite(KEYS.SETTINGS, { ...currentSettings, demoMode: false }, false);
    localStorage.setItem(KEYS.INITIALIZED, 'true');
    notifySync('all');
  }

  function init() {
    const initialized = localStorage.getItem(KEYS.INITIALIZED);
    if (!initialized) {
      seedDemoData(false);
    }
  }

  // Public API
  window.QLStorage = {
    KEYS,
    CATEGORIES,
    init,
    seedDemoData,
    clearAllDemoData,
    getTodayKey,
    onSync,
    notifySync,

    getBusinesses: () => safeRead(KEYS.BUSINESSES, []),
    saveBusinesses: (list) => safeWrite(KEYS.BUSINESSES, list),

    getServices: () => safeRead(KEYS.SERVICES, []),
    saveServices: (list) => safeWrite(KEYS.SERVICES, list),

    getTokens: () => safeRead(KEYS.TOKENS, []),
    saveTokens: (list) => safeWrite(KEYS.TOKENS, list),

    getCounters: () => safeRead(KEYS.COUNTERS, {}),
    saveCounters: (map) => safeWrite(KEYS.COUNTERS, map),

    getCustomerSession: () => safeRead(KEYS.CUSTOMER_SESSION, null),
    saveCustomerSession: (session) => safeWrite(KEYS.CUSTOMER_SESSION, session),
    clearCustomerSession: () => {
      localStorage.removeItem(KEYS.CUSTOMER_SESSION);
      notifySync(KEYS.CUSTOMER_SESSION);
    },

    getAdminSession: () => safeRead(KEYS.ADMIN_SESSION, null),
    saveAdminSession: (session) => safeWrite(KEYS.ADMIN_SESSION, session),
    clearAdminSession: () => {
      localStorage.removeItem(KEYS.ADMIN_SESSION);
      notifySync(KEYS.ADMIN_SESSION);
    },

    getSettings: () => safeRead(KEYS.SETTINGS, getDefaultSettings()),
    saveSettings: (settings) => safeWrite(KEYS.SETTINGS, settings),

    getNotifications: () => safeRead(KEYS.NOTIFICATIONS, []),
    saveNotifications: (list) => safeWrite(KEYS.NOTIFICATIONS, list),

    getNotifiedEvents: () => safeRead(KEYS.NOTIFIED_EVENTS, {}),
    saveNotifiedEvents: (map) => safeWrite(KEYS.NOTIFIED_EVENTS, map)
  };

  init();
})(window);
