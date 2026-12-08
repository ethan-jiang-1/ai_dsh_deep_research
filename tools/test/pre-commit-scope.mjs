#!/usr/bin/env node
// pre-commit-scope.mjs — 消费 routePreCommitScope 并按盘上实际存在文件展开测试列表，供 tools/hooks/pre-commit 使用。

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routePreCommitScope } from '../../checks/lib/harness/change-scope-route.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function walkTestFiles(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'fixtures' || ent.name === '_tmp' || ent.name === 'node_modules') continue;
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walkTestFiles(p, out);
    else if (/\.(?:spec\.(?:mjs|ts|tsx)|test\.(?:mjs|ts))$/.test(ent.name)) out.push(relative(ROOT, p).replaceAll('\\', '/'));
  }
  return out;
}

function escapeRegex(s) {
  return s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

function patternToRegex(glob) {
  let rx = '';
  for (let i = 0; i < glob.length; ) {
    if (glob.startsWith('**/', i)) {
      rx += '(?:.*/)?';
      i += 3;
    } else if (glob.startsWith('**', i)) {
      rx += '.*';
      i += 2;
    } else if (glob[i] === '*') {
      rx += '[^/]*';
      i += 1;
    } else if (glob[i] === '{') {
      const close = glob.indexOf('}', i + 1);
      if (close !== -1) {
        const alts = glob.slice(i + 1, close).split(',').map((part) => escapeRegex(part).replaceAll('*', '[^/]*'));
        rx += `(?:${alts.join('|')})`;
        i = close + 1;
        continue;
      }
      rx += '\\{';
      i += 1;
    } else {
      rx += escapeRegex(glob[i]);
      i += 1;
    }
  }
  return new RegExp(`^${rx}$`);
}

function main() {
  const args = process.argv.slice(2);
  let staged;
  const filesIdx = args.indexOf('--files');
  if (filesIdx !== -1) {
    staged = args.slice(filesIdx + 1);
  } else {
    const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--diff-filter=ACMRD'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    if (r.status !== 0) {
      console.error(`pre-commit-scope: git diff --cached failed: ${String(r.stderr)}`);
      process.exit(1);
    }
    staged = (r.stdout ?? '').split(/\r?\n/).filter(Boolean);
  }

  const allTests = walkTestFiles(join(ROOT, 'tests'));
  const existingSet = new Set(allTests);
  const plan = routePreCommitScope(staged, { existingFiles: existingSet });

  const resolvedTests = new Set();
  for (const pat of plan.testPatterns) {
    if (!pat.includes('*')) {
      if (existingSet.has(pat)) resolvedTests.add(pat);
      continue;
    }
    const re = patternToRegex(pat);
    for (const rel of allTests) {
      if (re.test(rel)) resolvedTests.add(rel);
    }
  }
  if (resolvedTests.size === 0) {
    const fallback = existingSet.has('tests/checks/harness/change-scope-route.test.ts')
      ? 'tests/checks/harness/change-scope-route.test.ts'
      : 'tests/checks/harness/change-scope-route.test.mjs';
    resolvedTests.add(fallback);
  }

  console.log(`MODE=${plan.mode}`);
  console.log(`GATES=${plan.verifyGates.join(',')}`);
  for (const t of [...resolvedTests].sort()) {
    console.log(`TEST=${t}`);
  }
}

main();
