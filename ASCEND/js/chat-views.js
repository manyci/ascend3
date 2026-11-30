/* ASCEND — Stage 2: Chat UI views (thread list, global/thread search, pins, archive, context triggers). */
window.LM = window.LM || {};

(function () {
  const E = LM.esc, I = LM.icon, T = LM.t;

  const st = {
    listQuery: '',
    archiveOpen: false,
    search: {
      open: false,
      threadId: '',
      q: '',
      activeIdx: 0
    },
    focusMsgId: null,
    draftAttachment: null,
    attachError: '',
    profileOverlay: {
      mentorId: null,
      sourceThreadId: null,
      savedFeedScrollTop: null,
      pushedHistory: false,
      closingHistory: false
    }
  };

  function formatAttachmentMeta(att) {
    if (!att) return { fmt: 'IMG', kb: 1 };
    const m = String(att.mimeType || '').toLowerCase();
    const fmt = m === 'image/png' ? 'PNG' : m === 'image/webp' ? 'WEBP' : 'JPEG';
    const kb = Math.max(1, Math.round((Number(att.sizeBytes) || 1024) / 1024));
    return { fmt: fmt, kb: kb };
  }

  function messagePreviewSnippet(msg) {
    if (!msg) return '';
    if (msg.text) return msg.text;
    if (msg.attachment && msg.attachment.kind === 'image') return '[' + T('chat.attach.photoTag') + ']';
    return '';
  }

  function dateKeyOf(ts) {
    return LM.Game.dateKey(new Date(ts));
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat(LM.I18n.locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch (e) {
      const d = new Date(ts);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }

  function formatListTime(ts) {
    if (!ts) return '';
    const today = LM.Game.dateKey();
    const k = dateKeyOf(ts);
    if (k === today) return formatTime(ts);
    return LM.dateLabel(k);
  }

  function formatGroupNames(members) {
    const ids = Array.isArray(members) ? members : [];
    const names = ids.map(id => {
      const m = LM.CHAT_CHARS && LM.CHAT_CHARS[id];
      return m ? T(m.nameKey) : id;
    });
    if (names.length <= 1) return names[0] || '';
    const sep = (LM.I18n && LM.I18n.lang && LM.I18n.lang() === 'ru') ? ' и ' : ' & ';
    if (names.length === 2) return names[0] + sep + names[1];
    return names.slice(0, -1).join(', ') + sep + names[names.length - 1];
  }

  function metaRoleText(meta) {
    if (!meta) return '';
    return meta.roleKey ? T(meta.roleKey) : String(meta.roleText || '');
  }

  function metaDescText(meta) {
    if (!meta) return '';
    return meta.descKey ? T(meta.descKey) : String(meta.descText || '');
  }

  function avatarMarkup(charMeta, sizeCls) {
    if (charMeta && charMeta.isCustomGroup && Array.isArray(charMeta.members) && charMeta.members.length >= 2) {
      const members = charMeta.members.slice(0, 3);
      return '<span class="chat-av ' + (sizeCls || '') + ' chat-av-group chat-av-group-cnt-' + members.length + '">' +
        '<span class="chat-av-group-grid">' +
          members.map(id => {
            const cm = (LM.CHAT_CHARS && LM.CHAT_CHARS[id]) || LM.CHAT_CHARS.barrett;
            return '<span class="chat-av-group-cell chat-av-group-' + E(cm.accent) + '">' +
              '<img src="' + E(cm.avatar) + '" alt="' + E(T(cm.nameKey)) + '" loading="lazy">' +
            '</span>';
          }).join('') +
        '</span>' +
      '</span>';
    }
    const altText = charMeta && charMeta.nameKey ? T(charMeta.nameKey) : ((charMeta && charMeta.title) || '');
    return '<span class="chat-av ' + (sizeCls || '') + ' chat-av-' + E((charMeta && charMeta.accent) || 'barrett') + '">' +
      '<img src="' + E((charMeta && charMeta.avatar) || '') + '" alt="' + E(altText) + '" loading="lazy">' +
    '</span>';
  }

  function senderBadgeName(msg) {
    if (msg.sender === 'chico') return T('chat.char.chico.name');
    if (msg.sender === 'sean') return T('chat.char.sean.name');
    if (msg.sender === 'barrett') return T('chat.char.barrett.name');
    return '';
  }

  function senderAvatar(msg, fallbackMeta) {
    if (msg.sender === 'chico') return LM.CHAT_CHARS.chico;
    if (msg.sender === 'sean') return LM.CHAT_CHARS.sean;
    if (msg.sender === 'barrett') return LM.CHAT_CHARS.barrett;
    return fallbackMeta;
  }

  function highlightText(rawText, query, isActive) {
    const text = String(rawText == null ? '' : rawText);
    const q = String(query || '').trim();
    if (!q) return E(text);
    const lowerText = text.toLowerCase();
    const lowerQ = q.toLowerCase();
    let idx = lowerText.indexOf(lowerQ);
    if (idx < 0) return E(text);
    let out = '';
    let pos = 0;
    const cls = isActive ? 'chat-hl active' : 'chat-hl';
    while (idx >= 0) {
      if (idx > pos) out += E(text.slice(pos, idx));
      out += '<mark class="' + cls + '">' + E(text.slice(idx, idx + q.length)) + '</mark>';
      pos = idx + q.length;
      idx = lowerText.indexOf(lowerQ, pos);
    }
    if (pos < text.length) out += E(text.slice(pos));
    return out;
  }

  function snippetAround(rawText, query) {
    const text = String(rawText || '').replace(/\s+/g, ' ').trim();
    const q = String(query || '').trim();
    if (!q || text.length <= 130) return text;
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return text.slice(0, 128) + '…';
    const start = Math.max(0, idx - 36);
    const end = Math.min(text.length, idx + q.length + 76);
    return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function renderFollowUps(items, cls) {
    if (!items || !items.length) return '';
    return '<div class="' + (cls || 'chat-followups') + '">' +
      items.map(text =>
        '<button type="button" class="chat-chip" data-act="chat-followup" data-prompt="' + E(text) + '" aria-label="' + E(T('chat.followupAria', { prompt: text })) + '">' + E(text) + '</button>'
      ).join('') +
    '</div>';
  }

  function renderMentorProfileHtml(profile, opts) {
    if (!profile) return '';
    opts = opts || {};
    const initial = E((profile.displayName || profile.shortName || '?').trim().charAt(0).toUpperCase() || '?');
    const photoSrc = profile.photo || profile.avatar || '';
    const fallbackSrc = profile.avatar && profile.avatar !== photoSrc ? profile.avatar : '';
    const onErrAttr = fallbackSrc
      ? ' onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + E(fallbackSrc) + '\';}else{this.style.display=\'none\';this.parentNode.classList.add(\'no-photo\');}"'
      : ' onerror="this.style.display=\'none\';this.parentNode.classList.add(\'no-photo\');"';

    const specsHtml = (profile.specializations || []).length
      ? '<section class="mentor-prof-card">' +
          '<h2 class="mentor-prof-sec-title">' + E(T('chat.profile.section.specializations')) + '</h2>' +
          '<ul class="mentor-prof-spec-list">' +
            profile.specializations.map(item =>
              '<li class="mentor-prof-spec-item">' + I('check', { size: 14 }) + '<span>' + E(item) + '</span></li>'
            ).join('') +
          '</ul>' +
        '</section>'
      : '';

    const principlesHtml = (profile.principles || []).length
      ? '<section class="mentor-prof-card">' +
          '<h2 class="mentor-prof-sec-title">' + E(T('chat.profile.section.principles')) + '</h2>' +
          '<ol class="mentor-prof-principles">' +
            profile.principles.map((item, idx) =>
              '<li class="mentor-prof-principle">' +
                '<span class="mentor-prof-pidx">' + String(idx + 1).padStart(2, '0') + '</span>' +
                '<span class="mentor-prof-ptxt">' + E(item) + '</span>' +
              '</li>'
            ).join('') +
          '</ol>' +
        '</section>'
      : '';

    const charMeta = (LM.CHAT_CHARS && LM.CHAT_CHARS[profile.id]) || { avatar: profile.avatar || photoSrc, accent: profile.accent || profile.id, nameKey: 'chat.char.' + profile.id + '.name' };
    const openedFromOtherThread = Boolean(opts.sourceThreadId && opts.sourceThreadId !== profile.id);
    const isCustomGroupSource = Boolean(opts.sourceThreadId && LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(opts.sourceThreadId));
    const backBtnText = isCustomGroupSource
      ? T('chat.profile.backToGroup', { name: LM.ChatStore.getThreadTitle(opts.sourceThreadId) })
      : T(opts.sourceThreadId === 'trio' ? 'chat.profile.backToTrio' : 'chat.profile.backToDuo');
    const ctaHtml = openedFromOtherThread
      ? '<button type="button" class="btn mentor-prof-cta" id="mentor-profile-open-chat" data-act="open-mentor-chat" data-mentor-id="' + E(profile.id) + '">' +
          I('chat', { size: 17 }) +
          '<span>' + E(T('chat.profile.openPersonalChat', { name: profile.shortName || profile.displayName })) + '</span>' +
        '</button>' +
        '<button type="button" class="btn ghost mentor-prof-cta mentor-prof-cta-sec" data-act="close-mentor-profile">' +
          '<span>' + E(backBtnText) + '</span>' +
        '</button>'
      : '<button type="button" class="btn mentor-prof-cta" data-act="close-mentor-profile">' +
          I('chat', { size: 17 }) +
          '<span>' + E(T('chat.profile.backToChat')) + '</span>' +
        '</button>';

    return '<div class="mentor-prof-shell chat-theme-' + E(profile.accent || 'barrett') + '">' +
      '<div class="mentor-prof-topbar">' +
        '<button type="button" class="backbtn mentor-prof-back" id="mentor-profile-back" data-act="close-mentor-profile" aria-label="' + E(T('chat.profile.backAria')) + '">' +
          I('back') +
          '<span>' + E(T('chat.profile.backLabel')) + '</span>' +
        '</button>' +
        '<span class="mentor-prof-topbar-title">' + E(profile.displayName) + '</span>' +
        '<span class="mentor-prof-topbar-spacer" aria-hidden="true"></span>' +
      '</div>' +
      '<div class="mentor-prof-hero">' +
        '<div class="mentor-prof-hero-fallback" aria-hidden="true">' + initial + '</div>' +
        (photoSrc
          ? '<img class="mentor-prof-photo" src="' + E(photoSrc) + '" alt="' + E(profile.displayName) + '"' + onErrAttr + '>'
          : '') +
        '<div class="mentor-prof-hero-fade" aria-hidden="true"></div>' +
      '</div>' +
      '<div class="mentor-prof-body">' +
        '<div class="mentor-prof-ident">' +
          '<div class="mentor-prof-ident-row">' +
            avatarMarkup(charMeta, 'md') +
            '<div class="mentor-prof-ident-txt">' +
              '<h1 class="mentor-prof-name">' + E(profile.displayName) + '</h1>' +
              '<p class="mentor-prof-status">' + E(profile.status) + '</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<section class="mentor-prof-card">' +
          '<h2 class="mentor-prof-sec-title">' + E(T('chat.profile.section.about')) + '</h2>' +
          '<p class="mentor-prof-copy">' + E(profile.personality) + '</p>' +
          '<h3 class="mentor-prof-sub-title">' + E(T('chat.profile.section.bio')) + '</h3>' +
          '<p class="mentor-prof-copy dim-copy">' + E(profile.bio) + '</p>' +
        '</section>' +
        (profile.quote
          ? '<blockquote class="mentor-prof-quote" aria-label="' + E(T('chat.profile.section.quote')) + '">' +
              '<span class="mentor-prof-qmark" aria-hidden="true">“</span>' +
              '<p class="mentor-prof-qtext">' + E(profile.quote) + '</p>' +
            '</blockquote>'
          : '') +
        (profile.interestsLine
          ? '<section class="mentor-prof-card">' +
              '<h2 class="mentor-prof-sec-title">' + E(T('chat.profile.section.interests')) + '</h2>' +
              '<p class="mentor-prof-interests">' + E(profile.interestsLine) + '</p>' +
            '</section>'
          : '') +
        specsHtml +
        principlesHtml +
        '<div class="mentor-prof-cta-wrap">' + ctaHtml + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderThreadRow(item, opts) {
    opts = opts || {};
    const m = item.meta;
    const isGroup = item.id === 'duo' || item.id === 'trio' || Boolean(item.isCustomGroup);
    const last = item.lastMessage;
    const busy = !!(LM.ChatAPI && LM.ChatAPI.isBusy(item.id));
    const preview = busy
      ? T('chat.typingPreview')
      : last
        ? ((last.status === 'error' ? T('chat.errorPreview') + ': ' : (last.role === 'user' ? T('chat.youPrefix') + ': ' : (isGroup ? senderBadgeName(last) + ': ' : ''))) + messagePreviewSnippet(last))
        : T('chat.noMessagesYet');
    const timeStr = last ? formatListTime(last.ts) : '';
    const unreadHtml = item.unread > 0
      ? '<span class="chat-unread" aria-label="' + E(T('chat.unreadAria', { n: item.unread })) + '">' + (item.unread > 99 ? '99+' : item.unread) + '</span>'
      : '';
    const pinBadge = item.pinnedCount > 0
      ? '<span class="chat-row-pin" aria-label="' + E(T('chat.pin.barLabel', { n: item.pinnedCount })) + '">' + I('pin', { size: 11 }) + '<span>' + item.pinnedCount + '</span></span>'
      : '';
    const archBadge = item.archived
      ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>'
      : '';
    const restoreBtn = opts.showRestore && item.archived
      ? '<button type="button" class="chat-row-restore" data-act="thread-restore" data-thread-id="' + E(item.id) + '" aria-label="' + E(T('chat.menu.restore')) + '">' + I('restore', { size: 14 }) + '</button>'
      : '';

    return '<div class="card chat-row chat-theme-' + E(m.accent) + (item.isCustomGroup ? ' is-custom-group' : '') + (item.archived ? ' is-archived' : '') + '" data-chat-id="' + E(item.id) + '">' +
      '<a class="chat-row-main" href="#/chat/' + E(item.id) + '">' +
        avatarMarkup(m, 'md') +
        '<div class="chat-row-body">' +
          '<div class="chat-row-top">' +
            '<span class="chat-row-title-wrap"><span class="chat-row-name">' + E(item.title) + '</span>' + archBadge + pinBadge + '</span>' +
            '<span class="chat-row-time">' + E(timeStr) + '</span>' +
          '</div>' +
          '<div class="chat-row-role">' + E(metaRoleText(m)) + '</div>' +
          '<div class="chat-row-foot">' +
            '<span class="chat-row-prev' + (busy ? ' typing' : (!last ? ' muted' : (last.status === 'error' ? ' is-error' : ''))) + '">' + E(preview) + '</span>' +
            unreadHtml +
          '</div>' +
        '</div>' +
      '</a>' +
      '<div class="chat-row-actions">' +
        restoreBtn +
        '<button type="button" class="chat-row-menu" data-act="thread-menu" data-thread-id="' + E(item.id) + '" aria-label="' + E(T('chat.threadMenuAria')) + '">' + I('dots', { size: 17 }) + '</button>' +
      '</div>' +
    '</div>';
  }

  function presetsVisible() {
    return !(LM.ChatStore && LM.ChatStore.getShowPresets && LM.ChatStore.getShowPresets() === false);
  }

  function listBodyHtml() {
    const showPresets = presetsVisible();
    const allThreads = LM.ChatStore.listThreads();
    const threads = showPresets
      ? allThreads
      : allThreads.filter(item => item.id !== 'duo' && item.id !== 'trio');
    const q = String(st.listQuery || '').trim();
    const ql = q.toLowerCase();

    if (ql) {
      const matchedThreads = threads.filter(item =>
        item.title.toLowerCase().indexOf(ql) >= 0 ||
        metaRoleText(item.meta).toLowerCase().indexOf(ql) >= 0 ||
        (item.lastMessage && item.lastMessage.text.toLowerCase().indexOf(ql) >= 0)
      );
      const rawHits = LM.ChatStore.searchMessages(q, { includeArchived: true });
      const hits = showPresets
        ? rawHits
        : rawHits.filter(hit => hit.threadId !== 'duo' && hit.threadId !== 'trio');
      if (!matchedThreads.length && !hits.length) {
        return '<div class="empty"><b>' + E(T('guides.emptySearchTitle')) + '</b>' + E(T('chat.search.noResults')) + '</div>';
      }
      let out = '';
      if (matchedThreads.length) {
        out += '<div class="chat-sec-lbl">' + E(T('chat.search.dialogsTitle', { n: matchedThreads.length })) + '</div>' +
          '<div class="chat-list" id="chat-list">' +
            matchedThreads.map(item => renderThreadRow(item, { showRestore: true })).join('') +
          '</div>';
      }
      if (hits.length) {
        out += '<div class="chat-sec-lbl">' + E(T('chat.search.resultsTitle', { n: hits.length })) + '</div>' +
          '<div class="chat-hits">' +
            hits.slice(-40).reverse().map(hit => {
              const title = LM.ChatStore.getThreadTitle(hit.threadId);
              const meta = (LM.ChatStore.getThreadMeta && LM.ChatStore.getThreadMeta(hit.threadId)) || LM.CHAT_CHARS.barrett;
              const th = LM.ChatStore.getThread(hit.threadId);
              const snippet = snippetAround(hit.msg.text, q);
              return '<a class="card chat-hit" href="#/chat/' + E(hit.threadId) + '?focus=' + encodeURIComponent(hit.msg.id) + '" data-chat-id="' + E(hit.threadId) + '" data-msg-id="' + E(hit.msg.id) + '">' +
                avatarMarkup(meta, 'sm') +
                '<div class="chat-hit-body">' +
                  '<div class="chat-hit-top">' +
                    '<span class="chat-hit-name">' + E(title) + (th && th.archived ? ' <span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') + '</span>' +
                    '<span class="chat-row-time">' + E(formatListTime(hit.msg.ts)) + '</span>' +
                  '</div>' +
                  '<div class="chat-hit-txt">' + highlightText(snippet, q, false) + '</div>' +
                '</div>' +
              '</a>';
            }).join('') +
          '</div>';
      }
      return out;
    }

    const active = threads.filter(item => !item.archived);
    const archived = threads.filter(item => item.archived);

    let out = '';
    if (active.length) {
      out += '<div class="chat-list" id="chat-list">' +
        active.map(item => renderThreadRow(item, { showRestore: false })).join('') +
      '</div>';
    } else {
      out += '<div class="empty"><b>' + E(T('chat.archive.allArchivedTitle')) + '</b>' + E(T('chat.archive.allArchivedBody')) + '</div>';
    }

    if (archived.length) {
      const open = st.archiveOpen || active.length === 0;
      out += '<div class="chat-archive-sec">' +
        '<button type="button" class="chat-archive-toggle' + (open ? ' open' : '') + '" id="chat-archived-toggle" data-act="chat-toggle-archive" aria-expanded="' + open + '">' +
          '<span class="chat-archive-lbl">' + I('archive', { size: 15 }) + '<span>' + E(T('chat.archive.section', { n: archived.length })) + '</span></span>' +
          '<span class="chat-archive-chev">' + I('chevron', { size: 16 }) + '</span>' +
        '</button>' +
        (open
          ? '<div class="chat-list chat-archive-list" id="chat-archive-list">' +
              archived.map(item => renderThreadRow(item, { showRestore: true })).join('') +
            '</div>'
          : '') +
      '</div>';
    }

    return out;
  }

  function getThreadSearchMatches(threadId, msgs) {
    if (!st.search.open || st.search.threadId !== threadId) return [];
    const ql = String(st.search.q || '').trim().toLowerCase();
    if (!ql) return [];
    return (msgs || [])
      .filter(m => m && typeof m.text === 'string' && m.text.toLowerCase().indexOf(ql) >= 0)
      .map(m => m.id);
  }

  function searchMetaLabel(threadId, msgs) {
    if (!st.search.open || st.search.threadId !== threadId) return '';
    const q = String(st.search.q || '').trim();
    if (!q) return '';
    const matches = getThreadSearchMatches(threadId, msgs);
    if (!matches.length) return T('chat.search.noMatches');
    const idx = Math.max(0, Math.min(st.search.activeIdx || 0, matches.length - 1));
    return T('chat.search.matchCount', { cur: idx + 1, total: matches.length });
  }

  function feedHtml(threadId) {
    const meta = (LM.ChatStore.getThreadMeta && LM.ChatStore.getThreadMeta(threadId)) || LM.CHAT_CHARS[threadId] || LM.CHAT_CHARS.barrett;
    const isCustomGrp = Boolean(meta && meta.isCustomGroup);
    const isGroup = threadId === 'duo' || threadId === 'trio' || isCustomGrp;
    const th = LM.ChatStore.getThread(threadId);
    const msgs = th ? th.messages : [];
    const pinnedSet = new Set(th && Array.isArray(th.pinnedIds) ? th.pinnedIds : []);
    const isBusy = !!(LM.ChatAPI && LM.ChatAPI.isBusy(threadId));
    const searchActive = st.search.open && st.search.threadId === threadId && String(st.search.q || '').trim().length > 0;
    const searchQuery = searchActive ? String(st.search.q || '').trim() : '';
    const matches = searchActive ? getThreadSearchMatches(threadId, msgs) : [];
    if (matches.length) {
      st.search.activeIdx = Math.max(0, Math.min(st.search.activeIdx || 0, matches.length - 1));
    } else {
      st.search.activeIdx = 0;
    }
    const activeMatchId = matches.length ? matches[st.search.activeIdx] : null;
    const highlightMsgId = st.focusMsgId || activeMatchId;

    let body = '';
    if (!msgs.length) {
      const hintText = isCustomGrp
        ? T('chat.customGroup.hint', { members: formatGroupNames(meta.members) })
        : threadId === 'barrett'
          ? T('chat.foundationHint')
          : threadId === 'chico'
            ? T('chat.chicoHint')
            : threadId === 'sean'
              ? T('chat.seanHint')
              : threadId === 'trio'
                ? T('chat.trioHint')
                : T('chat.duoHint');
      const starterKeys = isCustomGrp
        ? ['chat.customGroupStarter.1', 'chat.customGroupStarter.2', 'chat.customGroupStarter.3']
        : threadId === 'barrett'
          ? ['chat.starter.1', 'chat.starter.2', 'chat.starter.3']
          : threadId === 'chico'
            ? ['chat.chicoStarter.1', 'chat.chicoStarter.2', 'chat.chicoStarter.3']
            : threadId === 'sean'
              ? ['chat.seanStarter.1', 'chat.seanStarter.2', 'chat.seanStarter.3']
              : threadId === 'trio'
                ? ['chat.trioStarter.1', 'chat.trioStarter.2', 'chat.trioStarter.3']
                : ['chat.duoStarter.1', 'chat.duoStarter.2', 'chat.duoStarter.3'];
      const startersHtml = starterKeys
        ? '<div class="chat-starters">' +
            starterKeys.map(k =>
              '<button type="button" class="chat-chip" data-act="chat-starter" data-prompt="' + E(T(k)) + '">' + E(T(k)) + '</button>'
            ).join('') +
          '</div>'
        : '';
      body = '<div class="chat-empty-state">' +
        avatarMarkup(meta, 'lg') +
        '<h2 class="chat-empty-title">' + E(LM.ChatStore.getThreadTitle(threadId)) + '</h2>' +
        '<p class="chat-empty-role">' + E(metaRoleText(meta)) + '</p>' +
        '<p class="chat-empty-desc">' + E(metaDescText(meta)) + '</p>' +
        '<div class="chat-stage-pill">' + E(hintText) + '</div>' +
        startersHtml +
      '</div>';
    } else {
      let lastDateKey = '';
      body = msgs.map((msg, idx) => {
        const dk = dateKeyOf(msg.ts);
        let sep = '';
        if (dk !== lastDateKey) {
          lastDateKey = dk;
          sep = '<div class="chat-date-sep"><span>' + E(LM.dateLabel(dk)) + '</span></div>';
        }
        const isPinned = pinnedSet.has(msg.id);
        const isFocused = highlightMsgId && highlightMsgId === msg.id;
        const isMatched = searchActive && matches.indexOf(msg.id) >= 0;
        const editedSpan = msg.editedAt
          ? '<span class="chat-edited-tag">' + E(T('chat.editedTag')) + '</span>'
          : '';
        const pinSpan = isPinned
          ? '<span class="chat-pin-tag" title="' + E(T('chat.pinnedTag')) + '">' + I('pin', { size: 11 }) + '</span>'
          : '';
        const textHtml = highlightText(msg.text, searchQuery, activeMatchId === msg.id);
        const menuBtn = msg.status !== 'sending'
          ? '<button type="button" class="chat-msg-more" data-act="msg-menu" data-msg-id="' + E(msg.id) + '" aria-label="' + E(T('chat.msgMenuAria')) + '">' + I('dots', { size: 14 }) + '</button>'
          : '';

        if (msg.role === 'user') {
          const isErr = msg.status === 'error';
          const isSending = msg.status === 'sending';
          const isPartial = isErr && Boolean(msg.error && msg.error.partialSuccess);
          const fallbackErrKey = isCustomGrp
            ? 'chat.err.groupGeneric'
            : (threadId === 'trio' ? 'chat.err.trioGeneric' : (threadId === 'duo' ? 'chat.err.duoGeneric' : (threadId === 'sean' ? 'chat.err.seanGeneric' : (threadId === 'chico' ? 'chat.err.chicoGeneric' : 'chat.err.generic'))));
          const errMsg = isErr ? ((msg.error && msg.error.message) || T(fallbackErrKey)) : '';
          const canRetry = isErr && (!msg.error || msg.error.retryable !== false);
          const errHtml = isErr
            ? '<div class="chat-err-box' + (isPartial ? ' is-partial' : '') + '" role="alert">' +
                '<span class="chat-err-txt">' + I('warning', { size: 14 }) + '<span>' + E(errMsg) + '</span></span>' +
                (canRetry
                  ? '<button type="button" class="chat-retry-btn" data-act="chat-retry" data-msg-id="' + E(msg.id) + '" aria-label="' + E(T('chat.retryAria')) + '"' + (isBusy ? ' disabled' : '') + '>' + I('refresh', { size: 13 }) + '<span>' + E(T('chat.retry')) + '</span></button>'
                  : '') +
              '</div>'
            : '';
          const statusSpan = isSending
            ? '<span class="chat-status sending">' + E(T('chat.sendingStatus')) + '</span>'
            : '';
          let attachHtml = '';
          if (msg.attachment && msg.attachment.kind === 'image') {
            const ramPreview = LM.ChatAPI && LM.ChatAPI.getSessionPreview ? LM.ChatAPI.getSessionPreview(msg.id) : '';
            if (ramPreview) {
              attachHtml = '<div class="chat-msg-media"><img class="chat-msg-img" src="' + E(ramPreview) + '" alt="' + E(T('chat.attach.photoTag')) + '"></div>';
            } else {
              const info = formatAttachmentMeta(msg.attachment);
              attachHtml = '<div class="chat-msg-file">' + I('image', { size: 14 }) + '<span>' + E(T('chat.attach.sentBadge', info)) + '</span></div>';
            }
          }
          const txtBlock = msg.text ? ('<div class="chat-txt">' + textHtml + '</div>') : '';
          return sep +
            '<div class="chat-msg out' + (isSending ? ' is-sending' : '') + (isErr ? ' is-error' : '') + (isPinned ? ' is-pinned' : '') + (isMatched ? ' is-match' : '') + (isFocused ? ' is-focused' : '') + '" data-msg-id="' + E(msg.id) + '">' +
              '<div class="chat-out-col">' +
                '<div class="chat-bubble out">' +
                  attachHtml +
                  txtBlock +
                  '<div class="chat-meta">' + pinSpan + editedSpan + statusSpan + '<span class="chat-time">' + E(formatTime(msg.ts)) + '</span>' + menuBtn + '</div>' +
                '</div>' +
                errHtml +
              '</div>' +
            '</div>';
        }

        const avMeta = senderAvatar(msg, meta);
        const sName = senderBadgeName(msg);
        const isLast = idx === msgs.length - 1;
        const fallbackHtml = msg.fallbackUsed === true
          ? '<div class="chat-fallback-note" role="note">' + I('info', { size: 12 }) + '<span>' + E(T('chat.fallbackNotice')) + '</span></div>'
          : '';
        const followUpsHtml = (isLast && !isBusy && LM.ChatStore.isValidThread(threadId) && msg.followUps && msg.followUps.length)
          ? renderFollowUps(msg.followUps, 'chat-followups')
          : '';
        const clickableMentor = isGroup && (msg.sender === 'barrett' || msg.sender === 'chico' || msg.sender === 'sean');
        const avBlock = clickableMentor
          ? '<button type="button" class="chat-msg-av-btn" data-act="duo-mentor-profile" data-mentor-id="' + E(msg.sender) + '" aria-label="' + E(T('chat.profile.openAria', { name: sName })) + '">' + avatarMarkup(avMeta, 'sm') + '</button>'
          : avatarMarkup(avMeta, 'sm');
        const senderBlock = clickableMentor
          ? '<button type="button" class="chat-sender chat-sender-btn" data-act="duo-mentor-profile" data-mentor-id="' + E(msg.sender) + '">' + E(sName) + '</button>'
          : '<span class="chat-sender">' + E(sName) + '</span>';
        const autoTag = msg.autonomous === true
          ? '<span class="chat-auto-tag">' + E(T('chat.duoAutoTag')) + '</span>'
          : '';
        const isPlanProposal = msg.kind === 'plan_proposal' && msg.planMeta && LM.PlanViews && LM.PlanViews.renderChatProposalCard;
        const msgBodyHtml = isPlanProposal
          ? LM.PlanViews.renderChatProposalCard(msg, threadId)
          : ('<div class="chat-txt">' + textHtml + '</div>');
        return sep +
          '<div class="chat-msg in chat-msg-enter chat-sender-' + E(avMeta.accent) + (isPlanProposal ? ' is-plan-msg' : '') + (isPinned ? ' is-pinned' : '') + (isMatched ? ' is-match' : '') + (isFocused ? ' is-focused' : '') + '" data-msg-id="' + E(msg.id) + '">' +
            avBlock +
            '<div class="chat-in-col">' +
              '<div class="chat-bubble in' + (isPlanProposal ? ' has-plan-card' : '') + '">' +
                '<div class="chat-bubble-top">' +
                  '<span class="chat-sender-wrap">' + senderBlock + autoTag + '</span>' +
                  menuBtn +
                '</div>' +
                msgBodyHtml +
                fallbackHtml +
                '<div class="chat-meta">' + pinSpan + editedSpan + '<span class="chat-time">' + E(formatTime(msg.ts)) + '</span></div>' +
              '</div>' +
              followUpsHtml +
            '</div>' +
          '</div>';
      }).join('');
    }

    if (isBusy && (threadId === 'barrett' || threadId === 'chico' || threadId === 'sean')) {
      const typingChar = LM.CHAT_CHARS[threadId] || LM.CHAT_CHARS.barrett;
      const typingLbl = threadId === 'chico'
        ? T('chat.chicoTypingLabel')
        : (threadId === 'sean' ? T('chat.seanTypingLabel') : T('chat.typingLabel'));
      body += '<div class="chat-msg in chat-typing chat-sender-' + E(threadId) + '" id="chat-typing" aria-live="polite">' +
        avatarMarkup(typingChar, 'sm') +
        '<div class="chat-bubble in chat-bubble-typing">' +
          '<div class="chat-sender">' + E(T('chat.char.' + threadId + '.name')) + '</div>' +
          '<div class="chat-typing-row">' +
            '<span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
            '<span class="chat-typing-txt">' + E(typingLbl) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    } else if (isBusy && isGroup) {
      const pending = LM.ChatAPI && LM.ChatAPI.pendingInfo ? LM.ChatAPI.pendingInfo(threadId) : null;
      const defaultTargets = threadId === 'duo'
        ? ['barrett', 'chico']
        : (LM.ChatStore.getGroupMembers ? LM.ChatStore.getGroupMembers(threadId) : ['barrett', 'chico', 'sean']);
      const targets = (pending && Array.isArray(pending.targets) && pending.targets.length)
        ? pending.targets
        : defaultTargets;
      const validSpeaker = pending && (pending.activeSpeaker === 'barrett' || pending.activeSpeaker === 'chico' || pending.activeSpeaker === 'sean');
      const activeSpeaker = validSpeaker ? pending.activeSpeaker : (targets[0] || 'barrett');
      const typingChar = LM.CHAT_CHARS[activeSpeaker] || LM.CHAT_CHARS.barrett;
      const typingLbl = activeSpeaker === 'chico'
        ? T('chat.chicoTypingLabel')
        : (activeSpeaker === 'sean' ? T('chat.seanTypingLabel') : T('chat.typingLabel'));
      body += '<div class="chat-duo-typing" id="chat-typing" aria-live="polite">' +
        '<div class="chat-msg in chat-typing chat-msg-enter chat-sender-' + E(activeSpeaker) + '" data-typing-sender="' + E(activeSpeaker) + '">' +
          avatarMarkup(typingChar, 'sm') +
          '<div class="chat-bubble in chat-bubble-typing">' +
            '<div class="chat-sender">' + E(T('chat.char.' + activeSpeaker + '.name')) + '</div>' +
            '<div class="chat-typing-row">' +
              '<span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
              '<span class="chat-typing-txt">' + E(typingLbl) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }
    return body;
  }

  function renderAttachSlotHtml(threadId) {
    if (!LM.ChatStore.isValidThread(threadId)) return '';
    let out = '';
    if (st.attachError) {
      out += '<div class="chat-attach-err" id="chat-attach-err" role="alert">' +
        I('warning', { size: 14 }) +
        '<span>' + E(st.attachError) + '</span>' +
      '</div>';
    }
    if (st.draftAttachment) {
      const att = st.draftAttachment;
      const meta = formatAttachmentMeta(att);
      const label = att.name ? (att.name + ' · ' + meta.fmt + ' · ' + meta.kb + ' KB') : (T('chat.attach.photoTag') + ' · ' + meta.fmt + ' · ' + meta.kb + ' KB');
      out += '<div class="chat-attach-preview" id="chat-attach-preview">' +
        '<div class="chat-attach-row">' +
          (att.previewUrl ? '<img class="chat-attach-thumb" src="' + E(att.previewUrl) + '" alt="' + E(T('chat.attach.photoTag')) + '">' : '<div class="chat-attach-thumb chat-attach-thumb-ic">' + I('image', { size: 18 }) + '</div>') +
          '<div class="chat-attach-meta">' +
            '<div class="chat-attach-name">' + E(label) + '</div>' +
            '<label class="chat-attach-consent">' +
              '<input type="checkbox" id="chat-attach-consent"' + (att.consent ? ' checked' : '') + '>' +
              '<span>' + E(T('chat.attach.consentLabel')) + '</span>' +
            '</label>' +
          '</div>' +
          '<button type="button" class="chat-attach-rm" id="chat-attach-clear" data-act="chat-attach-clear" aria-label="' + E(T('chat.attach.removeAria')) + '">' + I('x', { size: 14 }) + '</button>' +
        '</div>' +
      '</div>';
    }
    return out;
  }

  function pruneInactivePlanProposalMessages() {
    if (!LM.ChatStore || !LM.PlanStore || !LM.ChatStore.getAllThreadIds || !LM.PlanStore.getProposal) return 0;

    const activePlan = LM.PlanStore.getActivePlan ? LM.PlanStore.getActivePlan() : null;
    const activeCandidates = [];
    const removals = new Map();

    const queueRemoval = (threadId, msgId) => {
      if (!removals.has(threadId)) removals.set(threadId, new Set());
      removals.get(threadId).add(msgId);
    };

    LM.ChatStore.getAllThreadIds().forEach(threadId => {
      const thread = LM.ChatStore.getThread(threadId);
      const messages = thread && Array.isArray(thread.messages) ? thread.messages : [];
      messages.forEach(msg => {
        if (!msg || msg.kind !== 'plan_proposal' || !msg.planMeta) return;

        const proposal = LM.PlanStore.getProposal(msg.planMeta.proposalId);
        if (proposal && proposal.status === 'pending') return;

        const appliedPlanId = proposal && (
          proposal.appliedPlanId ||
          proposal.targetPlanId ||
          (activePlan && proposal.plan && proposal.plan.id === activePlan.id ? activePlan.id : '') ||
          (activePlan && msg.planMeta.planId === activePlan.id ? activePlan.id : '')
        );
        if (proposal && proposal.status === 'approved' && activePlan && activePlan.status === 'active' && appliedPlanId === activePlan.id) {
          activeCandidates.push({
            threadId: threadId,
            msgId: msg.id,
            sortTs: Number(proposal.approvedAt || proposal.createdAt || msg.ts) || 0
          });
          return;
        }

        // Cancelled, superseded, orphaned, paused, completed and replaced plans
        // should no longer occupy space in the conversation.
        queueRemoval(threadId, msg.id);
      });
    });

    // Keep only the newest approved card for the currently active plan.
    // Older approved revisions describe an outdated version of that same plan.
    if (activeCandidates.length > 1) {
      activeCandidates.sort((a, b) => b.sortTs - a.sortTs);
      activeCandidates.slice(1).forEach(item => queueRemoval(item.threadId, item.msgId));
    }

    if (!removals.size) return 0;

    let removedCount = 0;
    LM.ChatStore.update(state => {
      removals.forEach((ids, threadId) => {
        const thread = state && state.threads && state.threads[threadId];
        if (!thread || !Array.isArray(thread.messages)) return;
        const before = thread.messages.length;
        thread.messages = thread.messages.filter(msg => !msg || !ids.has(msg.id));
        const retainedIds = new Set(thread.messages.map(msg => msg.id));
        thread.pinnedIds = Array.isArray(thread.pinnedIds)
          ? thread.pinnedIds.filter(id => retainedIds.has(id))
          : [];
        removedCount += before - thread.messages.length;
      });
    });

    return removedCount;
  }

  LM.ChatViews = {
    st: st,

    setFocusMessage(msgId) {
      st.focusMsgId = msgId || null;
    },

    setDraftAttachment(att) {
      st.draftAttachment = att ? Object.assign({ consent: false }, att) : null;
      if (att) st.attachError = '';
    },

    setDraftConsent(checked) {
      if (st.draftAttachment) st.draftAttachment.consent = Boolean(checked);
      if (checked) st.attachError = '';
    },

    clearDraftAttachment() {
      st.draftAttachment = null;
      st.attachError = '';
    },

    setAttachError(msg) {
      st.attachError = String(msg || '');
    },

    refreshAttachSlot(threadId) {
      const slot = document.getElementById('chat-attach-slot');
      if (slot) slot.innerHTML = renderAttachSlotHtml(threadId || 'barrett');
    },

    resetThreadSearch(threadId) {
      st.search = {
        open: false,
        threadId: threadId || '',
        q: '',
        activeIdx: 0
      };
    },

    openThreadSearch(threadId) {
      if (st.search.threadId !== threadId) {
        st.search = { open: true, threadId: threadId, q: '', activeIdx: 0 };
      } else {
        st.search.open = true;
      }
    },

    stepSearchMatch(threadId, delta) {
      const msgs = LM.ChatStore.getMessages(threadId);
      const matches = getThreadSearchMatches(threadId, msgs);
      if (!matches.length) return null;
      const len = matches.length;
      st.search.activeIdx = ((st.search.activeIdx || 0) + delta + len) % len;
      st.focusMsgId = matches[st.search.activeIdx];
      return st.focusMsgId;
    },

    refreshList() {
      const bodyEl = document.getElementById('chat-list-body');
      if (bodyEl) bodyEl.innerHTML = listBodyHtml();
      const clr = document.getElementById('chat-global-clear');
      if (clr) clr.hidden = !String(st.listQuery || '').trim();
      const showPresets = presetsVisible();
      const presetsBtn = document.getElementById('chat-show-presets-toggle');
      if (presetsBtn) presetsBtn.setAttribute('aria-checked', String(showPresets));
      const presetsSw = document.getElementById('chat-show-presets-sw');
      if (presetsSw) presetsSw.classList.toggle('on', showPresets);
    },

    refreshFeed(threadId) {
      const th = LM.ChatStore.getThread(threadId);
      const msgs = th ? th.messages : [];
      const feed = document.getElementById('chat-feed');
      if (feed) feed.innerHTML = feedHtml(threadId);
      const metaEl = document.getElementById('chat-search-meta');
      if (metaEl) metaEl.textContent = searchMetaLabel(threadId, msgs);
      const clr = document.getElementById('chat-search-clear');
      if (clr) clr.hidden = !String(st.search.q || '').trim();
      const matches = getThreadSearchMatches(threadId, msgs);
      const prevBtn = document.getElementById('chat-match-prev');
      const nextBtn = document.getElementById('chat-match-next');
      if (prevBtn) prevBtn.disabled = matches.length <= 1;
      if (nextBtn) nextBtn.disabled = matches.length <= 1;
      this.scrollAfterPaint(threadId);
    },

    list() {
      const hasQ = Boolean(String(st.listQuery || '').trim());
      const showPresets = presetsVisible();
      return '<div class="chat-list-wrap">' +
        '<div class="head chat-list-head chat-list-head-row">' +
          '<div class="chat-list-head-copy">' +
            '<h1 class="h1">' + E(T('chat.title')) + '</h1>' +
            '<p class="sub">' + E(T('chat.sub')) + '</p>' +
          '</div>' +
          '<button type="button" class="btn chat-create-group-btn" id="chat-create-group-btn" data-act="chat-create-group" aria-label="' + E(T('chat.createGroup.btnAria')) + '">' +
            I('plus', { size: 15 }) +
            '<span>' + E(T('chat.createGroup.btn')) + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="chat-global-search">' +
          '<span class="chat-search-ic">' + I('search', { size: 16 }) + '</span>' +
          '<input type="search" class="chat-search-in" id="chat-global-q" value="' + E(st.listQuery) + '" placeholder="' + E(T('chat.search.globalPlaceholder')) + '" aria-label="' + E(T('chat.search.globalAria')) + '" autocomplete="off">' +
          '<button type="button" class="chat-search-clr" id="chat-global-clear" data-act="chat-global-clear" aria-label="' + E(T('chat.search.clearAria')) + '"' + (hasQ ? '' : ' hidden') + '>' + I('x', { size: 14 }) + '</button>' +
        '</div>' +
        '<div class="chat-presets-bar">' +
          '<button type="button" class="chat-presets-toggle" id="chat-show-presets-toggle" data-act="chat-toggle-presets" role="switch" aria-checked="' + String(showPresets) + '" aria-label="' + E(T('chat.showPresets.aria')) + '">' +
            '<span class="chat-presets-copy">' +
              '<span class="chat-presets-title">' + E(T('chat.showPresets.label')) + '</span>' +
              '<span class="chat-presets-sub">' + E(T('chat.showPresets.sub')) + '</span>' +
            '</span>' +
            '<span class="sw' + (showPresets ? ' on' : '') + '" id="chat-show-presets-sw" aria-hidden="true"></span>' +
          '</button>' +
        '</div>' +
        '<div class="chat-list-body" id="chat-list-body">' + listBodyHtml() + '</div>' +
      '</div>';
    },

    thread(threadId) {
      if (!LM.ChatStore.isValidThread(threadId)) {
        return '<div class="chat-thread-wrap">' +
          '<div class="head"><a class="back" href="#/chat">' + I('back') + ' ' + E(T('chat.title')) + '</a></div>' +
          '<div class="empty"><b>' + E(T('chat.notFoundTitle')) + '</b>' + E(T('chat.notFoundSub')) + '</div>' +
        '</div>';
      }

      const meta = (LM.ChatStore.getThreadMeta && LM.ChatStore.getThreadMeta(threadId)) || LM.CHAT_CHARS[threadId] || LM.CHAT_CHARS.barrett;
      const isCustomGrp = Boolean(meta && meta.isCustomGroup);
      const isGroup = threadId === 'duo' || threadId === 'trio' || isCustomGrp;
      const th = LM.ChatStore.getThread(threadId);
      const msgs = th ? th.messages : [];
      const isBusy = !!(LM.ChatAPI && LM.ChatAPI.isBusy(threadId));
      const title = LM.ChatStore.getThreadTitle(threadId);
      const searchOpen = st.search.open && st.search.threadId === threadId;
      const matches = searchOpen ? getThreadSearchMatches(threadId, msgs) : [];
      const pinned = LM.ChatStore.getPinnedMessages(threadId);
      const latestPin = pinned.length ? pinned[pinned.length - 1] : null;

      const stageNotice = '';

      const searchBarHtml = '<div class="chat-search-bar' + (searchOpen ? ' open' : '') + '" id="chat-search-wrap"' + (searchOpen ? '' : ' hidden') + '>' +
        '<div class="chat-search-field">' +
          I('search', { size: 14 }) +
          '<input type="search" class="chat-thread-qin" id="chat-thread-q" value="' + E(searchOpen ? st.search.q : '') + '" placeholder="' + E(T('chat.search.threadPlaceholder')) + '" aria-label="' + E(T('chat.search.threadAria')) + '" autocomplete="off">' +
          '<button type="button" class="chat-search-clr" id="chat-search-clear" data-act="chat-search-clear" aria-label="' + E(T('chat.search.clearAria')) + '"' + ((searchOpen && st.search.q) ? '' : ' hidden') + '>' + I('x', { size: 13 }) + '</button>' +
        '</div>' +
        '<div class="chat-search-nav">' +
          '<span class="chat-search-meta" id="chat-search-meta">' + E(searchMetaLabel(threadId, msgs)) + '</span>' +
          '<button type="button" class="chat-search-step" id="chat-match-prev" data-act="chat-match-prev" aria-label="' + E(T('chat.search.prevAria')) + '"' + (matches.length <= 1 ? ' disabled' : '') + '>' + I('back', { size: 14 }) + '</button>' +
          '<button type="button" class="chat-search-step" id="chat-match-next" data-act="chat-match-next" aria-label="' + E(T('chat.search.nextAria')) + '"' + (matches.length <= 1 ? ' disabled' : '') + '>' + I('chevron', { size: 14 }) + '</button>' +
        '</div>' +
      '</div>';

      const pinBarHtml = latestPin
        ? '<button type="button" class="chat-pin-bar" id="chat-pin-bar" data-act="chat-pinned-list">' +
            '<span class="chat-pin-ic">' + I('pin', { size: 14 }) + '</span>' +
            '<span class="chat-pin-copy">' +
              '<span class="chat-pin-lbl">' + E(T('chat.pin.barLabel', { n: pinned.length })) + '</span>' +
              '<span class="chat-pin-prev">' + E(messagePreviewSnippet(latestPin)) + '</span>' +
            '</span>' +
            '<span class="chat-pin-chev">' + I('chevron', { size: 15 }) + '</span>' +
          '</button>'
        : '';

      const restoreHeadBtn = th && th.archived
        ? '<button type="button" class="chat-head-restore" data-act="thread-restore" data-thread-id="' + E(threadId) + '">' + I('restore', { size: 13 }) + '<span>' + E(T('chat.archive.restoreShort')) + '</span></button>'
        : '';

      const supportsAttach = LM.ChatStore.isValidThread(threadId);
      const allowSendWhileBusy = isGroup;
      const sendDisabledAttr = (isBusy && !allowSendWhileBusy) ? ' disabled aria-busy="true"' : (isBusy ? ' aria-busy="true"' : '');
      const composerHtml = supportsAttach
        ? '<div class="chat-composer-wrap" id="chat-composer-wrap">' +
            '<div id="chat-attach-slot">' + renderAttachSlotHtml(threadId) + '</div>' +
            '<form class="chat-composer" id="chat-form" autocomplete="off">' +
              '<input type="file" id="chat-file-input" accept="image/jpeg,image/png,image/webp" hidden>' +
              '<button type="button" class="chat-attach-btn" id="chat-attach-btn" data-act="chat-attach" aria-label="' + E(T('chat.attach.btnAria')) + '"' + (isBusy ? ' disabled' : '') + '>' + I('image', { size: 18 }) + '</button>' +
              '<textarea class="chat-input" id="chat-input" rows="1" maxlength="1500" placeholder="' + E(T('chat.inputPlaceholder')) + '" aria-label="' + E(T('chat.inputPlaceholder')) + '"></textarea>' +
              '<button type="submit" class="chat-send-btn' + (isBusy ? ' is-busy' : '') + '" id="chat-send" data-act="chat-send" aria-label="' + E(T('chat.sendAria')) + '"' + sendDisabledAttr + '>' + I('send') + '</button>' +
            '</form>' +
          '</div>'
        : '<form class="chat-composer" id="chat-form" autocomplete="off">' +
            '<textarea class="chat-input" id="chat-input" rows="1" maxlength="1500" placeholder="' + E(T('chat.inputPlaceholder')) + '" aria-label="' + E(T('chat.inputPlaceholder')) + '"></textarea>' +
            '<button type="submit" class="chat-send-btn' + (isBusy ? ' is-busy' : '') + '" id="chat-send" data-act="chat-send" aria-label="' + E(T('chat.sendAria')) + '"' + sendDisabledAttr + '>' + I('send') + '</button>' +
          '</form>';

      const dropOverlayHtml = supportsAttach
        ? '<div class="chat-drop-overlay" id="chat-drop-overlay" aria-hidden="true">' + I('image', { size: 22 }) + '<span>' + E(T('chat.attach.dropHint')) + '</span></div>'
        : '';

      const mentorProfile = LM.getMentorProfile ? LM.getMentorProfile(threadId) : null;
      const profileOpenable = Boolean(mentorProfile && mentorProfile.profileEnabled);
      const pendingGroup = isGroup && LM.ChatAPI && LM.ChatAPI.pendingInfo
        ? LM.ChatAPI.pendingInfo(threadId)
        : null;
      const singleSpeakerTypingLbl = speaker => speaker === 'chico'
        ? T('chat.chicoTypingLabel')
        : (speaker === 'sean' ? T('chat.seanTypingLabel') : T('chat.typingLabel'));
      const groupTypingLbl = (pendingGroup && Array.isArray(pendingGroup.targets) && pendingGroup.targets.length === 1)
        ? singleSpeakerTypingLbl(pendingGroup.activeSpeaker || pendingGroup.targets[0])
        : (isCustomGrp
            ? T('chat.customGroup.typingLabel', { members: formatGroupNames(meta.members) })
            : (threadId === 'trio' ? T('chat.trioTypingLabel') : T('chat.duoTypingLabel')));
      const typingHeadLbl = isGroup
        ? groupTypingLbl
        : singleSpeakerTypingLbl(threadId);

      let headIdentityHtml = '';
      if (threadId === 'duo') {
        const bMeta = LM.CHAT_CHARS.barrett;
        const cMeta = LM.CHAT_CHARS.chico;
        const bName = T(bMeta.nameKey);
        const cName = T(cMeta.nameKey);
        headIdentityHtml = '<div class="chat-head-info chat-head-duo-info">' +
          '<div class="chat-head-duo-mentors">' +
            '<button type="button" class="chat-head-duo-mentor chat-theme-barrett" id="chat-duo-prof-barrett" data-act="duo-mentor-profile" data-mentor-id="barrett" aria-label="' + E(T('chat.profile.openAria', { name: bName })) + '">' +
              avatarMarkup(bMeta, 'xs') +
              '<span class="chat-head-duo-mname">' + E(bName) + '</span>' +
            '</button>' +
            '<button type="button" class="chat-head-duo-mentor chat-theme-chico" id="chat-duo-prof-chico" data-act="duo-mentor-profile" data-mentor-id="chico" aria-label="' + E(T('chat.profile.openAria', { name: cName })) + '">' +
              avatarMarkup(cMeta, 'xs') +
              '<span class="chat-head-duo-mname">' + E(cName) + '</span>' +
            '</button>' +
            (th && th.archived ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') +
          '</div>' +
          '<div class="chat-head-role">' + E(isBusy ? typingHeadLbl : (th && th.customTitle ? th.customTitle : T(meta.roleKey))) + '</div>' +
        '</div>';
      } else if (threadId === 'trio') {
        const bMeta = LM.CHAT_CHARS.barrett;
        const cMeta = LM.CHAT_CHARS.chico;
        const sMeta = LM.CHAT_CHARS.sean;
        const bName = T(bMeta.nameKey);
        const cName = T(cMeta.nameKey);
        const sName = T(sMeta.nameKey);
        headIdentityHtml = '<div class="chat-head-info chat-head-duo-info">' +
          '<div class="chat-head-duo-mentors chat-head-trio-mentors">' +
            '<button type="button" class="chat-head-duo-mentor chat-theme-barrett" id="chat-trio-prof-barrett" data-act="duo-mentor-profile" data-mentor-id="barrett" aria-label="' + E(T('chat.profile.openAria', { name: bName })) + '">' +
              avatarMarkup(bMeta, 'xs') +
              '<span class="chat-head-duo-mname">' + E(bName) + '</span>' +
            '</button>' +
            '<button type="button" class="chat-head-duo-mentor chat-theme-chico" id="chat-trio-prof-chico" data-act="duo-mentor-profile" data-mentor-id="chico" aria-label="' + E(T('chat.profile.openAria', { name: cName })) + '">' +
              avatarMarkup(cMeta, 'xs') +
              '<span class="chat-head-duo-mname">' + E(cName) + '</span>' +
            '</button>' +
            '<button type="button" class="chat-head-duo-mentor chat-theme-sean" id="chat-trio-prof-sean" data-act="duo-mentor-profile" data-mentor-id="sean" aria-label="' + E(T('chat.profile.openAria', { name: sName })) + '">' +
              avatarMarkup(sMeta, 'xs') +
              '<span class="chat-head-duo-mname">' + E(sName) + '</span>' +
            '</button>' +
            (th && th.archived ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') +
          '</div>' +
          '<div class="chat-head-role">' + E(isBusy ? typingHeadLbl : (th && th.customTitle ? th.customTitle : T(meta.roleKey))) + '</div>' +
        '</div>';
      } else if (isCustomGrp) {
        const members = Array.isArray(meta.members) ? meta.members : [];
        headIdentityHtml = '<div class="chat-head-info chat-head-duo-info">' +
          '<div class="chat-head-duo-mentors' + (members.length >= 3 ? ' chat-head-trio-mentors' : '') + '">' +
            members.map(mId => {
              const mMeta = LM.CHAT_CHARS[mId] || LM.CHAT_CHARS.barrett;
              const mName = T(mMeta.nameKey);
              return '<button type="button" class="chat-head-duo-mentor chat-theme-' + E(mMeta.accent) + '" id="chat-group-prof-' + E(mId) + '" data-act="duo-mentor-profile" data-mentor-id="' + E(mId) + '" aria-label="' + E(T('chat.profile.openAria', { name: mName })) + '">' +
                avatarMarkup(mMeta, 'xs') +
                '<span class="chat-head-duo-mname">' + E(mName) + '</span>' +
              '</button>';
            }).join('') +
            (th && th.archived ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') +
          '</div>' +
          '<div class="chat-head-role">' + E(isBusy ? typingHeadLbl : title) + '</div>' +
        '</div>';
      } else if (profileOpenable) {
        headIdentityHtml = '<button type="button" class="chat-head-profile-trigger" id="chat-head-profile-btn" data-act="mentor-profile" data-mentor-id="' + E(threadId) + '" aria-label="' + E(T('chat.profile.openAria', { name: mentorProfile.displayName })) + '">' +
            avatarMarkup(meta, 'sm') +
            '<span class="chat-head-info">' +
              '<span class="chat-head-name-row"><span class="chat-head-name">' + E(title) + '</span>' + (th && th.archived ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') + '</span>' +
              '<span class="chat-head-role">' + E(isBusy ? typingHeadLbl : metaRoleText(meta)) + '</span>' +
            '</span>' +
          '</button>';
      } else {
        headIdentityHtml = avatarMarkup(meta, 'sm') +
          '<div class="chat-head-info">' +
            '<div class="chat-head-name-row"><div class="chat-head-name">' + E(title) + '</div>' + (th && th.archived ? '<span class="chat-arch-tag">' + E(T('chat.archive.badge')) + '</span>' : '') + '</div>' +
            '<div class="chat-head-role">' + E(isBusy ? typingHeadLbl : metaRoleText(meta)) + '</div>' +
          '</div>';
      }

      const showPresets = presetsVisible();
      const duoQuickLinkHtml = showPresets
        ? (((threadId === 'barrett' || threadId === 'chico')
            ? '<a class="chat-head-duo-link" id="chat-goto-duo" href="#/chat/duo" aria-label="' + E(T('chat.duoReturnAria')) + '">' +
                '<span class="chat-duo-pill-dots" aria-hidden="true"><i></i><i></i></span>' +
                '<span>' + E(T('chat.duoReturnLabel')) + '</span>' +
              '</a>'
            : '') +
          ((threadId === 'barrett' || threadId === 'chico' || threadId === 'sean')
            ? '<a class="chat-head-duo-link chat-head-trio-link" id="chat-goto-trio" href="#/chat/trio" aria-label="' + E(T('chat.trioReturnAria')) + '">' +
                '<span class="chat-trio-pill-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
                '<span>' + E(T('chat.trioReturnLabel')) + '</span>' +
              '</a>'
            : ''))
        : '';

      const planStripHtml = (LM.PlanViews && LM.PlanViews.renderChatHeaderBtn)
        ? '<div class="plan-chat-strip">' +
            LM.PlanViews.renderChatHeaderBtn(threadId) +
            (LM.PlanStore && LM.PlanStore.getActivePlan && LM.PlanStore.getActivePlan()
              ? '<a class="plan-chat-active-pill" href="#/progress">' + E(T('plan.dayBadge', { cur: String(LM.PlanStore.getCurrentDayNumber(LM.PlanStore.getActivePlan())).padStart(2, '0'), total: 30 })) + '</a>'
              : '') +
          '</div>'
        : '';

      return '<section class="chat-thread chat-theme-' + E(meta.accent) + '" data-thread-id="' + E(threadId) + '">' +
        dropOverlayHtml +
        '<header class="chat-head">' +
          '<a class="backbtn chat-back" href="#/chat" aria-label="' + E(T('common.back')) + '">' + I('back') + '</a>' +
          headIdentityHtml +
          '<div class="chat-head-acts">' +
            restoreHeadBtn +
            duoQuickLinkHtml +
            '<button type="button" class="iconbtn chat-head-btn' + (searchOpen ? ' active' : '') + '" id="chat-search-toggle" data-act="chat-search-toggle" aria-expanded="' + searchOpen + '" aria-label="' + E(T('chat.searchToggleAria')) + '">' + I('search', { size: 16 }) + '</button>' +
            '<button type="button" class="iconbtn chat-head-btn" data-act="thread-menu" data-thread-id="' + E(threadId) + '" aria-label="' + E(T('chat.threadMenuAria')) + '">' + I('dots', { size: 16 }) + '</button>' +
          '</div>' +
        '</header>' +
        planStripHtml +
        searchBarHtml +
        pinBarHtml +
        stageNotice +
        '<div class="chat-feed" id="chat-feed" role="log" aria-live="polite">' + feedHtml(threadId) + '</div>' +
        composerHtml +
      '</section>';
    },

    scrollToBottom() {
      const feed = document.getElementById('chat-feed');
      if (feed) feed.scrollTop = feed.scrollHeight;
    },

    scrollToMessage(msgId) {
      const feed = document.getElementById('chat-feed');
      if (!feed || !msgId || !feed.querySelectorAll) return false;
      const nodes = feed.querySelectorAll('[data-msg-id]');
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i] && nodes[i].dataset && nodes[i].dataset.msgId === msgId) {
          if (typeof nodes[i].scrollIntoView === 'function') {
            try { nodes[i].scrollIntoView({ block: 'center', behavior: 'smooth' }); }
            catch (e) { nodes[i].scrollIntoView(); }
          }
          return true;
        }
      }
      return false;
    },

    scrollAfterPaint(threadId) {
      let targetId = st.focusMsgId;
      if (!targetId && threadId && st.search.open && st.search.threadId === threadId && String(st.search.q || '').trim()) {
        const matches = getThreadSearchMatches(threadId, LM.ChatStore.getMessages(threadId));
        if (matches.length) {
          const idx = Math.max(0, Math.min(st.search.activeIdx || 0, matches.length - 1));
          targetId = matches[idx];
        }
      }
      if (targetId && this.scrollToMessage(targetId)) return;
      this.scrollToBottom();
    },

    renderMentorProfile(mentorId, opts) {
      const profile = LM.getMentorProfile ? LM.getMentorProfile(mentorId) : null;
      return renderMentorProfileHtml(profile, opts);
    },

    isMentorProfileOpen() {
      return Boolean(document.getElementById('mentor-profile-overlay'));
    },

    openMentorProfile(mentorId, opts) {
      opts = opts || {};
      const profile = LM.getMentorProfile ? LM.getMentorProfile(mentorId) : null;
      if (!profile || !profile.profileEnabled) return false;
      const mount = document.getElementById('app') || document.body;
      if (!mount || typeof document.createElement !== 'function') return false;

      const activeThreadEl = document.querySelector ? document.querySelector('.chat-thread') : null;
      const sourceThreadId = opts.sourceThreadId || (activeThreadEl && activeThreadEl.dataset && activeThreadEl.dataset.threadId) || mentorId;

      const feed = document.getElementById('chat-feed');
      const existing = document.getElementById('mentor-profile-overlay');
      if (!existing) {
        st.profileOverlay.savedFeedScrollTop = feed ? feed.scrollTop : null;
      }
      st.profileOverlay.mentorId = mentorId;
      st.profileOverlay.sourceThreadId = sourceThreadId;
      st.profileOverlay.closingHistory = false;

      const overlay = existing || document.createElement('div');
      overlay.id = 'mentor-profile-overlay';
      overlay.className = 'mentor-profile-overlay';
      overlay.dataset.mentorId = mentorId;
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', profile.displayName);
      overlay.innerHTML = renderMentorProfileHtml(profile, { sourceThreadId: sourceThreadId });
      overlay.scrollTop = 0;

      if (!existing) {
        mount.appendChild(overlay);
      }

      if (
        opts.pushHistory !== false &&
        typeof window !== 'undefined' &&
        window.history &&
        typeof window.history.pushState === 'function'
      ) {
        const curState = window.history.state;
        if (!curState || curState.ascendOverlay !== 'mentor-profile' || curState.mentorId !== mentorId) {
          try {
            window.history.pushState({ ascendOverlay: 'mentor-profile', mentorId: mentorId }, '');
            st.profileOverlay.pushedHistory = true;
          } catch (e) {}
        }
      }

      const backBtn = document.getElementById('mentor-profile-back');
      if (backBtn && typeof backBtn.focus === 'function') {
        try { backBtn.focus({ preventScroll: true }); } catch (e) { backBtn.focus(); }
      }
      return true;
    },

    closeMentorProfile(opts) {
      opts = opts || {};
      const overlay = document.getElementById('mentor-profile-overlay');
      const wasOpen = Boolean(overlay);
      if (overlay && typeof overlay.remove === 'function') {
        overlay.remove();
      }
      const savedTop = st.profileOverlay.savedFeedScrollTop;
      const feed = document.getElementById('chat-feed');
      if (feed && savedTop != null) {
        feed.scrollTop = savedTop;
      }

      const shouldPopHistory =
        wasOpen &&
        !opts.fromPopstate &&
        !opts.skipHistory &&
        st.profileOverlay.pushedHistory &&
        typeof window !== 'undefined' &&
        window.history &&
        window.history.state &&
        window.history.state.ascendOverlay === 'mentor-profile' &&
        typeof window.history.back === 'function';

      st.profileOverlay.mentorId = null;
      st.profileOverlay.sourceThreadId = null;
      st.profileOverlay.savedFeedScrollTop = null;
      st.profileOverlay.pushedHistory = false;

      if (shouldPopHistory) {
        st.profileOverlay.closingHistory = true;
        try {
          window.history.back();
        } catch (e) {
          st.profileOverlay.closingHistory = false;
        }
      } else {
        st.profileOverlay.closingHistory = false;
      }

      return wasOpen;
    },

    prefillComposer(prompt) {
      const text = String(prompt || '').trim();
      const inp = document.getElementById('chat-input');
      if (!inp || !text) return false;
      inp.value = text;
      if (inp.style) {
        inp.style.height = 'auto';
        if (inp.scrollHeight) {
          inp.style.height = Math.min(inp.scrollHeight, 120) + 'px';
        }
      }
      if (typeof inp.focus === 'function') inp.focus();
      if (typeof inp.setSelectionRange === 'function') {
        try { inp.setSelectionRange(text.length, text.length); } catch (e) {}
      }
      return true;
    }
  };

  // Keep the conversation focused on pending proposals and the current active plan.
  // Plan data itself remains untouched and available from the Progress section.
  if (LM.PlanStore && typeof LM.PlanStore.subscribe === 'function') {
    pruneInactivePlanProposalMessages();
    LM.PlanStore.subscribe(pruneInactivePlanProposalMessages);
  }
})();
