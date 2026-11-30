'use strict';

const assert = require('assert');
const {
  DEFAULTS,
  reserveAICredits,
  getRequestPolicy,
  readLimits,
  _resetMemoryForTests,
} = require('../server/ai-budget');

function makeRequest(clientId, ip = '203.0.113.10') {
  return {
    ip,
    socket: { remoteAddress: ip },
    get(name) {
      if (name.toLowerCase() === 'x-ascend-client') return clientId;
      if (name.toLowerCase() === 'x-forwarded-for') return ip;
      return undefined;
    },
  };
}

function snapshotEnv(keys) {
  return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
}

function restoreEnv(snapshot) {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function run() {
  const keys = [
    'VERCEL_ENV',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'UPSTASH_REDIS_REST_KV_REST_API_URL',
    'UPSTASH_REDIS_REST_KV_REST_API_TOKEN',
    'AI_USER_DAILY_CREDITS',
    'AI_USER_MINUTE_CREDITS',
    'AI_IP_DAILY_CREDITS',
    'AI_IP_MINUTE_CREDITS',
    'AI_GLOBAL_DAILY_CREDITS',
    'AI_USER_MAX_CONCURRENT',
    'AI_DAILY_PLAN_GENERATIONS',
    'AI_DAILY_PLAN_REVISIONS',
    'AI_DAILY_PHOTO_REQUESTS',
  ];
  const original = snapshotEnv(keys);

  try {
    process.env.VERCEL_ENV = 'development';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
    process.env.AI_USER_DAILY_CREDITS = '100';
    process.env.AI_USER_MINUTE_CREDITS = '120';
    process.env.AI_IP_DAILY_CREDITS = '500';
    process.env.AI_IP_MINUTE_CREDITS = '120';
    process.env.AI_GLOBAL_DAILY_CREDITS = '1000';
    process.env.AI_USER_MAX_CONCURRENT = '2';
    process.env.AI_DAILY_PLAN_GENERATIONS = '2';
    process.env.AI_DAILY_PLAN_REVISIONS = '4';
    process.env.AI_DAILY_PHOTO_REQUESTS = '5';

    assert.strictEqual(DEFAULTS.userDailyCredits, 100);
    assert.strictEqual(readLimits().userDailyCredits, 100);

    const chatPolicy = getRequestPolicy({
      method: 'POST',
      path: '/chat',
      body: { clientId: 'client_123', message: 'Hi' },
      get: () => 'client_123',
    }, 'barrett');
    assert.strictEqual(chatPolicy.credits, 1);

    const imagePolicy = getRequestPolicy({
      method: 'POST',
      path: '/chat',
      body: { clientId: 'client_123', message: 'Look', image: { dataBase64: 'x' }, explicitConsent: true },
      get: () => 'client_123',
    }, 'barrett');
    assert.strictEqual(imagePolicy.credits, 4);
    assert.strictEqual(imagePolicy.hasPhoto, true);

    const noConsentPolicy = getRequestPolicy({
      method: 'POST',
      path: '/chat',
      body: { clientId: 'client_123', image: { dataBase64: 'x' } },
      get: () => 'client_123',
    }, 'barrett');
    assert.strictEqual(noConsentPolicy, null, 'photos without consent must not reserve credits');

    const duoPolicy = getRequestPolicy({
      method: 'POST',
      path: '/chat',
      body: { clientId: 'client_123', message: 'Hi' },
      get: () => 'client_123',
    }, 'duo');
    assert.strictEqual(duoPolicy.credits, 2);

    const trioPolicy = getRequestPolicy({
      method: 'POST',
      path: '/chat',
      body: { clientId: 'client_123', message: 'Hi' },
      get: () => 'client_123',
    }, 'trio');
    assert.strictEqual(trioPolicy.credits, 3);

    const duoAutonomousPolicy = getRequestPolicy({
      method: 'POST',
      path: '/autonomous',
      body: { clientId: 'client_123', messages: [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hello' }] },
      get: () => 'client_123',
    }, 'duo');
    assert.strictEqual(duoAutonomousPolicy.credits, 1);

    const trioAutonomousPolicy = getRequestPolicy({
      method: 'POST',
      path: '/autonomous',
      body: { clientId: 'client_123', messages: [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hello' }] },
      get: () => 'client_123',
    }, 'trio');
    assert.strictEqual(trioAutonomousPolicy.credits, 1);

    const planPolicy = getRequestPolicy({
      method: 'POST',
      path: '/generate',
      body: { clientId: 'client_123', goalDescription: 'Build a practical routine' },
      get: () => 'client_123',
    }, 'plan');
    assert.strictEqual(planPolicy.credits, 10);

    const photoPlanPolicy = getRequestPolicy({
      method: 'POST',
      path: '/generate',
      body: { clientId: 'client_123', goalDescription: 'Build a practical routine', images: [{ dataBase64: 'x' }], explicitConsent: true },
      get: () => 'client_123',
    }, 'plan');
    assert.strictEqual(photoPlanPolicy.credits, 13);

    const oversizedPhotoPlanPolicy = getRequestPolicy({
      method: 'POST',
      path: '/generate',
      body: { clientId: 'client_123', goalDescription: 'Build a practical routine', images: [{ dataBase64: '1' }, { dataBase64: '2' }, { dataBase64: '3' }, { dataBase64: '4' }], explicitConsent: true },
      get: () => 'client_123',
    }, 'plan');
    assert.strictEqual(oversizedPhotoPlanPolicy, null, 'invalid plans with more than three photos must not reserve AI credits');

    _resetMemoryForTests();
    const req = makeRequest('client_123');
    const full = await reserveAICredits({ req, clientId: 'client_123', action: 'chat', credits: 100, lang: 'en', forceMemory: true });
    assert.strictEqual(full.ok, true);
    assert.strictEqual(full.remaining, 0);
    const exhausted = await reserveAICredits({ req, clientId: 'client_123', action: 'chat', credits: 1, lang: 'en', forceMemory: true });
    assert.strictEqual(exhausted.ok, false);
    assert.strictEqual(exhausted.error.code, 'USER_DAILY_LIMIT');
    assert.ok(exhausted.error.message.includes('100 AI credits'));

    _resetMemoryForTests();
    const concurrencyReq = makeRequest('client_concurrent');
    const first = await reserveAICredits({ req: concurrencyReq, clientId: 'client_concurrent', action: 'chat', credits: 1, forceMemory: true });
    const second = await reserveAICredits({ req: concurrencyReq, clientId: 'client_concurrent', action: 'chat', credits: 1, forceMemory: true });
    const third = await reserveAICredits({ req: concurrencyReq, clientId: 'client_concurrent', action: 'chat', credits: 1, forceMemory: true });
    assert.strictEqual(first.ok, true);
    assert.strictEqual(second.ok, true);
    assert.strictEqual(third.ok, false);
    assert.strictEqual(third.error.code, 'CONCURRENT_LIMIT');
    first.release();
    const afterRelease = await reserveAICredits({ req: concurrencyReq, clientId: 'client_concurrent', action: 'chat', credits: 1, forceMemory: true });
    assert.strictEqual(afterRelease.ok, true);
    second.release();
    third.release && third.release();
    afterRelease.release();

    _resetMemoryForTests();
    const planReq = makeRequest('client_plans');
    const plan1 = await reserveAICredits({ req: planReq, clientId: 'client_plans', action: 'plan-generate', credits: 10, forceMemory: true });
    const plan2 = await reserveAICredits({ req: planReq, clientId: 'client_plans', action: 'plan-generate-photo', credits: 13, forceMemory: true });
    const plan3 = await reserveAICredits({ req: planReq, clientId: 'client_plans', action: 'plan-generate', credits: 10, forceMemory: true });
    assert.strictEqual(plan1.ok, true);
    assert.strictEqual(plan2.ok, true);
    assert.strictEqual(plan3.ok, false);
    assert.strictEqual(plan3.error.code, 'ACTION_DAILY_LIMIT');
    plan1.release(); plan2.release();

    _resetMemoryForTests();
    const photoReq = makeRequest('client_photos');
    for (let i = 0; i < 5; i++) {
      const item = await reserveAICredits({ req: photoReq, clientId: 'client_photos', action: 'barrett-chat-photo', credits: 4, forceMemory: true });
      assert.strictEqual(item.ok, true);
      item.release();
    }
    const photo6 = await reserveAICredits({ req: photoReq, clientId: 'client_photos', action: 'barrett-chat-photo', credits: 4, forceMemory: true });
    assert.strictEqual(photo6.ok, false);
    assert.strictEqual(photo6.error.code, 'PHOTO_DAILY_LIMIT');

    // The Vercel Upstash integration creates prefixed KV_REST_API variables.
    // Verify that ASCEND can use those exact names without exposing the token.
    _resetMemoryForTests();
    process.env.VERCEL_ENV = 'preview';
    process.env.UPSTASH_REDIS_REST_KV_REST_API_URL = 'https://example-upstash.invalid';
    process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN = 'test-upstash-token';
    let capturedUrl = '';
    let capturedAuthorization = '';
    const originalFetch = global.fetch;
    global.fetch = async (url, options) => {
      capturedUrl = String(url);
      capturedAuthorization = options && options.headers && options.headers.Authorization;
      return { ok: true, json: async () => ({ result: [1, 99, 9999, 299] }) };
    };
    try {
      const viaVercelNames = await reserveAICredits({
        req: makeRequest('client_upstash_alias'),
        clientId: 'client_upstash_alias',
        action: 'chat',
        credits: 1,
      });
      assert.strictEqual(viaVercelNames.ok, true, 'Vercel Upstash integration variables must be recognized');
      assert.strictEqual(capturedUrl, 'https://example-upstash.invalid');
      assert.strictEqual(capturedAuthorization, 'Bearer test-upstash-token');
      await viaVercelNames.release();
    } finally {
      global.fetch = originalFetch;
      delete process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
      delete process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
    }

    _resetMemoryForTests();
    process.env.AI_IP_DAILY_CREDITS = '20';
    const sharedIp = '198.51.100.40';
    const ip1 = await reserveAICredits({ req: makeRequest('client_ip_1', sharedIp), clientId: 'client_ip_1', action: 'chat', credits: 10, forceMemory: true });
    const ip2 = await reserveAICredits({ req: makeRequest('client_ip_2', sharedIp), clientId: 'client_ip_2', action: 'chat', credits: 10, forceMemory: true });
    const ip3 = await reserveAICredits({ req: makeRequest('client_ip_3', sharedIp), clientId: 'client_ip_3', action: 'chat', credits: 1, forceMemory: true });
    assert.strictEqual(ip1.ok, true);
    assert.strictEqual(ip2.ok, true);
    assert.strictEqual(ip3.ok, false);
    assert.strictEqual(ip3.error.code, 'IP_DAILY_LIMIT', 'rotating browser IDs must still hit the shared IP ceiling');
    ip1.release(); ip2.release();

    _resetMemoryForTests();
    process.env.AI_IP_DAILY_CREDITS = '500';
    process.env.AI_GLOBAL_DAILY_CREDITS = '10';
    const global1 = await reserveAICredits({ req: makeRequest('client_global_1', '192.0.2.1'), clientId: 'client_global_1', action: 'chat', credits: 10, forceMemory: true });
    const global2 = await reserveAICredits({ req: makeRequest('client_global_2', '192.0.2.2'), clientId: 'client_global_2', action: 'chat', credits: 1, forceMemory: true });
    assert.strictEqual(global1.ok, true);
    assert.strictEqual(global2.ok, false);
    assert.strictEqual(global2.error.code, 'GLOBAL_DAILY_LIMIT');
    global1.release();

    _resetMemoryForTests();
    process.env.AI_GLOBAL_DAILY_CREDITS = '1000';
    process.env.VERCEL_ENV = 'production';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
    delete process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
    const unavailable = await reserveAICredits({
      req: makeRequest('client_production'),
      clientId: 'client_production',
      action: 'chat',
      credits: 1,
    });
    assert.strictEqual(unavailable.ok, false);
    assert.strictEqual(unavailable.error.code, 'AI_QUOTA_STORE_UNAVAILABLE', 'production must fail closed without shared Redis');

    process.stdout.write('AI credit budget tests passed.\n')
  } finally {
    restoreEnv(original);
    _resetMemoryForTests();
  }
}

run().catch((error) => {
  process.stderr.write((error && error.stack) ? error.stack + '\\n' : String(error) + '\\n');
  process.exitCode = 1;
});
