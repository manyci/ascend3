/* Stage 4.10 verification suite — Hide/Show Presets Switch + Lookmaxxing Speech Refinement & Banned-Phrase Stripping */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const { createBarrettRouter, buildBarrettSystemInstruction } = require('../../server/barrett');
const { createChicoRouter, buildChicoSystemInstruction } = require('../../server/chico');
const { createSeanRouter, buildSeanSystemInstruction } = require('../../server/sean');
const { createDuoRouter, buildDuoBarrettAddon, buildDuoChicoAddon } = require('../../server/duo');
const { createTrioRouter, buildTrioCharacterAddon } = require('../../server/trio');
const {
  LOOKMAXXING_LEXICON,
  buildLookmaxxingCultureAddon,
  stripForbiddenCulturePhrases,
} = require('../../server/lookmaxxing-culture');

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

function createDomEnv({ baseUrl, storage, hash = '#/chat', lang = 'ru' }) {
  const ls = storage || makeMemoryStorage({
    'ascend.state': JSON.stringify({
      version: 3,
      profile: { nickname: 'Max', age: 23, ageGroup: '18-24', goals: ['skin', 'style', 'posture'] },
      settings: { language: lang, appearance: { theme: 'dark' } },
      daily: {
        date: new Date().toISOString().slice(0, 10),
        tasks: [],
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
    console.log(`PASS ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}: ${err && err.stack ? err.stack : err}`);
  }
}

async function run() {
  const capturedPayloads = [];
  let injectBannedResponses = false;

  const makeMockGenerator = (speaker) => async ({ contents, systemInstruction }) => {
    const sysText = String(systemInstruction || '');
    const promptText = JSON.stringify(contents || []);
    capturedPayloads.push({ speaker, sysText, promptText });

    if (injectBannedResponses) {
      return {
        model: 'gemini-3-flash-preview',
        text: JSON.stringify({
          emotion: 'happy',
          reply: speaker === 'barrett'
            ? 'Поправь сон и SPF, а дальше фармим ауру без лишних отговорок.'
            : speaker === 'chico'
              ? 'Начни с причёски, братан, и будем фармить ауру на каждом выходе!'
              : 'Выпрями осанку и подбери чистый крой, aura farming здесь ни к чему, лучше просто держать форму.',
          profileQuote: 'Фармим ауру каждый день!',
          followUps: ['Как фармить ауру быстрее?', 'Что по стрижке?'],
          memorySummary: `${speaker} cleaned summary`,
        }),
      };
    }

    return {
      model: 'gemini-3-flash-preview',
      text: JSON.stringify({
        emotion: 'neutral',
        reply: `(${speaker}) Начни с посадки пиджака и ровной осанки.`,
        profileQuote: `(${speaker}) Чёткая линия плеча и порядок в базе.`,
        followUps: ['Что по деталям?', 'Как закрепить привычку?'],
        memorySummary: `${speaker} note`,
      }),
    };
  };

  const baseRouterOpts = {
    getApiKey: () => 'AIzaSyFakeKeyForStage410UnitTestsOnly000000',
    model: 'gemini-3-flash-preview',
    disableRateLimit: true,
    cloudflareConfig: () => ({ configured: false }),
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
    await test('EN and RU dictionaries include Show Presets keys and preserve full UI key parity', () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl });
      try {
        const enKeys = Object.keys(env.LM.Dict.en).sort();
        const ruKeys = Object.keys(env.LM.Dict.ru).sort();
        const missingInRu = enKeys.filter((k) => !(k in env.LM.Dict.ru));
        assert.deepStrictEqual(missingInRu, [], `Missing in ru.js: ${missingInRu.join(', ')}`);

        const uiEn = enKeys.filter((k) => k.startsWith('chat.') || k.startsWith('settings.'));
        const uiRu = ruKeys.filter((k) => k.startsWith('chat.') || k.startsWith('settings.'));
        assert.deepStrictEqual(uiEn, uiRu);

        assert.strictEqual(env.LM.Dict.en['chat.showPresets.label'], 'Show Presets');
        assert.strictEqual(env.LM.Dict.ru['chat.showPresets.label'], 'Показывать стандартные режимы');
        assert.ok(env.LM.Dict.en['chat.showPresets.sub'] && env.LM.Dict.ru['chat.showPresets.sub']);
        assert.ok(env.LM.Dict.en['chat.showPresets.aria'] && env.LM.Dict.ru['chat.showPresets.aria']);
      } finally {
        env.dispose();
      }
    });

    await test('Show Presets switch defaults ON, persists OFF across reload, hides Duo/Trio from Chats/archive/search/quick-links without losing data', async () => {
      const sharedStorage = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Max', age: 23, ageGroup: '18-24', goals: ['skin', 'style'] },
          settings: { language: 'ru', appearance: { theme: 'dark' } },
          daily: { date: new Date().toISOString().slice(0, 10), tasks: [] },
        }),
      });

      const env1 = createDomEnv({ baseUrl: srv.baseUrl, storage: sharedStorage, hash: '#/chat', lang: 'ru' });
      let customGroupId = '';
      try {
        await new Promise((r) => setTimeout(r, 25));

        // 1. Default ON
        assert.strictEqual(env1.LM.ChatStore.getShowPresets(), true, 'Show Presets must default to true');
        const toggleBtn = env1.doc.getElementById('chat-show-presets-toggle');
        const toggleSw = env1.doc.getElementById('chat-show-presets-sw');
        assert.ok(toggleBtn, 'Show Presets switch must exist in #/chat');
        assert.strictEqual(toggleBtn.getAttribute('aria-checked'), 'true');
        assert.ok(toggleSw && toggleSw.classList.contains('on'));
        assert.ok(env1.doc.querySelector('[data-chat-id="duo"]'), 'Duo visible when Show Presets is ON');
        assert.ok(env1.doc.querySelector('[data-chat-id="trio"]'), 'Trio visible when Show Presets is ON');

        // Seed messages, pins, settings, custom group, unread
        const duoPinnedMsg = env1.LM.ChatStore.addMessage('duo', { role: 'user', sender: 'user', text: 'Поиск-маркер для Duo' });
        env1.LM.ChatStore.addMessage('duo', { role: 'assistant', sender: 'barrett', text: 'Duo ответ сохранён навсегда', emotion: 'neutral', markUnread: true });
        env1.LM.ChatStore.togglePin('duo', duoPinnedMsg.id);
        env1.LM.ChatStore.setDuoAutonomousConfig({ freq: 'active', allowInitiative: false });

        env1.LM.ChatStore.addMessage('trio', { role: 'user', sender: 'user', text: 'Поиск-маркер для Trio' });
        env1.LM.ChatStore.addMessage('trio', { role: 'assistant', sender: 'sean', text: 'Trio ответ сохранён навсегда', emotion: 'neutral', markUnread: true });

        const grp = env1.LM.ChatStore.createCustomGroup({ members: ['barrett', 'sean'], title: 'Крой и кожа' });
        assert.ok(grp && grp.id);
        customGroupId = grp.id;
        env1.LM.ChatStore.addMessage(customGroupId, { role: 'user', sender: 'user', text: 'Поиск-маркер для своей группы' });

        // Also check solo header quick-links visible while ON
        env1.win.location.hash = '#/chat/barrett';
        assert.ok(env1.doc.getElementById('chat-goto-duo'), '#chat-goto-duo visible when presets ON');
        assert.ok(env1.doc.getElementById('chat-goto-trio'), '#chat-goto-trio visible when presets ON');

        // Return to #/chat and toggle OFF
        env1.win.location.hash = '#/chat';
        const unreadBeforeHide = env1.LM.ChatStore.totalUnread();
        assert.ok(unreadBeforeHide >= 2, 'Unread count includes duo+trio while presets ON');

        env1.doc.getElementById('chat-show-presets-toggle').click();
        assert.strictEqual(env1.LM.ChatStore.getShowPresets(), false);
        assert.strictEqual(env1.doc.getElementById('chat-show-presets-toggle').getAttribute('aria-checked'), 'false');
        assert.ok(!env1.doc.getElementById('chat-show-presets-sw').classList.contains('on'));

        // Duo & Trio hidden from active list; solos + custom group + Create Group still visible
        assert.strictEqual(env1.doc.querySelector('[data-chat-id="duo"]'), null, 'Duo hidden when presets OFF');
        assert.strictEqual(env1.doc.querySelector('[data-chat-id="trio"]'), null, 'Trio hidden when presets OFF');
        assert.ok(env1.doc.querySelector('[data-chat-id="barrett"]'), 'Barrett stays visible');
        assert.ok(env1.doc.querySelector('[data-chat-id="chico"]'), 'Chico stays visible');
        assert.ok(env1.doc.querySelector('[data-chat-id="sean"]'), 'Sean stays visible');
        assert.ok(env1.doc.querySelector(`[data-chat-id="${customGroupId}"]`), 'Custom group stays visible');
        assert.ok(env1.doc.getElementById('chat-create-group-btn'), 'Create Group button stays visible');
        assert.strictEqual(env1.LM.ChatStore.totalUnread(), 0, 'Hidden preset unreads do not create phantom nav badge');

        // Archived duo & trio must also stay hidden when showPresets is OFF
        env1.LM.ChatStore.archiveThread('duo', true);
        env1.LM.ChatStore.archiveThread('trio', true);
        env1.LM.ChatViews.st.archiveOpen = true;
        env1.LM.ChatViews.refreshList();
        assert.strictEqual(env1.doc.querySelector('[data-chat-id="duo"]'), null, 'Archived Duo also hidden when presets OFF');
        assert.strictEqual(env1.doc.querySelector('[data-chat-id="trio"]'), null, 'Archived Trio also hidden when presets OFF');
        env1.LM.ChatStore.archiveThread('duo', false);
        env1.LM.ChatStore.archiveThread('trio', false);

        // Global search must NOT expose Duo/Trio dialogs or hits while presets OFF
        env1.LM.ChatViews.st.listQuery = 'Поиск-маркер';
        env1.LM.ChatViews.refreshList();
        const searchBody = env1.doc.getElementById('chat-list-body').innerHTML;
        assert.ok(searchBody.includes(customGroupId), 'Custom group remains searchable');
        assert.ok(!searchBody.includes('data-chat-id="duo"'), 'Duo excluded from global search hits/dialogs when presets OFF');
        assert.ok(!searchBody.includes('data-chat-id="trio"'), 'Trio excluded from global search hits/dialogs when presets OFF');
        env1.LM.ChatViews.st.listQuery = '';

        // Solo mentor headers must NOT show #chat-goto-duo / #chat-goto-trio while OFF
        env1.win.location.hash = '#/chat/barrett';
        assert.strictEqual(env1.doc.getElementById('chat-goto-duo'), null, '#chat-goto-duo hidden in solo header when presets OFF');
        assert.strictEqual(env1.doc.getElementById('chat-goto-trio'), null, '#chat-goto-trio hidden in solo header when presets OFF');
        env1.win.location.hash = '#/chat/sean';
        assert.strictEqual(env1.doc.getElementById('chat-goto-trio'), null, '#chat-goto-trio hidden in Sean header when presets OFF');
      } finally {
        env1.dispose();
      }

      // Reload simulation: state persists & direct Duo/Trio routes/APIs remain fully intact
      const env2 = createDomEnv({ baseUrl: srv.baseUrl, storage: sharedStorage, hash: '#/chat', lang: 'ru' });
      try {
        await new Promise((r) => setTimeout(r, 25));
        assert.strictEqual(env2.LM.ChatStore.getShowPresets(), false, 'showPresets=false persists after reload');
        assert.strictEqual(env2.doc.querySelector('[data-chat-id="duo"]'), null);
        assert.strictEqual(env2.doc.querySelector('[data-chat-id="trio"]'), null);
        assert.ok(env2.doc.querySelector(`[data-chat-id="${customGroupId}"]`), 'Custom group intact after reload');

        // Verify data & settings preservation
        assert.strictEqual(env2.LM.ChatStore.getMessages('duo').length, 2, 'Duo history preserved while hidden');
        assert.strictEqual(env2.LM.ChatStore.getPinnedMessages('duo').length, 1, 'Duo pins preserved while hidden');
        assert.strictEqual(env2.LM.ChatStore.getMessages('trio').length, 2, 'Trio history preserved while hidden');
        const duoAuto = env2.LM.ChatStore.getDuoAutonomousConfig();
        assert.strictEqual(duoAuto.freq, 'active');
        assert.strictEqual(duoAuto.allowInitiative, false);

        // Direct route #/chat/duo still works even when hidden
        env2.win.location.hash = '#/chat/duo';
        assert.ok(env2.doc.getElementById('chat-duo-prof-barrett'), 'Direct Duo route remains functional while hidden');
        env2.LM.ChatAPI.setDuoTypingDelayMs(5);
        const duoSend = await env2.LM.ChatAPI.sendDuo('Оба: проверка работы при скрытом пресете');
        assert.strictEqual(duoSend.ok, true);

        // Toggle Show Presets back ON -> duo & trio immediately return with preserved data
        env2.win.location.hash = '#/chat';
        env2.doc.getElementById('chat-show-presets-toggle').click();
        assert.strictEqual(env2.LM.ChatStore.getShowPresets(), true);
        assert.ok(env2.doc.querySelector('[data-chat-id="duo"]'), 'Duo immediately returns when toggled ON');
        assert.ok(env2.doc.querySelector('[data-chat-id="trio"]'), 'Trio immediately returns when toggled ON');
        assert.ok(env2.LM.ChatStore.getMessages('duo').length >= 4, 'Preserved + new Duo messages present');
        assert.ok(env2.LM.ChatStore.totalUnread() >= 1, 'Trio preserved unread restores on toggle ON');
      } finally {
        env2.dispose();
      }
    });

    await test('Lookmaxxing Culture Mode prompts ban "фармим ауру", enforce anti-repetition & Sean voice, and keep Standard Mode unchanged', () => {
      const profile = { nickname: 'Max', ageGroup: '18-24', goals: ['style', 'skin'] };

      // 1. Standard Mode 100% baseline unchanged
      assert.strictEqual(buildLookmaxxingCultureAddon({ cultureMode: 'standard' }), '');
      assert.strictEqual(
        buildBarrettSystemInstruction('ru', profile, 'chat'),
        buildBarrettSystemInstruction('ru', profile, 'chat', { cultureMode: 'standard' })
      );
      assert.strictEqual(
        buildChicoSystemInstruction('ru', profile),
        buildChicoSystemInstruction('ru', profile, { cultureMode: 'standard' })
      );
      assert.strictEqual(
        buildSeanSystemInstruction('ru', profile),
        buildSeanSystemInstruction('ru', profile, { cultureMode: 'standard' })
      );
      const duoStdB = buildDuoBarrettAddon('ru', false, { cultureMode: 'standard' });
      const duoStdC = buildDuoChicoAddon('ru', false, { cultureMode: 'standard' });
      const trioStdS = buildTrioCharacterAddon('sean', 'ru', false, { cultureMode: 'standard' });
      assert.ok(!duoStdB.includes('Lookmaxxing'), 'Standard Duo Barrett addon unchanged');
      assert.ok(!duoStdC.includes('Lookmaxxing'), 'Standard Duo Chico addon unchanged');
      assert.ok(!trioStdS.includes('Lookmaxxing'), 'Standard Trio Sean addon unchanged');

      // 2. Lookmaxxing Mode enforces restraint, anti-repetition, and strict ban on "фармим ауру"
      ['barrett', 'chico', 'sean'].forEach((cid) => {
        const fullRu = buildLookmaxxingCultureAddon({ characterId: cid, lang: 'ru', cultureMode: 'looksmaxxing' });
        const fullEn = buildLookmaxxingCultureAddon({ characterId: cid, lang: 'en', cultureMode: 'looksmaxxing' });
        const compact = buildLookmaxxingCultureAddon({ characterId: cid, lang: 'ru', isFallback: true, cultureMode: 'looksmaxxing' });
        [fullRu, fullEn, compact].forEach((txt) => {
          assert.ok(/NEVER say|NEVER use/i.test(txt) && /фармим ауру/i.test(txt), `${cid} Lookmaxxing prompt must explicitly prohibit "фармим ауру"`);
          assert.ok(/NOT insert|NOT pack|Anti-Repetition|repeat/i.test(txt), `${cid} Lookmaxxing prompt must enforce slang restraint / anti-repetition`);
        });
      });

      const seanPrompt = buildSeanSystemInstruction('ru', profile, { cultureMode: 'looksmaxxing' });
      assert.ok(seanPrompt.includes('Do NOT artificially inject looksmaxxing jargon'), 'Sean preserves articulate non-buzzword style guidance');

      const duoLookB = buildDuoBarrettAddon('ru', false, { cultureMode: 'looksmaxxing' });
      const trioLookS = buildTrioCharacterAddon('sean', 'ru', false, { cultureMode: 'looksmaxxing' });
      assert.ok(/NEVER (?:say|use) «фармим ауру»/.test(duoLookB), 'Duo addon reinforces Lookmaxxing discipline');
      assert.ok(/NEVER (?:say|use) «фармим ауру»/.test(trioLookS), 'Trio/Group addon reinforces Lookmaxxing discipline');

      // 3. Expanded 8-domain looksmaxxing lexicon, distinct character voices & zero artificial cap
      assert.ok(Object.keys(LOOKMAXXING_LEXICON).length >= 8, 'LOOKMAXXING_LEXICON covers all 8+ domains');
      const barrettPrompt = buildBarrettSystemInstruction('ru', profile, 'chat', { cultureMode: 'looksmaxxing' });
      const chicoPrompt = buildChicoSystemInstruction('ru', profile, { cultureMode: 'looksmaxxing' });

      [barrettPrompt, chicoPrompt, seanPrompt].forEach((prompt) => {
        // Every mentor possesses all 8 core lexicon directions
        assert.ok(/PSL/i.test(prompt) && /halo|failo/i.test(prompt), 'Includes PSL & halo/failo domain');
        assert.ok(/facial harmony/i.test(prompt) && /facial thirds/i.test(prompt) && /fWHR/i.test(prompt), 'Includes facial harmony/thirds/proportions');
        assert.ok(/mogging/i.test(prompt) && /appeal/i.test(prompt), 'Includes mogging & appeal');
        assert.ok(/softmaxxing/i.test(prompt) && /hardmaxxing/i.test(prompt) && /debloat/i.test(prompt), 'Includes soft/hardmaxxing & debloat');
        assert.ok(/grooming/i.test(prompt) && /Norwood/i.test(prompt) && /silhouette/i.test(prompt), 'Includes grooming/skincare/styling');
        assert.ok(/jawline/i.test(prompt) && /midface/i.test(prompt) && /canthal tilt/i.test(prompt) && /gonial angle/i.test(prompt), 'Includes jawline/midface/canthal tilt');
        assert.ok(/frame/i.test(prompt) && /V-taper/i.test(prompt) && /body composition/i.test(prompt), 'Includes frame/physique/body composition');
        assert.ok(/glow up/i.test(prompt) && /copium|cope/i.test(prompt), 'Includes glow up & culture memes');
        assert.ok(/No Artificial Limit/i.test(prompt), 'Explicitly avoids artificial cap on terminology');
      });

      // Distinct individual calibration
      assert.ok(/cope\/copium/i.test(barrettPrompt) && /high-standard/i.test(barrettPrompt), 'Barrett uses direct demanding community lexicon');
      assert.ok(/glow up/i.test(chicoPrompt) && /anglefraud/i.test(chicoPrompt) && /prettyboy/i.test(chicoPrompt), 'Chico uses upbeat internet-savvy style slang');
      assert.ok(/tailoring/i.test(seanPrompt) && /drape/i.test(seanPrompt) && /canthal tilt/i.test(seanPrompt) && /composure/i.test(seanPrompt), 'Sean blends looksmaxxing terms with menswear & presence');
      assert.ok(/no artificial limit/i.test(duoLookB) && /no artificial cap/i.test(trioLookS), 'Duo/Trio avoid artificial cap wording');

      // Standard prompts stay untouched
      assert.ok(!buildBarrettSystemInstruction('ru', profile, 'chat', { cultureMode: 'standard' }).includes('fWHR'));
      assert.ok(!buildChicoSystemInstruction('ru', profile, { cultureMode: 'standard' }).includes('fWHR'));
      assert.ok(!buildSeanSystemInstruction('ru', profile, { cultureMode: 'standard' }).includes('fWHR'));
    });

    await test('stripForbiddenCulturePhrases removes all variants cleanly without replacing them with stock catchphrases', () => {
      assert.strictEqual(
        stripForbiddenCulturePhrases('Поправь сон, а дальше просто фармим ауру каждый день.'),
        'Поправь сон, а дальше каждый день.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Фармим ауру! Начни с ровной осанки и чистой стрижки.'),
        'Начни с ровной осанки и чистой стрижки.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Начни с базы и будем фармить ауру, иначе толку ноль.'),
        'Начни с базы, иначе толку ноль.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Aura farming! Start with clean tailoring.'),
        'Start with clean tailoring.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Clean haircut first, and just farm aura.'),
        'Clean haircut first.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Никакого аура-фарминга — просто наладим кожу.'),
        'Никакого — просто наладим кожу.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Давай нафармим ауру? Нет, хватит ауру фармить — держи спину ровно.'),
        'Нет, хватит — держи спину ровно.'
      );
      assert.strictEqual(
        stripForbiddenCulturePhrases('Skip aurafarming, fix collar drape first.'),
        'Skip, fix collar drape first.'
      );
      assert.strictEqual(stripForbiddenCulturePhrases('Фармим ауру'), '');
      assert.strictEqual(
        stripForbiddenCulturePhrases('Чёткая линия плеча и спокойная посадка пиджака.'),
        'Чёткая линия плеча и спокойная посадка пиджака.'
      );
    });

    await test('Backend sanitizer blocks "фармим ауру" / "aura farming" across Barrett, Chico, Sean, Duo, Trio, Custom Group & Autonomous replies', async () => {
      injectBannedResponses = true;
      const bannedRe = /фарм(?:им|ишь|ить|инг)|аур[ауые]?\s*[-–]?\s*фарм|aura\s*[-–]?\s*farm|farm(?:ing)?\s+aura|(?:качать|поднимать|бустить)\s+ауру/i;

      const checkObjClean = (label, obj) => {
        const flat = JSON.stringify(obj);
        assert.ok(!bannedRe.test(flat), `${label} leaked banned phrase: ${flat}`);
      };

      const soloPayload = {
        clientId: 'stage410_san_client',
        message: 'Разбери мой образ',
        lang: 'ru',
        cultureMode: 'looksmaxxing',
      };

      for (const ep of ['barrett', 'chico', 'sean']) {
        const res = await fetch(`${srv.baseUrl}/api/${ep}/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(soloPayload),
        });
        const j = await res.json();
        assert.strictEqual(res.status, 200);
        assert.strictEqual(j.ok, true);
        checkObjClean(`/api/${ep}/chat`, j.data);
      }

      const duoRes = await fetch(`${srv.baseUrl}/api/duo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage410_san_client',
          message: 'Оба: что поправить в первую очередь?',
          lang: 'ru',
          cultureMode: 'looksmaxxing',
        }),
      });
      const duoJson = await duoRes.json();
      assert.strictEqual(duoRes.status, 200);
      checkObjClean('/api/duo/chat', duoJson.data);

      const duoAutoRes = await fetch(`${srv.baseUrl}/api/duo/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage410_san_client',
          lang: 'ru',
          cultureMode: 'looksmaxxing',
          messages: [
            { role: 'user', text: 'Что думаете по базовому стилю?' },
            { role: 'assistant', sender: 'barrett', text: 'Сначала база.' },
          ],
        }),
      });
      const duoAutoJson = await duoAutoRes.json();
      assert.strictEqual(duoAutoRes.status, 200);
      checkObjClean('/api/duo/autonomous', duoAutoJson.data);

      // Trio + Custom 2-mentor Group
      for (const allowedTargets of [null, ['barrett', 'sean']]) {
        const trioRes = await fetch(`${srv.baseUrl}/api/trio/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: 'stage410_san_client',
            message: 'Все здесь: что поправить в образе и коже?',
            lang: 'ru',
            cultureMode: 'looksmaxxing',
            ...(allowedTargets ? { allowedTargets, groupName: 'Крой и база' } : {}),
          }),
        });
        const trioJson = await trioRes.json();
        assert.strictEqual(trioRes.status, 200);
        checkObjClean(allowedTargets ? 'custom-group' : 'trio', trioJson.data);
      }

      const trioAutoRes = await fetch(`${srv.baseUrl}/api/trio/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage410_san_client',
          lang: 'ru',
          cultureMode: 'looksmaxxing',
          allowedTargets: ['chico', 'sean'],
          messages: [
            { role: 'user', text: 'Что думаете про минимализм в гардеробе?' },
            { role: 'assistant', sender: 'chico', text: 'Лёгкий крой всегда работает.' },
          ],
        }),
      });
      const trioAutoJson = await trioAutoRes.json();
      assert.strictEqual(trioAutoRes.status, 200);
      checkObjClean('/api/trio/autonomous', trioAutoJson.data);
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.10 summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
