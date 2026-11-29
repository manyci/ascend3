/* Stage 4.8 verification suite — Third Mentor Sean, Trio Mode & Maximum Lookmaxxing Culture Mode */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const { createBarrettRouter, buildBarrettSystemInstruction } = require('../../server/barrett');
const { createChicoRouter, buildChicoSystemInstruction } = require('../../server/chico');
const { createSeanRouter, buildSeanSystemInstruction, sanitizeSeanSettings } = require('../../server/sean');
const { createDuoRouter } = require('../../server/duo');
const {
  createTrioRouter,
  VALID_TRIO_TARGETS,
  resolveTrioTargets,
  detectTrioMentions,
  scoreTrioDomains,
  analyzeTrailingAutonomousState,
} = require('../../server/trio');
const {
  sanitizeCultureMode,
  buildLookmaxxingCultureAddon,
} = require('../../server/lookmaxxing-culture');

const ROOT = path.join(__dirname, '..');
const WORKSPACE_ROOT = path.join(ROOT, '..');

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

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

function createDomEnv({ baseUrl, storage, hash = '#/chat/trio', lang = 'ru' }) {
  const ls = storage || makeMemoryStorage({
    'ascend.state': JSON.stringify({
      version: 3,
      profile: { nickname: 'Max', age: 23, ageGroup: '18-24', goals: ['skin', 'style', 'posture'] },
      settings: { language: lang, appearance: { theme: 'dark' } },
      daily: {
        date: new Date().toISOString().slice(0, 10),
        tasks: [
          { id: 't1', title: 'SPF 30+ утром', cat: 'skin', kind: 'habit', done: false },
          { id: 't2', title: 'Осанка 5 мин', cat: 'body', kind: 'habit', done: true },
        ],
      },
    }),
  });
  const timers = new Set();
  const intervals = new Set();
  const docListeners = new Map();
  const docCaptureListeners = new Map();
  const winListeners = new Map();

  function parseAttrs(raw) {
    const attrs = {};
    const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let m;
    while ((m = re.exec(raw))) {
      attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    }
    return attrs;
  }

  function matchesSel(node, sel) {
    if (!node || !node.tagName) return false;
    const parts = sel.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!matchesSel(node, parts[parts.length - 1])) return false;
      let cur = node.parentNode;
      for (let i = parts.length - 2; i >= 0; i -= 1) {
        while (cur && !matchesSel(cur, parts[i])) cur = cur.parentNode;
        if (!cur) return false;
        cur = cur.parentNode;
      }
      return true;
    }
    let rem = sel.trim();
    const tagM = rem.match(/^[a-zA-Z0-9_-]+/);
    if (tagM) {
      if (node.tagName !== tagM[0].toUpperCase()) return false;
      rem = rem.slice(tagM[0].length);
    }
    while (rem.length) {
      if (rem[0] === '#') {
        const m = rem.match(/^#([a-zA-Z0-9_-]+)/);
        if (!m || node.id !== m[1]) return false;
        rem = rem.slice(m[0].length);
      } else if (rem[0] === '.') {
        const m = rem.match(/^\.([a-zA-Z0-9_-]+)/);
        if (!m || !node.classList.contains(m[1])) return false;
        rem = rem.slice(m[0].length);
      } else if (rem[0] === '[') {
        const m = rem.match(/^\[([a-zA-Z0-9_:-]+)(?:=["']?([^"'\]]*)["']?)?\]/);
        if (!m) return false;
        const val = node.getAttribute(m[1]);
        if (val === null) return false;
        if (m[2] !== undefined && val !== m[2]) return false;
        rem = rem.slice(m[0].length);
      } else {
        return false;
      }
    }
    return true;
  }

  function makeEl(tag, initialAttrs = {}) {
    const attrs = new Map();
    const children = [];
    const classes = new Set();
    const listeners = new Map();
    let inner = '';
    let textVal = '';
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      nodeType: 1,
      parentNode: null,
      children,
      style: {},
      scrollTop: 0,
      scrollHeight: 200,
      selectionStart: 0,
      selectionEnd: 0,
      dataset: new Proxy({}, {
        get(_, prop) {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (ch) => '-' + ch.toLowerCase());
          return attrs.has(k) ? attrs.get(k) : undefined;
        },
        set(_, prop, val) {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (ch) => '-' + ch.toLowerCase());
          attrs.set(k, String(val));
          return true;
        },
      }),
      classList: {
        add: (...names) => names.forEach((n) => n && classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        contains: (n) => classes.has(n),
        toggle: (n, force) => {
          const on = force === undefined ? !classes.has(n) : Boolean(force);
          if (on) classes.add(n); else classes.delete(n);
          return on;
        },
      },
      get id() { return attrs.get('id') || ''; },
      set id(v) { attrs.set('id', String(v)); },
      get className() { return Array.from(classes).join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        attrs.set('class', el.className);
      },
      get value() { return attrs.get('value') || ''; },
      set value(v) { attrs.set('value', String(v == null ? '' : v)); },
      get disabled() { return attrs.has('disabled'); },
      set disabled(v) { if (v) attrs.set('disabled', ''); else attrs.delete('disabled'); },
      get hidden() { return attrs.has('hidden'); },
      set hidden(v) { if (v) attrs.set('hidden', ''); else attrs.delete('hidden'); },
      get checked() { return attrs.has('checked'); },
      set checked(v) { if (v) attrs.set('checked', ''); else attrs.delete('checked'); },
      setAttribute(name, val) {
        const k = String(name).toLowerCase();
        attrs.set(k, String(val == null ? '' : val));
        if (k === 'class') {
          classes.clear();
          String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        }
      },
      getAttribute(name) {
        const k = String(name).toLowerCase();
        if (k === 'class') return el.className;
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(name) { return attrs.has(String(name).toLowerCase()); },
      removeAttribute(name) { attrs.delete(String(name).toLowerCase()); },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      remove() {
        if (!el.parentNode) return;
        const idx = el.parentNode.children.indexOf(el);
        if (idx >= 0) el.parentNode.children.splice(idx, 1);
        el.parentNode = null;
      },
      contains(other) {
        if (other === el) return true;
        for (const c of children) {
          if (c.contains(other)) return true;
        }
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (matchesSel(cur, sel)) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const c of node.children) {
            if (matchesSel(c, sel)) out.push(c);
            walk(c);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (arr) listeners.set(type, arr.filter((f) => f !== fn));
      },
      dispatchEvent(ev) {
        const event = Object.assign({
          type: 'click',
          target: el,
          defaultPrevented: false,
          preventDefault() { event.defaultPrevented = true; },
          stopPropagation() { event._stopped = true; },
        }, ev);
        const capFns = docCaptureListeners.get(event.type) || [];
        for (const fn of capFns) {
          if (event._stopped) break;
          fn(event);
        }
        let cur = el;
        while (cur && !event._stopped) {
          const fns = cur._listeners.get(event.type) || [];
          for (const fn of fns) fn(event);
          cur = cur.parentNode;
        }
        if (!event._stopped) {
          const docFns = docListeners.get(event.type) || [];
          for (const fn of docFns) fn(event);
        }
        return !event.defaultPrevented;
      },
      click() { return el.dispatchEvent({ type: 'click', target: el }); },
      focus() { doc.activeElement = el; },
      select() {},
      setSelectionRange(s, e) { el.selectionStart = s; el.selectionEnd = e; },
      scrollIntoView() {},
      _listeners: listeners,
      _addText(t) { textVal += t; },
      get textContent() { return textVal; },
      set textContent(v) { textVal = String(v == null ? '' : v); },
      get innerHTML() { return inner; },
      set innerHTML(html) {
        inner = String(html || '');
        children.length = 0;
        textVal = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const voidTags = new Set(['input', 'img', 'br', 'hr', 'path', 'circle', 'line', 'rect', 'polygon', 'stop']);
        const stack = [el];
        const tagRe = /<\/?([a-zA-Z0-9_-]+)([^>]*)>|([^<]+)/g;
        let m;
        while ((m = tagRe.exec(inner))) {
          if (m[3]) {
            if (stack.length > 1) stack[stack.length - 1]._addText(m[3]);
            continue;
          }
          const full = m[0];
          const tName = m[1].toLowerCase();
          if (full.startsWith('</')) {
            if (stack.length > 1) stack.pop();
            continue;
          }
          const selfClose = full.endsWith('/>') || voidTags.has(tName);
          const child = makeEl(tName, parseAttrs(m[2] || ''));
          stack[stack.length - 1].appendChild(child);
          if (!selfClose) stack.push(child);
        }
      },
    };
    for (const [k, v] of Object.entries(initialAttrs)) el.setAttribute(k, v);
    return el;
  }

  const bodyEl = makeEl('body');
  const shellEl = makeEl('div', { class: 'shell' });
  const appEl = makeEl('div', { id: 'app', class: 'app' });
  const viewEl = makeEl('main', { id: 'view', class: 'view' });
  const navEl = makeEl('nav', { id: 'nav', class: 'nav' });
  const toastsEl = makeEl('div', { id: 'toasts', class: 'toasts' });
  appEl.appendChild(viewEl);
  appEl.appendChild(navEl);
  appEl.appendChild(toastsEl);
  shellEl.appendChild(appEl);
  bodyEl.appendChild(shellEl);

  const doc = {
    title: 'ASCEND',
    body: bodyEl,
    documentElement: { lang, dataset: {}, setAttribute() {}, style: {} },
    activeElement: null,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => bodyEl.querySelector(`#${id}`),
    querySelector: (sel) => bodyEl.querySelector(sel),
    querySelectorAll: (sel) => bodyEl.querySelectorAll(sel),
    addEventListener: (type, fn, capture = false) => {
      const target = capture ? docCaptureListeners : docListeners;
      if (!target.has(type)) target.set(type, []);
      target.get(type).push(fn);
    },
    dispatchEvent: (ev) => bodyEl.dispatchEvent(ev),
    execCommand: () => true,
  };

  const win = {
    LM: {},
    innerWidth: 390,
    scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    navigator: { clipboard: { writeText: async () => {} } },
    history: {
      state: null,
      pushState(st) { this.state = st || null; },
      back() { this.state = null; },
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    location: {
      _hash: hash,
      get hash() { return this._hash; },
      set hash(v) {
        this._hash = String(v);
        (winListeners.get('hashchange') || []).forEach((fn) => fn());
      },
    },
  };
  win.window = win;
  win.document = doc;
  win.localStorage = ls;

  class FakeMutationObserver {
    observe() {}
    disconnect() {}
  }

  const ctx = vm.createContext({
    window: win,
    document: doc,
    location: win.location,
    history: win.history,
    navigator: win.navigator,
    LM: win.LM,
    localStorage: ls,
    MutationObserver: FakeMutationObserver,
    Intl,
    URLSearchParams,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    JSON,
    RegExp,
    Error,
    Promise,
    AbortController,
    Buffer,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
      if (id.unref) id.unref();
      timers.add(id);
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); clearTimeout(id); },
    setInterval: (fn, ms) => {
      const id = setInterval(fn, ms);
      if (id.unref) id.unref();
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => { intervals.delete(id); clearInterval(id); },
    fetch: (url, opts) => globalThis.fetch(url.startsWith('/') ? baseUrl + url : url, opts),
    console,
  });

  const scripts = [
    'js/data.js',
    'js/practices.js',
    'js/demos.js',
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
    'js/chat-views.js',
    'js/app.js',
  ];
  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  ctx.LM.Photos = {
    async list() { return []; },
    async exportAll() { return []; },
  };

  return {
    win,
    doc,
    ls,
    LM: win.LM,
    dispose() {
      for (const id of timers) clearTimeout(id);
      for (const id of intervals) clearInterval(id);
      timers.clear();
      intervals.clear();
    },
  };
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

