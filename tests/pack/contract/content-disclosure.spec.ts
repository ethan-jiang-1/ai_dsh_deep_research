// content-disclosure — manual T0 与 generic 按需细则的披露缝（keyless）。
//
// 为什么存在：manual 是每轮注入的常驻面；细则下放到 content/generic/ 后，必须保证
//  ① T0 仍在上限内；② 每个 generic 文件都被 T0 指针点名；③ 指针目标存在；④ T0 不复制
//  generic 的正文标题（否则“下放”只是搬家，常驻面仍在）。
// 这是 contracts/presets.md §5 的 T0 缝守卫；不证明模型真的会去 read generic（→ L1/L4）。
//
// 红配方：在 content/generic/ 新增 orphan.md 且 T0 不指针 → 本文件红；删 T0 的
// state-and-recovery 指针 → 红；把 generic 的 H1 抄回 T0 → 红；T0 超下放触发 10,000 字符 → 红
//（硬顶 12,288 只防失控，不是可挪用的余量）；lead persona 或 T0+persona 超
// char/byte/token 预算 → 红。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { genericFiles, manualT0 } from '../handbook-surface-helpers.ts';
import { PACK, loadPreset } from '../preset-helpers.ts';
import { manualTextForPreset } from '../../../packages/deep-research-pack/src/content/manual-filter.ts';
import { yaml } from '../../../checks/lib/test-infra/workspace-parsers.mjs';
import { presetRoles } from '../../../checks/lib/shared/roles.mjs';
import {
  estimateFixedDensity,
  LEAD_PERSONA_MAX_BYTES,
  LEAD_PERSONA_MAX_CHARS,
  LEAD_PERSONA_MAX_TOKENS,
  RESIDENT_TOTAL_MAX_BYTES,
  RESIDENT_TOTAL_MAX_CHARS,
  RESIDENT_TOTAL_MAX_TOKENS,
  ROLE_PERSONA_BUDGETS,
  T0_HARD_MAX_CHARS,
  T0_MAX_BYTES,
  T0_MAX_TOKENS,
  T0_TRIGGER_CHARS,
} from '../../../checks/lib/repo/content-budget.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const CONTENT = join(PACK, 'content');
const GENERIC = join(CONTENT, 'generic');

/** T0 里的 generic 指针（`{{research_pack_root}}/content/generic/<name>`）。 */
function pointers(text) {
  return [...text.matchAll(/\{\{research_pack_root\}\}\/content\/generic\/([A-Za-z0-9._-]+)/g)].map((m) => m[1]);
}

function leadPersona(): string {
  const row = loadPreset('lead').rows.find((r) => r?.id === 'persona');
  const text = (row?.config as { prefix?: unknown } | undefined)?.prefix;
  assert.equal(typeof text, 'string', 'lead preset 缺 persona prefix');
  return text as string;
}

test('T0 常驻面 ≤ 下放触发阈值（char / byte / token）', () => {
  const t0 = manualT0();
  assert.ok(t0.length <= T0_TRIGGER_CHARS,
    `manual T0 ${t0.length} 字符 > 下放触发 ${T0_TRIGGER_CHARS}——先下放/压缩；硬顶 ${T0_HARD_MAX_CHARS} 不是豁免`);
  const bytes = Buffer.byteLength(t0, 'utf8');
  const tokens = estimateFixedDensity(t0);
  assert.ok(bytes <= T0_MAX_BYTES, `manual T0 ${bytes} B > 预算 ${T0_MAX_BYTES} B——先下放/压缩`);
  assert.ok(tokens <= T0_MAX_TOKENS, `manual T0 ${tokens} tok > 预算 ${T0_MAX_TOKENS} tok——先下放/压缩`);
});

test('全部角色 persona 常驻面均有登记且 ≤ 各自 char/byte/token 预算', () => {
  const roles = presetRoles(ROOT);
  assert.ok(roles.length >= 5, `防空语料：盘上 preset 角色过少（${roles.length}）`);
  for (const role of roles) {
    const budget = ROLE_PERSONA_BUDGETS[role];
    assert.ok(budget !== undefined, `presets/${role}.patch.yml 未在 content-budget.mjs 的 ROLE_PERSONA_BUDGETS 登记预算`);
    const row = loadPreset(role).rows.find((r) => r?.id === 'persona');
    const text = (row?.config as { prefix?: unknown } | undefined)?.prefix;
    assert.equal(typeof text, 'string', `${role} preset 缺 persona prefix`);
    const personaText = text as string;
    const bytes = Buffer.byteLength(personaText, 'utf8');
    const tokens = estimateFixedDensity(personaText);
    assert.ok(personaText.length <= budget.maxChars, `${role} persona ${personaText.length} 字符 > 预算 ${budget.maxChars}`);
    assert.ok(bytes <= budget.maxBytes, `${role} persona ${bytes} B > 预算 ${budget.maxBytes} B`);
    assert.ok(tokens <= budget.maxTokens, `${role} persona ${tokens} tok > 预算 ${budget.maxTokens} tok`);
  }
});

test('lead persona 常驻面 ≤ 预算', () => {
  const text = leadPersona();
  assert.ok(text.length <= LEAD_PERSONA_MAX_CHARS,
    `lead persona ${text.length} 字符 > 预算 ${LEAD_PERSONA_MAX_CHARS}——先下放/压缩`);
});

