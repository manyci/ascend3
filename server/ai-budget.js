'use strict';

const crypto = require('crypto');

const DEFAULTS = Object.freeze({
  userDailyCredits: 100,
  userMinuteCredits: 15,
  ipDailyCredits: 300,
  ipMinuteCredits: 40,
  globalDailyCredits: 10000,
  maxConcurrent: 2,
  dailyPlanGenerations: 2,
  dailyPlanRevisions: 4,
  dailyPhotoRequests: 5,
});

const RESERVE_LUA = [
  "local function n(key) return tonumber(redis.call('GET', key) or '0') end",
  "local credits = tonumber(ARGV[1])",
  "local userDailyLimit = tonumber(ARGV[2])",
  "local userMinuteLimit = tonumber(ARGV[3])",
  "local ipDailyLimit = tonumber(ARGV[4])",
  "local ipMinuteLimit = tonumber(ARGV[5])",
  "local globalDailyLimit = tonumber(ARGV[6])",
  "local actionLimit = tonumber(ARGV[7])",
  "local photoLimit = tonumber(ARGV[8])",
  "local maxConcurrent = tonumber(ARGV[9])",
  "local nowMs = tonumber(ARGV[10])",
  "local requestId = ARGV[11]",
  "local ttl = tonumber(ARGV[12])",
  "local userDaily = n(KEYS[1])",
  "local userMinute = n(KEYS[2])",
  "local ipDaily = n(KEYS[3])",
  "local ipMinute = n(KEYS[4])",
  "local globalDaily = n(KEYS[5])",
  "local actionDaily = n(KEYS[6])",
  "local photoDaily = n(KEYS[7])",
  "redis.call('ZREMRANGEBYSCORE', KEYS[8], '-inf', nowMs - 180000)",
  "local inflight = redis.call('ZCARD', KEYS[8])",
  "if userDaily + credits > userDailyLimit then return {0, 'USER_DAILY_LIMIT', userDaily} end",
  "if userMinute + credits > userMinuteLimit then return {0, 'USER_MINUTE_LIMIT', userMinute} end",
  "if ipDaily + credits > ipDailyLimit then return {0, 'IP_DAILY_LIMIT', ipDaily} end",
  "if ipMinute + credits > ipMinuteLimit then return {0, 'IP_MINUTE_LIMIT', ipMinute} end",
  "if globalDaily + credits > globalDailyLimit then return {0, 'GLOBAL_DAILY_LIMIT', globalDaily} end",
  "if actionLimit > 0 and actionDaily + 1 > actionLimit then return {0, 'ACTION_DAILY_LIMIT', actionDaily} end",
  "if photoLimit > 0 and photoDaily + 1 > photoLimit then return {0, 'PHOTO_DAILY_LIMIT', photoDaily} end",
  "if inflight >= maxConcurrent then return {0, 'CONCURRENT_LIMIT', inflight} end",
  "redis.call('INCRBY', KEYS[1], credits); redis.call('EXPIRE', KEYS[1], ttl)",
  "redis.call('INCRBY', KEYS[2], credits); redis.call('EXPIRE', KEYS[2], 120)",
  "redis.call('INCRBY', KEYS[3], credits); redis.call('EXPIRE', KEYS[3], ttl)",
  "redis.call('INCRBY', KEYS[4], credits); redis.call('EXPIRE', KEYS[4], 120)",
  "redis.call('INCRBY', KEYS[5], credits); redis.call('EXPIRE', KEYS[5], ttl)",
  "if actionLimit > 0 then redis.call('INCR', KEYS[6]); redis.call('EXPIRE', KEYS[6], ttl) end",
  "if photoLimit > 0 then redis.call('INCR', KEYS[7]); redis.call('EXPIRE', KEYS[7], ttl) end",
  "redis.call('ZADD', KEYS[8], nowMs, requestId); redis.call('EXPIRE', KEYS[8], 240)",
  "return {1, userDailyLimit - userDaily - credits, globalDailyLimit - globalDaily - credits, ipDailyLimit - ipDaily - credits}",
].join('\n');

const RELEASE_LUA = [
  "return redis.call('ZREM', KEYS[1], ARGV[1])",
].join('\n');

const memory = {
  users: new Map(),
  ips: new Map(),
  global: { day: '', credits: 0 },
  inFlight: new Map(),
  warnedFallback: false,
};

