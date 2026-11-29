/* Stage 4.9 verification suite — Custom Mentor Groups & Sean Avatar/Portrait Asset Update */
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const { createBarrettRouter } = require('../../server/barrett');
const { createChicoRouter } = require('../../server/chico');
const { createSeanRouter } = require('../../server/sean');
const { createDuoRouter } = require('../../server/duo');
const { createTrioRouter, resolveTrioTargets } = require('../../server/trio');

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

function createDomEnv({ baseUrl, storage, hash = '#/chat', lang = 'ru' }) {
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

      capturedPayloads.push({ speaker, sysText, promptText });

      const reply = speaker === 'sean'
        ? 'Держи осанку прямо, чистый крой и минимум парфюма.'
        : speaker === 'chico'
          ? 'Баланс цвета и посадки решает сразу весь образ.'
          : 'Начни с мягкого очищения, SPF 30+ утром и режима сна.';

      return {
        text: JSON.stringify({
          emotion: speaker === 'sean' ? 'neutral' : (speaker === 'chico' ? 'happy' : 'excited'),
          reply,
          profileQuote: '',
          followUps: [`${speaker} follow-up 1`],
          updatedSummary: `${speaker} summary update`,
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
    await test('Sean updated WEBP avatar & PNG portrait are synced cleanly and public/assets/aistudio is excluded', () => {
      const srcAv = path.join(ROOT, 'assets/avatars/sean.webp');
      const pubAv = path.join(WORKSPACE_ROOT, 'public/assets/avatars/sean.webp');
      const srcPort = path.join(ROOT, 'assets/avatars/sean-portrait.png');
      const pubPort = path.join(WORKSPACE_ROOT, 'public/assets/avatars/sean-portrait.png');

      assert.ok(fs.existsSync(srcAv) && fs.existsSync(pubAv), 'sean.webp must exist in ASCEND and public');
      assert.ok(fs.existsSync(srcPort) && fs.existsSync(pubPort), 'sean-portrait.png must exist in ASCEND and public');
      assert.strictEqual(sha256File(srcAv), sha256File(pubAv));
      assert.strictEqual(sha256File(srcPort), sha256File(pubPort));
      assert.strictEqual(fs.existsSync(path.join(WORKSPACE_ROOT, 'public/assets/aistudio')), false, 'public/assets/aistudio must not leak into build');
    });

    await test('EN and RU dictionaries maintain 100% key parity on all new custom group keys', () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl });
      try {
        const enKeys = Object.keys(env.LM.Dict.en).filter((k) => k.startsWith('chat.') || k.startsWith('settings.')).sort();
        const ruKeys = Object.keys(env.LM.Dict.ru).filter((k) => k.startsWith('chat.') || k.startsWith('settings.')).sort();
        assert.deepStrictEqual(enKeys, ruKeys, 'All chat.* and settings.* EN and RU keys must match key-for-key');
        [
          'chat.createGroup.btn',
          'chat.createGroup.minErr',
          'chat.customGroup.rolePattern',
          'chat.customGroup.descPattern',
          'chat.customGroup.hint',
          'chat.customGroupAuto.title',
          'chat.menu.clearHistory',
          'chat.menu.deleteGroup',
          'chat.profile.backToGroup',
          'chat.err.groupInFlight',
        ].forEach((k) => {
          assert.ok(env.LM.Dict.en[k] && env.LM.Dict.ru[k], `Missing dictionary key ${k}`);
        });
      } finally {
        env.dispose();
      }
    });

    await test('Server /api/trio/chat & resolveTrioTargets strictly scope responses to allowedTargets subset', async () => {
      // Pure function checks for 2-mentor subsets
      const rBS = resolveTrioTargets({
        message: 'Разберите кожу и осанку',
        allowedTargets: ['barrett', 'sean'],
      });
      assert.deepStrictEqual(rBS.targets, ['barrett', 'sean']);

      const rIgnoredNonMember = resolveTrioTargets({
        message: 'Чико, какой цвет куртки лучше?',
        allowedTargets: ['barrett', 'sean'],
      });
      assert.ok(!rIgnoredNonMember.targets.includes('chico'), 'Excluded non-member Chico must never appear in targets');
      assert.deepStrictEqual(rIgnoredNonMember.targets, ['barrett', 'sean']);

      const rOnlySean = resolveTrioTargets({
        message: 'Шон, как держать осанку?',
        allowedTargets: ['barrett', 'sean'],
      });
      assert.deepStrictEqual(rOnlySean.targets, ['sean']);
      assert.strictEqual(rOnlySean.mode, 'explicit_single');

      // HTTP call to /api/trio/chat with allowedTargets=['barrett', 'sean'] + groupName
      capturedPayloads.length = 0;
      const res = await fetch(`${srv.baseUrl}/api/trio/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage49_group_srv_1',
          lang: 'ru',
          message: 'Разберите вместе базу ухода и осанку',
          allowedTargets: ['barrett', 'sean'],
          groupName: 'База и подача',
          profile: { nickname: 'Max', ageGroup: '18-24' },
        }),
      });
      const json = await res.json();
      assert.strictEqual(res.status, 200);
      assert.strictEqual(json.ok, true);
      assert.deepStrictEqual(json.data.requestedTargets, ['barrett', 'sean']);
      assert.deepStrictEqual(json.data.replies.map((r) => r.sender), ['barrett', 'sean']);
      assert.strictEqual(capturedPayloads.length, 2);
      assert.ok(!capturedPayloads.some((p) => p.speaker === 'chico'), 'Chico must NEVER be invoked in Barrett+Sean subset');
      assert.ok(capturedPayloads[0].sysText.includes('База и подача'), 'Group name should reach prompt context');
      assert.ok(capturedPayloads[1].sysText.includes('[Barrett]'), 'Sean must see Barrett reply sequentially');
    });

    await test('Server /api/trio/autonomous respects allowedTargets subset & 2-member loop guard cap', async () => {
      capturedPayloads.length = 0;
      const res = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage49_group_auto_1',
          lang: 'ru',
          allowedTargets: ['chico', 'sean'],
          groupName: 'Стиль и харизма',
          messages: [
            { role: 'user', text: 'Что важнее в образе: лёгкость или выдержка?' },
            { role: 'assistant', sender: 'chico', text: 'Посадка и настроение.' },
          ],
        }),
      });
      const json = await res.json();
      assert.strictEqual(json.ok, true);
      assert.strictEqual(json.data.skipped, false);
      assert.strictEqual(json.data.speaker, 'sean', 'Next autonomous speaker in Chico+Sean subset must be Sean');
      assert.ok(!capturedPayloads.some((p) => p.speaker === 'barrett'), 'Non-member Barrett must never speak autonomously');

      // Cap for 2-member group is 3 consecutive mentor replies
      const capRes = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage49_group_auto_1',
          lang: 'ru',
          allowedTargets: ['chico', 'sean'],
          messages: [
            { role: 'user', text: 'Что важнее в образе?' },
            { role: 'assistant', sender: 'chico', text: '1' },
            { role: 'assistant', sender: 'sean', text: '2' },
            { role: 'assistant', sender: 'chico', text: '3' },
          ],
        }),
      });
      const capJson = await capRes.json();
      assert.strictEqual(capJson.data.skipped, true);
      assert.strictEqual(capJson.data.reason, 'loop_guard_cap');
    });

    await test('Client Create Group flow validates >=2 mentors, persists group, renders composite avatar & group thread UI', async () => {
      const storage = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Max', age: 23, ageGroup: '18-24', goals: ['skin', 'posture'] },
          settings: { language: 'ru', appearance: { theme: 'dark' } },
          daily: { date: new Date().toISOString().slice(0, 10), tasks: [] },
        }),
      });
      const env = createDomEnv({ baseUrl: srv.baseUrl, storage, hash: '#/chat', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 30));
        const createBtn = env.doc.getElementById('chat-create-group-btn');
        assert.ok(createBtn, '#chat-create-group-btn must render on #/chat');

        // Open modal sheet
        createBtn.click();
        assert.ok(env.doc.getElementById('sheet-scrim'), 'Create group modal must open');

        // Select only 1 mentor -> validation error
        const bCard = env.doc.querySelector('[data-cg-mentor="barrett"]');
        const sCard = env.doc.querySelector('[data-cg-mentor="sean"]');
        const cCard = env.doc.querySelector('[data-cg-mentor="chico"]');
        assert.ok(bCard && sCard && cCard, 'All 3 mentor cards must appear in Create Group modal');

        bCard.click();
        env.doc.getElementById('cg-submit').click();
        assert.ok(env.doc.getElementById('cg-err').innerHTML.includes(env.LM.t('chat.createGroup.minErr')), 'Must show min-2-mentors validation error');
        assert.strictEqual(env.LM.ChatStore.getAllThreadIds().length, 5, 'Should not create group with <2 mentors');

        // Select second mentor (sean) + set custom group name -> submit
        env.doc.getElementById('cg-name').value = 'Скин и осанка';
        sCard.click();
        env.doc.getElementById('cg-submit').click();

        const allIds = env.LM.ChatStore.getAllThreadIds();
        assert.strictEqual(allIds.length, 6, 'New custom group thread must be persisted');
        const gid = allIds.find((id) => id.startsWith('grp_'));
        assert.ok(gid, 'Custom group ID must start with grp_');
        assert.deepStrictEqual(Array.from(env.LM.ChatStore.getGroupMembers(gid)), ['barrett', 'sean']);
        assert.strictEqual(env.LM.ChatStore.getThreadTitle(gid), 'Скин и осанка');
        assert.ok(env.win.location.hash.includes(gid), 'Router must navigate straight to created custom group');

        // Verify header renders ONLY selected mentor profile pills
        assert.ok(env.doc.getElementById('chat-group-prof-barrett'), 'Barrett header pill expected');
        assert.ok(env.doc.getElementById('chat-group-prof-sean'), 'Sean header pill expected');
        assert.strictEqual(env.doc.getElementById('chat-group-prof-chico'), null, 'Chico must not appear in Barrett+Sean header');

        // Open Sean profile from custom group pill -> back CTA points back to group title
        env.doc.getElementById('chat-group-prof-sean').click();
        const overlay = env.doc.getElementById('mentor-profile-overlay');
        assert.ok(overlay, 'Mentor profile overlay should open from custom group pill');
        assert.ok(overlay.innerHTML.includes('Скин и осанка'), 'Back button must show custom group name');
        env.doc.getElementById('mentor-profile-back').click();

        // Check chat list composite avatar on #/chat
        env.win.location.hash = '#/chat';
        const listHtml = env.doc.getElementById('view').innerHTML;
        assert.ok(env.doc.querySelector(`[data-chat-id="${gid}"]`), 'Custom group must appear in chat list');
        assert.ok(listHtml.includes(`data-chat-id="${gid}"`), 'Custom group must appear in chat list HTML');
        assert.ok(listHtml.includes('chat-av-group-cnt-2'), 'Custom 2-mentor group must render 2-cell composite avatar');
        assert.ok(listHtml.includes('/assets/avatars/sean.webp'), 'Composite avatar must use updated sean.webp');
      } finally {
        env.dispose();
      }
    });

    await test('Client custom group chat delivers sequentially, supports mention routing, cancel-on-new-message, autonomous, clear & delete', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 30));
        const grp = env.LM.ChatStore.createCustomGroup({
          title: 'Подача и стиль',
          members: ['chico', 'sean'],
        });
        const gid = grp.id;
        env.win.location.hash = `#/chat/${gid}`;

        // 1. Sequential delivery with typing indicator
        capturedPayloads.length = 0;
        env.LM.ChatAPI.setGroupTypingDelayMs(70);
        const p1 = env.LM.ChatAPI.sendThread(gid, 'Разберите образ и выдержку');
        let sawSeanTypingAfterChico = false;
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 15));
          const pending = env.LM.ChatAPI.pendingInfo(gid);
          const replies = env.LM.ChatStore.getMessages(gid).filter((m) => m.role === 'assistant');
          if (replies.length === 1 && replies[0].sender === 'chico' && pending && pending.activeSpeaker === 'sean') {
            sawSeanTypingAfterChico = true;
          }
        }
        const res1 = await p1;
        assert.strictEqual(res1.ok, true);
        assert.ok(sawSeanTypingAfterChico, 'Must show Chico first and Sean typing indicator before Sean reply');
        assert.deepStrictEqual(
          Array.from(env.LM.ChatStore.getMessages(gid).filter((m) => m.role === 'assistant'), (m) => m.sender),
          ['chico', 'sean']
        );
        assert.ok(!capturedPayloads.some((p) => p.speaker === 'barrett'), 'Barrett never invoked in Chico+Sean group');

        // 2. Single mentor routing inside custom group
        capturedPayloads.length = 0;
        const resSingle = await env.LM.ChatAPI.sendThread(gid, 'Шон, только ты про классический крой');
        assert.strictEqual(resSingle.ok, true);
        assert.deepStrictEqual(capturedPayloads.map((p) => p.speaker), ['sean']);

        // 3. Mid-turn cancellation when user sends a follow-up quickly
        env.LM.ChatAPI.setGroupTypingDelayMs(250);
        const slowTurn = env.LM.ChatAPI.sendThread(gid, 'Ребята, разберите оба аспекта');
        await new Promise((r) => setTimeout(r, 40));
        env.LM.ChatAPI.setGroupTypingDelayMs(0);
        const interruptingTurn = env.LM.ChatAPI.sendThread(gid, 'Чико, только про кроссовки');
        const [rSlow, rFast] = await Promise.all([slowTurn, interruptingTurn]);
        assert.strictEqual(rSlow.cancelled, true, 'Interrupted group turn must cancel cleanly');
        assert.strictEqual(rFast.ok, true);

        // 4. Autonomous dialogue inside custom group respects settings + member subset
        env.LM.ChatAPI.setGroupAutonomousTimings(gid, { cooldownMs: 0, idleMs: 0 });
        env.LM.ChatStore.setGroupAutonomousConfig(gid, { freq: 'active', allowInitiative: true });
        await env.LM.ChatAPI.sendThread(gid, 'Что скажете оба про кэжуал?');
        const autoRes = await env.LM.ChatAPI.triggerGroupAutonomousNow(gid);
        assert.strictEqual(autoRes.ok, true);
        assert.strictEqual(autoRes.skipped, false);
        assert.ok(autoRes.reply && (autoRes.reply.sender === 'chico' || autoRes.reply.sender === 'sean'));
        const lastMsg = env.LM.ChatStore.getMessages(gid).slice(-1)[0];
        assert.strictEqual(lastMsg.autonomous, true);

        // Toggle autonomous off -> blocked
        env.LM.ChatStore.setGroupAutonomousConfig(gid, { freq: 'off' });
        const offAuto = await env.LM.ChatAPI.triggerGroupAutonomousNow(gid);
        assert.strictEqual(offAuto.skipped, true);

        // 5. Persistence & stale sending recovery across ChatStore reload
        env.LM.ChatStore.addMessage(gid, { role: 'user', sender: 'user', text: 'in flight test', status: 'sending' });
        env.LM.ChatStore.reload();
        assert.ok(env.LM.ChatStore.isCustomGroup(gid), 'Custom group must survive reload');
        assert.strictEqual(env.LM.ChatStore.getMessages(gid).slice(-1)[0].status, 'error', 'Stale sending message recovered to error');

        // 6. Thread menu: clear history keeps group; delete group removes group permanently & navigates back
        env.LM.ChatStore.deleteThread(gid);
        assert.ok(env.LM.ChatStore.isCustomGroup(gid), 'Clearing messages must keep custom group entry');
        assert.strictEqual(env.LM.ChatStore.getMessages(gid).length, 0);

        env.doc.querySelector('[data-act="thread-menu"]').click();
        assert.ok(env.doc.getElementById('tm-delete-group'), 'Custom group menu must show Delete group button');
        env.LM.ChatStore.deleteCustomGroup(gid);
        assert.strictEqual(env.LM.ChatStore.isCustomGroup(gid), false, 'Deleted custom group must be removed');
        assert.strictEqual(env.LM.ChatStore.isValidThread(gid), false);
      } finally {
        env.dispose();
      }
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.9 summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
