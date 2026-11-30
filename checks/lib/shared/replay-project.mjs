// checks/lib/shared/replay-project.mjs — fixture 投影：让入库 fixture 成为归一化**不动点**。
//
// 规则正本 = vendor `@deepseek-ai/dsh-session-snapshot`（vendor/dsh/snapshots/AGENTS.md：
// "Committed sessions are normalization fixed points … Fix fixtures, not normalizers"；
// 包 README「Record, replay, and refresh」+ note 2026-08-18-session-snapshot-envelope-projection）：
//   · 正文行剥顶层 `seq`/`time` 包络（header 不动）——回放器 parseSessionLog 接受「投影态」并自补
//     稠密 seq / 零时间（vendor llm-replay/src/index.ts parseSessionFixture）。为什么剥：插一个事件会让
//     后面所有行重编号，评审 diff 描述的是存储机制而不是行为变化；
//   · header：`id` → `{{session:1}}`、`createdAt` → 0、`cwd` → `{{cwd}}`（回放器 normalizeProjectedHeader
//     还原 cwd 做校验；live 会话的 cwd 来自 session/create，不来自 fixture）；
//   · 易变身份（含 uuid 片段的字符串）→ 首见序**带类型**令牌 `{{session:N}}`/`{{message:N}}`/`{{id:N}}`，
//     同值同令牌（保关系）；非 uuid 形的 id（DeepSeek `call_…`）不令牌化——回放器原样回放，C 层按它锚定；
//   · 位置根（会话 cwd / DSH_HOME / 仓根 / GUI 端口）→ **精确串**替换为 `{{cwd}}`/`{{dsh-home}}`/`{{repo-root}}`/
//     `{{gui-port}}`（长根优先）。这是「带类型的身份」而不是句式正则：上游改句式不断、非位置文本一字不动；
//   · time-context 正文 → `time-context:turn=N;step=M`（墙钟物理上不可复现，只比结构；整体替换、幂等）。
//
// 写入侧（tools/record/record-role-fixture + migrate-replay-fixtures）与比对侧（replay-request B 层对 **live**
// 日志）共用本件：fixture 已是投影态 ⟹ 再投影逐字节不变（守卫 = tests/run/harness/replay-project.spec）。
// 此前 replay-request.normalizeRuntime 的 5 条句式正则因此退役——它们存在的原因正是 fixture 里带着易变值。
//
// 边界（必须一起读）：投影只改**存储形状**，不证明侧车内容正确——那一层由 B 层对着真 replay 的实得请求逐字全等承担。
// 本件不触碰 `{{system}}`/`{{tools}}` pin（形态 = shared/replay-pins，两层正交：pin 动两个登记面，投影动其余全部）。

/** 位置令牌（字面量与 vendor 同名者保持同名；改名即与上游形态脱钩）。 */
export const POSITION_TOKENS = Object.freeze({
  cwd: '{{cwd}}',
  dshHome: '{{dsh-home}}',
  repoRoot: '{{repo-root}}',
  guiPort: '{{gui-port}}',
});

/** @type {(rule: string) => never} */
const fail = (rule) => { throw new Error(`replay-project: ${rule}`); };

const UUID_FRAGMENT_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CANONICAL_TOKEN_RE = /^\{\{(session|message|id):([1-9]\d*)\}\}$/;
const ID_KEY_RE = /(?:^id$|Id$|Ids$)/;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * 位置根表：`[源串, 令牌]` 对，**长根优先**（cwd ⊂ 仓根；dev 形态下 DSH_HOME 也 ⊂ 仓根；CI 的 temp home 不在仓根下，
 * 照样入表）。空值跳过；端口只在 loopback URL 里以精确串 `127.0.0.1:<port>` 出现。
 * @param {{cwd?: string|null, dshHome?: string|null, repoRoot?: string|null, guiPort?: number|null}} places
 * @returns {Array<[string, string]>}
 */
export function positionRoots({ cwd, dshHome, repoRoot, guiPort } = {}) {
  /** @type {Array<[string, string]>} */
  const pairs = [];
  const add = (/** @type {unknown} */ source, /** @type {string} */ token) => {
    if (typeof source === 'string' && source.trim() !== '') pairs.push([source, token]);
  };
  add(cwd, POSITION_TOKENS.cwd);
  add(dshHome, POSITION_TOKENS.dshHome);
  add(repoRoot, POSITION_TOKENS.repoRoot);
  if (typeof guiPort === 'number' && Number.isInteger(guiPort) && guiPort > 0) {
    pairs.push([`127.0.0.1:${guiPort}`, `127.0.0.1:${POSITION_TOKENS.guiPort}`]);
  }
  return pairs.sort(([left], [right]) => right.length - left.length);
}

/**
 * 精确根替换（长根优先）。幂等：令牌文本里不含任何源根。
 * @param {string} text
 * @param {Array<[string, string]>} roots
 * @returns {string}
 */
