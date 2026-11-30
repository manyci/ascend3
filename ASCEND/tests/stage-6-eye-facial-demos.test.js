/* Stage 6: Eye Exercises, Facial Massages, and Chin Tucks 2D Canvas demonstrations verification. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const ASCEND = path.join(ROOT, 'ASCEND');

function createCanvasMock() {
  const calls = [];
  const makeGrad = () => ({ addColorStop: () => {} });
  const ctx = {
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    clearRect: (...a) => calls.push(['clearRect', ...a]),
    fillRect: (...a) => calls.push(['fillRect', ...a]),
    translate: (...a) => calls.push(['translate', ...a]),
    scale: (...a) => calls.push(['scale', ...a]),
    rotate: (...a) => calls.push(['rotate', ...a]),
    beginPath: () => calls.push('beginPath'),
    closePath: () => calls.push('closePath'),
    moveTo: (...a) => calls.push(['moveTo', ...a]),
    lineTo: (...a) => calls.push(['lineTo', ...a]),
    quadraticCurveTo: (...a) => calls.push(['qCurve', ...a]),
    bezierCurveTo: (...a) => calls.push(['bCurve', ...a]),
    arc: (...a) => calls.push(['arc', ...a]),
    ellipse: (...a) => calls.push(['ellipse', ...a]),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    clip: () => calls.push('clip'),
    setLineDash: () => {},
    measureText: (s) => ({ width: String(s || '').length * 6 }),
    fillText: (...a) => calls.push(['fillText', ...a]),
    createRadialGradient: () => makeGrad(),
    createLinearGradient: () => makeGrad(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic'
  };
  return { ctx, calls };
}

function createHarness() {
  const storeState = {
    xp: 240,
    createdAt: Date.now() - 86400000 * 10,
    profile: { nickname: 'Tester', avatar: null },
    daily: {
      guideId: 'face-eye-tracking',
      tasks: [
        { id: 't1', kind: 'habit', title: 'Hydrate', cat: 'health', xp: 20, done: false }
      ]
    },
    days: {},
    history: [],
    stats: { tasks: 4, guides: 2 },
    favorites: [],
    studied: {},
    achievements: {},
    settings: {
      language: 'en',
      appearance: { theme: 'dark', grain: false, reduceMotion: false },
      notifications: { enabled: false, time: '20:00' },
      privacy: { blurPhotos: true }
    }
  };

  let canvasEl = null;
  let canvasMock = null;
  let rafQueue = [];

  const docEl = {
    lang: 'en',
    dataset: { theme: 'dark', motion: 'on', grain: 'off' }
  };

  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    JSON,
    Intl,
    encodeURIComponent,
    decodeURIComponent,
    performance: { now: () => 1000 },
    requestAnimationFrame: (fn) => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame: () => {},
    ResizeObserver: undefined,
    localStorage: (() => {
      const m = new Map();
      return {
        getItem: k => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: k => m.delete(k)
      };
    })(),
    document: {
      documentElement: docEl,
      title: 'ASCEND',
      body: { contains: (node) => node === canvasEl },
      querySelectorAll: () => [],
      querySelector: (sel) => {
        if (sel === '.demo-stage-nc' && canvasEl) {
          return {
            dataset: canvasEl._stageDataset,
            classList: { toggle: () => {} },
            querySelector: (s) => (s === 'canvas.nc-canvas' ? canvasEl : null)
          };
        }
        return null;
      }
    },
    window: null
  };
  sandbox.window = sandbox;
  sandbox.matchMedia = () => ({ matches: false });

  vm.createContext(sandbox);

  const load = (rel) => {
    const code = fs.readFileSync(path.join(ASCEND, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  };

  vm.runInContext(`
    window.LM = {
      esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
      icon: name => '<i class="ic-' + name + '"></i>',
      fmt: n => String(n),
      pips: n => '<span class="pips">' + n + '</span>',
      hexHTML: () => '<span class="hex"></span>',
      avatarHTML: () => '<span class="av"></span>',
      dateLabel: d => String(d),
      Store: {
        get: () => __state,
        update: fn => fn(__state),
        isPersistent: () => true
      }
    };
  `, sandbox);
  sandbox.__state = storeState;

  load('js/i18n.js');
  load('js/i18n/en.js');
  load('js/i18n/ru.js');
  load('js/data.js');
  load('js/demos.js');
  load('js/neck-curl-demo.js');
  load('js/face-eye-demos.js');
  load('js/practices.js');

  vm.runInContext(`
    LM.Game = {
      guideById: id => LM.GUIDES.find(g => g.id === id),
      streakState: () => ({ current: 3, atRisk: false }),
      lastDays: () => [],
      weekStats: () => ({ xp: 50, pct: 10 }),
      dateKey: () => '2026-11-30',
      addDays: d => d,
      diffDays: () => 0,
      levelInfo: () => ({ level: 3, cur: 40, need: 100, pct: 40 }),
      taskDef: () => null,
      achievementProgress: () => ({ cur: 0, goal: 1 })
    };
    LM.progressionView = () => ({ isLooksmaxxing: false, primaryLabel: 'Level 3', xpLine: '40/100', barPct: 40, li: { level: 3 }, statLabel: 'Level', statValue: '3' });
    LM.catById = id => LM.CATEGORIES.find(c => c.id === id) || { id, label: id };
    LM.catLabel = c => LM.I18n.content('cat.' + c.id, c.label);
    LM.catSub = c => LM.I18n.content('cat.' + c.id + '.sub', c.sub || '');
    LM.guideTitle = g => LM.I18n.content('guide.' + g.id + '.title', g.title);
    LM.guideField = (g, f) => LM.I18n.content('guide.' + g.id + '.' + f, g[f]);
    LM.evLabel = ev => LM.I18n.content('ev.' + ev, ev);
    LM.evNote = ev => LM.I18n.content('ev.' + ev + '.note', ev);
    LM.taskTitle = t => t.title;
    LM.historyTitle = h => h.title || '';
    LM.achName = a => a.name;
    LM.achDesc = a => a.desc;
  `, sandbox);

  load('js/views.js');

  function mountStage(html) {
    const mDemo = html.match(/data-nc-demo="([^"]+)"/);
    const mView = html.match(/data-nc-view="([^"]+)"/);
    const mPhase = html.match(/data-nc-phase="([^"]+)"/);
    const mPaused = html.match(/data-nc-paused="([^"]+)"/);
    const mKey = html.match(/data-anim-key="([^"]+)"/);
    canvasMock = createCanvasMock();
    canvasEl = {
      width: 440,
      height: 264,
      clientWidth: 360,
      getBoundingClientRect: () => ({ width: 360, height: 216 }),
      getContext: (kind) => (kind === '2d' ? canvasMock.ctx : null),
      _stageDataset: {
        ncDemo: mDemo ? mDemo[1] : 'neck-curls',
        ncView: mView ? mView[1] : 'profile',
        ncPhase: mPhase ? mPhase[1] : 'all',
        ncPaused: mPaused ? mPaused[1] : '0',
        animKey: mKey ? mKey[1] : '0'
      }
    };
    rafQueue = [];
    sandbox.LM.NeckCurlDemo.syncDOM();
    return {
      canvasMock,
      flushFrame: (ts) => {
        const fns = rafQueue.splice(0);
        fns.forEach(fn => fn(ts));
      }
    };
  }

  return { sandbox, storeState, docEl, mountStage };
}

(function run() {
  const { sandbox, storeState, docEl, mountStage } = createHarness();
  const { LM } = sandbox;

  const NEW_GUIDES = [
    { id: 'face-eye-tracking', demo: 'eye-tracking', titleEn: 'Eye Tracking', titleRu: 'Гимнастика для глаз (Eye Tracking)' },
    { id: 'face-eye-relaxation', demo: 'eye-relaxation', titleEn: 'Eye Relaxation', titleRu: 'Расслабление глаз (Eye Relaxation)' },
    { id: 'face-lymphatic-massage', demo: 'lymphatic-massage', titleEn: 'Lymphatic Drainage Massage', titleRu: 'Лимфодренажный массаж лица' },
    { id: 'face-under-eye-massage', demo: 'under-eye-massage', titleEn: 'Under-Eye Massage', titleRu: 'Массаж зоны под глазами' },
    { id: 'face-jawline-massage', demo: 'jawline-massage', titleEn: 'Jawline Massage', titleRu: 'Массаж линии челюсти' },
    { id: 'face-cheek-massage', demo: 'cheek-massage', titleEn: 'Cheek Massage', titleRu: 'Массаж щёк' },
    { id: 'face-forehead-massage', demo: 'forehead-massage', titleEn: 'Forehead & Temple Massage', titleRu: 'Массаж лба и висков' },
    { id: 'face-masseter-massage', demo: 'masseter-massage', titleEn: 'Masseter Massage', titleRu: 'Массаж жевательных мышц (массетеров)' }
  ];

  // 1. Guides & Practice catalog integrity
  assert.strictEqual(LM.GUIDES.length, 37, 'Expected 37 total guides');
  const rigCheck = LM.DemoEngine.validatePhases(LM.PRACTICES);
  assert.strictEqual(rigCheck.ok, true, 'DemoEngine.validatePhases must pass: ' + JSON.stringify(rigCheck));
  assert.strictEqual(rigCheck.checkedRigs, 30, 'Exact 30 rich SVG rigs preserved');

  for (const item of NEW_GUIDES) {
    const g = LM.GUIDES.find(x => x.id === item.id);
    assert.ok(g, 'Guide missing: ' + item.id);
    assert.strictEqual(g.cat, 'face', item.id + ' must belong to face category');
    assert.strictEqual(g.title, item.titleEn, item.id + ' EN title mismatch');
    assert.ok(Array.isArray(g.steps) && g.steps.length >= 3, item.id + ' has detailed steps');
    assert.ok(g.risks && g.risks.length > 20, item.id + ' has explicit safety warnings');

    const p = LM.PRACTICES[item.id];
    assert.ok(p, 'Practice missing: ' + item.id);
    assert.strictEqual(p.steps.length, 3, item.id + ' must have 3 practice steps');
    for (let i = 0; i < 3; i++) {
      const st = p.steps[i];
      assert.strictEqual(st.demo, item.demo, item.id + ' step ' + i + ' demo mismatch');
      assert.ok(!st.rig, item.id + ' step ' + i + ' must not collide with SVG rigs');
      assert.ok(Array.isArray(st.phases) && st.phases.length === 3, item.id + ' step ' + i + ' must have 3 phases');
    }
  }

  // Realistic safety / non-structural claims check
  const underEye = LM.GUIDES.find(g => g.id === 'face-under-eye-massage');
  assert.ok(/eyeball|globe|orbital/i.test(underEye.risks) && /temporary/i.test(underEye.improves + ' ' + underEye.timeline), 'Under-eye massage protects globe and sets realistic temporary expectations');
  const lymph = LM.GUIDES.find(g => g.id === 'face-lymphatic-massage');
  assert.ok(/temporar/i.test(lymph.mechanism), 'Lymphatic massage states temporary fluid reduction');

  // 2. Full EN -> RU i18n parity
  const missingInRu = Object.keys(LM.Dict.en).filter(k => !(k in LM.Dict.ru));
  assert.deepStrictEqual(missingInRu, [], 'Missing EN keys in RU: ' + missingInRu.join(', '));
  assert.ok(LM.Dict.en['guides.searchPlaceholder'].includes('37'));
  assert.ok(LM.Dict.ru['guides.searchPlaceholder'].includes('37'));

  // 3. Render every new guide & practice in EN + RU without unresolved keys
  for (const lang of ['en', 'ru']) {
    storeState.settings.language = lang;
    LM.I18n.init();
    for (const item of NEW_GUIDES) {
      const gdHtml = LM.Views.guide(item.id);
      assert.ok(gdHtml.includes('data-nc-demo="' + item.demo + '"'), lang + ' guide ' + item.id + ' renders canvas demo');
      assert.ok(gdHtml.includes('<canvas class="nc-canvas"'), lang + ' guide ' + item.id + ' contains canvas');
      const expTitle = LM.esc(lang === 'en' ? item.titleEn : item.titleRu);
      assert.ok(gdHtml.includes(expTitle), lang + ' guide ' + item.id + ' title localized');
      assert.ok(!/practice\.face-|guide\.face-|demo\.zone\./.test(gdHtml), lang + ' guide ' + item.id + ' has no unresolved i18n keys');

      const prHtml = LM.Views.practice(item.id);
      assert.ok(prHtml.includes('data-nc-demo="' + item.demo + '"'), lang + ' practice ' + item.id + ' renders canvas demo');
      assert.ok(!/practice\.face-|guide\.face-|demo\.zone\./.test(prHtml), lang + ' practice ' + item.id + ' has no unresolved i18n keys');
    }
  }

  // 4. Chin Tucks upgrade (face-jawline Step 0 + face-tongue Step 2)
  storeState.settings.language = 'en';
  LM.I18n.init();
  const jawHtmlProfile = LM.Views.guide('face-jawline');
  assert.ok(jawHtmlProfile.includes('demo-stage-nc') && jawHtmlProfile.includes('demo-stage-rich'), 'face-jawline preserves demo-stage-rich while upgrading to 2D Canvas');
  assert.ok(jawHtmlProfile.includes('data-nc-demo="chin-tuck"'), 'face-jawline Step 0 uses chin-tuck canvas');
  assert.ok(jawHtmlProfile.includes('view-profile') && jawHtmlProfile.includes('data-act="gd-view"'), 'face-jawline exposes Profile | Front switcher');

  LM.Views.st.gdView['face-jawline'] = 'front';
  LM.Views.st.gdPhase['face-jawline'] = 1;
  const jawHtmlFront = LM.Views.guide('face-jawline');
  assert.ok(jawHtmlFront.includes('view-front') && jawHtmlFront.includes('phase-1') && jawHtmlFront.includes('data-nc-view="front"'), 'face-jawline switches cleanly to front view and phase 1');
  LM.Views.st.gdView['face-jawline'] = 'profile';
  LM.Views.st.gdPhase['face-jawline'] = 'all';

  // Verify face-tongue Step 2 also uses Canvas chin-tuck
  LM.Views.st.pr = { id: 'face-tongue', step: 2, total: 30, remaining: 30, paused: false, done: false, elapsed: 0, view: 'profile', phase: 'all', animKey: 0, repSet: 1, repCount: 0 };
  const tongueStep2Html = LM.Views.practice('face-tongue');
  assert.ok(tongueStep2Html.includes('data-nc-demo="chin-tuck"'), 'face-tongue Step 2 uses chin-tuck canvas');
  LM.Views.st.pr = null;

  // Verify Chin Tuck profile canvas renders CORRECT vs WRONG comparison labels in EN and RU
  const { canvasMock: ctEnMock, flushFrame: ctEnFlush } = mountStage(jawHtmlProfile);
  ctEnFlush(1040);
  const ctEnTexts = ctEnMock.calls.filter(c => Array.isArray(c) && c[0] === 'fillText').map(c => c[1]);
  assert.ok(ctEnTexts.some(t => t.includes('CORRECT')) && ctEnTexts.some(t => t.includes('WRONG')), 'Chin Tuck profile canvas renders CORRECT/WRONG visual check in EN');

  storeState.settings.language = 'ru';
  LM.I18n.init();
  const jawRuHtml = LM.Views.guide('face-jawline');
  const { canvasMock: ctRuMock, flushFrame: ctRuFlush } = mountStage(jawRuHtml);
  ctRuFlush(1100);
  const ctRuTexts = ctRuMock.calls.filter(c => Array.isArray(c) && c[0] === 'fillText').map(c => c[1]);
  assert.ok(ctRuTexts.some(t => t.includes('ВЕРНО')) && ctRuTexts.some(t => t.includes('НЕВЕРНО')), 'Chin Tuck profile canvas renders ВЕРНО/НЕВЕРНО in RU');

  // 5. Render & draw-test ALL 9 Canvas demos across phase 'all', 0, 1, 2 and reduced-motion
  storeState.settings.language = 'en';
  LM.I18n.init();
  const ALL_CANVAS_DEMOS = [
    { guideId: 'face-jawline', demoId: 'chin-tuck' },
    ...NEW_GUIDES.map(g => ({ guideId: g.id, demoId: g.demo }))
  ];

  for (const entry of ALL_CANVAS_DEMOS) {
    docEl.dataset.motion = 'on';
    for (const ph of ['all', 0, 1, 2]) {
      LM.Views.st.gdPhase[entry.guideId] = ph;
      const html = LM.Views.guide(entry.guideId);
      const { canvasMock, flushFrame } = mountStage(html);
      flushFrame(1500);
      flushFrame(2100);
      assert.ok(canvasMock.calls.some(c => Array.isArray(c) && c[0] === 'bCurve'), entry.demoId + ' phase ' + ph + ' draws anatomical curves');
      assert.ok(canvasMock.calls.some(c => Array.isArray(c) && c[0] === 'fillText'), entry.demoId + ' phase ' + ph + ' draws HUD labels');
    }

    // Reduced-motion static draw
    docEl.dataset.motion = 'off';
    LM.Views.st.gdPhase[entry.guideId] = 'all';
    const rmHtml = LM.Views.guide(entry.guideId);
    const { canvasMock: rmMock } = mountStage(rmHtml);
    assert.ok(rmMock.calls.some(c => Array.isArray(c) && c[0] === 'bCurve'), entry.demoId + ' renders cleanly under reduced motion');
  }

  // 6. Built public artifacts check
  const pubIndex = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(pubIndex.includes('/js/face-eye-demos.js'), 'public/index.html loads face-eye-demos.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'js', 'face-eye-demos.js')), 'public/js/face-eye-demos.js exists');

  console.log('✓ Stage 6 Eye & Facial Canvas demos verified (8 new guides, Chin Tucks upgrade, 37 total guides, 30 SVG rigs intact, EN/RU parity, all phases & reduced motion)');
})();