test('常驻面合计（T0 + lead persona）≤ 预算', () => {
  const total = manualT0().length + leadPersona().length;
  assert.ok(total <= RESIDENT_TOTAL_MAX_CHARS,
    `常驻合计 ${total} 字符 > 预算 ${RESIDENT_TOTAL_MAX_CHARS}——T0 与 persona 不能互相挪用`);
});

test('lead persona 常驻面 ≤ byte/token 预算', () => {
  const text = leadPersona();
  const bytes = Buffer.byteLength(text, 'utf8');
  const tokens = estimateFixedDensity(text);
  assert.ok(bytes <= LEAD_PERSONA_MAX_BYTES,
    `lead persona ${bytes} B > 预算 ${LEAD_PERSONA_MAX_BYTES} B——先下放/压缩`);
  assert.ok(tokens <= LEAD_PERSONA_MAX_TOKENS,
    `lead persona ${tokens} tok > 预算 ${LEAD_PERSONA_MAX_TOKENS} tok——先下放/压缩`);
});

test('常驻面合计（T0 + lead persona）≤ byte/token 预算', () => {
  const persona = leadPersona();
  const manual = manualT0();
  const bytes = Buffer.byteLength(persona, 'utf8') + Buffer.byteLength(manual, 'utf8');
  const tokens = estimateFixedDensity(persona) + estimateFixedDensity(manual);
  assert.ok(bytes <= RESIDENT_TOTAL_MAX_BYTES,
    `常驻合计 ${bytes} B > 预算 ${RESIDENT_TOTAL_MAX_BYTES} B——T0 与 persona 不能互相挪用`);
  assert.ok(tokens <= RESIDENT_TOTAL_MAX_TOKENS,
    `常驻合计 ${tokens} tok > 预算 ${RESIDENT_TOTAL_MAX_TOKENS} tok——T0 与 persona 不能互相挪用`);
});

test('每个 generic 细则都被 T0 指针点名，且没有孤儿', () => {
  const files = genericFiles();
  const refs = new Set(pointers(manualT0()));
  const orphans = files.filter((file) => !refs.has(file));
  assert.deepEqual(orphans, [], `generic 文件未被 T0 点名（孤儿）：${orphans.join(', ')}`);
  const dangling = [...refs].filter((file) => !existsSync(join(GENERIC, file)));
  assert.deepEqual(dangling, [], `T0 指针悬空：${dangling.join(', ')}`);
});

test('T0 不复制 generic 的正文标题（下放不是搬家）', () => {
  const t0 = manualT0();
  for (const file of genericFiles()) {
    const h1 = /^#\s+(.+)$/m.exec(readFileSync(join(GENERIC, file), 'utf8'))?.[1];
    if (h1 === undefined) continue;
    assert.ok(!t0.includes(`# ${h1}`),
      `T0 出现了 generic/${file} 的正文标题「${h1}」——细则仍在常驻面，未真正下放`);
  }
});

test('generic 文件不依赖未注册插值', () => {
  for (const file of genericFiles()) {
    const text = readFileSync(join(GENERIC, file), 'utf8');
    assert.equal(/\{\{[^}]+\}\}/.test(text), false,
      `generic/${file} 含 {{…}} 插值——generic 是 fs 按需读，不像 T0 那样被注入解析`);
  }
});

// 负例留证 2026-12-07：worker 常驻上下文与 KV-cache 静态性守卫（不把时间戳塞进静态前缀，worker 手册节流 ≥30%）。
// 红配方：取消 worker 裁剪或向 worker persona 注入超 1,200 字符/动态时间占位 → 本组红。
test('worker persona 预算与运行态 KV-cache 静态性 + worker 手册节流 ≥30%', () => {
  const workersDir = join(PACK, 'workers');
  for (const worker of ['research-worker', 'research-wave']) {
    const doc = yaml.parseDocument(readFileSync(join(workersDir, `${worker}.patch.yml`), 'utf8')).toJS();
    const plugins = doc?.[0]?.insert?.[0]?.config?.plugins ?? [];
    const prefix = plugins.find((p) => p?.id === 'persona')?.config?.prefix ?? '';
    assert.equal(typeof prefix, 'string');
    assert.ok(prefix.length > 50 && prefix.length <= 1200, `${worker} persona 长度 ${prefix.length} 超出薄 worker 上限 1200 字符`);
    assert.equal(/\{\{\s*(?:now|date|timestamp|uuid|session_id)\s*\}\}/i.test(prefix), false,
      `${worker} persona 含动态每轮占位符会击穿 KV cache（时钟一律走 time-context）`);
  }
  const fullManual = manualT0();
  assert.equal(/\{\{\s*(?:now|date|timestamp|uuid|session_id)\s*\}\}/i.test(fullManual), false,
    'manual.md 含动态每轮占位符会击穿 KV cache');
  const fullBytes = Buffer.byteLength(fullManual, 'utf8');
  for (const worker of ['research-worker', 'research-wave']) {
    const scoped = manualTextForPreset(fullManual, worker);
    const scopedBytes = Buffer.byteLength(scoped, 'utf8');
    const saved = 1 - scopedBytes / fullBytes;
    assert.ok(saved >= 0.3, `${worker} 手册裁剪仅节省 ${(saved * 100).toFixed(1)}%（预期 ≥30%）`);
  }
});
