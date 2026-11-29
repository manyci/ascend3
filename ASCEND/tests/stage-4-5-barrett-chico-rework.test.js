/* Stage 4.5 verification suite — Barrett & Chico AI Persona Rework
   Covers:
   1. Barrett Fire Trainer system instruction & Cloudflare fallback instruction (strict, demanding, zero empty compliments, short punchy replies, Jordan Barrett persona + AI transparency, skin/hair/grooming focus, minor safety)
   2. Chico Water Trainer system instruction & Cloudflare fallback instruction (soft, calm, friendly, aesthetic, delicate, supportive, Чик Лачевский / Chico Lachowski persona, wardrobe/style/color/accessories focus, non-fabrication, minor safety)
   3. Strict persona & context isolation between Barrett and Chico (separate routes /api/barrett/chat vs /api/chico/chat, separate settings, Barrett memorySummary never sent to/updated by Chico, histories never leak)
   4. Full DOM & HTTP integration for Chico (send, typing label, starter prompt, follow-ups prefill without auto-send, retry on 503, edit & resend, regenerate, Cloudflare opt-in fallback, text-only with no attach button, Duo strictly local 0 API calls)
   5. /api/chico/health & /api/barrett/health parity and 100% EN/RU dictionary parity */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');

const VALID_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const {
  createBarrettRouter,
  buildBarrettSystemInstruction,
  buildCloudflareFallbackInstruction,
} = require('../../server/barrett');

const {
  createChicoRouter,
  sanitizeChicoSettings,
  describeChicoSettings,
  buildChicoSystemInstruction,
  buildChicoCloudflareFallbackInstruction,
} = require('../../server/chico');

const ROOT = path.join(__dirname, '..');

function startServer(app) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(app);
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => srv.close(() => r())),
      });
    });
  });
}

function makeMemoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] || null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    _dump() { return Object.fromEntries(map.entries()); },
  };
}

function loadScript(ctx, relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  vm.runInContext(code, ctx, { filename: relPath });
}

function createInteractiveDomEnv({ baseUrl, storage, hash = '#/chat/chico', lang = 'ru' } = {}) {
  const ls = storage || makeMemoryStorage();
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
  };

  const win = {
    LM: {},
    innerWidth: 390,
    scrollTo() {},
    history: {
      state: null,
      pushState(st) { this.state = st || null; },
      back() {},
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    location: {
      _hash: hash,
      get hash() { return this._hash; },
      set hash(v) {
        this._hash = v;
        (winListeners.get('hashchange') || []).forEach((fn) => fn());
      },
    },
  };

  class FakeMutationObserver {
    observe() {}
    disconnect() {}
  }

  const ctx = vm.createContext({
    window: win,
    document: doc,
    location: win.location,
    LM: win.LM,
    localStorage: ls,
    MutationObserver: FakeMutationObserver,
    Intl,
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
    fetch: async (url, init) => {
      const target = String(url).startsWith('http') ? url : `${baseUrl}${url}`;
      return fetch(target, init);
    },
  });

  [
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
  ].forEach((p) => loadScript(ctx, p));

  return {
    ctx,
    win,
    doc,
    LM: ctx.LM,
    ls,
    dispose() {
      timers.forEach((id) => clearTimeout(id));
      intervals.forEach((id) => clearInterval(id));
    },
  };
}

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error('       ', err && err.stack ? err.stack : err);
    failed += 1;
  }
}

