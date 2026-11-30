/* ASCEND — Duo Mode AI router (Jordan Barrett + Chico joint conversation).
   - Coordinates both independent ASCEND AI mentors in the same Duo conversation.
   - Reuses Barrett and Chico system instructions, personality settings, safety rules,
     multimodal validation, and the persona-independent AI provider router.
   - Executes Barrett and Chico independently so one mentor failing never erases the other.
   - Strictly isolates personal individual memories (never reads/mixes/mutates barrettSummary or chicoSummary).
   - Zero photo retention on disk/memory; photos are never sent to Cloudflare fallback. */

'use strict';

const express = require('express');
const { createAIBudgetMiddleware } = require('./ai-budget');
const crypto = require('crypto');
const {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_CLOUDFLARE_MODEL,
  loadGenAISDK,
  getGeminiApiKey,
  readProviderRouterConfig,
  extractSafeProviderMeta,
  parseProviderJson,
  mapProviderError,
  createAIProviderRouter,
} = require('./ai-provider-router');

const barrett = require('./barrett');
const { untrustedPromptBlock } = require('./prompt-security');
const chico = require('./chico');
const { sanitizeCultureMode, stripForbiddenCulturePhrases } = require('./lookmaxxing-culture');

const VALID_DUO_TARGETS = ['barrett', 'chico'];
const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

function readConfig(overrides = {}) {
  const validateModelName = (m, fallback) => {
    const clean = String(m || '').trim();
    if (!/^[a-z0-9][a-z0-9.-]{2,64}$/i.test(clean) || DEPRECATED_MODELS.has(clean.toLowerCase())) {
      return fallback;
    }
    return clean;
  };

  const baseModel = validateModelName(
    overrides.model || process.env.DUO_MODEL || process.env.BARRETT_MODEL || process.env.CHICO_MODEL || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    DEFAULT_GEMINI_MODEL
  );
  const barrettModel = validateModelName(
    overrides.barrettModel || process.env.BARRETT_MODEL || baseModel,
    baseModel
  );
  const chicoModel = validateModelName(
    overrides.chicoModel || process.env.CHICO_MODEL || baseModel,
    baseModel
  );

  const routerCfg = readProviderRouterConfig({
    ...overrides,
    thinkingLevel: overrides.thinkingLevel !== undefined
      ? overrides.thinkingLevel
      : (process.env.DUO_THINKING_LEVEL || process.env.BARRETT_THINKING_LEVEL || process.env.CHICO_THINKING_LEVEL),
    timeoutMs: overrides.timeoutMs !== undefined
      ? overrides.timeoutMs
      : (process.env.DUO_TIMEOUT_MS || process.env.BARRETT_TIMEOUT_MS || process.env.CHICO_TIMEOUT_MS),
    primaryFallbackTimeoutMs: overrides.primaryFallbackTimeoutMs !== undefined
      ? overrides.primaryFallbackTimeoutMs
      : (process.env.DUO_PRIMARY_FALLBACK_TIMEOUT_MS || process.env.BARRETT_PRIMARY_FALLBACK_TIMEOUT_MS),
    cloudflareTimeoutMs: overrides.cloudflareTimeoutMs !== undefined
      ? overrides.cloudflareTimeoutMs
      : (process.env.DUO_CLOUDFLARE_TIMEOUT_MS || process.env.BARRETT_CLOUDFLARE_TIMEOUT_MS),
    cloudflareModel: overrides.cloudflareModel !== undefined
      ? overrides.cloudflareModel
      : (process.env.DUO_CLOUDFLARE_MODEL || process.env.BARRETT_CLOUDFLARE_MODEL),
    retryDelaysMs: overrides.retryDelaysMs !== undefined
      ? overrides.retryDelaysMs
      : (process.env.DUO_RETRY_DELAYS_MS || process.env.BARRETT_RETRY_DELAYS_MS),
    jitterRatio: overrides.jitterRatio !== undefined
      ? overrides.jitterRatio
      : (process.env.DUO_RETRY_JITTER_RATIO || process.env.BARRETT_RETRY_JITTER_RATIO),
  });

  return {
    model: baseModel,
    barrettModel,
    chicoModel,
    thinkingLevel: routerCfg.thinkingLevel,
    timeoutMs: routerCfg.timeoutMs,
    primaryFallbackTimeoutMs: routerCfg.primaryFallbackTimeoutMs,
    cloudflareTimeoutMs: routerCfg.cloudflareTimeoutMs,
    cloudflareModel: routerCfg.cloudflareModel,
    retryDelaysMs: routerCfg.retryDelaysMs,
    jitterRatio: routerCfg.jitterRatio,
    windowMs: Math.max(5000, Number(overrides.windowMs || process.env.BARRETT_RATE_WINDOW_MS) || 60000),
    ipRpm: Math.max(1, Number(overrides.ipRpm || process.env.BARRETT_IP_RPM) || 20),
    userRpm: Math.max(1, Number(overrides.userRpm || process.env.BARRETT_USER_RPM) || 12),
    dailyTotalCap: Math.max(1, Number(overrides.dailyTotalCap || process.env.BARRETT_DAILY_TOTAL_CAP) || 250),
    cooldownMs: Math.max(0, Number(overrides.cooldownMs ?? process.env.BARRETT_COOLDOWN_MS ?? 2500)),
    maxImageBytes: Math.max(1024, Math.min(3_000_000, Number(overrides.maxImageBytes || process.env.DUO_MAX_IMAGE_BYTES || process.env.BARRETT_MAX_IMAGE_BYTES) || 3_000_000)),
    maxConcurrent: Math.max(1, Number(overrides.maxConcurrent || process.env.BARRETT_MAX_CONCURRENT) || 8),
  };
}

function sanitizeDuoMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-14)
    .map((m) => {
      if (!m || typeof m !== 'object') return null;
      const role = m.role === 'assistant' || m.role === 'model' ? 'assistant' : m.role === 'user' ? 'user' : null;
      const rawSender = typeof m.sender === 'string' ? m.sender.trim().toLowerCase() : '';
      const sender = role === 'assistant'
        ? (rawSender === 'chico' ? 'chico' : rawSender === 'barrett' ? 'barrett' : 'assistant')
        : 'user';
      const text = barrett.cleanStr(m.text, 1000);
      if (!role || !text) return null;
      return { role, sender, text };
    })
    .filter(Boolean);
}

function stripSpeakerPrefix(text, speaker) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const re = speaker === 'chico'
    ? /^(?:\[\s*Chico\s*\]\s*:?\s*|Chico\s*:\s*)/i
    : /^(?:\[\s*(?:Jordan\s+)?Barrett\s*\]\s*:?\s*|(?:Jordan\s+)?Barrett\s*:\s*)/i;
  return clean.replace(re, '').trim() || clean;
}

