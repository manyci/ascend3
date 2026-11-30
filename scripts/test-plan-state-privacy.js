'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { createPersonalPlanRouter } = require('../server/personal-plan');

const planStoreSource = fs.readFileSync(
  path.join(__dirname, '../ASCEND/js/plan-store.js'),
  'utf8'
);
assert.ok(!planStoreSource.includes('/api/plan/state'), 'PlanStore must not upload plan state');
assert.ok(!planStoreSource.includes('syncBucketToServer'), 'Legacy plan sync helper must stay removed');

const router = createPersonalPlanRouter({
  generateFn: async () => ({ ok: true, text: '{}', data: {} }),
});
const legacyStateRoutes = router.stack.filter((layer) =>
  layer.route && layer.route.path === '/state'
);
assert.strictEqual(legacyStateRoutes.length, 0, 'Legacy GET/PUT /state routes must not be registered');

process.stdout.write('Plan-state privacy tests passed.\n');
