/* ASCEND — app bootstrap: router, action handlers, settings sheets, photos, reminders. */
(function () {
  LM.VERSION = '0.4.6-redesign';
  const E = LM.esc, I = LM.icon, V = LM.Views, T = LM.t;
  const view = () => document.getElementById('view');
  const playSVG = '<svg class="i fill" viewBox="0 0 24 24" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
  const pauseSVG = '<svg class="i fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';

  const NAV = [
    { id: 'home', key: 'nav.home', icon: 'home' },
    { id: 'guides', key: 'nav.guides', icon: 'guides' },
    { id: 'chat', key: 'nav.chat', icon: 'chat' },
    { id: 'progress', key: 'nav.progress', icon: 'progress' },
    { id: 'profile', key: 'nav.profile', icon: 'profile' }
  ];

  const photoTagLabel = l => l === 'BEFORE'
    ? T('sheet.photoTagBefore')
    : l === 'AFTER'
      ? T('sheet.photoTagAfter')
      : l === 'PROGRESS'
        ? T('sheet.photoTagProg')
        : l;

  function syncLangChrome() {
    document.title = T('brand.docTitle');
    const navEl = document.getElementById('nav');
    if (navEl) navEl.setAttribute('aria-label', T('nav.main'));
  }

  /* ───────── interactive practice timer & session lifecycle ───────── */
  let prTickId = null;

  function stopPracticeTick() {
    if (prTickId) { clearInterval(prTickId); prTickId = null; }
  }

  function syncRunningRemaining(st) {
    if (!st || st.done || st.paused || st.total <= 0 || !st.targetEnd) return;
    st.remaining = Math.max(0, Math.ceil((st.targetEnd - Date.now()) / 1000));
  }

  function syncElapsed(st) {
    if (!st || st.paused || st.done || !st.stepStartAt) return;
    const now = Date.now();
    st._elapsedMs = (st._elapsedMs != null ? st._elapsedMs : (st.elapsed || 0) * 1000) + Math.max(0, now - st.stepStartAt);
    st.elapsed = Math.floor(st._elapsedMs / 1000);
    st.stepStartAt = now;
  }

  function pausePracticeState(st) {
    if (!st || st.done || st.paused) return;
    syncRunningRemaining(st);
    syncElapsed(st);
    st.paused = true;
    st.targetEnd = 0;
    st.stepStartAt = 0;
  }

  function resumePracticeState(st) {
    if (!st || st.done || !st.paused) return;
    st.paused = false;
    if (st.total > 0) st.targetEnd = Date.now() + Math.max(0, st.remaining) * 1000;
    st.stepStartAt = Date.now();
  }

  function saveResumeSnapshot() {
    const st = V.st.pr;
    if (!st || st.done) return;
    syncRunningRemaining(st);
    syncElapsed(st);
    LM.PracticeStore.saveResume({
      id: st.id,
      step: st.step,
      remaining: st.remaining,
      elapsed: st.elapsed,
      view: st.view,
      repSet: st.repSet || 1,
      repCount: st.repCount || 0
    });
  }

  function initPractice(id, opts) {
    opts = opts || {};
    const pr = LM.guidePractice(id);
    if (!pr) { V.st.pr = null; return; }
    const resume = opts.fresh ? null : LM.PracticeStore.resumeFor(id);
    if (opts.fresh) LM.PracticeStore.clearResume();
    const stepIdx = resume ? Math.max(0, Math.min(resume.step || 0, pr.steps.length - 1)) : 0;
    const step = pr.steps[stepIdx];
    const isTimed = step.kind !== 'reps' && step.sec > 0;
    const rem = isTimed
      ? (resume && typeof resume.remaining === 'number' ? Math.max(0, Math.min(resume.remaining, step.sec)) : step.sec)
      : 0;
    const initView = (LM.DemoEngine && LM.DemoEngine.resolveView)
      ? LM.DemoEngine.resolveView(step, resume && resume.view)
      : ((step.rig && step.rig.views && step.rig.views[0]) || 'front');
    const initElapsed = resume ? (resume.elapsed || 0) : 0;
    V.st.pr = {
      id: id,
      step: stepIdx,
      total: isTimed ? step.sec : 0,
      remaining: rem,
      paused: false,
      done: false,
      elapsed: initElapsed,
      _elapsedMs: initElapsed * 1000,
      targetEnd: isTimed ? Date.now() + rem * 1000 : 0,
      stepStartAt: Date.now(),
      view: initView,
      phase: 'all',
      animKey: 0,
      repSet: resume && resume.repSet ? Math.max(1, Math.min(resume.repSet, step.sets || 1)) : 1,
      repCount: resume && typeof resume.repCount === 'number' ? Math.max(0, resume.repCount) : 0
    };
  }

  function ensurePractice(id) {
    if (!V.st.pr || V.st.pr.id !== id) initPractice(id, { fresh: false });
  }

  function updatePracticeDOM() {
    const st = V.st.pr;
    if (route.path !== 'practice' || !st || st.done || st.paused || st.total <= 0) return;
    const rem = Math.max(0, Math.ceil((st.targetEnd - Date.now()) / 1000));
    st.remaining = rem;
    const timeEl = document.getElementById('pr-time');
    const barEl = document.getElementById('pr-bar');
    const ringEl = document.getElementById('pr-ring');
    const statusEl = document.getElementById('pr-status');
    const boxEl = document.querySelector('.pr-timer-box');
    const frac = st.total > 0 ? Math.max(0, Math.min(1, (st.total - rem) / st.total)) : 1;
    if (timeEl) timeEl.textContent = V.fmtClock(rem);
    if (barEl) barEl.style.width = Math.round(frac * 100) + '%';
    if (ringEl) ringEl.style.strokeDashoffset = (213.63 * (1 - frac)).toFixed(2);
    if (rem === 0) {
      if (boxEl) boxEl.classList.add('ready');
      if (statusEl) statusEl.textContent = T('practice.statusReady');
    }
  }

  function syncPracticeTick() {
    stopPracticeTick();
    const st = V.st.pr;
    if (route.path === 'practice' && st && !st.done && !st.paused && st.total > 0) {
      prTickId = setInterval(updatePracticeDOM, 250);
    }
  }

  function loadPracticeStep(idx) {
    const st = V.st.pr; if (!st) return;
    const pr = LM.guidePractice(st.id); if (!pr) return;
    syncElapsed(st);
    const nextIdx = Math.max(0, Math.min(idx, pr.steps.length - 1));
    const step = pr.steps[nextIdx];
    const isTimed = step.kind !== 'reps' && step.sec > 0;
    st.step = nextIdx;
    st.total = isTimed ? step.sec : 0;
    st.remaining = isTimed ? step.sec : 0;
    st.paused = false;
    st.done = false;
    st.targetEnd = isTimed ? Date.now() + step.sec * 1000 : 0;
    st.stepStartAt = Date.now();
    st.phase = 'all';
    st.view = (LM.DemoEngine && LM.DemoEngine.resolveView)
      ? LM.DemoEngine.resolveView(step, st.view)
      : ((step.rig && step.rig.views && step.rig.views[0]) || 'front');
    st.repSet = 1;
    st.repCount = 0;
    st.animKey = (st.animKey || 0) + 1;
    LM.PracticeStore.saveResume({
      id: st.id,
      step: st.step,
      remaining: st.remaining,
      elapsed: st.elapsed,
      view: st.view,
      repSet: 1,
      repCount: 0
    });
    rerender();
  }

  function togglePracticePause() {
    const st = V.st.pr;
    if (!st || st.done) return;
    const pr = LM.guidePractice(st.id);
    const step = pr && pr.steps[st.step];
    const hasRichDemo = !!(step && step.rig && LM.DemoEngine && LM.DemoEngine.hasRich(step.rig.id));
    const hasCanvasDemo = !!(step && LM.NeckCurlDemo && LM.NeckCurlDemo.hasCanvasDemo(step));
    if (st.total <= 0 && !hasRichDemo && !hasCanvasDemo) return;
    if (st.paused) {
      resumePracticeState(st);
    } else {
      pausePracticeState(st);
      saveResumeSnapshot();
    }
    if (hasCanvasDemo && LM.NeckCurlDemo && LM.NeckCurlDemo.setPaused) {
      LM.NeckCurlDemo.setPaused(st.paused);
    }
    const stage = document.querySelector('.pr-stage-card .demo-stage');
    if (stage) stage.classList.toggle('paused', st.paused);
    const btn = document.getElementById('pr-toggle');
    if (btn) btn.innerHTML = st.paused ? playSVG + ' ' + E(T('practice.resume')) : pauseSVG + ' ' + E(T('practice.pause'));
    const demoBtn = document.getElementById('pr-demo-pause');
    if (demoBtn) {
      demoBtn.innerHTML = st.paused ? playSVG : pauseSVG;
      demoBtn.setAttribute('aria-label', st.paused ? T('practice.resume') : T('practice.pause'));
    }
    const stateLbl = document.querySelector('.demo-state-lbl');
    if (stateLbl) {
      const hasPhase = st.phase !== 'all' && st.phase !== undefined;
      const phaseTitle = hasPhase
        ? T('demo.phaseInspect', { n: Number(st.phase) + 1 }) + (step && step.phases && step.phases[Number(st.phase)] ? ' · ' + step.phases[Number(st.phase)] : '')
        : '';
      stateLbl.textContent = hasPhase
        ? (st.paused ? phaseTitle + ' · ' + T('practice.statusPaused') : phaseTitle)
        : (st.paused ? T('practice.statusPaused') : T('demo.liveTechnique'));
    }
    const statusEl = document.getElementById('pr-status');
    if (statusEl && st.total > 0) {
      statusEl.textContent = st.remaining <= 0
        ? T('practice.statusReady')
        : st.paused
          ? T('practice.statusPaused')
          : T('practice.statusActive');
    }
    syncPracticeTick();
  }

  function finishPractice() {
    const st = V.st.pr; if (!st) return;
    stopPracticeTick();
    syncElapsed(st);
    st.done = true;
    st.paused = true;
    LM.PracticeStore.recordComplete(st.id, st.elapsed);
    rerender();
  }

  function exitPractice() {
    const st = V.st.pr;
    stopPracticeTick();
    if (st && !st.done) saveResumeSnapshot();
    location.hash = st ? '#/guide/' + st.id : '#/guides';
  }

  /* ───────── router ───────── */
  let route = { path: 'home', arg: null, params: {}, key: '' };

  function parseHash() {
    const raw = (location.hash || '#/home').replace(/^#\/?/, '');
    const qi = raw.indexOf('?');
    const pathPart = qi >= 0 ? raw.slice(0, qi) : raw;
    const params = {};
    if (qi >= 0) raw.slice(qi + 1).split('&').forEach(kv => { const p = kv.split('='); if (p[0]) params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    const parts = pathPart.split('/');
    return { path: parts[0] || 'home', arg: parts[1] || null, params: params };
  }

  function renderNav(active) {
    const chatUnread = LM.ChatStore ? LM.ChatStore.totalUnread() : 0;
    document.getElementById('nav').innerHTML = NAV.map(n => {
      const solid = n.id === active && (n.id === 'home' || n.id === 'guides' || n.id === 'chat');
      const badge = (n.id === 'chat' && chatUnread > 0)
        ? '<span class="nav-dot" aria-label="' + E(T('chat.unreadAria', { n: chatUnread })) + '"></span>'
        : '';
      return '<a href="#/' + n.id + '" class="' + (n.id === active ? 'on' : '') + '"' + (n.id === active ? ' aria-current="page"' : '') + '>' + I(n.icon, { fill: solid }) + badge + '<span>' + E(T(n.key)) + '</span></a>';
    }).join('');
  }

  function paint(opts) {
    opts = opts || {};
    syncLangChrome();
    const el = view(), top = el.scrollTop;
    const isThread = route.path === 'chat' && !!(route.arg && LM.ChatStore && LM.ChatStore.isValidThread(route.arg));
    const prevThreadEl = el.querySelector('.chat-thread');
    const sameThread = isThread && prevThreadEl && prevThreadEl.dataset.threadId === route.arg;
    const prevInput = document.getElementById('chat-input');
    const wasFocused = !!(sameThread && prevInput && document.activeElement === prevInput);
    const draftVal = sameThread && prevInput ? prevInput.value : null;
    const draftHeight = sameThread && prevInput ? prevInput.style.height : '';
    const draftSelStart = wasFocused && prevInput ? prevInput.selectionStart : null;
    const draftSelEnd = wasFocused && prevInput ? prevInput.selectionEnd : null;
    const activeEl = document.activeElement;
    const searchFocusId = (activeEl && (activeEl.id === 'chat-thread-q' || activeEl.id === 'chat-global-q')) ? activeEl.id : null;
    const searchSelStart = searchFocusId ? activeEl.selectionStart : null;
    const searchSelEnd = searchFocusId ? activeEl.selectionEnd : null;
    let html, active = route.path;
    switch (route.path) {
      case 'tasks': html = V.tasks(); active = 'home'; break;
      case 'guides': html = V.guides(); break;
      case 'guide': html = V.guide(route.arg); active = 'guides'; break;
      case 'practice': ensurePractice(route.arg); html = V.practice(route.arg); active = 'guides'; break;
      case 'chat':
        if (route.arg) {
          if (LM.ChatStore && LM.ChatStore.isValidThread(route.arg)) LM.ChatStore.markRead(route.arg);
          html = LM.ChatViews ? LM.ChatViews.thread(route.arg) : '';
        } else {
          html = LM.ChatViews ? LM.ChatViews.list() : '';
        }
        active = 'chat';
        break;
      case 'progress': html = V.progress(route.arg); active = 'progress'; break;
      case 'profile': html = V.profile(); break;
      case 'settings': html = V.settings(); break;
      default: html = V.home(); active = 'home'; route.path = 'home';
    }
    el.classList.toggle('view-chat-thread', isThread);
    el.innerHTML = html;
    el.classList.toggle('enter', !!opts.animate);
    if (LM.NeckCurlDemo && LM.NeckCurlDemo.syncDOM) LM.NeckCurlDemo.syncDOM();
    renderNav(active);
    syncPracticeTick();
    if (isThread && LM.ChatViews) {
      LM.ChatViews.scrollAfterPaint(route.arg);
      const nextInp = document.getElementById('chat-input');
      if (nextInp && draftVal != null) {
        nextInp.value = draftVal;
        if (draftHeight) nextInp.style.height = draftHeight;
        if (wasFocused) {
          nextInp.focus();
          if (draftSelStart != null && draftSelEnd != null) {
            try { nextInp.setSelectionRange(draftSelStart, draftSelEnd); } catch (e) {}
          }
        }
      }
    } else if (opts.animate) {
      el.scrollTop = 0;
    } else {
      el.scrollTop = top;
    }
    if (searchFocusId) {
      const nextSearch = document.getElementById(searchFocusId);
      if (nextSearch) {
        nextSearch.focus();
        if (searchSelStart != null && searchSelEnd != null) {
          try { nextSearch.setSelectionRange(searchSelStart, searchSelEnd); } catch (e) {}
        }
      }
    }
  }

  function navigate() {
    if (LM.ChatViews && LM.ChatViews.isMentorProfileOpen && LM.ChatViews.isMentorProfileOpen()) {
      LM.ChatViews.closeMentorProfile({ skipHistory: true });
    }
    const r = parseHash();
    if (LM.ChatAPI && (r.path !== 'chat' || (r.arg !== 'duo' && r.arg !== 'trio'))) {
      if (LM.ChatAPI.cancelDuoAutonomous) LM.ChatAPI.cancelDuoAutonomous();
      if (LM.ChatAPI.cancelTrioAutonomous) LM.ChatAPI.cancelTrioAutonomous();
    }
    if (
      LM.ChatAPI &&
      LM.ChatAPI.cancelGroupAutonomous &&
      route.path === 'chat' &&
      route.arg &&
      LM.ChatStore &&
      LM.ChatStore.isCustomGroup &&
      LM.ChatStore.isCustomGroup(route.arg) &&
      (r.path !== 'chat' || r.arg !== route.arg)
    ) {
      LM.ChatAPI.cancelGroupAutonomous(route.arg);
    }
    if (route.path === 'practice' && r.path !== 'practice') {
      stopPracticeTick();
      if (V.st.pr && !V.st.pr.done) saveResumeSnapshot();
    }
    const prevArg = route.arg;
    const changed = r.path !== route.path || r.arg !== route.arg || JSON.stringify(r.params) !== JSON.stringify(route.params);
    const pathChanged = r.path !== route.path;
    route = r;
    if (r.path === 'guides') {
      const f = V.st.gf;
      if (r.params.cat || r.params.fav) { f.cat = r.params.cat || 'all'; f.fav = !!r.params.fav; f.q = ''; f.showAll = false; f.searchOpen = false; }
      else if (pathChanged) { f.cat = 'all'; f.fav = false; f.q = ''; f.showAll = false; f.searchOpen = false; }
    }
    if (r.path === 'chat' && LM.ChatViews) {
      if (r.arg && LM.ChatViews.st.search.threadId !== r.arg) {
        LM.ChatViews.resetThreadSearch(r.arg);
      } else if (!r.arg && prevArg) {
        LM.ChatViews.resetThreadSearch('');
      }
      LM.ChatViews.setFocusMessage(r.arg && r.params && r.params.focus ? r.params.focus : null);
    }
    LM.Game.ensureToday();
    paint({ animate: changed || pathChanged });
    if (r.path === 'chat' && r.arg === 'duo' && LM.ChatAPI && LM.ChatAPI.scheduleDuoAutonomous) {
      LM.ChatAPI.scheduleDuoAutonomous();
    } else if (r.path === 'chat' && r.arg === 'trio' && LM.ChatAPI && LM.ChatAPI.scheduleTrioAutonomous) {
      LM.ChatAPI.scheduleTrioAutonomous();
    } else if (
      r.path === 'chat' &&
      r.arg &&
      LM.ChatStore &&
      LM.ChatStore.isCustomGroup &&
      LM.ChatStore.isCustomGroup(r.arg) &&
      LM.ChatAPI &&
      LM.ChatAPI.scheduleGroupAutonomous
    ) {
      LM.ChatAPI.scheduleGroupAutonomous(r.arg);
    }
  }

  function rerender() { paint({ animate: false }); }

  /* ───────── global state sync ───────── */
  function applyAppearance() {
    const a = LM.Store.get().settings.appearance, root = document.documentElement;
    root.dataset.theme = a.theme === 'light' ? 'light' : 'dark';
    root.dataset.grain = a.grain ? 'on' : 'off';
    root.dataset.motion = a.reduceMotion ? 'off' : 'on';
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = a.theme === 'light' ? '#f4f4f1' : '#070709';
  }

  async function refreshPhotos() {
    try { V.st.photos = await LM.Photos.list(); } catch (e) { V.st.photos = []; }
  }

  /* ───────── game events -> feedback ───────── */
  let lvlTimer = null;
  let lvlShown = 0;
  LM.Events.on('xp', d => LM.toast('<span class="xpn">+' + d.xp + '</span><span class="tx">XP · ' + E(LM.toastTaskTitle(d.title)) + '</span>', 1500));
  LM.Events.on('taskUndo', d => {
    if (lvlTimer) { clearTimeout(lvlTimer); lvlTimer = null; }
    const curLvl = d && typeof d.level === 'number' ? d.level : LM.Game.levelInfo(LM.Store.get().xp).level;
    if (curLvl < lvlShown) {
      document.querySelectorAll('#app .lvl').forEach(node => node.remove());
      lvlShown = curLvl;
    }
    LM.toast('<span class="tx">' + E(T('toast.taskUndone', { xp: d.xp })) + '</span>', 1500);
  });
  LM.Events.on('studied', () => LM.toast('<span class="tx">' + E(T('guide.studied')) + '</span>', 1400));
  LM.Events.on('perfect', () => LM.toast('<span class="tx">' + E(T('toast.perfect')) + '</span>', 2000));
  LM.Events.on('achievement', a => LM.toast(LM.hexHTML(a, true) + '<span class="tx">' + E(T('toast.ach')) + '<br>' + E(LM.achName(a)) + '</span>', 2600));
  LM.Events.on('levelup', d => {
    if (lvlTimer) { clearTimeout(lvlTimer); lvlTimer = null; }
    lvlTimer = setTimeout(() => {
      lvlTimer = null;
      const cur = LM.Game.levelInfo(LM.Store.get().xp).level;
      if (cur >= d.level) {
        lvlShown = cur;
        LM.showLevelUp(cur);
      }
    }, 700);
  });

  /* ───────── settings sheets ───────── */
  function toggleRow(id, title, sub, on) {
    return '<button class="toggle" id="' + id + '" aria-pressed="' + on + '"><span><div class="t">' + E(title) + '</div>' + (sub ? '<div class="s">' + E(sub) + '</div>' : '') + '</span><span class="sw ' + (on ? 'on' : '') + '"></span></button>';
  }
  function bindToggle(root, id, fn) {
    const b = root.querySelector('#' + id);
    b.addEventListener('click', () => {
      const sw = b.querySelector('.sw'), on = !sw.classList.contains('on');
      sw.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      fn(on);
    });
  }

  const SETTINGS = {
    nick() {
      LM.sheet(T('sheet.nickTitle'), '<label class="field"><span>' + E(T('sheet.nickField')) + '</span><input class="input" id="nk" maxlength="20" autocomplete="off" value="' + E(LM.Store.get().profile.nickname) + '"></label><div id="nk-err"></div><button class="btn" id="nk-save">' + E(T('common.save')) + '</button>', body => {
        const inp = body.querySelector('#nk'), err = body.querySelector('#nk-err');
        const save = () => {
          const v = inp.value.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim();
          if (v.length < 2) { err.innerHTML = '<div class="err">' + E(T('sheet.nickErr')) + '</div>'; return; }
          LM.Store.update(s => { s.profile.nickname = v; });
          LM.closeSheet();
        };
        body.querySelector('#nk-save').addEventListener('click', save);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
        setTimeout(() => { inp.focus(); inp.select(); }, 250);
      });
    },
    avatar() {
      const s = LM.Store.get();
      LM.sheet(T('sheet.avatarTitle'), '<div style="display:grid;place-items:center;margin-bottom:16px" id="av-prev">' + LM.avatarHTML('xl') + '</div><div class="stack"><label class="btn" style="cursor:pointer">' + I('upload') + ' ' + E(T('sheet.avatarChoose')) + '<input type="file" id="av-file" accept="image/*" hidden></label>' + (s.profile.avatar ? '<button class="btn ghost" id="av-rm">' + E(T('sheet.avatarRemove')) + '</button>' : '') + '</div><div id="av-err"></div><p class="note">' + E(T('sheet.avatarNote')) + '</p>', body => {
        body.querySelector('#av-file').addEventListener('change', async e => {
          const f = e.target.files[0]; if (!f) return;
          try {
            const blob = await LM.resizeImage(f, { max: 192, quality: .85, square: true });
            const url = await LM.blobToDataURL(blob);
            LM.Store.update(st => { st.profile.avatar = url; });
            LM.closeSheet();
          } catch (err) { body.querySelector('#av-err').innerHTML = '<div class="err">' + E(T('sheet.avatarErr')) + '</div>'; }
        });
        const rm = body.querySelector('#av-rm');
        if (rm) rm.addEventListener('click', () => { LM.Store.update(st => { st.profile.avatar = null; }); LM.closeSheet(); });
      });
    },
    look() {
      const a = LM.Store.get().settings.appearance;
      LM.sheet(T('settings.themeSheet'), '<span class="mono dim">' + E(T('settings.themeLabel')) + '</span><div class="seg" style="margin:8px 0 16px"><button data-theme="dark" class="' + (a.theme === 'dark' ? 'on' : '') + '">' + E(T('settings.themeDark')) + '</button><button data-theme="light" class="' + (a.theme === 'light' ? 'on' : '') + '">' + E(T('settings.themeLight')) + '</button></div>' +
        toggleRow('t-grain', T('settings.filmGrain'), T('settings.grainSub'), a.grain) + toggleRow('t-motion', T('settings.reduceMotion'), T('settings.motionSub'), a.reduceMotion), body => {
        body.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', () => {
          body.querySelectorAll('[data-theme]').forEach(x => x.classList.toggle('on', x === b));
          LM.Store.update(s => { s.settings.appearance.theme = b.dataset.theme; });
        }));
        bindToggle(body, 't-grain', on => LM.Store.update(s => { s.settings.appearance.grain = on; }));
        bindToggle(body, 't-motion', on => LM.Store.update(s => { s.settings.appearance.reduceMotion = on; }));
      });
    },
    notif() {
      const n = LM.Store.get().settings.notifications;
      const supported = 'Notification' in window;
      LM.sheet(T('sheet.notifTitle'), toggleRow('t-notif', T('sheet.notifDaily'), T('sheet.notifDailySub'), n.enabled) +
        '<label class="field" style="margin-top:14px"><span>' + E(T('sheet.notifTime')) + '</span><input type="time" class="input" id="n-time" value="' + E(n.time) + '"></label><div id="n-msg"></div>' +
        '<div class="stack"><button class="btn ghost" id="n-test">' + E(T('sheet.notifTest')) + '</button></div>' +
        '<p class="note">' + E(supported ? T('sheet.notifNote') : T('sheet.notifUnsupported')) + '</p>', body => {
        const msg = body.querySelector('#n-msg');
        bindToggle(body, 't-notif', async on => {
          if (on) {
            if (!supported) { msg.innerHTML = '<div class="err">' + E(T('sheet.notifUnsupported')) + '</div>'; LM.Store.update(s => { s.settings.notifications.enabled = false; }); body.querySelector('#t-notif .sw').classList.remove('on'); return; }
            let perm = Notification.permission;
            if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) {} }
            if (perm !== 'granted') {
              msg.innerHTML = '<div class="err">' + E(T('sheet.notifDenied')) + '</div>';
              body.querySelector('#t-notif .sw').classList.remove('on');
              LM.Store.update(s => { s.settings.notifications.enabled = false; });
              return;
            }
          }
          msg.innerHTML = '';
          LM.Store.update(s => { s.settings.notifications.enabled = on; });
        });
        body.querySelector('#n-time').addEventListener('change', e => { if (e.target.value) LM.Store.update(s => { s.settings.notifications.time = e.target.value; }); });
        body.querySelector('#n-test').addEventListener('click', async () => {
          if (!supported) { msg.innerHTML = '<div class="err">' + E(T('sheet.notifUnsupported')) + '</div>'; return; }
          let perm = Notification.permission;
          if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) {} }
          if (perm === 'granted') { notify('ASCEND', T('sheet.notifTestBody')); msg.innerHTML = ''; }
          else msg.innerHTML = '<div class="err">' + E(T('sheet.notifDenied')) + '</div>';
        });
      });
    },
    privacy() {
      const p = (LM.Store.get().settings && LM.Store.get().settings.privacy) || { blurPhotos: true, cloudflareFallback: false };
      const fallbackOn = p.cloudflareFallback === true;
      const memoryOn = LM.ChatStore && typeof LM.ChatStore.isSharedMemoryEnabled === 'function'
        ? LM.ChatStore.isSharedMemoryEnabled()
        : true;
      LM.sheet(
        T('sheet.privacyTitle'),
        toggleRow('t-blur', T('sheet.privacyBlurToggle'), T('sheet.privacyBlurSub'), Boolean(p.blurPhotos)) +
        toggleRow('t-barrett-memory', T('sheet.privacyMemoryToggle'), T('sheet.privacyMemorySub'), memoryOn) +
        '<p class="note" id="privacy-mem-note">' + E(T('sheet.privacyMemoryNote')) + '</p>' +
        '<div class="stack" style="margin:8px 0 12px"><button class="btn ghost danger" id="p-clear-memory">' + I('trash') + ' ' + E(T('sheet.privacyMemoryClearBtn')) + '</button></div>' +
        toggleRow('t-cf-fallback', T('sheet.privacyFallbackToggle'), T('sheet.privacyFallbackSub'), fallbackOn) +
        '<p class="note" id="privacy-cf-note">' + E(T('sheet.privacyFallbackNote')) + '</p>' +
        '<div class="note">' + T('sheet.privacyList') + '</div>',
        body => {
          bindToggle(body, 't-blur', on => LM.Store.update(s => {
            s.settings.privacy = s.settings.privacy || {};
            s.settings.privacy.blurPhotos = on;
          }));
          bindToggle(body, 't-barrett-memory', on => {
            if (LM.ChatStore && typeof LM.ChatStore.setSharedMemoryEnabled === 'function') {
              LM.ChatStore.setSharedMemoryEnabled(on);
            }
          });
          const clearMemBtn = body.querySelector('#p-clear-memory');
          if (clearMemBtn) {
            clearMemBtn.addEventListener('click', async () => {
              const ok = await LM.confirm({
                title: T('sheet.privacyMemoryClearTitle'),
                text: E(T('sheet.privacyMemoryClearText')),
                ok: T('sheet.privacyMemoryClearOk')
              });
              if (ok && LM.ChatStore && typeof LM.ChatStore.clearBarrettSummary === 'function') {
                LM.ChatStore.clearBarrettSummary();
                if (typeof LM.ChatStore.clearChicoSummary === 'function') LM.ChatStore.clearChicoSummary();
                if (typeof LM.ChatStore.clearSeanSummary === 'function') LM.ChatStore.clearSeanSummary();
                LM.toast('<span class="tx">' + E(T('sheet.privacyMemoryCleared')) + '</span>');
              }
              SETTINGS.privacy();
            });
          }
          const cfBtn = body.querySelector('#t-cf-fallback');
          if (cfBtn) {
            cfBtn.addEventListener('click', async () => {
              const cur = Boolean(
                LM.Store.get().settings &&
                LM.Store.get().settings.privacy &&
                LM.Store.get().settings.privacy.cloudflareFallback === true
              );
              if (!cur) {
                const ok = await LM.confirm({
                  title: T('sheet.privacyFallbackConfirmTitle'),
                  text: E(T('sheet.privacyFallbackConfirmText')),
                  ok: T('sheet.privacyFallbackConfirmOk')
                });
                if (ok) {
                  LM.Store.update(s => {
                    s.settings.privacy = s.settings.privacy || {};
                    s.settings.privacy.cloudflareFallback = true;
                  });
                }
                SETTINGS.privacy();
                return;
              }
              LM.Store.update(s => {
                s.settings.privacy = s.settings.privacy || {};
                s.settings.privacy.cloudflareFallback = false;
              });
              const sw = cfBtn.querySelector('.sw');
              if (sw) sw.classList.remove('on');
              cfBtn.setAttribute('aria-pressed', 'false');
            });
          }
        }
      );
    },
    lang() {
      const cur = LM.I18n.lang();
      LM.sheet(T('lang.title'), '<div class="seg" style="margin:8px 0 16px">' + LM.I18n.LANGS.map(l => '<button data-lang="' + l + '" class="' + (l === cur ? 'on' : '') + '">' + E(T('lang.' + l)) + '</button>').join('') + '</div><p class="note">' + E(T('lang.note')) + '</p>', body => {
        body.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { LM.I18n.set(b.dataset.lang); LM.closeSheet(); }));
      });
    },
    data() {
      const cnt = V.st.photos.length, kb = Math.max(1, Math.round(LM.Store.storageEstimate() / 1024));
      const modeKey = !LM.Store.isPersistent() ? 'data.storage.memory' : LM.Store.mode() === 'legacy' ? 'data.storage.legacy' : 'data.storage.local';
      const fmtDT = ts => new Intl.DateTimeFormat(LM.I18n.locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
      const bks = LM.Store.backups.list();
      const bkHtml = bks.length ? bks.map(b => '<div class="kv" data-bkrow="' + E(b.kind) + '"><span>' + E(T('data.autoKind.' + b.kind)) + ' · ' + E(fmtDT(b.ts)) + ' · ' + LM.fmt(b.xp) + ' XP</span><button class="btn ghost" style="width:auto;min-height:0;padding:6px 12px" data-bk="' + E(b.key) + '">' + E(T('data.restore')) + '</button></div>').join('') : '<p class="note">' + E(T('data.autoNone')) + '</p>';
      LM.sheet(T('data.title'), '<div class="kv"><span>' + E(T('data.progress')) + '</span><b>' + kb + ' KB</b></div><div class="kv"><span>' + E(T('data.photos')) + '</span><b id="d-photos">' + cnt + '</b></div><div class="kv"><span>' + E(T('data.storage')) + '</span><b id="d-mode">' + E(T(modeKey)) + '</b></div>' +
        '<div class="stack" style="margin-top:16px"><button class="btn" id="d-exp">' + I('download') + ' ' + E(T('data.export')) + '</button><label class="btn ghost" style="cursor:pointer">' + I('upload') + ' ' + E(T('data.import')) + '<input type="file" id="d-imp" accept="application/json,.json" hidden></label><button class="btn danger" id="d-erase">' + I('trash') + ' ' + E(T('data.erase')) + '</button></div><div id="d-msg"></div>' +
        '<p class="note">' + E(T('data.note')) + '</p>' +
        '<div class="sec" style="margin-top:18px"><h3>' + E(T('data.autoTitle')) + '</h3></div>' + bkHtml + '<p class="note">' + E(T('data.autoNote')) + '</p>', body => {
        const msg = body.querySelector('#d-msg');
        const afterDataChange = async () => {
          await refreshPhotos(); V.st.cmp = { a: null, b: null }; V.st.revealed = new Set();
          if (LM.ChatStore && LM.ChatStore.reload) LM.ChatStore.reload();
          if (LM.PlanStore && LM.PlanStore.reload) LM.PlanStore.reload();
          LM.I18n.init(); LM.Game.ensureToday(); applyAppearance(); rerender();
        };
        body.querySelector('#d-exp').addEventListener('click', async () => {
          try {
            const data = await LM.Backup.build();
            LM.download(LM.Backup.filename(), JSON.stringify(data));
            msg.innerHTML = '<div class="note">' + E(T('data.exported')) + '</div>';
          } catch (e) { msg.innerHTML = '<div class="err">' + E(T('data.exportFail', { msg: e.message })) + '</div>'; }
        });
        body.querySelector('#d-imp').addEventListener('change', async e => {
          const f = e.target.files[0]; e.target.value = ''; if (!f) return;
          let parsed;
          try { parsed = LM.Backup.parse(await f.text()); }
          catch (er) { msg.innerHTML = '<div class="err">' + E(er.userMessage || er.message) + '</div>'; return; }
          const ok = await LM.confirm({ title: T('import.title'), text: E(T('import.text', { xp: LM.fmt(parsed.summary.xp), photos: parsed.summary.photos })), ok: T('import.ok') });
          if (!ok) return;
          try {
            await LM.Backup.apply(parsed);
            await afterDataChange();
            LM.toast('<span class="tx">' + E(T('import.done')) + '</span>');
          } catch (er) {
            await afterDataChange();
            LM.toast('<span class="tx">' + E(er.rolledBack ? T('import.rolledBack', { msg: er.message }) : T('import.failed', { msg: er.message })) + '</span>', 4000);
          }
        });
        body.querySelectorAll('[data-bk]').forEach(b => b.addEventListener('click', async () => {
          const key = b.dataset.bk, info = bks.find(x => x.key === key); if (!info) return;
          const ok = await LM.confirm({ title: T('data.restoreTitle'), text: E(T('data.restoreText', { date: fmtDT(info.ts), xp: LM.fmt(info.xp) })), ok: T('data.restoreOk') });
          if (!ok) return;
          try { LM.Store.restoreBackup(key); await afterDataChange(); LM.toast('<span class="tx">' + E(T('data.restored')) + '</span>'); }
          catch (er) { LM.toast('<span class="tx">' + E(T('import.failed', { msg: er.message })) + '</span>', 3500); }
        }));
        body.querySelector('#d-erase').addEventListener('click', async () => {
          const ok = await LM.confirm({ title: T('erase.title'), text: E(T('erase.text')), ok: T('erase.ok'), type: 'ERASE' });
          if (!ok) return;
          await LM.Store.eraseAll(); await afterDataChange();
          LM.toast('<span class="tx">' + E(T('erase.done')) + '</span>');
        });
      });
    },
    reset() {
      LM.sheet(T('reset.title'), '<p>' + E(T('reset.body')) + '</p><div class="stack"><button class="btn danger" id="r-go">' + E(T('reset.go')) + '</button></div>', body => {
        body.querySelector('#r-go').addEventListener('click', async () => {
          const ok = await LM.confirm({ title: T('reset.confirmTitle'), text: E(T('reset.confirmText')), ok: T('reset.ok'), type: 'RESET' });
          if (!ok) return;
          LM.Store.resetProgress(); if (LM.PracticeStore) LM.PracticeStore.reset(); if (LM.PlanStore) LM.PlanStore.reset(); V.st.pr = null;
          LM.Game.ensureToday(); rerender();
          LM.toast('<span class="tx">' + E(T('reset.done')) + '</span>');
        });
      });
    },
    about() {
      LM.sheet('ASCEND', '<p class="mono dim">' + E(T('sheet.aboutVer', { ver: LM.VERSION })) + ' · ' + E(T('brand.slogan')) + '</p><p>' + E(T('sheet.aboutDesc')) + '</p><p class="note">' + E(T('sheet.aboutMed')) + '</p><p class="note">' + E(T('sheet.aboutFonts')) + '</p>');
    }
  };

  /* ───────── photos ───────── */
  function photoAddSheet() {
    LM.sheet(T('sheet.photoAddTitle'), '<img class="preview" id="pp" alt="" hidden><label class="btn ghost" style="cursor:pointer;margin-bottom:14px">' + I('camera') + ' <span id="pp-l">' + E(T('sheet.photoPick')) + '</span><input type="file" id="pf" accept="image/*" hidden></label>' +
      '<span class="mono dim">' + E(T('sheet.photoTag')) + '</span><div class="seg" style="margin:8px 0 14px" id="pl"><button data-l="BEFORE">' + E(T('sheet.photoTagBefore')) + '</button><button data-l="PROGRESS" class="on">' + E(T('sheet.photoTagProg')) + '</button><button data-l="AFTER">' + E(T('sheet.photoTagAfter')) + '</button></div>' +
      '<label class="field"><span>' + E(T('sheet.photoNote')) + '</span><input class="input" id="pn" maxlength="80" placeholder="' + E(T('sheet.photoPlaceholder')) + '"></label><div id="pe"></div><button class="btn" id="ps" disabled>' + E(T('sheet.photoSave')) + '</button>' +
      '<p class="note">' + I('lock', { size: 12 }) + ' ' + E(T('sheet.photoNoteDevice', { xp: LM.XP.photo })) + '</p>', body => {
      let file = null, label = 'PROGRESS';
      const prev = body.querySelector('#pp'), save = body.querySelector('#ps'), err = body.querySelector('#pe');
      body.querySelectorAll('#pl button').forEach(b => b.addEventListener('click', () => { label = b.dataset.l; body.querySelectorAll('#pl button').forEach(x => x.classList.toggle('on', x === b)); }));
      body.querySelector('#pf').addEventListener('change', e => {
        file = e.target.files[0]; if (!file) return;
        const url = URL.createObjectURL(file); prev.src = url; prev.hidden = false; save.disabled = false;
        body.querySelector('#pp-l').textContent = T('sheet.photoPickOther');
      });
      save.addEventListener('click', async () => {
        if (!file) return;
        save.disabled = true; save.textContent = T('sheet.photoSaving'); err.innerHTML = '';
        try {
          const full = await LM.resizeImage(file, { max: 1280, quality: .85 });
          const thumbB = await LM.resizeImage(file, { max: 480, quality: .78 });
          const thumb = await LM.blobToDataURL(thumbB);
          const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          await LM.Photos.add({ id: id, ts: Date.now(), label: label, note: body.querySelector('#pn').value.trim(), thumb: thumb }, full);
          await refreshPhotos();
          LM.closeSheet();
          LM.Game.photoAdded();
        } catch (e) {
          err.innerHTML = '<div class="err">' + E(T('sheet.photoErr', { msg: e.message || T('err.storage') })) + '</div>';
          save.disabled = false; save.textContent = T('sheet.photoSave');
        }
      });
    });
  }

  async function photoViewer(id) {
    const p = V.st.photos.find(x => x.id === id); if (!p) return;
    LM.sheet(photoTagLabel(p.label), '<img class="viewer" id="vi" alt="" src="' + p.thumb + '"><div class="kv"><span>' + E(T('sheet.photoDate')) + '</span><b>' + E(LM.dateLabel(LM.Game.dateKey(new Date(p.ts)))) + '</b></div>' + (p.note ? '<div class="kv"><span>' + E(T('sheet.photoNoteLbl')) + '</span><b>' + E(p.note) + '</b></div>' : '') + '<div class="stack" style="margin-top:14px"><button class="btn danger" id="pd">' + I('trash') + ' ' + E(T('sheet.photoDel')) + '</button></div>', body => {
      LM.Photos.getBlob(id).then(b => { if (b) { const u = URL.createObjectURL(b); const im = body.querySelector('#vi'); if (im) im.src = u; } });
      body.querySelector('#pd').addEventListener('click', async () => {
        const ok = await LM.confirm({ title: T('sheet.photoDelTitle'), text: E(T('sheet.photoDelText')), ok: T('common.delete') });
        if (!ok) return;
        await LM.Photos.remove(id);
        if (V.st.cmp.a === id) V.st.cmp.a = null; if (V.st.cmp.b === id) V.st.cmp.b = null;
        await refreshPhotos(); LM.closeSheet(); rerender();
      });
    });
  }

  function cmpPicker(slot) {
    const ph = V.st.photos;
    LM.sheet(slot === 'a' ? T('sheet.cmpPickA') : T('sheet.cmpPickB'), '<div class="pick">' + ph.map(p => '<button class="frame" data-pick="' + p.id + '"><img alt="" src="' + p.thumb + '" style="' + (LM.Store.get().settings.privacy.blurPhotos ? 'filter:grayscale(1) blur(10px)' : '') + '"><span class="cap">' + E(LM.dateLabel(LM.Game.dateKey(new Date(p.ts)))) + '</span></button>').join('') + '</div>', body => {
      body.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
        V.st.cmp[slot] = b.dataset.pick; LM.closeSheet(); rerender();
      }));
    });
  }

  function achievementsSheet(focusId) {
    const s = LM.Store.get();
    LM.sheet(T('sheet.achTitle'), LM.ACHIEVEMENTS.map(a => {
      const got = s.achievements[a.id], pr = LM.Game.achievementProgress(a);
      return '<div class="ach">' + LM.hexHTML(a, !!got, 'sm') + '<div class="grow"><div class="n" style="' + (focusId === a.id ? 'text-decoration:underline' : '') + '">' + E(LM.achName(a)) + '</div><div class="d">' + E(LM.achDesc(a)) + '</div>' +
        (got ? '<span class="tag solid">' + E(T('progress.unlocked', { date: LM.dateLabel(LM.Game.dateKey(new Date(got))) })) + '</span>' : '<div class="bar" style="height:8px"><i style="width:' + Math.round(pr.cur / pr.goal * 100) + '%"></i></div><div class="mono dim" style="margin-top:5px">' + LM.fmt(pr.cur) + ' / ' + LM.fmt(pr.goal) + '</div>') + '</div></div>';
    }).join(''));
  }

  /* ───────── reminders (works while the page is open) ───────── */
  function notify(title, body) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      new Notification(title, { body: body, icon: undefined, tag: 'ascend' });
    } catch (e) { /* some mobile browsers require a service worker */ }
  }
  function reminderTick() {
    const s = LM.Store.get(), n = s.settings.notifications;
    if (!n.enabled) return;
    const now = new Date(), today = LM.Game.dateKey(now);
    const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    if (hm < n.time) return;
    if (localStorage.getItem(LM.Store.reminderKey()) === today) return;
    try { localStorage.setItem(LM.Store.reminderKey(), today); } catch (e) {}
    const left = s.daily.tasks.filter(t => !t.done).length;
    if (left > 0) notify('ASCEND', T('sheet.notifLeft', { n: left }));
  }

  /* ───────── action delegation ───────── */
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act, id = el.dataset.id;
    switch (act) {
      case 'close-sheet': LM.closeSheet(); break;
      case 'task': LM.Game.toggleTask(id); break;
      case 'study': LM.Game.studyGuide(id); break;
      case 'plan-create': {
        if (LM.PlanViews) LM.PlanViews.openCreateSheet(el.dataset.threadId || route.arg);
        break;
      }
      case 'plan-next-cycle': {
        if (LM.PlanViews) LM.PlanViews.openCreateSheet(el.dataset.threadId || 'barrett');
        break;
      }
      case 'plan-toggle-expand': {
        if (LM.PlanViews && LM.PlanViews.toggleProposalExpanded) {
          LM.PlanViews.toggleProposalExpanded(el.dataset.proposalId);
          if (route.path === 'chat' && route.arg && LM.ChatViews && LM.ChatViews.refreshFeed) {
            LM.ChatViews.refreshFeed(route.arg);
          } else {
            rerender();
          }
        }
        break;
      }
      case 'plan-approve': {
        if (LM.PlanViews) await LM.PlanViews.handleApproveProposal(el.dataset.proposalId);
        break;
      }
      case 'plan-request-changes': {
        if (LM.PlanViews) LM.PlanViews.openReviseSheet({ proposalId: el.dataset.proposalId, threadId: el.dataset.threadId || route.arg });
        break;
      }
      case 'plan-cancel-proposal': {
        if (LM.PlanStore && el.dataset.proposalId) {
          LM.PlanStore.cancelProposal(el.dataset.proposalId);
          LM.toast('<span class="tx">' + E(T('plan.toast.proposalCancelled')) + '</span>', 1400);
        }
        break;
      }
      case 'plan-modify-active': {
        if (LM.PlanViews) LM.PlanViews.openReviseSheet({ planId: el.dataset.planId, threadId: el.dataset.threadId || route.arg });
        break;
      }
      case 'plan-task-toggle': {
        if (LM.PlanStore) {
          const res = LM.PlanStore.toggleTask(el.dataset.planId, Number(el.dataset.day), el.dataset.taskId);
          if (res && !res.ok && res.reason === 'future_day') {
            LM.toast('<span class="tx">' + E(T('plan.task.futureReadonly')) + '</span>', 1800);
          }
        }
        break;
      }
      case 'plan-task-open': {
        if (LM.PlanViews) LM.PlanViews.openTaskSheet(el.dataset.planId, Number(el.dataset.day), el.dataset.taskId);
        break;
      }
      case 'plan-select-day': {
        if (LM.PlanViews && el.dataset.planId) {
          LM.PlanViews.selectProgressDay(el.dataset.planId, Number(el.dataset.day));
          rerender();
        }
        break;
      }
      case 'plan-toggle-history': {
        if (LM.PlanViews && el.dataset.planId) {
          LM.PlanViews.togglePlanHistory(el.dataset.planId);
          rerender();
        }
        break;
      }
      case 'plan-pause': {
        if (LM.PlanStore && el.dataset.planId) {
          LM.PlanStore.pausePlan(el.dataset.planId);
          LM.toast('<span class="tx">' + E(T('plan.toast.paused')) + '</span>', 1600);
        }
        break;
      }
      case 'plan-resume': {
        if (LM.PlanStore && el.dataset.planId) {
          LM.PlanStore.resumePlan(el.dataset.planId);
          LM.toast('<span class="tx">' + E(T('plan.toast.resumed')) + '</span>', 1600);
        }
        break;
      }
      case 'plan-cancel-active': {
        if (LM.PlanStore && el.dataset.planId) {
          const ok = await LM.confirm({
            title: T('plan.end.title'),
            text: E(T('plan.end.text')),
            ok: T('plan.end.ok')
          });
          if (ok) {
            LM.PlanStore.cancelPlan(el.dataset.planId);
            LM.toast('<span class="tx">' + E(T('plan.toast.ended')) + '</span>', 1600);
          }
        }
        break;
      }
      case 'fav': {
        const now = LM.Game.toggleFavorite(id);
        LM.toast('<span class="tx">' + E(T(now ? 'guides.favAddedToast' : 'guides.favRemovedToast')) + '</span>', 1100);
        break;
      }
      case 'gcat': {
        const nextCat = el.dataset.cat;
        V.st.gf.cat = nextCat;
        V.st.gf.fav = false;
        if (el.dataset.reset) {
          V.st.gf.q = '';
          V.st.gf.showAll = false;
          const gq = document.getElementById('gq'); if (gq) gq.value = '';
          const clr = document.getElementById('gq-clear'); if (clr) clr.hidden = true;
        } else if (nextCat !== 'all') {
          V.st.gf.showAll = false;
        }
        refreshGuides();
        break;
      }
      case 'gall': V.st.gf.showAll = !V.st.gf.showAll; refreshGuides(); break;
      case 'gfav': V.st.gf.fav = !V.st.gf.fav; if (V.st.gf.fav) { V.st.gf.cat = 'all'; V.st.gf.showAll = false; } refreshGuides(); break;
      case 'range': V.st.range = Number(el.dataset.n); rerender(); break;
      case 'more-hist': V.st.histN += 15; rerender(); break;
      case 'open-setting': if (SETTINGS[el.dataset.k]) SETTINGS[el.dataset.k](); break;
      case 'quick-lang': {
        const nextLang = el.dataset.setLang;
        if (nextLang && LM.I18n.LANGS.includes(nextLang) && nextLang !== LM.I18n.lang()) LM.I18n.set(nextLang);
        break;
      }
      case 'toggle-theme': {
        e.stopPropagation();
        LM.Store.update(s => { s.settings.appearance.theme = s.settings.appearance.theme === 'light' ? 'dark' : 'light'; });
        break;
      }
      case 'toggle-search': {
        const wrap = document.getElementById('gsearch-wrap');
        const gq = document.getElementById('gq');
        const clr = document.getElementById('gq-clear');
        const nextOpen = !V.st.gf.searchOpen;
        if (!nextOpen && V.st.gf.q) {
          V.st.gf.q = '';
          if (gq) gq.value = '';
          if (clr) clr.hidden = true;
          refreshGuides();
        }
        V.st.gf.searchOpen = nextOpen;
        el.classList.toggle('active', nextOpen);
        el.setAttribute('aria-expanded', nextOpen);
        if (wrap) {
          wrap.hidden = !nextOpen;
          wrap.classList.toggle('open', nextOpen);
        }
        if (nextOpen && gq) setTimeout(() => gq.focus(), 40);
        break;
      }
      case 'clear-search': {
        V.st.gf.q = '';
        const gq = document.getElementById('gq');
        const clr = document.getElementById('gq-clear');
        if (gq) { gq.value = ''; gq.focus(); }
        if (clr) clr.hidden = true;
        refreshGuides();
        break;
      }
      case 'focus-search': {
        const gq = document.getElementById('gq');
        const wrap = document.getElementById('gsearch-wrap');
        V.st.gf.searchOpen = true;
        if (wrap) { wrap.hidden = false; wrap.classList.add('open'); }
        if (gq) gq.focus();
        break;
      }
      case 'set-prog-mode': {
        LM.setProgressionMode(el.dataset.mode);
        rerender();
        break;
      }
      case 'gd-demo': {
        const gid = id || route.arg;
        if (gid) {
          V.st.gdStep[gid] = Number(el.dataset.step) || 0;
          V.st.gdPhase[gid] = 'all';
          if (V.st.gdPaused) V.st.gdPaused[gid] = false;
          V.st.gdAnimKey = (V.st.gdAnimKey || 0) + 1;
        }
        rerender();
        break;
      }
      case 'gd-view': {
        const gid = id || route.arg;
        if (gid) V.st.gdView[gid] = el.dataset.view || 'front';
        rerender();
        break;
      }
      case 'gd-phase': {
        const gid = id || route.arg;
        if (gid) V.st.gdPhase[gid] = el.dataset.phase === 'all' ? 'all' : Number(el.dataset.phase);
        rerender();
        break;
      }
      case 'gd-nc-toggle': {
        const gid = id || route.arg;
        if (!gid) break;
        V.st.gdPaused = V.st.gdPaused || {};
        const nextPaused = !V.st.gdPaused[gid];
        V.st.gdPaused[gid] = nextPaused;
        if (LM.NeckCurlDemo && LM.NeckCurlDemo.setPaused) LM.NeckCurlDemo.setPaused(nextPaused);
        const btn = document.getElementById('gd-nc-toggle');
        if (btn) {
          btn.innerHTML = nextPaused ? playSVG : pauseSVG;
          btn.setAttribute('aria-label', nextPaused ? T('practice.resume') : T('practice.pause'));
        }
        const stateLbl = document.querySelector('.gd-demo-card .demo-state-lbl');
        if (stateLbl) {
          const curPhase = V.st.gdPhase[gid];
          const hasPhase = curPhase === 0 || curPhase === 1 || curPhase === 2;
          const pr = LM.guidePractice(gid);
          const steps = pr ? pr.steps : [];
          const step = steps[Math.min(V.st.gdStep[gid] || 0, Math.max(0, steps.length - 1))];
          const phaseTitle = hasPhase
            ? T('demo.phaseInspect', { n: Number(curPhase) + 1 }) + (step && step.phases && step.phases[Number(curPhase)] ? ' · ' + step.phases[Number(curPhase)] : '')
            : '';
          stateLbl.textContent = hasPhase
            ? (nextPaused ? phaseTitle + ' · ' + T('practice.statusPaused') : phaseTitle)
            : (nextPaused ? T('practice.statusPaused') : T('demo.liveTechnique'));
        }
        break;
      }
      case 'gd-replay': {
        const gid = id || route.arg;
        if (gid) {
          V.st.gdPhase[gid] = 'all';
          if (V.st.gdPaused) V.st.gdPaused[gid] = false;
        }
        V.st.gdAnimKey = (V.st.gdAnimKey || 0) + 1;
        rerender();
        if (LM.NeckCurlDemo && LM.NeckCurlDemo.replay) LM.NeckCurlDemo.replay();
        break;
      }
      case 'practice-start': {
        initPractice(id, { fresh: false });
        location.hash = '#/practice/' + id;
        break;
      }
      case 'pr-toggle': togglePracticePause(); break;
      case 'pr-view': {
        const st = V.st.pr;
        if (st) {
          syncRunningRemaining(st);
          const pr = LM.guidePractice(st.id);
          const step = pr && pr.steps[st.step];
          st.view = (LM.DemoEngine && LM.DemoEngine.resolveView && step)
            ? LM.DemoEngine.resolveView(step, el.dataset.view)
            : (el.dataset.view || 'front');
          rerender();
        }
        break;
      }
      case 'pr-phase': {
        const st = V.st.pr;
        if (st) {
          syncRunningRemaining(st);
          st.phase = el.dataset.phase === 'all' ? 'all' : Number(el.dataset.phase);
          rerender();
        }
        break;
      }
      case 'pr-replay': {
        const st = V.st.pr;
        if (st) {
          st.phase = 'all';
          if (st.paused) resumePracticeState(st);
          else syncRunningRemaining(st);
          st.animKey = (st.animKey || 0) + 1;
          rerender();
          if (LM.NeckCurlDemo && LM.NeckCurlDemo.replay) LM.NeckCurlDemo.replay();
        }
        break;
      }
      case 'pr-rep-add': {
        const st = V.st.pr;
        if (st && !st.done) {
          const pr = LM.guidePractice(st.id);
          const step = pr && pr.steps[st.step];
          if (step && step.kind === 'reps' && (st.repCount || 0) < step.repsTarget) {
            st.repCount = (st.repCount || 0) + 1;
            saveResumeSnapshot();
            rerender();
          }
        }
        break;
      }
      case 'pr-next-set': {
        const st = V.st.pr;
        if (st && !st.done) {
          const pr = LM.guidePractice(st.id);
          const step = pr && pr.steps[st.step];
          if (step && step.kind === 'reps' && (st.repSet || 1) < (step.sets || 1)) {
            st.repSet = (st.repSet || 1) + 1;
            st.repCount = 0;
            saveResumeSnapshot();
            rerender();
          }
        }
        break;
      }
      case 'pr-rep-reset': {
        const st = V.st.pr;
        if (st && !st.done) {
          st.repSet = 1;
          st.repCount = 0;
          saveResumeSnapshot();
          rerender();
        }
        break;
      }
      case 'pr-risks': {
        const g = LM.Game.guideById(id || (V.st.pr && V.st.pr.id));
        if (g) {
          LM.sheet(
            T('practice.risksSheetTitle'),
            '<div class="warn" style="margin-top:0"><h4>' + I('warning') + ' ' + E(T('guide.risksTitle')) + '</h4><p>' + E(LM.guideField(g, 'risks')) + '</p></div><p class="fine">' + E(T('guide.disclaimer')) + '</p>'
          );
        }
        break;
      }
      case 'pr-reset-step': {
        if (V.st.pr) loadPracticeStep(V.st.pr.step);
        break;
      }
      case 'pr-prev': {
        if (V.st.pr && V.st.pr.step > 0) loadPracticeStep(V.st.pr.step - 1);
        break;
      }
      case 'pr-next': {
        if (V.st.pr) {
          const pr = LM.guidePractice(V.st.pr.id);
          if (pr && V.st.pr.step < pr.steps.length - 1) loadPracticeStep(V.st.pr.step + 1);
          else finishPractice();
        }
        break;
      }
      case 'pr-restart': {
        initPractice(id || (V.st.pr && V.st.pr.id), { fresh: true });
        rerender();
        break;
      }
      case 'pr-exit': exitPractice(); break;
      case 'ach': achievementsSheet(id); break;
      case 'ach-all': achievementsSheet(); break;
      case 'photo-add': photoAddSheet(); break;
      case 'photo-open': photoViewer(id); break;
      case 'reveal': V.st.revealed.add(id); rerender(); break;
      case 'cmp-pick': cmpPicker(el.dataset.slot); break;
      case 'chat-attach': {
        if (route.path !== 'chat' || !isAiChatThread(route.arg)) break;
        const tid = route.arg;
        if (LM.ChatAPI && LM.ChatAPI.isBusy(tid)) {
          LM.toast('<span class="tx">' + E(T(inFlightKeyFor(tid))) + '</span>', 2000);
          break;
        }
        const fileIn = document.getElementById('chat-file-input');
        if (fileIn) fileIn.click();
        break;
      }
      case 'chat-attach-clear': {
        if (LM.ChatViews) {
          LM.ChatViews.clearDraftAttachment();
          LM.ChatViews.refreshAttachSlot(isAiChatThread(route.arg) ? route.arg : 'barrett');
        }
        const fileIn = document.getElementById('chat-file-input');
        if (fileIn) fileIn.value = '';
        break;
      }
      case 'chat-retry': {
        if (LM.ChatAPI) {
          const msgId = el.dataset.msgId;
          const tid = (route.path === 'chat' && isAiChatThread(route.arg))
            ? route.arg
            : 'barrett';
          const res = await LM.ChatAPI.retryThread(tid, msgId);
          if (res && !res.ok && res.error && (res.cooldown || res.error.code === 'DUPLICATE_IN_FLIGHT')) {
            LM.toast('<span class="tx">' + E(res.error.message) + '</span>', 2200);
          }
        }
        break;
      }
      case 'mentor-profile':
      case 'duo-mentor-profile': {
        const mentorId = el.dataset.mentorId || route.arg;
        const sourceTid = (route.path === 'chat' && route.arg) ? route.arg : mentorId;
        if (LM.ChatViews && LM.ChatViews.openMentorProfile && mentorId) {
          LM.ChatViews.openMentorProfile(mentorId, { sourceThreadId: sourceTid });
        }
        break;
      }
      case 'open-mentor-chat': {
        const mentorId = el.dataset.mentorId;
        if (!mentorId || !LM.ChatStore || !LM.ChatStore.isValidThread(mentorId)) break;
        if (LM.ChatViews && LM.ChatViews.closeMentorProfile) {
          LM.ChatViews.closeMentorProfile({ skipHistory: true });
        }
        location.hash = '#/chat/' + encodeURIComponent(mentorId);
        break;
      }
      case 'close-mentor-profile': {
        if (LM.ChatViews && LM.ChatViews.closeMentorProfile) {
          LM.ChatViews.closeMentorProfile();
        }
        break;
      }
      case 'chat-followup': {
        const prompt = (el.dataset.prompt || '').trim();
        if (!prompt || route.path !== 'chat' || !isAiChatThread(route.arg)) break;
        if (LM.ChatViews) {
          LM.ChatViews.setFocusMessage(null);
          if (LM.ChatViews.prefillComposer) LM.ChatViews.prefillComposer(prompt);
        }
        break;
      }
      case 'chat-starter': {
        const prompt = (el.dataset.prompt || '').trim();
        const tid = route.arg;
        if (!prompt || route.path !== 'chat' || !isAiChatThread(tid)) break;
        if (LM.ChatViews) LM.ChatViews.setFocusMessage(null);
        if (LM.ChatAPI) {
          if (!isGroupChatThread(tid) && LM.ChatAPI.isBusy(tid)) {
            LM.toast('<span class="tx">' + E(T(inFlightKeyFor(tid))) + '</span>', 2000);
            break;
          }
          await LM.ChatAPI.sendThread(tid, prompt);
        }
        break;
      }
      case 'chat-toggle-archive': {
        if (!LM.ChatViews) break;
        LM.ChatViews.st.archiveOpen = !LM.ChatViews.st.archiveOpen;
        LM.ChatViews.refreshList();
        break;
      }
      case 'chat-toggle-presets': {
        if (!LM.ChatStore || !LM.ChatStore.setShowPresets) break;
        const next = !LM.ChatStore.getShowPresets();
        LM.ChatStore.setShowPresets(next);
        break;
      }
      case 'chat-create-group': {
        openCreateGroupSheet();
        break;
      }
      case 'chat-global-clear': {
        if (!LM.ChatViews) break;
        LM.ChatViews.st.listQuery = '';
        const gq = document.getElementById('chat-global-q');
        if (gq) { gq.value = ''; gq.focus(); }
        LM.ChatViews.refreshList();
        break;
      }
      case 'chat-search-toggle': {
        if (!LM.ChatViews || !route.arg) break;
        const wasOpen = LM.ChatViews.st.search.open && LM.ChatViews.st.search.threadId === route.arg;
        if (wasOpen) {
          LM.ChatViews.resetThreadSearch(route.arg);
          LM.ChatViews.setFocusMessage(null);
        } else {
          LM.ChatViews.openThreadSearch(route.arg);
        }
        const openNow = LM.ChatViews.st.search.open && LM.ChatViews.st.search.threadId === route.arg;
        const wrap = document.getElementById('chat-search-wrap');
        const inp = document.getElementById('chat-thread-q');
        el.classList.toggle('active', openNow);
        el.setAttribute('aria-expanded', String(openNow));
        if (wrap) {
          wrap.hidden = !openNow;
          wrap.classList.toggle('open', openNow);
        }
        if (!openNow && inp) inp.value = '';
        LM.ChatViews.refreshFeed(route.arg);
        if (openNow && inp) setTimeout(() => inp.focus(), 30);
        break;
      }
      case 'chat-search-clear': {
        if (!LM.ChatViews || !route.arg) break;
        LM.ChatViews.st.search.q = '';
        LM.ChatViews.st.search.activeIdx = 0;
        LM.ChatViews.setFocusMessage(null);
        const inp = document.getElementById('chat-thread-q');
        if (inp) { inp.value = ''; inp.focus(); }
        LM.ChatViews.refreshFeed(route.arg);
        break;
      }
      case 'chat-match-prev': {
        if (!LM.ChatViews || !route.arg) break;
        LM.ChatViews.stepSearchMatch(route.arg, -1);
        LM.ChatViews.refreshFeed(route.arg);
        break;
      }
      case 'chat-match-next': {
        if (!LM.ChatViews || !route.arg) break;
        LM.ChatViews.stepSearchMatch(route.arg, 1);
        LM.ChatViews.refreshFeed(route.arg);
        break;
      }
      case 'chat-pinned-list': {
        const tid = el.dataset.threadId || route.arg;
        if (tid) openPinnedSheet(tid);
        break;
      }
      case 'thread-menu': {
        const tid = el.dataset.threadId || route.arg;
        if (tid) openThreadMenuSheet(tid);
        break;
      }
      case 'thread-restore': {
        const tid = el.dataset.threadId || route.arg;
        if (!tid || !LM.ChatStore) break;
        LM.ChatStore.archiveThread(tid, false);
        LM.toast('<span class="tx">' + E(T('chat.archive.restored')) + '</span>', 1500);
        break;
      }
      case 'msg-menu': {
        const mid = el.dataset.msgId;
        if (route.arg && mid) openMsgMenuSheet(route.arg, mid);
        break;
      }
    }
  });

  /* ───────── Stage 2 Chat Management Helpers & Sheets ───────── */
  async function copyToClipboard(text) {
    const val = String(text || '');
    if (!val) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(val);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function isAiChatThread(tid) {
    return Boolean(tid && LM.ChatStore && LM.ChatStore.isValidThread(tid));
  }

  function isGroupChatThread(tid) {
    return Boolean(tid && LM.ChatStore && LM.ChatStore.isGroupThread && LM.ChatStore.isGroupThread(tid));
  }

  function inFlightKeyFor(tid) {
    if (tid === 'chico') return 'chat.err.chicoInFlight';
    if (tid === 'sean') return 'chat.err.seanInFlight';
    if (tid === 'duo') return 'chat.err.duoInFlight';
    if (tid === 'trio') return 'chat.err.trioInFlight';
    if (LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid)) return 'chat.err.groupInFlight';
    return 'chat.err.inFlight';
  }

  function editWarnKeyFor(tid) {
    if (tid === 'chico') return 'chat.edit.warnChico';
    if (tid === 'sean') return 'chat.edit.warnSean';
    if (tid === 'duo') return 'chat.edit.warnDuo';
    if (tid === 'trio') return 'chat.edit.warnTrio';
    if (LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid)) return 'chat.edit.warnGroup';
    return 'chat.edit.warnBarrett';
  }

  function consentTextsFor(tid) {
    if (tid === 'chico') return { title: T('chat.attach.consentTitleChico'), text: T('chat.attach.consentTextChico') };
    if (tid === 'sean') return { title: T('chat.attach.consentTitleSean'), text: T('chat.attach.consentTextSean') };
    if (tid === 'duo') return { title: T('chat.attach.consentTitleDuo'), text: T('chat.attach.consentTextDuo') };
    if (tid === 'trio') return { title: T('chat.attach.consentTitleTrio'), text: T('chat.attach.consentTextTrio') };
    if (LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid)) {
      const name = LM.ChatStore.getThreadTitle(tid);
      return {
        title: T('chat.attach.consentTitleGroup', { name: name }),
        text: T('chat.attach.consentTextGroup', { name: name })
      };
    }
    return { title: T('chat.attach.consentTitle'), text: T('chat.attach.consentText') };
  }

  function openCreateGroupSheet() {
    if (!LM.ChatStore || !LM.ChatStore.createCustomGroup) return;
    const mentorIds = LM.ChatStore.MENTOR_IDS || ['barrett', 'chico', 'sean'];
    const cardsHtml = mentorIds.map(id => {
      const cm = (LM.CHAT_CHARS && LM.CHAT_CHARS[id]) || { id: id, accent: id, avatar: '', nameKey: 'chat.char.' + id + '.name', roleKey: 'chat.char.' + id + '.role' };
      const name = T(cm.nameKey);
      const role = T(cm.roleKey);
      return '<button type="button" class="cg-mentor-card chat-theme-' + E(cm.accent) + '" data-cg-mentor="' + E(id) + '" aria-pressed="false">' +
        '<span class="chat-av sm chat-av-' + E(cm.accent) + '"><img src="' + E(cm.avatar) + '" alt="' + E(name) + '"></span>' +
        '<span class="cg-mentor-copy">' +
          '<span class="cg-mentor-name">' + E(name) + '</span>' +
          '<span class="cg-mentor-role">' + E(role) + '</span>' +
        '</span>' +
        '<span class="cg-mentor-check" aria-hidden="true">' + I('check', { size: 15 }) + '</span>' +
      '</button>';
    }).join('');

    const html =
      '<div class="cg-sheet">' +
        '<label class="field"><span>' + E(T('chat.createGroup.nameLabel')) + '</span>' +
          '<input class="input" id="cg-name" maxlength="48" autocomplete="off" placeholder="' + E(T('chat.createGroup.namePlaceholder')) + '">' +
        '</label>' +
        '<div class="cg-members-head">' +
          '<span class="cg-members-lbl">' + E(T('chat.createGroup.membersLabel')) + '</span>' +
          '<span class="cg-members-cnt" id="cg-count">' + E(T('chat.createGroup.selectedCount', { n: 0 })) + '</span>' +
        '</div>' +
        '<div class="cg-mentor-list" id="cg-mentor-list">' + cardsHtml + '</div>' +
        '<p class="note">' + E(T('chat.createGroup.membersHint')) + '</p>' +
        '<div id="cg-err"></div>' +
        '<div class="stack">' +
          '<button type="button" class="btn" id="cg-submit">' + E(T('chat.createGroup.submit')) + '</button>' +
          '<button type="button" class="btn ghost" id="cg-cancel">' + E(T('common.cancel')) + '</button>' +
        '</div>' +
      '</div>';

    LM.sheet(T('chat.createGroup.title'), html, body => {
      const selected = new Set();
      const errBox = body.querySelector('#cg-err');
      const countEl = body.querySelector('#cg-count');
      const nameInp = body.querySelector('#cg-name');
      const cards = body.querySelectorAll('[data-cg-mentor]');

      const syncUi = () => {
        if (countEl) countEl.textContent = T('chat.createGroup.selectedCount', { n: selected.size });
        cards.forEach(btn => {
          const on = selected.has(btn.dataset.cgMentor);
          btn.classList.toggle('is-selected', on);
          btn.setAttribute('aria-pressed', String(on));
        });
      };

      cards.forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.cgMentor;
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
          if (errBox) errBox.innerHTML = '';
          syncUi();
        });
      });

      const cancelBtn = body.querySelector('#cg-cancel');
      if (cancelBtn) cancelBtn.addEventListener('click', LM.closeSheet);

      const submit = () => {
        const members = mentorIds.filter(id => selected.has(id));
        if (members.length < 2) {
          if (errBox) errBox.innerHTML = '<div class="err">' + E(T('chat.createGroup.minErr')) + '</div>';
          return;
        }
        const created = LM.ChatStore.createCustomGroup({
          title: nameInp ? nameInp.value : '',
          members: members
        });
        if (!created) return;
        LM.closeSheet();
        LM.toast('<span class="tx">' + E(T('chat.createGroup.done')) + '</span>', 1600);
        location.hash = '#/chat/' + encodeURIComponent(created.id);
      };

      body.querySelector('#cg-submit').addEventListener('click', submit);
      if (nameInp) {
        nameInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
        setTimeout(() => nameInp.focus(), 160);
      }
    });
  }

  function msgSenderLabel(threadId, msg) {
    if (!msg) return '';
    if (msg.role === 'user') return T('chat.youPrefix');
    if (msg.sender === 'chico') return T('chat.char.chico.name');
    if (msg.sender === 'sean') return T('chat.char.sean.name');
    if (msg.sender === 'barrett') return T('chat.char.barrett.name');
    return LM.ChatStore ? LM.ChatStore.getThreadTitle(threadId) : threadId;
  }

  function openMsgMenuSheet(threadId, msgId) {
    if (!LM.ChatStore) return;
    const msgs = LM.ChatStore.getMessages(threadId);
    const idx = msgs.findIndex(m => m && m.id === msgId);
    if (idx < 0) return;
    const msg = msgs[idx];
    const isBusy = !!(LM.ChatAPI && LM.ChatAPI.isBusy(threadId));
    const isPinned = LM.ChatStore.isPinned(threadId, msgId);
    const isUser = msg.role === 'user';
    const isAiThread = isAiChatThread(threadId);
    const inFlightKey = inFlightKeyFor(threadId);
    let hasPrecedingUser = false;
    if (isAiThread && msg.role === 'assistant') {
      for (let i = idx - 1; i >= 0; i--) {
        if (msgs[i] && msgs[i].role === 'user') { hasPrecedingUser = true; break; }
      }
    }
    const previewSrc = msg.text || (msg.attachment ? ('[' + T('chat.attach.photoTag') + ']') : '');
    const preview = previewSrc.length > 140 ? previewSrc.slice(0, 140) + '…' : previewSrc;
    const html =
      '<div class="chat-menu-preview"><div class="chat-menu-sender">' + E(msgSenderLabel(threadId, msg)) + '</div><div class="chat-menu-snippet">' + E(preview) + '</div></div>' +
      '<div class="chat-menu-list">' +
        (msg.text ? '<button type="button" class="chat-menu-btn" id="cm-copy">' + I('copy', { size: 17 }) + '<span>' + E(T('chat.menu.copy')) + '</span></button>' : '') +
        '<button type="button" class="chat-menu-btn" id="cm-pin">' + I('pin', { size: 17 }) + '<span>' + E(T(isPinned ? 'chat.menu.unpin' : 'chat.menu.pin')) + '</span></button>' +
        (isUser && msg.text
          ? '<button type="button" class="chat-menu-btn" id="cm-edit"' + (isBusy ? ' disabled' : '') + '>' + I('pencil', { size: 17 }) + '<span>' + E(T('chat.menu.edit')) + '</span></button>'
          : '') +
        (hasPrecedingUser
          ? '<button type="button" class="chat-menu-btn" id="cm-regen"' + (isBusy ? ' disabled' : '') + '>' + I('refresh', { size: 17 }) + '<span>' + E(T('chat.menu.regen')) + '</span></button>'
          : '') +
        '<button type="button" class="chat-menu-btn danger" id="cm-del"' + (msg.status === 'sending' ? ' disabled' : '') + '>' + I('trash', { size: 17 }) + '<span>' + E(T('chat.menu.delete')) + '</span></button>' +
      '</div>';

    LM.sheet(T('chat.msgMenuAria'), html, body => {
      const copyBtn = body.querySelector('#cm-copy');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          LM.closeSheet();
          const ok = await copyToClipboard(msg.text);
          LM.toast('<span class="tx">' + E(T(ok ? 'chat.copy.done' : 'chat.copy.fail')) + '</span>', 1500);
        });
      }
      body.querySelector('#cm-pin').addEventListener('click', () => {
        LM.closeSheet();
        const res = LM.ChatStore.togglePin(threadId, msgId);
        if (res && res.limitReached) {
          LM.toast('<span class="tx">' + E(T('chat.pin.limit')) + '</span>', 2200);
        } else {
          LM.toast('<span class="tx">' + E(T(res && res.pinned ? 'chat.pin.added' : 'chat.pin.removed')) + '</span>', 1500);
        }
      });
      const editBtn = body.querySelector('#cm-edit');
      if (editBtn) {
        editBtn.addEventListener('click', () => {
          if (LM.ChatAPI && LM.ChatAPI.isBusy(threadId)) {
            LM.toast('<span class="tx">' + E(T(inFlightKey)) + '</span>', 2000);
            return;
          }
          openEditMsgSheet(threadId, msgId);
        });
      }
      const regenBtn = body.querySelector('#cm-regen');
      if (regenBtn) {
        regenBtn.addEventListener('click', async () => {
          if (!LM.ChatAPI) return;
          if (LM.ChatAPI.isBusy(threadId)) {
            LM.toast('<span class="tx">' + E(T(inFlightKey)) + '</span>', 2000);
            return;
          }
          LM.closeSheet();
          if (LM.ChatViews) LM.ChatViews.setFocusMessage(null);
          const res = await LM.ChatAPI.regenerateThread(threadId, msgId);
          if (res && !res.ok && res.error && res.error.code === 'DUPLICATE_IN_FLIGHT') {
            LM.toast('<span class="tx">' + E(res.error.message) + '</span>', 2200);
          }
        });
      }
      body.querySelector('#cm-del').addEventListener('click', async () => {
        if (msg.status === 'sending') return;
        const ok = await LM.confirm({
          title: T('chat.deleteMsg.title'),
          text: E(T('chat.deleteMsg.text')),
          ok: T('common.delete')
        });
        if (!ok) return;
        LM.ChatStore.removeMessage(threadId, msgId);
        if (LM.ChatAPI && LM.ChatAPI.clearSessionMedia) LM.ChatAPI.clearSessionMedia(msgId);
        LM.toast('<span class="tx">' + E(T('chat.deleteMsg.done')) + '</span>', 1500);
      });
    });
  }

  function openEditMsgSheet(threadId, msgId) {
    if (!LM.ChatStore) return;
    const msgs = LM.ChatStore.getMessages(threadId);
    const idx = msgs.findIndex(m => m && m.id === msgId && m.role === 'user');
    if (idx < 0) return;
    const msg = msgs[idx];
    const isAiThread = isAiChatThread(threadId);
    const inFlightKey = inFlightKeyFor(threadId);
    const hasFollowing = idx < msgs.length - 1;
    const warnText = (isAiThread && hasFollowing)
      ? T(editWarnKeyFor(threadId))
      : (hasFollowing ? T('chat.edit.warnLocal') : '');
    const saveLbl = isAiThread ? T('chat.edit.saveResend') : T('chat.edit.save');
    const html =
      '<label class="field"><span>' + E(T('chat.edit.label')) + '</span>' +
        '<textarea class="input chat-edit-in" id="em-in" rows="4" maxlength="1500">' + E(msg.text) + '</textarea>' +
      '</label>' +
      (warnText ? '<p class="note">' + E(warnText) + '</p>' : '') +
      '<div id="em-err"></div>' +
      '<div class="stack">' +
        '<button type="button" class="btn" id="em-save">' + E(saveLbl) + '</button>' +
        '<button type="button" class="btn ghost" id="em-cancel">' + E(T('common.cancel')) + '</button>' +
      '</div>';

    LM.sheet(T('chat.edit.title'), html, body => {
      const inp = body.querySelector('#em-in');
      const err = body.querySelector('#em-err');
      body.querySelector('#em-cancel').addEventListener('click', LM.closeSheet);
      const submitEdit = async () => {
        const val = inp.value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
        if (!val) {
          err.innerHTML = '<div class="err">' + E(T('chat.edit.emptyErr')) + '</div>';
          return;
        }
        if (val === msg.text && !hasFollowing && !isAiThread) {
          LM.closeSheet();
          return;
        }
        if (val === msg.text && msg.status === 'sent' && !hasFollowing) {
          LM.closeSheet();
          return;
        }
        if (LM.ChatAPI && LM.ChatAPI.isBusy(threadId)) {
          LM.toast('<span class="tx">' + E(T(inFlightKey)) + '</span>', 2000);
          return;
        }
        LM.closeSheet();
        if (LM.ChatViews) LM.ChatViews.setFocusMessage(null);
        if (isAiThread && LM.ChatAPI) {
          const res = await LM.ChatAPI.editAndResendThread(threadId, msgId, val);
          if (res && !res.ok && res.error && res.error.code === 'DUPLICATE_IN_FLIGHT') {
            LM.toast('<span class="tx">' + E(res.error.message) + '</span>', 2200);
          }
        } else {
          LM.ChatStore.editUserMessage(threadId, msgId, val, { truncateAfter: true });
        }
      };
      body.querySelector('#em-save').addEventListener('click', submitEdit);
      setTimeout(() => { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }, 180);
    });
  }

  function openRenameThreadSheet(threadId) {
    if (!LM.ChatStore) return;
    const th = LM.ChatStore.getThread(threadId);
    const meta = (LM.ChatStore.getThreadMeta && LM.ChatStore.getThreadMeta(threadId)) || LM.CHAT_CHARS[threadId];
    if (!th || !meta) return;
    const defName = meta.nameKey ? T(meta.nameKey) : (meta.title || threadId);
    const html =
      '<label class="field"><span>' + E(T('chat.rename.field')) + '</span>' +
        '<input class="input" id="rn-in" maxlength="48" autocomplete="off" value="' + E(th.customTitle || '') + '" placeholder="' + E(T('chat.rename.placeholder', { name: defName })) + '">' +
      '</label>' +
      '<div class="stack">' +
        '<button type="button" class="btn" id="rn-save">' + E(T('common.save')) + '</button>' +
        (th.customTitle ? '<button type="button" class="btn ghost" id="rn-reset">' + E(T('chat.rename.resetDefault')) + '</button>' : '') +
      '</div>';

    LM.sheet(T('chat.rename.title'), html, body => {
      const inp = body.querySelector('#rn-in');
      const save = () => {
        LM.ChatStore.renameThread(threadId, inp.value);
        LM.closeSheet();
        LM.toast('<span class="tx">' + E(T('chat.rename.done')) + '</span>', 1500);
      };
      body.querySelector('#rn-save').addEventListener('click', save);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
      const resetBtn = body.querySelector('#rn-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          LM.ChatStore.renameThread(threadId, '');
          LM.closeSheet();
          LM.toast('<span class="tx">' + E(T('chat.rename.done')) + '</span>', 1500);
        });
      }
      setTimeout(() => { inp.focus(); inp.select(); }, 180);
    });
  }

  function openPinnedSheet(threadId) {
    if (!LM.ChatStore) return;
    const renderPinnedBody = () => {
      const pins = LM.ChatStore.getPinnedMessages(threadId);
      if (!pins.length) {
        return '<div class="empty"><b>' + E(T('chat.pin.sheetTitle')) + '</b>' + E(T('chat.pin.empty')) + '</div>';
      }
      return '<div class="chat-pinned-list">' +
        pins.slice().reverse().map(msg =>
          '<div class="chat-pinned-item" data-pin-id="' + E(msg.id) + '">' +
            '<div class="chat-pinned-head">' +
              '<span class="chat-pinned-author">' + E(msgSenderLabel(threadId, msg)) + '</span>' +
              '<span class="chat-row-time">' + E(new Intl.DateTimeFormat(LM.I18n.locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(msg.ts))) + '</span>' +
            '</div>' +
            '<div class="chat-pinned-txt">' + E(msg.text || ('[' + T('chat.attach.photoTag') + ']')) + '</div>' +
            '<div class="chat-pinned-acts">' +
              '<button type="button" class="btn ghost sm-btn" data-pin-jump="' + E(msg.id) + '">' + E(T('chat.pin.jump')) + '</button>' +
              '<button type="button" class="btn ghost sm-btn" data-pin-unpin="' + E(msg.id) + '">' + E(T('chat.pin.unpin')) + '</button>' +
            '</div>' +
          '</div>'
        ).join('') +
      '</div>';
    };

    const bind = body => {
      body.querySelectorAll('[data-pin-jump]').forEach(btn => {
        btn.addEventListener('click', () => {
          const mid = btn.dataset.pinJump;
          LM.closeSheet();
          if (route.path === 'chat' && route.arg === threadId) {
            if (LM.ChatViews) {
              LM.ChatViews.setFocusMessage(mid);
              LM.ChatViews.refreshFeed(threadId);
            }
          } else {
            location.hash = '#/chat/' + encodeURIComponent(threadId) + '?focus=' + encodeURIComponent(mid);
          }
        });
      });
      body.querySelectorAll('[data-pin-unpin]').forEach(btn => {
        btn.addEventListener('click', () => {
          LM.ChatStore.togglePin(threadId, btn.dataset.pinUnpin);
          LM.toast('<span class="tx">' + E(T('chat.pin.removed')) + '</span>', 1400);
          body.innerHTML = renderPinnedBody();
          bind(body);
        });
      });
    };

    LM.sheet(T('chat.pin.sheetTitle'), renderPinnedBody(), bind);
  }

  function openThreadMenuSheet(threadId) {
    if (!LM.ChatStore || !LM.ChatStore.isValidThread(threadId)) return;
    const th = LM.ChatStore.getThread(threadId);
    const title = LM.ChatStore.getThreadTitle(threadId);
    const pinCount = Array.isArray(th.pinnedIds) ? th.pinnedIds.length : 0;
    const isBusy = !!(LM.ChatAPI && LM.ChatAPI.isBusy(threadId));
    const isCustomGrp = Boolean(LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(threadId));
    const sepWord = (LM.I18n && LM.I18n.lang && LM.I18n.lang() === 'ru') ? ' и ' : ' & ';
    const formatMemberNames = ids => {
      const names = (ids || []).map(id => T('chat.char.' + id + '.name'));
      if (names.length <= 1) return names[0] || '';
      if (names.length === 2) return names[0] + sepWord + names[1];
      return names.slice(0, -1).join(', ') + sepWord + names[names.length - 1];
    };
    let groupAutoHtml = '';
    if (threadId === 'duo' && LM.ChatStore.getDuoAutonomousConfig) {
      const autoCfg = LM.ChatStore.getDuoAutonomousConfig();
      const freqs = ['off', 'rare', 'normal', 'active'];
      groupAutoHtml =
        '<div class="chat-duo-auto-sec">' +
          '<div class="chat-duo-auto-title">' + E(T('chat.duoAuto.title')) + '</div>' +
          toggleRow('t-duo-init', T('chat.duoAuto.initiativeToggle'), T('chat.duoAuto.initiativeSub'), autoCfg.allowInitiative) +
          '<div class="chat-duo-freq-lbl">' + E(T('chat.duoAuto.freqLabel')) + '</div>' +
          '<div class="seg chat-duo-freq-seg" id="duo-freq-seg">' +
            freqs.map(f =>
              '<button type="button" data-duo-freq="' + f + '" class="' + (autoCfg.freq === f ? 'on' : '') + '">' + E(T('chat.duoAuto.freq.' + f)) + '</button>'
            ).join('') +
          '</div>' +
        '</div>';
    } else if (threadId === 'trio' && LM.ChatStore.getTrioAutonomousConfig) {
      const autoCfg = LM.ChatStore.getTrioAutonomousConfig();
      const freqs = ['off', 'rare', 'normal', 'active'];
      groupAutoHtml =
        '<div class="chat-duo-auto-sec">' +
          '<div class="chat-duo-auto-title">' + E(T('chat.trioAuto.title')) + '</div>' +
          toggleRow('t-trio-init', T('chat.duoAuto.initiativeToggle'), T('chat.trioAuto.initiativeSub'), autoCfg.allowInitiative) +
          '<div class="chat-duo-freq-lbl">' + E(T('chat.duoAuto.freqLabel')) + '</div>' +
          '<div class="seg chat-duo-freq-seg" id="trio-freq-seg">' +
            freqs.map(f =>
              '<button type="button" data-trio-freq="' + f + '" class="' + (autoCfg.freq === f ? 'on' : '') + '">' + E(T('chat.duoAuto.freq.' + f)) + '</button>'
            ).join('') +
          '</div>' +
        '</div>';
    } else if (isCustomGrp && LM.ChatStore.getGroupAutonomousConfig) {
      const autoCfg = LM.ChatStore.getGroupAutonomousConfig(threadId);
      const members = LM.ChatStore.getGroupMembers ? LM.ChatStore.getGroupMembers(threadId) : [];
      const freqs = ['off', 'rare', 'normal', 'active'];
      groupAutoHtml =
        '<div class="chat-duo-auto-sec">' +
          '<div class="chat-duo-auto-title">' + E(T('chat.customGroupAuto.title')) + '</div>' +
          toggleRow('t-grp-init', T('chat.duoAuto.initiativeToggle'), T('chat.customGroupAuto.initiativeSub', { members: formatMemberNames(members) }), autoCfg.allowInitiative) +
          '<div class="chat-duo-freq-lbl">' + E(T('chat.duoAuto.freqLabel')) + '</div>' +
          '<div class="seg chat-duo-freq-seg" id="grp-freq-seg">' +
            freqs.map(f =>
              '<button type="button" data-grp-freq="' + f + '" class="' + (autoCfg.freq === f ? 'on' : '') + '">' + E(T('chat.duoAuto.freq.' + f)) + '</button>'
            ).join('') +
          '</div>' +
        '</div>';
    }
    const html =
      groupAutoHtml +
      '<div class="chat-menu-list">' +
        '<button type="button" class="chat-menu-btn" id="tm-rename">' + I('pencil', { size: 17 }) + '<span>' + E(T('chat.menu.rename')) + '</span></button>' +
        '<button type="button" class="chat-menu-btn" id="tm-pins">' + I('pin', { size: 17 }) + '<span>' + E(T('chat.menu.pinnedList', { n: pinCount })) + '</span></button>' +
        '<button type="button" class="chat-menu-btn" id="tm-search">' + I('search', { size: 17 }) + '<span>' + E(T('chat.menu.searchInChat')) + '</span></button>' +
        '<button type="button" class="chat-menu-btn" id="tm-archive">' + I(th.archived ? 'restore' : 'archive', { size: 17 }) + '<span>' + E(T(th.archived ? 'chat.menu.restore' : 'chat.menu.archive')) + '</span></button>' +
        '<button type="button" class="chat-menu-btn danger" id="tm-delete"' + (isBusy ? ' disabled' : '') + '>' + I('trash', { size: 17 }) + '<span>' + E(T(isCustomGrp ? 'chat.menu.clearHistory' : 'chat.menu.deleteThread')) + '</span></button>' +
        (isCustomGrp
          ? '<button type="button" class="chat-menu-btn danger" id="tm-delete-group"' + (isBusy ? ' disabled' : '') + '>' + I('trash', { size: 17 }) + '<span>' + E(T('chat.menu.deleteGroup')) + '</span></button>'
          : '') +
      '</div>';

    LM.sheet(title, html, body => {
      if (threadId === 'duo' && LM.ChatStore.setDuoAutonomousConfig) {
        const initBtn = body.querySelector('#t-duo-init');
        if (initBtn) {
          bindToggle(body, 't-duo-init', on => {
            LM.ChatStore.setDuoAutonomousConfig({ allowInitiative: on });
            if (LM.ChatAPI) {
              if (!on && LM.ChatAPI.cancelDuoAutonomous) LM.ChatAPI.cancelDuoAutonomous();
              else if (on && LM.ChatAPI.scheduleDuoAutonomous) LM.ChatAPI.scheduleDuoAutonomous();
            }
            LM.toast('<span class="tx">' + E(T('chat.duoAuto.saved')) + '</span>', 1400);
          });
        }
        body.querySelectorAll('[data-duo-freq]').forEach(btn => {
          btn.addEventListener('click', () => {
            const f = btn.dataset.duoFreq;
            body.querySelectorAll('[data-duo-freq]').forEach(x => x.classList.toggle('on', x === btn));
            LM.ChatStore.setDuoAutonomousConfig({ freq: f });
            if (LM.ChatAPI) {
              if (f === 'off' && LM.ChatAPI.cancelDuoAutonomous) LM.ChatAPI.cancelDuoAutonomous();
              else if (LM.ChatAPI.scheduleDuoAutonomous) LM.ChatAPI.scheduleDuoAutonomous();
            }
            LM.toast('<span class="tx">' + E(T('chat.duoAuto.saved')) + '</span>', 1400);
          });
        });
      } else if (threadId === 'trio' && LM.ChatStore.setTrioAutonomousConfig) {
        const initBtn = body.querySelector('#t-trio-init');
        if (initBtn) {
          bindToggle(body, 't-trio-init', on => {
            LM.ChatStore.setTrioAutonomousConfig({ allowInitiative: on });
            if (LM.ChatAPI) {
              if (!on && LM.ChatAPI.cancelTrioAutonomous) LM.ChatAPI.cancelTrioAutonomous();
              else if (on && LM.ChatAPI.scheduleTrioAutonomous) LM.ChatAPI.scheduleTrioAutonomous();
            }
            LM.toast('<span class="tx">' + E(T('chat.trioAuto.saved')) + '</span>', 1400);
          });
        }
        body.querySelectorAll('[data-trio-freq]').forEach(btn => {
          btn.addEventListener('click', () => {
            const f = btn.dataset.trioFreq;
            body.querySelectorAll('[data-trio-freq]').forEach(x => x.classList.toggle('on', x === btn));
            LM.ChatStore.setTrioAutonomousConfig({ freq: f });
            if (LM.ChatAPI) {
              if (f === 'off' && LM.ChatAPI.cancelTrioAutonomous) LM.ChatAPI.cancelTrioAutonomous();
              else if (LM.ChatAPI.scheduleTrioAutonomous) LM.ChatAPI.scheduleTrioAutonomous();
            }
            LM.toast('<span class="tx">' + E(T('chat.trioAuto.saved')) + '</span>', 1400);
          });
        });
      } else if (isCustomGrp && LM.ChatStore.setGroupAutonomousConfig) {
        const initBtn = body.querySelector('#t-grp-init');
        if (initBtn) {
          bindToggle(body, 't-grp-init', on => {
            LM.ChatStore.setGroupAutonomousConfig(threadId, { allowInitiative: on });
            if (LM.ChatAPI) {
              if (!on && LM.ChatAPI.cancelGroupAutonomous) LM.ChatAPI.cancelGroupAutonomous(threadId);
              else if (on && LM.ChatAPI.scheduleGroupAutonomous) LM.ChatAPI.scheduleGroupAutonomous(threadId);
            }
            LM.toast('<span class="tx">' + E(T('chat.customGroupAuto.saved')) + '</span>', 1400);
          });
        }
        body.querySelectorAll('[data-grp-freq]').forEach(btn => {
          btn.addEventListener('click', () => {
            const f = btn.dataset.grpFreq;
            body.querySelectorAll('[data-grp-freq]').forEach(x => x.classList.toggle('on', x === btn));
            LM.ChatStore.setGroupAutonomousConfig(threadId, { freq: f });
            if (LM.ChatAPI) {
              if (f === 'off' && LM.ChatAPI.cancelGroupAutonomous) LM.ChatAPI.cancelGroupAutonomous(threadId);
              else if (LM.ChatAPI.scheduleGroupAutonomous) LM.ChatAPI.scheduleGroupAutonomous(threadId);
            }
            LM.toast('<span class="tx">' + E(T('chat.customGroupAuto.saved')) + '</span>', 1400);
          });
        });
      }
      body.querySelector('#tm-rename').addEventListener('click', () => openRenameThreadSheet(threadId));
      body.querySelector('#tm-pins').addEventListener('click', () => openPinnedSheet(threadId));
      body.querySelector('#tm-search').addEventListener('click', () => {
        LM.closeSheet();
        if (LM.ChatViews) LM.ChatViews.openThreadSearch(threadId);
        if (route.path === 'chat' && route.arg === threadId) {
          rerender();
        } else {
          location.hash = '#/chat/' + encodeURIComponent(threadId);
        }
        setTimeout(() => {
          const inp = document.getElementById('chat-thread-q');
          if (inp) inp.focus();
        }, 60);
      });
      body.querySelector('#tm-archive').addEventListener('click', () => {
        const nextArchived = LM.ChatStore.archiveThread(threadId, !th.archived);
        LM.closeSheet();
        LM.toast('<span class="tx">' + E(T(nextArchived ? 'chat.archive.done' : 'chat.archive.restored')) + '</span>', 1600);
        if (nextArchived && route.path === 'chat' && route.arg === threadId) {
          location.hash = '#/chat';
        }
      });
      body.querySelector('#tm-delete').addEventListener('click', async () => {
        if (LM.ChatAPI && LM.ChatAPI.isBusy(threadId)) {
          LM.toast('<span class="tx">' + E(T(inFlightKeyFor(threadId))) + '</span>', 2000);
          return;
        }
        const ok = await LM.confirm({
          title: T('chat.deleteThread.title'),
          text: E(T('chat.deleteThread.text', { name: title })),
          ok: T('common.delete')
        });
        if (!ok) return;
        LM.ChatStore.deleteThread(threadId);
        if (isAiChatThread(threadId) && LM.ChatAPI && LM.ChatAPI.clearSessionMedia) {
          LM.ChatAPI.clearSessionMedia();
        }
        if (LM.ChatViews) {
          LM.ChatViews.resetThreadSearch(threadId);
          LM.ChatViews.setFocusMessage(null);
          if (isAiChatThread(threadId)) LM.ChatViews.clearDraftAttachment();
        }
        LM.toast('<span class="tx">' + E(T('chat.deleteThread.done')) + '</span>', 1600);
        if (!isCustomGrp && route.path === 'chat' && route.arg === threadId) {
          location.hash = '#/chat';
        }
      });
      const delGrpBtn = body.querySelector('#tm-delete-group');
      if (delGrpBtn) {
        delGrpBtn.addEventListener('click', async () => {
          if (LM.ChatAPI && LM.ChatAPI.isBusy(threadId)) {
            LM.toast('<span class="tx">' + E(T(inFlightKeyFor(threadId))) + '</span>', 2000);
            return;
          }
          const ok = await LM.confirm({
            title: T('chat.deleteGroup.title'),
            text: E(T('chat.deleteGroup.text', { name: title })),
            ok: T('common.delete')
          });
          if (!ok) return;
          if (LM.ChatAPI) {
            if (LM.ChatAPI.cancelGroupGeneration) LM.ChatAPI.cancelGroupGeneration(threadId);
            if (LM.ChatAPI.clearSessionMedia) LM.ChatAPI.clearSessionMedia();
          }
          LM.ChatStore.deleteCustomGroup(threadId);
          if (LM.ChatViews) {
            LM.ChatViews.resetThreadSearch(threadId);
            LM.ChatViews.setFocusMessage(null);
            LM.ChatViews.clearDraftAttachment();
          }
          LM.toast('<span class="tx">' + E(T('chat.deleteGroup.done')) + '</span>', 1600);
          if (route.path === 'chat' && route.arg === threadId) {
            location.hash = '#/chat';
          }
        });
      }
    });
  }

  function refreshGuides() {
    const l = document.getElementById('glist'), c = document.getElementById('gchips');
    if (l) l.innerHTML = V.guideList();
    if (c) c.innerHTML = V.guideChips();
  }

  async function handleChatFileSelection(file) {
    const tid = route.arg;
    if (route.path !== 'chat' || !isAiChatThread(tid) || !LM.ChatAPI || !LM.ChatViews || !file) return;
    const res = await LM.ChatAPI.readAndValidateImageFile(file);
    if (!res.ok) {
      LM.ChatViews.setAttachError(res.error || T('chat.attach.errInvalid'));
      LM.ChatViews.refreshAttachSlot(tid);
      return;
    }
    LM.ChatViews.setDraftAttachment(res.attachment);
    LM.ChatViews.refreshAttachSlot(tid);
  }

  async function submitChatComposer() {
    if (route.path !== 'chat' || !route.arg || !LM.ChatStore || !LM.ChatStore.isValidThread(route.arg)) return;
    const inp = document.getElementById('chat-input');
    if (!inp) return;
    const text = inp.value.trim();
    const isAiThread = isAiChatThread(route.arg);
    const draftAtt = (isAiThread && LM.ChatViews && LM.ChatViews.st)
      ? LM.ChatViews.st.draftAttachment
      : null;

    if (!text && !draftAtt) return;

    if (LM.ChatViews) LM.ChatViews.setFocusMessage(null);

    if (isAiThread && LM.ChatAPI) {
      const tid = route.arg;
      const isGroup = isGroupChatThread(tid);
      if (!isGroup && LM.ChatAPI.isBusy(tid)) {
        LM.toast('<span class="tx">' + E(T(inFlightKeyFor(tid))) + '</span>', 2000);
        return;
      }
      if (draftAtt && !draftAtt.consent) {
        const cTexts = consentTextsFor(tid);
        const ok = await LM.confirm({
          title: cTexts.title,
          text: E(cTexts.text),
          ok: T('chat.attach.consentOk')
        });
        if (!ok) {
          if (LM.ChatViews) {
            LM.ChatViews.setAttachError(T('chat.attach.errConsent'));
            LM.ChatViews.refreshAttachSlot(tid);
          }
          return;
        }
        if (LM.ChatViews) LM.ChatViews.setDraftConsent(true);
      }

      const sendAtt = draftAtt ? Object.assign({}, draftAtt) : null;
      inp.value = '';
      inp.style.height = 'auto';
      if (LM.ChatViews) {
        LM.ChatViews.clearDraftAttachment();
        LM.ChatViews.refreshAttachSlot(tid);
      }
      const sendOpts = sendAtt ? { image: sendAtt, previewUrl: sendAtt.previewUrl, explicitConsent: true } : undefined;
      if (tid === 'trio') LM.ChatAPI.sendTrio(text, sendOpts);
      else if (tid === 'duo') LM.ChatAPI.sendDuo(text, sendOpts);
      else if (tid === 'sean') LM.ChatAPI.sendSean(text, sendOpts);
      else if (tid === 'chico') LM.ChatAPI.sendChico(text, sendOpts);
      else if (tid === 'barrett') LM.ChatAPI.sendBarrett(text, sendOpts);
      else LM.ChatAPI.sendThread(tid, text, sendOpts);
      const nextInp = document.getElementById('chat-input');
      if (nextInp) nextInp.focus();
      return;
    }

    if (!text) return;
    inp.value = '';
    inp.style.height = 'auto';
    LM.ChatStore.addMessage(route.arg, {
      role: 'user',
      sender: 'user',
      text: text,
      ts: Date.now()
    });
    const nextInp = document.getElementById('chat-input');
    if (nextInp) nextInp.focus();
  }

  document.addEventListener('submit', e => {
    if (e.target && e.target.id === 'chat-form') {
      e.preventDefault();
      submitChatComposer();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.getElementById('sheet-scrim') && LM.ChatViews && LM.ChatViews.isMentorProfileOpen && LM.ChatViews.isMentorProfileOpen()) {
      e.preventDefault();
      e.stopPropagation();
      LM.ChatViews.closeMentorProfile();
      return;
    }
    if (e.target && e.target.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submitChatComposer();
    } else if (e.target && e.target.id === 'chat-thread-q' && e.key === 'Enter' && LM.ChatViews && route.arg) {
      e.preventDefault();
      LM.ChatViews.stepSearchMatch(route.arg, e.shiftKey ? -1 : 1);
      LM.ChatViews.refreshFeed(route.arg);
    }
  }, true);

  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'chat-file-input') {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) handleChatFileSelection(f);
    } else if (e.target && e.target.id === 'chat-attach-consent' && LM.ChatViews) {
      LM.ChatViews.setDraftConsent(e.target.checked);
      LM.ChatViews.refreshAttachSlot(isAiChatThread(route.arg) ? route.arg : 'barrett');
    }
  });

  let chatDragDepth = 0;
  function hasDraggedFiles(e) {
    const types = e && e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    return Array.prototype.indexOf.call(types, 'Files') >= 0;
  }

  document.addEventListener('dragenter', e => {
    if (route.path !== 'chat' || !isAiChatThread(route.arg) || !hasDraggedFiles(e)) return;
    e.preventDefault();
    chatDragDepth += 1;
    const thEl = document.querySelector('.chat-thread[data-thread-id="' + route.arg + '"]');
    if (thEl) thEl.classList.add('is-dragover');
  });

  document.addEventListener('dragover', e => {
    if (route.path !== 'chat' || !isAiChatThread(route.arg) || !hasDraggedFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });

  document.addEventListener('dragleave', e => {
    if (route.path !== 'chat' || !isAiChatThread(route.arg)) return;
    if (chatDragDepth > 0) chatDragDepth -= 1;
    if (chatDragDepth === 0) {
      const thEl = document.querySelector('.chat-thread[data-thread-id="' + route.arg + '"]');
      if (thEl) thEl.classList.remove('is-dragover');
    }
  });

  document.addEventListener('drop', e => {
    chatDragDepth = 0;
    const thEl = document.querySelector('.chat-thread.is-dragover');
    if (thEl) thEl.classList.remove('is-dragover');
    if (route.path !== 'chat' || !isAiChatThread(route.arg)) return;
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    e.preventDefault();
    handleChatFileSelection(files[0]);
  });

  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'gq') {
      V.st.gf.q = e.target.value;
      const clr = document.getElementById('gq-clear');
      if (clr) clr.hidden = !V.st.gf.q;
      const l = document.getElementById('glist');
      if (l) l.innerHTML = V.guideList();
    } else if (e.target && e.target.id === 'chat-input') {
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
      if (route.path === 'chat' && route.arg === 'duo' && LM.ChatAPI && LM.ChatAPI.noteDuoUserActivity) {
        LM.ChatAPI.noteDuoUserActivity();
      } else if (route.path === 'chat' && route.arg === 'trio' && LM.ChatAPI && LM.ChatAPI.noteTrioUserActivity) {
        LM.ChatAPI.noteTrioUserActivity();
      } else if (route.path === 'chat' && LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(route.arg) && LM.ChatAPI && LM.ChatAPI.noteGroupUserActivity) {
        LM.ChatAPI.noteGroupUserActivity(route.arg);
      }
    } else if (e.target && e.target.id === 'chat-global-q' && LM.ChatViews) {
      LM.ChatViews.st.listQuery = e.target.value;
      LM.ChatViews.refreshList();
    } else if (e.target && e.target.id === 'chat-thread-q' && LM.ChatViews && route.arg) {
      LM.ChatViews.st.search.open = true;
      LM.ChatViews.st.search.threadId = route.arg;
      LM.ChatViews.st.search.q = e.target.value;
      LM.ChatViews.st.search.activeIdx = 0;
      LM.ChatViews.setFocusMessage(null);
      LM.ChatViews.refreshFeed(route.arg);
    }
  });

  /* ───────── boot ───────── */
  async function boot() {
    const rep = await LM.Store.boot();
    if (LM.ChatStore) LM.ChatStore.get();
    LM.I18n.init();
    syncLangChrome();
    applyAppearance();
    await refreshPhotos();
    LM.Game.ensureToday();
    window.__bootReport = rep;
    if (rep.migrated) LM.toast('<span class="tx">' + E(T('migrate.done')) + '</span>', 3500);
    if (rep.error) LM.toast('<span class="tx">' + E(T('migrate.failed', { msg: rep.error })) + '</span>', 8000);
    if (rep.corrupt) LM.toast('<span class="tx">' + E(T('migrate.corrupt')) + '</span>', 6000);

    let lastSettings = JSON.stringify(LM.Store.get().settings.appearance);
    LM.Store.subscribe(() => {
      const cur = JSON.stringify(LM.Store.get().settings.appearance);
      if (cur !== lastSettings) { lastSettings = cur; applyAppearance(); }
      // don't wipe the guide search box while typing
      const ae = document.activeElement;
      if (ae && ae.id === 'gq') { refreshGuides(); return; }
      rerender();
    });
    if (LM.ChatStore) {
      LM.ChatStore.subscribe(() => {
        if (route.path === 'chat') {
          const ae = document.activeElement;
          if (ae && ae.id === 'chat-global-q' && LM.ChatViews) { LM.ChatViews.refreshList(); return; }
          if (ae && ae.id === 'chat-thread-q' && route.arg && LM.ChatViews) { LM.ChatViews.refreshFeed(route.arg); return; }
          rerender();
        } else {
          const activeNav = route.path === 'tasks' ? 'home'
            : (route.path === 'guide' || route.path === 'practice') ? 'guides'
            : route.path;
          renderNav(activeNav);
        }
      });
    }
    if (LM.PlanStore) {
      LM.PlanStore.subscribe(() => {
        if (route.path === 'home' || route.path === 'tasks' || route.path === 'progress' || route.path === 'chat') {
          rerender();
        }
      });
    }

    window.addEventListener('hashchange', navigate);
    window.addEventListener('popstate', () => {
      if (LM.ChatViews && LM.ChatViews.isMentorProfileOpen && LM.ChatViews.isMentorProfileOpen()) {
        const st = window.history && window.history.state;
        if (!st || st.ascendOverlay !== 'mentor-profile') {
          LM.ChatViews.closeMentorProfile({ fromPopstate: true });
        }
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        const before = LM.Store.get().daily.date;
        LM.Game.ensureToday();
        if (LM.PlanStore && LM.PlanStore.refreshLifecycle) LM.PlanStore.refreshLifecycle();
        if (before !== LM.Store.get().daily.date) rerender();
        else updatePracticeDOM();
      }
    });
    // midnight rollover while the app stays open + reminders
    setInterval(() => {
      if (LM.Store.get().daily.date !== LM.Game.dateKey()) LM.Game.ensureToday();
      if (LM.PlanStore && LM.PlanStore.refreshLifecycle) LM.PlanStore.refreshLifecycle();
      reminderTick();
    }, 30000);

    if (!location.hash) location.hash = '#/home';
    navigate();
    reminderTick();
  }

  window.addEventListener('error', e => console.error('ASCEND error:', e.message));
  boot();
})();
