/* Stage 5: Neck Curls guide, practice routine, i18n parity, and 2D Canvas animation verification. */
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
    setLineDash: () => {},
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
      guideId: 'body-neck-curls',
      tasks: [
        { id: 't1', kind: 'habit', title: 'Hydrate', cat: 'health', xp: 20, done: false },
        { id: 'guide:body-neck-curls', kind: 'guide', title: 'Neck Curls', cat: 'body', xp: 30, done: false }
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

  // Minimal Store/Game/UI stubs matching what views, practices, i18n expect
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
      dateKey: () => '2026-11-29',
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
        ncPhase: mPhase ? mPhase[1] : 'all',
        ncPaused: mPaused ? mPaused[1] : '0',
        animKey: mKey ? mKey[1] : '0'
      }
    };
    rafQueue = [];
    sandbox.LM.NeckCurlDemo.syncDOM();
    return { canvasMock, flushFrame: (ts) => { const fns = rafQueue.splice(0); fns.forEach(fn => fn(ts)); } };
  }

  return { sandbox, storeState, docEl, mountStage };
}

(function run() {
  const { sandbox, storeState, docEl, mountStage } = createHarness();
  const { LM } = sandbox;

  // 1. Guide & Practice Structure
  assert.strictEqual(LM.GUIDES.length, 37, 'Expected 37 guides including Neck Curls and eye/facial set');
  const guide = LM.GUIDES.find(g => g.id === 'body-neck-curls');
  assert.ok(guide, 'body-neck-curls guide must exist in LM.GUIDES');
  assert.strictEqual(guide.cat, 'body');
  assert.strictEqual(guide.title, 'Neck Curls');
  assert.ok(/2–3 sessions per week/i.test(guide.frequency) && /bodyweight only/i.test(guide.frequency), 'Conservative frequency and bodyweight start must be stated');
  assert.ok(/2–3 sets of 12–15/i.test(guide.steps.join(' ')), 'Conservative 2-3 sets x 12-15 reps volume must be stated');
  assert.ok(/dizziness|pain|numbness|cervical/i.test(guide.risks), 'Safety warnings must be explicit');
  assert.ok(/unweighted/i.test(guide.mechanism), 'Should advise starting unweighted');

  const rawPractice = LM.PRACTICES['body-neck-curls'];
  assert.ok(rawPractice, 'body-neck-curls practice must exist');
  assert.strictEqual(rawPractice.steps.length, 3);
  assert.strictEqual(rawPractice.steps[1].kind, 'reps');
  assert.strictEqual(rawPractice.steps[1].sets, 3);
  assert.strictEqual(rawPractice.steps[1].repsTarget, 15);
  assert.ok(rawPractice.steps.every(st => st.demo === 'neck-curls' && !st.rig), 'All steps use neck-curls canvas demo without colliding with 30 SVG rigs');

  // 2. Preserve existing 30 rich SVG rigs validation untouched
  const rigCheck = LM.DemoEngine.validatePhases(LM.PRACTICES);
  assert.strictEqual(rigCheck.ok, true, 'DemoEngine.validatePhases must pass: ' + JSON.stringify(rigCheck));
  assert.strictEqual(rigCheck.checkedRigs, 30, 'Exact 30 rich SVG rigs count must be preserved');

  // 3. i18n EN -> RU full key parity
  const missingInRu = Object.keys(LM.Dict.en).filter(k => !(k in LM.Dict.ru));
  assert.deepStrictEqual(missingInRu, [], 'Missing EN keys in RU: ' + missingInRu.join(', '));
  assert.ok(LM.Dict.en['guides.searchPlaceholder'].includes('37'), 'EN search placeholder shows 37');
  assert.ok(LM.Dict.ru['guides.searchPlaceholder'].includes('37'), 'RU search placeholder shows 37');

  // 4. Views rendering in EN & RU
  storeState.settings.language = 'en';
  LM.I18n.init();
  const enGuideHtml = LM.Views.guide('body-neck-curls');
  assert.ok(enGuideHtml.includes('Neck Curls'), 'EN guide title rendered');
  assert.ok(enGuideHtml.includes('gd-demo-card is-rich is-nc'), 'Canvas demo card classes present');
  assert.ok(enGuideHtml.includes('id="gd-nc-toggle"'), 'Guide play/pause toggle present');
  assert.ok(enGuideHtml.includes('data-act="gd-replay"'), 'Guide replay button present');
  assert.ok(enGuideHtml.includes('Bench Setup') && enGuideHtml.includes('Curl Up') && enGuideHtml.includes('Slow Lower'), 'EN phase buttons rendered');
  assert.ok(enGuideHtml.includes('<canvas class="nc-canvas"'), '2D canvas element rendered');

  const enPracticeHtml = LM.Views.practice('body-neck-curls');
  assert.ok(enPracticeHtml.includes('<canvas class="nc-canvas"'), 'Practice mode renders 2D canvas');
  assert.ok(enPracticeHtml.includes('id="pr-demo-pause"'), 'Practice demo pause button present');
  assert.ok(enPracticeHtml.includes('data-act="pr-phase"'), 'Practice phase controls present');

  storeState.settings.language = 'ru';
  LM.I18n.init();
  const ruGuideHtml = LM.Views.guide('body-neck-curls');
  assert.ok(ruGuideHtml.includes('Сгибания шеи (Neck Curls)'), 'RU guide title rendered');
  assert.ok(ruGuideHtml.includes('Передние мышцы шеи'), 'RU anatomical zone label rendered');
  assert.ok(ruGuideHtml.includes('Исходная поза') && ruGuideHtml.includes('Подъём вверх') && ruGuideHtml.includes('Медленно вниз'), 'RU phase buttons rendered');
  assert.ok(!/practice\.body-neck-curls|guide\.body-neck-curls|demo\.zone\.neckCurls/.test(ruGuideHtml), 'No raw unresolved i18n keys in RU guide view');

  // Existing guide regression check (pure SVG rig without Canvas upgrade)
  const existingRichHtml = LM.Views.guide('body-posture');
  assert.ok(existingRichHtml.includes('demo-stage-rich') && !existingRichHtml.includes('demo-stage-nc'), 'Existing SVG rig guides unaffected');

  // 5. 2D Canvas animation draw verification across phases and reduced-motion
  const { canvasMock: mAll, flushFrame } = mountStage(enGuideHtml);
  flushFrame(1016);
  flushFrame(1600);
  const angleLabelsAll = mAll.calls.filter(c => Array.isArray(c) && c[0] === 'fillText').map(c => c[1]);
  assert.ok(angleLabelsAll.some(t => /^\d+°$/.test(t)), 'HUD degree angle readout drawn on canvas');
  assert.ok(mAll.calls.some(c => Array.isArray(c) && c[0] === 'bCurve'), 'Sculpted anatomy curves rendered');
  assert.ok(mAll.calls.some(c => Array.isArray(c) && c[0] === 'ellipse'), 'Sculpted ear landmark rendered');

  // Inspect phase 0 vs phase 1 produces distinct flexion angles
  LM.Views.st.gdPhase['body-neck-curls'] = 0;
  const p0Html = LM.Views.guide('body-neck-curls');
  const { canvasMock: mP0, flushFrame: f0 } = mountStage(p0Html);
  for (let i = 0; i < 40; i++) f0(2000 + i * 32);
  const degP0 = mP0.calls.filter(c => Array.isArray(c) && c[0] === 'fillText' && /^\d+°$/.test(c[1])).pop()[1];

  LM.Views.st.gdPhase['body-neck-curls'] = 1;
  const p1Html = LM.Views.guide('body-neck-curls');
  const { canvasMock: mP1, flushFrame: f1 } = mountStage(p1Html);
  for (let i = 0; i < 40; i++) f1(3400 + i * 32);
  const degP1 = mP1.calls.filter(c => Array.isArray(c) && c[0] === 'fillText' && /^\d+°$/.test(c[1])).pop()[1];

  assert.strictEqual(degP0, '0°', 'Phase 0 neutral setup holds 0° flexion');
  assert.ok(parseInt(degP1, 10) >= 28 && parseInt(degP1, 10) <= 33, 'Phase 1 concentric peak curls to ~30-32°, got ' + degP1);

  // Reduced-motion renders clean static pose without crashing
  docEl.dataset.motion = 'off';
  LM.Views.st.gdPhase['body-neck-curls'] = 'all';
  const rmHtml = LM.Views.guide('body-neck-curls');
  const { canvasMock: mRM } = mountStage(rmHtml);
  const degRM = mRM.calls.filter(c => Array.isArray(c) && c[0] === 'fillText' && /^\d+°$/.test(c[1])).pop()[1];
  assert.ok(parseInt(degRM, 10) > 15, 'Reduced motion shows illustrative non-zero anatomical curl pose: ' + degRM);

  // 6. Built public artifacts check
  const pubIndex = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(pubIndex.includes('/js/neck-curl-demo.js'), 'public/index.html loads neck-curl-demo.js');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'js', 'neck-curl-demo.js')), 'public/js/neck-curl-demo.js exists');

  console.log('✓ Stage 5 Neck Curls checks passed (37 guides, 30 SVG rigs intact, EN/RU parity, 2D canvas kinematics & phases verified)');
})();
