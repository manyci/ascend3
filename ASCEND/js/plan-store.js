/* ASCEND — Personalized 30-Day Plan Persistence & Progression Store (LM.PlanStore).
   Prefix 'ascend.plans.v1' ensures Store.eraseAll() removes it cleanly while
   leaving 'ascend.state' schema v3 untouched for full backup compatibility. */
window.LM = window.LM || {};

(function () {
  const STORAGE_KEY = 'ascend.plans.v1';
  const MAX_PLANS_PER_USER = 12;
  const MAX_PROPOSALS_PER_USER = 20;
  const PLAN_TASK_XP = 15;
  const PLAN_DAY_BONUS_XP = 25;
  const ALL_MENTORS = ['barrett', 'chico', 'sean'];

  let cache = null;
  let activeUserOverride = null;
  const listeners = new Set();

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function genId(prefix) {
    const rnd = Math.random().toString(36).slice(2, 8);
    return String(prefix || 'pln') + '_' + Date.now().toString(36) + '_' + rnd;
  }

  function dateKeyNow() {
    return (LM.Game && LM.Game.dateKey) ? LM.Game.dateKey() : new Date().toISOString().slice(0, 10);
  }

  function addDays(key, offset) {
    if (LM.Game && LM.Game.addDays) return LM.Game.addDays(key, offset);
    const p = String(key).split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2]);
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function diffDays(a, b) {
    if (LM.Game && LM.Game.diffDays) return LM.Game.diffDays(a, b);
    const pa = String(a).split('-').map(Number);
    const pb = String(b).split('-').map(Number);
    const ua = Date.UTC(pa[0], pa[1] - 1, pa[2]);
    const ub = Date.UTC(pb[0], pb[1] - 1, pb[2]);
    return Math.round((ub - ua) / 86400000);
  }

  function getClientIdSafe() {
    if (LM.ChatStore && LM.ChatStore.getClientId) return LM.ChatStore.getClientId();
    return 'asc_default_user';
  }

  function getCurrentUserId() {
    if (activeUserOverride && typeof activeUserOverride === 'string') return activeUserOverride;
    return getClientIdSafe();
  }

  function defaultStore() {
    return { version: 1, users: {} };
  }

  function emptyBucket() {
    return { activePlanId: null, plans: {}, proposals: {} };
  }

  function ensureStore() {
    if (cache) return cache;
    let parsed = null;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (raw) parsed = JSON.parse(raw);
    } catch (e) {}
    if (!parsed || typeof parsed !== 'object' || !parsed.users || typeof parsed.users !== 'object') {
      cache = defaultStore();
    } else {
      cache = { version: 1, users: parsed.users };
    }
    return cache;
  }

  function persist() {
    if (!cache) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
      }
    } catch (e) {}
  }

  function notify() {
    listeners.forEach(fn => {
      try { fn(); } catch (e) {}
    });
  }

  function getBucket(userId) {
    const uid = userId || getCurrentUserId();
    const st = ensureStore();
    if (!st.users[uid] || typeof st.users[uid] !== 'object') {
      st.users[uid] = emptyBucket();
    }
    const b = st.users[uid];
    if (!b.plans || typeof b.plans !== 'object') b.plans = {};
    if (!b.proposals || typeof b.proposals !== 'object') b.proposals = {};
    return b;
  }

  function syncBucketToServer(userId) {
    if (typeof fetch !== 'function') return;
    const uid = userId || getCurrentUserId();
    const bucket = clone(getBucket(uid));
    try {
      fetch('/api/plan/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: uid, state: bucket })
      }).catch(() => {});
    } catch (e) {}
  }

  function normalizeMentors(list) {
    if (!Array.isArray(list)) return [];
    const set = new Set(list.filter(m => ALL_MENTORS.indexOf(m) >= 0));
    return ALL_MENTORS.filter(m => set.has(m));
  }

  function recomputeDayState(day) {
    const tasks = Array.isArray(day.tasks) ? day.tasks : [];
    day.estimatedTotalDuration = tasks.reduce((sum, t) => sum + (Number(t.estimatedDuration) || 0), 0);
    if (!tasks.length) {
      day.completionStatus = day.isRecovery ? (day.completionStatus === 'completed' ? 'completed' : 'pending') : 'pending';
      return;
    }
    const doneN = tasks.filter(t => t.completionStatus === 'completed').length;
    if (doneN === tasks.length) day.completionStatus = 'completed';
    else if (doneN > 0) day.completionStatus = 'in_progress';
    else day.completionStatus = 'pending';
  }

  function computeDayNumber(plan, refDateKey) {
    if (!plan || !plan.startDate) return 1;
    const today = refDateKey || (plan.status === 'paused' && plan.pausedAt ? plan.pausedAt : dateKeyNow());
    const offset = diffDays(plan.startDate, today) + 1;
    if (offset < 1) return 1;
    if (offset > (plan.durationDays || 30)) return plan.durationDays || 30;
    return offset;
  }

  function parseDuration(t) {
    const v = Number(t && (t.estimatedDuration != null ? t.estimatedDuration : t.estimatedDurationMinutes));
    return Number.isFinite(v) && v > 0 ? Math.max(1, Math.round(v)) : 5;
  }

  function parseInstructions(raw) {
    if (Array.isArray(raw)) return raw.map(x => String(x || '').trim()).filter(Boolean);
    if (typeof raw === 'string') {
      const s = raw.trim();
      if (!s) return [];
      const lines = s.split(/\r?\n|(?=\s*\d+[\).]\s+)/).map(x => x.trim()).filter(Boolean);
      return lines.length ? lines : [s];
    }
    return [];
  }

  function clonePlanWithFreshIds(rawPlan, opts) {
    opts = opts || {};
    const p = clone(rawPlan);
    const startDate = opts.startDate || p.startDate || dateKeyNow();
    const mentors = normalizeMentors(p.participatingMentorIds);
    const durationDays = 30;
    const days = Array.isArray(p.days) ? p.days.slice(0, 30) : [];
    const normDays = days.map((d, idx) => {
      const dayNum = idx + 1;
      const tasks = Array.isArray(d.tasks) ? d.tasks.map((t, ti) => ({
        id: t.id ? String(t.id) : genId('task_d' + dayNum + '_' + ti),
        title: String(t.title || ''),
        description: String(t.description || ''),
        category: String(t.category || 'habits'),
        mentorId: ALL_MENTORS.indexOf(t.mentorId) >= 0 ? t.mentorId : (mentors[0] || 'barrett'),
        estimatedDuration: parseDuration(t),
        instructions: parseInstructions(t.instructions),
        linkedExerciseId: t.linkedExerciseId ? String(t.linkedExerciseId) : null,
        completionStatus: opts.preserveCompletion && t.completionStatus === 'completed' ? 'completed' : 'pending',
        completedAt: opts.preserveCompletion && t.completionStatus === 'completed' ? (t.completedAt || null) : null,
        paidXp: opts.preserveCompletion ? Boolean(t.paidXp) : false
      })) : [];
      const dayObj = {
        dayNumber: dayNum,
        date: addDays(startDate, dayNum - 1),
        title: String(d.title || ('Day ' + dayNum)),
        description: String(d.description || ''),
        focusAreas: Array.isArray(d.focusAreas) ? d.focusAreas.map(String) : [],
        isRecovery: Boolean(d.isRecovery && !tasks.length),
        tasks: tasks,
        estimatedTotalDuration: 0,
        completionStatus: opts.preserveCompletion && d.completionStatus ? d.completionStatus : 'pending',
        perfectPaid: opts.preserveCompletion ? Boolean(d.perfectPaid) : false
      };
      recomputeDayState(dayObj);
      return dayObj;
    });

    return {
      id: opts.id || p.id || genId('plan'),
      userId: opts.userId || p.userId || getCurrentUserId(),
      threadId: opts.threadId || p.threadId || 'barrett',
      title: String(p.title || 'Personal 30-Day Plan'),
      description: String(p.description || ''),
      durationDays: durationDays,
      participatingMentorIds: mentors,
      createdAt: opts.createdAt || p.createdAt || Date.now(),
      approvedAt: opts.approvedAt !== undefined ? opts.approvedAt : (p.approvedAt || null),
      startDate: startDate,
      status: opts.status || p.status || 'active',
      currentDay: computeDayNumber({ startDate: startDate, durationDays: durationDays }, opts.refDateKey),
      version: Math.max(1, Number(opts.version != null ? opts.version : p.version) || 1),
      goals: clone(opts.goals || p.goals || { summary: '', mainObjectives: p.mainObjectives || [], focusAreas: p.focusAreas || [] }),
      preferences: clone(opts.preferences || p.preferences || {}),
      days: normDays,
      historyLog: Array.isArray(p.historyLog) ? clone(p.historyLog) : []
    };
  }

  function mergeActiveRevisionClient(basePlan, revisedPlan, editingMentors, addMentors, refDateKey) {
    const merged = clone(basePlan);
    const curDay = computeDayNumber(basePlan, refDateKey);
    const editSet = new Set(normalizeMentors(editingMentors));
    const addSet = new Set(normalizeMentors(addMentors));
    const nextMentors = normalizeMentors([].concat(basePlan.participatingMentorIds || [], Array.from(editSet), Array.from(addSet)));
    merged.participatingMentorIds = nextMentors;

    const revisedByDay = new Map((revisedPlan.days || []).map(d => [Number(d.dayNumber), d]));
    for (let i = 0; i < merged.days.length; i += 1) {
      const oldDay = merged.days[i];
      const dNum = Number(oldDay.dayNumber);
      const revDay = revisedByDay.get(dNum);
      if (!revDay) continue;

      const oldTasks = Array.isArray(oldDay.tasks) ? oldDay.tasks : [];
      const revTasks = Array.isArray(revDay.tasks) ? revDay.tasks : [];

      if (dNum < curDay) {
        // Historical days stay strictly intact
        continue;
      }

      // Preserve ALL completed tasks AND all tasks owned by non-participating mentors
      const preserved = oldTasks.filter(t => {
        if (t.completionStatus === 'completed') return true;
        return !editSet.has(t.mentorId);
      });
      const preservedIds = new Set(preserved.map(t => t.id));

      // Take new/updated tasks from revised plan owned by editingMentors or addMentors
      const incoming = revTasks
        .filter(t => (editSet.has(t.mentorId) || addSet.has(t.mentorId)) && nextMentors.indexOf(t.mentorId) >= 0)
        .filter(t => !preservedIds.has(t.id))
        .map((t, idx) => ({
          id: t.id ? String(t.id) : genId('task_rev_d' + dNum + '_' + idx),
          title: String(t.title || ''),
          description: String(t.description || ''),
          category: String(t.category || 'habits'),
          mentorId: t.mentorId,
          estimatedDuration: parseDuration(t),
          instructions: parseInstructions(t.instructions),
          linkedExerciseId: t.linkedExerciseId ? String(t.linkedExerciseId) : null,
          completionStatus: 'pending',
          completedAt: null,
          paidXp: false
        }));

      oldDay.tasks = preserved.concat(incoming);
      if (oldDay.tasks.length === 0 && revDay.isRecovery) {
        oldDay.isRecovery = true;
      } else if (oldDay.tasks.length > 0) {
        oldDay.isRecovery = false;
      }
      // Update day title/description/focus only when entire mentor roster matches or day had no preserved tasks from other mentors
      const hasOtherMentors = preserved.some(t => !editSet.has(t.mentorId));
      if (!hasOtherMentors) {
        if (revDay.title) oldDay.title = revDay.title;
        if (revDay.description) oldDay.description = revDay.description;
        if (Array.isArray(revDay.focusAreas) && revDay.focusAreas.length) oldDay.focusAreas = revDay.focusAreas.slice();
      } else if (Array.isArray(revDay.focusAreas)) {
        const union = Array.from(new Set([].concat(oldDay.focusAreas || [], revDay.focusAreas))).slice(0, 6);
        oldDay.focusAreas = union;
      }
      oldDay.date = addDays(merged.startDate, dNum - 1);
      recomputeDayState(oldDay);
    }

    if (revisedPlan.title && !basePlan.participatingMentorIds.some(m => !editSet.has(m))) {
      merged.title = revisedPlan.title;
    } else if (addMentors && addMentors.length && revisedPlan.title) {
      merged.title = revisedPlan.title;
    }
    return merged;
  }

  function awardTaskXpToMainStore(plan, day, task) {
    if (!LM.Store || !LM.Store.update || !LM.Game) return;
    if (task.paidXp) return;

    const queue = [];
    const today = dateKeyNow();
    LM.Store.update(s => {
      if (LM.Game.ensureDailyInline) LM.Game.ensureDailyInline(s);
      const beforeLv = LM.Game.levelInfo(s.xp).level;
      if (s.streak) {
        if (s.streak.lastDate !== today) {
          if (s.streak.lastDate && diffDays(s.streak.lastDate, today) === 1) s.streak.current += 1;
          else s.streak.current = 1;
          s.streak.lastDate = today;
          if (s.streak.current > s.streak.best) s.streak.best = s.streak.current;
        }
      }
      s.stats.tasks = (s.stats.tasks || 0) + 1;
      const dRec = s.days[today] || (s.days[today] = { xp: 0, tasks: 0, guides: 0 });
      dRec.tasks = (dRec.tasks || 0) + 1;
      dRec.xp = (dRec.xp || 0) + PLAN_TASK_XP;
      s.xp = (s.xp || 0) + PLAN_TASK_XP;
      s.history = s.history || [];
      s.history.unshift({
        ts: Date.now(),
        date: today,
        type: 'task',
        title: task.title,
        xp: PLAN_TASK_XP,
        ref: 'plan:' + plan.id + ':d' + day.dayNumber + ':' + task.id
      });
      if (s.history.length > 1000) s.history.length = 1000;
      queue.push({ name: 'xp', data: { xp: PLAN_TASK_XP, title: task.title } });

      // Perfect plan day bonus once per plan day
      const allDone = day.tasks.length > 0 && day.tasks.every(t => t.completionStatus === 'completed');
      if (allDone && !day.perfectPaid) {
        day.perfectPaid = true;
        s.stats.perfect = (s.stats.perfect || 0) + 1;
        dRec.xp += PLAN_DAY_BONUS_XP;
        s.xp += PLAN_DAY_BONUS_XP;
        s.history.unshift({
          ts: Date.now(),
          date: today,
          type: 'bonus',
          title: 'Perfect day bonus',
          xp: PLAN_DAY_BONUS_XP,
          ref: 'bonus:perfect'
        });
        queue.push({ name: 'xp', data: { xp: PLAN_DAY_BONUS_XP, title: 'Perfect day bonus' } });
        queue.push({ name: 'perfect', data: { dayNumber: day.dayNumber, planId: plan.id } });
      }

      const afterLv = LM.Game.levelInfo(s.xp).level;
      if (afterLv > beforeLv) {
        s.lastLevel = afterLv;
        queue.push({ name: 'levelup', data: { level: afterLv, fromLevel: beforeLv, xp: s.xp } });
      }
    });

    if (LM.Events && LM.Events.emit) {
      queue.forEach(ev => LM.Events.emit(ev.name, ev.data));
    }
  }

  function pruneProposals(bucket) {
    const keys = Object.keys(bucket.proposals || {});
    if (keys.length <= MAX_PROPOSALS_PER_USER) return;
    keys.sort((a, b) => (bucket.proposals[b].createdAt || 0) - (bucket.proposals[a].createdAt || 0));
    keys.slice(MAX_PROPOSALS_PER_USER).forEach(k => delete bucket.proposals[k]);
  }

  function prunePlans(bucket) {
    const keys = Object.keys(bucket.plans || {});
    if (keys.length <= MAX_PLANS_PER_USER) return;
    keys
      .filter(k => k !== bucket.activePlanId)
      .sort((a, b) => (bucket.plans[b].createdAt || 0) - (bucket.plans[a].createdAt || 0))
      .slice(MAX_PLANS_PER_USER - 1)
      .forEach(k => delete bucket.plans[k]);
  }


  function calculatePlanStats(plan, refDateKey) {
    const totalDays = Math.max(1, Number(plan && plan.durationDays) || 30);
    if (!plan || !Array.isArray(plan.days)) {
      return {
        currentDayNumber: 1, totalDays, startDate: '', endDate: '',
        completedDays: 0, remainingDays: totalDays,
        completedTasks: 0, totalTasks: 0, overallPct: 0
      };
    }

    const curNum = plan.status === 'completed'
      ? totalDays
      : computeDayNumber(plan, refDateKey);
    let completedDays = 0;
    let completedTasks = 0;
    let totalTasks = 0;
    plan.days.forEach(day => {
      const tasks = Array.isArray(day.tasks) ? day.tasks : [];
      totalTasks += tasks.length;
      const doneN = tasks.filter(task => task.completionStatus === 'completed').length;
      completedTasks += doneN;
      if (day.completionStatus === 'completed' || (tasks.length > 0 && doneN === tasks.length)) {
        completedDays += 1;
      }
    });
    const overallPct = totalTasks > 0
      ? Math.round((completedTasks / totalTasks) * 100)
      : Math.round((completedDays / totalDays) * 100);

    return {
      currentDayNumber: curNum,
      totalDays,
      startDate: plan.startDate || '',
      endDate: plan.startDate ? addDays(plan.startDate, totalDays - 1) : '',
      completedDays,
      remainingDays: plan.status === 'completed' ? 0 : Math.max(0, totalDays - curNum + 1),
      completedTasks,
      totalTasks,
      overallPct: Math.max(0, Math.min(100, overallPct))
    };
  }

  function refreshExpiredPlans(userId, refDateKey) {
    const uid = userId || getCurrentUserId();
    const today = refDateKey || dateKeyNow();
    const bucket = getBucket(uid);
    let completedCount = 0;

    Object.values(bucket.plans || {}).forEach(plan => {
      if (!plan || plan.status !== 'active' || !/^\d{4}-\d{2}-\d{2}$/.test(String(plan.startDate || ''))) return;
      const durationDays = Math.max(1, Number(plan.durationDays) || 30);
      const elapsedDays = diffDays(plan.startDate, today) + 1;
      // The final calendar day remains usable until it ends. Complete on the next local date.
      if (!Number.isFinite(elapsedDays) || elapsedDays <= durationDays) return;

      (plan.days || []).forEach(day => {
        const tasks = Array.isArray(day.tasks) ? day.tasks : [];
        // A scheduled recovery day is intentional completion, not a missed task.
        if (day.isRecovery && tasks.length === 0) day.completionStatus = 'completed';
        else recomputeDayState(day);
      });

      const stats = calculatePlanStats(plan, today);
      plan.status = 'completed';
      plan.completedAt = Date.now();
      plan.completedDate = addDays(plan.startDate, durationDays - 1);
      plan.completionReason = 'duration_elapsed';
      plan.completionSummary = {
        completedDays: stats.completedDays,
        totalDays: stats.totalDays,
        completedTasks: stats.completedTasks,
        totalTasks: stats.totalTasks,
        overallPct: stats.overallPct
      };
      if (bucket.activePlanId === plan.id) bucket.activePlanId = null;
      completedCount += 1;
    });

    if (completedCount > 0) {
      persist();
      syncBucketToServer(uid);
      notify();
    }
    return completedCount;
  }

  LM.PlanStore = {
    getCurrentUserId,

    setCurrentUserId(uid) {
      activeUserOverride = uid ? String(uid) : null;
      notify();
      return getCurrentUserId();
    },

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    reload() {
      cache = null;
      ensureStore();
      this.refreshLifecycle();
      notify();
    },

    refreshLifecycle(refDateKey, userId) {
      return refreshExpiredPlans(userId, refDateKey);
    },

    saveProposal(input) {
      const uid = input && input.userId ? String(input.userId) : getCurrentUserId();
      const bucket = getBucket(uid);
      const id = input && input.id ? String(input.id) : genId('prop');
      const mentors = normalizeMentors(input && (input.participatingMentorIds || (input.plan && input.plan.participatingMentorIds)));
      const addMentors = normalizeMentors(input && input.addMentors);
      const proposal = {
        id: id,
        userId: uid,
        threadId: String((input && input.threadId) || 'barrett'),
        proposalType: (input && input.proposalType) || 'new', // new | replace | revise_proposal | revise_active | add_mentor
        targetPlanId: (input && input.targetPlanId) || null,
        parentProposalId: (input && input.parentProposalId) || null,
        participatingMentorIds: mentors,
        addMentors: addMentors,
        goalDescription: String((input && input.goalDescription) || ''),
        preferences: clone((input && input.preferences) || {}),
        changeRequest: String((input && input.changeRequest) || ''),
        revisionSummary: String((input && (input.revisionSummary || (input.plan && input.plan.revisionSummary))) || ''),
        status: 'pending', // pending | approved | cancelled | superseded
        createdAt: Date.now(),
        approvedAt: null,
        plan: clone(input.plan)
      };
      // If revising an earlier pending proposal, mark parent superseded
      if (proposal.parentProposalId && bucket.proposals[proposal.parentProposalId] && bucket.proposals[proposal.parentProposalId].status === 'pending') {
        bucket.proposals[proposal.parentProposalId].status = 'superseded';
      }
      bucket.proposals[id] = proposal;
      pruneProposals(bucket);
      persist();
      notify();
      return clone(proposal);
    },

    getProposal(id, userId) {
      if (!id) return null;
      const bucket = getBucket(userId);
      return bucket.proposals[id] ? clone(bucket.proposals[id]) : null;
    },

    listProposals(threadId, userId) {
      const bucket = getBucket(userId);
      return Object.values(bucket.proposals || {})
        .filter(p => !threadId || p.threadId === threadId)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .map(clone);
    },

    cancelProposal(id, userId) {
      const bucket = getBucket(userId);
      const p = bucket.proposals[id];
      if (!p) return null;
      p.status = 'cancelled';
      persist();
      notify();
      return clone(p);
    },

    getActivePlan(userId, refDateKey) {
      refreshExpiredPlans(userId, refDateKey);
      const bucket = getBucket(userId);
      if (!bucket.activePlanId) return null;
      const p = bucket.plans[bucket.activePlanId];
      if (!p || p.status !== 'active') return null;
      const copy = clone(p);
      copy.currentDay = computeDayNumber(copy, refDateKey);
      return copy;
    },

    getLatestPlan(userId, refDateKey) {
      refreshExpiredPlans(userId, refDateKey);
      const active = this.getActivePlan(userId, refDateKey);
      if (active) return active;
      const bucket = getBucket(userId);
      const all = Object.values(bucket.plans || {})
        .filter(p => p && (p.status === 'paused' || p.status === 'completed'))
        .sort((a, b) => (b.approvedAt || b.createdAt || 0) - (a.approvedAt || a.createdAt || 0));
      if (!all.length) return null;
      const copy = clone(all[0]);
      copy.currentDay = computeDayNumber(copy, refDateKey);
      return copy;
    },

    getPlanById(planId, userId, refDateKey) {
      refreshExpiredPlans(userId, refDateKey);
      const bucket = getBucket(userId);
      const p = bucket.plans[planId];
      if (!p) return null;
      const copy = clone(p);
      copy.currentDay = computeDayNumber(copy, refDateKey);
      return copy;
    },

    approveProposal(proposalId, opts) {
      opts = opts || {};
      const uid = opts.userId || getCurrentUserId();
      refreshExpiredPlans(uid);
      const bucket = getBucket(uid);
      const proposal = bucket.proposals[proposalId];
      if (!proposal || proposal.status === 'cancelled' || proposal.status === 'approved') {
        return { ok: false, reason: 'not_pending' };
      }

      const existingActive = bucket.activePlanId ? bucket.plans[bucket.activePlanId] : null;
      const isModifyingActive = (proposal.proposalType === 'revise_active' || proposal.proposalType === 'add_mentor') &&
        existingActive && existingActive.status === 'active' &&
        (!proposal.targetPlanId || proposal.targetPlanId === existingActive.id);

      if (existingActive && existingActive.status === 'active' && !isModifyingActive && !opts.forceReplace) {
        return {
          ok: false,
          conflict: true,
          activePlan: clone(existingActive)
        };
      }

      const today = opts.startDate || dateKeyNow();

      if (isModifyingActive) {
        const target = bucket.plans[existingActive.id];
        const prevVersion = target.version || 1;
        const merged = mergeActiveRevisionClient(
          target,
          proposal.plan,
          proposal.participatingMentorIds,
          proposal.addMentors,
          today
        );
        merged.version = prevVersion + 1;
        merged.approvedAt = Date.now();
        merged.historyLog = Array.isArray(target.historyLog) ? target.historyLog.slice() : [];
        merged.historyLog.unshift({
          prevVersion: prevVersion,
          newVersion: merged.version,
          date: today,
          ts: Date.now(),
          participatingMentors: proposal.participatingMentorIds.slice(),
          addedMentors: (proposal.addMentors || []).slice(),
          summary: proposal.revisionSummary || proposal.changeRequest || 'Plan updated'
        });
        bucket.plans[target.id] = merged;
        proposal.status = 'approved';
        proposal.approvedAt = Date.now();
        proposal.appliedPlanId = target.id;
        persist();
        syncBucketToServer(uid);
        notify();
        return { ok: true, mode: 'updated', plan: clone(merged) };
      }

      if (existingActive && existingActive.status === 'active' && opts.forceReplace) {
        existingActive.status = 'cancelled';
      }

      const newPlan = clonePlanWithFreshIds(proposal.plan, {
        id: genId('plan'),
        userId: uid,
        threadId: proposal.threadId,
        startDate: today,
        status: 'active',
        approvedAt: Date.now(),
        version: 1,
        goals: {
          summary: proposal.goalDescription,
          mainObjectives: (proposal.plan && proposal.plan.mainObjectives) || [],
          focusAreas: (proposal.plan && proposal.plan.focusAreas) || []
        },
        preferences: proposal.preferences,
        refDateKey: today
      });

      bucket.plans[newPlan.id] = newPlan;
      bucket.activePlanId = newPlan.id;
      proposal.status = 'approved';
      proposal.approvedAt = Date.now();
      proposal.appliedPlanId = newPlan.id;
      prunePlans(bucket);
      persist();
      syncBucketToServer(uid);
      notify();
      return { ok: true, mode: 'activated', plan: clone(newPlan) };
    },

    pausePlan(planId, userId) {
      const uid = userId || getCurrentUserId();
      refreshExpiredPlans(uid);
      const bucket = getBucket(uid);
      const p = bucket.plans[planId];
      if (!p || p.status !== 'active') return false;
      p.status = 'paused';
      p.pausedAt = dateKeyNow();
      if (bucket.activePlanId === planId) bucket.activePlanId = null;
      persist();
      syncBucketToServer(uid);
      notify();
      return true;
    },

    resumePlan(planId, userId) {
      const uid = userId || getCurrentUserId();
      refreshExpiredPlans(uid);
      const bucket = getBucket(uid);
      const p = bucket.plans[planId];
      if (!p || p.status !== 'paused') return false;
      if (bucket.activePlanId && bucket.activePlanId !== planId && bucket.plans[bucket.activePlanId]) {
        bucket.plans[bucket.activePlanId].status = 'paused';
        bucket.plans[bucket.activePlanId].pausedAt = dateKeyNow();
      }
      const today = dateKeyNow();
      if (p.pausedAt && /^\d{4}-\d{2}-\d{2}$/.test(String(p.pausedAt)) && p.startDate) {
        const pausedDays = Math.max(0, diffDays(p.pausedAt, today));
        if (pausedDays > 0) {
          p.startDate = addDays(p.startDate, pausedDays);
          (p.days || []).forEach((day, idx) => {
            day.date = addDays(p.startDate, Math.max(0, Number(day.dayNumber) || (idx + 1)) - 1);
          });
          p.totalPausedDays = (Number(p.totalPausedDays) || 0) + pausedDays;
        }
      } else if (p.startDate) {
        // Legacy paused plans have no pause timestamp. Preserve their former
        // Day 30 behavior instead of completing them immediately on resume.
        const durationDays = Math.max(1, Number(p.durationDays) || 30);
        const elapsedDays = diffDays(p.startDate, today) + 1;
        if (Number.isFinite(elapsedDays) && elapsedDays > durationDays) {
          p.startDate = addDays(today, 1 - durationDays);
          (p.days || []).forEach((day, idx) => {
            day.date = addDays(p.startDate, Math.max(0, Number(day.dayNumber) || (idx + 1)) - 1);
          });
        }
      }
      p.pausedAt = null;
      p.status = 'active';
      bucket.activePlanId = planId;
      persist();
      syncBucketToServer(uid);
      notify();
      return true;
    },

    cancelPlan(planId, userId) {
      const uid = userId || getCurrentUserId();
      refreshExpiredPlans(uid);
      const bucket = getBucket(uid);
      const p = bucket.plans[planId];
      if (!p || (p.status !== 'active' && p.status !== 'paused')) return false;
      p.status = 'cancelled';
      if (bucket.activePlanId === planId) bucket.activePlanId = null;
      persist();
      syncBucketToServer(uid);
      notify();
      return true;
    },

    getCurrentDayNumber(plan, refDateKey) {
      return computeDayNumber(plan, refDateKey);
    },

    getDayByNumber(plan, dayNumber) {
      if (!plan || !Array.isArray(plan.days)) return null;
      const n = Math.max(1, Math.min(30, Number(dayNumber) || 1));
      return plan.days.find(d => Number(d.dayNumber) === n) || null;
    },

    getCurrentDay(plan, refDateKey) {
      if (!plan) return null;
      const n = computeDayNumber(plan, refDateKey);
      return this.getDayByNumber(plan, n);
    },

    getPlanStats(plan, refDateKey) {
      return calculatePlanStats(plan, refDateKey);
    },
    toggleTask(planId, dayNumber, taskId, opts) {
      opts = opts || {};
      const uid = opts.userId || getCurrentUserId();
      refreshExpiredPlans(uid, opts.refDateKey);
      const bucket = getBucket(uid);
      const plan = bucket.plans[planId];
      if (!plan || plan.status !== 'active') return { ok: false, reason: 'inactive' };
      const curDayNum = computeDayNumber(plan, opts.refDateKey);
      const dNum = Number(dayNumber);
      if (dNum > curDayNum) {
        return { ok: false, reason: 'future_day' };
      }
      const day = (plan.days || []).find(d => Number(d.dayNumber) === dNum);
      if (!day) return { ok: false, reason: 'day_missing' };
      const task = (day.tasks || []).find(t => t.id === taskId);
      if (!task) return { ok: false, reason: 'task_missing' };

      const alreadyDone = task.completionStatus === 'completed';
      if (opts.forceDone) {
        if (alreadyDone) return { ok: true, alreadyDone: true };
        task.completionStatus = 'completed';
        task.completedAt = Date.now();
      } else {
        if (alreadyDone) {
          task.completionStatus = 'pending';
          task.completedAt = null;
        } else {
          task.completionStatus = 'completed';
          task.completedAt = Date.now();
        }
      }

      recomputeDayState(day);
      if (task.completionStatus === 'completed' && !task.paidXp) {
        awardTaskXpToMainStore(plan, day, task);
        task.paidXp = true;
      }

      persist();
      syncBucketToServer(uid);
      notify();
      return {
        ok: true,
        done: task.completionStatus === 'completed',
        dayCompleted: day.completionStatus === 'completed'
      };
    },

    completeLinkedExercise(guideId, opts) {
      if (!guideId) return false;
      const plan = this.getActivePlan(opts && opts.userId, opts && opts.refDateKey);
      if (!plan) return false;
      const day = this.getCurrentDay(plan, opts && opts.refDateKey);
      if (!day || !Array.isArray(day.tasks)) return false;
      let updated = false;
      day.tasks.forEach(t => {
        if (t.linkedExerciseId === guideId && t.completionStatus !== 'completed') {
          const res = this.toggleTask(plan.id, day.dayNumber, t.id, { forceDone: true, userId: opts && opts.userId, refDateKey: opts && opts.refDateKey });
          if (res && res.ok) updated = true;
        }
      });
      return updated;
    },

    exportUserData(userId) {
      refreshExpiredPlans(userId);
      return clone(getBucket(userId));
    },

    importUserData(rawBucket, userId) {
      if (!rawBucket || typeof rawBucket !== 'object') return false;
      const uid = userId || getCurrentUserId();
      const st = ensureStore();
      st.users[uid] = {
        activePlanId: rawBucket.activePlanId || null,
        plans: clone(rawBucket.plans || {}),
        proposals: clone(rawBucket.proposals || {})
      };
      persist();
      notify();
      return true;
    },

    reset(userId) {
      const uid = userId || getCurrentUserId();
      const st = ensureStore();
      st.users[uid] = emptyBucket();
      persist();
      notify();
    },

    resetAll() {
      cache = defaultStore();
      persist();
      notify();
    }
  };

  if (LM.Events && LM.Events.on) {
    LM.Events.on('practiceComplete', function (data) {
      if (data && data.guideId && LM.PlanStore) {
        LM.PlanStore.completeLinkedExercise(data.guideId);
      }
    });
  }
})();