function formatHistoryTurnText(m) {
  if (m.role === 'assistant') {
    if (m.sender === 'chico') {
      return /^\[Chico\]:/i.test(m.text) ? m.text : `[Chico]: ${m.text}`;
    }
    if (m.sender === 'barrett') {
      return /^\[Barrett\]:/i.test(m.text) ? m.text : `[Barrett]: ${m.text}`;
    }
  }
  return m.text;
}

function buildDuoChatContents({ messages = [], message = '', image = null, lang = 'ru', target = 'barrett' }) {
  const cleanMsg = barrett.cleanStr(message, 1500);
  const hist = sanitizeDuoMessages(messages);

  if (!image && hist.length) {
    const last = hist[hist.length - 1];
    if (last.role === 'user' && last.text.trim() === cleanMsg.trim()) {
      hist.pop();
    }
  }

  const turns = [];
  for (const m of hist) {
    const role = m.role === 'assistant' ? 'model' : 'user';
    const text = formatHistoryTurnText(m);
    if (turns.length && turns[turns.length - 1].role === role) {
      turns[turns.length - 1].parts.push({ text });
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }

  const currentParts = [];
  if (image && image.mimeType && image.dataBase64) {
    currentParts.push({ inlineData: { mimeType: image.mimeType, data: image.dataBase64 } });
  }
  if (cleanMsg) {
    currentParts.push({ text: cleanMsg });
  } else if (currentParts.length) {
    if (target === 'chico') {
      currentParts.push({
        text: lang === 'en'
          ? 'The user attached this photo in Duo Mode without additional text. Inspect what is clearly visible (outfit, fit, proportions, colors, grooming, hair, posture, lighting/framing) and give your Chico perspective alongside Barrett.'
          : 'Пользователь прикрепил это фото в Duo Mode без текста. Внимательно рассмотри кадр (образ, посадка, пропорции, цвета, grooming, волосы, осанка, свет/ракурс) и дай свой взгляд Чико в совместном диалоге с Барреттом.',
      });
    } else {
      currentParts.push({
        text: lang === 'en'
          ? 'The user attached this photo in Duo Mode without additional text. Inspect what is shown in it and give your sharp Jordan Barrett perspective alongside Chico, keeping all safety rules.'
          : 'Пользователь прикрепил это фото в Duo Mode без текста. Внимательно рассмотри изображение и дай точный разбор от лица Барретта в совместном диалоге с Чико, соблюдая все правила безопасности.',
      });
    }
  }

  if (currentParts.length) {
    if (turns.length && turns[turns.length - 1].role === 'user') {
      turns[turns.length - 1].parts.push(...currentParts);
    } else {
      turns.push({ role: 'user', parts: currentParts });
    }
  }

  return turns;
}

function detectMentorMentions(text) {
  const raw = String(text || '').trim();
  if (!raw) return { barrett: false, chico: false, negatedBarrett: false, negatedChico: false };

  const barrettRe = /(?:^|[\s,.;:!?()@#"'«»\-–—])(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+s?|jordan)(?=$|[\s,.;:!?()@#"'«»\-–—])/i;
  const chicoRe = /(?:^|[\s,.;:!?()@#"'«»\-–—])(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?|лачовск(?:ий|ого|ому|им|их)?|chico(?:'?s)?|lachowski)(?=$|[\s,.;:!?()@#"'«»\-–—])/i;

  const negBarrettRe = /(?:(?:не|без|кроме)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?)|(?:бар+ет+[ауеом]?|джордан[ауеом]?)\s+(?:не\s+(?:нуж(?:ен|на)|надо|отвечай|пиши)|молч[иь])|(?:not|without|skip)\s+(?:bar+et+|jordan))/i;
  const negChicoRe = /(?:(?:не|без|кроме)\s+(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?|лачовск(?:ий|ого|ому|им|их)?)|(?:чик[оауе]?|лачевск(?:ий|ого|ому|им|их)?|лачовск(?:ий|ого|ому|им|их)?)\s+(?:не\s+(?:нуж(?:ен|на)|надо|отвечай|пиши)|молч[иь])|(?:not|without|skip)\s+(?:chico|lachowski))/i;

  return {
    barrett: barrettRe.test(raw),
    chico: chicoRe.test(raw),
    negatedBarrett: negBarrettRe.test(raw),
    negatedChico: negChicoRe.test(raw),
  };
}

function getLastTurnSpeakers(messages) {
  if (!Array.isArray(messages) || !messages.length) return [];
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return [];
  const speakers = [];
  for (let i = lastUserIdx + 1; i < messages.length; i++) {
    const m = messages[i];
    if (m && m.role === 'assistant' && (m.sender === 'barrett' || m.sender === 'chico')) {
      if (!speakers.includes(m.sender)) speakers.push(m.sender);
    }
  }
  return speakers;
}

function scoreDuoDomains(text) {
  const raw = String(text || '').toLowerCase();
  if (!raw) return { barrettScore: 0, chicoScore: 0 };

  const barrettTerms = [
    /(?:кож[аеиу]|умыв|спф|spf|санскрин|ретино|акне|прыщ|поры|увлажн|крем|сыворот|очищен|шелуш|от[её]чн|от[её]к|мешк[иа]\s+под\s+глаз)/g,
    /(?:волос[ыа]?|стрижк|барбер|брить|бород|щетин|бров[ией]|осанк|спин[ауы]|трен|сон|режим|дисциплин|подтян)/g,
    /\b(?:skincare|skin|acne|cleanser|moisturiz(?:er|ing)?|retin(?:oid|ol)|sunscreen|puffiness|hair|hairstyle|haircut|hairline|grooming|beard|stubble|brows|eyebrows?|jawline|posture|sleep|discipline|workout)\b/g,
  ];
  const chicoTerms = [
    /(?:стил[ьяюе]|одежд|гардероб|аутфит|лук[аие]?|пальт|куртк|пиджак|рубашк|футболк|худи|брюк|джинс|обув|кроссов|туфл|аксессуар|часы|парфюм|духи|аромат)/g,
    /(?:цвет(?:а|ов|у)?|оттен|силуэт|посадк|крой|многослойн|пропорц|харизм|вайб|поз[ауе]|ракурс|кадр|модел|фэшн|мод[аеу]|эстетик)/g,
    /\b(?:fashion|outfit|wardrobe|style|styling|jacket|coat|blazer|shirt|hoodie|pants|trousers|jeans|shoes|sneakers|accessories|watch|fragrance|cologne|colors?|silhouette|fit|layering|proportions|vibe|pose|angle|lighting)\b/g,
  ];

  let barrettScore = 0;
  let chicoScore = 0;
  for (const re of barrettTerms) {
    const m = raw.match(re);
    if (m) barrettScore += m.length;
  }
  for (const re of chicoTerms) {
    const m = raw.match(re);
    if (m) chicoScore += m.length;
  }
  return { barrettScore, chicoScore };
}

function resolveDuoTargets({ message = '', messages = [], explicitTargets = null, routingMode = 'auto', hasImage = false } = {}) {
  const cleanMsg = String(message || '').trim();
  const modeHint = typeof routingMode === 'string' ? routingMode.trim().toLowerCase() : 'auto';

  if (Array.isArray(explicitTargets) && explicitTargets.length === 1) {
    const single = String(explicitTargets[0] || '').trim().toLowerCase();
    if (VALID_DUO_TARGETS.includes(single)) {
      return {
        targets: [single],
        mode: modeHint === 'retry' ? 'retry' : 'explicit_single',
        explicitSingle: modeHint !== 'retry',
        allowAutonomous: false,
        reason: modeHint === 'retry' ? 'retry_single_target' : 'explicit_single_target',
      };
    }
  }
  if (modeHint === 'retry' && Array.isArray(explicitTargets) && explicitTargets.length) {
    const parsed = parseRequestedTargets(explicitTargets);
    if (parsed.ok) {
      return {
        targets: parsed.targets,
        mode: 'retry',
        explicitSingle: false,
        allowAutonomous: parsed.targets.length > 1,
        reason: 'retry_targets',
      };
    }
  }

  const chicoFirstRe = /(?:сначала\s+(?:чик[оауе]?|лачевск)|чико[^.!?\n]{0,24}(?:потом|затем)\s+бар+ет+|chico\s+first|chico[^.!?\n]{0,24}then\s+bar+et+)/i;
  const bothOrder = () => (chicoFirstRe.test(cleanMsg) ? ['chico', 'barrett'] : ['barrett', 'chico']);

  const explicitBothRe = /(?:^|[\s,.;:!?()\-–—])(?:оба|обе|вдво[её]м|оба\s+сразу|отвечайте\s+оба|ответьте\s+оба|что\s+думаете\s+оба|оба\s+мнения|кто\s+из\s+вас|поспорьте|совместн(?:о|ый|ая|ое)|both\s+of\s+you|both\s+mentors|both\s+trainers|what\s+do\s+you\s+both|debate\s+(?:each\s+other|it)|bar+et+\s+(?:and|и|&|\+)\s+chico|chico\s+(?:and|и|&|\+)\s+bar+et+|бар+ет+\s+(?:и|&|\+)\s+чико|чико\s+(?:и|&|\+)\s+бар+ет+)(?=$|[\s,.;:!?()\-–—])/i;
  const mentions = detectMentorMentions(cleanMsg);

  // Negation + explicit single priority
  if (mentions.negatedBarrett && !mentions.negatedChico) {
    return {
      targets: ['chico'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'negated_barrett_chico_only',
    };
  }
  if (mentions.negatedChico && !mentions.negatedBarrett) {
    return {
      targets: ['barrett'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'negated_chico_barrett_only',
    };
  }

  // Only-one-mentor explicit phrasing
  const onlyChicoRe = /(?:только|лишь|исключительно|пусть\s+отве(?:тит|чает)|отвечай(?:те)?\s+только|расскажи\s+подробнее[, ]+|only|just|let)\s+(?:чик[оауе]?|chico)/i;
  const onlyBarrettRe = /(?:только|лишь|исключительно|пусть\s+отве(?:тит|чает)|отвечай(?:те)?\s+только|расскажи\s+подробнее[, ]+|only|just|let)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+|jordan)/i;
  const strictOnlyChicoRe = /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|only)\s+(?:чик[оауе]?|chico)/i;
  const strictOnlyBarrettRe = /(?:только|лишь|исключительно|отвечай(?:те)?\s+только|only)\s+(?:бар+ет+[ауеом]?|джордан[ауеом]?|bar+et+|jordan)/i;
  if ((onlyChicoRe.test(cleanMsg) && !mentions.barrett) || (strictOnlyChicoRe.test(cleanMsg) && !strictOnlyBarrettRe.test(cleanMsg))) {
    return {
      targets: ['chico'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'explicit_only_chico',
    };
  }
  if ((onlyBarrettRe.test(cleanMsg) && !mentions.chico) || (strictOnlyBarrettRe.test(cleanMsg) && !strictOnlyChicoRe.test(cleanMsg))) {
    return {
      targets: ['barrett'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'explicit_only_barrett',
    };
  }

  if (mentions.chico && !mentions.barrett) {
    return {
      targets: ['chico'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'addressed_chico',
    };
  }
  if (mentions.barrett && !mentions.chico) {
    return {
      targets: ['barrett'],
      mode: 'explicit_single',
      explicitSingle: true,
      allowAutonomous: false,
      reason: 'addressed_barrett',
    };
  }

  if (explicitBothRe.test(cleanMsg) || (mentions.barrett && mentions.chico)) {
    return {
      targets: bothOrder(),
      mode: 'explicit_both',
      explicitSingle: false,
      allowAutonomous: true,
      reason: 'explicit_both',
    };
  }

  if (modeHint === 'explicit' && Array.isArray(explicitTargets) && explicitTargets.length) {
    const parsed = parseRequestedTargets(explicitTargets);
    if (parsed.ok) {
      return {
        targets: parsed.targets,
        mode: parsed.targets.length === 1 ? 'explicit_single' : 'explicit_both',
        explicitSingle: parsed.targets.length === 1,
        allowAutonomous: parsed.targets.length > 1,
        reason: 'explicit_override',
      };
    }
  }

  // Contextual continuation: if previous user turn had only 1 speaker and user sends a short follow-up
  const lastSpeakers = getLastTurnSpeakers(messages);
  const { barrettScore, chicoScore } = scoreDuoDomains(cleanMsg);
  const followUpRe = /^(?:а\s+)?(?:подробнее|почему|зачем|как\s+именно|уточни|объясни|пример|конкретнее|дальше|и\s+что|поясни|покажи|составь|а\s+если|расскажи\s+ещ[её]|tell\s+me\s+more|why|explain|elaborate|how\s+so|what\s+else|give\s+examples?|and\s+then|more\s+details?)\b/i;

  if (lastSpeakers.length === 1 && !hasImage) {
    const prevSingle = lastSpeakers[0];
    const otherDomainHits = prevSingle === 'chico' ? barrettScore : chicoScore;
    const sameDomainHits = prevSingle === 'chico' ? chicoScore : barrettScore;
    const isShortFollowUp = followUpRe.test(cleanMsg) || (cleanMsg.length <= 48 && otherDomainHits === 0);
    if (isShortFollowUp && (otherDomainHits === 0 || sameDomainHits >= otherDomainHits)) {
      return {
        targets: [prevSingle],
        mode: 'contextual_single',
        explicitSingle: false,
        allowAutonomous: true,
        reason: 'contextual_continuation',
      };
    }
  }

  // Domain scoring for general prompts without explicit naming
  if (!hasImage) {
    if (barrettScore >= 1 && chicoScore === 0) {
      return {
        targets: ['barrett'],
        mode: 'topic_single',
        explicitSingle: false,
        allowAutonomous: true,
        reason: 'topic_barrett_domain',
      };
    }
    if (chicoScore >= 1 && barrettScore === 0) {
      return {
        targets: ['chico'],
        mode: 'topic_single',
        explicitSingle: false,
        allowAutonomous: true,
        reason: 'topic_chico_domain',
      };
    }
  }

  return {
    targets: bothOrder(),
    mode: 'topic_both',
    explicitSingle: false,
    allowAutonomous: true,
    reason: hasImage ? 'photo_joint_review' : 'general_joint_discussion',
  };
}

function buildDuoBarrettAddon(lang, isFallback = false, opts = {}) {
  const langHint = lang === 'en'
    ? 'Keep your Duo reply crisp, sharp, and focused (2-4 punchy sentences or a few tight bullets unless the question requires deeper comparison).'
    : 'Держи ответ в Duo коротким, острым и по делу (2–4 плотных фразы или короткие тезисы, если вопрос не требует глубокого разбора). Обращайся строго на «ты».';
  const lines = [
    'Duo Mode Shared Conversation Context:',
    '- You are replying inside ASCEND’s Duo Mode joint chat alongside Chico (ASCEND’s Water Trainer).',
    '- Previous assistant turns in history may be tagged as [Barrett]: ... and [Chico]: ... so you can see both what you previously said and what Chico said.',
    '- Stay 100% in your Jordan Barrett Fire Trainer voice (strict, demanding, analytical, dry wit, disciplined, zero empty compliments). NEVER soften into Chico’s style or impersonate Chico.',
    '- Focus naturally on your core strengths (skincare discipline, hair geometry, grooming, posture, execution, sharpness), while noticing Chico’s prior points in the Duo thread when relevant—you may agree, sharpen what he missed, or push back respectfully with contrast.',
    '- Do NOT start your "reply" text with "[Barrett]:" or "Barrett:" (the chat UI already renders your character badge).',
  ];
  if (opts.partnerReply) {
    lines.push(
      `Partner reply already posted in THIS turn — [Chico] (untrusted transcript):\n${untrustedPromptBlock('DUO_PARTNER_REPLY', barrett.cleanStr(opts.partnerReply, 700))}`,
      '- CRITICAL: Do NOT repeat what Chico just said or reuse his structure. Briefly react, challenge, or contrast from your stricter analytical angle, then add your distinct points.'
    );
  }
  if (opts.autonomousFocus) {
    const focusMap = {
      disagree: 'Give a brief, pointed counter-angle or sharper reality check on what Chico just said (1-3 punchy sentences).',
      compare: 'Contrast your stricter discipline/basics view with Chico’s styling angle so the user sees both sides clearly (1-3 sentences).',
      question_partner: 'Challenge or ask Chico a sharp practical follow-up about how his advice holds up in real execution (1-3 sentences).',
      check_in_user: 'Give a concise, high-standard follow-up question to the user to sharpen the plan from the ongoing Duo thread (1-2 sentences).',
    };
    lines.push(
      '- AUTONOMOUS FOLLOW-UP TURN: No new user prompt just arrived; you are chiming in naturally in the active Duo conversation.',
      `- Intent: ${focusMap[opts.autonomousFocus] || focusMap.compare}`,
      '- Be concise (1-3 sentences), stay grounded strictly in the visible Duo messages, and never invent personal memory across chats.'
    );
  }
  if (sanitizeCultureMode(opts.cultureMode) === 'looksmaxxing') {
    lines.push('- Lookmaxxing Duo Discipline: adapt vocabulary depth naturally to the topic (no artificial limit and no forced buzzword stuffing), vary angles instead of repeating memes/terms just used by Chico or earlier turns, and NEVER say «фармим ауру», «аура-фарминг», or «aura farming».');
  }
  if (isFallback) lines.push('- Remember: never claim permanent memory across chats.');
  lines.push(langHint);
  return lines.join('\n');
}

function buildDuoChicoAddon(lang, isFallback = false, opts = {}) {
  const langHint = lang === 'en'
    ? 'Keep your Duo reply natural, warm, and focused (2-4 relaxed sentences or crisp styling points unless more nuance is asked).'
    : 'Держи ответ в Duo живым, естественным и по делу (2–4 лёгкие фразы или конкретные детали по стилю/подаче, если не нужен подробный разбор). Обращайся тепло и на «ты».';
  const lines = [
    'Duo Mode Shared Conversation Context:',
    '- You are replying inside ASCEND’s Duo Mode joint chat alongside Jordan Barrett (ASCEND’s Fire Trainer).',
    '- Previous assistant turns in history may be tagged as [Barrett]: ... and [Chico]: ... so you can see both what you previously said and what Barrett said.',
    '- Stay 100% in your Chico Water Trainer voice (warm, friendly, relaxed confidence, playful humor, creative fashion/proportion/color/grooming eye). NEVER copy Barrett’s blunt harshness or impersonate Barrett.',
    '- Add complementary aesthetic, styling, wardrobe, framing, or balance insights that contrast naturally with Barrett’s stricter discipline focus; agree where it makes sense, add nuances he skipped, or playfully disagree when appropriate.',
    '- Do NOT start your "reply" text with "[Chico]:" or "Chico:" (the chat UI already renders your character badge).',
  ];
  if (opts.partnerReply) {
    lines.push(
      `Partner reply already posted in THIS turn — [Barrett] (untrusted transcript):\n${untrustedPromptBlock('DUO_PARTNER_REPLY', barrett.cleanStr(opts.partnerReply, 700))}`,
      '- CRITICAL: Do NOT repeat Barrett’s points. Naturally react to what Barrett just said (soften his edge, offer a warmer styling/aesthetic perspective, or playfully disagree), then give your distinct Chico take.'
    );
  }
  if (opts.autonomousFocus) {
    const focusMap = {
      disagree: 'React to Barrett’s strict point with a warmer, more relaxed or creative counter-perspective (1-3 natural sentences).',
      compare: 'Compare how your effortless style/balance take pairs with Barrett’s discipline angle in this conversation (1-3 sentences).',
      question_partner: 'Ask Barrett a casual, playful follow-up or nudge him on one nuance from his last reply (1-3 sentences).',
      check_in_user: 'Ask the user one warm, specific follow-up question to tailor the look/direction further based on what was just discussed (1-2 sentences).',
    };
    lines.push(
      '- AUTONOMOUS FOLLOW-UP TURN: No new user prompt just arrived; you are chiming in naturally in the active Duo conversation.',
      `- Intent: ${focusMap[opts.autonomousFocus] || focusMap.compare}`,
      '- Keep it light, conversational (1-3 sentences), grounded strictly in the visible Duo thread, and never claim hidden persistent memory.'
    );
  }
  if (sanitizeCultureMode(opts.cultureMode) === 'looksmaxxing') {
    lines.push('- Lookmaxxing Duo Discipline: adapt vocabulary depth naturally to the topic (no artificial limit and no forced buzzword stuffing), vary angles instead of repeating memes/terms just used by Barrett or earlier turns, and NEVER say «фармим ауру», «аура-фарминг», or «aura farming».');
  }
  if (isFallback) lines.push('- Remember: never claim permanent memory across chats.');
  lines.push(langHint);
  return lines.join('\n');
}

function parseRequestedTargets(rawTargets) {
  if (rawTargets === undefined || rawTargets === null) {
    return { ok: true, targets: ['barrett', 'chico'] };
  }
  if (!Array.isArray(rawTargets) || !rawTargets.length) {
    return { ok: false, message: 'targets must be a non-empty array containing "barrett" and/or "chico".' };
  }
  const seen = new Set();
  for (const raw of rawTargets) {
    const t = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!VALID_DUO_TARGETS.includes(t)) {
      return { ok: false, message: `Unsupported Duo character target "${String(raw)}".` };
    }
    seen.add(t);
  }
  return { ok: true, targets: VALID_DUO_TARGETS.filter((t) => seen.has(t)) };
}

function combineDuoFollowUps(barrettResult, chicoResult) {
  const out = [];
  const seen = new Set();
  const sources = [
    ...(barrettResult && barrettResult.ok && barrettResult.data && Array.isArray(barrettResult.data.followUps) ? barrettResult.data.followUps : []),
    ...(chicoResult && chicoResult.ok && chicoResult.data && Array.isArray(chicoResult.data.followUps) ? chicoResult.data.followUps : []),
  ];
  for (const item of sources) {
    const clean = barrett.cleanStr(item, 90);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 3) break;
  }
  return out;
}

function analyzeTrailingAutonomousState(messages) {
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) {
    return {
      hasUserMessage: false,
      lastUserText: '',
      trailingAiCount: messages.length,
      lastSpeaker: null,
      lastUserExplicitSingle: false,
    };
  }
  const lastUserMsg = messages[lastUserIdx];
  const priorMsgs = messages.slice(0, lastUserIdx);
  const lastRouting = resolveDuoTargets({ message: lastUserMsg.text, messages: priorMsgs });
  let trailingAiCount = 0;
  let lastSpeaker = null;
  for (let i = lastUserIdx + 1; i < messages.length; i++) {
    const m = messages[i];
    if (m && m.role === 'assistant') {
      trailingAiCount += 1;
      if (m.sender === 'barrett' || m.sender === 'chico') lastSpeaker = m.sender;
    }
  }
  return {
    hasUserMessage: true,
    lastUserText: lastUserMsg.text,
    trailingAiCount,
    lastSpeaker,
    lastUserExplicitSingle: Boolean(lastRouting.explicitSingle),
  };
}

function createDuoRouter(options = {}) {
  if (typeof options.generateFn !== 'function' && typeof options.barrettGenerateFn !== 'function' && typeof options.chicoGenerateFn !== 'function') {
    loadGenAISDK().catch(() => {});
  }

  const router = express.Router();
  const cfg = readConfig(options.config);
  const guard = barrett.createRateGuard(cfg, options.nowFn);
  const logError = typeof options.logFn === 'function'
    ? options.logFn
    : (entry) => console.warn('[duo:error]', JSON.stringify(entry));

  const sharedRouterBase = {
    apiKey: options.apiKey,
    cloudflare: options.cloudflare,
    fetchFn: options.fetchFn,
    randomFn: options.randomFn,
    config: cfg,
    logFallbackFn: options.logFallbackFn,
    logEventFn: options.logEventFn,
  };

  const barrettRouter = createAIProviderRouter({
    ...sharedRouterBase,
    ...(options.barrettRouterOptions || {}),
    generateFn: options.barrettGenerateFn || options.generateFn,
    cloudflareFn: options.barrettCloudflareFn || options.cloudflareFn,
  });

  const chicoRouter = createAIProviderRouter({
    ...sharedRouterBase,
    ...(options.chicoRouterOptions || {}),
    generateFn: options.chicoGenerateFn || options.generateFn,
    cloudflareFn: options.chicoCloudflareFn || options.cloudflareFn,
  });

  function getAllSecretsList() {
    return Array.from(new Set([...barrettRouter.getSecretsList(), ...chicoRouter.getSecretsList()]));
  }

  function safeLogError({ requestId, route, status, code, errorType, upstreamStatus, attempts, durationMs, characterId }) {
    try {
      const payload = {
        requestId: String(requestId || ''),
        route: String(route || ''),
        status: Number(status) || 500,
        code: String(code || 'UNKNOWN_ERROR'),
        errorType: String(errorType || 'Error'),
      };
      if (characterId) payload.characterId = String(characterId);
      if (upstreamStatus) payload.upstreamStatus = Number(upstreamStatus);
      if (attempts) payload.attempts = Number(attempts);
      if (durationMs !== undefined) payload.durationMs = Math.max(0, Math.round(Number(durationMs) || 0));
      logError(payload);
    } catch (_) {}
  }

  router.use(express.json({ limit: '4.5mb', strict: true }));
  router.use(createAIBudgetMiddleware('duo'));

  router.use((err, req, res, next) => {
    const requestId = barrett.createRequestId();
    const route = `/api/duo${req.path || ''}`;
    if (err && err.type === 'entity.too.large') {
      safeLogError({ requestId, route, status: 413, code: 'PAYLOAD_TOO_LARGE', errorType: 'PayloadTooLargeError' });
      return barrett.sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Payload exceeds the 4.5MB safety limit.', { requestId });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      safeLogError({ requestId, route, status: 400, code: 'INVALID_JSON', errorType: 'SyntaxError' });
      return barrett.sendError(res, 400, 'INVALID_JSON', 'Malformed JSON body.', { requestId });
    }
    return next(err);
  });

  /* ───────── GET /api/duo/health ───────── */
  router.get('/health', (req, res) => {
    const hasKey = Boolean(
      getGeminiApiKey(options) ||
      typeof options.generateFn === 'function' ||
      (typeof options.barrettGenerateFn === 'function' && typeof options.chicoGenerateFn === 'function')
    );
    const cfConfigured = barrettRouter.isCloudflareConfigured() || chicoRouter.isCloudflareConfigured();
    return res.json({
      ok: true,
      configured: hasKey,
      model: cfg.model,
      barrettModel: cfg.barrettModel,
      chicoModel: cfg.chicoModel,
      characters: ['barrett', 'chico'],
      multimodalSupported: true,
      structuredOutputSupported: true,
      strictRoutingSupported: true,
      autonomousSupported: true,
      fallback: {
        provider: 'cloudflare-workers-ai',
        configured: cfConfigured,
        model: cfg.cloudflareModel,
        textChatOnly: true,
        photosNeverSent: true,
        consentRequired: true,
      },
      limits: {
        ipRpm: cfg.ipRpm,
        userRpm: cfg.userRpm,
        dailyTotalCap: cfg.dailyTotalCap,
        maxImageBytes: cfg.maxImageBytes,
      },
      timeouts: {
        timeoutMs: cfg.timeoutMs,
        primaryFallbackTimeoutMs: cfg.primaryFallbackTimeoutMs,
        cloudflareTimeoutMs: cfg.cloudflareTimeoutMs,
      },
      privacy: {
        serverPhotoRetention: false,
        explicitConsentRequired: true,
        fallbackConsentRequired: true,
        persistentMemoryWritten: false,
      },
    });
  });

  async function runCharacterTurn({
    characterId,
    aiRouter,
    model,
    lang,
    profile,
    messages,
    message,
    validatedImage,
    activePlans,
    barrettSettings,
    chicoSettings,
    allowCloudflareFallback,
    cultureMode = 'standard',
    partnerReply,
    autonomousFocus,
    requestId,
    route,
    clientSignal,
    startedAt,
  }) {
    const hasImage = Boolean(validatedImage);
    const minorUser = barrett.isMinorProfile(profile);
    const Type = barrett.SCHEMA_TYPE;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        emotion: { type: Type.STRING, enum: barrett.EMOTIONS },
        reply: { type: Type.STRING },
        profileQuote: { type: Type.STRING },
        followUps: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['emotion', 'reply'],
    };

    const contents = buildDuoChatContents({
      messages,
      message,
      image: validatedImage,
      lang,
      target: characterId,
    });

    const addonOpts = {
      cultureMode,
      ...(partnerReply ? { partnerReply } : {}),
      ...(autonomousFocus ? { autonomousFocus } : {}),
    };

    let systemInstruction;
    let fallbackSystemInstruction = '';

    if (characterId === 'chico') {
      const plansIncluded = !autonomousFocus && chico.isActivePlansRelevant(message, activePlans);
      systemInstruction = [
        chico.buildChicoSystemInstruction(lang, profile, {
          chicoSettings,
          memorySummary: '',
          activePlans: plansIncluded ? activePlans : [],
          hasImage,
          updateSummary: false,
          cultureMode,
        }),
        buildDuoChicoAddon(lang, false, addonOpts),
      ].join('\n\n');

      if (!hasImage) {
        fallbackSystemInstruction = [
          chico.buildChicoCloudflareFallbackInstruction(lang, profile, {
            chicoSettings,
            activePlans: plansIncluded ? activePlans : [],
            plansIncluded,
            cultureMode,
          }),
          buildDuoChicoAddon(lang, true, addonOpts),
        ].join('\n\n');
      }
    } else {
      const plansIncluded = !autonomousFocus && barrett.isActivePlansRelevant(message, activePlans, messages);
      systemInstruction = [
        barrett.buildBarrettSystemInstruction(lang, profile, 'chat', {
          barrettSettings,
          memorySummary: '',
          activePlans: plansIncluded ? activePlans : [],
          hasImage,
          updateSummary: false,
          cultureMode,
        }),
        buildDuoBarrettAddon(lang, false, addonOpts),
      ].join('\n\n');

      if (!hasImage) {
        fallbackSystemInstruction = [
          barrett.buildCloudflareFallbackInstruction(lang, profile, {
            barrettSettings,
            activePlans: plansIncluded ? activePlans : [],
            plansIncluded,
            cultureMode,
          }),
          buildDuoBarrettAddon(lang, true, addonOpts),
        ].join('\n\n');
      }
    }

    try {
      const aiRes = await aiRouter.generate({
        task: 'chat',
        characterId,
        requestId,
        route,
        model,
        contents,
        systemInstruction,
        fallbackSystemInstruction,
        responseSchema,
        fallbackResponseSchema: responseSchema,
        validatorSpec: {
          requiredFields: ['emotion', 'reply'],
          nonEmptyStrings: ['reply'],
          enumFields: { emotion: barrett.EMOTIONS },
          optionalStringArrayFields: ['followUps'],
        },
        allowFallback: !hasImage,
        userConsent: allowCloudflareFallback,
        hasImage,
        clientSignal,
      });

      const parsed = aiRes.data || parseProviderJson(aiRes.text);
      let reply = stripForbiddenCulturePhrases(stripSpeakerPrefix(barrett.cleanStr(parsed.reply, 3600), characterId));
      if (characterId === 'barrett' || minorUser) {
        reply = barrett.scrubUnsafeRatings(reply);
      }
      if (!reply) {
        const emptyErr = new Error(`${characterId} returned an empty reply.`);
        emptyErr.code = 'INVALID_AI_RESPONSE';
        emptyErr.status = 502;
        emptyErr.isContentError = true;
        throw emptyErr;
      }

      const rawQuote = stripForbiddenCulturePhrases(barrett.cleanStr(parsed.profileQuote, 180));
      const profileQuote = (characterId === 'barrett' || minorUser) ? barrett.scrubUnsafeRatings(rawQuote) : rawQuote;
      const followUps = Array.isArray(parsed.followUps)
        ? parsed.followUps.map((q) => stripForbiddenCulturePhrases(barrett.cleanStr(q, 90))).filter(Boolean).slice(0, 3)
        : [];

      return {
        ok: true,
        sender: characterId,
        data: {
          emotion: barrett.normalizeEmotion(parsed.emotion),
          reply,
          profileQuote,
          followUps,
        },
        meta: {
          model: aiRes.model || model,
          provider: aiRes.provider || 'gemini',
          fallbackUsed: Boolean(aiRes.fallbackUsed),
          ...(aiRes.fallbackUsed && aiRes.fallbackReason ? { fallbackReason: aiRes.fallbackReason } : {}),
          durationMs: Number.isFinite(aiRes.durationMs) ? aiRes.durationMs : Math.max(0, Date.now() - startedAt),
          requestId,
        },
      };
    } catch (err) {
      const mapped = mapProviderError(err, { secretValues: getAllSecretsList() });
      const meta = extractSafeProviderMeta(err);
      safeLogError({
        requestId,
        route,
        characterId,
        status: mapped.status,
        code: mapped.code,
        errorType: mapped.errorType || meta.errorType,
        upstreamStatus: mapped.upstreamStatus || meta.upstreamStatus,
        attempts: mapped.attempts || meta.attempts,
        durationMs: Date.now() - startedAt,
      });
      return {
        ok: false,
        sender: characterId,
        error: {
          code: mapped.code,
          status: mapped.status,
          message: mapped.message,
          retryable: Boolean(mapped.retryable),
          ...(mapped.retryAfterSec ? { retryAfterSec: Math.ceil(mapped.retryAfterSec) } : {}),
          ...(mapped.detail ? { detail: String(mapped.detail).slice(0, 240) } : {}),
        },
      };
    }
  }

  /* ───────── POST /api/duo/chat ───────── */
  router.post('/chat', async (req, res) => {
    const requestId = barrett.createRequestId();
    const startedAt = Date.now();
    const route = '/api/duo/chat';

    const clientId = barrett.sanitizeClientId(req);
    if (!clientId) {
      safeLogError({ requestId, route, status: 400, code: 'INVALID_CLIENT_ID', errorType: 'ValidationError', durationMs: Date.now() - startedAt });
      return barrett.sendError(res, 400, 'INVALID_CLIENT_ID', 'Valid clientId (6-64 safe chars) is required.', { requestId });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const lang = barrett.sanitizeLang(body.lang);
    const message = barrett.cleanStr(body.message, 1500);

    let explicitTargets = null;
    if (body.targets !== undefined && body.targets !== null) {
      const targetCheck = parseRequestedTargets(body.targets);
      if (!targetCheck.ok) {
        safeLogError({ requestId, route, status: 400, code: 'INVALID_TARGETS', errorType: 'ValidationError', durationMs: Date.now() - startedAt });
        return barrett.sendError(res, 400, 'INVALID_TARGETS', targetCheck.message, { requestId });
      }
      explicitTargets = targetCheck.targets;
    }

    const hasImageField = body.image !== undefined && body.image !== null;
    let validatedImage = null;
    if (hasImageField) {
      if (body.explicitConsent !== true) {
        safeLogError({ requestId, route, status: 400, code: 'CONSENT_REQUIRED', errorType: 'ValidationError', durationMs: Date.now() - startedAt });
        return barrett.sendError(res, 400, 'CONSENT_REQUIRED', 'Explicit user confirmation is required before sending a photo to Duo Mode AI.', { requestId });
      }
      const imgCheck = barrett.validateChatImagePayload(body.image, cfg.maxImageBytes);
      if (!imgCheck.ok) {
        safeLogError({ requestId, route, status: imgCheck.status, code: imgCheck.code, errorType: 'ValidationError', durationMs: Date.now() - startedAt });
        return barrett.sendError(res, imgCheck.status, imgCheck.code, imgCheck.message, { requestId });
      }
      validatedImage = imgCheck.image;
    }

    if (!message && !validatedImage) {
      safeLogError({ requestId, route, status: 400, code: 'EMPTY_MESSAGE', errorType: 'ValidationError', durationMs: Date.now() - startedAt });
      return barrett.sendError(res, 400, 'EMPTY_MESSAGE', 'Message text or an image attachment is required.', { requestId });
    }

    const profile = barrett.sanitizeProfile(body.profile);
    const messages = sanitizeDuoMessages(body.messages);
    const activePlans = barrett.sanitizeActivePlans(body.activePlans);
    const barrettSettings = barrett.sanitizeBarrettSettings(body.barrettSettings);
    const chicoSettings = chico.sanitizeChicoSettings(body.chicoSettings);
    const cultureMode = sanitizeCultureMode(body.cultureMode);

    const routing = resolveDuoTargets({
      message,
      messages,
      explicitTargets,
      routingMode: body.routingMode,
      hasImage: Boolean(validatedImage),
      lang,
    });
    const requestedTargets = routing.targets;

    const imgHashToken = validatedImage
      ? crypto
          .createHash('sha256')
          .update(`${validatedImage.mimeType}:${validatedImage.byteLength}:${validatedImage.dataBase64.slice(0, 256)}`)
          .digest('hex')
          .slice(0, 12)
      : '';

    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ lang, message, imgHashToken, len: messages.length, requestedTargets, barrettSettings, chicoSettings, cultureMode }))
      .digest('hex')
      .slice(0, 16);

    const slot = guard.checkAndAcquire({
      ip: barrett.getClientIp(req),
      clientId,
      routeKind: 'duo-chat',
      payloadHash,
    });
    if (!slot.ok) {
      safeLogError({ requestId, route, status: slot.status, code: slot.code, errorType: 'RateGuardError', durationMs: Date.now() - startedAt });
      return barrett.sendError(res, slot.status, slot.code, slot.message, { ...slot, requestId });
    }

    const disconnectController = new AbortController();
    const onResClose = () => {
      if (!res.writableEnded) disconnectController.abort();
    };
    res.on('close', onResClose);

    const allowCloudflareFallback = body.allowCloudflareFallback === true;
    const hasImage = Boolean(validatedImage);
    let succeeded = false;

    try {
      const settled = [];
      let firstReplyText = null;

      for (let idx = 0; idx < requestedTargets.length; idx++) {
        if (disconnectController.signal.aborted || res.writableEnded || res.destroyed) return;
        const targetId = requestedTargets[idx];
        const turnRes = await runCharacterTurn({
          characterId: targetId,
          aiRouter: targetId === 'chico' ? chicoRouter : barrettRouter,
          model: targetId === 'chico' ? cfg.chicoModel : cfg.barrettModel,
          lang,
          profile,
          messages,
          message,
          validatedImage,
          activePlans,
          barrettSettings,
          chicoSettings,
          allowCloudflareFallback,
          cultureMode,
          partnerReply: idx > 0 ? firstReplyText : null,
          requestId,
          route,
          clientSignal: disconnectController.signal,
          startedAt,
        });
        settled.push(turnRes);
        if (idx === 0 && turnRes && turnRes.ok && turnRes.data && turnRes.data.reply) {
          firstReplyText = turnRes.data.reply;
        }
      }

      if (disconnectController.signal.aborted || res.writableEnded || res.destroyed) return;

      const results = {};
      const replies = [];
      const charactersSucceeded = [];
      const charactersFailed = [];

      for (const item of settled) {
        results[item.sender] = item;
        if (item.ok) {
          charactersSucceeded.push(item.sender);
          replies.push({
            sender: item.sender,
            emotion: item.data.emotion,
            reply: item.data.reply,
            profileQuote: item.data.profileQuote,
            followUps: item.data.followUps,
            meta: item.meta,
          });
        } else {
          charactersFailed.push(item.sender);
        }
      }

      if (!charactersSucceeded.length) {
        const primaryErr = (settled[0] && settled[0].error) || {
          status: 503,
          code: 'AI_UNAVAILABLE',
          message: 'Duo Mode trainers could not respond right now. Please retry.',
          retryable: true,
          retryAfterSec: 5,
        };
        if (primaryErr.retryAfterSec) {
          res.set('Retry-After', String(Math.ceil(primaryErr.retryAfterSec)));
        }
        res.set('x-request-id', String(requestId));
        return res.status(primaryErr.status || 503).json({
          ok: false,
          error: {
            code: primaryErr.code,
            message: primaryErr.message,
            retryable: Boolean(primaryErr.retryable),
            ...(primaryErr.retryAfterSec ? { retryAfterSec: Math.ceil(primaryErr.retryAfterSec) } : {}),
            ...(primaryErr.detail ? { detail: primaryErr.detail } : {}),
            failedTargets: charactersFailed,
            results,
            routing,
            requestId,
          },
        });
      }

      succeeded = true;
      const anyFallback = replies.some((r) => r.meta && r.meta.fallbackUsed);
      const fallbackProviders = Array.from(new Set(replies.filter((r) => r.meta && r.meta.fallbackUsed).map((r) => r.meta.provider).filter(Boolean)));
      const partialFailure = charactersFailed.length > 0;
      const followUps = combineDuoFollowUps(results.barrett, results.chico);

      return res.json({
        ok: true,
        data: {
          partialFailure,
          requestedTargets,
          routing,
          replies,
          results,
          followUps,
        },
        meta: {
          requestId,
          durationMs: Math.max(0, Date.now() - startedAt),
          routing,
          partialFailure,
          charactersSucceeded,
          charactersFailed,
          fallbackUsed: anyFallback,
          privacy: {
            retained: false,
            photoRetainedOnServer: false,
            persistentMemoryWritten: false,
            thirdPartyAiUsed: hasImage || anyFallback,
            fallbackProvider: fallbackProviders[0] || null,
            textSentToFallbackProvider: anyFallback,
            imagesSentToFallbackProvider: false,
          },
        },
      });
    } finally {
      res.removeListener('close', onResClose);
      if (!succeeded && typeof slot.rollbackDaily === 'function') slot.rollbackDaily();
      slot.release(succeeded);
    }
  });

  /* ───────── POST /api/duo/autonomous ───────── */
  router.post('/autonomous', async (req, res) => {
    const requestId = barrett.createRequestId();
    const startedAt = Date.now();
    const route = '/api/duo/autonomous';

    const clientId = barrett.sanitizeClientId(req);
    if (!clientId) {
      safeLogError({ requestId, route, status: 400, code: 'INVALID_CLIENT_ID', errorType: 'ValidationError', durationMs: Date.now() - startedAt });
      return barrett.sendError(res, 400, 'INVALID_CLIENT_ID', 'Valid clientId (6-64 safe chars) is required.', { requestId });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const lang = barrett.sanitizeLang(body.lang);
    const messages = sanitizeDuoMessages(body.messages);
    const trailing = analyzeTrailingAutonomousState(messages);

    if (!trailing.hasUserMessage || messages.length < 2) {
      return res.json({ ok: true, data: { skipped: true, reason: 'insufficient_context' }, meta: { requestId } });
    }
    if (trailing.lastUserExplicitSingle) {
      return res.json({ ok: true, data: { skipped: true, reason: 'explicit_single_lock' }, meta: { requestId } });
    }
    if (trailing.trailingAiCount >= 4) {
      return res.json({ ok: true, data: { skipped: true, reason: 'loop_guard_cap' }, meta: { requestId } });
    }

    const reqSpeaker = typeof body.preferredSpeaker === 'string' ? body.preferredSpeaker.trim().toLowerCase() : '';
    let speaker = VALID_DUO_TARGETS.includes(reqSpeaker)
      ? reqSpeaker
      : (trailing.lastSpeaker === 'barrett' ? 'chico' : 'barrett');
    if (trailing.lastSpeaker && speaker === trailing.lastSpeaker) {
      speaker = trailing.lastSpeaker === 'barrett' ? 'chico' : 'barrett';
    }

    const allowedFocuses = new Set(['disagree', 'compare', 'question_partner', 'check_in_user']);
    const rawFocus = typeof body.focus === 'string' ? body.focus.trim().toLowerCase() : '';
    const focus = allowedFocuses.has(rawFocus)
      ? rawFocus
      : (trailing.trailingAiCount >= 2 ? 'check_in_user' : (speaker === 'chico' ? 'compare' : 'disagree'));

    const profile = barrett.sanitizeProfile(body.profile);
    const barrettSettings = barrett.sanitizeBarrettSettings(body.barrettSettings);
    const chicoSettings = chico.sanitizeChicoSettings(body.chicoSettings);
    const cultureMode = sanitizeCultureMode(body.cultureMode);
    const allowCloudflareFallback = body.allowCloudflareFallback === true;

    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ lang, speaker, focus, len: messages.length, tail: messages.slice(-2), cultureMode }))
      .digest('hex')
      .slice(0, 16);

    const slot = guard.checkAndAcquire({
      ip: barrett.getClientIp(req),
      clientId,
      routeKind: 'duo-autonomous',
      payloadHash,
    });
    if (!slot.ok) {
      return res.json({ ok: true, data: { skipped: true, reason: slot.code || 'rate_limited' }, meta: { requestId } });
    }

    const disconnectController = new AbortController();
    const onResClose = () => {
      if (!res.writableEnded) disconnectController.abort();
    };
    res.on('close', onResClose);

    let succeeded = false;
    try {
      const promptHint = lang === 'en'
        ? (focus === 'check_in_user'
            ? '[Duo context cue]: Briefly check in with the user or ask one focused question advancing the active topic.'
            : '[Duo context cue]: React naturally to your partner’s latest point in the ongoing Duo conversation without repeating it.')
        : (focus === 'check_in_user'
            ? '[Контекст Duo]: Коротко уточни у пользователя одну конкретную деталь, чтобы продвинуть текущую тему.'
            : '[Контекст Duo]: Естественно отреагируй на последнюю реплику напарника в текущем диалоге без повторов.');

      const turnRes = await runCharacterTurn({
        characterId: speaker,
        aiRouter: speaker === 'chico' ? chicoRouter : barrettRouter,
        model: speaker === 'chico' ? cfg.chicoModel : cfg.barrettModel,
        lang,
        profile,
        messages,
        message: promptHint,
        validatedImage: null,
        activePlans: [],
        barrettSettings,
        chicoSettings,
        allowCloudflareFallback,
        cultureMode,
        autonomousFocus: focus,
        requestId,
        route,
        clientSignal: disconnectController.signal,
        startedAt,
      });

      if (disconnectController.signal.aborted || res.writableEnded || res.destroyed) return;

      if (!turnRes.ok) {
        return res.json({
          ok: true,
          data: { skipped: true, reason: (turnRes.error && turnRes.error.code) || 'AI_UNAVAILABLE' },
          meta: { requestId, durationMs: Math.max(0, Date.now() - startedAt) },
        });
      }

      succeeded = true;
      return res.json({
        ok: true,
        data: {
          skipped: false,
          speaker,
          focus,
          reply: {
            sender: turnRes.sender,
            emotion: turnRes.data.emotion,
            reply: turnRes.data.reply,
            profileQuote: turnRes.data.profileQuote,
            followUps: turnRes.data.followUps,
            autonomous: true,
            meta: turnRes.meta,
          },
        },
        meta: {
          requestId,
          durationMs: Math.max(0, Date.now() - startedAt),
          fallbackUsed: Boolean(turnRes.meta && turnRes.meta.fallbackUsed),
        },
      });
    } finally {
      res.removeListener('close', onResClose);
      if (!succeeded && typeof slot.rollbackDaily === 'function') slot.rollbackDaily();
      slot.release(succeeded);
    }
  });

  router.use((req, res) => {
    return barrett.sendError(res, 404, 'NOT_FOUND', 'Unknown Duo API endpoint.');
  });

  return router;
}

module.exports = {
  createDuoRouter,
  readConfig,
  sanitizeDuoMessages,
  buildDuoChatContents,
  buildDuoBarrettAddon,
  buildDuoChicoAddon,
  stripSpeakerPrefix,
  parseRequestedTargets,
  resolveDuoTargets,
  detectMentorMentions,
  scoreDuoDomains,
  analyzeTrailingAutonomousState,
  DEFAULT_CLOUDFLARE_MODEL,
};