export function projectText(text, roots) {
  let out = String(text ?? '');
  for (const [source, token] of roots) out = out.split(source).join(token);
  return out;
}

/**
 * time-context 正文 → 结构令牌。整体替换（丢弃墙钟与时区行）；无前缀原样返回。
 * @param {string} text
 * @returns {string}
 */
export function projectTimeContext(text) {
  const body = String(text ?? '');
  const m = /^Time sampled while preparing turn (\d+), step (\d+):/.exec(body);
  return m === null ? body : `time-context:turn=${m[1]};step=${m[2]}`;
}

/** 首见序身份令牌化（vendor identity.ts 单日志核心：header session id、message id、`*Id`/`id` 键上的 uuid 片段值）。 */
function tokenizeIdentities(records) {
  const tokenByValue = new Map();
  const nextByKind = new Map();
  const claim = (value, kind, always = false) => {
    if (typeof value !== 'string' || value === '' || tokenByValue.has(value)) return;
    const canonical = CANONICAL_TOKEN_RE.exec(value);
    if (!always && canonical === null && !UUID_FRAGMENT_RE.test(value)) return;
    if (canonical !== null) {
      const canonicalKind = canonical[1];
      nextByKind.set(canonicalKind, Math.max(nextByKind.get(canonicalKind) ?? 0, Number(canonical[2])));
      tokenByValue.set(value, value);
      return;
    }
    const next = (nextByKind.get(kind) ?? 0) + 1;
    nextByKind.set(kind, next);
    tokenByValue.set(value, `{{${kind}:${next}}}`);
  };
  const messageIdOf = (value) => (isRecord(value) && typeof value.id === 'string' && typeof value.role === 'string'
    && Array.isArray(value.content) && isRecord(value.source) ? value.id : undefined);
  const collect = (value) => {
    if (typeof value === 'string') return;
    if (Array.isArray(value)) { for (const item of value) collect(item); return; }
    if (!isRecord(value)) return;
    const messageId = messageIdOf(value);
    if (messageId !== undefined) claim(messageId, 'message');
    for (const [key, item] of Object.entries(value)) {
      if (ID_KEY_RE.test(key)) claim(item, 'id');
      collect(item);
    }
  };
  const header = records[0];
  if (header?.type === 'session') claim(header.id, 'session', true);
  for (const record of records) collect(record);
  const replacements = [...tokenByValue].sort(([left], [right]) => right.length - left.length);
  const replace = (value) => {
    if (typeof value === 'string') {
      const exact = tokenByValue.get(value);
      if (exact !== undefined) return exact;
      let out = value;
      for (const [source, token] of replacements) out = out.split(source).join(token);
      return out;
    }
    if (Array.isArray(value)) return value.map(replace);
    if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    return value;
  };
  return records.map(replace);
}

const mapStrings = (value, fn) => {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)]));
  return value;
};

const isTimeContext = (event) => event?.type === 'user/message' && event?.data?.source?.kind === 'time-context';

/**
 * 日志文本 → 事件清单（空行跳过；坏行 fail-loud）。
 * @param {string} logText
 * @returns {Array<object>}
 */
export function parseProjectLog(logText) {
  return String(logText ?? '').split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, index) => { try { return JSON.parse(line); } catch (error) { fail(`line ${index + 1}: ${error.message}`); } });
}

/**
 * 完整投影：剥包络 + header 身份 + time-context 结构化 + 身份令牌 + 位置根。
 * 幂等：已是投影态的日志再投影逐字节不变。
 * @param {string} logText 原始持久化 JSONL（或已投影 JSONL）
 * @param {Array<[string, string]>} roots positionRoots(...)
 * @returns {{log: string, header: object, events: Array<object>}}
 */
export function projectLog(logText, roots) {
  const records = parseProjectLog(logText);
  if (records.length === 0) fail('日志为空');
  if (records[0]?.type !== 'session') fail('首行必须是 session header');
  const [rawHeader, ...body] = records;
  const header = { ...rawHeader, createdAt: 0 };
  const events = body.map((event) => {
    // 剥包络用删键而不是解构 rest：解构会留下 seq/time 两个未使用绑定（pack-lint no-unused-vars）。
    const rest = { ...event };
    delete rest.seq;
    delete rest.time;
    if (!isTimeContext(rest)) return rest;
    return { ...rest, data: { ...rest.data, content: (rest.data.content ?? []).map((part) => (
      part?.type === 'text' && typeof part.text === 'string' ? { ...part, text: projectTimeContext(part.text) } : part
    )) } };
  });
  const [projectedHeader, ...projectedEvents] = tokenizeIdentities([header, ...events])
    .map((record) => mapStrings(record, (text) => projectText(text, roots)));
  return {
    log: [projectedHeader, ...projectedEvents].map((event) => JSON.stringify(event)).join('\n') + '\n',
    header: projectedHeader,
    events: projectedEvents,
  };
}

