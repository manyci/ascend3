'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let today = '2026-01-30';
const storage = new Map();

function parseDate(key) {
  const parts = String(key).split('-').map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}
function addDays(key, offset) {
  const date = parseDate(key);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
function diffDays(from, to) {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86400000);
}

const LM = {
  Game: {
    dateKey: () => today,
    addDays,
    diffDays,
  },
  Events: { on() {} },
};
const window = { LM };
const context = {
  window,
  LM,
  localStorage: {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
  },
  fetch: undefined,
  console,
  Date,
  Math,
  JSON,
  Set,
  Map,
  Object,
  Array,
  String,
  Number,
  Boolean,
};
const source = fs.readFileSync(path.join(__dirname, '../ASCEND/js/plan-store.js'), 'utf8');
vm.runInNewContext(source, context, { filename: 'ASCEND/js/plan-store.js' });

function makePlan(id, startDate, opts = {}) {
  const days = Array.from({ length: 30 }, (_, index) => {
    const isRecovery = index === 1;
    return {
      dayNumber: index + 1,
      date: addDays(startDate, index),
      title: 'Day ' + (index + 1),
      isRecovery,
      completionStatus: 'pending',
      tasks: isRecovery ? [] : [{
        id: id + '-task-' + (index + 1),
        title: 'Task ' + (index + 1),
        completionStatus: index === 0 && opts.oneCompleted ? 'completed' : 'pending',
        completedAt: index === 0 && opts.oneCompleted ? 12345 : null,
        paidXp: Boolean(index === 0 && opts.oneCompleted),
      }],
    };
  });
  return {
    id,
    userId: 'lifecycle_user',
    threadId: 'barrett',
    title: 'Lifecycle test plan',
    durationDays: 30,
    startDate,
    status: 'active',
    version: 1,
    createdAt: 1,
    approvedAt: 1,
    participatingMentorIds: ['barrett'],
    days,
  };
}

async function run() {
  const store = LM.PlanStore;
  assert.ok(store, 'PlanStore must initialize');

  const plan = makePlan('expired-plan', '2026-01-01', { oneCompleted: true });
  assert.strictEqual(store.importUserData({
    activePlanId: plan.id,
    plans: { [plan.id]: plan },
    proposals: {},
  }, 'lifecycle_user'), true);

  let notifications = 0;
  store.subscribe(() => { notifications += 1; });

  // The final calendar day (Day 30) remains active for the whole day.
  today = '2026-01-30';
  const lastDay = store.getActivePlan('lifecycle_user');
  assert.strictEqual(lastDay.status, 'active');
  assert.strictEqual(lastDay.currentDay, 30);

  // The plan is completed on the following local date.
  today = '2026-01-31';
  const completedCount = store.refreshLifecycle(undefined, 'lifecycle_user');
  assert.strictEqual(completedCount, 1);
  assert.strictEqual(store.getActivePlan('lifecycle_user'), null);

  const saved = store.getPlanById('expired-plan', 'lifecycle_user');
  assert.strictEqual(saved.status, 'completed');
  assert.strictEqual(saved.completedDate, '2026-01-30');
  assert.strictEqual(saved.completionReason, 'duration_elapsed');
  assert.strictEqual(saved.completionSummary.completedTasks, 1);
  assert.strictEqual(saved.completionSummary.totalTasks, 29);
  assert.strictEqual(saved.completionSummary.completedDays, 2, 'recovery day should count as a completed scheduled day');
  assert.strictEqual(saved.completionSummary.totalDays, 30);
  assert.strictEqual(saved.completionSummary.overallPct, 3);
  assert.strictEqual(saved.days[0].tasks[0].completionStatus, 'completed', 'task history must remain intact');
  assert.strictEqual(saved.days[1].completionStatus, 'completed', 'scheduled recovery day should be recorded as completed');
  assert.strictEqual(store.getPlanStats(saved).remainingDays, 0);
  assert.strictEqual(store.getLatestPlan('lifecycle_user').status, 'completed');
  assert.strictEqual(notifications, 1, 'completion should notify subscribers once');

  // Completion survives a reload from local storage.
  store.reload();
  const afterReload = store.getLatestPlan('lifecycle_user');
  assert.strictEqual(afterReload.status, 'completed');
  assert.strictEqual(afterReload.completionSummary.completedTasks, 1);

  // A paused plan does not expire while paused; resuming shifts its calendar by the pause duration.
  today = '2026-02-10';
  const pausedPlan = makePlan('paused-plan', '2026-02-01');
  store.importUserData({
    activePlanId: pausedPlan.id,
    plans: { [pausedPlan.id]: pausedPlan },
    proposals: {},
  }, 'paused_user');
  assert.strictEqual(store.pausePlan('paused-plan', 'paused_user'), true);
  today = '2026-02-15';
  assert.strictEqual(store.getActivePlan('paused_user'), null);
  assert.strictEqual(store.getPlanById('paused-plan', 'paused_user').status, 'paused');
  assert.strictEqual(store.resumePlan('paused-plan', 'paused_user'), true);
  const resumed = store.getActivePlan('paused_user');
  assert.strictEqual(resumed.status, 'active');
  assert.strictEqual(resumed.startDate, '2026-02-06');
  assert.strictEqual(resumed.currentDay, 10);

  // Legacy paused plans without pause metadata resume on their former clamped Day 30.
  today = '2026-03-10';
  const legacyPaused = makePlan('legacy-paused-plan', '2025-12-01');
  legacyPaused.status = 'paused';
  delete legacyPaused.pausedAt;
  store.importUserData({
    activePlanId: null,
    plans: { [legacyPaused.id]: legacyPaused },
    proposals: {},
  }, 'legacy_paused_user');
  assert.strictEqual(store.resumePlan('legacy-paused-plan', 'legacy_paused_user'), true);
  const legacyResumed = store.getActivePlan('legacy_paused_user');
  assert.strictEqual(legacyResumed.status, 'active');
  assert.strictEqual(legacyResumed.startDate, '2026-02-09');
  assert.strictEqual(legacyResumed.currentDay, 30);
  today = '2026-03-11';
  assert.strictEqual(store.getActivePlan('legacy_paused_user'), null);
  assert.strictEqual(store.getLatestPlan('legacy_paused_user').status, 'completed');

  process.stdout.write('30-day plan lifecycle tests passed.\n');
}

run().catch(error => {
  process.stderr.write((error && error.stack ? error.stack : String(error)) + '\n');
  process.exitCode = 1;
});
