#!/usr/bin/env node
// run-silent.mjs — 测试输出背压包装（绿灯单行汇总、失败全量倾倒 + 日志落盘、0 用例/skipped 强判红）。
// 消费 checks/lib/test-infra/run-silent-core.mjs；支持默认全量（test:spec + test:checks）与按文件列表窄跑。

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateSilentRun } from '../../checks/lib/test-infra/run-silent-core.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LOG_DIR = join(ROOT, 'runtime', 'smoke-workspace');
const LAST_LOG = join(LOG_DIR, 'run-silent.last.log');

function parseArgs(argv) {
  let label = 'pnpm test';
  let namePattern = null;
  let logFile = LAST_LOG;
  let onlyMode = 'all'; // 'all' | 'spec' | 'checks' | 'files'
  const files = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--spec') onlyMode = 'spec';
    else if (a === '--checks') onlyMode = 'checks';
    else if (a.startsWith('--label=')) label = a.slice('--label='.length);
    else if (a === '--label' && argv[i + 1]) label = argv[++i];
    else if (a.startsWith('--test-name-pattern=')) namePattern = a.slice('--test-name-pattern='.length);
    else if (a === '--test-name-pattern' && argv[i + 1]) namePattern = argv[++i];
    else if (a.startsWith('--log=')) logFile = resolve(ROOT, a.slice('--log='.length));
    else if (a === '--log' && argv[i + 1]) logFile = resolve(ROOT, argv[++i]);
    else if (a === '--') { files.push(...argv.slice(i + 1)); onlyMode = 'files'; break; }
    else if (a.startsWith('-')) {
      console.error(`run-silent: 未知选项 ${a}`);
      process.exit(2);
    } else {
      files.push(a);
      onlyMode = 'files';
    }
  }
  return { label, namePattern, logFile, onlyMode, files };
}

function runNodeTest({ files, withCssHelpers, namePattern }) {
  const args = ['--import', 'tsx/esm'];
  if (withCssHelpers) args.push('--import', './tests/cockpit/css-module-helpers.mjs');
  args.push('--test', '--test-reporter=tap');
  if (namePattern) args.push('--test-name-pattern', namePattern);
  args.push(...files);
  const env = {
    ...process.env,
    TSX_TSCONFIG_PATH: join(ROOT, 'tsconfig.tsx.json'),
  };
  return spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function runVitest({ files, project, namePattern }) {
  const args = ['exec', 'vitest', 'run'];
  if (project) args.push('--project', project);
  if (namePattern) args.push('-t', namePattern);
  args.push(...files);
  return spawnSync('pnpm', args, {
    cwd: ROOT,
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function runPnpmStep(script) {
  return spawnSync('pnpm', [script], {
    cwd: ROOT,
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(dirname(args.logFile), { recursive: true });

  const chunks = [];
  let finalExit = 0;

  if (args.onlyMode === 'files') {
    if (args.files.length === 0) {
      console.error('run-silent: 未传入测试文件路径');
      process.exit(2);
    }
    const mjsFiles = args.files.filter((f) => f.endsWith('.mjs'));
    const tsFiles = args.files.filter((f) => /\.(?:ts|tsx)$/.test(f));
    if (mjsFiles.length > 0) {
      const needCss = mjsFiles.some((f) => f.includes('cockpit') || f.includes('.spec.mjs'));
      const r = runNodeTest({ files: mjsFiles, withCssHelpers: needCss, namePattern: args.namePattern });
      chunks.push(r.stdout ?? '', r.stderr ?? '');
      if ((r.status ?? 1) !== 0) finalExit = r.status ?? 1;
    }
    if (tsFiles.length > 0 && finalExit === 0) {
      const r = runVitest({ files: tsFiles, project: undefined, namePattern: args.namePattern });
      chunks.push(r.stdout ?? '', r.stderr ?? '');
      if ((r.status ?? 1) !== 0) finalExit = r.status ?? 1;
    }
  } else {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const steps = args.onlyMode === 'spec' ? ['test:spec'] : args.onlyMode === 'checks' ? ['test:checks'] : ['test:spec', 'test:checks'];
    for (const step of steps) {
      const scriptText = String(pkg.scripts?.[step] ?? '');
      if (args.namePattern) {
        if (scriptText.includes('vitest')) {
          const project = step === 'test:spec' ? 'spec' : 'checks';
          const r = runVitest({ files: [], project, namePattern: args.namePattern });
          chunks.push(r.stdout ?? '', r.stderr ?? '');
          if ((r.status ?? 1) !== 0) { finalExit = r.status ?? 1; break; }
        }
        if (scriptText.includes('--test')) {
          const globs = step === 'test:spec'
            ? ['tests/run/**/*.spec.mjs', 'tests/cockpit/**/*.spec.mjs', 'tests/pack/**/*.spec.mjs', 'tests/contracts/**/*.spec.mjs']
            : ['tests/checks/*/*.test.mjs'];
          const r = runNodeTest({ files: globs, withCssHelpers: step === 'test:spec', namePattern: args.namePattern });
          chunks.push(r.stdout ?? '', r.stderr ?? '');
          if ((r.status ?? 1) !== 0) { finalExit = r.status ?? 1; break; }
        }
      } else {
        const r = runPnpmStep(step);
        chunks.push(r.stdout ?? '', r.stderr ?? '');
        if ((r.status ?? 1) !== 0) { finalExit = r.status ?? 1; break; }
      }
    }
  }

  const output = chunks.join('\n');
  writeFileSync(args.logFile, output, 'utf8');

  const label = args.onlyMode === 'files' && args.label === 'pnpm test'
    ? `scoped(${args.files.length})`
    : args.label;
  const verdict = evaluateSilentRun({ exitCode: finalExit, output, label });
  if (verdict.ok) {
    console.log(verdict.summaryLine);
    process.exit(0);
  }

  process.stderr.write(`${output}\n`);
  console.error(`${verdict.summaryLine}\nlog: ${args.logFile}`);
  process.exit(1);
}

main();
