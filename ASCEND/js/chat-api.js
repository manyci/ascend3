/* ASCEND — Stage 1: Real AI API client for Barrett (LM.ChatAPI).
   Talks strictly to server proxy routes (/api/barrett/*) — never touches API keys.
   Provides:
     - Structured payload builder (clientId, lang, profile, history, activePlans)
     - Frontend duplicate & in-flight request protection
     - Timeout handling (AbortController)
     - Normalized localized error states & bounded retry with cooldown respect */
window.LM = window.LM || {};

(function () {
  const REQUEST_TIMEOUT_MS = 30000;
  const MAX_RETRY_ATTEMPTS = 5;
  const DUPLICATE_BOUNCE_MS = 600;
  const MAX_IMAGE_BYTES = 3000000;
  const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

  const inFlight = new Map(); // threadId -> { msgId, startedAt, text, controller, delayTimer, epoch, ... }
  const planInFlight = new Set(); // threadId strings currently generating/revising a plan
  const pendingMediaByMsgId = new Map(); // msgId -> { image: { mimeType, dataBase64, sizeBytes, name }, explicitConsent: true }
  const sessionPreviewsByMsgId = new Map(); // msgId -> previewUrl (RAM only, never persisted)
  let lastSubmitted = { threadId: '', text: '', ts: 0 };

  const groupEpoch = Object.create(null);
  const groupTypingDelayOverrideMs = Object.create(null);
  const groupAutoState = Object.create(null);
  const groupAutoTimer = Object.create(null);
  const groupLastTypingAt = Object.create(null);
  const groupAutoTimingOverride = Object.create(null);

  const ALL_TRIO_TARGETS = ['barrett', 'chico', 'sean'];
  const ALL_DUO_TARGETS = ['barrett', 'chico'];

  function t(key, vars) {
    return (LM.t && LM.t(key, vars)) || key;
  }

  function isGroupThreadId(tid) {
    if (tid === 'duo' || tid === 'trio') return true;
    return Boolean(LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid));
  }

  function isTrioEngineGroup(tid) {
    if (tid === 'trio') return true;
    return Boolean(LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid));
  }

  function getAllowedGroupTargets(tid) {
    if (tid === 'duo') return ALL_DUO_TARGETS.slice();
    if (tid === 'trio') return ALL_TRIO_TARGETS.slice();
    if (LM.ChatStore && LM.ChatStore.getGroupMembers) {
      const m = LM.ChatStore.getGroupMembers(tid);
      if (Array.isArray(m) && m.length >= 2) return m.slice();
    }
    return ALL_TRIO_TARGETS.slice();
  }

  function detectMentionMap(rawText) {
    const clean = String(rawText || '').trim();
    if (!clean) {
      return {
        barrett: false, chico: false, sean: false,
        negBarrett: false, negChico: false, negSean: false,
        indices: { barrett: -1, chico: -1, sean: -1 }
      };
    }
    const barrettRe = /(?:^|[\s,.;:!?()@#"'«»\-–—])(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+s?|jordan)(?=$|[\s,.;:!?()@#"'«»\-–—])/i;
    const chicoRe = /(?:^|[\s,.;:!?()@#"'«»\-–—])(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?|лачовск(?:ий|ого|ому|им|их)?|chico(?:'?s)?|lachowski)(?=$|[\s,.;:!?()@#"'«»\-–—])/i;
    const seanRe = /(?:^|[\s,.;:!?()@#"'«»\-–—])(?:шон(?:а|у|ом|е)?|о['’]?пра(?:й|я|ю|ем)|sean(?:'?s)?|o['’]?pry)(?=$|[\s,.;:!?()@#"'«»\-–—])/i;

    const negBarrettRe = /(?:(?:не|без|кроме)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?)|(?:бар+ет+[ауеом]?|джордан[ауеом]?)\s+(?:не\s+(?:нуж(?:ен|на)|надо|отвечай|пиши)|молч[иь])|(?:not|without|skip|exclude)\s+(?:bar+et+|jordan))/i;
    const negChicoRe = /(?:(?:не|без|кроме)\s+(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?|лачовск(?:ий|ого|ому|им|их)?)|(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?)\s+(?:не\s+(?:нуж(?:ен|на)|надо|отвечай|пиши)|молч[иь])|(?:not|without|skip|exclude)\s+(?:chico|lachowski))/i;
    const negSeanRe = /(?:(?:не|без|кроме)\s+(?:шон(?:а|у|ом|е)?|sean|o['’]?pry)|(?:шон(?:а|у|ом|е)?|sean)\s+(?:не\s+(?:нуж(?:ен|на)|надо|отвечай|пиши)|молч[иь])|(?:not|without|skip|exclude)\s+(?:sean|o['’]?pry))/i;

    const mB = barrettRe.exec(clean);
    const mC = chicoRe.exec(clean);
    const mS = seanRe.exec(clean);
    return {
      barrett: Boolean(mB),
      chico: Boolean(mC),
      sean: Boolean(mS),
      negBarrett: negBarrettRe.test(clean),
      negChico: negChicoRe.test(clean),
      negSean: negSeanRe.test(clean),
      indices: {
        barrett: mB ? mB.index : -1,
        chico: mC ? mC.index : -1,
        sean: mS ? mS.index : -1
      }
    };
  }

  function isExplicitSingleLockText(rawText, tid) {
    const clean = String(rawText || '').trim();
    if (!clean) return false;
    if (tid !== 'duo') {
      const pool = getAllowedGroupTargets(tid);
      const res = predictTrioTargets(clean, [], false, pool);
      if (res.length === 1) {
        const m = detectMentionMap(clean);
        const explicitAllRe = pool.length === 2
          ? /(?:^|[\s,.;:!?()\-–—])(?:оба|вы\s+оба|вы\s+двое|вдво[её]м|отвечайте\s+оба|отвечайте\s+все|ответьте\s+все|что\s+думаете\s+(?:оба|все)|both(?:\s+of\s+you)?|all\s+mentors|all\s+trainers|what\s+do\s+you\s+(?:both|all)\s+think|все)(?=$|[\s,.;:!?()\-–—])/i
          : /(?:^|[\s,.;:!?()\-–—])(?:все\s+трое|все\s+три|вы\s+трое|втро[её]м|отвечайте\s+все|ответьте\s+все|что\s+думаете\s+все|all\s+three|all\s+3|three\s+of\s+you|all\s+mentors|all\s+trainers|what\s+do\s+you\s+all\s+think|trio)(?=$|[\s,.;:!?()\-–—])/i;
        if (explicitAllRe.test(clean)) return false;
        const negMap = { barrett: m.negBarrett, chico: m.negChico, sean: m.negSean };
        const negCount = pool.filter(id => negMap[id]).length;
        const menCount = pool.filter(id => m[id]).length;
        return negCount === (pool.length - 1) || menCount === 1;
      }
      return false;
    }
    const m = detectMentionMap(clean);
    if (m.negBarrett && !m.negChico) return true;
    if (m.negChico && !m.negBarrett) return true;
    return (m.barrett && !m.chico) || (m.chico && !m.barrett);
  }

  function predictDuoTargets(rawText, historyMsgs, hasImage) {
    const clean = String(rawText || '').trim();
    const chicoFirstRe = /(?:сначала\s+(?:чик[оауе]?|лачевск)|чико[^.!?\n]{0,24}(?:потом|затем)\s+бар+ет+|chico\s+first|chico[^.!?\n]{0,24}then\s+bar+et+)/i;
    const bothOrder = () => (chicoFirstRe.test(clean) ? ['chico', 'barrett'] : ['barrett', 'chico']);
    const m = detectMentionMap(clean);

    if (m.negBarrett && !m.negChico) return ['chico'];
    if (m.negChico && !m.negBarrett) return ['barrett'];
    const strictOnlyChicoRe = /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|only)\s+(?:чик[оауе]?|chico)/i;
    const strictOnlyBarrettRe = /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|only)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+|jordan)/i;
    if (strictOnlyChicoRe.test(clean) && !strictOnlyBarrettRe.test(clean)) return ['chico'];
    if (strictOnlyBarrettRe.test(clean) && !strictOnlyChicoRe.test(clean)) return ['barrett'];
    if (m.chico && !m.barrett) return ['chico'];
    if (m.barrett && !m.chico) return ['barrett'];
    if (m.barrett && m.chico) return bothOrder();

    if (!hasImage && Array.isArray(historyMsgs) && historyMsgs.length) {
      let lastUserIdx = -1;
      for (let i = historyMsgs.length - 1; i >= 0; i--) {
        if (historyMsgs[i] && historyMsgs[i].role === 'user') { lastUserIdx = i; break; }
      }
      if (lastUserIdx >= 0) {
        const prevSpeakers = [];
        for (let i = lastUserIdx + 1; i < historyMsgs.length; i++) {
          const msg = historyMsgs[i];
          if (msg && msg.role === 'assistant' && (msg.sender === 'barrett' || msg.sender === 'chico') && prevSpeakers.indexOf(msg.sender) < 0) {
            prevSpeakers.push(msg.sender);
          }
        }
        const followUpRe = /^(?:а\s+)?(?:подробнее|почему|зачем|как\s+именно|уточни|объясни|пример|конкретнее|дальше|и\s+что|поясни|покажи|составь|а\s+если|расскажи\s+ещ[её]|tell\s+me\s+more|why|explain|elaborate|how\s+so|what\s+else|give\s+examples?|and\s+then|more\s+details?)\b/i;
        if (prevSpeakers.length === 1 && (followUpRe.test(clean) || clean.length <= 48)) {
          return prevSpeakers.slice();
        }
      }
    }

    if (!hasImage) {
      const lower = clean.toLowerCase();
      const bDomain = /(?:кож[аеиу]|умыв|спф|spf|санскрин|ретино|акне|прыщ|увлажн|волос[ыа]?|стрижк|барбер|брить|бород|осанк|сон|\b(?:skincare|skin|acne|cleanser|sunscreen|hair|hairstyle|haircut|grooming|beard|brows|eyebrows?|jawline|posture)\b)/.test(lower);
      const cDomain = /(?:стил[ьяюе]|одежд|гардероб|аутфит|лук|пальт|куртк|пиджак|рубашк|брюк|джинс|обув|кроссов|аксессуар|парфюм|силуэт|посадк|цвет|fashion|outfit|wardrobe|style|jacket|coat|shoes|sneakers|accessories|fragrance|silhouette|fit|layering)/.test(lower);
      if (bDomain && !cDomain) return ['barrett'];
      if (cDomain && !bDomain) return ['chico'];
    }
    return bothOrder();
  }

  function orderTrioTargetsByMessage(cleanMsg, candidates, m, allowedPool) {
    const pool = Array.isArray(allowedPool) && allowedPool.length ? allowedPool : ALL_TRIO_TARGETS;
    const firstCue = {
      barrett: /(?:сначала\s+(?:бар+ет+|джордан)|bar+et+\s+first)/i.test(cleanMsg),
      chico: /(?:сначала\s+(?:чик[оауе]?|лачевск)|chico\s+first)/i.test(cleanMsg),
      sean: /(?:сначала\s+(?:шон|sean)|sean\s+first)/i.test(cleanMsg)
    };
    const explicitFirst = pool.find(id => firstCue[id] && candidates.indexOf(id) >= 0);
    const hasAll = candidates.every(id => m.indices[id] >= 0);
    let ordered = candidates.slice();
    if (hasAll) {
      ordered.sort((a, b) => m.indices[a] - m.indices[b]);
    } else {
      ordered = pool.filter(id => candidates.indexOf(id) >= 0);
    }
    if (explicitFirst) {
      ordered = [explicitFirst].concat(ordered.filter(id => id !== explicitFirst));
    }
    return ordered;
  }

  function predictTrioTargets(rawText, historyMsgs, hasImage, allowedTargets) {
    const clean = String(rawText || '').trim();
    const pool = Array.isArray(allowedTargets) && allowedTargets.length
      ? ALL_TRIO_TARGETS.filter(id => allowedTargets.indexOf(id) >= 0)
      : ALL_TRIO_TARGETS.slice();
    const m = detectMentionMap(clean);
    const negated = [];
    if (m.negBarrett && pool.indexOf('barrett') >= 0) negated.push('barrett');
    if (m.negChico && pool.indexOf('chico') >= 0) negated.push('chico');
    if (m.negSean && pool.indexOf('sean') >= 0) negated.push('sean');

    const explicitAllRe = pool.length === 2
      ? /(?:^|[\s,.;:!?()\-–—])(?:оба|вы\s+оба|вы\s+двое|вдво[её]м|отвечайте\s+оба|отвечайте\s+все|ответьте\s+все|что\s+думаете\s+(?:оба|все)|both(?:\s+of\s+you)?|all\s+mentors|all\s+trainers|what\s+do\s+you\s+(?:both|all)\s+think|все)(?=$|[\s,.;:!?()\-–—])/i
      : /(?:^|[\s,.;:!?()\-–—])(?:все\s+трое|все\s+три|вы\s+трое|втро[её]м|отвечайте\s+все|ответьте\s+все|что\s+думаете\s+все|all\s+three|all\s+3|three\s+of\s+you|all\s+mentors|all\s+trainers|what\s+do\s+you\s+all\s+think|trio)(?=$|[\s,.;:!?()\-–—])/i;
    if (negated.length > 0 && negated.length < pool.length) {
      return pool.filter(id => negated.indexOf(id) < 0);
    }

    const onlyMap = {
      barrett: /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|пусть\s+отве(?:тит|чает)|only|just|let)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+|jordan)/i,
      chico: /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|пусть\s+отве(?:тит|чает)|only|just|let)\s+(?:чик[оауе]?|chico)/i,
      sean: /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|пусть\s+отве(?:тит|чает)|only|just|let)\s+(?:шон(?:а|у|ом|е)?|sean|o['’]?pry)/i
    };
    const onlyMatches = pool.filter(id => onlyMap[id].test(clean));
    if (onlyMatches.length === 1 && !explicitAllRe.test(clean)) {
      const tgt = onlyMatches[0];
      const otherMentioned = pool.some(id => id !== tgt && m[id]);
      if (!otherMentioned || /(?:только|отвечай(?:те)?\s+только|only)\s+/i.test(clean)) {
        return [tgt];
      }
    }

    const mentionedList = pool.filter(id => m[id]);
    if (mentionedList.length === 1 && !explicitAllRe.test(clean)) {
      return mentionedList;
    }
    if (mentionedList.length === 2 && !explicitAllRe.test(clean)) {
      return orderTrioTargetsByMessage(clean, mentionedList, m, pool);
    }
    if (explicitAllRe.test(clean) || mentionedList.length === pool.length) {
      return orderTrioTargetsByMessage(clean, pool, m, pool);
    }

    const lower = clean.toLowerCase();
    const countRe = (res) => res.reduce((sum, re) => {
      const mm = lower.match(re);
      return sum + (mm ? mm.length : 0);
    }, 0);
    const scores = {
      barrett: countRe([
        /(?:кож[аеиу]|уход[ауеом]?|рутин[ауеы]?|умыв|спф|spf|санскрин|ретино|акне|прыщ|поры|увлажн|крем|сыворот|очищен|от[её]чн|от[её]к)/g,
        /(?:волос[ыа]?|стрижк|барбер|бород|щетин|бров[ией]|трен|сон|режим|дисциплин|качалк|мышц)/g,
        /\b(?:skincare|skin|routine|grooming|acne|cleanser|moisturiz(?:er|ing)?|retin(?:oid|ol)|sunscreen|puffiness|hair|hairstyle|haircut|hairline|jawline|sleep|discipline|workout|gym)\b/g
      ]),
      chico: countRe([
        /(?:вайб|ризз|аур[ауе]|аппил|образ[ауеом]?|стил[ьяюем]?|аутфит[ауеом]?|лук[ауеом]?|кэжуал|худи|кроссов|футболк|джинс|стритвир|ракурс|фотк|кадр|улыбк|дружелюб|смешн|шутк)/g,
        /\b(?:vibe|rizz|appeal|outfit|look|style|casual|wardrobe|hoodie|sneakers|streetwear|t-shirt|jeans|angle|lighting|camera|smile|fun|playful)\b/g
      ]),
      sean: countRe([
        /(?:осанк|манер|походк|перв(?:ое|ом)\s+впечатлен|подач|харизм|спокойств|выдержк|костюм|пиджак|пальт|брюк|рубашк|туфл|лофер|классик|парфюм|духи|аромат|элегант|взгляд)/g,
        /\b(?:posture|manners|etiquette|first\s+impression|presence|charisma|composure|poise|suit|blazer|coat|trousers|dress\s+shirt|loafers|tailoring|classic|fragrance|cologne|scent|elegance|gaze)\b/g
      ])
    };

    if (!hasImage && Array.isArray(historyMsgs) && historyMsgs.length) {
      let lastUserIdx = -1;
      for (let i = historyMsgs.length - 1; i >= 0; i--) {
        if (historyMsgs[i] && historyMsgs[i].role === 'user') { lastUserIdx = i; break; }
      }
      if (lastUserIdx >= 0) {
        const prevSpeakers = [];
        for (let i = lastUserIdx + 1; i < historyMsgs.length; i++) {
          const msg = historyMsgs[i];
          if (msg && msg.role === 'assistant' && pool.indexOf(msg.sender) >= 0 && prevSpeakers.indexOf(msg.sender) < 0) {
            prevSpeakers.push(msg.sender);
          }
        }
        const followUpRe = /^(?:а\s+)?(?:подробнее|почему|зачем|как\s+именно|уточни|объясни|пример|конкретнее|дальше|и\s+что|поясни|покажи|составь|а\s+если|расскажи\s+ещ[её]|tell\s+me\s+more|why|explain|elaborate|how\s+so|what\s+else|give\s+examples?|and\s+then|more\s+details?)\b/i;
        if (prevSpeakers.length === 1) {
          const prev = prevSpeakers[0];
          const others = pool.filter(id => id !== prev);
          const maxOther = others.length ? Math.max.apply(null, others.map(id => scores[id])) : 0;
          if ((followUpRe.test(clean) || (clean.length <= 48 && maxOther === 0)) && (maxOther === 0 || scores[prev] >= maxOther)) {
            return [prev];
          }
        }
      }
    }

    if (!hasImage) {
      const winners = pool.filter(id => scores[id] >= 1);
      if (winners.length === 1 || (winners.length === 2 && pool.length > 2)) return winners;
    }
    return orderTrioTargetsByMessage(clean, pool, m, pool);
  }

  function computeAdaptiveTypingDelayMs(replyText, serverDurationMs, threadId) {
    const tid = threadId || 'duo';
    const override = groupTypingDelayOverrideMs[tid];
    if (override !== undefined && override !== null && Number.isFinite(override)) {
      return Math.max(0, override);
    }
    const len = String(replyText || '').length;
    const raw = 600 + Math.min(750, Math.round(len * 1.3)) - Math.min(350, Math.round((Number(serverDurationMs) || 0) * 0.25));
    return Math.max(520, Math.min(1400, raw));
  }

  function abortableSleep(ms, signal, onTimer) {
    if (!ms || ms <= 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      if (signal && signal.aborted) { resolve(false); return; }
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const timerId = setTimeout(() => finish(true), ms);
      if (typeof onTimer === 'function') onTimer(timerId);
      const onAbort = () => {
        clearTimeout(timerId);
        finish(false);
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  function decodeBase64Prefix(b64, maxBytes) {
    const clean = String(b64 || '').slice(0, Math.ceil((maxBytes * 4) / 3) + 8);
    if (typeof atob === 'function') {
      const bin = atob(clean);
      const out = new Uint8Array(Math.min(bin.length, maxBytes));
      for (let i = 0; i < out.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(clean, 'base64').subarray(0, maxBytes);
    }
    return null;
  }

  function hasValidImageMagicBytes(bytes, mimeType) {
    if (!bytes || bytes.length < 12) return false;
    if (mimeType === 'image/jpeg') {
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return (
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
      );
    }
    if (mimeType === 'image/webp') {
      return (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
      );
    }
    return false;
  }

  function validateImagePayload(rawImg) {
    if (!rawImg || typeof rawImg !== 'object' || Array.isArray(rawImg)) {
      return { ok: false, status: 400, code: 'INVALID_IMAGE', message: t('chat.attach.errType') };
    }
    const rawMime = String(rawImg.mimeType || '').trim().toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_IMAGE_MIMES.has(mimeType) || typeof rawImg.dataBase64 !== 'string') {
      return { ok: false, status: 400, code: 'INVALID_IMAGE', message: t('chat.attach.errType') };
    }
    const rawB64 = rawImg.dataBase64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
    if (rawB64.length < 24 || !/^[A-Za-z0-9+/=]+$/.test(rawB64)) {
      return { ok: false, status: 400, code: 'INVALID_IMAGE_DATA', message: t('chat.attach.errInvalid') };
    }
    const approxBytes = Math.floor((rawB64.length * 3) / 4);
    const sizeBytes = Number(rawImg.sizeBytes) > 0 ? Math.round(Number(rawImg.sizeBytes)) : approxBytes;
    if (approxBytes > MAX_IMAGE_BYTES || sizeBytes > MAX_IMAGE_BYTES) {
      return { ok: false, status: 413, code: 'IMAGE_TOO_LARGE', message: t('chat.attach.errTooLarge') };
    }
    try {
      const prefix = decodeBase64Prefix(rawB64, 16);
      if (prefix && !hasValidImageMagicBytes(prefix, mimeType)) {
        return { ok: false, status: 400, code: 'INVALID_IMAGE_DATA', message: t('chat.attach.errInvalid') };
      }
    } catch (e) {
      return { ok: false, status: 400, code: 'INVALID_IMAGE_DATA', message: t('chat.attach.errInvalid') };
    }
    const name = typeof rawImg.name === 'string'
      ? rawImg.name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120)
      : '';
    return {
      ok: true,
      image: {
        mimeType: mimeType,
        dataBase64: rawB64,
        sizeBytes: sizeBytes,
        name: name
      }
    };
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (typeof FileReader === 'undefined') {
        reject(new Error('FileReader unavailable'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  async function readAndValidateImageFile(file) {
    if (!file || typeof file !== 'object') {
      return { ok: false, code: 'INVALID_IMAGE', error: t('chat.attach.errInvalid') };
    }
    const rawMime = String(file.type || '').trim().toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return { ok: false, code: 'INVALID_IMAGE', error: t('chat.attach.errType') };
    }
    if (typeof file.size === 'number' && file.size > MAX_IMAGE_BYTES) {
      return { ok: false, code: 'IMAGE_TOO_LARGE', error: t('chat.attach.errTooLarge') };
    }
    if (typeof file.size === 'number' && file.size < 12) {
      return { ok: false, code: 'INVALID_IMAGE_DATA', error: t('chat.attach.errInvalid') };
    }
    let dataUrl = '';
    try {
      dataUrl = await readFileAsDataUrl(file);
    } catch (e) {
      return { ok: false, code: 'INVALID_IMAGE_DATA', error: t('chat.attach.errInvalid') };
    }
    const b64 = dataUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
    const check = validateImagePayload({
      mimeType: mimeType,
      dataBase64: b64,
      sizeBytes: typeof file.size === 'number' ? file.size : undefined,
      name: file.name || ''
    });
    if (!check.ok) {
      return { ok: false, code: check.code, error: check.message };
    }
    return {
      ok: true,
      attachment: {
        kind: 'image',
        mimeType: check.image.mimeType,
        dataBase64: check.image.dataBase64,
        sizeBytes: check.image.sizeBytes,
        name: check.image.name,
        previewUrl: dataUrl
      }
    };
  }

  function isViewingThread(threadId) {
    try {
      const h = (window.location && window.location.hash ? window.location.hash : '').split('?')[0].replace(/^#\/?/, '');
      return h === 'chat/' + threadId;
    } catch (e) {
      return false;
    }
  }

  function normalizeThreadId(threadId) {
    if (threadId === 'chico') return 'chico';
    if (threadId === 'sean') return 'sean';
    if (threadId === 'duo') return 'duo';
    if (threadId === 'trio') return 'trio';
    if (threadId === 'barrett') return 'barrett';
    if (LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(threadId)) {
      return threadId;
    }
    return 'barrett';
  }

  function buildHistory(threadId, excludeMsgId, opts) {
    if (!LM.ChatStore) return [];
    opts = opts || {};
    const tid = normalizeThreadId(threadId);
    const msgs = LM.ChatStore.getMessages(tid) || [];
    const isEn = LM.I18n && LM.I18n.lang() === 'en';
    const isGroup = isGroupThreadId(tid);
    const maxLen = tid === 'duo' ? 14 : (isGroup ? 16 : 12);
    return msgs
      .filter(m => {
        if (!m || m.id === excludeMsgId) return false;
        if (opts.excludeRepliesToId && m.replyToId === opts.excludeRepliesToId) return false;
        if (m.status === 'error' || m.status === 'sending') return false;
        return m.role === 'user' || m.role === 'assistant';
      })
      .map(m => {
        const txt = String(m.text || '').trim();
        const hasAtt = Boolean(m.attachment && m.attachment.kind === 'image');
        let resolvedText = txt
          ? (hasAtt ? ((isEn ? '[Photo attached] ' : '[Прикреплено фото] ') + txt) : txt)
          : (hasAtt ? (isEn ? '[User shared a photo]' : '[Пользователь отправил фото]') : '');
        const item = {
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text: resolvedText.slice(0, 1000)
        };
        if (isGroup && m.role === 'assistant' && (m.sender === 'barrett' || m.sender === 'chico' || m.sender === 'sean')) {
          item.sender = m.sender;
        }
        return item;
      })
      .filter(m => m.text.length > 0)
      .slice(-maxLen);
  }

  function buildActivePlans() {
    if (!LM.Store || !LM.Store.get) return [];
    try {
      const st = LM.Store.get();
      const tasks = st && st.daily && Array.isArray(st.daily.tasks) ? st.daily.tasks : [];
      return tasks.slice(0, 6).map(task => ({
        id: String(task.id || '').slice(0, 40),
        title: (LM.taskTitle ? LM.taskTitle(task) : String(task.title || '')).slice(0, 100),
        category: String(task.cat || (task.kind === 'guide' ? 'guide' : 'habits')).slice(0, 32),
        progressText: task.done ? 'done' : 'pending'
      })).filter(p => p.title);
    } catch (e) {
      return [];
    }
  }

  function buildProfile() {
    if (!LM.Store || !LM.Store.get) return { nickname: 'Ascender' };
    const p = (LM.Store.get() && LM.Store.get().profile) || {};
    return {
      nickname: String(p.nickname || 'Ascender').slice(0, 32)
    };
  }

  function buildCultureMode() {
    try {
      if (LM.progressionMode && typeof LM.progressionMode === 'function') {
        return LM.progressionMode() === 'looksmaxxing' ? 'looksmaxxing' : 'standard';
      }
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem('ascend.progression') === 'looksmaxxing' ? 'looksmaxxing' : 'standard';
      }
    } catch (e) {}
    return 'standard';
  }

  function clampSetting(val, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function buildBarrettSettings() {
    if (!LM.ChatStore || !LM.ChatStore.get) return null;
    try {
      const st = LM.ChatStore.get();
      const b = st && st.settings && st.settings.barrett;
      if (!b || typeof b !== 'object') return null;
      return {
        directness: clampSetting(b.directness, 75),
        humor: clampSetting(b.humor, 55),
        detail: clampSetting(b.detail, 65),
        strictness: clampSetting(b.strictness, 70)
      };
    } catch (e) {
      return null;
    }
  }

  function buildChicoSettings() {
    if (!LM.ChatStore || !LM.ChatStore.get) return null;
    try {
      const st = LM.ChatStore.get();
      const c = st && st.settings && st.settings.chico;
      if (!c || typeof c !== 'object') return null;
      return {
        sociability: clampSetting(c.sociability, 80),
        humor: clampSetting(c.humor, 75),
        creativity: clampSetting(c.creativity, 80),
        detail: clampSetting(c.detail, 60)
      };
    } catch (e) {
      return null;
    }
  }

  function buildSeanSettings() {
    if (!LM.ChatStore || !LM.ChatStore.get) return null;
    try {
      const st = LM.ChatStore.get();
      const s = st && st.settings && st.settings.sean;
      if (!s || typeof s !== 'object') return null;
      return {
        poise: clampSetting(s.poise, 80),
        humor: clampSetting(s.humor, 60),
        styleFocus: clampSetting(s.styleFocus, 85),
        detail: clampSetting(s.detail, 65)
      };
    } catch (e) {
      return null;
    }
  }

  function isCloudflareFallbackConsented() {
    if (!LM.Store || !LM.Store.get) return false;
    try {
      const st = LM.Store.get();
      return Boolean(st && st.settings && st.settings.privacy && st.settings.privacy.cloudflareFallback === true);
    } catch (e) {
      return false;
    }
  }

  async function requestJson(url, fetchOpts) {
    const res = await fetch(url, fetchOpts);
    const contentType = String(
      res.headers && typeof res.headers.get === 'function' ? (res.headers.get('content-type') || '') : ''
    ).toLowerCase();
    const rawText = await res.text();
    const trimmed = String(rawText || '').trim();
    const isHtmlHeader = contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
    const looksLikeHtmlBody = /^<(?:!doctype\s+html|html\b|head\b|body\b)/i.test(trimmed);
    const isHtml = isHtmlHeader || looksLikeHtmlBody;
    const isPreviewWarmup = isHtml && (
      /starting\s+server/i.test(trimmed) ||
      /warmup\.html/i.test(trimmed) ||
      res.status === 200 ||
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504
    );

    if (!trimmed) {
      return {
        res: res,
        status: res.status,
        ok: res.ok,
        contentType: contentType,
        kind: isHtml ? 'html' : 'empty',
        isPreviewWarmup: isPreviewWarmup,
        json: null
      };
    }

    if (isHtml) {
      return {
        res: res,
        status: res.status,
        ok: res.ok,
        contentType: contentType,
        kind: 'html',
        isPreviewWarmup: isPreviewWarmup,
        json: null
      };
    }

    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        return {
          res: res,
          status: res.status,
          ok: res.ok,
          contentType: contentType,
          kind: 'json',
          isPreviewWarmup: false,
          json: parsed
        };
      }
      return {
        res: res,
        status: res.status,
        ok: res.ok,
        contentType: contentType,
        kind: 'invalid_json',
        isPreviewWarmup: false,
        json: null
      };
    } catch (e) {
      return {
        res: res,
        status: res.status,
        ok: res.ok,
        contentType: contentType,
        kind: 'invalid_json',
        isPreviewWarmup: false,
        json: null
      };
    }
  }

  function localizeError(code, status, rawMsg, retryAfterSec, threadId) {
    const sec = Math.max(1, Math.ceil(Number(retryAfterSec) || 0));
    const tid = normalizeThreadId(threadId);
    const isCustomGrp = LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid);
    const pick = (bKey, cKey, sKey, dKey, tKey, gKey) => {
      if (tid === 'chico') return t(cKey);
      if (tid === 'sean') return t(sKey);
      if (tid === 'duo') return t(dKey);
      if (tid === 'trio') return t(tKey);
      if (isCustomGrp && gKey) return t(gKey);
      return t(bKey);
    };
    switch (code) {
      case 'DUPLICATE_IN_FLIGHT':
        return pick('chat.err.inFlight', 'chat.err.chicoInFlight', 'chat.err.seanInFlight', 'chat.err.duoInFlight', 'chat.err.trioInFlight', 'chat.err.groupInFlight');
      case 'DUPLICATE_COOLDOWN':
      case 'USER_RATE_LIMIT':
      case 'IP_RATE_LIMIT':
        return retryAfterSec ? t('chat.err.rateLimitSec', { sec: sec }) : t('chat.err.rateLimit');
      case 'AI_QUOTA_EXCEEDED':
        return t('chat.err.quota');
      case 'DAILY_COST_CAP':
        return t('chat.err.dailyCap');
      case 'AI_TIMEOUT':
      case 'CLIENT_TIMEOUT':
        return pick('chat.err.timeout', 'chat.err.chicoTimeout', 'chat.err.seanTimeout', 'chat.err.duoTimeout', 'chat.err.trioTimeout', 'chat.err.groupTimeout');
      case 'AI_NOT_CONFIGURED':
      case 'AI_AUTH_ERROR':
      case 'AI_MODEL_UNAVAILABLE':
        return pick('chat.err.serviceUnavailable', 'chat.err.chicoServiceUnavailable', 'chat.err.seanServiceUnavailable', 'chat.err.duoServiceUnavailable', 'chat.err.trioServiceUnavailable', 'chat.err.groupServiceUnavailable');
      case 'INVALID_AI_RESPONSE':
      case 'AI_UNAVAILABLE':
      case 'SERVER_BUSY':
        return pick('chat.err.unavailable', 'chat.err.chicoUnavailable', 'chat.err.seanUnavailable', 'chat.err.duoUnavailable', 'chat.err.trioUnavailable', 'chat.err.groupUnavailable');
      case 'NETWORK_ERROR':
        return pick('chat.err.network', 'chat.err.chicoNetwork', 'chat.err.seanNetwork', 'chat.err.duoNetwork', 'chat.err.trioNetwork', 'chat.err.groupNetwork');
      case 'RETRY_LIMIT':
        return t('chat.err.retryLimit');
      case 'INTERRUPTED':
        return t('chat.err.interrupted');
      case 'EMPTY_MESSAGE':
        return t('chat.err.empty');
      case 'NO_USER_PROMPT':
        return t('chat.err.noPrompt');
      case 'CONSENT_REQUIRED':
        return t('chat.err.consentRequired');
      case 'INVALID_IMAGE':
      case 'INVALID_IMAGE_DATA':
        return t('chat.err.invalidImage');
      case 'IMAGE_TOO_LARGE':
        return t('chat.err.imageTooLarge');
      case 'IMAGE_RETRY_UNAVAILABLE':
        return t('chat.err.imageRetryUnavailable');
      default:
        if (status === 429) return t('chat.err.rateLimit');
        if (status === 504) return pick('chat.err.timeout', 'chat.err.chicoTimeout', 'chat.err.seanTimeout', 'chat.err.duoTimeout', 'chat.err.trioTimeout', 'chat.err.groupTimeout');
        if (status >= 500) return pick('chat.err.unavailable', 'chat.err.chicoUnavailable', 'chat.err.seanUnavailable', 'chat.err.duoUnavailable', 'chat.err.trioUnavailable', 'chat.err.groupUnavailable');
        return rawMsg || pick('chat.err.generic', 'chat.err.chicoGeneric', 'chat.err.seanGeneric', 'chat.err.duoGeneric', 'chat.err.trioGeneric', 'chat.err.groupGeneric');
    }
  }

  function normalizeError(opts) {
    const code = String(opts.code || 'UNKNOWN_ERROR');
    const status = Number(opts.status) || 0;
    const threadId = normalizeThreadId(opts.threadId);
    const retryAfterSec = opts.retryAfterSec ? Math.max(1, Math.ceil(Number(opts.retryAfterSec))) : 0;
    const nonRetryableCodes = new Set([
      'AI_NOT_CONFIGURED',
      'AI_AUTH_ERROR',
      'AI_MODEL_UNAVAILABLE',
      'DAILY_COST_CAP',
      'AI_BAD_REQUEST',
      'RETRY_LIMIT',
      'EMPTY_MESSAGE',
      'NO_USER_PROMPT',
      'CONSENT_REQUIRED',
      'INVALID_IMAGE',
      'INVALID_IMAGE_DATA',
      'IMAGE_TOO_LARGE',
      'IMAGE_RETRY_UNAVAILABLE'
    ]);
    const retryable = opts.retryable !== undefined ? Boolean(opts.retryable) : !nonRetryableCodes.has(code);
    const attempts = Math.max(0, Number(opts.attempts) || 0);
    const enforceCooldown = status === 429 || code === 'DUPLICATE_COOLDOWN' || code === 'USER_RATE_LIMIT' || code === 'IP_RATE_LIMIT' || code === 'AI_QUOTA_EXCEEDED';
    const out = {
      code: code,
      status: status,
      message: opts.overrideMessage ? String(opts.overrideMessage) : localizeError(code, status, opts.message, retryAfterSec, threadId),
      retryable: retryable && attempts < MAX_RETRY_ATTEMPTS,
      retryAfterSec: retryAfterSec,
      nextRetryAt: (enforceCooldown && retryAfterSec > 0) ? Date.now() + retryAfterSec * 1000 : 0,
      attempts: attempts
    };
    if (Array.isArray(opts.failedTargets)) {
      const targets = opts.failedTargets.filter(x => x === 'barrett' || x === 'chico' || x === 'sean');
      if (targets.length) out.failedTargets = Array.from(new Set(targets));
    }
    if (opts.partialSuccess === true) {
      out.partialSuccess = true;
    }
    return out;
  }

  function normalizePlanError(opts, phase) {
    const next = Object.assign({}, opts || {});
    if (next.code === 'AI_TIMEOUT' || next.code === 'CLIENT_TIMEOUT') {
      next.overrideMessage = t(phase === 'revise' ? 'plan.err.reviseFail' : 'plan.err.generateFail');
    }
    return normalizeError(next);
  }

  function extractHttpFailureFields(parsedRes) {
    const res = parsedRes.res;
    const json = parsedRes.json;
    const srvErr = (json && json.error && typeof json.error === 'object') ? json.error : {};
    const headerRetry = Number(res.headers && res.headers.get ? res.headers.get('retry-after') : 0) || 0;
    const isInfraHtml = parsedRes.kind === 'html' && (parsedRes.isPreviewWarmup || res.status === 200 || res.status >= 500);
    const isTransientNonJson = parsedRes.kind !== 'json' && (res.status === 200 || res.status >= 500 || res.status === 429);

    let errCode = srvErr.code;
    let errStatus = res.status;
    let errMsg = srvErr.message || '';
    let retryable = srvErr.retryable;
    let retryAfterSec = Number(srvErr.retryAfterSec) || headerRetry || (res.status === 429 ? 5 : 0);

    if (!errCode) {
      if (isInfraHtml) {
        errCode = 'AI_UNAVAILABLE';
        errStatus = res.status === 200 ? 503 : res.status;
        errMsg = '';
        retryable = true;
        retryAfterSec = retryAfterSec || 3;
      } else if (isTransientNonJson) {
        errCode = res.status === 429 ? 'AI_QUOTA_EXCEEDED' : (parsedRes.kind === 'invalid_json' || parsedRes.kind === 'empty' ? 'INVALID_AI_RESPONSE' : 'AI_UNAVAILABLE');
        errMsg = '';
        retryable = true;
        retryAfterSec = retryAfterSec || 2;
      } else if (parsedRes.kind === 'html') {
        errCode = res.status === 401 || res.status === 403 ? 'AI_AUTH_ERROR' : 'UNKNOWN_ERROR';
        errMsg = '';
        retryable = false;
      } else {
        errCode = res.status >= 500 ? 'AI_UNAVAILABLE' : 'UNKNOWN_ERROR';
        retryable = retryable !== undefined ? retryable : (res.status === 429 || res.status >= 500);
      }
    } else if (retryable === undefined) {
      retryable = (res.status === 429 || res.status >= 500);
    }

    return {
      code: errCode,
      status: errStatus,
      message: errMsg,
      retryable: retryable,
      retryAfterSec: retryAfterSec,
      failedTargets: Array.isArray(srvErr.failedTargets) ? srvErr.failedTargets : undefined
    };
  }

  function cancelGroupAutonomous(groupId) {
    const tid = normalizeThreadId(groupId);
    if (groupAutoTimer[tid]) {
      clearTimeout(groupAutoTimer[tid]);
      groupAutoTimer[tid] = null;
    }
    if (groupAutoState[tid]) {
      const prev = groupAutoState[tid];
      groupAutoState[tid] = null;
      if (prev.delayTimer) clearTimeout(prev.delayTimer);
      if (prev.controller) {
        try { prev.controller.abort(); } catch (e) {}
      }
      if (LM.ChatViews && isViewingThread(tid) && !inFlight.has(tid)) {
        LM.ChatViews.refreshFeed(tid);
      }
    }
  }

  function cancelGroupGeneration(groupId, opts) {
    const tid = normalizeThreadId(groupId);
    opts = opts || {};
    groupEpoch[tid] = (groupEpoch[tid] || 0) + 1;
    cancelGroupAutonomous(tid);
    const cur = inFlight.get(tid);
    if (!cur) return false;
    inFlight.delete(tid);
    if (cur.timeoutTimer) clearTimeout(cur.timeoutTimer);
    if (cur.delayTimer) clearTimeout(cur.delayTimer);
    if (cur.controller) {
      cur.cancelledByUser = true;
      try { cur.controller.abort(); } catch (e) {}
    }
    if (opts.settlePrevMsg && cur.msgId && LM.ChatStore) {
      const msgs = LM.ChatStore.getMessages(tid) || [];
      const prevUser = msgs.find(m => m && m.id === cur.msgId && m.role === 'user');
      if (prevUser && prevUser.status === 'sending') {
        LM.ChatStore.updateMessage(tid, cur.msgId, { status: 'sent', error: null });
      }
    }
    return true;
  }

  function cancelDuoAutonomous() { return cancelGroupAutonomous('duo'); }
  function cancelDuoGeneration(opts) { return cancelGroupGeneration('duo', opts); }
  function cancelTrioAutonomous() { return cancelGroupAutonomous('trio'); }
  function cancelTrioGeneration(opts) { return cancelGroupGeneration('trio', opts); }

  async function dispatchGroupThread(groupId, userMsg, attempt, retryTargets) {
    const tid = normalizeThreadId(groupId);
    const allowedSet = getAllowedGroupTargets(tid);
    const useTrioRouter = isTrioEngineGroup(tid);
    const isCustomGroup = Boolean(LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid));
    cancelGroupAutonomous(tid);
    if (inFlight.has(tid)) {
      return {
        ok: false,
        error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2, attempts: attempt })
      };
    }

    const existingMsgs = LM.ChatStore ? LM.ChatStore.getMessages(tid) : [];
    const existingReplies = existingMsgs.filter(m => m && m.role === 'assistant' && m.replyToId === userMsg.id && m.status !== 'error');
    const existingSenders = new Set(existingReplies.map(m => m.sender));
    const isRetryFlow = Array.isArray(retryTargets) && retryTargets.length > 0;
    const historyForTurn = buildHistory(tid, userMsg.id, { excludeRepliesToId: userMsg.id });
    const pendingMedia = pendingMediaByMsgId.get(userMsg.id) || null;
    const predictedTargets = isRetryFlow
      ? retryTargets.filter(s => allowedSet.indexOf(s) >= 0).filter(s => !existingSenders.has(s))
      : (useTrioRouter
          ? predictTrioTargets(userMsg.text, historyForTurn, Boolean(pendingMedia || userMsg.attachment), allowedSet)
          : predictDuoTargets(userMsg.text, historyForTurn, Boolean(pendingMedia || userMsg.attachment)));

    if (isRetryFlow && !predictedTargets.length) {
      pendingMediaByMsgId.delete(userMsg.id);
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'sent', error: null });
      }
      return { ok: true, data: { partialFailure: false, replies: [] }, meta: {} };
    }

    if (userMsg.attachment && !pendingMedia) {
      const missingErr = normalizeError({
        threadId: tid,
        code: 'IMAGE_RETRY_UNAVAILABLE',
        status: 400,
        retryable: false,
        attempts: attempt,
        failedTargets: predictedTargets,
        partialSuccess: existingReplies.length > 0
      });
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: missingErr });
      }
      return { ok: false, error: missingErr };
    }

    const epoch = (groupEpoch[tid] = groupEpoch[tid] || 0);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const flightEntry = {
      msgId: userMsg.id,
      startedAt: Date.now(),
      text: userMsg.text,
      targets: predictedTargets.slice(),
      activeSpeaker: predictedTargets[0] || allowedSet[0] || 'barrett',
      phase: 'fetching',
      controller: controller,
      timeoutTimer: null,
      delayTimer: null,
      epoch: epoch,
      cancelledByUser: false
    };
    flightEntry.timeoutTimer = setTimeout(() => {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT_MS);

    inFlight.set(tid, flightEntry);
    if (LM.ChatViews && isViewingThread(tid) && LM.ChatViews.refreshFeed) {
      LM.ChatViews.refreshFeed(tid);
    }

    try {
      const clientId = LM.ChatStore ? LM.ChatStore.getClientId() : ('asc_' + Date.now().toString(36) + '_guest');
      const lang = LM.I18n ? LM.I18n.lang() : 'ru';
      const allowCloudflareFallback = !pendingMedia && isCloudflareFallbackConsented();
      const barrettSettings = allowedSet.indexOf('barrett') >= 0 ? buildBarrettSettings() : null;
      const chicoSettings = allowedSet.indexOf('chico') >= 0 ? buildChicoSettings() : null;
      const seanSettings = allowedSet.indexOf('sean') >= 0 ? buildSeanSettings() : null;
      const groupName = isCustomGroup && LM.ChatStore ? LM.ChatStore.getThreadTitle(tid) : '';

      const attachmentBlock = pendingMedia
        ? {
            image: {
              mimeType: pendingMedia.image.mimeType,
              dataBase64: pendingMedia.image.dataBase64
            },
            explicitConsent: pendingMedia.explicitConsent === true
          }
        : {
            allowCloudflareFallback: allowCloudflareFallback
          };

      const payload = {
        clientId: clientId,
        lang: lang,
        message: String(userMsg.text || '').slice(0, 1500),
        profile: buildProfile(),
        messages: historyForTurn,
        activePlans: buildActivePlans(),
        cultureMode: buildCultureMode(),
        routingMode: isRetryFlow ? 'retry' : 'auto',
        ...(isCustomGroup ? { allowedTargets: allowedSet, ...(groupName ? { groupName: groupName } : {}) } : {}),
        ...(isRetryFlow ? { targets: predictedTargets } : {}),
        ...(barrettSettings ? { barrettSettings: barrettSettings } : {}),
        ...(chicoSettings ? { chicoSettings: chicoSettings } : {}),
        ...(seanSettings ? { seanSettings: seanSettings } : {}),
        ...attachmentBlock
      };

      const parsedRes = await requestJson(useTrioRouter ? '/api/trio/chat' : '/api/duo/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ascend-client': clientId
        },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });

      if (flightEntry.cancelledByUser || epoch !== groupEpoch[tid]) {
        return { ok: false, cancelled: true };
      }

      const res = parsedRes.res;
      const json = parsedRes.json;

      if (!res.ok || parsedRes.kind !== 'json' || !json || json.ok !== true || !json.data || !json.data.results) {
        const fail = extractHttpFailureFields(parsedRes);
        const errObj = normalizeError({
          threadId: tid,
          code: fail.code,
          status: fail.status,
          message: fail.message,
          retryable: fail.retryable,
          retryAfterSec: fail.retryAfterSec,
          attempts: attempt,
          failedTargets: fail.failedTargets || predictedTargets,
          partialSuccess: existingReplies.length > 0
        });
        if (inFlight.get(tid) === flightEntry) inFlight.delete(tid);
        if (!errObj.retryable) {
          pendingMediaByMsgId.delete(userMsg.id);
        }
        if (LM.ChatStore) {
          LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: errObj });
        }
        return { ok: false, error: errObj };
      }

      const results = json.data.results || {};
      const actualOrder = Array.isArray(json.data.replies) && json.data.replies.length
        ? json.data.replies.map(r => r.sender)
        : [];
      const effectiveTargets = Array.isArray(json.data.requestedTargets) && json.data.requestedTargets.length
        ? json.data.requestedTargets
        : (actualOrder.length ? actualOrder : predictedTargets);

      const orderedOkTargets = [];
      const failedTargets = [];
      let firstFailErr = null;

      effectiveTargets.forEach(charId => {
        const charRes = results[charId];
        if (charRes && charRes.ok && charRes.data && charRes.data.reply) {
          orderedOkTargets.push(charId);
        } else {
          failedTargets.push(charId);
          if (!firstFailErr) {
            firstFailErr = (charRes && charRes.error) || { code: 'AI_UNAVAILABLE', status: 503, retryable: true, retryAfterSec: 3 };
          }
        }
      });

      const baseTs = Date.now();
      const pushReplyToStore = (charId, idxOffset) => {
        const charRes = results[charId];
        if (!LM.ChatStore || !charRes || !charRes.ok || !charRes.data || !charRes.data.reply) return;
        const curMsgs = LM.ChatStore.getMessages(tid) || [];
        const alreadyExists = curMsgs.some(m => m && m.replyToId === userMsg.id && m.sender === charId && m.role === 'assistant');
        if (alreadyExists) return;
        const charMeta = charRes.meta && typeof charRes.meta === 'object' ? charRes.meta : {};
        const fallbackUsed = charMeta.fallbackUsed === true;
        LM.ChatStore.addMessage(tid, {
          role: 'assistant',
          sender: charId,
          text: charRes.data.reply,
          emotion: charRes.data.emotion || 'neutral',
          followUps: Array.isArray(charRes.data.followUps) ? charRes.data.followUps.slice(0, 3) : [],
          ...(fallbackUsed ? {
            fallbackUsed: true,
            provider: typeof charMeta.provider === 'string' ? charMeta.provider : 'cloudflare-workers-ai'
          } : {}),
          replyToId: userMsg.id,
          ts: baseTs + idxOffset,
          status: 'sent',
          markUnread: !isViewingThread(tid)
        });
      };

      if (orderedOkTargets.length <= 1) {
        if (inFlight.get(tid) === flightEntry) inFlight.delete(tid);
        if (orderedOkTargets.length === 1) {
          pushReplyToStore(orderedOkTargets[0], 0);
        }
      } else {
        // Sequential delivery: 1st reply appears immediately, then natural typing indicator before 2nd (and 3rd in Trio)
        let tsOffset = 0;
        for (let i = 0; i < orderedOkTargets.length; i++) {
          const curId = orderedOkTargets[i];
          const hasNext = i + 1 < orderedOkTargets.length;
          if (hasNext) {
            const nextId = orderedOkTargets[i + 1];
            const nextRes = results[nextId];
            const delayMs = computeAdaptiveTypingDelayMs(
              nextRes && nextRes.data ? nextRes.data.reply : '',
              nextRes && nextRes.meta ? nextRes.meta.durationMs : 0,
              tid
            );
            flightEntry.phase = 'typing-next';
            flightEntry.targets = [nextId];
            flightEntry.activeSpeaker = nextId;
            pushReplyToStore(curId, tsOffset);
            tsOffset += Math.max(1, delayMs);

            if (delayMs > 0) {
              const slept = await abortableSleep(
                delayMs,
                controller ? controller.signal : null,
                (timerId) => { flightEntry.delayTimer = timerId; }
              );
              if (!slept || flightEntry.cancelledByUser || epoch !== groupEpoch[tid]) {
                if (inFlight.get(tid) === flightEntry) inFlight.delete(tid);
                if (LM.ChatStore) {
                  LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'sent', error: null });
                }
                return { ok: false, cancelled: true };
              }
            }
          } else {
            if (inFlight.get(tid) === flightEntry) inFlight.delete(tid);
            pushReplyToStore(curId, tsOffset);
          }
        }
      }

      if (!failedTargets.length) {
        pendingMediaByMsgId.delete(userMsg.id);
        if (LM.ChatStore) {
          LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'sent', error: null });
        }
        scheduleGroupAutonomous(tid);
        return { ok: true, data: json.data, meta: json.meta || {} };
      }

      const failedNames = failedTargets.map(id => t('chat.char.' + id + '.name')).join(', ');
      const reasonMsg = localizeError(
        firstFailErr.code || 'AI_UNAVAILABLE',
        Number(firstFailErr.status) || 503,
        firstFailErr.message || '',
        firstFailErr.retryAfterSec || 0,
        failedTargets[0] || tid
      );
      const partialErr = normalizeError({
        threadId: tid,
        code: firstFailErr.code || 'AI_UNAVAILABLE',
        status: Number(firstFailErr.status) || 503,
        overrideMessage: t('chat.err.duoPartialFail', { failed: failedNames, reason: reasonMsg }),
        retryable: firstFailErr.retryable !== false,
        retryAfterSec: Number(firstFailErr.retryAfterSec) || 0,
        attempts: attempt,
        failedTargets: failedTargets,
        partialSuccess: existingReplies.length > 0 || orderedOkTargets.length > 0
      });

      if (!partialErr.retryable) {
        pendingMediaByMsgId.delete(userMsg.id);
      }
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: partialErr });
      }
      return { ok: false, partial: true, error: partialErr, data: json.data, meta: json.meta || {} };
    } catch (err) {
      if (flightEntry.cancelledByUser || epoch !== groupEpoch[tid]) {
        return { ok: false, cancelled: true };
      }
      const isTimeout = err && err.name === 'AbortError';
      const errObj = normalizeError({
        threadId: tid,
        code: isTimeout ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
        status: isTimeout ? 504 : 0,
        retryable: true,
        retryAfterSec: isTimeout ? 3 : 2,
        attempts: attempt,
        failedTargets: predictedTargets,
        partialSuccess: existingReplies.length > 0
      });
      if (inFlight.get(tid) === flightEntry) inFlight.delete(tid);
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: errObj });
      }
      return { ok: false, error: errObj };
    } finally {
      if (flightEntry.timeoutTimer) clearTimeout(flightEntry.timeoutTimer);
      if (flightEntry.delayTimer) clearTimeout(flightEntry.delayTimer);
      if (inFlight.get(tid) === flightEntry) {
        inFlight.delete(tid);
      }
    }
  }

  function getAutonomousTimings(freq, tid) {
    const gId = tid || 'duo';
    const override = groupAutoTimingOverride[gId];
    if (override) {
      return {
        cooldownMs: Number(override.cooldownMs) || 0,
        idleMs: Number(override.idleMs) || 0
      };
    }
    if (freq === 'rare') return { cooldownMs: 90000, idleMs: 28000 };
    if (freq === 'active') return { cooldownMs: 22000, idleMs: 7000 };
    return { cooldownMs: 45000, idleMs: 14000 };
  }

  function checkGroupAutonomousEligibility(groupId) {
    const tid = normalizeThreadId(groupId);
    const allowedSet = getAllowedGroupTargets(tid);
    if (!LM.ChatStore || !isViewingThread(tid)) return { ok: false, reason: 'not_viewing_' + tid };
    if (allowedSet.length < 2) return { ok: false, reason: 'single_member_group' };
    const th = LM.ChatStore.getThread(tid);
    if (!th || th.archived) return { ok: false, reason: 'archived' };
    if (inFlight.has(tid) || groupAutoState[tid]) return { ok: false, reason: 'busy' };

    const cfg = LM.ChatStore.getGroupAutonomousConfig
      ? LM.ChatStore.getGroupAutonomousConfig(tid)
      : { freq: 'normal', allowInitiative: true, lastAt: 0 };
    if (cfg.freq === 'off' || cfg.allowInitiative === false) return { ok: false, reason: 'disabled' };

    if (typeof document !== 'undefined' && document.getElementById) {
      const inp = document.getElementById('chat-input');
      if (inp && String(inp.value || '').trim().length > 0) {
        return { ok: false, reason: 'user_has_draft' };
      }
    }

    const timings = getAutonomousTimings(cfg.freq, tid);
    const minQuiet = Math.min(4000, timings.idleMs);
    if (groupLastTypingAt[tid] && Date.now() - groupLastTypingAt[tid] < minQuiet) {
      return { ok: false, reason: 'user_typing' };
    }

    const msgs = th.messages || [];
    if (msgs.length < 2) return { ok: false, reason: 'too_short' };
    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg || lastMsg.status !== 'sent') return { ok: false, reason: 'last_not_sent' };

    let lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i] && msgs[i].role === 'user') { lastUserIdx = i; break; }
    }
    if (lastUserIdx < 0) return { ok: false, reason: 'no_user_msg' };
    const lastUserMsg = msgs[lastUserIdx];
    if (isExplicitSingleLockText(lastUserMsg.text, tid)) {
      return { ok: false, reason: 'explicit_single_lock' };
    }

    let trailingAiCount = 0;
    let trailingAutoCount = 0;
    let lastSpeaker = null;
    const seenSpeakers = [];
    for (let i = lastUserIdx + 1; i < msgs.length; i++) {
      const m = msgs[i];
      if (m && m.role === 'assistant') {
        trailingAiCount += 1;
        if (m.autonomous === true) trailingAutoCount += 1;
        if (allowedSet.indexOf(m.sender) >= 0) {
          lastSpeaker = m.sender;
          if (seenSpeakers.indexOf(m.sender) < 0) seenSpeakers.push(m.sender);
        }
      }
    }
    const maxAiCap = allowedSet.length >= 3 ? 4 : 3;
    if (trailingAiCount >= maxAiCap || trailingAutoCount >= 2) {
      return { ok: false, reason: 'anti_loop_cap' };
    }

    if (cfg.lastAt && Date.now() - cfg.lastAt < timings.cooldownMs) {
      return { ok: false, reason: 'cooldown' };
    }

    let nextSpeaker = allowedSet[0] || 'barrett';
    const unseen = allowedSet.filter(s => seenSpeakers.indexOf(s) < 0);
    if (unseen.length) {
      nextSpeaker = unseen[0];
    } else {
      const idx = allowedSet.indexOf(lastSpeaker);
      nextSpeaker = idx >= 0 ? allowedSet[(idx + 1) % allowedSet.length] : allowedSet[0];
    }
    const focus = trailingAutoCount >= 1
      ? 'check_in_user'
      : (nextSpeaker === 'chico' ? 'compare' : (nextSpeaker === 'sean' ? 'refine' : 'disagree'));
    return { ok: true, speaker: nextSpeaker, focus: focus, timings: timings };
  }

  async function runGroupAutonomousTurn(groupId, opts) {
    const tid = normalizeThreadId(groupId);
    const allowedSet = getAllowedGroupTargets(tid);
    const useTrioRouter = isTrioEngineGroup(tid);
    const isCustomGroup = Boolean(LM.ChatStore && LM.ChatStore.isCustomGroup && LM.ChatStore.isCustomGroup(tid));
    opts = opts || {};
    const elig = checkGroupAutonomousEligibility(tid);
    if (!elig.ok) {
      return { ok: false, skipped: true, reason: elig.reason };
    }
    const epoch = (groupEpoch[tid] = groupEpoch[tid] || 0);
    const speaker = allowedSet.indexOf(opts.preferredSpeaker) >= 0
      ? opts.preferredSpeaker
      : elig.speaker;
    const focus = opts.focus || elig.focus;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const autoEntry = {
      speaker: speaker,
      startedAt: Date.now(),
      controller: controller,
      delayTimer: null,
      epoch: epoch
    };
    groupAutoState[tid] = autoEntry;
    if (LM.ChatViews && isViewingThread(tid) && LM.ChatViews.refreshFeed) {
      LM.ChatViews.refreshFeed(tid);
    }

    try {
      const clientId = LM.ChatStore ? LM.ChatStore.getClientId() : ('asc_' + Date.now().toString(36) + '_guest');
      const lang = LM.I18n ? LM.I18n.lang() : 'ru';
      const barrettSettings = allowedSet.indexOf('barrett') >= 0 ? buildBarrettSettings() : null;
      const chicoSettings = allowedSet.indexOf('chico') >= 0 ? buildChicoSettings() : null;
      const seanSettings = allowedSet.indexOf('sean') >= 0 ? buildSeanSettings() : null;
      const groupName = isCustomGroup && LM.ChatStore ? LM.ChatStore.getThreadTitle(tid) : '';
      const allowCloudflareFallback = isCloudflareFallbackConsented();

      const parsedRes = await requestJson(useTrioRouter ? '/api/trio/autonomous' : '/api/duo/autonomous', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ascend-client': clientId
        },
        body: JSON.stringify({
          clientId: clientId,
          lang: lang,
          profile: buildProfile(),
          messages: buildHistory(tid),
          preferredSpeaker: speaker,
          focus: focus,
          cultureMode: buildCultureMode(),
          allowCloudflareFallback: allowCloudflareFallback,
          ...(isCustomGroup ? { allowedTargets: allowedSet, ...(groupName ? { groupName: groupName } : {}) } : {}),
          ...(barrettSettings ? { barrettSettings: barrettSettings } : {}),
          ...(chicoSettings ? { chicoSettings: chicoSettings } : {}),
          ...(seanSettings ? { seanSettings: seanSettings } : {})
        }),
        signal: controller ? controller.signal : undefined
      });

      if (groupAutoState[tid] !== autoEntry || epoch !== groupEpoch[tid]) {
        return { ok: false, skipped: true, reason: 'cancelled' };
      }

      const json = parsedRes.json;
      if (!parsedRes.ok || parsedRes.kind !== 'json' || !json || json.ok !== true || !json.data || json.data.skipped || !json.data.reply) {
        groupAutoState[tid] = null;
        if (LM.ChatViews && isViewingThread(tid) && LM.ChatViews.refreshFeed) LM.ChatViews.refreshFeed(tid);
        return { ok: false, skipped: true, reason: (json && json.data && json.data.reason) || 'skipped' };
      }

      const r = json.data.reply;
      const pauseMs = Math.min(700, computeAdaptiveTypingDelayMs(r.reply, r.meta && r.meta.durationMs, tid));
      if (pauseMs > 0) {
        const slept = await abortableSleep(
          pauseMs,
          controller ? controller.signal : null,
          (timerId) => { autoEntry.delayTimer = timerId; }
        );
        if (!slept || groupAutoState[tid] !== autoEntry || epoch !== groupEpoch[tid]) {
          return { ok: false, skipped: true, reason: 'cancelled' };
        }
      }

      if (typeof document !== 'undefined' && document.getElementById) {
        const inp = document.getElementById('chat-input');
        if (inp && String(inp.value || '').trim().length > 0) {
          groupAutoState[tid] = null;
          if (LM.ChatViews && isViewingThread(tid) && LM.ChatViews.refreshFeed) LM.ChatViews.refreshFeed(tid);
          return { ok: false, skipped: true, reason: 'user_has_draft' };
        }
      }

      groupAutoState[tid] = null;
      if (LM.ChatStore) {
        const rMeta = r.meta && typeof r.meta === 'object' ? r.meta : {};
        LM.ChatStore.addMessage(tid, {
          role: 'assistant',
          sender: r.sender || speaker,
          text: r.reply,
          emotion: r.emotion || 'neutral',
          followUps: Array.isArray(r.followUps) ? r.followUps.slice(0, 3) : [],
          autonomous: true,
          ...(rMeta.fallbackUsed ? {
            fallbackUsed: true,
            provider: typeof rMeta.provider === 'string' ? rMeta.provider : 'cloudflare-workers-ai'
          } : {}),
          ts: Date.now(),
          status: 'sent',
          markUnread: !isViewingThread(tid)
        });
        if (LM.ChatStore.recordGroupAutonomous) LM.ChatStore.recordGroupAutonomous(tid, focus);
      }
      return { ok: true, skipped: false, reply: r };
    } catch (e) {
      if (groupAutoState[tid] === autoEntry) {
        groupAutoState[tid] = null;
        if (LM.ChatViews && isViewingThread(tid) && LM.ChatViews.refreshFeed) LM.ChatViews.refreshFeed(tid);
      }
      return { ok: false, skipped: true, reason: 'error' };
    }
  }

  function scheduleGroupAutonomous(groupId) {
    const tid = normalizeThreadId(groupId);
    if (groupAutoTimer[tid]) {
      clearTimeout(groupAutoTimer[tid]);
      groupAutoTimer[tid] = null;
    }
    const elig = checkGroupAutonomousEligibility(tid);
    if (!elig.ok && elig.reason !== 'cooldown' && elig.reason !== 'user_typing') return false;
    const cfg = LM.ChatStore && LM.ChatStore.getGroupAutonomousConfig
      ? LM.ChatStore.getGroupAutonomousConfig(tid)
      : { freq: 'normal', allowInitiative: true };
    if (cfg.freq === 'off' || cfg.allowInitiative === false) return false;
    const timings = getAutonomousTimings(cfg.freq, tid);
    const waitMs = Math.max(50, timings.idleMs);
    groupAutoTimer[tid] = setTimeout(() => {
      groupAutoTimer[tid] = null;
      runGroupAutonomousTurn(tid).catch(() => {});
    }, waitMs);
    if (groupAutoTimer[tid] && typeof groupAutoTimer[tid].unref === 'function') groupAutoTimer[tid].unref();
    return true;
  }

  function runDuoAutonomousTurn(opts) { return runGroupAutonomousTurn('duo', opts); }
  function scheduleDuoAutonomous() { return scheduleGroupAutonomous('duo'); }
  function runTrioAutonomousTurn(opts) { return runGroupAutonomousTurn('trio', opts); }
  function scheduleTrioAutonomous() { return scheduleGroupAutonomous('trio'); }

  async function dispatchThread(threadId, userMsg, attempt, opts) {
    const tid = normalizeThreadId(threadId);
    if (isGroupThreadId(tid)) {
      return dispatchGroupThread(tid, userMsg, attempt, opts && opts.retryTargets);
    }
    const isChico = tid === 'chico';
    const isSean = tid === 'sean';
    if (inFlight.has(tid)) {
      return {
        ok: false,
        error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2, attempts: attempt })
      };
    }

    const pendingMedia = pendingMediaByMsgId.get(userMsg.id) || null;
    if (userMsg.attachment && !pendingMedia) {
      const missingErr = normalizeError({
        threadId: tid,
        code: 'IMAGE_RETRY_UNAVAILABLE',
        status: 400,
        retryable: false,
        attempts: attempt
      });
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: missingErr });
      }
      return { ok: false, error: missingErr };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT_MS);

    inFlight.set(tid, { msgId: userMsg.id, startedAt: Date.now(), text: userMsg.text });

    try {
      const clientId = LM.ChatStore ? LM.ChatStore.getClientId() : ('asc_' + Date.now().toString(36) + '_guest');
      const lang = LM.I18n ? LM.I18n.lang() : 'ru';
      const allowCloudflareFallback = !pendingMedia && isCloudflareFallbackConsented();
      const sharedMemoryEnabled = Boolean(
        LM.ChatStore &&
        typeof LM.ChatStore.isSharedMemoryEnabled === 'function' &&
        LM.ChatStore.isSharedMemoryEnabled()
      );
      const memorySummary = sharedMemoryEnabled && LM.ChatStore
        ? (isChico
            ? (typeof LM.ChatStore.getChicoSummary === 'function' ? LM.ChatStore.getChicoSummary() : '')
            : (isSean
                ? (typeof LM.ChatStore.getSeanSummary === 'function' ? LM.ChatStore.getSeanSummary() : '')
                : (typeof LM.ChatStore.getBarrettSummary === 'function' ? LM.ChatStore.getBarrettSummary() : '')))
        : '';

      const attachmentBlock = pendingMedia
        ? {
            image: {
              mimeType: pendingMedia.image.mimeType,
              dataBase64: pendingMedia.image.dataBase64
            },
            explicitConsent: pendingMedia.explicitConsent === true
          }
        : {
            allowCloudflareFallback: allowCloudflareFallback
          };

      let payload;
      if (isChico) {
        const chicoSettings = buildChicoSettings();
        payload = {
          clientId: clientId,
          lang: lang,
          message: String(userMsg.text || '').slice(0, 1500),
          profile: buildProfile(),
          messages: buildHistory(tid, userMsg.id),
          memorySummary: memorySummary,
          activePlans: buildActivePlans(),
          cultureMode: buildCultureMode(),
          ...(chicoSettings ? { chicoSettings: chicoSettings } : {}),
          ...attachmentBlock,
          updateSummary: sharedMemoryEnabled
        };
      } else if (isSean) {
        const seanSettings = buildSeanSettings();
        payload = {
          clientId: clientId,
          lang: lang,
          message: String(userMsg.text || '').slice(0, 1500),
          profile: buildProfile(),
          messages: buildHistory(tid, userMsg.id),
          memorySummary: memorySummary,
          activePlans: buildActivePlans(),
          cultureMode: buildCultureMode(),
          ...(seanSettings ? { seanSettings: seanSettings } : {}),
          ...attachmentBlock,
          updateSummary: sharedMemoryEnabled
        };
      } else {
        const barrettSettings = buildBarrettSettings();
        payload = {
          clientId: clientId,
          lang: lang,
          message: String(userMsg.text || '').slice(0, 1500),
          profile: buildProfile(),
          messages: buildHistory(tid, userMsg.id),
          memorySummary: memorySummary,
          activePlans: buildActivePlans(),
          cultureMode: buildCultureMode(),
          ...(barrettSettings ? { barrettSettings: barrettSettings } : {}),
          ...attachmentBlock,
          updateSummary: sharedMemoryEnabled
        };
      }

      const endpoint = isChico ? '/api/chico/chat' : (isSean ? '/api/sean/chat' : '/api/barrett/chat');
      const parsedRes = await requestJson(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ascend-client': clientId
        },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });
      const res = parsedRes.res;
      const json = parsedRes.json;

      if (!res.ok || parsedRes.kind !== 'json' || !json || json.ok !== true || !json.data || !json.data.reply) {
        const fail = extractHttpFailureFields(parsedRes);
        const errObj = normalizeError({
          threadId: tid,
          code: fail.code,
          status: fail.status,
          message: fail.message,
          retryable: fail.retryable,
          retryAfterSec: fail.retryAfterSec,
          attempts: attempt
        });
        inFlight.delete(tid);
        if (!errObj.retryable) {
          pendingMediaByMsgId.delete(userMsg.id);
        }
        if (LM.ChatStore) {
          LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: errObj });
        }
        return { ok: false, error: errObj };
      }

      inFlight.delete(tid);
      pendingMediaByMsgId.delete(userMsg.id);
      if (LM.ChatStore) {
        const meta = json.meta && typeof json.meta === 'object' ? json.meta : {};
        const fallbackUsed = meta.fallbackUsed === true;
        const isGeminiProvider = !fallbackUsed && (!meta.provider || meta.provider === 'gemini');
        const stillSharedEnabled = Boolean(
          typeof LM.ChatStore.isSharedMemoryEnabled === 'function' &&
          LM.ChatStore.isSharedMemoryEnabled()
        );
        if (
          isGeminiProvider &&
          stillSharedEnabled &&
          typeof json.data.updatedSummary === 'string'
        ) {
          if (isChico && typeof LM.ChatStore.setChicoSummary === 'function') {
            LM.ChatStore.setChicoSummary(json.data.updatedSummary);
          } else if (isSean && typeof LM.ChatStore.setSeanSummary === 'function') {
            LM.ChatStore.setSeanSummary(json.data.updatedSummary);
          } else if (!isChico && !isSean && typeof LM.ChatStore.setBarrettSummary === 'function') {
            LM.ChatStore.setBarrettSummary(json.data.updatedSummary);
          }
        }
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'sent', error: null });
        LM.ChatStore.addMessage(tid, {
          role: 'assistant',
          sender: tid,
          text: json.data.reply,
          emotion: json.data.emotion || 'neutral',
          followUps: Array.isArray(json.data.followUps) ? json.data.followUps.slice(0, 3) : [],
          ...(fallbackUsed ? {
            fallbackUsed: true,
            provider: typeof meta.provider === 'string' ? meta.provider : 'cloudflare-workers-ai'
          } : {}),
          replyToId: userMsg.id,
          ts: Date.now(),
          status: 'sent',
          markUnread: !isViewingThread(tid)
        });
      }
      return { ok: true, data: json.data, meta: json.meta || {} };
    } catch (err) {
      const isTimeout = err && err.name === 'AbortError';
      const errObj = normalizeError({
        threadId: tid,
        code: isTimeout ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
        status: isTimeout ? 504 : 0,
        retryable: true,
        retryAfterSec: isTimeout ? 3 : 2,
        attempts: attempt
      });
      inFlight.delete(tid);
      if (LM.ChatStore) {
        LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'error', error: errObj });
      }
      return { ok: false, error: errObj };
    } finally {
      clearTimeout(timer);
      if (inFlight.has(tid) && inFlight.get(tid).msgId === userMsg.id) {
        inFlight.delete(tid);
      }
    }
  }

  LM.ChatAPI = {
    MAX_RETRY_ATTEMPTS: MAX_RETRY_ATTEMPTS,
    REQUEST_TIMEOUT_MS: REQUEST_TIMEOUT_MS,
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    ALLOWED_IMAGE_MIMES: ['image/jpeg', 'image/png', 'image/webp'],
    _requestJson: requestJson,
    validateImagePayload: validateImagePayload,
    readAndValidateImageFile: readAndValidateImageFile,

    getSessionPreview(msgId) {
      return msgId ? (sessionPreviewsByMsgId.get(msgId) || '') : '';
    },

    hasPendingMedia(msgId) {
      return Boolean(msgId && pendingMediaByMsgId.has(msgId));
    },

    clearSessionMedia(msgId) {
      if (!msgId) {
        pendingMediaByMsgId.clear();
        sessionPreviewsByMsgId.clear();
        return;
      }
      pendingMediaByMsgId.delete(msgId);
      sessionPreviewsByMsgId.delete(msgId);
    },

    isBusy(threadId) {
      const tid = threadId || 'barrett';
      if (inFlight.has(tid)) return true;
      return isGroupThreadId(tid) && Boolean(groupAutoState[tid]);
    },

    pendingInfo(threadId) {
      const tid = threadId || 'barrett';
      const active = inFlight.get(tid);
      if (active) return active;
      if (isGroupThreadId(tid) && groupAutoState[tid]) {
        return {
          targets: [groupAutoState[tid].speaker],
          activeSpeaker: groupAutoState[tid].speaker,
          phase: 'autonomous',
          startedAt: groupAutoState[tid].startedAt
        };
      }
      return null;
    },

    predictDuoTargets: predictDuoTargets,
    predictTrioTargets: predictTrioTargets,
    predictGroupTargets: predictTrioTargets,

    setGroupTypingDelayMs(groupId, ms) {
      const tid = normalizeThreadId(groupId);
      groupTypingDelayOverrideMs[tid] = (ms === null || ms === undefined) ? null : Math.max(0, Number(ms) || 0);
    },

    setGroupAutonomousTimings(groupId, cfg) {
      const tid = normalizeThreadId(groupId);
      groupAutoTimingOverride[tid] = cfg && typeof cfg === 'object'
        ? { cooldownMs: Number(cfg.cooldownMs) || 0, idleMs: Number(cfg.idleMs) || 0 }
        : null;
    },

    noteGroupUserActivity(groupId) {
      const tid = normalizeThreadId(groupId);
      groupLastTypingAt[tid] = Date.now();
      cancelGroupAutonomous(tid);
    },

    scheduleGroupAutonomous: scheduleGroupAutonomous,
    triggerGroupAutonomousNow: runGroupAutonomousTurn,
    cancelGroupAutonomous: cancelGroupAutonomous,
    cancelGroupGeneration: cancelGroupGeneration,

    setDuoTypingDelayMs(ms) {
      groupTypingDelayOverrideMs.duo = (ms === null || ms === undefined) ? null : Math.max(0, Number(ms) || 0);
    },

    setDuoAutonomousTimings(cfg) {
      groupAutoTimingOverride.duo = cfg && typeof cfg === 'object'
        ? { cooldownMs: Number(cfg.cooldownMs) || 0, idleMs: Number(cfg.idleMs) || 0 }
        : null;
    },

    noteDuoUserActivity() {
      groupLastTypingAt.duo = Date.now();
      cancelGroupAutonomous('duo');
    },

    scheduleDuoAutonomous: scheduleDuoAutonomous,
    triggerDuoAutonomousNow: runDuoAutonomousTurn,
    cancelDuoAutonomous: cancelDuoAutonomous,
    cancelDuoGeneration: cancelDuoGeneration,

    setTrioTypingDelayMs(ms) {
      groupTypingDelayOverrideMs.trio = (ms === null || ms === undefined) ? null : Math.max(0, Number(ms) || 0);
    },

    setTrioAutonomousTimings(cfg) {
      groupAutoTimingOverride.trio = cfg && typeof cfg === 'object'
        ? { cooldownMs: Number(cfg.cooldownMs) || 0, idleMs: Number(cfg.idleMs) || 0 }
        : null;
    },

    noteTrioUserActivity() {
      groupLastTypingAt.trio = Date.now();
      cancelGroupAutonomous('trio');
    },

    scheduleTrioAutonomous: scheduleTrioAutonomous,
    triggerTrioAutonomousNow: runTrioAutonomousTurn,
    cancelTrioAutonomous: cancelTrioAutonomous,
    cancelTrioGeneration: cancelTrioGeneration,

    async health(targetId) {
      const tid = targetId ? normalizeThreadId(targetId) : 'barrett';
      const healthId = isGroupThreadId(tid) ? (tid === 'duo' ? 'duo' : 'trio') : tid;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => { if (controller) controller.abort(); }, 8000);
      try {
        const parsedRes = await requestJson('/api/' + healthId + '/health', {
          method: 'GET',
          signal: controller ? controller.signal : undefined
        });
        const json = parsedRes.json;
        return {
          ok: parsedRes.ok && parsedRes.kind === 'json' && json && json.ok === true,
          status: parsedRes.status,
          data: json
        };
      } catch (e) {
        return { ok: false, status: 0, error: normalizeError({ code: 'NETWORK_ERROR', status: 0 }) };
      } finally {
        clearTimeout(timer);
      }
    },

    async sendThread(threadId, rawText, opts) {
      const tid = normalizeThreadId(threadId);
      opts = opts || {};
      const text = String(rawText || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1500);
      const hasRawImage = Boolean(opts.image);
      let validatedImg = null;
      if (hasRawImage) {
        const imgCheck = validateImagePayload(opts.image);
        if (!imgCheck.ok) {
          return {
            ok: false,
            error: normalizeError({ threadId: tid, code: imgCheck.code, status: imgCheck.status, message: imgCheck.message, retryable: false })
          };
        }
        if (opts.explicitConsent !== true) {
          return {
            ok: false,
            error: normalizeError({ threadId: tid, code: 'CONSENT_REQUIRED', status: 400, retryable: false })
          };
        }
        validatedImg = imgCheck.image;
      }

      if (!text && !validatedImg) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'EMPTY_MESSAGE', status: 400, retryable: false }) };
      }

      const now = Date.now();
      const dedupeText = text + (validatedImg ? ('|' + validatedImg.mimeType + '|' + validatedImg.sizeBytes + '|' + validatedImg.dataBase64.slice(0, 32)) : '');
      if (lastSubmitted.threadId === tid && lastSubmitted.text === dedupeText && now - lastSubmitted.ts < DUPLICATE_BOUNCE_MS) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 1 }) };
      }

      if (isGroupThreadId(tid)) {
        if (this.isBusy(tid)) {
          cancelGroupGeneration(tid, { settlePrevMsg: true });
        } else {
          cancelGroupAutonomous(tid);
        }
      } else if (this.isBusy(tid)) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2 }) };
      }

      lastSubmitted = { threadId: tid, text: dedupeText, ts: now };

      const msgPayload = {
        role: 'user',
        sender: 'user',
        text: text,
        ts: now,
        status: 'sending'
      };
      if (validatedImg) {
        msgPayload.attachment = {
          kind: 'image',
          mimeType: validatedImg.mimeType,
          sizeBytes: validatedImg.sizeBytes,
          name: validatedImg.name
        };
      }

      const userMsg = LM.ChatStore
        ? LM.ChatStore.addMessage(tid, msgPayload)
        : Object.assign({ id: 'msg_' + now }, msgPayload);

      if (!userMsg) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'EMPTY_MESSAGE', status: 400, retryable: false }) };
      }

      if (validatedImg) {
        pendingMediaByMsgId.set(userMsg.id, {
          image: validatedImg,
          explicitConsent: true
        });
        const previewUrl = (typeof opts.previewUrl === 'string' && opts.previewUrl) ||
          (typeof opts.image.previewUrl === 'string' && opts.image.previewUrl) ||
          ('data:' + validatedImg.mimeType + ';base64,' + validatedImg.dataBase64);
        sessionPreviewsByMsgId.set(userMsg.id, previewUrl);
      }

      return dispatchThread(tid, userMsg, 0);
    },

    async retryThread(threadId, msgId, targetSender) {
      const tid = normalizeThreadId(threadId);
      if (!LM.ChatStore) return { ok: false };
      if (this.isBusy(tid)) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2 }) };
      }
      const msgs = LM.ChatStore.getMessages(tid);
      const msg = msgs.find(m => m && m.id === msgId && m.role === 'user');
      if (!msg) return { ok: false };

      const err = msg.error || {};
      const allowedGroup = getAllowedGroupTargets(tid);
      const retryTargets = isGroupThreadId(tid)
        ? (allowedGroup.indexOf(targetSender) >= 0
            ? [targetSender]
            : (Array.isArray(err.failedTargets) && err.failedTargets.length ? err.failedTargets : undefined))
        : undefined;

      if (msg.attachment && !pendingMediaByMsgId.has(msg.id)) {
        const missingErr = normalizeError({
          threadId: tid,
          code: 'IMAGE_RETRY_UNAVAILABLE',
          status: 400,
          retryable: false,
          attempts: Number(err.attempts) || 0,
          failedTargets: retryTargets,
          partialSuccess: Boolean(err.partialSuccess)
        });
        LM.ChatStore.updateMessage(tid, msg.id, { status: 'error', error: missingErr });
        return { ok: false, error: missingErr };
      }

      const attempts = Number(err.attempts) || 0;
      if (attempts >= MAX_RETRY_ATTEMPTS || err.retryable === false) {
        const limitErr = normalizeError({
          threadId: tid,
          code: 'RETRY_LIMIT',
          status: 429,
          retryable: false,
          attempts: attempts,
          failedTargets: retryTargets,
          partialSuccess: Boolean(err.partialSuccess)
        });
        LM.ChatStore.updateMessage(tid, msg.id, { status: 'error', error: limitErr });
        return { ok: false, error: limitErr };
      }
      if (err.nextRetryAt && Date.now() < err.nextRetryAt) {
        const waitSec = Math.max(1, Math.ceil((err.nextRetryAt - Date.now()) / 1000));
        return {
          ok: false,
          cooldown: true,
          waitSec: waitSec,
          error: {
            code: 'COOLDOWN_WAIT',
            message: t('chat.err.rateLimitSec', { sec: waitSec }),
            retryable: true,
            retryAfterSec: waitSec
          }
        };
      }

      const updated = LM.ChatStore.updateMessage(tid, msg.id, { status: 'sending', error: null });
      return dispatchThread(tid, updated || msg, attempts + 1, { retryTargets: retryTargets });
    },

    async editAndResendThread(threadId, userMsgId, rawText) {
      const tid = normalizeThreadId(threadId);
      if (!LM.ChatStore) return { ok: false };
      const text = String(rawText || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1500);
      if (!text) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'EMPTY_MESSAGE', status: 400, retryable: false }) };
      }
      if (this.isBusy(tid)) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2 }) };
      }
      const msgs = LM.ChatStore.getMessages(tid);
      const existing = msgs.find(m => m && m.id === userMsgId && m.role === 'user');
      if (!existing) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'UNKNOWN_ERROR', status: 404, retryable: false }) };
      }
      const res = LM.ChatStore.editUserMessage(tid, userMsgId, text, {
        truncateAfter: true,
        nextStatus: 'sending'
      });
      if (!res || !res.msg) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'EMPTY_MESSAGE', status: 400, retryable: false }) };
      }
      lastSubmitted = { threadId: tid, text: text, ts: Date.now() };
      return dispatchThread(tid, res.msg, 0);
    },

    async regenerateThread(threadId, assistantMsgId) {
      const tid = normalizeThreadId(threadId);
      if (!LM.ChatStore) return { ok: false };
      if (this.isBusy(tid)) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 2 }) };
      }
      const msgs = LM.ChatStore.getMessages(tid);
      let targetIdx = assistantMsgId
        ? msgs.findIndex(m => m && m.id === assistantMsgId && m.role === 'assistant')
        : -1;
      if (targetIdx < 0 && !assistantMsgId) {
        for (let i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i] && msgs[i].role === 'assistant') { targetIdx = i; break; }
        }
      }
      if (targetIdx < 0) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'NO_USER_PROMPT', status: 400, retryable: false }) };
      }
      let userMsg = null;
      for (let i = targetIdx - 1; i >= 0; i--) {
        if (msgs[i] && msgs[i].role === 'user') { userMsg = msgs[i]; break; }
      }
      if (!userMsg) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'NO_USER_PROMPT', status: 400, retryable: false }) };
      }
      LM.ChatStore.truncateAfter(tid, userMsg.id);
      const updated = LM.ChatStore.updateMessage(tid, userMsg.id, { status: 'sending', error: null });
      return dispatchThread(tid, updated || userMsg, 0);
    },

    sendBarrett(rawText, opts) { return this.sendThread('barrett', rawText, opts); },
    retryBarrett(msgId) { return this.retryThread('barrett', msgId); },
    editAndResendBarrett(userMsgId, rawText) { return this.editAndResendThread('barrett', userMsgId, rawText); },
    regenerateBarrett(assistantMsgId) { return this.regenerateThread('barrett', assistantMsgId); },

    sendChico(rawText, opts) { return this.sendThread('chico', rawText, opts); },
    retryChico(msgId) { return this.retryThread('chico', msgId); },
    editAndResendChico(userMsgId, rawText) { return this.editAndResendThread('chico', userMsgId, rawText); },
    regenerateChico(assistantMsgId) { return this.regenerateThread('chico', assistantMsgId); },

    sendSean(rawText, opts) { return this.sendThread('sean', rawText, opts); },
    retrySean(msgId) { return this.retryThread('sean', msgId); },
    editAndResendSean(userMsgId, rawText) { return this.editAndResendThread('sean', userMsgId, rawText); },
    regenerateSean(assistantMsgId) { return this.regenerateThread('sean', assistantMsgId); },

    sendDuo(rawText, opts) { return this.sendThread('duo', rawText, opts); },
    retryDuo(msgId, targetSender) { return this.retryThread('duo', msgId, targetSender); },
    editAndResendDuo(userMsgId, rawText) { return this.editAndResendThread('duo', userMsgId, rawText); },
    regenerateDuo(assistantMsgId) { return this.regenerateThread('duo', assistantMsgId); },

    sendTrio(rawText, opts) { return this.sendThread('trio', rawText, opts); },
    retryTrio(msgId, targetSender) { return this.retryThread('trio', msgId, targetSender); },
    editAndResendTrio(userMsgId, rawText) { return this.editAndResendThread('trio', userMsgId, rawText); },
    regenerateTrio(assistantMsgId) { return this.regenerateThread('trio', assistantMsgId); },

    getThreadParticipatingMentors(threadId) {
      const tid = normalizeThreadId(threadId);
      if (tid === 'barrett') return ['barrett'];
      if (tid === 'chico') return ['chico'];
      if (tid === 'sean') return ['sean'];
      if (tid === 'duo') return ['barrett', 'chico'];
      if (tid === 'trio') return ['barrett', 'chico', 'sean'];
      return getAllowedGroupTargets(tid);
    },

    isPlanBusy(threadId) {
      return planInFlight.has(normalizeThreadId(threadId));
    },

    async generatePersonalPlan(opts) {
      opts = opts || {};
      const tid = normalizeThreadId(opts.threadId);
      if (planInFlight.has(tid)) {
        return {
          ok: false,
          error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 3 })
        };
      }
      const goalDescription = String(opts.goalDescription || '').trim();
      if (!goalDescription || goalDescription.length < 3) {
        return {
          ok: false,
          error: normalizeError({ threadId: tid, code: 'EMPTY_GOAL', status: 400, retryable: false, overrideMessage: t('plan.err.emptyGoal') })
        };
      }

      const mentors = Array.isArray(opts.participatingMentorIds) && opts.participatingMentorIds.length
        ? opts.participatingMentorIds.filter(m => m === 'barrett' || m === 'chico' || m === 'sean')
        : this.getThreadParticipatingMentors(tid);

      const rawImages = Array.isArray(opts.images) ? opts.images.slice(0, 3) : [];
      const cleanImages = [];
      for (let i = 0; i < rawImages.length; i += 1) {
        const chk = validateImagePayload(rawImages[i]);
        if (!chk.ok) {
          return { ok: false, error: normalizeError({ threadId: tid, code: chk.code, status: chk.status, retryable: false }) };
        }
        cleanImages.push(chk.image);
      }
      if (cleanImages.length > 0 && opts.explicitConsent !== true) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'CONSENT_REQUIRED', status: 400, retryable: false }) };
      }

      planInFlight.add(tid);
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => { if (controller) controller.abort(); }, 70000);

      try {
        const clientId = LM.ChatStore ? LM.ChatStore.getClientId() : 'asc_guest';
        const lang = LM.I18n ? LM.I18n.lang() : 'ru';
        const cultureMode = buildCultureMode();
        const allowCloudflareFallback = cleanImages.length === 0 && isCloudflareFallbackConsented();
        const conversationContext = buildHistory(tid, null, {});

        const parsedRes = await requestJson('/api/plan/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller ? controller.signal : undefined,
          body: JSON.stringify({
            clientId: clientId,
            lang: lang,
            cultureMode: cultureMode,
            participatingMentorIds: mentors,
            goalDescription: goalDescription,
            preferences: opts.preferences || {},
            images: cleanImages,
            explicitConsent: cleanImages.length > 0 ? true : undefined,
            conversationContext: conversationContext,
            mode: opts.mode === 'replace' ? 'replace' : 'new',
            allowCloudflareFallback: allowCloudflareFallback
          })
        });

        if (parsedRes.ok && parsedRes.json && parsedRes.json.ok && parsedRes.json.data && parsedRes.json.data.plan) {
          const genPlan = parsedRes.json.data.plan;
          const proposal = LM.PlanStore
            ? LM.PlanStore.saveProposal({
                threadId: tid,
                proposalType: opts.mode === 'replace' ? 'replace' : 'new',
                participatingMentorIds: mentors,
                goalDescription: goalDescription,
                preferences: opts.preferences || {},
                plan: genPlan
              })
            : { id: 'prop_' + Date.now(), participatingMentorIds: mentors, proposalType: opts.mode === 'replace' ? 'replace' : 'new', plan: genPlan };

          if (LM.ChatStore && LM.ChatStore.addPlanProposalMessage) {
            LM.ChatStore.addPlanProposalMessage(tid, proposal, mentors[0], genPlan.title);
          }
          return { ok: true, proposal: proposal, meta: parsedRes.json.meta || {} };
        }

        const failFields = extractHttpFailureFields(parsedRes);
        return { ok: false, error: normalizePlanError(Object.assign({ threadId: tid }, failFields), 'generate') };
      } catch (err) {
        const isAbort = err && err.name === 'AbortError';
        return {
          ok: false,
          error: normalizePlanError({
            threadId: tid,
            code: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
            status: isAbort ? 504 : 0,
            retryable: true
          }, 'generate')
        };
      } finally {
        clearTimeout(timer);
        planInFlight.delete(tid);
      }
    },

    async revisePersonalPlan(opts) {
      opts = opts || {};
      const tid = normalizeThreadId(opts.threadId);
      if (planInFlight.has(tid)) {
        return {
          ok: false,
          error: normalizeError({ threadId: tid, code: 'DUPLICATE_IN_FLIGHT', status: 409, retryable: true, retryAfterSec: 3 })
        };
      }
      const changeRequest = String(opts.changeRequest || '').trim();
      if (!changeRequest || changeRequest.length < 3) {
        return {
          ok: false,
          error: normalizeError({ threadId: tid, code: 'EMPTY_CHANGE_REQUEST', status: 400, retryable: false, overrideMessage: t('plan.err.emptyChanges') })
        };
      }

      const parentProp = opts.proposalId && LM.PlanStore ? LM.PlanStore.getProposal(opts.proposalId) : null;
      const targetPlan = opts.targetPlanId && LM.PlanStore
        ? LM.PlanStore.getPlanById(opts.targetPlanId)
        : (LM.PlanStore ? LM.PlanStore.getActivePlan() : null);
      const isActivePlanRevision = Boolean(opts.isActivePlanRevision && targetPlan);
      const basePlan = isActivePlanRevision ? targetPlan : (opts.basePlan || (parentProp && parentProp.plan));
      if (!basePlan || !Array.isArray(basePlan.days) || basePlan.days.length !== 30) {
        return {
          ok: false,
          error: normalizeError({ threadId: tid, code: 'INVALID_BASE_PLAN', status: 400, retryable: false, overrideMessage: t('plan.err.noBasePlan') })
        };
      }

      const mentors = Array.isArray(opts.participatingMentorIds) && opts.participatingMentorIds.length
        ? opts.participatingMentorIds.filter(m => m === 'barrett' || m === 'chico' || m === 'sean')
        : this.getThreadParticipatingMentors(tid);
      const addMentors = Array.isArray(opts.addMentors)
        ? opts.addMentors.filter(m => m === 'barrett' || m === 'chico' || m === 'sean')
        : [];

      const rawImages = Array.isArray(opts.images) ? opts.images.slice(0, 3) : [];
      const cleanImages = [];
      for (let i = 0; i < rawImages.length; i += 1) {
        const chk = validateImagePayload(rawImages[i]);
        if (!chk.ok) {
          return { ok: false, error: normalizeError({ threadId: tid, code: chk.code, status: chk.status, retryable: false }) };
        }
        cleanImages.push(chk.image);
      }
      if (cleanImages.length > 0 && opts.explicitConsent !== true) {
        return { ok: false, error: normalizeError({ threadId: tid, code: 'CONSENT_REQUIRED', status: 400, retryable: false }) };
      }

      planInFlight.add(tid);
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => { if (controller) controller.abort(); }, 70000);

      try {
        const clientId = LM.ChatStore ? LM.ChatStore.getClientId() : 'asc_guest';
        const lang = LM.I18n ? LM.I18n.lang() : 'ru';
        const cultureMode = buildCultureMode();
        const allowCloudflareFallback = cleanImages.length === 0 && isCloudflareFallbackConsented();
        const curDay = (isActivePlanRevision && LM.PlanStore) ? LM.PlanStore.getCurrentDayNumber(basePlan) : 1;

        const parsedRes = await requestJson('/api/plan/revise', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller ? controller.signal : undefined,
          body: JSON.stringify({
            clientId: clientId,
            lang: lang,
            cultureMode: cultureMode,
            participatingMentorIds: mentors,
            addMentors: addMentors,
            isActivePlanRevision: isActivePlanRevision,
            currentDay: curDay,
            changeRequest: changeRequest,
            preferences: opts.preferences || {},
            basePlan: basePlan,
            images: cleanImages,
            explicitConsent: cleanImages.length > 0 ? true : undefined,
            allowCloudflareFallback: allowCloudflareFallback
          })
        });

        if (parsedRes.ok && parsedRes.json && parsedRes.json.ok && parsedRes.json.data && parsedRes.json.data.plan) {
          const revPlan = parsedRes.json.data.plan;
          const proposalType = addMentors.length
            ? 'add_mentor'
            : (isActivePlanRevision ? 'revise_active' : 'revise_proposal');
          const effectiveMentors = Array.from(new Set([].concat(mentors, addMentors)));
          const proposal = LM.PlanStore
            ? LM.PlanStore.saveProposal({
                threadId: tid,
                proposalType: proposalType,
                targetPlanId: isActivePlanRevision ? basePlan.id : (parentProp && parentProp.targetPlanId),
                parentProposalId: parentProp ? parentProp.id : null,
                participatingMentorIds: mentors,
                addMentors: addMentors,
                goalDescription: (parentProp && parentProp.goalDescription) || (basePlan.goals && basePlan.goals.summary) || '',
                preferences: (parentProp && parentProp.preferences) || basePlan.preferences || {},
                changeRequest: changeRequest,
                revisionSummary: parsedRes.json.data.revisionSummary || revPlan.revisionSummary || changeRequest,
                plan: revPlan
              })
            : { id: 'prop_' + Date.now(), participatingMentorIds: effectiveMentors, proposalType: proposalType, plan: revPlan };

          if (LM.ChatStore && LM.ChatStore.addPlanProposalMessage) {
            LM.ChatStore.addPlanProposalMessage(tid, proposal, addMentors[0] || mentors[0], revPlan.title);
          }
          return { ok: true, proposal: proposal, meta: parsedRes.json.meta || {} };
        }

        const failFields = extractHttpFailureFields(parsedRes);
        return { ok: false, error: normalizePlanError(Object.assign({ threadId: tid }, failFields), 'revise') };
      } catch (err) {
        const isAbort = err && err.name === 'AbortError';
        return {
          ok: false,
          error: normalizePlanError({
            threadId: tid,
            code: isAbort ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
            status: isAbort ? 504 : 0,
            retryable: true
          }, 'revise')
        };
      } finally {
        clearTimeout(timer);
        planInFlight.delete(tid);
      }
    }
  };
})();