const hasUuidFragment = (value) => typeof value === 'string' && UUID_FRAGMENT_RE.test(value) && CANONICAL_TOKEN_RE.exec(value) === null;

/**
 * 身份位置清单：与 tokenizeIdentities 的 claim 范围**同一定义**（header.id、message.id、`id`/`*Id`/`*Ids` 键）。
 * 只在这些位置判「残留 uuid」——`replayState.blocks[].signature` 一类 captured-source 字段按 vendor 纪律
 * 原样保留（"Never redact arbitrary user or tool text merely because it resembles an identifier"）。
 */
function identityPositions(records) {
  const out = [];
  const collect = (value) => {
    if (typeof value === 'string' || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) { for (const item of value) collect(item); return; }
    if (!isRecord(value)) return;
    if (typeof value.id === 'string' && typeof value.role === 'string' && Array.isArray(value.content) && isRecord(value.source)) out.push(value.id);
    for (const [key, item] of Object.entries(value)) {
      if (ID_KEY_RE.test(key) && typeof item === 'string') out.push(item);
      collect(item);
    }
  };
  for (const record of records) collect(record);
  return out;
}

/**
 * 固定点判据：逐类点名「为什么还不是投影态」（header 身份 / 包络 / 身份位置的 uuid / 位置根 / time-context）。
 * 空数组 = 不动点。用于入库守卫与迁移前红证。
 * @param {string} logText
 * @param {Array<[string, string]>} roots
 * @returns {string[]}
 */
export function fixedPointViolations(logText, roots) {
  const records = parseProjectLog(logText);
  if (records.length === 0) return ['日志为空'];
  const issues = [];
  const [header, ...body] = records;
  if (header.type !== 'session') issues.push('首行不是 session header');
  if (header.id !== '{{session:1}}') issues.push(`header.id 残留 uuid 身份（${String(header.id).slice(0, 24)}…）`);
  if (header.createdAt !== 0) issues.push(`header.createdAt 未归零（${String(header.createdAt)}）`);
  if (typeof header.cwd !== 'string' || !header.cwd.includes(POSITION_TOKENS.cwd)) issues.push(`header.cwd 残留位置根（${String(header.cwd).slice(0, 40)}…）`);
  const stringsOf = (value, out = []) => {
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) for (const item of value) stringsOf(item, out);
    else if (isRecord(value)) for (const item of Object.values(value)) stringsOf(item, out);
    return out;
  };
  body.forEach((event, index) => {
    if ('seq' in event || 'time' in event) issues.push(`正文行 ${index + 2} 残留 seq/time 包络`);
    if (isTimeContext(event) && !(event.data.content ?? []).some((part) => part?.type === 'text' && String(part.text).startsWith('time-context:turn='))) {
      issues.push(`正文行 ${index + 2} time-context 正文未结构化`);
    }
  });
  for (const id of identityPositions(records)) {
    if (hasUuidFragment(id)) { issues.push(`身份位置残留 uuid（${id.slice(0, 24)}…）`); break; }
  }
  for (const text of stringsOf(records)) {
    const hit = roots.find(([source]) => text.includes(source));
    if (hit !== undefined) { issues.push(`残留位置根 ${hit[1]}（${text.slice(0, 40)}…）`); break; }
  }
  // GUI 端口槽：runtime-context 的「Web GUI URL」句是**唯一**的位置端口槽；它是字面量而根表没覆盖到
  // （例：某次录制用了非默认端口）⟹ 不是不动点。只查这一句——工具结果里抓回的页面正文可以合法含
  // `127.0.0.1:3080` 一类字面端口，那不是位置身份（实测 scout 的 web_fetch 结果即如此）。
  for (const event of records) {
    if (event?.type !== 'user/message' || event?.data?.source?.kind !== 'runtime-context') continue;
    for (const part of event.data.content ?? []) {
      const m = /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:([^"]+)"\.$/m.exec(part?.text ?? '');
      if (m !== null && m[1] !== POSITION_TOKENS.guiPort) issues.push(`runtime-context GUI 端口未令牌化（${m[1]}）——录制端口与根表不符`);
    }
  }
  return issues;
}

/**
 * 从录制日志里读出录制时的 GUI 端口（runtime-context「Web GUI URL」句）；已是令牌或无此句 ⟹ null。
 * 迁移器用它在**每个 fixture 自己的录制事实**上建根表，而不是假设所有录制都用同一端口。
 * @param {string} logText
 * @returns {number|null}
 */
export function recordedGuiPort(logText) {
  for (const event of parseProjectLog(logText)) {
    if (event?.type !== 'user/message' || event?.data?.source?.kind !== 'runtime-context') continue;
    for (const part of event.data.content ?? []) {
      const m = /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:(\d+)"\.$/m.exec(part?.text ?? '');
      if (m !== null) return Number(m[1]);
    }
  }
  return null;
}
