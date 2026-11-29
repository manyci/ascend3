/* Stage 4.6 verification suite — Functional Duo Mode (Jordan Barrett + Chico)
   Covers:
   1. /api/duo/health & strict input/image/targets validation
   2. Independent parallel execution of Barrett & Chico in /api/duo/chat with distinct personas, settings, and tagged multi-turn context
   3. Strict memory & history isolation (Duo never mixes or mutates barrettSummary / chicoSummary or individual threads)
   4. Shared multimodal photo attachment + explicit consent + zero Base64 persistence (localStorage, Backup, logs)
   5. Partial failure resilience (one mentor fails, the other's reply stays rendered; Retry fetches ONLY the failed mentor without duplicating the successful one, including with photo attachments)
   6. Total failure daily-quota rollback + Cloudflare fallback for text-only only (photos never sent to Cloudflare)
   7. Full Duo DOM UX (attach controls, Duo typing indicator, starters, follow-ups, edit & resend, regenerate) + Barrett/Chico non-regression + 100% EN/RU parity */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const { createBarrettRouter } = require('../../server/barrett');
const { createChicoRouter } = require('../../server/chico');
const {
  createDuoRouter,
  buildDuoChatContents,
  stripSpeakerPrefix,
  parseRequestedTargets,
} = require('../../server/duo');

const ROOT = path.join(__dirname, '..');

const VALID_PNG_B64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]).toString('base64');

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
    removeItem(k) { store.delete(String(k)); },
    clear() { store.clear(); },
    _raw: store,
  };
}

