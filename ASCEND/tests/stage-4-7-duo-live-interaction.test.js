/* Stage 4.7 verification suite — Duo Mode Live Interaction, Routing, Sequential Typing,
   Autonomous Dialogue, Mid-Turn Cancellation, Dual Profiles & Personal Chat Navigation */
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
  resolveDuoTargets,
  detectMentorMentions,
  scoreDuoDomains,
  analyzeTrailingAutonomousState,
} = require('../../server/duo');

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
    removeItem(k) { store.delete(String(k)); },
    clear() { store.clear(); },
    _raw: store,
  };
}

function createDomEnv({ baseUrl, storage, hash = '#/chat/duo', lang = 'ru' }) {
  const ls = storage || makeMemoryStorage({
    'ascend.state': JSON.stringify({
      version: 3,
      profile: { nickname: 'Alex', age: 23, ageGroup: '18-24', goals: ['skin', 'style'] },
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
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}\n        ${err && err.stack ? err.stack : err}`);
  }
}

async function run() {
  console.log('\n[Stage 4.7] Duo Mode Live Interaction, Routing, Typing, Autonomous Dialogue & Profiles');

  await test('1. Pure routing & anti-loop helpers handle explicit single, explicit both, negations, domain scoring & contextual follow-ups', () => {
    // Direct Chico & Barrett
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Чико, расскажи подробнее' }).targets, ['chico']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Отвечай только Чико про эту куртку' }).targets, ['chico']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Без Барретта, что думает Чико?' }).targets, ['chico']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Барретт, что ты думаешь?' }).targets, ['barrett']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Пусть Барретт объяснит про SPF' }).targets, ['barrett']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Without Chico, rate my skin routine' }).targets, ['barrett']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Барретт молчи, отвечай только Чико' }).targets, ['chico']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Чико не нужен, ответь Барретт' }).targets, ['barrett']);

    // Explicit both & ordering
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Что думаете оба?' }).targets, ['barrett', 'chico']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Сначала Чико, потом Барретт' }).targets, ['chico', 'barrett']);
    assert.deepStrictEqual(resolveDuoTargets({ message: 'Barrett and Chico compare jackets' }).targets, ['barrett', 'chico']);

    // General without naming -> domain scoring
    const skinOnly = resolveDuoTargets({ message: 'Как убрать акне и подобрать СПФ на каждый день?' });
    assert.deepStrictEqual(skinOnly.targets, ['barrett']);
    assert.strictEqual(skinOnly.mode, 'topic_single');

    const styleOnly = resolveDuoTargets({ message: 'Какой силуэт и цвета брюк лучше для пропорций?' });
    assert.deepStrictEqual(styleOnly.targets, ['chico']);
    assert.strictEqual(styleOnly.mode, 'topic_single');

    const bothDomains = resolveDuoTargets({ message: 'Как подтянуть уход за кожей и стиль одежды?' });
    assert.deepStrictEqual(bothDomains.targets, ['barrett', 'chico']);
    assert.strictEqual(bothDomains.mode, 'topic_both');

    // Contextual follow-up stays on single speaker
    const contChico = resolveDuoTargets({
      message: 'Почему?',
      messages: [
        { role: 'user', sender: 'user', text: 'Чико, оцени пальто' },
        { role: 'assistant', sender: 'chico', text: 'Драпировка отличная, но укороти рукав.' },
      ],
    });
    assert.deepStrictEqual(contChico.targets, ['chico']);
    assert.strictEqual(contChico.mode, 'contextual_single');

    // Mentions & anti-loop analyzer
    assert.strictEqual(detectMentorMentions('Чико, подскажи').chico, true);
    assert.strictEqual(detectMentorMentions('Чико, подскажи').barrett, false);
    assert.deepStrictEqual(scoreDuoDomains('hair and coat fit'), { barrettScore: 1, chicoScore: 2 });

    const loopState = analyzeTrailingAutonomousState([
      { role: 'user', sender: 'user', text: 'Оба оцените' },
      { role: 'assistant', sender: 'barrett', text: 'R1' },
      { role: 'assistant', sender: 'chico', text: 'R2' },
      { role: 'assistant', sender: 'barrett', text: 'Auto 1' },
    ]);
    assert.strictEqual(loopState.trailingAiCount, 3);
    assert.strictEqual(loopState.lastSpeaker, 'barrett');
  });

  // Shared mock backend server
  const duoCalls = [];
  const barrettCalls = [];
  const chicoCalls = [];
  let holdDuoDeferred = null;
  let holdAbortFlag = false;

  const app = express();
  app.use('/api/barrett', createBarrettRouter({
    config: { cooldownMs: 0, retryDelaysMs: [] },
    logFn: () => {},
    generateFn: async ({ contents, systemInstruction }) => {
      barrettCalls.push({ contents, systemInstruction });
      return {
        text: JSON.stringify({
          emotion: 'neutral',
          reply: 'Solo Barrett reply: SPF and discipline first.',
          followUps: ['Barrett solo next?'],
          updatedSummary: 'Personal Barrett memory: user focuses on SPF.',
        }),
      };
    },
  }));

  app.use('/api/chico', createChicoRouter({
    config: { cooldownMs: 0, retryDelaysMs: [] },
    logFn: () => {},
    generateFn: async ({ contents, systemInstruction }) => {
      chicoCalls.push({ contents, systemInstruction });
      return {
        text: JSON.stringify({
          emotion: 'happy',
          reply: 'Solo Chico reply: olive overshirt with relaxed drape.',
          followUps: ['Chico solo next?'],
          updatedSummary: 'Personal Chico memory: user likes olive overshirts.',
        }),
      };
    },
  }));

  app.use('/api/duo', createDuoRouter({
    config: { cooldownMs: 0, retryDelaysMs: [], dailyTotalCap: 100, windowMs: 60000, ipRpm: 100, userRpm: 100 },
    logFn: () => {},
    logFallbackFn: () => {},
    logEventFn: () => {},
    barrettGenerateFn: async ({ contents, systemInstruction, abortSignal }) => {
      duoCalls.push({
        who: 'barrett',
        contents,
        systemInstruction,
        userTexts: contents.filter((t) => t.role === 'user').map((t) => t.parts.map((p) => p.text).join(' ')),
      });
      if (holdDuoDeferred) {
        if (abortSignal) {
          abortSignal.addEventListener('abort', () => { holdAbortFlag = true; }, { once: true });
        }
        await holdDuoDeferred.promise;
      }
      return {
        text: JSON.stringify({
          emotion: 'neutral',
          reply: 'Барретт: начни с режима сна, осанки и базы без отговорок.',
          followUps: ['Распишем режим сна'],
          profileQuote: '',
        }),
      };
    },
    chicoGenerateFn: async ({ contents, systemInstruction, abortSignal }) => {
      duoCalls.push({
        who: 'chico',
        contents,
        systemInstruction,
        userTexts: contents.filter((t) => t.role === 'user').map((t) => t.parts.map((p) => p.text).join(' ')),
      });
      if (holdDuoDeferred) {
        if (abortSignal) {
          abortSignal.addEventListener('abort', () => { holdAbortFlag = true; }, { once: true });
        }
        await holdDuoDeferred.promise;
      }
      return {
        text: JSON.stringify({
          emotion: 'happy',
          reply: 'Чико: добавь чистые пропорции и тёплые оттенки в образе.',
          followUps: ['Подберём верхний слой'],
          profileQuote: '',
        }),
      };
    },
  }));

  const srv = await startServer(app);
  try {
    await test('2. Direct Chico & Barrett requests invoke ONLY the addressed mentor on backend and never trigger the other', async () => {
      duoCalls.length = 0;
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));
      env.LM.ChatAPI.setDuoTypingDelayMs(10);

      // Chico-only
      const r1 = await env.LM.ChatAPI.sendDuo('Чико, расскажи подробнее про этот образ');
      assert.strictEqual(r1.ok, true);
      assert.deepStrictEqual(duoCalls.map((c) => c.who), ['chico'], 'Only Chico must be invoked');
      let msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.length, 2);
      assert.strictEqual(msgs[1].sender, 'chico');
      assert.strictEqual(msgs.some((m) => m.sender === 'barrett'), false);

      // Contextual follow-up stays with Chico
      duoCalls.length = 0;
      const r1b = await env.LM.ChatAPI.sendDuo('Почему?');
      assert.strictEqual(r1b.ok, true);
      assert.deepStrictEqual(duoCalls.map((c) => c.who), ['chico'], 'Short follow-up after Chico stays on Chico');

      // Barrett-only
      duoCalls.length = 0;
      const r2 = await env.LM.ChatAPI.sendDuo('Барретт, что ты думаешь?');
      assert.strictEqual(r2.ok, true);
      assert.deepStrictEqual(duoCalls.map((c) => c.who), ['barrett'], 'Only Barrett must be invoked');
      msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs[msgs.length - 1].sender, 'barrett');

      // Explicit only lock via "Отвечай только Чико"
      duoCalls.length = 0;
      const r3 = await env.LM.ChatAPI.sendDuo('Отвечай только Чико: какой верх лучше?');
      assert.strictEqual(r3.ok, true);
      assert.deepStrictEqual(duoCalls.map((c) => c.who), ['chico']);

      env.dispose();
    });

    await test('3. Both mentors deliver sequentially: 1st reply appears immediately, Telegram-style typing indicator runs for 2nd, Target 2 gets partnerReply anti-repetition context', async () => {
      duoCalls.length = 0;
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));
      env.LM.ChatAPI.setDuoTypingDelayMs(95);

      const sendPromise = env.LM.ChatAPI.sendDuo('Сначала Чико, потом Барретт: что важнее для первого впечатления?');
      await new Promise((r) => setTimeout(r, 35));

      // Backend called Chico first, then Barrett with Chico's reply inside partnerReply context
      assert.deepStrictEqual(duoCalls.map((c) => c.who), ['chico', 'barrett']);
      assert.ok(duoCalls[1].systemInstruction.includes('Partner reply already posted in THIS turn'), 'Target 2 prompt must include partnerReply context');
      assert.ok(duoCalls[1].systemInstruction.includes('чистые пропорции'), 'Target 2 must see Target 1 exact fresh reply');

      // During typing delay: 1st reply (Chico) is already rendered in feed, typing shows ONLY Barrett
      const midMsgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(midMsgs.length, 2, 'User + 1st reply appear before 2nd typing delay finishes');
      assert.strictEqual(midMsgs[1].sender, 'chico');
      assert.strictEqual(env.LM.ChatAPI.isBusy('duo'), true);

      const midHtml = env.LM.ChatViews.thread('duo');
      assert.ok(midHtml.includes('data-typing-sender="barrett"'), 'Telegram typing indicator must show 2nd speaker (Barrett)');
      assert.ok(midHtml.includes(env.LM.esc(env.LM.t('chat.typingLabel'))));

      // After typing delay completes, 2nd reply arrives and typing clears
      const settled = await sendPromise;
      assert.strictEqual(settled.ok, true);
      const finalMsgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(finalMsgs.length, 3);
      assert.strictEqual(finalMsgs[1].sender, 'chico');
      assert.strictEqual(finalMsgs[2].sender, 'barrett');
      assert.strictEqual(env.LM.ChatAPI.isBusy('duo'), false);

      env.dispose();
    });

    await test('4. Autonomous Duo interaction: contrasting speaker triggers on idle, suppressed by draft/single-lock/off, enforces anti-loop cap', async () => {
      duoCalls.length = 0;
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));
      env.LM.ChatAPI.setDuoTypingDelayMs(5);
      env.LM.ChatAPI.setDuoAutonomousTimings({ cooldownMs: 25, idleMs: 60 });

      // Joint question -> Chico replies last (Barrett then Chico)
      await env.LM.ChatAPI.sendDuo('Что думаете оба про утренний режим?');
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 3);

      // If user has draft text in composer -> autonomous turn is suppressed
      const inp = env.doc.getElementById('chat-input');
      inp.value = 'Начинаю печатать...';
      const suppressedDraft = await env.LM.ChatAPI.triggerDuoAutonomousNow();
      assert.strictEqual(suppressedDraft.skipped, true);
      assert.strictEqual(suppressedDraft.reason, 'user_has_draft');

      // Clear draft and wait past cooldown -> contrasting mentor (Barrett) chimes in autonomously
      inp.value = '';
      await new Promise((r) => setTimeout(r, 40));
      duoCalls.length = 0;
      const auto1 = await env.LM.ChatAPI.triggerDuoAutonomousNow();
      assert.strictEqual(auto1.ok, true);
      assert.strictEqual(duoCalls.length, 1);
      assert.strictEqual(duoCalls[0].who, 'barrett', 'After Chico spoke last, Barrett initiates autonomous contrast');

      const msgsAfterAuto1 = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgsAfterAuto1.length, 4);
      assert.strictEqual(msgsAfterAuto1[3].autonomous, true);
      const feedWithAuto = env.LM.ChatViews.thread('duo');
      assert.ok(feedWithAuto.includes('chat-auto-tag'));

      // Now lastMsg is autonomous (trailingAiCount = 3: barrett, chico, auto barrett) -> anti-loop cap prevents runaway spam
      await new Promise((r) => setTimeout(r, 40));
      const blockedLoop = await env.LM.ChatAPI.triggerDuoAutonomousNow();
      assert.strictEqual(blockedLoop.skipped, true);
      assert.strictEqual(blockedLoop.reason, 'anti_loop_cap');

      // Explicit single-mentor user turn -> suppressed on BOTH client and backend /api/duo/autonomous
      await env.LM.ChatAPI.sendDuo('Чико, подскажи про рубашку');
      await new Promise((r) => setTimeout(r, 40));
      const blockedSingleClient = await env.LM.ChatAPI.triggerDuoAutonomousNow();
      assert.strictEqual(blockedSingleClient.skipped, true);
      assert.strictEqual(blockedSingleClient.reason, 'explicit_single_lock');

      const srvAutoRes = await fetch(`${srv.baseUrl}/api/duo/autonomous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: 'stage47_test_client',
          lang: 'ru',
          messages: [
            { role: 'user', sender: 'user', text: 'Отвечай только Чико: какой крой?' },
            { role: 'assistant', sender: 'chico', text: 'Свободный крой.' },
          ],
        }),
      });
      const srvAutoJson = await srvAutoRes.json();
      assert.strictEqual(srvAutoJson.ok, true);
      assert.strictEqual(srvAutoJson.data.skipped, true);
      assert.strictEqual(srvAutoJson.data.reason, 'explicit_single_lock');

      // Setting freq='off' disables autonomous initiative
      env.LM.ChatStore.setDuoAutonomousConfig({ freq: 'off' });
      await env.LM.ChatAPI.sendDuo('Что думаете оба про базовый уход?');
      await new Promise((r) => setTimeout(r, 40));
      const offRes = await env.LM.ChatAPI.triggerDuoAutonomousNow();
      assert.strictEqual(offRes.skipped, true);
      assert.strictEqual(offRes.reason, 'disabled');

      // Re-enable to 'active' and verify real automatic idle timer triggers autonomous turn when user stays idle
      env.LM.ChatStore.setDuoAutonomousConfig({ freq: 'active', allowInitiative: true });
      env.LM.ChatAPI.setDuoAutonomousTimings({ cooldownMs: 10, idleMs: 45 });
      const beforeAutoCount = env.LM.ChatStore.getMessages('duo').length;
      await env.LM.ChatAPI.sendDuo('Что думаете оба про общий тон?');
      await new Promise((r) => setTimeout(r, 110));
      const afterAutoCount = env.LM.ChatStore.getMessages('duo').length;
      assert.strictEqual(afterAutoCount, beforeAutoCount + 4, 'Automatic idle timer must append autonomous follow-up');
      assert.strictEqual(env.LM.ChatStore.getMessages('duo')[afterAutoCount - 1].autonomous, true);

      env.dispose();
    });

    await test('5. Mid-generation cancellation: sending a new Duo message aborts pending HTTP fetch OR typing delay without error alert', async () => {
      duoCalls.length = 0;
      holdAbortFlag = false;
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));
      env.LM.ChatAPI.setDuoTypingDelayMs(15);

      // Case A: Hold HTTP response, send a new message mid-flight via UI/composer
      let releaseHold;
      holdDuoDeferred = { promise: new Promise((r) => { releaseHold = r; }) };

      const sendBtn = env.doc.getElementById('chat-send');
      assert.strictEqual(sendBtn.disabled, false);

      const firstPromise = env.LM.ChatAPI.sendDuo('Что думаете оба о первом вопросе?');
      await new Promise((r) => setTimeout(r, 25));
      assert.strictEqual(env.LM.ChatAPI.isBusy('duo'), true);

      // Even while busy in Duo, composer send button remains clickable to allow interruption
      const busyThreadHtml = env.LM.ChatViews.thread('duo');
      assert.ok(!busyThreadHtml.includes('id="chat-send" data-act="chat-send" aria-label="Отправить сообщение" disabled'), 'Duo send button must stay enabled while busy');

      // Now interrupt with a new message -> 1st fetch aborted, wait briefly for socket close before releasing hold
      holdDuoDeferred = null;
      const secondPromise = env.LM.ChatAPI.sendDuo('Чико, смени тему на куртку');
      await new Promise((r) => setTimeout(r, 35));
      releaseHold();

      const [r1, r2] = await Promise.all([firstPromise, secondPromise]);
      assert.strictEqual(r1.cancelled, true, 'First turn must settle as cancelled');
      assert.strictEqual(r2.ok, true, 'Second turn must complete cleanly');
      assert.strictEqual(holdAbortFlag, true, 'In-flight AbortSignal must abort');

      let msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.some((m) => m.status === 'error'), false, 'No error banner shown on user-cancelled turn');
      assert.strictEqual(msgs[msgs.length - 1].sender, 'chico');

      // Case B: Cancel during typing delay between 1st and 2nd mentor
      env.LM.ChatAPI.setDuoTypingDelayMs(200);
      const pA = env.LM.ChatAPI.sendDuo('Что думаете оба о сне и цвете?');
      await new Promise((r) => setTimeout(r, 40)); // Reply 1 (Barrett) arrived; now sleeping 200ms before Chico
      assert.strictEqual(env.LM.ChatAPI.isBusy('duo'), true);

      env.LM.ChatAPI.setDuoTypingDelayMs(10);
      const pB = env.LM.ChatAPI.sendDuo('Барретт, коротко про режим');
      const [resA, resB] = await Promise.all([pA, pB]);
      assert.strictEqual(resA.cancelled, true);
      assert.strictEqual(resB.ok, true);

      msgs = env.LM.ChatStore.getMessages('duo');
      assert.strictEqual(msgs.some((m) => m.status === 'error'), false);

      env.dispose();
    });

    await test('6. Dual clickable mentor profiles in Duo header & bubbles + jump to personal chat + return to Duo + strict solo/Duo memory isolation', async () => {
      duoCalls.length = 0;
      barrettCalls.length = 0;
      chicoCalls.length = 0;
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));
      env.LM.ChatAPI.setDuoTypingDelayMs(10);

      // Verify dual header has both clickable triggers and preserves legacy non-mentor-profile invariant
      const duoHtml = env.LM.ChatViews.thread('duo');
      assert.ok(duoHtml.includes('id="chat-duo-prof-barrett"'));
      assert.ok(duoHtml.includes('id="chat-duo-prof-chico"'));
      assert.ok(!duoHtml.includes('data-act="mentor-profile"'));
      assert.ok(!duoHtml.includes('id="chat-goto-duo"'), 'Duo screen must not show redundant Return to Duo link');

      await env.LM.ChatAPI.sendDuo('Что думаете оба про базу?');
      const feedAfterHtml = env.LM.ChatViews.thread('duo');
      assert.ok(feedAfterHtml.includes('class="chat-msg-av-btn" data-act="duo-mentor-profile" data-mentor-id="barrett"'));
      assert.ok(feedAfterHtml.includes('class="chat-msg-av-btn" data-act="duo-mentor-profile" data-mentor-id="chico"'));
      assert.ok(feedAfterHtml.includes('class="chat-sender chat-sender-btn" data-act="duo-mentor-profile" data-mentor-id="chico"'));

      // Click Chico avatar/name in header -> opens Chico full profile overlay with CTA to personal chat
      env.doc.getElementById('chat-duo-prof-chico').click();
      const overlay = env.doc.getElementById('mentor-profile-overlay');
      assert.ok(overlay, 'Mentor profile overlay must open');
      assert.strictEqual(overlay.dataset.mentorId, 'chico');
      assert.ok(overlay.innerHTML.includes('Chico'));
      const openPersonalBtn = overlay.querySelector('[data-act="open-mentor-chat"]');
      assert.ok(openPersonalBtn, 'Overlay opened from Duo must display CTA to open personal chat');
      assert.strictEqual(openPersonalBtn.dataset.mentorId, 'chico');

      // Click CTA -> closes overlay & navigates to #/chat/chico
      openPersonalBtn.click();
      assert.strictEqual(env.doc.getElementById('mentor-profile-overlay'), null, 'Profile overlay closes on jump to personal chat');
      assert.strictEqual(env.win.location.hash, '#/chat/chico');

      // Personal Chico thread shows quick "Duo Mode" return link
      const chicoGoDuo = env.doc.getElementById('chat-goto-duo');
      assert.ok(chicoGoDuo, 'Personal Chico chat shows quick return link to Duo Mode');
      assert.strictEqual(chicoGoDuo.getAttribute('href'), '#/chat/duo');

      // Send personal Chico & Barrett messages -> verify summaries remain isolated from Duo
      const soloC = await env.LM.ChatAPI.sendChico('Личный вопрос про овершот');
      const soloB = await env.LM.ChatAPI.sendBarrett('Личный вопрос про ретинол');
      assert.strictEqual(soloC.ok, true);
      assert.strictEqual(soloB.ok, true);
      assert.ok(env.LM.ChatStore.getChicoSummary().includes('olive overshirts'));
      assert.ok(env.LM.ChatStore.getBarrettSummary().includes('SPF'));
      assert.ok(!env.LM.ChatStore.getChicoSummary().includes('утренний режим'));

      // Navigate back to Duo -> verify Duo history intact and Barrett/Chico solo memories not leaked into Duo
      env.win.location.hash = '#/chat/duo';
      assert.strictEqual(env.LM.ChatStore.getMessages('duo').length, 3);
      duoCalls.length = 0;
      await env.LM.ChatAPI.sendDuo('Ещё раз оба оцените');
      const serializedDuoPayload = JSON.stringify(duoCalls[0].contents) + duoCalls[0].systemInstruction;
      assert.ok(!serializedDuoPayload.includes('Personal Barrett memory'));
      assert.ok(!serializedDuoPayload.includes('Personal Chico memory'));

      // Clicking message bubble trigger opens Barrett profile too
      const barrettMsgTrigger = env.doc.querySelector('.chat-sender-btn[data-mentor-id="barrett"]');
      assert.ok(barrettMsgTrigger);
      barrettMsgTrigger.click();
      assert.strictEqual(env.doc.getElementById('mentor-profile-overlay').dataset.mentorId, 'barrett');
      env.doc.getElementById('mentor-profile-back').click();
      assert.strictEqual(env.doc.getElementById('mentor-profile-overlay'), null);

      env.dispose();
    });

    await test('7. Duo autonomous settings sheet persists freq & initiative toggle + 100% EN/RU key parity', async () => {
      const env = createDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/duo', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 25));

      // EN/RU parity check
      const ruChatKeys = Object.keys(env.LM.Dict.ru).filter((k) => k.startsWith('chat.'));
      const enChatKeys = Object.keys(env.LM.Dict.en).filter((k) => k.startsWith('chat.'));
      assert.deepStrictEqual(ruChatKeys.filter((k) => !(k in env.LM.Dict.en)), [], 'All RU chat.* keys exist in EN');
      assert.deepStrictEqual(enChatKeys.filter((k) => !(k in env.LM.Dict.ru)), [], 'All EN chat.* keys exist in RU');

      // Open Duo thread menu -> change freq to 'active' and toggle initiative off
      const menuBtn = env.doc.querySelector('[data-act="thread-menu"][data-thread-id="duo"]');
      assert.ok(menuBtn);
      menuBtn.click();

      const activeBtn = env.doc.querySelector('[data-duo-freq="active"]');
      const initToggle = env.doc.getElementById('t-duo-init');
      assert.ok(activeBtn && initToggle, 'Duo thread menu must render autonomous freq & initiative controls');

      activeBtn.click();
      assert.strictEqual(env.LM.ChatStore.getDuoAutonomousConfig().freq, 'active');

      initToggle.click();
      assert.strictEqual(env.LM.ChatStore.getDuoAutonomousConfig().allowInitiative, false);

      // Reload ChatStore from localStorage -> settings persisted
      const envReloaded = createDomEnv({ baseUrl: srv.baseUrl, storage: env.ls, hash: '#/chat/duo', lang: 'en' });
      const reloadedCfg = envReloaded.LM.ChatStore.getDuoAutonomousConfig();
      assert.strictEqual(reloadedCfg.freq, 'active');
      assert.strictEqual(reloadedCfg.allowInitiative, false);

      envReloaded.dispose();
      env.dispose();
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.7 summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Stage 4.7 fatal error:', err);
  process.exit(1);
});