function utcKeys(now = Date.now()) {
  const d = new Date(now);
  return {
    day: d.toISOString().slice(0, 10),
    minute: Math.floor(now / 60000),
    nowMs: now,
    ttl: 3 * 24 * 60 * 60,
  };
}

function digest(value) {
  return crypto.createHash('sha256').update('ascend-ai-quota:v1:').update(String(value || 'unknown')).digest('hex');
}

function getClientIp(req) {
  const forwarded = typeof req?.get === 'function' ? req.get('x-forwarded-for') : '';
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '';
  return String(first || req?.ip || req?.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function readLimits() {
  const numberEnv = (key, fallback, min = 1) => {
    const value = Number(process.env[key]);
    return Number.isFinite(value) && value >= min ? Math.floor(value) : fallback;
  };
  return {
    userDailyCredits: numberEnv('AI_USER_DAILY_CREDITS', DEFAULTS.userDailyCredits),
    userMinuteCredits: numberEnv('AI_USER_MINUTE_CREDITS', DEFAULTS.userMinuteCredits),
    ipDailyCredits: numberEnv('AI_IP_DAILY_CREDITS', DEFAULTS.ipDailyCredits),
    ipMinuteCredits: numberEnv('AI_IP_MINUTE_CREDITS', DEFAULTS.ipMinuteCredits),
    globalDailyCredits: numberEnv('AI_GLOBAL_DAILY_CREDITS', DEFAULTS.globalDailyCredits),
    maxConcurrent: numberEnv('AI_USER_MAX_CONCURRENT', DEFAULTS.maxConcurrent),
    dailyPlanGenerations: numberEnv('AI_DAILY_PLAN_GENERATIONS', DEFAULTS.dailyPlanGenerations),
    dailyPlanRevisions: numberEnv('AI_DAILY_PLAN_REVISIONS', DEFAULTS.dailyPlanRevisions),
    dailyPhotoRequests: numberEnv('AI_DAILY_PHOTO_REQUESTS', DEFAULTS.dailyPhotoRequests),
  };
}

function redisConfig() {
  // Support both the app's canonical names and Vercel Upstash integration
  // names when the integration prefix is UPSTASH_REDIS_REST.
  const url = String(
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL ||
    ''
  ).trim().replace(/\/+$/, '');
  const token = String(
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN ||
    ''
  ).trim();
  return url && token ? { url, token } : null;
}

async function redisCommand(command) {
  const config = redisConfig();
  if (!config) throw new Error('AI quota Redis is not configured');
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + config.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(2500),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.error) {
    throw new Error('AI quota Redis request failed');
  }
  return payload.result;
}

function actionPolicy(action) {
  const baseAction = String(action || '').replace(/-photo$/, '');
  const photo = String(action || '').endsWith('-photo') || action === 'photo-analysis';
  if (baseAction === 'plan-generate') return { baseAction, dailyLimit: readLimits().dailyPlanGenerations, photo };
  if (baseAction === 'plan-revise') return { baseAction, dailyLimit: readLimits().dailyPlanRevisions, photo };
  return { baseAction, dailyLimit: 0, photo };
}

function denial(status, code, message, retryAfterSec = null) {
  return { ok: false, status, code, message, retryAfterSec, retryable: code !== 'USER_DAILY_LIMIT' && code !== 'GLOBAL_DAILY_LIMIT' && code !== 'ACTION_DAILY_LIMIT' && code !== 'PHOTO_DAILY_LIMIT' };
}

function denialForCode(code, lang) {
  const en = lang === 'en';
  const messages = en ? {
    USER_DAILY_LIMIT: 'You have used all 100 AI credits for today. Your quota resets at 00:00 UTC.',
    USER_MINUTE_LIMIT: 'You are sending AI requests too quickly. Please wait a moment.',
    IP_DAILY_LIMIT: 'The daily AI usage limit for this network has been reached. Try again tomorrow.',
    IP_MINUTE_LIMIT: 'Too many AI requests from this network. Please slow down.',
    GLOBAL_DAILY_LIMIT: 'ASCEND has reached its daily AI service budget. AI features will be available again tomorrow.',
    ACTION_DAILY_LIMIT: 'You have reached today’s limit for this action.',
    PHOTO_DAILY_LIMIT: 'You have reached the daily limit of 5 AI photo requests.',
    CONCURRENT_LIMIT: 'Two AI requests are already running. Wait for one to finish.',
    AI_QUOTA_STORE_UNAVAILABLE: 'AI protection is temporarily unavailable. Please try again later.',
  } : {
    USER_DAILY_LIMIT: 'На сегодня использованы все 100 AI-кредитов. Лимит обновится в 00:00 UTC.',
    USER_MINUTE_LIMIT: 'Слишком частые AI-запросы. Подожди немного.',
    IP_DAILY_LIMIT: 'Достигнут дневной лимит AI-запросов для этой сети. Попробуй завтра.',
    IP_MINUTE_LIMIT: 'С этой сети поступает слишком много AI-запросов. Немного подожди.',
    GLOBAL_DAILY_LIMIT: 'ASCEND достиг общего дневного лимита AI. AI-функции снова станут доступны завтра.',
    ACTION_DAILY_LIMIT: 'На сегодня достигнут лимит для этого действия.',
    PHOTO_DAILY_LIMIT: 'Достигнут дневной лимит: 5 AI-запросов с фотографиями.',
    CONCURRENT_LIMIT: 'Уже выполняются два AI-запроса. Дождись завершения одного из них.',
    AI_QUOTA_STORE_UNAVAILABLE: 'Защита AI временно недоступна. Попробуй позже.',
  };
  const hard = ['USER_DAILY_LIMIT', 'GLOBAL_DAILY_LIMIT', 'ACTION_DAILY_LIMIT', 'PHOTO_DAILY_LIMIT'].includes(code);
  const retryAfterSec = code.includes('MINUTE') ? 60 : (code === 'CONCURRENT_LIMIT' ? 3 : null);
  return denial(hard ? 429 : (code === 'AI_QUOTA_STORE_UNAVAILABLE' ? 503 : 429), code, messages[code] || messages.AI_QUOTA_STORE_UNAVAILABLE, retryAfterSec);
}

function memoryReserve({ clientKey, ipKey, action, credits, requestId, limits, keys, lang }) {
  const now = keys.nowMs;
  const minute = keys.minute;
  let user = memory.users.get(clientKey);
  if (!user || user.day !== keys.day) user = { day: keys.day, credits: 0, minute, minuteCredits: 0, actions: Object.create(null), photos: 0 };
  if (user.minute !== minute) { user.minute = minute; user.minuteCredits = 0; }
  let ip = memory.ips.get(ipKey);
  if (!ip || ip.day !== keys.day) ip = { day: keys.day, credits: 0, minute, minuteCredits: 0 };
  if (ip.minute !== minute) { ip.minute = minute; ip.minuteCredits = 0; }
  if (memory.global.day !== keys.day) memory.global = { day: keys.day, credits: 0 };
  const policy = actionPolicy(action);
  const actionCount = Number(user.actions[policy.baseAction] || 0);
  const photoCount = Number(user.photos || 0);
  const inflight = memory.inFlight.get(clientKey) || new Set();

  let code = '';
  if (user.credits + credits > limits.userDailyCredits) code = 'USER_DAILY_LIMIT';
  else if (user.minuteCredits + credits > limits.userMinuteCredits) code = 'USER_MINUTE_LIMIT';
  else if (ip.credits + credits > limits.ipDailyCredits) code = 'IP_DAILY_LIMIT';
  else if (ip.minuteCredits + credits > limits.ipMinuteCredits) code = 'IP_MINUTE_LIMIT';
  else if (memory.global.credits + credits > limits.globalDailyCredits) code = 'GLOBAL_DAILY_LIMIT';
  else if (policy.dailyLimit > 0 && actionCount + 1 > policy.dailyLimit) code = 'ACTION_DAILY_LIMIT';
  else if (policy.photo && photoCount + 1 > limits.dailyPhotoRequests) code = 'PHOTO_DAILY_LIMIT';
  else if (inflight.size >= limits.maxConcurrent) code = 'CONCURRENT_LIMIT';
  if (code) return { ok: false, error: denialForCode(code, lang) };

  user.credits += credits;
  user.minuteCredits += credits;
  if (policy.dailyLimit > 0) user.actions[policy.baseAction] = actionCount + 1;
  if (policy.photo) user.photos = photoCount + 1;
  ip.credits += credits;
  ip.minuteCredits += credits;
  memory.global.credits += credits;
  inflight.add(requestId);
  memory.users.set(clientKey, user);
  memory.ips.set(ipKey, ip);
  memory.inFlight.set(clientKey, inflight);

  let released = false;
  return {
    ok: true,
    remaining: Math.max(0, limits.userDailyCredits - user.credits),
    globalRemaining: Math.max(0, limits.globalDailyCredits - memory.global.credits),
    release() {
      if (released) return;
      released = true;
      inflight.delete(requestId);
      if (!inflight.size) memory.inFlight.delete(clientKey);
    },
  };
}

async function reserveAICredits({ req, clientId, action, credits, requestId, lang, forceMemory = false } = {}) {
  const limits = readLimits();
  const client = String(clientId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(client)) {
    return { ok: false, error: denial(400, 'INVALID_CLIENT_ID', 'Valid clientId is required.') };
  }
  const parsedCredits = Math.max(1, Math.min(100, Math.floor(Number(credits) || 1)));
  const ids = utcKeys();
  const clientHash = digest(client);
  const ipHash = digest(getClientIp(req));
  const nonce = String(requestId || crypto.randomBytes(10).toString('hex'));
  const keys = {
    day: ids.day,
    minute: ids.minute,
    nowMs: ids.nowMs,
    ttl: ids.ttl,
    clientKey: clientHash,
    ipKey: ipHash,
  };
  const policy = actionPolicy(String(action || 'chat'));
  const redis = forceMemory ? null : redisConfig();

  if (!redis) {
    if (process.env.VERCEL_ENV === 'production' && !forceMemory) {
      return { ok: false, error: denialForCode('AI_QUOTA_STORE_UNAVAILABLE', lang) };
    }
    if (!memory.warnedFallback && process.env.VERCEL_ENV === 'preview') {
      memory.warnedFallback = true;
      console.warn('[ai:budget] Upstash missing in Preview; using process-local test fallback only.');
    }
    return memoryReserve({
      clientKey: clientHash,
      ipKey: ipHash,
      action: String(action || 'chat'),
      credits: parsedCredits,
      requestId: nonce,
      limits,
      keys,
      lang,
    });
  }

  const prefix = 'ascend:aiq:v1:';
  const clientDailyKey = prefix + 'user:' + clientHash + ':day:' + ids.day;
  const clientMinuteKey = prefix + 'user:' + clientHash + ':minute:' + ids.minute;
  const ipDailyKey = prefix + 'ip:' + ipHash + ':day:' + ids.day;
  const ipMinuteKey = prefix + 'ip:' + ipHash + ':minute:' + ids.minute;
  const globalDailyKey = prefix + 'global:day:' + ids.day;
  const actionKey = prefix + 'user:' + clientHash + ':action:' + policy.baseAction + ':' + ids.day;
  const photosKey = prefix + 'user:' + clientHash + ':photos:' + ids.day;
  const inflightKey = prefix + 'user:' + clientHash + ':inflight';

  try {
    const result = await redisCommand([
      'EVAL', RESERVE_LUA, '8',
      clientDailyKey, clientMinuteKey, ipDailyKey, ipMinuteKey, globalDailyKey, actionKey, photosKey, inflightKey,
      String(parsedCredits),
      String(limits.userDailyCredits),
      String(limits.userMinuteCredits),
      String(limits.ipDailyCredits),
      String(limits.ipMinuteCredits),
      String(limits.globalDailyCredits),
      String(policy.dailyLimit),
      String(policy.photo ? limits.dailyPhotoRequests : 0),
      String(limits.maxConcurrent),
      String(ids.nowMs),
      nonce,
      String(ids.ttl),
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1) {
      const code = Array.isArray(result) ? String(result[1] || 'AI_QUOTA_STORE_UNAVAILABLE') : 'AI_QUOTA_STORE_UNAVAILABLE';
      return { ok: false, error: denialForCode(code, lang) };
    }
    let released = false;
    return {
      ok: true,
      remaining: Number(result[1]),
      globalRemaining: Number(result[2]),
      release: async () => {
        if (released) return;
        released = true;
        await redisCommand(['EVAL', RELEASE_LUA, '1', inflightKey, nonce]).catch(() => {});
      },
    };
  } catch (error) {
    console.error('[ai:budget] Redis reservation failed:', String(error && error.message || error));
    return { ok: false, error: denialForCode('AI_QUOTA_STORE_UNAVAILABLE', lang) };
  }
}

function getRequestPolicy(req, scope) {
  const method = String(req.method || '').toUpperCase();
  if (method !== 'POST') return null;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const path = String(req.path || '').replace(/\/+$/, '') || '/';
  const hasPhoto = Boolean(body.image || (Array.isArray(body.images) && body.images.length));
  if (hasPhoto && body.explicitConsent !== true) return null;
  // Personal-plan endpoints reject more than three photos before AI processing;
  // invalid oversized requests must not reserve daily/minute/photo credits.
  if ((path === '/generate' || path === '/revise') && Array.isArray(body.images) && body.images.length > 3) return null;
  const isValidClient = /^[A-Za-z0-9_-]{6,64}$/.test(String(req.get('x-ascend-client') || body.clientId || ''));
  if (!isValidClient) return null;

  if (path === '/chat') {
    if (!(String(body.message || '').trim() || hasPhoto)) return null;
    const base = scope === 'duo' ? 2 : scope === 'trio' ? 3 : 1;
    const credits = base + (hasPhoto ? 3 : 0);
    const action = hasPhoto ? scope + '-chat-photo' : scope + '-chat';
    return { action, credits, hasPhoto };
  }
  if (path === '/autonomous' && scope === 'duo' && Array.isArray(body.messages) && body.messages.length >= 2) {
    return { action: 'duo-autonomous', credits: 1, hasPhoto: false };
  }
  if (path === '/autonomous' && scope === 'trio' && Array.isArray(body.messages) && body.messages.length >= 2) {
    return { action: 'trio-autonomous', credits: 1, hasPhoto: false };
  }
  if (path === '/analyze' && body.explicitConsent === true && body.image) {
    return { action: 'photo-analysis', credits: 3, hasPhoto: true };
  }
  if (path === '/guide' && String(body.goal || '').trim()) {
    return { action: 'guide', credits: 2, hasPhoto: false };
  }
  if (path === '/generate' && String(body.goalDescription || '').trim().length >= 3) {
    return { action: hasPhoto ? 'plan-generate-photo' : 'plan-generate', credits: 10 + (hasPhoto ? 3 : 0), hasPhoto };
  }
  if (path === '/revise' && String(body.changeRequest || '').trim().length >= 3 && Array.isArray(body.basePlan?.days) && body.basePlan.days.length === 30) {
    return { action: hasPhoto ? 'plan-revise-photo' : 'plan-revise', credits: 5 + (hasPhoto ? 3 : 0), hasPhoto };
  }
  return null;
}

function createAIBudgetMiddleware(scope) {
  return async function aiBudgetMiddleware(req, res, next) {
    const policy = getRequestPolicy(req, scope);
    if (!policy) return next();

    const clientId = String(req.get('x-ascend-client') || req.body?.clientId || '');
    const lang = req.body?.lang === 'en' ? 'en' : 'ru';
    const requestId = crypto.randomBytes(10).toString('hex');
    const reservation = await reserveAICredits({
      req,
      clientId,
      action: policy.action,
      credits: policy.credits,
      requestId,
      lang,
    });
    if (!reservation.ok) {
      const error = reservation.error || denialForCode('AI_QUOTA_STORE_UNAVAILABLE', lang);
      if (error.retryAfterSec) res.set('Retry-After', String(error.retryAfterSec));
      return res.status(error.status || 429).json({
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          retryable: Boolean(error.retryable),
          ...(error.retryAfterSec ? { retryAfterSec: error.retryAfterSec } : {}),
        },
      });
    }

    res.set('X-ASCEND-AI-Credits-Remaining', String(reservation.remaining));
    console.info('[ai:budget]', JSON.stringify({ event: 'reserved', scope, action: policy.action, credits: policy.credits, remaining: reservation.remaining, globalRemaining: reservation.globalRemaining }));
    res.locals.aiCreditsRemaining = reservation.remaining;
    let released = false;
    const release = async () => {
      if (released) return;
      released = true;
      await reservation.release();
    };
    res.once('finish', release);
    res.once('close', release);
    return next();
  };
}

module.exports = {
  DEFAULTS,
  RESERVE_LUA,
  reserveAICredits,
  createAIBudgetMiddleware,
  getRequestPolicy,
  readLimits,
  _resetMemoryForTests() {
    memory.users.clear();
    memory.ips.clear();
    memory.global = { day: '', credits: 0 };
    memory.inFlight.clear();
    memory.warnedFallback = false;
  },
};