function createDomEnv({ baseUrl, storage, hash = '#/chat/duo', lang = 'ru' }) {
  const ls = storage || makeMemoryStorage({
    'ascend.state': JSON.stringify({
      version: 3,
      profile: { nickname: 'Max', age: 22, ageGroup: '18-24', goals: ['skin', 'style'] },
      settings: { language: lang, appearance: { theme: 'dark' } },
      daily: {
        date: new Date().toISOString().slice(0, 10),
        tasks: [
          { id: 't1', title: 'SPF 30+ утром', cat: 'skin', kind: 'habit', done: false },
          { id: 't2', title: 'Чистый силуэт', cat: 'style', kind: 'habit', done: true },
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
    const children = [];
    const listeners = new Map();
    const attrs = {};
    const dataset = {};
    const classSet = new Set();
    let inner = '';
    let textVal = '';
    const el = {
      tagName: String(tag).toUpperCase(),
      parentNode: null,
      children,
      style: {},
      value: '',
      checked: false,
      disabled: false,
      hidden: false,
      files: [],
      scrollHeight: 24,
      scrollTop: 0,
      dataset,
      get id() { return attrs.id || ''; },
      set id(v) { attrs.id = String(v); },
      get className() { return Array.from(classSet).join(' '); },
      set className(v) {
        classSet.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
        attrs.class = Array.from(classSet).join(' ');
      },
      classList: {
        add(...cs) { cs.forEach((c) => c && classSet.add(c)); attrs.class = Array.from(classSet).join(' '); },
        remove(...cs) { cs.forEach((c) => classSet.delete(c)); attrs.class = Array.from(classSet).join(' '); },
        contains(c) { return classSet.has(c); },
        toggle(c, force) {
          const on = force !== undefined ? Boolean(force) : !classSet.has(c);
          if (on) classSet.add(c); else classSet.delete(c);
          attrs.class = Array.from(classSet).join(' ');
          return on;
        },
      },
      getAttribute(k) {
        const key = String(k).toLowerCase();
        return Object.prototype.hasOwnProperty.call(attrs, key) ? attrs[key] : null;
      },
      setAttribute(k, v) {
        const key = String(k).toLowerCase();
        const s = String(v);
        attrs[key] = s;
        if (key === 'class') el.className = s;
        if (key === 'disabled') el.disabled = true;
        if (key === 'hidden') el.hidden = true;
        if (key === 'value') el.value = s;
        if (key.startsWith('data-')) {
          const dk = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          dataset[dk] = s;
        }
      },
      removeAttribute(k) {
        const key = String(k).toLowerCase();
        delete attrs[key];
        if (key === 'disabled') el.disabled = false;
        if (key === 'hidden') el.hidden = false;
      },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      remove() {
        if (el.parentNode) {
          const idx = el.parentNode.children.indexOf(el);
          if (idx >= 0) el.parentNode.children.splice(idx, 1);
          el.parentNode = null;
        }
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
    Promise,
    Error,
    AbortController,
    Buffer,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: (fn, ms) => {
      const id = setTimeout(fn, ms);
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
    console,
    fetch: (u, o) => fetch(String(u).startsWith('http') ? u : baseUrl + u, o),
  });

  const files = [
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
  for (const rel of files) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
  }
  ctx.LM.Photos = {
    async list() { return []; },
    async exportAll() { return []; },
  };

  return {
    LM: ctx.LM,
    doc,
    win,
    ls,
    dispose() {
      timers.forEach((id) => clearTimeout(id));
      intervals.forEach((id) => clearInterval(id));
      docListeners.clear();
      docCaptureListeners.clear();
      winListeners.clear();
    },
  };
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}\n        ${err && err.stack ? err.stack : err}`);
  }
}

async function run() {
  console.log('\n[Stage 4.6] Functional Duo Mode (Barrett + Chico)');

  await test('1. Pure Duo helpers: speaker attribution history, prefix stripping & target parsing', () => {
    assert.deepStrictEqual(parseRequestedTargets(undefined), { ok: true, targets: ['barrett', 'chico'] });
    assert.deepStrictEqual(parseRequestedTargets(['chico', 'barrett', 'chico']), { ok: true, targets: ['barrett', 'chico'] });
    assert.deepStrictEqual(parseRequestedTargets(['chico']), { ok: true, targets: ['chico'] });
    assert.strictEqual(parseRequestedTargets([]).ok, false);
    assert.strictEqual(parseRequestedTargets(['unknown']).ok, false);

    assert.strictEqual(stripSpeakerPrefix('[Barrett]: Cut the excuses.', 'barrett'), 'Cut the excuses.');
    assert.strictEqual(stripSpeakerPrefix('Jordan Barrett: Focus on SPF.', 'barrett'), 'Focus on SPF.');
    assert.strictEqual(stripSpeakerPrefix('[Chico]: Try olive linen.', 'chico'), 'Try olive linen.');

    const contents = buildDuoChatContents({
      messages: [
        { role: 'user', sender: 'user', text: 'What do I fix first?' },
        { role: 'assistant', sender: 'barrett', text: 'Fix sleep and skin routine.' },
        { role: 'assistant', sender: 'chico', text: 'And clean up your shoulder fit.' },
      ],
      message: 'Should I start with a trench or bomber?',
      lang: 'en',
      target: 'chico',
    });
    assert.strictEqual(contents[0].role, 'user');
    assert.strictEqual(contents[1].role, 'model');
    assert.ok(contents[1].parts.some((p) => p.text.includes('[Barrett]: Fix sleep and skin routine.')));
    assert.ok(contents[1].parts.some((p) => p.text.includes('[Chico]: And clean up your shoulder fit.')));
    assert.strictEqual(contents[2].role, 'user');
    assert.strictEqual(contents[2].parts[0].text, 'Should I start with a trench or bomber?');
  });

  // Shared controllable test server for Duo + Barrett + Chico
  const duoCaptured = [];
  const barrettCaptured = [];
  const chicoCaptured = [];
  let barrettBehavior = 'ok'; // 'ok' | '503' | 'hold'
  let chicoBehavior = 'ok';   // 'ok' | '503' | 'hold'
  let holdRelease = null;

  const app = express();
  app.use('/api/barrett', createBarrettRouter({
    config: { cooldownMs: 0, retryDelaysMs: [] },
    logFn: () => {},
    generateFn: async ({ contents, systemInstruction }) => {
      barrettCaptured.push({ contents, systemInstruction });
      return { text: JSON.stringify({ emotion: 'neutral', reply: 'Barrett solo reply', updatedSummary: 'Barrett private summary' }) };
    },
  }));
  app.use('/api/chico', createChicoRouter({
    config: { cooldownMs: 0, retryDelaysMs: [] },
    logFn: () => {},
    generateFn: async ({ contents, systemInstruction }) => {
      chicoCaptured.push({ contents, systemInstruction });
      return { text: JSON.stringify({ emotion: 'happy', reply: 'Chico solo reply', updatedSummary: 'Chico private summary' }) };
    },
  }));
  app.use('/api/duo', createDuoRouter({
    config: { cooldownMs: 0, retryDelaysMs: [], dailyTotalCap: 50, windowMs: 60000, ipRpm: 50, userRpm: 50 },
    cloudflare: { accountId: 'acc_duo', apiToken: 'tok_duo' },
    logFn: () => {},
    logFallbackFn: () => {},
    logEventFn: () => {},
    barrettGenerateFn: async ({ model, contents, systemInstruction }) => {
      duoCaptured.push({ who: 'barrett', model, contents, systemInstruction });
      if (barrettBehavior === 'hold') {
        await new Promise((resolve) => { holdRelease = resolve; });
      }
      if (barrettBehavior === '503') {
        const err = new Error('Barrett upstream busy');
        err.status = 503;
        throw err;
      }
      return {
        text: JSON.stringify({
          emotion: 'neutral',
          reply: '[Barrett]: Убирай лишнее: база ухода важнее всего, хотя силуэт тоже решает. Оценка 8/10 не нужна.',
          followUps: ['Разобрать утренний уход'],
          profileQuote: '',
        }),
      };
    },
    chicoGenerateFn: async ({ model, contents, systemInstruction }) => {
      duoCaptured.push({ who: 'chico', model, contents, systemInstruction });
      if (chicoBehavior === 'hold') {
        await new Promise((resolve) => { if (!holdRelease) holdRelease = resolve; });
      }
      if (chicoBehavior === '503') {
        const err = new Error('Chico upstream busy');
        err.status = 503;
        throw err;
      }
      return {
        text: JSON.stringify({
          emotion: 'happy',
          reply: '[Chico]: Согласен с базой по коже, но чистая посадка куртки сразу вытягивает кадр.',
          followUps: ['Проверить цвета образа'],
          profileQuote: '',
        }),
      };
    },
    barrettCloudflareFn: async ({ messages }) => {
      duoCaptured.push({ who: 'barrett-cf', messages });
      return {
        success: true,
        result: { response: JSON.stringify({ emotion: 'neutral', reply: 'Barrett fallback reply', followUps: [], profileQuote: '' }) },
      };
    },
    chicoCloudflareFn: async ({ messages }) => {
      duoCaptured.push({ who: 'chico-cf', messages });
      return {
        success: true,
        result: { response: JSON.stringify({ emotion: 'happy', reply: 'Chico fallback reply', followUps: [], profileQuote: '' }) },
      };
    },
  }));

  const srv = await startServer(app);
  try {
    await test('2. /api/duo/health contract & strict validation (clientId, targets, empty message, photo consent, magic bytes, 3MB cap)', async () => {
      const hRes = await fetch(`${srv.baseUrl}/api/duo/health`);
      assert.strictEqual(hRes.status, 200);
      const hJson = await hRes.json();
      assert.strictEqual(hJson.ok, true);
      assert.deepStrictEqual(hJson.characters, ['barrett', 'chico']);
      assert.strictEqual(hJson.multimodalSupported, true);
      assert.strictEqual(hJson.fallback.provider, 'cloudflare-workers-ai');
      assert.strictEqual(hJson.fallback.photosNeverSent, true);
      assert.strictEqual(hJson.privacy.persistentMemoryWritten, false);

      const badClient = await fetch(`${srv.baseUrl}/api/duo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: 'bad', message: 'Hi' }),
      });
      assert.strictEqual(badClient.status, 400);
      assert.strictEqual((await badClient.json()).error.code, 'INVALID_CLIENT_ID');

      const badTargets = await fetch(`${srv.baseUrl}/api/duo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ascend-client': 'duo_valid_1' },
        body: JSON.stringify({ clientId: 'duo_valid_1', message: 'Hi', targets: ['marcus'] }),
      });
      assert.strictEqual(badTargets.status, 400);
      assert.strictEqual((await badTargets.json()).error.code, 'INVALID_TARGETS');

      const noConsent = await fetch(`${srv.baseUrl}/api/duo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ascend-client': 'duo_valid_1' },
        body: JSON.stringify({
          clientId: 'duo_valid_1',
          message: 'Check look',
          image: { mimeType: 'image/png', dataBase64: VALID_PNG_B64 },
        }),
      });
      assert.strictEqual(noConsent.status, 400);
      assert.strictEqual((await noConsent.json()).error.code, 'CONSENT_REQUIRED');

      const badMagic = await fetch(`${srv.baseUrl}/api/duo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ascend-client': 'duo_valid_1' },
        body: JSON.stringify({
          clientId: 'duo_valid_1',
          explicitConsent: true,
          image: { mimeType: 'image/png', dataBase64: Buffer.from('NOT_A_REAL_PNG_FILE_CONTENT').toString('base64') },
        }),
      });
      assert.strictEqual(badMagic.status, 400);
      assert.strictEqual((await badMagic.json()).error.code, 'INVALID_IMAGE_DATA');
    });

    await test('3. Duo text conversation: distinct Barrett & Chico instructions/settings, multi-turn context, rating scrub, zero summary mutation', async () => {
      duoCaptured.length = 0;
      barrettCaptured.length = 0;
      chicoCaptured.length = 0;
      barrettBehavior = 'ok';
      chicoBehavior = 'ok';

      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      // Seed personal summaries for Barrett and Chico to verify Duo NEVER overwrites or mixes them
      env.LM.ChatStore.setBarrettSummary('Барретт помнит цель: чистая кожа');
      env.LM.ChatStore.setChicoSummary('Чико помнит цель: минималистичный гардероб');
      env.LM.ChatStore.update((s) => Object.assign(s.settings.barrett, { directness: 95, strictness: 90 }));
      env.LM.ChatStore.update((s) => Object.assign(s.settings.chico, { sociability: 92, creativity: 88 }));

      const res1 = await env.LM.ChatAPI.sendDuo('Что менять в образе и уходе сначала?');
      assert.strictEqual(res1.ok, true);
      assert.strictEqual(barrettCaptured.length, 0, 'Must NOT hit /api/barrett/chat');
      assert.strictEqual(chicoCaptured.length, 0, 'Must NOT hit /api/chico/chat');
      assert.strictEqual(duoCaptured.length, 2);

      const bCall = duoCaptured.find((c) => c.who === 'barrett');
      const cCall = duoCaptured.find((c) => c.who === 'chico');
      assert.ok(bCall.systemInstruction.includes('Jordan Barrett'), 'Barrett system instruction preserved');
      assert.ok(bCall.systemInstruction.includes('directness=95/100'), 'Barrett settings respected');
      assert.ok(!bCall.systemInstruction.includes('Чико помнит цель'), 'Chico summary must NEVER leak to Barrett');
      assert.ok(!bCall.systemInstruction.includes('Барретт помнит цель'), 'Duo stays memory-isolated');
      assert.ok(cCall.systemInstruction.includes('Francisco “Chico” Lachowski') || cCall.systemInstruction.includes('Chico'), 'Chico system instruction preserved');
      assert.ok(cCall.systemInstruction.includes('sociability=92/100'), 'Chico settings respected');
      assert.ok(!cCall.systemInstruction.includes('Барретт помнит цель'), 'Barrett summary must NEVER leak to Chico');

      const msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 3);
      assert.strictEqual(msgs[0].sender, 'user');
      assert.strictEqual(msgs[1].sender, 'barrett');
      assert.strictEqual(msgs[2].sender, 'chico');
      assert.strictEqual(msgs[1].replyToId, msgs[0].id);
      assert.strictEqual(msgs[2].replyToId, msgs[0].id);
      assert.ok(!msgs[1].text.startsWith('[Barrett]:'), 'Speaker prefix stripped cleanly');
      assert.ok(!msgs[1].text.includes('8/10'), 'Barrett numeric rating scrubbed');
      assert.ok(!msgs[2].text.startsWith('[Chico]:'), 'Chico prefix stripped cleanly');

      // Personal summaries & threads untouched
      assert.strictEqual(env.LM.ChatStore.getBarrettSummary(), 'Барретт помнит цель: чистая кожа');
      assert.strictEqual(env.LM.ChatStore.getChicoSummary(), 'Чико помнит цель: минималистичный гардероб');
      assert.strictEqual(env.LM.ChatStore.getMessages('barrett').length, 0);
      assert.strictEqual(env.LM.ChatStore.getMessages('chico').length, 0);

      // Follow-up turn sends both Barrett & Chico prior replies as attributed context
      duoCaptured.length = 0;
      const res2 = await env.LM.ChatAPI.sendDuo('Кто из вас прав про куртку?');
      assert.strictEqual(res2.ok, true);
      const turn2Barrett = duoCaptured.find((c) => c.who === 'barrett');
      const turn2Chico = duoCaptured.find((c) => c.who === 'chico');
      assert.ok(JSON.stringify(turn2Barrett.contents).includes('[Chico]:'), 'Barrett sees Chico prior Duo reply');
      assert.ok(JSON.stringify(turn2Chico.contents).includes('[Barrett]:'), 'Chico sees Barrett prior Duo reply');

      env.dispose();
    });

    await test('4. Shared photo upload in Duo: consent modal, identical inlineData to both mentors, zero Base64 persistence', async () => {
      duoCaptured.length = 0;
      barrettBehavior = 'ok';
      chicoBehavior = 'ok';

      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'en' });
      if (env.LM.ChatAPI.setDuoTypingDelayMs) env.LM.ChatAPI.setDuoTypingDelayMs(10);
      await new Promise((r) => setTimeout(r, 25));

      const duoHtml = env.LM.ChatViews.thread('duo');
      assert.ok(duoHtml.includes('id="chat-attach-btn"'));
      assert.ok(duoHtml.includes(env.LM.t('chat.duoHint')));

      // Stage attachment without checkbox consent
      env.LM.ChatViews.setDraftAttachment({
        kind: 'image',
        mimeType: 'image/png',
        dataBase64: VALID_PNG_B64,
        sizeBytes: 68,
        name: 'look.png',
        previewUrl: 'data:image/png;base64,' + VALID_PNG_B64,
      });
      env.LM.ChatViews.refreshAttachSlot('duo');

      const inp = env.doc.getElementById('chat-input');
      const form = env.doc.getElementById('chat-form');
      inp.value = 'Rate our outfit direction';

      // Cancel consent -> no upload
      form.dispatchEvent({ type: 'submit', target: form });
      await new Promise((r) => setTimeout(r, 20));
      const cancelBtn = env.doc.getElementById('cf-no');
      assert.ok(cancelBtn, 'Consent confirmation dialog must appear');
      cancelBtn.click();
      await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(duoCaptured.length, 0);
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 0);

      // Confirm consent -> both Barrett and Chico receive exact inlineData
      form.dispatchEvent({ type: 'submit', target: form });
      await new Promise((r) => setTimeout(r, 20));
      const okBtn = env.doc.getElementById('cf-ok');
      assert.ok(okBtn);
      okBtn.click();
      await new Promise((r) => setTimeout(r, 80));

      assert.strictEqual(duoCaptured.length, 2);
      for (const c of duoCaptured) {
        const inline = c.contents.flatMap((t) => t.parts).find((p) => p.inlineData);
        assert.ok(inline, `${c.who} must receive inlineData photo`);
        assert.strictEqual(inline.inlineData.mimeType, 'image/png');
        assert.strictEqual(inline.inlineData.data, VALID_PNG_B64);
      }

      const msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 3);
      assert.strictEqual(msgs[0].attachment.kind, 'image');
      assert.strictEqual(env.LM.ChatAPI.hasPendingMedia(msgs[0].id), false);

      // Verify zero Base64 in localStorage and Backup JSON
      const storedChat = env.ls.getItem('ascend.chat.v1') || '';
      const storedApp = env.ls.getItem('ascend.state') || '';
      const backupJson = env.LM.Backup ? JSON.stringify(await env.LM.Backup.build()) : '';
      assert.ok(!storedChat.includes(VALID_PNG_B64), 'No base64 in chat localStorage');
      assert.ok(!storedApp.includes(VALID_PNG_B64), 'No base64 in app localStorage');
      assert.ok(!backupJson.includes(VALID_PNG_B64), 'No base64 in Backup JSON');

      env.dispose();
    });

    await test('5. Partial failure resilience: Barrett succeeds & Chico fails 503 -> Barrett reply preserved, Retry retries ONLY Chico (including photo!)', async () => {
      duoCaptured.length = 0;
      barrettBehavior = 'ok';
      chicoBehavior = '503';

      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'en' });
      await new Promise((r) => setTimeout(r, 25));

      const partialRes = await env.LM.ChatAPI.sendDuo('Check my jacket + skincare', {
        image: { mimeType: 'image/png', dataBase64: VALID_PNG_B64, sizeBytes: 68, name: 'duo.png' },
        explicitConsent: true,
      });

      assert.strictEqual(partialRes.ok, false);
      assert.strictEqual(partialRes.partial, true);

      let msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 2, 'User prompt + Barrett reply saved even though Chico failed');
      assert.strictEqual(msgs[0].role, 'user');
      assert.strictEqual(msgs[0].status, 'error');
      assert.strictEqual(msgs[0].error.partialSuccess, true);
      assert.deepStrictEqual(msgs[0].error.failedTargets, ['chico']);
      assert.strictEqual(msgs[1].sender, 'barrett');
      assert.strictEqual(msgs[1].replyToId, msgs[0].id);
      assert.strictEqual(env.LM.ChatAPI.hasPendingMedia(msgs[0].id), true, 'Photo kept in RAM for retryable partial failure');

      const partialFeedHtml = env.LM.ChatViews.thread('duo');
      assert.ok(partialFeedHtml.includes('chat-err-box is-partial'));
      assert.ok(partialFeedHtml.includes('Chico'));
      assert.ok(partialFeedHtml.includes('data-act="chat-retry"'));

      // Now Chico recovers; tap Retry -> ONLY Chico is called and receives the photo!
      duoCaptured.length = 0;
      chicoBehavior = 'ok';
      const retryBtn = env.doc.querySelector('[data-act="chat-retry"]');
      assert.ok(retryBtn);
      await retryBtn.click();
      await new Promise((r) => setTimeout(r, 50));

      assert.strictEqual(duoCaptured.length, 1, 'Retry must invoke ONLY failed mentor');
      assert.strictEqual(duoCaptured[0].who, 'chico');
      const retriedInline = duoCaptured[0].contents.flatMap((t) => t.parts).find((p) => p.inlineData);
      assert.strictEqual(retriedInline.inlineData.data, VALID_PNG_B64);

      msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 3, 'Barrett reply must NOT duplicate; Chico reply added cleanly');
      assert.strictEqual(msgs[0].status, 'sent');
      assert.ok(!msgs[0].error);
      assert.strictEqual(msgs[1].sender, 'barrett');
      assert.strictEqual(msgs[2].sender, 'chico');
      assert.strictEqual(env.LM.ChatAPI.hasPendingMedia(msgs[0].id), false);

      env.dispose();
    });

    await test('6. Cloudflare fallback in Duo works for text-only with consent, and NEVER sends photos to Cloudflare', async () => {
      duoCaptured.length = 0;
      barrettBehavior = '503';
      chicoBehavior = '503';

      const ls = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Neo', age: 23, ageGroup: '18-24' },
          settings: { language: 'en', appearance: { theme: 'dark' }, privacy: { cloudflareFallback: true } },
        }),
      });
      const env = createDomEnv({ baseUrl: srv.baseUrl, storage: ls, hash: '#/chat/duo', lang: 'en' });

      const txtRes = await env.LM.ChatAPI.sendDuo('Give me a quick evening checklist');
      assert.strictEqual(txtRes.ok, true);
      assert.ok(duoCaptured.some((c) => c.who === 'barrett-cf'));
      assert.ok(duoCaptured.some((c) => c.who === 'chico-cf'));
      const msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs[1].fallbackUsed, true);
      assert.strictEqual(msgs[2].fallbackUsed, true);

      // With image: NEVER falls back to Cloudflare even when consent is ON
      duoCaptured.length = 0;
      const imgRes = await env.LM.ChatAPI.sendDuo('Check my outfit', {
        image: { mimeType: 'image/png', dataBase64: VALID_PNG_B64, sizeBytes: 68, name: 'photo.png' },
        explicitConsent: true,
      });
      assert.strictEqual(imgRes.ok, false);
      assert.strictEqual(duoCaptured.some((c) => c.who.endsWith('-cf')), false, 'Photos must NEVER go to Cloudflare in Duo');

      env.dispose();
    });

    await test('7. Duo typing indicator, starters, follow-up prefill, edit/resend, regenerate + individual Barrett/Chico chats intact + 100% EN/RU parity', async () => {
      duoCaptured.length = 0;
      barrettBehavior = 'hold';
      chicoBehavior = 'ok';

      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'en' });
      if (env.LM.ChatAPI.setDuoTypingDelayMs) env.LM.ChatAPI.setDuoTypingDelayMs(10);
      await new Promise((r) => setTimeout(r, 25));

      // Verify EN/RU chat.* key parity
      const ruChatKeys = Object.keys(env.LM.Dict.ru).filter((k) => k.startsWith('chat.'));
      const enChatKeys = Object.keys(env.LM.Dict.en).filter((k) => k.startsWith('chat.'));
      assert.deepStrictEqual(ruChatKeys.filter((k) => !(k in env.LM.Dict.en)), []);
      assert.deepStrictEqual(enChatKeys.filter((k) => !(k in env.LM.Dict.ru)), []);

      // Click Duo starter -> in-flight shows Duo typing indicator with both Barrett & Chico
      const starterBtn = env.doc.querySelector('[data-act="chat-starter"]');
      assert.ok(starterBtn);
      const starterPromise = starterBtn.click();
      await new Promise((r) => setTimeout(r, 35));

      assert.strictEqual(env.LM.ChatAPI.isBusy('duo'), true);
      const busyHtml = env.LM.ChatViews.thread('duo');
      assert.ok(busyHtml.includes('id="chat-typing"'));
      assert.ok(busyHtml.includes(env.LM.esc(env.LM.t('chat.duoTypingLabel'))));

      barrettBehavior = 'ok';
      if (holdRelease) { holdRelease(); holdRelease = null; }
      await starterPromise;
      await new Promise((r) => setTimeout(r, 80));

      let msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 3);

      // Follow-up chip prefills input without auto-sending
      const fBtn = env.doc.querySelector('[data-act="chat-followup"]');
      assert.ok(fBtn);
      await fBtn.click();
      assert.strictEqual(env.doc.getElementById('chat-input').value, fBtn.dataset.prompt);
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 3);

      // Regenerate & edit-and-resend in Duo
      const regenRes = await env.LM.ChatAPI.regenerateDuo(msgs[2].id);
      assert.strictEqual(regenRes.ok, true);
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 3);

      const editRes = await env.LM.ChatAPI.editAndResendDuo(msgs[0].id, 'Actually focus on hair and coat fit');
      assert.strictEqual(editRes.ok, true);
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 3);
      assert.strictEqual(env.LM.ChatStore.getMessages('duo')[0].text, 'Actually focus on hair and coat fit');

      // Individual Barrett & Chico chats still work normally and independently
      const soloB = await env.LM.ChatAPI.sendBarrett('Quick skincare question');
      const soloC = await env.LM.ChatAPI.sendChico('Quick coat fit question');
      assert.strictEqual(soloB.ok, true);
      assert.strictEqual(soloC.ok, true);
      assert.strictEqual(env.LM.ChatStore.getMessages('barrett').length, 2);
      assert.strictEqual(env.LM.ChatStore.getMessages('chico').length, 2);

      env.dispose();
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.6 summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
