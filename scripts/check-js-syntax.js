'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCAN_ROOTS = [
  'server.js',
  'server',
  'scripts',
  'ASCEND/js',
  'ASCEND/tests',
  'benchmark',
];
const EXCLUDED_DIRS = new Set(['node_modules', '.git', '.vercel']);
const files = [];

function collect(target) {
  const absolute = path.join(ROOT, target);
  if (!fs.existsSync(absolute)) {
    throw new Error(`Required source path is missing: ${target}`);
  }
  const stat = fs.statSync(absolute);
  if (stat.isFile()) {
    if (absolute.endsWith('.js')) files.push(absolute);
    return;
  }
  if (!stat.isDirectory()) return;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.isDirectory() && EXCLUDED_DIRS.has(entry.name)) continue;
    if (entry.isSymbolicLink()) continue;
    collect(path.relative(ROOT, path.join(absolute, entry.name)));
  }
}

try {
  SCAN_ROOTS.forEach(collect);
} catch (error) {
  process.stderr.write(`Syntax check discovery failed: ${error.message}\n`);
  process.exit(1);
}

const uniqueFiles = Array.from(new Set(files)).sort();
let failed = 0;
for (const file of uniqueFiles) {
  const result = spawnSync(process.execPath, ['--check', file], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    failed += 1;
    process.stderr.write(`\nSyntax error: ${path.relative(ROOT, file)}\n`);
    if (result.stdout) process.stderr.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }
}

if (failed > 0) {
  process.stderr.write(`\nJavaScript syntax check failed for ${failed} of ${uniqueFiles.length} files.\n`);
  process.exit(1);
}
process.stdout.write(`JavaScript syntax check passed for ${uniqueFiles.length} files.\n`);
