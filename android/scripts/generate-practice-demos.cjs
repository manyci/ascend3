'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const catalogPath = path.join(root, 'android/app/src/main/assets/practice_catalog.json');
const registryPath = path.join(root, 'ASCEND/js/demos.js');
const stylesheetPath = path.join(root, 'ASCEND/css/styles.css');
const outputDir = path.join(root, 'android/app/src/main/assets/practice_demos');

function escapeRegExp(value) {
  return value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&');
}

function cssForRig(css, rigId) {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rigSelector = new RegExp('\\.rig-' + escapeRegExp(rigId) + '(?=[\\s.#,>+~]|$)');
  const rules = [];
  const pattern = /([^{}]+)\{([^{}]*)\}/g;
  let match;

  while ((match = pattern.exec(cleaned)) !== null) {
    const selectors = match[1].trim().split(',').map(s => s.trim()).filter(Boolean);
    const relevant = selectors.filter(selector => {
      if (selector.includes(':') || selector.includes('@') || selector.includes('[')) return false;
      return selector.includes('.demo-svg-rich') || rigSelector.test(selector);
    });
    if (relevant.length === 0) continue;

    const declarations = [];
    for (const raw of match[2].split(';')) {
      const separator = raw.indexOf(':');
      if (separator <= 0) continue;
      const name = raw.slice(0, separator).trim().toLowerCase();
      if (!name || name.startsWith('--')) continue;
      if (name === 'animation' || name.startsWith('animation-') ||
          name === 'transition' || name.startsWith('transition-') ||
          name === 'filter' || name === 'pointer-events' ||
          name === 'transform-origin' || name === 'cursor') continue;

      const value = raw.slice(separator + 1).trim()
        .replace(/var\(--accent-soft\)/g, 'rgba(255,107,26,.14)')
        .replace(/var\(--accent\)/g, '#ff6b1a')
        .replace(/var\(--mono\)/g, 'monospace');
      if (value) declarations.push(name + ':' + value);
    }
    if (declarations.length) {
      rules.push(relevant.join(',') + '{' + declarations.join(';') + '}');
    }
  }
  return rules.join('\n');
}

async function main() {
  const [catalogText, registrySource, css] = await Promise.all([
    fs.readFile(catalogPath, 'utf8'),
    fs.readFile(registryPath, 'utf8'),
    fs.readFile(stylesheetPath, 'utf8')
  ]);
  const catalog = JSON.parse(catalogText);

  const sandbox = {
    LM: {
      esc: value => String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      t: (_key, fallback) => fallback,
      I18n: { content: (_key, fallback) => fallback }
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(registrySource, sandbox, {
    filename: 'ASCEND/js/demos.js',
    timeout: 10000
  });

  const engine = sandbox.LM.DemoEngine;
  if (!engine || typeof engine.render !== 'function') {
    throw new Error('R10 DemoEngine did not initialize');
  }

  const rigs = new Map();
  for (const routine of Object.values(catalog)) {
    for (const step of (routine.steps || [])) {
      if (step && step.rig && step.rig.id) rigs.set(step.rig.id, step);
    }
  }
  if (rigs.size === 0) throw new Error('No registered practice rigs found');

  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });

  let generated = 0;
  for (const [rigId, step] of rigs) {
    if (!engine.hasRich(rigId)) {
      throw new Error('Missing R10 SVG registry entry for ' + rigId);
    }
    const views = engine.viewsFor(step);
    const styleText = cssForRig(css, rigId);
    if (!styleText.includes('.demo-svg-rich')) {
      throw new Error('Missing shared SVG styles for ' + rigId);
    }

    for (const view of views) {
      for (const phase of ['all', 0, 1, 2]) {
        const html = engine.render(step, { view, phase, paused: true, animKey: 0 });
        const svgMatch = /<svg\b[^>]*>([\s\S]*?)<\/svg>/i.exec(html);
        if (!svgMatch || !svgMatch[1].trim()) {
          throw new Error('R10 rig returned an empty SVG: ' + rigId + '/' + view);
        }
        const phaseToken = phase === 'all' ? 'all' : String(phase);
        const rootClasses = [
          'demo-stage-rich',
          'demo-svg-rich',
          'rig-' + rigId,
          'view-' + view,
          'phase-' + phaseToken,
          'paused'
        ].join(' ');
        const svg = [
          '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="270"',
          ' viewBox="0 0 360 270" preserveAspectRatio="xMidYMid meet"',
          ' class="' + rootClasses + '">',
          '<style type="text/css"><![CDATA[' + styleText + ']]></style>',
          svgMatch[1],
          '</svg>'
        ].join('');
        const filename = 'rig_' + rigId + '_' + view + '_' + phaseToken + '.svg';
        await fs.writeFile(path.join(outputDir, filename), svg, 'utf8');
        generated += 1;
      }
    }
  }

  console.log('Generated ' + generated + ' native SVG variants for ' +
    rigs.size + ' R10 anatomical rigs.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