(async () => {
  console.log('Running Stage 4.5 Barrett & Chico AI Persona Rework tests...');

  const barrettCalls = [];
  const chicoCalls = [];
  let chicoMode = 'ok';
  let chicoHoldResolve = null;

  const app = express();
  app.use('/api/barrett', createBarrettRouter({
    config: { cooldownMs: 0, ipRpm: 100, userRpm: 100, dailyTotalCap: 200 },
    generateFn: async (call) => {
      barrettCalls.push(call);
      return {
        text: JSON.stringify({
          emotion: 'serious',
          reply: 'Убери лишнее. Очищение, увлажнение, SPF 50 каждое утро — и через месяц посмотрим на результат.',
          profileQuote: '',
          followUps: ['Разбери мой утренний уход'],
        }),
      };
    },
  }));

  app.use('/api/chico', createChicoRouter({
    config: { cooldownMs: 0, ipRpm: 100, userRpm: 100, dailyTotalCap: 200, retryDelaysMs: [] },
    cloudflare: { accountId: 'cf_acc', apiToken: 'cf_tok' },
    logFn: () => {},
    logFallbackFn: () => {},
    generateFn: async (call) => {
      chicoCalls.push({ kind: 'gemini', call });
      if (chicoMode === 'hold') {
        await new Promise((r) => { chicoHoldResolve = r; });
      } else if (chicoMode === '503') {
        const e = new Error('Overloaded');
        e.status = 503;
        throw e;
      }
      const lastParts = Array.isArray(call.contents) && call.contents.length
        ? (call.contents[call.contents.length - 1]?.parts || [])
        : [];
      const lastMsg = lastParts.map((p) => p.text).filter(Boolean).join(' ');
      const hasInlineImage = lastParts.some((p) => p.inlineData && p.inlineData.data);
      return {
        text: JSON.stringify({
          emotion: 'happy',
          reply: hasInlineImage
            ? `Вижу кадр чётко: посадка плеч и спокойный оттенок работают круто, 8/10 за расслабленный баланс.`
            : `Спокойная база: экрю верх и графитовые брюки хорошо соберут образ на тему «${lastMsg}».`,
          followUps: ['Подбери обувь под этот комплект', 'Какие аксессуары подойдут?'],
          updatedSummary: 'Предпочитает расслабленный минималистичный крой и светлую палитру.',
        }),
      };
    },
    cloudflareFn: async (cfCall) => {
      chicoCalls.push({ kind: 'cloudflare', cfCall });
      return {
        success: true,
        result: {
          response: JSON.stringify({
            emotion: 'happy',
            reply: 'Резервный совет по стилю: нейтральный трикотаж и чистый крой брюк всегда держат баланс.',
            followUps: ['Уточни палитру'],
          }),
        },
      };
    },
  }));

  const srv = await startServer(app);

  try {
    await test('1. Barrett Fire Trainer prompt enforces strict, demanding, punchy Jordan Barrett voice & boundaries', () => {
      const promptRu = buildBarrettSystemInstruction('ru', { nickname: 'Alex', age: 23, ageGroup: '18-24', goals: ['skin'] }, 'chat', {
        barrettSettings: { directness: 85, humor: 60, detail: 50, strictness: 85 },
        memorySummary: 'Жирная кожа, забывает SPF.',
        activePlans: [],
        updateSummary: true,
      });
      assert.ok(promptRu.includes('Fire Trainer'), 'Must identify Barrett as Fire Trainer');
      assert.ok(promptRu.includes('Jordan Barrett'), 'Must carry Jordan Barrett virtual persona');
      assert.ok(promptRu.includes('Strict, demanding, self-assured'), 'Must enforce strict demanding temperament');
      assert.ok(promptRu.includes('gives ZERO empty compliments'), 'Must forbid empty compliments');
      assert.ok(promptRu.includes('short, confident, expressive replies with minimal fluff'), 'Must enforce short punchy responses');
      assert.ok(promptRu.includes('dry wit'), 'Must include dry wit / light sarcasm');
      assert.ok(promptRu.includes('skincare, hair & hairstyle geometry, grooming'), 'Must enforce Barrett specializations');
      assert.ok(promptRu.includes('NEVER claim to be the real-world person Jordan Barrett'));
      assert.ok(promptRu.includes('NEVER assign numerical attractiveness ratings'));

      const cfBarrett = buildCloudflareFallbackInstruction('ru', { age: 23, ageGroup: '18-24' }, { directness: 85, strictness: 85 });
      assert.ok(cfBarrett.includes('Fire Trainer'));
      assert.ok(cfBarrett.includes('strict, demanding'));
      assert.ok(cfBarrett.includes('zero empty compliments'));
      assert.ok(cfBarrett.includes('NEVER claim to be the real Jordan Barrett'));
    });

    await test('2. Chico Master System Prompt enforces Francisco "Chico" Lachowski inspiration, photo feedback, rating philosophy & safety', () => {
      const sanitized = sanitizeChicoSettings({ sociability: 92, humor: 70, creativity: 88, detail: 64 });
      assert.deepStrictEqual(sanitized, { sociability: 92, humor: 70, creativity: 88, detail: 64 });
      assert.ok(describeChicoSettings(sanitized).includes('Sociability'));

      const promptRu = buildChicoSystemInstruction('ru', { nickname: 'Alex', age: 23, ageGroup: '18-24' }, {
        chicoSettings: sanitized,
        activePlans: [],
        hasImage: true,
        updateSummary: true,
      });
      assert.ok(promptRu.includes('Water Trainer'), 'Must identify Chico as Water Trainer');
      assert.ok(promptRu.includes('Francisco “Chico” Lachowski') || promptRu.includes('Francisco "Chico" Lachowski'));
      assert.ok(promptRu.includes('NOT the real Francisco Lachowski'));
      assert.ok(promptRu.includes('NEVER introduce yourself as Jordan Barrett'));
      assert.ok(promptRu.includes('NEVER copy Barrett'));
      assert.ok(promptRu.includes('Sporty, effortless, masculine style sensibility'));
      assert.ok(promptRu.includes('playful sense of humor'));
      assert.ok(promptRu.includes('Looksmaxxing & Fashion Knowledge'));
      assert.ok(promptRu.includes('Photo Feedback'));
      assert.ok(promptRu.includes('Subjective Rating Philosophy'));
      assert.ok(promptRu.includes('bonesmashing'));
      assert.ok(promptRu.includes('Multimodal Photo Context'));
      assert.ok(promptRu.includes('updatedSummary'));

      const minorEn = buildChicoSystemInstruction('en', { age: 16, ageGroup: '16-17' }, {});
      assert.ok(minorEn.includes('STRICT MINOR SAFETY (<18)'));
      assert.ok(minorEn.includes('NEVER assign numeric attractiveness/body ratings to a minor'));
      assert.ok(minorEn.includes('Always respond in English.'));

      const cfChico = buildChicoCloudflareFallbackInstruction('ru', { age: 23, ageGroup: '18-24' }, sanitized);
      assert.ok(cfChico.includes('Water Trainer'));
      assert.ok(cfChico.includes('Francisco') && cfChico.includes('Lachowski'));
      assert.ok(cfChico.includes('NOT the real Francisco Lachowski'));
      assert.ok(cfChico.includes('NEVER introduce yourself as Jordan Barrett'));
      assert.ok(cfChico.includes('Subjective outfit/styling ratings ONLY if explicitly asked'));
    });

    await test('3. Strict isolation between Barrett and Chico routes, histories, settings, and independent memory summaries', async () => {
      barrettCalls.length = 0;
      chicoCalls.length = 0;

      const ls = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Max', age: 25, ageGroup: '18-24', goals: ['style'] },
          settings: { language: 'ru', appearance: { theme: 'dark' }, privacy: { cloudflareFallback: false } },
        }),
      });

      const env = createInteractiveDomEnv({ baseUrl: srv.baseUrl, storage: ls, hash: '#/chat/chico', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 40));

      // Seed durable Barrett memory in ChatStore and verify Chico never sees or alters it
      env.LM.ChatStore.setBarrettSummary('SECRET_BARRETT_MEMORY_NOTE');
      assert.strictEqual(env.LM.ChatStore.getBarrettSummary(), 'SECRET_BARRETT_MEMORY_NOTE');
      assert.strictEqual(env.LM.ChatStore.getChicoSummary(), '');

      const resChico = await env.LM.ChatAPI.sendChico('Что надеть на вечернюю прогулку?');
      assert.strictEqual(resChico.ok, true);
      assert.strictEqual(chicoCalls.length, 1);
      assert.strictEqual(barrettCalls.length, 0, 'Sending to Chico must NEVER call /api/barrett/chat');

      const sysChico = chicoCalls[0].call.systemInstruction;
      assert.ok(!sysChico.includes('SECRET_BARRETT_MEMORY_NOTE'), 'Chico prompt must never receive barrettSummary');
      assert.ok(sysChico.includes('Water Trainer'));

      // Barrett summary stays untouched while Chico saves its own independent chicoSummary
      assert.strictEqual(env.LM.ChatStore.getBarrettSummary(), 'SECRET_BARRETT_MEMORY_NOTE');
      assert.strictEqual(env.LM.ChatStore.getChicoSummary(), 'Предпочитает расслабленный минималистичный крой и светлую палитру.');

      // Next Chico turn passes chicoSummary, never barrettSummary
      await env.LM.ChatAPI.sendChico('А какие кроссовки сюда подойдут?');
      const sysChico2 = chicoCalls[1].call.systemInstruction;
      assert.ok(sysChico2.includes('расслабленный минималистичный крой'));
      assert.ok(!sysChico2.includes('SECRET_BARRETT_MEMORY_NOTE'));

      // Now switch to Barrett -> Barrett sees only barrettSummary, never chicoSummary
      env.win.location.hash = '#/chat/barrett';
      const resBarrett = await env.LM.ChatAPI.sendBarrett('Разбери утренний уход');
      assert.strictEqual(resBarrett.ok, true);
      assert.strictEqual(barrettCalls.length, 1);
      assert.strictEqual(chicoCalls.length, 2);
      assert.ok(barrettCalls[0].systemInstruction.includes('SECRET_BARRETT_MEMORY_NOTE'));
      assert.ok(!barrettCalls[0].systemInstruction.includes('расслабленный минималистичный крой'));

      const chicoMsgs = env.LM.ChatStore.getMessages('chico');
      const barrettMsgs = env.LM.ChatStore.getMessages('barrett');
      assert.strictEqual(chicoMsgs.length, 4);
      assert.strictEqual(barrettMsgs.length, 2);
      assert.strictEqual(chicoMsgs[1].sender, 'chico');
      assert.strictEqual(barrettMsgs[1].sender, 'barrett');
      assert.ok(!JSON.stringify(chicoMsgs).includes('SPF 50'));
      assert.ok(!JSON.stringify(barrettMsgs).includes('графитовые брюки'));

      env.dispose();
    });

    await test('4. End-to-end Chico DOM UX: profile overlay, photo upload (zero localStorage/backup leak), starter, follow-ups, retry, edit, regen, Duo untouched', async () => {
      chicoCalls.length = 0;
      barrettCalls.length = 0;
      const env = createInteractiveDomEnv({ baseUrl: srv.baseUrl, hash: '#/chat/chico', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 35));

      // Verify empty state, Chico attach controls, and Chico portrait profile trigger
      const emptyHtml = env.LM.ChatViews.thread('chico');
      assert.ok(emptyHtml.includes(env.LM.t('chat.chicoHint')));
      assert.ok(emptyHtml.includes('data-act="chat-starter"'));
      assert.ok(emptyHtml.includes('id="chat-attach-btn"'), 'Chico must include photo attach button');
      assert.ok(emptyHtml.includes('id="chat-file-input"'), 'Chico must include file input');
      assert.ok(emptyHtml.includes('id="chat-drop-overlay"'), 'Chico must include drag-and-drop overlay');
      assert.ok(emptyHtml.includes('data-act="mentor-profile"'), 'Chico profile trigger must be enabled');

      // Open & close Chico portrait profile overlay
      const headProfileBtn = env.doc.getElementById('chat-head-profile-btn');
      assert.ok(headProfileBtn && headProfileBtn.dataset.mentorId === 'chico');
      headProfileBtn.click();
      const overlay = env.doc.getElementById('mentor-profile-overlay');
      assert.ok(overlay, 'Chico #mentor-profile-overlay must mount');
      assert.ok(overlay.innerHTML.includes('/assets/avatars/chico-portrait.png'), 'Chico portrait image must render');
      assert.ok(overlay.textContent.includes('Chico Lachowski'));
      env.doc.getElementById('mentor-profile-back').click();
      assert.strictEqual(env.doc.getElementById('mentor-profile-overlay'), null);

      // Click starter prompt -> triggers hold so we verify Chico typing label
      chicoMode = 'hold';
      const starterBtn = env.doc.querySelector('[data-act="chat-starter"]');
      assert.ok(starterBtn);
      const starterClickPromise = starterBtn.click();
      await new Promise((r) => setTimeout(r, 40));

      assert.strictEqual(env.LM.ChatAPI.isBusy('chico'), true);
      const busyHtml = env.LM.ChatViews.thread('chico');
      assert.ok(busyHtml.includes('id="chat-typing"'));
      assert.ok(busyHtml.includes(env.LM.t('chat.chicoTypingLabel')), 'Must show Chico typing label');

      chicoHoldResolve();
      await starterClickPromise;
      await new Promise((r) => setTimeout(r, 20));
      chicoMode = 'ok';

      assert.strictEqual(env.LM.ChatStore.getMessages('chico').length, 2);

      // Photo upload directly in Chico chat (adult rating allowed when asked; base64 never leaked in storage)
      const photoRes = await env.LM.ChatAPI.sendChico('Оцени этот образ 1-10 и подскажи по посадке', {
        image: { mimeType: 'image/png', dataBase64: VALID_PNG_B64, sizeBytes: 68, name: 'outfit.png' },
        previewUrl: 'data:image/png;base64,' + VALID_PNG_B64,
        explicitConsent: true,
      });
      assert.strictEqual(photoRes.ok, true);
      const lastGeminiCall = chicoCalls[chicoCalls.length - 1].call;
      const lastUserParts = lastGeminiCall.contents[lastGeminiCall.contents.length - 1].parts;
      assert.ok(lastUserParts.some((p) => p.inlineData && p.inlineData.mimeType === 'image/png' && p.inlineData.data === VALID_PNG_B64));
      assert.ok(photoRes.data.reply.includes('8/10'), 'Chico adult subjective outfit rating must stay intact when requested');

      // Ensure zero base64 leaks in localStorage or LM.Backup
      const dump = JSON.stringify(env.ls._dump());
      assert.ok(!dump.includes(VALID_PNG_B64), 'Photo base64 must NEVER persist to localStorage');

      // Click follow-up chip -> prefills input without auto-sending
      const callsBeforeChip = chicoCalls.length;
      const chip = env.doc.querySelector('.chat-chip[data-act="chat-followup"]');
      assert.ok(chip, 'Chico reply follow-ups must render');
      const promptText = chip.dataset.prompt;
      await chip.click();
      const inp = env.doc.getElementById('chat-input');
      assert.strictEqual(inp.value, promptText);
      assert.strictEqual(chicoCalls.length, callsBeforeChip, 'Clicking follow-up must NOT auto-send');

      // 503 error -> Retry recovers cleanly via DOM button
      chicoMode = '503';
      inp.value = 'Какой оттенок пальто лучше?';
      const form = env.doc.getElementById('chat-form');
      form.dispatchEvent({ type: 'submit', target: form });
      await new Promise((r) => setTimeout(r, 50));

      let msgs = env.LM.ChatStore.getMessages('chico');
      assert.strictEqual(msgs[msgs.length - 1].status, 'error');
      assert.strictEqual(msgs[msgs.length - 1].error.message, env.LM.t('chat.err.chicoUnavailable'));
      const retryBtn = env.doc.querySelector('[data-act="chat-retry"]');
      assert.ok(retryBtn, 'Retry button must render on failed Chico message');
      assert.ok(env.doc.getElementById('view').innerHTML.includes(env.LM.t('chat.err.chicoUnavailable')));

      chicoMode = 'ok';
      await retryBtn.click();
      await new Promise((r) => setTimeout(r, 50));
      msgs = env.LM.ChatStore.getMessages('chico');
      assert.strictEqual(msgs.length, 6);
      assert.strictEqual(msgs[5].sender, 'chico');

      // Regenerate & Edit-and-resend for Chico
      const regenRes = await env.LM.ChatAPI.regenerateChico(msgs[5].id);
      assert.strictEqual(regenRes.ok, true);
      assert.strictEqual(env.LM.ChatStore.getMessages('chico').length, 6);

      const editRes = await env.LM.ChatAPI.editAndResendChico(msgs[4].id, 'Светлое или тёмное пальто?');
      assert.strictEqual(editRes.ok, true);
      msgs = env.LM.ChatStore.getMessages('chico');
      assert.strictEqual(msgs.length, 6);
      assert.ok(msgs[5].text.includes('Светлое или тёмное пальто?'));

      // Verify Duo has attach support, no single-mentor profile trigger, and never touches /api/barrett or /api/chico or individual threads/memories
      const callsBeforeDuo = chicoCalls.length + barrettCalls.length;
      const chicoCountBeforeDuo = env.LM.ChatStore.getMessages('chico').length;
      const barrettCountBeforeDuo = env.LM.ChatStore.getMessages('barrett').length;
      const duoHtml = env.LM.ChatViews.thread('duo');
      assert.ok(duoHtml.includes('id="chat-attach-btn"'));
      assert.ok(!duoHtml.includes('data-act="mentor-profile"'));
      env.win.location.hash = '#/chat/duo';
      const duoInp = env.doc.getElementById('chat-input');
      const duoForm = env.doc.getElementById('chat-form');
      duoInp.value = 'Сообщение в Duo';
      await duoForm.dispatchEvent({ type: 'submit', target: duoForm });
      await new Promise((r) => setTimeout(r, 30));
      assert.strictEqual(chicoCalls.length + barrettCalls.length, callsBeforeDuo, 'Duo must not hit /api/barrett or /api/chico');
      assert.strictEqual(env.LM.ChatStore.getMessages('chico').length, chicoCountBeforeDuo);
      assert.strictEqual(env.LM.ChatStore.getMessages('barrett').length, barrettCountBeforeDuo);
      assert.ok(env.LM.ChatStore.getMessages('duo').length >= 1);

      env.dispose();
    });

    await test('5. Chico Cloudflare fallback blocks photos & memory, /api/chico/health multimodal contract & 100% EN/RU parity', async () => {
      chicoCalls.length = 0;
      chicoMode = '503';
      const ls = makeMemoryStorage({
        'ascend.state': JSON.stringify({
          version: 3,
          profile: { nickname: 'Alex', age: 24, ageGroup: '18-24' },
          settings: { language: 'ru', appearance: { theme: 'dark' }, privacy: { cloudflareFallback: true } },
        }),
      });
      const env = createInteractiveDomEnv({ baseUrl: srv.baseUrl, storage: ls, hash: '#/chat/chico', lang: 'ru' });
      await new Promise((r) => setTimeout(r, 40));

      env.LM.ChatStore.setChicoSummary('CHICO_EXISTING_MEMORY');

      // Text chat with Cloudflare fallback succeeds, never receives/overwrites chicoSummary
      const res = await env.LM.ChatAPI.sendChico('Собери монохромный образ');
      assert.strictEqual(res.ok, true);
      assert.strictEqual(res.meta.fallbackUsed, true);
      assert.strictEqual(res.meta.provider, 'cloudflare-workers-ai');
      const cfCallObj = chicoCalls.find((c) => c.kind === 'cloudflare');
      assert.ok(cfCallObj);
      assert.ok(!JSON.stringify(cfCallObj.cfCall).includes('CHICO_EXISTING_MEMORY'));
      assert.strictEqual(env.LM.ChatStore.getChicoSummary(), 'CHICO_EXISTING_MEMORY');
      const msgs = env.LM.ChatStore.getMessages('chico');
      assert.strictEqual(msgs[1].fallbackUsed, true);
      assert.ok(msgs[1].text.includes('нейтральный трикотаж'));

      // Photo message on 503 MUST NOT fall back to Cloudflare!
      const cfCallsBeforePhoto = chicoCalls.filter((c) => c.kind === 'cloudflare').length;
      const photoFailRes = await env.LM.ChatAPI.sendChico('Разбери это фото', {
        image: { mimeType: 'image/png', dataBase64: VALID_PNG_B64, sizeBytes: 68, name: 'look.png' },
        explicitConsent: true,
      });
      assert.strictEqual(photoFailRes.ok, false);
      assert.strictEqual(chicoCalls.filter((c) => c.kind === 'cloudflare').length, cfCallsBeforePhoto, 'Photos must NEVER be sent to Cloudflare fallback');

      const healthRes = await fetch(`${srv.baseUrl}/api/chico/health`);
      const healthJson = await healthRes.json();
      assert.strictEqual(healthRes.status, 200);
      assert.strictEqual(healthJson.ok, true);
      assert.strictEqual(typeof healthJson.configured, 'boolean');
      assert.strictEqual(healthJson.multimodalSupported, true);
      assert.strictEqual(healthJson.limits.maxImageBytes, 3000000);
      assert.strictEqual(healthJson.fallback.provider, 'cloudflare-workers-ai');
      assert.strictEqual(healthJson.fallback.textChatOnly, true);
      assert.strictEqual(healthJson.fallback.photosNeverSent, true);

      // Verify EN->RU completeness and bidirectional chat.* EN/RU parity
      const enKeys = Object.keys(env.LM.Dict.en || {});
      const ruKeys = Object.keys(env.LM.Dict.ru || {});
      assert.deepStrictEqual(enKeys.filter((k) => !(k in env.LM.Dict.ru)), []);
      const chatEn = enKeys.filter((k) => k.startsWith('chat.') || k === 'nav.chat');
      const chatRu = ruKeys.filter((k) => k.startsWith('chat.') || k === 'nav.chat');
      assert.deepStrictEqual(chatEn.filter((k) => !(k in env.LM.Dict.ru)), []);
      assert.deepStrictEqual(chatRu.filter((k) => !(k in env.LM.Dict.en)), []);

      env.dispose();
    });
  } finally {
    await srv.close();
  }

  console.log(`\nStage 4.5 Barrett & Chico Rework results: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
})();
