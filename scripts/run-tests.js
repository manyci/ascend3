'use strict';

const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

// Deterministic, offline regression suites. Legacy Playwright migration suites
// (stage-a/b/c and stage-chat-stage2) remain manual until their browser setup
// and historical migration fixture are made self-contained.
const TEST_FILES = [
  'scripts/test-ai-budget.js',
  'scripts/test-plan-lifecycle.js',
  'scripts/test-plan-state-privacy.js',
  'scripts/test-prompt-security.js',
  'ASCEND/tests/prompt-injection-defense.test.js',
  'ASCEND/tests/stage-1-barrett-intelligence.test.js',
  'ASCEND/tests/stage-1-chat-integration.test.js',
  'ASCEND/tests/stage-2-chat-management.test.js',
  'ASCEND/tests/stage-2-multimodal-chat.test.js',
  'ASCEND/tests/stage-4-1-api.test.js',
  'ASCEND/tests/stage-4-2-cloudflare-fallback.test.js',
  'ASCEND/tests/stage-4-3-memory-and-resilience.test.js',
  'ASCEND/tests/stage-4-4-barrett-profile-ux.test.js',
  'ASCEND/tests/stage-4-5-barrett-chico-rework.test.js',
  'ASCEND/tests/stage-4-6-duo-mode.test.js',
  'ASCEND/tests/stage-4-7-duo-live-interaction.test.js',
  'ASCEND/tests/stage-4-8-sean-trio-looksmaxxing.test.js',
  'ASCEND/tests/stage-4-9-custom-groups.test.js',
  'ASCEND/tests/stage-4-10-presets-lookmaxxing.test.js',
  'ASCEND/tests/stage-5-neck-curls.test.js',
  'ASCEND/tests/stage-6-eye-facial-demos.test.js',
  'ASCEND/tests/stage-7-personal-plan.test.js',
  'benchmark/tests/benchmark.test.js',
];

const env = { ...process.env, CI: 'true', NODE_ENV: 'test' };
[
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'UPSTASH_REDIS_REST_KV_REST_API_URL',
  'UPSTASH_REDIS_REST_KV_REST_API_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
].forEach((key) => { delete env[key]; });

// Integration suites intentionally exercise many API scenarios with a small
// set of synthetic client IDs. Keep those tests below quota ceilings; the
// dedicated AI-budget suite sets and verifies the real production limits.
Object.assign(env, {
  AI_USER_DAILY_CREDITS: '100000',
  AI_USER_MINUTE_CREDITS: '100000',
  AI_IP_DAILY_CREDITS: '100000',
  AI_IP_MINUTE_CREDITS: '100000',
  AI_GLOBAL_DAILY_CREDITS: '1000000',
  AI_DAILY_PLAN_GENERATIONS: '1000',
  AI_DAILY_PLAN_REVISIONS: '1000',
  AI_DAILY_PHOTO_REQUESTS: '1000',
});

let failed = 0;
const startedAt = Date.now();

for (let index = 0; index < TEST_FILES.length; index += 1) {
  const relativePath = TEST_FILES[index];
  const absolutePath = path.join(ROOT, relativePath);
  process.stdout.write(`\n[${index + 1}/${TEST_FILES.length}] ${relativePath}\n`);

  const result = spawnSync(process.execPath, [absolutePath], {
    cwd: ROOT,
    env,
    stdio: 'inherit',
    timeout: 180000,
  });

  if (result.error) {
    process.stderr.write(`FAILED to start ${relativePath}: ${result.error.message}\n`);
    failed += 1;
  } else if (result.signal) {
    process.stderr.write(`FAILED ${relativePath}: terminated by ${result.signal}\n`);
    failed += 1;
  } else if (result.status !== 0) {
    process.stderr.write(`FAILED ${relativePath}: exit code ${result.status}\n`);
    failed += 1;
  }
}

const elapsedSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);
if (failed > 0) {
  process.stderr.write(`\nRegression suite: ${TEST_FILES.length - failed}/${TEST_FILES.length} passed; ${failed} failed (${elapsedSeconds}s).\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`\nAll ${TEST_FILES.length} regression suites passed (${elapsedSeconds}s).\n`);
}