async function run() {
  const capturedPayloads = [];
  let delayEveryCallMs = 0;
  let customGenerator = null;

  function makeMockGenerator(forcedSpeaker = null) {
    return async ({ contents, systemInstruction }) => {
      if (delayEveryCallMs > 0) {
        await new Promise((r) => setTimeout(r, delayEveryCallMs));
      }
      const sysText = String(systemInstruction || '');
      let speaker = forcedSpeaker;
      if (!speaker) {
        if (sysText.includes('You are Sean')) speaker = 'sean';
        else if (sysText.includes('You are Chico')) speaker = 'chico';
        else if (sysText.includes('You are Jordan Barrett')) speaker = 'barrett';
        else speaker = 'unknown';
      }
      const arr = Array.isArray(contents) ? contents : [];
      const userParts = arr[arr.length - 1] && Array.isArray(arr[arr.length - 1].parts)
        ? arr[arr.length - 1].parts
        : [];
      const promptText = userParts.filter((p) => p && p.text).map((p) => p.text).join('\n');

      capturedPayloads.push({
        speaker,
        sysText,
        promptText,
        contents: arr,
        isLooksmaxxing: sysText.includes('LOOKMAXXING CULTURE MODE'),
      });

      if (customGenerator) {
        return customGenerator({ speaker, sysText, promptText, contents: arr });
      }

      const reply = speaker === 'sean'
        ? 'Держи осанку прямо, воротник чистым и не перегружай парфюм.'
        : speaker === 'chico'
          ? 'Подтяни посадку плеча и держи чистую палитру без лишнего шума.'
          : 'Умойся мягким гелем, нанеси SPF 30+ и не трогай воспаления.';

      return {
        text: JSON.stringify({
          emotion: speaker === 'sean' ? 'neutral' : (speaker === 'chico' ? 'happy' : 'excited'),
          reply,
          profileQuote: '',
          followUps: [`${speaker} follow-up 1`, `${speaker} follow-up 2`],
          updatedSummary: `${speaker} summary note`,
        }),
      };
    };
  }

  const sharedRouterCfg = {
    cooldownMs: 0,
    retryDelaysMs: [],
    dailyTotalCap: 250,
    windowMs: 60000,
    ipRpm: 250,
    userRpm: 250,
  };
  const baseRouterOpts = {
    config: sharedRouterCfg,
    logFn: () => {},
    logFallbackFn: () => {},
    logEventFn: () => {},
  };

  const app = express();
  app.use('/api/barrett', createBarrettRouter({ ...baseRouterOpts, generateFn: makeMockGenerator('barrett') }));
  app.use('/api/chico', createChicoRouter({ ...baseRouterOpts, generateFn: makeMockGenerator('chico') }));
  app.use('/api/sean', createSeanRouter({ ...baseRouterOpts, generateFn: makeMockGenerator('sean') }));
  app.use('/api/duo', createDuoRouter({
    ...baseRouterOpts,
    barrettGenerateFn: makeMockGenerator('barrett'),
    chicoGenerateFn: makeMockGenerator('chico'),
  }));
  app.use('/api/trio', createTrioRouter({
    ...baseRouterOpts,
    barrettGenerateFn: makeMockGenerator('barrett'),
    chicoGenerateFn: makeMockGenerator('chico'),
    seanGenerateFn: makeMockGenerator('sean'),
  }));
  const srv = await startServer(app);

  try {
    await test('Sean photos exist, are valid WEBP/PNG images, and match cleanly between ASCEND/assets and public/assets', () => {
      const origAttachedPortrait = path.join(WORKSPACE_ROOT, 'public/assets/aistudio/011caff9-a3ed-44c2-a067-d61dc7f614ee_95bd34c6.png');
      const origAttachedAvatar = path.join(WORKSPACE_ROOT, 'public/assets/aistudio/1920x_aa4116ef.webp');
      const srcPortrait = path.join(ROOT, 'assets/avatars/sean-portrait.png');
      const pubPortrait = path.join(WORKSPACE_ROOT, 'public/assets/avatars/sean-portrait.png');
      const srcAvatar = path.join(ROOT, 'assets/avatars/sean.webp');
      const pubAvatar = path.join(WORKSPACE_ROOT, 'public/assets/avatars/sean.webp');
      const srcTrio = path.join(ROOT, 'assets/avatars/trio.jpg');
      const pubTrio = path.join(WORKSPACE_ROOT, 'public/assets/avatars/trio.jpg');

      assert.ok(fs.existsSync(srcPortrait) && fs.existsSync(pubPortrait), 'sean-portrait.png must exist in ASCEND and public');
      assert.ok(fs.existsSync(srcAvatar) && fs.existsSync(pubAvatar), 'sean.webp must exist in ASCEND and public');
      assert.ok(fs.existsSync(srcTrio) && fs.existsSync(pubTrio), 'trio.jpg must exist in ASCEND and public');

      const portraitBytes = fs.readFileSync(srcPortrait);
      assert.ok(portraitBytes.length > 50000, 'sean-portrait.png must be full-resolution original');
      // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
      assert.strictEqual(portraitBytes[0], 0x89);
      assert.strictEqual(portraitBytes[1], 0x50);
      assert.strictEqual(portraitBytes[2], 0x4e);
      assert.strictEqual(portraitBytes[3], 0x47);

      const avatarBytes = fs.readFileSync(srcAvatar);
      assert.ok(avatarBytes.length > 5000, 'sean.webp must be valid WEBP avatar');
      // WEBP RIFF header: RIFF....WEBP
      assert.strictEqual(avatarBytes.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.strictEqual(avatarBytes.subarray(8, 12).toString('ascii'), 'WEBP');

      assert.strictEqual(sha256File(srcPortrait), sha256File(pubPortrait), 'public sean-portrait.png must match ASCEND source');
      assert.strictEqual(sha256File(srcAvatar), sha256File(pubAvatar), 'public sean.webp must match ASCEND source');
      assert.strictEqual(sha256File(srcTrio), sha256File(pubTrio), 'public trio.jpg must match ASCEND source');

      if (fs.existsSync(origAttachedPortrait)) {
        assert.strictEqual(sha256File(srcPortrait), sha256File(origAttachedPortrait), 'ASCEND sean-portrait.png must match attached source');
      }
      if (fs.existsSync(origAttachedAvatar)) {
        assert.strictEqual(sha256File(srcAvatar), sha256File(origAttachedAvatar), 'ASCEND sean.webp must match attached source');
      }
    });

    await test('EN and RU dictionaries maintain 100% key parity on UI/chat/settings including Sean, Trio, and Looksmaxxing keys', () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl });
      try {
        const enKeys = Object.keys(env.LM.Dict.en).sort();
        const ruKeys = Object.keys(env.LM.Dict.ru).sort();
        const missingInRu = enKeys.filter((k) => !(k in env.LM.Dict.ru));
        assert.deepStrictEqual(missingInRu, [], `Missing in ru.js: ${missingInRu.join(', ')}`);

        const uiEn = enKeys.filter((k) => k.startsWith('chat.') || k.startsWith('settings.'));
        const uiRu = ruKeys.filter((k) => k.startsWith('chat.') || k.startsWith('settings.'));
        assert.deepStrictEqual(uiEn, uiRu, 'chat.* and settings.* keys must have exact EN<->RU parity');

        [
          'chat.char.sean.name',
          'chat.char.trio.name',
          'chat.profile.sean.displayName',
          'chat.profile.backToTrio',
          'chat.trioAuto.title',
          'settings.progLooksmaxxing',
          'settings.progLooksmaxxingSub',
        ].forEach((k) => {
          assert.ok(env.LM.Dict.en[k] && env.LM.Dict.ru[k], `Expected key ${k} in both dictionaries`);
        });
      } finally {
        env.dispose();
      }
    });

    await test('Standard Mode baseline prompts stay completely clean and unchanged (no Lookmaxxing leakage)', () => {
      assert.strictEqual(sanitizeCultureMode('standard'), 'standard');
      assert.strictEqual(sanitizeCultureMode('anything-else'), 'standard');
      assert.strictEqual(sanitizeCultureMode('looksmaxxing'), 'looksmaxxing');
      assert.strictEqual(buildLookmaxxingCultureAddon({ cultureMode: 'standard' }), '');
      assert.strictEqual(buildLookmaxxingCultureAddon({ cultureMode: 'standard', isFallback: true }), '');

      const profile = { nickname: 'Max', ageGroup: '18-24', goals: [] };
      const bDefault = buildBarrettSystemInstruction('ru', profile, 'chat');
      const bStd = buildBarrettSystemInstruction('ru', profile, 'chat', { cultureMode: 'standard' });
      assert.strictEqual(bDefault, bStd, 'Barrett standard prompt must match baseline byte-for-byte');
      assert.ok(!bStd.includes('LOOKMAXXING CULTURE MODE'), 'Barrett standard prompt must not include lookmaxxing addon');

      const cDefault = buildChicoSystemInstruction('ru', profile);
      const cStd = buildChicoSystemInstruction('ru', profile, { cultureMode: 'standard' });
      assert.strictEqual(cDefault, cStd, 'Chico standard prompt must match baseline byte-for-byte');
      assert.ok(!cStd.includes('LOOKMAXXING CULTURE MODE'), 'Chico standard prompt must not include lookmaxxing addon');

      const sDefault = buildSeanSystemInstruction('en', profile);
      const sStd = buildSeanSystemInstruction('en', profile, { cultureMode: 'standard' });
      assert.strictEqual(sDefault, sStd, 'Sean standard prompt must match baseline byte-for-byte');
      assert.ok(!sStd.includes('LOOKMAXXING CULTURE MODE'), 'Sean standard prompt must not include lookmaxxing addon');
      assert.ok(sStd.includes('Sean O’Pry'), 'Sean prompt must reflect Sean O’Pry public persona');
      assert.ok(sStd.includes('You are NOT the real Sean O’Pry'), 'Sean prompt must maintain virtual mentor identity boundary');
    });

    await test('Maximum Lookmaxxing Culture Mode injects culture slang/memes + strict safety guardrails across all 3 mentors', () => {
      const addon = buildLookmaxxingCultureAddon({ cultureMode: 'looksmaxxing', lang: 'ru', characterId: 'sean', minor: false });
      assert.ok(addon.includes('LOOKMAXXING CULTURE MODE'), 'Lookmaxxing header expected');
      assert.ok(/mog|PSL|aura|softmaxxing/i.test(addon), 'Lookmaxxing slang examples expected');
      assert.ok(addon.includes('NEVER recommend dangerous self-harm') && addon.includes('bonesmashing'), 'Hard self-harm guardrail required');
      assert.ok(addon.includes('NEVER assign numeric x/10') && addon.includes('x/10'), 'No x/10 scoring guardrail required');

      const minorAddon = buildLookmaxxingCultureAddon({ cultureMode: 'looksmaxxing', lang: 'ru', characterId: 'barrett', minor: true });
      assert.ok(minorAddon.includes('MINOR (<18)'), 'Minor safety modifier required when minor is true');

      const profile = { nickname: 'Max', ageGroup: '18-24', goals: [] };
      const bLook = buildBarrettSystemInstruction('ru', profile, 'chat', { cultureMode: 'looksmaxxing' });
      const cLook = buildChicoSystemInstruction('ru', profile, { cultureMode: 'looksmaxxing' });
      const sLook = buildSeanSystemInstruction('ru', profile, { cultureMode: 'looksmaxxing' });
      assert.ok(bLook.includes('LOOKMAXXING CULTURE MODE') && bLook.includes('Barrett'), 'Barrett receives Lookmaxxing mode');
      assert.ok(cLook.includes('LOOKMAXXING CULTURE MODE') && cLook.includes('Chico'), 'Chico receives Lookmaxxing mode');
      assert.ok(sLook.includes('LOOKMAXXING CULTURE MODE') && sLook.includes('Sean'), 'Sean receives Lookmaxxing mode');

      const cfNote = buildLookmaxxingCultureAddon({ cultureMode: 'looksmaxxing', isFallback: true });
      assert.ok(cfNote.includes('LOOKMAXXING CULTURE MODE') && /softmaxxing/i.test(cfNote) && cfNote.includes('bonesmashing'), 'Cloudflare fallback note carries lookmaxxing style + safety');
    });

    await test('Sean backend /api/sean/health & /api/sean/chat work and isolate seanSummary', async () => {
      const hRes = await fetch(`${srv.baseUrl}/api/sean/health`);
      const hJson = await hRes.json();
      assert.strictEqual(hRes.status, 200);
      assert.strictEqual(hJson.ok, true);
      assert.strictEqual(hJson.character, 'sean');
      assert.strictEqual(hJson.configured, true);
      assert.strictEqual(hJson.lookmaxxingCultureSupported, true);

      capturedPayloads.length = 0;
      const cRes = await fetch(`${srv.baseUrl}/api/sean/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage48_sean_client_1',
          message: 'Как улучшить осанку и подобрать аромат?',
          lang: 'ru',
          cultureMode: 'standard',
          seanSettings: { poise: 90, humor: 55, styleFocus: 85, detail: 70 },
          memorySummary: 'Sean private context: likes navy blazers',
          updateSummary: true,
          profile: {
            nickname: 'Max',
            ageGroup: '18-24',
          },
        }),
      });
      const cJson = await cRes.json();
      assert.strictEqual(cRes.status, 200);
      assert.strictEqual(cJson.ok, true);
      assert.ok(cJson.data.reply.length > 0);
      assert.strictEqual(cJson.data.updatedSummary, 'sean summary note');
      assert.strictEqual(capturedPayloads[0].speaker, 'sean');
      assert.strictEqual(capturedPayloads[0].isLooksmaxxing, false);
      assert.ok(capturedPayloads[0].sysText.includes('Sean private context: likes navy blazers'));
      assert.deepStrictEqual(sanitizeSeanSettings({ poise: 150, humor: -10 }), { poise: 100, humor: 0, styleFocus: 85, detail: 65 });
    });

    await test('Trio routing resolves single mentor, pairs, exclusions, order cues, word boundaries & follow-up continuity', () => {
      assert.deepStrictEqual(VALID_TRIO_TARGETS, ['barrett', 'chico', 'sean']);

      // Word-boundary check: "fashion" must NOT match "sean"
      const mFashion = detectTrioMentions('What fashion palette works best?');
      assert.strictEqual(mFashion.sean, false, '"fashion" substring must never false-match Sean');

      // Single mentor lock
      const rSean = resolveTrioTargets({ message: 'Шон, как держать осанку на встрече?' });
      assert.deepStrictEqual(rSean.targets, ['sean']);
      assert.strictEqual(rSean.mode, 'explicit_single');

      const rChico = resolveTrioTargets({ message: 'Только Чико ответь про кроссовки' });
      assert.deepStrictEqual(rChico.targets, ['chico']);
      assert.strictEqual(rChico.mode, 'explicit_single');

      // Exclusion
      assert.deepStrictEqual(resolveTrioTargets({ message: 'Подскажите по стилю и подаче, без Барретта' }).targets, ['chico', 'sean']);
      assert.deepStrictEqual(resolveTrioTargets({ message: 'Только без Шона, разберите кожу и образ' }).targets, ['barrett', 'chico']);

      // Pair + Order cues
      assert.deepStrictEqual(resolveTrioTargets({ message: 'Сначала Шон, потом Барретт про уход и крой' }).targets, ['sean', 'barrett']);
      assert.deepStrictEqual(resolveTrioTargets({ message: 'Все трое, сначала Шон: что главное в образе?' }).targets, ['sean', 'barrett', 'chico']);

      // Domain routing
      const domainSean = resolveTrioTargets({ message: 'Какой выбрать парфюм и как держать спину ровно?' });
      assert.strictEqual(domainSean.targets[0], 'sean');
      const domainBarrett = resolveTrioTargets({ message: 'Прыщи, акне и какой SPF 50 взять на утро?' });
      assert.strictEqual(domainBarrett.targets[0], 'barrett');
      assert.ok(scoreTrioDomains('осанка и парфюм').seanScore >= 2);

      // Follow-up continuity with last active speaker
      const cont = resolveTrioTargets({
        message: 'почему именно так?',
        messages: [
          { role: 'user', text: 'Шон, скажи про классический пиджак' },
          { role: 'assistant', sender: 'sean', text: 'Важна чистая линия плеча.' },
        ],
      });
      assert.deepStrictEqual(cont.targets, ['sean']);
      assert.strictEqual(cont.mode, 'contextual_single');
    });

    await test('Trio backend sequential execution passes partnerReplies and isolates personal memory summaries', async () => {
      capturedPayloads.length = 0;
      const res = await fetch(`${srv.baseUrl}/api/trio/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage48_trio_client_1',
          message: 'Все трое, сначала Шон: как собрать цельный образ на вечер?',
          lang: 'ru',
          cultureMode: 'looksmaxxing',
          memorySummary: 'SECRET_BARRETT_SUMMARY_NEVER_LEAK',
          barrettSummary: 'SECRET_BARRETT_SUMMARY_NEVER_LEAK',
          chicoSummary: 'SECRET_CHICO_SUMMARY_NEVER_LEAK',
          seanSummary: 'SECRET_SEAN_SUMMARY_NEVER_LEAK',
          profile: {
            nickname: 'Max',
            ageGroup: '18-24',
          },
        }),
      });
      const json = await res.json();
      assert.strictEqual(res.status, 200);
      assert.strictEqual(json.ok, true);
      assert.deepStrictEqual(json.data.requestedTargets, ['sean', 'barrett', 'chico']);
      assert.strictEqual(json.data.replies.length, 3);
      assert.deepStrictEqual(json.data.replies.map((r) => r.sender), ['sean', 'barrett', 'chico']);

      assert.strictEqual(capturedPayloads.length, 3);
      assert.strictEqual(capturedPayloads[0].speaker, 'sean');
      assert.strictEqual(capturedPayloads[1].speaker, 'barrett');
      assert.strictEqual(capturedPayloads[2].speaker, 'chico');

      // All 3 receive Lookmaxxing mode
      assert.ok(capturedPayloads.every((p) => p.isLooksmaxxing === true), 'All 3 Trio speakers must receive Looksmaxxing mode');

      // Sequential partner awareness in systemInstruction
      assert.ok(capturedPayloads[1].sysText.includes('Earlier mentor replies already posted in THIS turn'), '2nd speaker must see 1st speaker reply');
      assert.ok(capturedPayloads[2].sysText.includes('[Sean]') && capturedPayloads[2].sysText.includes('[Barrett]'), '3rd speaker must see both prior replies');

      // Personal memory isolation
      capturedPayloads.forEach((p) => {
        const joined = `${p.sysText}\n${p.promptText}`;
        assert.ok(!joined.includes('SECRET_BARRETT_SUMMARY_NEVER_LEAK'));
        assert.ok(!joined.includes('SECRET_CHICO_SUMMARY_NEVER_LEAK'));
        assert.ok(!joined.includes('SECRET_SEAN_SUMMARY_NEVER_LEAK'));
      });
    });

    await test('Trio autonomous engine enforces single-lock refusal & anti-loop', async () => {
      const locked = analyzeTrailingAutonomousState([
        { role: 'user', text: 'Шон, скажи про классический пиджак', status: 'sent' },
        { role: 'assistant', sender: 'sean', text: 'Чистая линия плеча.', status: 'sent' },
      ]);
      assert.strictEqual(locked.lastUserExplicitSingle, true);

      const lockRes = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage48_trio_auto_1',
          lang: 'ru',
          messages: [
            { role: 'user', text: 'Шон, скажи про классический пиджак' },
            { role: 'assistant', sender: 'sean', text: 'Чистая линия плеча.' },
          ],
        }),
      });
      const lockJson = await lockRes.json();
      assert.strictEqual(lockJson.ok, true);
      assert.strictEqual(lockJson.data.skipped, true);
      assert.strictEqual(lockJson.data.reason, 'explicit_single_lock');

      const openRes = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage48_trio_auto_1',
          lang: 'ru',
          messages: [
            { role: 'user', text: 'Ребята, что думаете про монохромный стиль?' },
            { role: 'assistant', sender: 'barrett', text: 'Чистая база.' },
            { role: 'assistant', sender: 'chico', text: 'Лёгкий силуэт.' },
            { role: 'assistant', sender: 'sean', text: 'Спокойные линии.' },
          ],
        }),
      });
      const openJson = await openRes.json();
      assert.strictEqual(openJson.ok, true);
      assert.strictEqual(openJson.data.skipped, false);
      assert.ok(openJson.data.speaker && openJson.data.speaker !== 'sean', 'Autonomous speaker must rotate');
      assert.strictEqual(openJson.data.reply.autonomous, true);

      const capRes = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage48_trio_auto_1',
          lang: 'ru',
          messages: [
            { role: 'user', text: 'Ребята, что думаете про монохромный стиль?' },
            { role: 'assistant', sender: 'barrett', text: '1' },
            { role: 'assistant', sender: 'chico', text: '2' },
            { role: 'assistant', sender: 'sean', text: '3' },
            { role: 'assistant', sender: 'barrett', text: '4' },
          ],
        }),
      });
      const capJson = await capRes.json();
      assert.strictEqual(capJson.data.skipped, true);
      assert.strictEqual(capJson.data.reason, 'loop_guard_cap');
    });

    await test('Client UI: Sean profile uses attached photo, opens/closes cleanly, and Sean chat saves isolated memory', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/sean', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 30));
        const profile = env.LM.getMentorProfile('sean');
        assert.ok(profile && profile.profileEnabled);
        assert.strictEqual(profile.photo, '/assets/avatars/sean-portrait.png');
        assert.strictEqual(profile.avatar, '/assets/avatars/sean.webp');

        const headHtml = env.doc.getElementById('view').innerHTML;
        assert.ok(headHtml.includes('data-thread-id="sean"'), 'Sean thread should render');
        assert.ok(headHtml.includes('id="chat-goto-trio"'), 'Sean header should offer Trio shortcut');

        // Open Sean profile overlay via header click
        const trigger = env.doc.getElementById('chat-head-profile-btn');
        assert.ok(trigger, 'Sean header profile trigger must exist');
        trigger.click();
        const overlay = env.doc.getElementById('mentor-profile-overlay');
        assert.ok(overlay, 'Sean mentor profile overlay must open');
        assert.ok(overlay.innerHTML.includes('/assets/avatars/sean-portrait.png'), 'Sean profile must render attached Sean O\'Pry portrait');
        assert.ok(overlay.innerHTML.includes('Sean O’Pry'));
        env.doc.getElementById('mentor-profile-back').click();
        assert.strictEqual(env.doc.getElementById('mentor-profile-overlay'), null, 'Overlay closes cleanly');

        // Send message to Sean and check memory isolation
        env.LM.ChatStore.setBarrettSummary('Barrett memory untouched');
        env.LM.ChatStore.setChicoSummary('Chico memory untouched');
        const res = await env.LM.ChatAPI.sendSean('Как держать осанку?');
        assert.strictEqual(res.ok, true);
        assert.strictEqual(env.LM.ChatStore.getSeanSummary(), 'sean summary note');
        assert.strictEqual(env.LM.ChatStore.getBarrettSummary(), 'Barrett memory untouched');
        assert.strictEqual(env.LM.ChatStore.getChicoSummary(), 'Chico memory untouched');
      } finally {
        env.dispose();
      }
    });

    await test('Client UI: Trio Mode renders 3 clickable mentor pills, delivers 3 sequential replies with typing transitions, and opens bubble profiles back to Trio', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/trio', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 30));
        const viewHtml = env.doc.getElementById('view').innerHTML;
        assert.ok(viewHtml.includes('data-thread-id="trio"'), 'Trio thread must render');
        assert.ok(env.doc.getElementById('chat-trio-prof-barrett'), 'Barrett pill in Trio header');
        assert.ok(env.doc.getElementById('chat-trio-prof-chico'), 'Chico pill in Trio header');
        assert.ok(env.doc.getElementById('chat-trio-prof-sean'), 'Sean pill in Trio header');
        assert.ok(!viewHtml.includes('id="chat-goto-trio"'), 'Trio header must not link redundantly to Trio');

        // Set controllable typing delay to inspect intermediate 1 -> 2 -> 3 states
        env.LM.ChatAPI.setTrioTypingDelayMs(70);
        const sendPromise = env.LM.ChatAPI.sendTrio('Все трое: разберите мой образ, кожу и осанку');

        // Poll until reply 1 arrives (barrett) and reply 2 typing starts (chico)
        let sawChicoTypingAfterBarrett = false;
        let sawSeanTypingAfterChico = false;
        for (let i = 0; i < 40; i += 1) {
          await new Promise((r) => setTimeout(r, 15));
          const msgs = env.LM.ChatStore.getMessages('trio').filter((m) => m.role === 'assistant');
          const pending = env.LM.ChatAPI.pendingInfo('trio');
          if (msgs.length === 1 && msgs[0].sender === 'barrett' && pending && pending.activeSpeaker === 'chico') {
            sawChicoTypingAfterBarrett = true;
          }
          if (msgs.length === 2 && msgs[1].sender === 'chico' && pending && pending.activeSpeaker === 'sean') {
            sawSeanTypingAfterChico = true;
          }
        }
        const res = await sendPromise;
        assert.strictEqual(res.ok, true);
        assert.ok(sawChicoTypingAfterBarrett, 'Expected Barrett reply first while Chico typing indicator is visible');
        assert.ok(sawSeanTypingAfterChico, 'Expected Chico reply second while Sean typing indicator is visible');

        const finalMsgs = env.LM.ChatStore.getMessages('trio').filter((m) => m.role === 'assistant');
        assert.deepStrictEqual(Array.from(finalMsgs, (m) => m.sender), ['barrett', 'chico', 'sean']);
        assert.strictEqual(env.LM.ChatAPI.isBusy('trio'), false);

        // Open Sean profile from Trio bubble and verify "Back to Trio Mode" button
        const seanBubbleAv = env.doc.querySelector('.chat-sender-sean .chat-msg-av-btn');
        assert.ok(seanBubbleAv, 'Sean bubble avatar button should exist in Trio Mode');
        seanBubbleAv.click();
        const overlay = env.doc.getElementById('mentor-profile-overlay');
        assert.ok(overlay && overlay.innerHTML.includes('Вернуться в Trio Mode'), 'Overlay should offer Back to Trio Mode');
      } finally {
        env.dispose();
      }
    });

    await test('Client UI: Mid-turn Trio cancellation aborts stale delivery when user sends a new message', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/trio', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 20));
        env.LM.ChatAPI.setTrioTypingDelayMs(180);
        const firstP = env.LM.ChatAPI.sendTrio('Все трое: первый вопрос');
        await new Promise((r) => setTimeout(r, 60));
        env.LM.ChatAPI.setTrioTypingDelayMs(15);
        const secondP = env.LM.ChatAPI.sendTrio('Только Шон: новый вопрос про осанку');
        const [r1, r2] = await Promise.all([firstP, secondP]);
        assert.strictEqual(r1.cancelled, true, 'First turn should be marked cancelled');
        assert.strictEqual(r2.ok, true, 'Second turn should complete cleanly');
        const seanMsgs = env.LM.ChatStore.getMessages('trio').filter((m) => m.role === 'assistant' && m.sender === 'sean');
        assert.strictEqual(seanMsgs.length, 1, 'Cancelled first turn must not leak stale Sean reply');
      } finally {
        env.dispose();
      }
    });

    await test('Settings Standard vs Looksmaxxing toggle persists across reload and forwards cultureMode to Barrett, Chico, Sean, Duo, and Trio', async () => {
      const sharedStorage = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Max', age: 23, ageGroup: '18-24', goals: ['skin'] },
          settings: { language: 'ru', appearance: { theme: 'dark' } },
          daily: { date: new Date().toISOString().slice(0, 10), tasks: [] },
        }),
      });
      const env1 = createDomEnv({ baseUrl: srv.baseUrl, storage: sharedStorage, hash: '#/settings', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 20));
        assert.strictEqual(env1.LM.progressionMode(), 'standard');
        const lookBtn = env1.doc.querySelector('[data-act="set-prog-mode"][data-mode="looksmaxxing"]');
        assert.ok(lookBtn, 'Settings must expose Looksmaxxing mode toggle');
        lookBtn.click();
        assert.strictEqual(env1.LM.progressionMode(), 'looksmaxxing');
        assert.strictEqual(sharedStorage.getItem('ascend.progression'), 'looksmaxxing');
      } finally {
        env1.dispose();
      }

      // Simulate reload with same localStorage
      const env2 = createDomEnv({ baseUrl: srv.baseUrl, storage: sharedStorage, hash: '#/chat/sean', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 20));
        assert.strictEqual(env2.LM.progressionMode(), 'looksmaxxing', 'Looksmaxxing setting must persist after reload');

        capturedPayloads.length = 0;
        await env2.LM.ChatAPI.sendBarrett('Оцени базу ухода');
        await env2.LM.ChatAPI.sendChico('Оцени кэжуал лук');
        await env2.LM.ChatAPI.sendSean('Оцени классический пиджак');
        env2.LM.ChatAPI.setDuoTypingDelayMs(5);
        await env2.LM.ChatAPI.sendDuo('Оба: что важнее?');
        env2.LM.ChatAPI.setTrioTypingDelayMs(5);
        await env2.LM.ChatAPI.sendTrio('Все трое: дайте общий план');

        assert.ok(capturedPayloads.length >= 8);
        assert.ok(capturedPayloads.every((p) => p.isLooksmaxxing === true), 'Every AI request in Looksmaxxing mode must include Looksmaxxing Culture Mode');

        // Switch back to Standard and verify it restores baseline
        env2.LM.setProgressionMode('standard');
        capturedPayloads.length = 0;
        await env2.LM.ChatAPI.sendSean('Оцени классический пиджак в обычном режиме');
        assert.strictEqual(capturedPayloads[0].isLooksmaxxing, false, 'Switching back to Standard must immediately disable Looksmaxxing addon');
      } finally {
        env2.dispose();
      }
    });

    await test('Duo Mode non-regression: #/chat/duo still renders 2 mentor pills and replies normally', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 20));
        assert.ok(env.doc.getElementById('chat-duo-prof-barrett'));
        assert.ok(env.doc.getElementById('chat-duo-prof-chico'));
        env.LM.ChatAPI.setDuoTypingDelayMs(5);
        const r = await env.LM.ChatAPI.sendDuo('Оба: кожа и стиль');
        assert.strictEqual(r.ok, true);
        const replies = env.LM.ChatStore.getMessages('duo').filter((m) => m.role === 'assistant');
        assert.deepStrictEqual(Array.from(replies, (m) => m.sender), ['barrett', 'chico']);
      } finally {
        env.dispose();
      }
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.8 summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
