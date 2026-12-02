/**
 * QueueLess – Smart Queue Management Engine
 * Handles token generation, sequential counters, waiting time calculations,
 * duplicate prevention, queue progression (Call Next, Complete, Skip, Cancel),
 * and real-time analytics aggregation.
 */
(function (window) {
  'use strict';

  const ACTIVE_STATUSES = ['Waiting', 'Almost Your Turn', 'Now Serving'];
  const WAITING_STATUSES = ['Waiting', 'Almost Your Turn'];

  function normalizePhone(phone) {
    return String(phone || '').replace(/\D/g, '').slice(-10);
  }

  function validateCustomerInput(name, phone) {
    const cleanName = String(name || '').trim();
    const digits = String(phone || '').replace(/\D/g, '');
    if (cleanName.length < 2) {
      return { valid: false, field: 'name', message: 'Please enter a valid customer name (at least 2 characters).' };
    }
    if (!/^[a-zA-Z\s.'-]{2,60}$/.test(cleanName)) {
      return { valid: false, field: 'name', message: 'Name should contain only letters, spaces, and basic punctuation.' };
    }
    if (digits.length < 10 || digits.length > 15) {
      return { valid: false, field: 'phone', message: 'Please enter a valid 10-digit mobile number.' };
    }
    return { valid: true, cleanName, cleanPhone: digits };
  }

  function getBusinessById(businessId) {
    return window.QLStorage.getBusinesses().find((b) => b.id === businessId) || null;
  }

  function getServiceById(serviceId) {
    return window.QLStorage.getServices().find((s) => s.id === serviceId) || null;
  }

  function getServicesForBusiness(businessId, activeOnly = false) {
    return window.QLStorage.getServices().filter(
      (s) => s.businessId === businessId && (!activeOnly || s.active)
    );
  }

  function isBusinessWithinHours(business) {
    if (!business || !business.openTime || !business.closeTime) return true;
    const now = new Date();
    const curMins = now.getHours() * 60 + now.getMinutes();
    const [oh, om] = business.openTime.split(':').map(Number);
    const [ch, cm] = business.closeTime.split(':').map(Number);
    const openMins = oh * 60 + om;
    const closeMins = ch * 60 + cm;
    if (closeMins < openMins) {
      return curMins >= openMins || curMins <= closeMins;
    }
    return curMins >= openMins && curMins <= closeMins;
  }

  function getServiceActiveCount(serviceId, dateKey = window.QLStorage.getTodayKey()) {
    return window.QLStorage.getTokens().filter(
      (t) => t.serviceId === serviceId && t.dateKey === dateKey && ACTIVE_STATUSES.includes(t.status)
    ).length;
  }

  function getBusinessActiveCount(businessId, dateKey = window.QLStorage.getTodayKey()) {
    return window.QLStorage.getTokens().filter(
      (t) => t.businessId === businessId && t.dateKey === dateKey && ACTIVE_STATUSES.includes(t.status)
    ).length;
  }

  function getServiceWaitingCount(serviceId, dateKey = window.QLStorage.getTodayKey()) {
    return window.QLStorage.getTokens().filter(
      (t) => t.serviceId === serviceId && t.dateKey === dateKey && WAITING_STATUSES.includes(t.status)
    ).length;
  }

  function formatTokenNumber(prefix, seq) {
    const cleanPrefix = (prefix || 'Q').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'Q';
    return `${cleanPrefix}-${String(seq).padStart(3, '0')}`;
  }

  /**
   * Recalculates positions, statuses (Almost Your Turn vs Waiting), and triggers alerts
   * for a specific business & service queue.
   */
  function recalculateQueue(businessId, serviceId, options = { notify: true }) {
    const today = window.QLStorage.getTodayKey();
    const tokens = window.QLStorage.getTokens();
    const service = getServiceById(serviceId);
    const settings = window.QLStorage.getSettings();
    const threshold = Number(settings.almostTurnThreshold ?? 2);

    const nowServing = tokens.find(
      (t) => t.businessId === businessId &&
        t.serviceId === serviceId &&
        t.dateKey === today &&
        t.status === 'Now Serving'
    );

    const waitingList = tokens
      .filter(
        (t) => t.businessId === businessId &&
          t.serviceId === serviceId &&
          t.dateKey === today &&
          WAITING_STATUSES.includes(t.status)
      )
      .sort((a, b) => (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence));

    const hasServing = Boolean(nowServing);
    const updatedMap = {};

    waitingList.forEach((tok, idx) => {
      const peopleAhead = idx + (hasServing ? 1 : 0);
      const nextStatus = peopleAhead <= threshold ? 'Almost Your Turn' : 'Waiting';
      updatedMap[tok.id] = {
        ...tok,
        status: nextStatus,
        peopleAheadSnapshot: peopleAhead,
        estimatedWaitSnapshot: peopleAhead * (service ? Number(service.avgDuration) : 10)
      };
    });

    const nextTokens = tokens.map((t) => updatedMap[t.id] || t);
    window.QLStorage.saveTokens(nextTokens);

    if (options.notify && window.QLNotify) {
      if (nowServing) {
        window.QLNotify.evaluateQueueNotifications(nowServing, 0, service ? service.name : '');
      }
      waitingList.forEach((tok) => {
        const u = updatedMap[tok.id];
        if (u) {
          window.QLNotify.evaluateQueueNotifications(u, u.peopleAheadSnapshot, service ? service.name : '');
        }
      });
    }

    return nextTokens;
  }

  /**
   * Generates a unique sequential digital token for a customer and service.
   */
  function generateToken({ customerName, customerPhone, businessId, serviceId, source = 'customer' }) {
    const validation = validateCustomerInput(customerName, customerPhone);
    if (!validation.valid) {
      return { success: false, error: validation.message, field: validation.field };
    }

    const business = getBusinessById(businessId);
    if (!business) {
      return { success: false, error: 'Selected business could not be found.' };
    }
    if (!business.active) {
      return { success: false, error: `${business.name} is currently inactive or paused.` };
    }

    const service = getServiceById(serviceId);
    if (!service || service.businessId !== businessId) {
      return { success: false, error: 'Please select a valid service for this business.' };
    }
    if (!service.active) {
      return { success: false, error: `${service.name} is currently deactivated.` };
    }

    const today = window.QLStorage.getTodayKey();
    const tokens = window.QLStorage.getTokens();
    const normPhone = normalizePhone(validation.cleanPhone);

    // Rule 8: Prevent duplicate active tokens for same customer and service
    const duplicate = tokens.find(
      (t) =>
        t.dateKey === today &&
        t.serviceId === serviceId &&
        ACTIVE_STATUSES.includes(t.status) &&
        normalizePhone(t.customerPhone) === normPhone
    );
    if (duplicate) {
      return {
        success: false,
        duplicateToken: duplicate,
        error: `Active token ${duplicate.tokenNumber} already exists for this mobile number in ${service.name}.`
      };
    }

    // Check queue capacities
    const srvActive = getServiceActiveCount(serviceId, today);
    if (srvActive >= Number(service.maxCapacity || 50)) {
      return {
        success: false,
        error: `${service.name} has reached its maximum active queue capacity (${service.maxCapacity}).`
      };
    }

    const bizActive = getBusinessActiveCount(businessId, today);
    if (bizActive >= Number(business.maxCapacity || 100)) {
      return {
        success: false,
        error: `${business.name} has reached its daily queue capacity (${business.maxCapacity}).`
      };
    }

    // Increment sequential counter for (businessId, serviceId, today)
    const counters = window.QLStorage.getCounters();
    const counterKey = `${businessId}__${serviceId}__${today}`;
    const existingMaxSeq = tokens
      .filter((t) => t.businessId === businessId && t.serviceId === serviceId && t.dateKey === today)
      .reduce((max, t) => Math.max(max, Number(t.sequence) || 0), 0);
    const nextSeq = Math.max(Number(counters[counterKey]) || 0, existingMaxSeq) + 1;
    counters[counterKey] = nextSeq;
    window.QLStorage.saveCounters(counters);

    const existingMaxOrder = tokens
      .filter((t) => t.businessId === businessId && t.serviceId === serviceId && t.dateKey === today)
      .reduce((max, t) => Math.max(max, Number(t.queueOrder) || 0), 0);

    const tokenNumber = formatTokenNumber(service.prefix, nextSeq);
    const newToken = {
      id: 'tok-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      tokenNumber,
      sequence: nextSeq,
      queueOrder: Math.max(nextSeq, existingMaxOrder + 1),
      businessId,
      serviceId,
      customerName: validation.cleanName,
      customerPhone: validation.cleanPhone,
      status: 'Waiting',
      skippedCount: 0,
      source,
      createdAt: new Date().toISOString(),
      calledAt: null,
      completedAt: null,
      dateKey: today
    };

    tokens.push(newToken);
    window.QLStorage.saveTokens(tokens);

    // Recalculate queue positions & statuses
    const updatedTokens = recalculateQueue(businessId, serviceId, { notify: false });
    const savedToken = updatedTokens.find((t) => t.id === newToken.id) || newToken;
    const live = getTokenLiveStats(savedToken);

    if (source === 'customer') {
      window.QLStorage.saveCustomerSession({
        name: validation.cleanName,
        phone: validation.cleanPhone,
        activeTokenId: savedToken.id,
        savedAt: new Date().toISOString()
      });
    }

    if (window.QLNotify) {
      window.QLNotify.notifyTokenEvent(
        savedToken,
        'generated',
        `Token ${savedToken.tokenNumber} Generated`,
        `${service.name} at ${business.name}. People ahead: ${live.peopleAhead} • Est. wait: ${live.estimatedWait} mins.`,
        'success'
      );
      if (live.peopleAhead <= 2) {
        window.QLNotify.evaluateQueueNotifications(savedToken, live.peopleAhead, service.name);
      }
    }

    return { success: true, token: savedToken, live };
  }

  /**
   * Computes live queue position, current serving token, waiting time, and progress %.
   */
  function getTokenLiveStats(tokenOrId) {
    const tokens = window.QLStorage.getTokens();
    const token = typeof tokenOrId === 'string'
      ? tokens.find((t) => t.id === tokenOrId || t.tokenNumber.toUpperCase() === tokenOrId.toUpperCase())
      : tokens.find((t) => t.id === tokenOrId?.id) || tokenOrId;

    if (!token) return null;

    const business = getBusinessById(token.businessId);
    const service = getServiceById(token.serviceId);
    const avgDuration = service ? Number(service.avgDuration) : 10;

    const serviceTokensToday = tokens.filter(
      (t) => t.businessId === token.businessId &&
        t.serviceId === token.serviceId &&
        t.dateKey === token.dateKey
    );

    const currentServing = serviceTokensToday.find((t) => t.status === 'Now Serving') || null;
    const waitingQueue = serviceTokensToday
      .filter((t) => WAITING_STATUSES.includes(t.status))
      .sort((a, b) => (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence));

    let peopleAhead = 0;
    let queuePosition = 0;
    let progressPercent = 10;

    if (token.status === 'Now Serving') {
      peopleAhead = 0;
      queuePosition = 0;
      progressPercent = 85;
    } else if (token.status === 'Completed') {
      peopleAhead = 0;
      queuePosition = 0;
      progressPercent = 100;
    } else if (token.status === 'Cancelled') {
      peopleAhead = 0;
      queuePosition = 0;
      progressPercent = 0;
    } else {
      const idx = waitingQueue.findIndex((t) => t.id === token.id);
      const safeIdx = idx >= 0 ? idx : waitingQueue.length;
      peopleAhead = safeIdx + (currentServing ? 1 : 0);
      queuePosition = safeIdx + 1;
      const totalQueueLen = Math.max(waitingQueue.length + (currentServing ? 1 : 0), 1);
      progressPercent = Math.max(12, Math.min(80, Math.round(((totalQueueLen - peopleAhead) / totalQueueLen) * 75) + 12));
    }

    const estimatedWait = peopleAhead * avgDuration;

    return {
      token,
      business,
      service,
      currentServing,
      waitingQueue,
      peopleAhead,
      queuePosition,
      estimatedWait,
      avgDuration,
      progressPercent
    };
  }

  /**
   * Calls the next waiting token into "Now Serving".
   * Completes any currently serving token in that exact service queue first.
   */
  function callNextToken(businessId = 'all', serviceId = 'all') {
    const today = window.QLStorage.getTodayKey();
    let tokens = window.QLStorage.getTokens();

    const waitingCandidates = tokens
      .filter((t) => {
        if (t.dateKey !== today || !WAITING_STATUSES.includes(t.status)) return false;
        if (businessId !== 'all' && t.businessId !== businessId) return false;
        if (serviceId !== 'all' && t.serviceId !== serviceId) return false;
        return true;
      })
      .sort((a, b) => {
        // Prioritize almost-turn / earliest queueOrder across selected scope
        const orderDiff = (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence);
        if (orderDiff !== 0) return orderDiff;
        return new Date(a.createdAt) - new Date(b.createdAt);
      });

    if (!waitingCandidates.length) {
      // Check if there is a Now Serving token we can complete if no one is waiting
      const servingOnly = tokens.find(
        (t) =>
          t.dateKey === today &&
          t.status === 'Now Serving' &&
          (businessId === 'all' || t.businessId === businessId) &&
          (serviceId === 'all' || t.serviceId === serviceId)
      );
      if (servingOnly) {
        return {
          success: false,
          hasServingOnly: true,
          servingToken: servingOnly,
          error: `No waiting tokens left. ${servingOnly.tokenNumber} is currently being served.`
        };
      }
      return { success: false, error: 'No waiting customers in the selected queue.' };
    }

    const nextToken = waitingCandidates[0];
    const nowIso = new Date().toISOString();

    // Complete any current Now Serving token in that same service queue
    tokens = tokens.map((t) => {
      if (
        t.dateKey === today &&
        t.businessId === nextToken.businessId &&
        t.serviceId === nextToken.serviceId &&
        t.status === 'Now Serving'
      ) {
        return { ...t, status: 'Completed', completedAt: nowIso };
      }
      if (t.id === nextToken.id) {
        return { ...t, status: 'Now Serving', calledAt: nowIso };
      }
      return t;
    });

    window.QLStorage.saveTokens(tokens);
    const recalculated = recalculateQueue(nextToken.businessId, nextToken.serviceId, { notify: true });
    const served = recalculated.find((t) => t.id === nextToken.id);
    return { success: true, token: served };
  }

  /**
   * Moves a specific waiting token directly to "Now Serving".
   */
  function serveSpecificToken(tokenId) {
    const tokens = window.QLStorage.getTokens();
    const target = tokens.find((t) => t.id === tokenId);
    if (!target) return { success: false, error: 'Token not found.' };
    if (target.status === 'Completed' || target.status === 'Cancelled') {
      return { success: false, error: `Cannot serve a ${target.status.toLowerCase()} token.` };
    }

    const nowIso = new Date().toISOString();
    const updated = tokens.map((t) => {
      if (
        t.id !== target.id &&
        t.dateKey === target.dateKey &&
        t.businessId === target.businessId &&
        t.serviceId === target.serviceId &&
        t.status === 'Now Serving'
      ) {
        return { ...t, status: 'Completed', completedAt: nowIso };
      }
      if (t.id === target.id) {
        return { ...t, status: 'Now Serving', calledAt: nowIso };
      }
      return t;
    });

    window.QLStorage.saveTokens(updated);
    const recalculated = recalculateQueue(target.businessId, target.serviceId, { notify: true });
    return { success: true, token: recalculated.find((t) => t.id === target.id) };
  }

  /**
   * Marks a token as Completed and recalculates queue.
   */
  function completeToken(tokenId) {
    const tokens = window.QLStorage.getTokens();
    const target = tokens.find((t) => t.id === tokenId);
    if (!target) return { success: false, error: 'Token not found.' };

    const nowIso = new Date().toISOString();
    const updated = tokens.map((t) =>
      t.id === tokenId
        ? { ...t, status: 'Completed', completedAt: nowIso, calledAt: t.calledAt || nowIso }
        : t
    );

    window.QLStorage.saveTokens(updated);
    recalculateQueue(target.businessId, target.serviceId, { notify: true });
    return { success: true, token: { ...target, status: 'Completed' } };
  }

  /**
   * Skips a token: moves a Now Serving or front Waiting token back behind the next waiting customer(s)
   * and recalculates queue positions.
   */
  function skipToken(tokenId) {
    const tokens = window.QLStorage.getTokens();
    const target = tokens.find((t) => t.id === tokenId);
    if (!target) return { success: false, error: 'Token not found.' };
    if (target.status === 'Completed' || target.status === 'Cancelled') {
      return { success: false, error: `Cannot skip a ${target.status.toLowerCase()} token.` };
    }

    const othersWaiting = tokens
      .filter(
        (t) =>
          t.id !== target.id &&
          t.dateKey === target.dateKey &&
          t.businessId === target.businessId &&
          t.serviceId === target.serviceId &&
          WAITING_STATUSES.includes(t.status)
      )
      .sort((a, b) => (a.queueOrder ?? a.sequence) - (b.queueOrder ?? b.sequence));

    // Place skipped token 2 positions back (or at the end if fewer waiting)
    let newOrder;
    if (othersWaiting.length === 0) {
      newOrder = (target.queueOrder ?? target.sequence) + 1;
    } else if (othersWaiting.length === 1) {
      newOrder = (othersWaiting[0].queueOrder ?? othersWaiting[0].sequence) + 1;
    } else {
      const anchor = othersWaiting[Math.min(1, othersWaiting.length - 1)];
      const afterAnchor = othersWaiting[2];
      if (afterAnchor) {
        newOrder = ((anchor.queueOrder ?? anchor.sequence) + (afterAnchor.queueOrder ?? afterAnchor.sequence)) / 2;
      } else {
        newOrder = (anchor.queueOrder ?? anchor.sequence) + 1;
      }
    }

    const updated = tokens.map((t) =>
      t.id === tokenId
        ? {
            ...t,
            status: 'Waiting',
            calledAt: null,
            queueOrder: newOrder,
            skippedCount: (t.skippedCount || 0) + 1
          }
        : t
    );

    window.QLStorage.saveTokens(updated);
    recalculateQueue(target.businessId, target.serviceId, { notify: true });

    if (window.QLNotify) {
      window.QLNotify.addNotification({
        title: `Token ${target.tokenNumber} Skipped`,
        message: `${target.customerName} was moved back in the queue.`,
        type: 'warning',
        tokenNumber: target.tokenNumber
      });
    }

    return { success: true };
  }

  /**
   * Cancels a token and updates remaining waiting positions & times.
   */
  function cancelToken(tokenId, cancelledBy = 'customer') {
    const tokens = window.QLStorage.getTokens();
    const target = tokens.find((t) => t.id === tokenId);
    if (!target) return { success: false, error: 'Token not found.' };
    if (target.status === 'Completed' || target.status === 'Cancelled') {
      return { success: false, error: `Token is already ${target.status.toLowerCase()}.` };
    }

    const updated = tokens.map((t) =>
      t.id === tokenId
        ? { ...t, status: 'Cancelled', cancelledAt: new Date().toISOString() }
        : t
    );

    window.QLStorage.saveTokens(updated);
    recalculateQueue(target.businessId, target.serviceId, { notify: true });

    if (window.QLNotify) {
      window.QLNotify.notifyTokenEvent(
        target,
        'cancelled',
        `Token ${target.tokenNumber} Cancelled`,
        cancelledBy === 'admin'
          ? 'This token was cancelled by the service desk.'
          : 'Your token has been cancelled and removed from the active queue.',
        'danger'
      );
    }

    return { success: true };
  }

  /**
   * Aggregates dashboard KPIs and chart datasets for today.
   */
  function getDashboardStats(businessId = 'all') {
    const today = window.QLStorage.getTodayKey();
    const allTokens = window.QLStorage.getTokens().filter(
      (t) => t.dateKey === today && (businessId === 'all' || t.businessId === businessId)
    );
    const services = window.QLStorage.getServices().filter(
      (s) => businessId === 'all' || s.businessId === businessId
    );

    const totalToday = allTokens.length;
    const waitingTokens = allTokens.filter((t) => WAITING_STATUSES.includes(t.status));
    const servingTokens = allTokens.filter((t) => t.status === 'Now Serving');
    const servedTokens = allTokens.filter((t) => t.status === 'Completed');
    const cancelledTokens = allTokens.filter((t) => t.status === 'Cancelled');

    // Average waiting time across currently waiting customers (or service avg if none waiting)
    let avgWaitTime = 0;
    if (waitingTokens.length > 0) {
      const totalWait = waitingTokens.reduce((sum, tok) => {
        const live = getTokenLiveStats(tok);
        return sum + (live ? live.estimatedWait : 0);
      }, 0);
      avgWaitTime = Math.round(totalWait / waitingTokens.length);
    } else if (servedTokens.length > 0) {
      const totalActual = servedTokens.reduce((sum, tok) => {
        if (tok.createdAt && tok.calledAt) {
          const mins = Math.max(1, Math.round((new Date(tok.calledAt) - new Date(tok.createdAt)) / 60000));
          return sum + mins;
        }
        const srv = getServiceById(tok.serviceId);
        return sum + (srv ? Number(srv.avgDuration) : 10);
      }, 0);
      avgWaitTime = Math.round(totalActual / servedTokens.length);
    }

    // Hourly distribution for today (8 AM - 8 PM + dynamic bounds)
    const hours = [];
    for (let h = 8; h <= 21; h++) hours.push(h);
    const hourlyLabels = hours.map((h) => {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12} ${suffix}`;
    });
    const hourlyMap = {};
    hours.forEach((h) => { hourlyMap[h] = 0; });
    allTokens.forEach((t) => {
      const hr = new Date(t.createdAt).getHours();
      if (hourlyMap[hr] !== undefined) hourlyMap[hr] += 1;
    });
    const hourlyCounts = hours.map((h) => hourlyMap[h]);

    const statusCounts = {
      Waiting: allTokens.filter((t) => t.status === 'Waiting').length,
      'Almost Your Turn': allTokens.filter((t) => t.status === 'Almost Your Turn').length,
      'Now Serving': servingTokens.length,
      Completed: servedTokens.length,
      Cancelled: cancelledTokens.length
    };

    const serviceBreakdown = services.map((s) => {
      const sToks = allTokens.filter((t) => t.serviceId === s.id);
      return {
        serviceId: s.id,
        name: s.name,
        total: sToks.length,
        waiting: sToks.filter((t) => WAITING_STATUSES.includes(t.status)).length,
        served: sToks.filter((t) => t.status === 'Completed').length
      };
    });

    return {
      totalToday,
      waitingCount: waitingTokens.length,
      servingCount: servingTokens.length,
      servedCount: servedTokens.length,
      cancelledCount: cancelledTokens.length,
      avgWaitTime,
      hourlyLabels,
      hourlyCounts,
      statusCounts,
      serviceBreakdown
    };
  }

  window.QLQueue = {
    ACTIVE_STATUSES,
    WAITING_STATUSES,
    normalizePhone,
    validateCustomerInput,
    getBusinessById,
    getServiceById,
    getServicesForBusiness,
    isBusinessWithinHours,
    getServiceActiveCount,
    getBusinessActiveCount,
    getServiceWaitingCount,
    formatTokenNumber,
    recalculateQueue,
    generateToken,
    getTokenLiveStats,
    callNextToken,
    serveSpecificToken,
    completeToken,
    skipToken,
    cancelToken,
    getDashboardStats
  };
})(window);
