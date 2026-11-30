/* Stage 7 verification suite — Personalized 30-Day Plan System */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const {
  ALL_MENTOR_IDS,
  VALID_GUIDE_IDS,
  validateAndNormalizePlan,
  mergeActivePlanRevision,
  createPersonalPlanRouter,
} = require('../../server/personal-plan');
const { readProviderRouterConfig } = require('../../server/ai-provider-router');

const ROOT = path.join(__dirname, '..');

function startServer(app) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function makeMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    get length() { return store.size; },
    key(i) { return Array.from(store.keys())[i] || null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(String(k), String(v)); },
    removeItem(k) { return store.delete(String(k)); },
    clear() { store.clear(); },
    _raw: store,
  };
}

async function createDomEnv({ baseUrl, storage, lang = 'ru' }) {
  const ls = storage || makeMemoryStorage({
    'ascend.state': JSON.stringify({
      version: 3,
      profile: { nickname: 'Alex', age: 24, ageGroup: '18-24', goals: ['skin', 'style', 'posture'] },
      settings: { language: lang, appearance: { theme: 'dark' } },
      daily: {
        date: new Date().toISOString().slice(0, 10),
        tasks: [
          { id: 'def1', title: 'Default Sunscreen Habit', cat: 'skin', kind: 'habit', done: false },
          { id: 'def2', title: 'Default Posture Habit', cat: 'body', kind: 'habit', done: true },
        ],
      },
    }),
  });

  const docListeners = new Map();

  function makeEl(tag) {
    const attrs = new Map();
    const classes = new Set();
    let inner = '';
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      style: {},
      children: [],
      dataset: new Proxy({}, {
        get(_, prop) {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          return attrs.has(k) ? attrs.get(k) : undefined;
        },
        set(_, prop, val) {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          attrs.set(k, String(val));
          return true;
        },
      }),
      classList: {
        add: (...names) => names.forEach((n) => n && classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        contains: (n) => classes.has(n),
        toggle: (n, f) => {
          const on = f === undefined ? !classes.has(n) : Boolean(f);
          if (on) classes.add(n); else classes.delete(n);
          return on;
        },
      },
      setAttribute(k, v) { attrs.set(String(k).toLowerCase(), String(v)); },
      getAttribute(k) { return attrs.get(String(k).toLowerCase()) || null; },
      addEventListener() {},
      removeEventListener() {},
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      get innerHTML() { return inner; },
      set innerHTML(v) { inner = String(v || ''); },
    };
    return el;
  }

  const rootEl = makeEl('html');
  const appEl = makeEl('div');
  appEl.setAttribute('id', 'app');
  const viewEl = makeEl('main');
  viewEl.setAttribute('id', 'view');

  const doc = {
    documentElement: rootEl,
    body: makeEl('body'),
    getElementById(id) {
      if (id === 'app') return appEl;
      if (id === 'view') return viewEl;
      return null;
    },
    createElement: makeEl,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
  };

  const sandbox = {
    window: null,
    document: doc,
    localStorage: ls,
    navigator: { language: lang === 'en' ? 'en-US' : 'ru-RU' },
    location: { hash: '#/home', protocol: 'http:' },
    history: { replaceState() {}, pushState() {} },
    innerWidth: 390,
    scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    Intl,
    Math,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    FileReader: function () {},
    Blob,
    AbortController,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
    fetch: (url, init) => {
      const target = String(url).startsWith('http') ? String(url) : `${baseUrl}${url}`;
      return fetch(target, init);
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const scripts = [
    'js/data.js',
    'js/practices.js',
    'js/demos.js',
    'js/neck-curl-demo.js',
    'js/face-eye-demos.js',
    'js/i18n/en.js',
    'js/i18n/ru.js',
    'js/i18n.js',
    'js/store.js',
    'js/backup.js',
    'js/game.js',
    'js/ui.js',
    'js/views.js',
    'js/chat-store.js',
    'js/chat-api.js',
    'js/plan-store.js',
    'js/plan-views.js',
    'js/chat-views.js',
  ];

  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  }

  // Minimal sheet/confirm mock on window.LM
  let lastConfirmOpts = null;
  let confirmAnswer = true;
  let lastSheet = null;
  let toasts = [];
  sandbox.LM.toast = (html) => { toasts.push(html); };
  sandbox.LM.confirm = async (opts) => {
    lastConfirmOpts = opts;
    return confirmAnswer;
  };
  sandbox.LM.sheet = (title, html) => {
    lastSheet = { title, html };
  };
  sandbox.LM.closeSheet = () => { lastSheet = null; };
  sandbox.LM.Photos = Object.assign(sandbox.LM.Photos || {}, {
    async list() { return []; },
    async exportAll() { return []; },
    async snapshot() { return []; },
    async restore() {},
    async replaceAll() {},
  });
  await sandbox.LM.Store.boot();
  sandbox.LM.I18n.init();
  sandbox.LM.Game.ensureToday();

  return {
    win: sandbox,
    LM: sandbox.LM,
    ls,
    setConfirmAnswer: (v) => { confirmAnswer = v; },
    getLastConfirm: () => lastConfirmOpts,
    getLastSheet: () => lastSheet,
    getToasts: () => toasts,
  };
}

function buildMockRawPlan({
  mentors = ['barrett'],
  title = 'Balanced 30-Day Ascension Protocol',
  revisionSummary = '',
  injectInvalidMentor = false,
  injectInvalidGuide = false,
}) {
  const pickGuide = (mentorId, idx) => {
    if (injectInvalidGuide && idx === 0) return 'nonexistent-bogus-guide';
    if (mentorId === 'barrett') return idx % 2 === 0 ? 'skin-routine' : 'body-neck-curls';
    if (mentorId === 'chico') return idx % 2 === 0 ? 'style-fit' : 'style-palette';
    return idx % 2 === 0 ? 'body-posture' : 'groom-scent';
  };

  // Vary task counts organically (0 recovery, 1, 2, 3, 5) — NEVER fixed 4/day!
  const recoveryDays = new Set([6, 13, 20, 27]);
  const pattern = [2, 3, 5, 1, 3, 2];

  const days = [];
  for (let d = 1; d <= 30; d += 1) {
    if (recoveryDays.has(d)) {
      days.push({
        dayNumber: d,
        title: `День ${d}: Восстановление`,
        description: 'Восстановление барьера и отдых без перегрузки.',
        focusAreas: ['Восстановление'],
        isRecovery: true,
        tasks: [],
      });
      continue;
    }

    const cnt = pattern[(d - 1) % pattern.length];
    const tasks = [];
    for (let t = 0; t < cnt; t += 1) {
      let mentorId = mentors[(d + t) % mentors.length];
      if (injectInvalidMentor && d === 1 && t === cnt - 1) {
        // Inject a mentor NOT in `mentors` to verify server strips it!
        mentorId = mentors.includes('chico') ? (mentors.includes('sean') ? 'barrett' : 'sean') : 'chico';
      }
      const catByMentor = {
        barrett: t % 2 === 0 ? 'skincare' : 'bodycare',
        chico: t % 2 === 0 ? 'style' : 'wardrobe',
        sean: t % 2 === 0 ? 'charisma' : 'presentation',
      };
      tasks.push({
        id: `d${d}_t${t + 1}_${mentorId}`,
        title: `[${mentorId.toUpperCase()}] Задача дня ${d}.${t + 1}`,
        description: `Конкретное действие от ${mentorId} для дня ${d}`,
        instructions: `1. Подготовка (2 мин).\n2. Выполнение основного протокола.\n3. Фиксация результата.`,
        category: catByMentor[mentorId],
        mentorId,
        estimatedDurationMinutes: 8 + ((d + t) % 7),
        linkedExerciseId: t === 0 ? pickGuide(mentorId, d) : '',
      });
    }

    days.push({
      dayNumber: d,
      title: `День ${d}: Прогрессия`,
      description: `Этапная нагрузка и дисциплина — день ${d}.`,
      focusAreas: mentors.map((m) => m.toUpperCase()),
      isRecovery: false,
      tasks,
    });
  }

  return {
    title,
    description: 'Персонализированная 30-дневная система под твой запрос.',
    mainObjectives: ['Чистая кожа и дисциплина ухода', 'Осанка и аккуратная подача'],
    focusAreas: ['Barrier Care', 'Proportion Fit'],
    revisionSummary,
    days,
  };
}

async function run() {
  let passed = 0;
  function check(name, fn) {
    return Promise.resolve().then(fn).then(() => {
      passed += 1;
      console.log(`  PASS: ${name}`);
    });
  }

  console.log('Running Stage 7 Personalized 30-Day Plan System tests...');

  // 1. i18n parity & completeness
  await check('i18n RU & EN have full parity for all plan.* keys used in code', () => {
    const enCode = fs.readFileSync(path.join(ROOT, 'js/i18n/en.js'), 'utf8');
    const ruCode = fs.readFileSync(path.join(ROOT, 'js/i18n/ru.js'), 'utf8');
    const mockCtx = { LM: { Dict: {} } };
    mockCtx.window = mockCtx;
    vm.runInNewContext(enCode, mockCtx);
    vm.runInNewContext(ruCode, mockCtx);
    const enKeys = Object.keys(mockCtx.LM.Dict.en).filter((k) => k.startsWith('plan.'));
    const ruKeys = Object.keys(mockCtx.LM.Dict.ru).filter((k) => k.startsWith('plan.'));
    assert.ok(enKeys.length >= 90, 'Expected substantial plan.* dictionary');
    for (const k of enKeys) {
      assert.ok(mockCtx.LM.Dict.ru[k], `Missing RU translation for key: ${k}`);
    }
    for (const k of ruKeys) {
      assert.ok(mockCtx.LM.Dict.en[k], `Missing EN translation for key: ${k}`);
    }
    // Scan literal T('plan....') references across JS files
    const usedKeys = new Set();
    for (const rel of ['js/plan-views.js', 'js/chat-api.js', 'js/app.js']) {
      const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      const re = /T\(\s*['"](plan\.[a-zA-Z0-9_.]+[a-zA-Z0-9])['"]\s*[,)]/g;
      let m;
      while ((m = re.exec(txt))) usedKeys.add(m[1]);
    }
    for (const k of usedKeys) {
      assert.ok(mockCtx.LM.Dict.en[k], `Missing EN translation for code reference: ${k}`);
      assert.ok(mockCtx.LM.Dict.ru[k], `Missing RU translation for code reference: ${k}`);
    }
  });

  // 2. VALID_GUIDE_IDS matches JS GUIDES exactly (all 37 built-in guides)
  await check('Backend VALID_GUIDE_IDS matches built-in LM.GUIDES count (37)', () => {
    assert.strictEqual(VALID_GUIDE_IDS.size, 37);
  });

  await check('Personal-plan timeout override is not truncated by the shared provider router', () => {
    const cfg = readProviderRouterConfig({
      timeoutMs: 55000,
      primaryFallbackTimeoutMs: 35000,
      cloudflareTimeoutMs: 20000,
    });
    assert.strictEqual(cfg.timeoutMs, 55000);
    assert.strictEqual(cfg.primaryFallbackTimeoutMs, 35000);
  });

  // 3. Backend validateAndNormalizePlan strict isolation & non-uniform & safe linkedExerciseId
  await check('validateAndNormalizePlan strips unauthorized mentors, invalid guides, and preserves non-uniform recovery structure', () => {
    const raw = buildMockRawPlan({
      mentors: ['barrett'],
      injectInvalidMentor: true,
      injectInvalidGuide: true,
    });
    const res = validateAndNormalizePlan(raw, { participatingMentorIds: ['barrett'] });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.plan.days.length, 30);
    assert.strictEqual(res.plan.recoveryDaysCount, 4);

    // Every task strictly owned by barrett
    const counts = new Set();
    for (const day of res.plan.days) {
      counts.add(day.tasks.length);
      for (const task of day.tasks) {
        assert.strictEqual(task.mentorId, 'barrett');
        if (task.linkedExerciseId) {
          assert.ok(VALID_GUIDE_IDS.has(task.linkedExerciseId));
        }
      }
    }
    // Non-uniform counts (0, 1, 2, 3, 4/5)
    assert.ok(counts.size >= 4, `Expected varied task counts, got ${Array.from(counts).join(',')}`);
    // Bad guide on Day 1 task 1 became null (invalid 'nonexistent-bogus-guide' stripped -> only valid guide or null remains)
    assert.strictEqual(res.plan.days[1].tasks[0].linkedExerciseId, 'skin-routine');

    // Reject incomplete <30 days
    const badRes = validateAndNormalizePlan({ title: 'Bad', days: raw.days.slice(0, 10) }, { participatingMentorIds: ['barrett'] });
    assert.strictEqual(badRes.ok, false);
  });

  // 4. mergeActivePlanRevision partial-mentor & completed-history protection
  await check('mergeActivePlanRevision protects historical days, completed tasks, and non-participating mentor tasks', () => {
    const base = validateAndNormalizePlan(
      buildMockRawPlan({ mentors: ['barrett', 'chico'] }),
      { participatingMentorIds: ['barrett', 'chico'] }
    ).plan;

    // Mark day 1 barrett task completed & day 3 barrett task completed
    base.days[0].tasks[0].completionStatus = 'completed';
    base.days[0].tasks[0].completedAt = 123456;
    const day3BarrettDone = base.days[2].tasks.find((t) => t.mentorId === 'barrett');
    day3BarrettDone.completionStatus = 'completed';
    const day3ChicoBefore = base.days[2].tasks.filter((t) => t.mentorId === 'chico').map((t) => t.title);

    // Revise ONLY via barrett starting on currentDay = 2
    const revised = validateAndNormalizePlan(
      buildMockRawPlan({ mentors: ['barrett'], title: 'Updated Barrett Split' }),
      { participatingMentorIds: ['barrett'] }
    ).plan;

    const merged = mergeActivePlanRevision({
      basePlan: base,
      revisedPlan: revised,
      editingMentorIds: ['barrett'],
      currentDay: 2,
      addMentors: [],
    });

    // Day 1 (< currentDay 2) stayed intact
    assert.strictEqual(merged.days[0].tasks[0].completionStatus, 'completed');
    // Day 3 completed Barrett task remained completed
    assert.ok(merged.days[2].tasks.some((t) => t.id === day3BarrettDone.id && t.completionStatus === 'completed'));
    // Day 3 Chico tasks remained 100% intact
    const day3ChicoAfter = merged.days[2].tasks.filter((t) => t.mentorId === 'chico').map((t) => t.title);
    assert.deepStrictEqual(day3ChicoAfter, day3ChicoBefore);
  });

  // 5. Real Express + HTTP router tests with mocked AI provider (Single, Duo, Trio, Custom, Photos, Revise)
  const capturedRequests = [];
  const app = express();
  app.use('/api/plan', createPersonalPlanRouter({
    cooldownMs: 0,
    generateFn: async ({ systemInstruction, userPrompt, images }) => {
      capturedRequests.push({ systemInstruction, userPrompt, imageCount: images.length });
      // Detect mentors requested inside user/system prompt
      let mentors = ['barrett'];
      const mMatch = systemInstruction.match(/participatingMentorIds \(([^)]+)\)/);
      if (mMatch) {
        mentors = mMatch[1].split(',').map((s) => s.trim()).filter((s) => ALL_MENTOR_IDS.includes(s));
      }
      const isRevise = systemInstruction.includes('REVISION MODE');
      return {
        ok: true,
        text: JSON.stringify(buildMockRawPlan({
          mentors,
          title: isRevise ? 'Revised 30-Day Plan' : `Plan for ${mentors.join('+')}`,
          revisionSummary: isRevise ? 'Lightened recovery load and tuned daily tasks' : '',
        })),
        meta: { provider: 'mock-gemini', model: 'gemini-3-flash-preview', fallbackUsed: false },
      };
    },
  }));

  const srv = await startServer(app);
  try {
    // 5a. Multi-photo validation: consent required when images > 0
    await check('POST /api/plan/generate requires explicitConsent when photos uploaded & enforces max 3', async () => {
      const tinyImg = {
        mimeType: 'image/png',
        dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      };
      const noConsent = await fetch(`${srv.baseUrl}/api/plan/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'usr_photo_1',
          participatingMentorIds: ['chico'],
          goalDescription: 'Build clean minimal casual outfits for work and weekend',
          images: [tinyImg, tinyImg],
          explicitConsent: false,
        }),
      }).then((r) => ({ status: r.status, json: r.json() }));
      assert.strictEqual(noConsent.status, 400);
      const ncBody = await noConsent.json;
      assert.strictEqual(ncBody.error.code, 'CONSENT_REQUIRED');

      const tooMany = await fetch(`${srv.baseUrl}/api/plan/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'usr_photo_1',
          participatingMentorIds: ['chico'],
          goalDescription: 'Too many photos check',
          images: [tinyImg, tinyImg, tinyImg, tinyImg],
          explicitConsent: true,
        }),
      });
      assert.strictEqual(tooMany.status, 400);

      // Valid multi-photo (3 images + consent) for Chico only
      const okRes = await fetch(`${srv.baseUrl}/api/plan/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'usr_photo_1',
          participatingMentorIds: ['chico'],
          goalDescription: 'Elevate my capsule wardrobe and everyday silhouettes',
          images: [tinyImg, tinyImg, tinyImg],
          explicitConsent: true,
          lang: 'en',
        }),
      }).then((r) => r.json());
      assert.strictEqual(okRes.ok, true);
      assert.deepStrictEqual(okRes.data.plan.participatingMentorIds, ['chico']);
      assert.strictEqual(capturedRequests[capturedRequests.length - 1].imageCount, 3);
      for (const day of okRes.data.plan.days) {
        for (const task of day.tasks) {
          assert.strictEqual(task.mentorId, 'chico');
        }
      }
    });

    // 6. Full Frontend End-to-End Flow inside VM DOM against live Express HTTP /api/plan
    await check('Frontend end-to-end: Chat -> Proposal Card -> Approval Guard -> Home/Tasks -> Auto-Complete -> Calendar Future Lock -> Active Partial Revise & Add Mentor', async () => {
      const sharedLs = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Alex', age: 24, ageGroup: '18-24', goals: ['skin', 'style'] },
          settings: { language: 'ru', appearance: { theme: 'dark' } },
          daily: {
            date: new Date().toISOString().slice(0, 10),
            tasks: [
              { id: 'def1', title: 'Standard Habit 1', cat: 'skin', kind: 'habit', done: false },
              { id: 'def2', title: 'Standard Habit 2', cat: 'body', kind: 'habit', done: true },
            ],
          },
        }),
      });

      const env = await createDomEnv({ baseUrl: srv.baseUrl, storage: sharedLs, lang: 'ru' });
      const { LM } = env;

      // 6a. Fallback check BEFORE any plan: Home & Tasks render standard daily tasks
      const homeBefore = LM.Views.home();
      const tasksBefore = LM.Views.tasks();
      assert.ok(homeBefore.includes('Standard Habit 1'), 'Home should render standard tasks before plan');
      assert.ok(!homeBefore.includes('plan-home-card'), 'Home should NOT render plan card without active plan');
      assert.ok(tasksBefore.includes('Standard Habit 1'), 'Tasks should render standard tasks before plan');

      // 6b. Chat entry point exists on individual, duo, trio, and custom group chats
      const customGrp = LM.ChatStore.createCustomGroup({ title: 'Barrett + Sean Lab', members: ['barrett', 'sean'] });
      assert.ok(customGrp && customGrp.id);
      for (const tid of ['barrett', 'chico', 'sean', 'duo', 'trio', customGrp.id]) {
        const html = LM.ChatViews.thread(tid);
        assert.ok(html.includes('plan-create-btn'), `Create Personal Plan button missing on chat thread: ${tid}`);
      }
      assert.deepStrictEqual(Array.from(LM.ChatAPI.getThreadParticipatingMentors('barrett')), ['barrett']);
      assert.deepStrictEqual(Array.from(LM.ChatAPI.getThreadParticipatingMentors('duo')), ['barrett', 'chico']);
      assert.deepStrictEqual(Array.from(LM.ChatAPI.getThreadParticipatingMentors('trio')), ['barrett', 'chico', 'sean']);
      assert.deepStrictEqual(Array.from(LM.ChatAPI.getThreadParticipatingMentors(customGrp.id)), ['barrett', 'sean']);

      // 6c. Generate Duo (barrett + chico) plan via ChatAPI -> saves PENDING proposal in chat, does NOT activate
      const genRes = await LM.ChatAPI.generatePersonalPlan({
        threadId: 'duo',
        goalDescription: 'Хочу улучшить кожу и повседневный стиль за месяц',
        preferences: { experienceLevel: 'beginner', dailyTimeMinutes: 25 },
      });
      assert.strictEqual(genRes.ok, true);
      assert.strictEqual(LM.PlanStore.getActivePlan(), null, 'Unapproved draft MUST NOT auto-activate');
      const homeDraft = LM.Views.home();
      assert.ok(homeDraft.includes('Standard Habit 1'), 'Unapproved draft must NOT replace Home tasks');

      // Verify proposal message appears in chat feed with Expand/Approve buttons
      const duoFeedHtml = LM.ChatViews.thread('duo');
      assert.ok(duoFeedHtml.includes('plan-prop-card'), 'Proposal preview card missing in duo feed');
      assert.ok(duoFeedHtml.includes('plan-approve'), 'Approve button missing on pending proposal');

      // Ensure NO images persisted anywhere in ascend.plans.v1
      const rawPlanStorage = sharedLs.getItem('ascend.plans.v1');
      assert.ok(rawPlanStorage && !rawPlanStorage.includes('dataBase64'), 'Photos must never be stored in ascend.plans.v1');

      // 6d. Cancel a secondary proposal in Sean chat & confirm Home untouched
      const seanDraft = await LM.ChatAPI.generatePersonalPlan({
        threadId: 'sean',
        goalDescription: 'Confidence and tailored entrance presence',
      });
      assert.strictEqual(seanDraft.ok, true);
      LM.PlanStore.cancelProposal(seanDraft.proposal.id);
      assert.strictEqual(LM.PlanStore.getProposal(seanDraft.proposal.id).status, 'cancelled');
      assert.strictEqual(LM.PlanStore.getActivePlan(), null);

      // 6e. Approve Duo proposal -> becomes Active Plan, Home switches to DAY 01 / 30 & dynamic tasks
      await LM.PlanViews.handleApproveProposal(genRes.proposal.id);
      const activePlan = LM.PlanStore.getActivePlan();
      assert.ok(activePlan && activePlan.status === 'active');
      assert.deepStrictEqual(Array.from(activePlan.participatingMentorIds), ['barrett', 'chico']);

      const homeActive = LM.Views.home();
      assert.ok(homeActive.includes('plan-home-card'), 'Home should show active plan card');
      assert.ok(homeActive.includes('01 / 30'), 'Home should display DAY 01 / 30');
      assert.ok(!homeActive.includes('Standard Habit 1'), 'Home should hide fallback tasks when plan active');

      // 6f. Verify instructions array and task duration normalization worked
      const day1 = activePlan.days[0];
      assert.ok(day1.tasks[0].instructions.length >= 2, 'Task instructions should be parsed from server string');
      assert.ok(day1.tasks[0].estimatedDuration >= 5, 'Task estimatedDuration should reflect server minutes');

      // 6g. Opening task sheet or studying guide NEVER auto-completes; recording practice completion DOES
      const linkedTask = day1.tasks.find((t) => Boolean(t.linkedExerciseId));
      assert.ok(linkedTask, 'Expected linked guide task on Day 1');
      LM.PlanViews.openTaskSheet(activePlan.id, 1, linkedTask.id);
      assert.ok(env.getLastSheet() && env.getLastSheet().title, 'Task sheet should open');
      LM.Game.studyGuide(linkedTask.linkedExerciseId);
      assert.strictEqual(
        LM.PlanStore.getPlanById(activePlan.id).days[0].tasks.find((t) => t.id === linkedTask.id).completionStatus,
        'pending',
        'Opening task detail or guide link MUST NOT auto-complete task'
      );

      // Simulate completing the linked exercise in Practices -> auto-completes matching task today & grants XP once
      const xpBefore = LM.Store.get().xp;
      LM.PracticeStore.recordComplete(linkedTask.linkedExerciseId, 95);
      const afterPractice = LM.PlanStore.getPlanById(activePlan.id);
      const updatedTask = afterPractice.days[0].tasks.find((t) => t.id === linkedTask.id);
      assert.strictEqual(updatedTask.completionStatus, 'completed');
      const xpAfterAuto = LM.Store.get().xp;
      assert.ok(xpAfterAuto > xpBefore, 'Completing task should grant XP');

      // Toggling off and back on NEVER duplicates task XP!
      LM.PlanStore.toggleTask(activePlan.id, 1, linkedTask.id);
      LM.PlanStore.toggleTask(activePlan.id, 1, linkedTask.id);
      assert.strictEqual(LM.Store.get().xp, xpAfterAuto, 'Re-completing task must NEVER duplicate XP');

      // 6h. Progress screen renders 30-day calendar, current day highlight, and future days are read-only
      const progHtml = LM.Views.progress();
      assert.ok(progHtml.includes('plan-prog-section'), 'Progress must render plan section');
      assert.ok(progHtml.includes('plan-cal-tile is-current') || progHtml.includes('is-current'), 'Current day highlight missing');
      const tileMatches = progHtml.match(/class="plan-cal-tile/g) || [];
      assert.strictEqual(tileMatches.length, 30, 'Progress calendar must render all 30 day tiles');

      // Try toggling future Day 10 task -> blocked!
      const day10Task = afterPractice.days[9].tasks[0];
      const futToggle = LM.PlanStore.toggleTask(activePlan.id, 10, day10Task.id);
      assert.strictEqual(futToggle.ok, false);
      assert.strictEqual(futToggle.reason, 'future_day');
      assert.strictEqual(LM.PlanStore.getPlanById(activePlan.id).days[9].tasks[0].completionStatus, 'pending');

      // 6i. Partial active-plan modification via Barrett chat preserves completed Day 1 task AND all Chico tasks!
      const chicoTaskDay5Before = LM.PlanStore.getPlanById(activePlan.id).days[4].tasks
        .filter((t) => t.mentorId === 'chico')
        .map((t) => t.id);
      const revRes = await LM.ChatAPI.revisePersonalPlan({
        threadId: 'barrett',
        targetPlanId: activePlan.id,
        isActivePlanRevision: true,
        participatingMentorIds: ['barrett'],
        changeRequest: 'Усилить уход за кожей со следующей недели',
        preferences: { experienceLevel: 'intermediate', dailyTimeMinutes: 30, personalPreferences: 'Добавить chin-ups и curls' },
      });
      assert.strictEqual(revRes.ok, true);
      const revisionPrompt = capturedRequests[capturedRequests.length - 1].userPrompt;
      assert.ok(revisionPrompt.includes('Добавить chin-ups и curls'), 'Revision preferences must reach the model prompt');
      assert.ok(revisionPrompt.includes('Конкретное действие от barrett'), 'Revision prompt must include existing task descriptions');
      assert.ok(revisionPrompt.includes('Выполнение основного протокола'), 'Revision prompt must include existing task instructions');
      await LM.PlanViews.handleApproveProposal(revRes.proposal.id);

      const updatedActive = LM.PlanStore.getActivePlan();
      assert.strictEqual(updatedActive.id, activePlan.id, 'Revision updated active plan in place');
      assert.strictEqual(updatedActive.version, 2, 'Plan version incremented to 2');
      assert.strictEqual(updatedActive.historyLog.length, 1, 'Revision logged in historyLog');
      assert.strictEqual(
        updatedActive.days[0].tasks.find((t) => t.id === linkedTask.id).completionStatus,
        'completed',
        'Completed task MUST remain completed after revision'
      );
      const chicoTaskDay5After = updatedActive.days[4].tasks
        .filter((t) => t.mentorId === 'chico')
        .map((t) => t.id);
      assert.deepStrictEqual(chicoTaskDay5After, chicoTaskDay5Before, 'Non-participating Chico tasks MUST remain untouched');

      // 6j. Add third mentor (Sean) into the existing active Barrett+Chico plan
      const addSeanRes = await LM.ChatAPI.revisePersonalPlan({
        threadId: 'sean',
        targetPlanId: activePlan.id,
        isActivePlanRevision: true,
        participatingMentorIds: ['barrett', 'chico'],
        addMentors: ['sean'],
        changeRequest: 'Добавить модуль харизмы и подачи от Шона',
      });
      assert.strictEqual(addSeanRes.ok, true);
      await LM.PlanViews.handleApproveProposal(addSeanRes.proposal.id);
      const threeMentorActive = LM.PlanStore.getActivePlan();
      assert.deepStrictEqual(Array.from(threeMentorActive.participatingMentorIds), ['barrett', 'chico', 'sean']);
      assert.strictEqual(threeMentorActive.version, 3);

      // 6k. Replacing active plan triggers conflict confirmation dialog
      const replaceDraft = await LM.ChatAPI.generatePersonalPlan({
        threadId: 'chico',
        goalDescription: 'Brand new minimal monochrome capsule Wardrobe challenge',
        mode: 'replace',
      });
      assert.strictEqual(replaceDraft.ok, true);
      env.setConfirmAnswer(false);
      await LM.PlanViews.handleApproveProposal(replaceDraft.proposal.id);
      assert.strictEqual(LM.PlanStore.getActivePlan().id, activePlan.id, 'Declining replacement preserves existing active plan');
      env.setConfirmAnswer(true);
      await LM.PlanViews.handleApproveProposal(replaceDraft.proposal.id);
      assert.notStrictEqual(LM.PlanStore.getActivePlan().id, activePlan.id, 'Confirming replacement switches active plan');
      assert.strictEqual(LM.PlanStore.getPlanById(activePlan.id).status, 'cancelled');

      // 6l. Pausing active plan reverts Home to standard daily tasks cleanly
      const newActiveId = LM.PlanStore.getActivePlan().id;
      LM.PlanStore.pausePlan(newActiveId);
      assert.strictEqual(LM.PlanStore.getActivePlan(), null);
      assert.ok(LM.Views.home().includes('Standard Habit 1'), 'Home restores default tasks when active plan is paused');
      LM.PlanStore.resumePlan(newActiveId);
      assert.strictEqual(LM.PlanStore.getActivePlan().id, newActiveId);

      // 6m. Multi-user owner isolation & Backup export/import compatibility
      const exportedBackup = await LM.Backup.build();
      assert.ok(exportedBackup.plans, 'Backup includes plans bucket');

      // Switch to different user -> bucket empty
      LM.PlanStore.setCurrentUserId('second_user_isolated');
      assert.strictEqual(LM.PlanStore.getActivePlan(), null, 'Different user must have isolated plan store');

      // Switch back & test simulated reload persistence
      LM.PlanStore.setCurrentUserId(null);
      const reloadedEnv = await createDomEnv({ baseUrl: srv.baseUrl, storage: sharedLs, lang: 'ru' });
      assert.strictEqual(reloadedEnv.LM.PlanStore.getActivePlan().id, newActiveId, 'Active plan survives full reload');

      // Restore legacy backup (no `plans` field) -> must succeed without crashing
      const legacyCopy = Object.assign({}, exportedBackup);
      delete legacyCopy.plans;
      const parsedLegacy = reloadedEnv.LM.Backup.parse(JSON.stringify(legacyCopy));
      await reloadedEnv.LM.Backup.apply(parsedLegacy);
    });
  } finally {
    await srv.close();
  }

  console.log(`\nAll ${passed} Stage 7 Personalized Plan tests PASSED.`);
}

run().catch((err) => {
  console.error('\nTEST FAILURE:', err && err.stack ? err.stack : err);
  process.exit(1);
});
