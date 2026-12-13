---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-812：`playwright.ts` 缓存文件碰撞抛出裸 `ENOTDIR`、冷账本校验放行未带哈希老 epoch 增塞漏洞、以及 `guard-red-record` 留证正则前缀撞号

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：none — 机械/局部修复（三处边界加固））

## 症状
围绕第六轮基础设施收口件（`BUG-777`、`BUG-778`、`BUG-788`）后的邻接边界存在三处耦合漏洞：
1. **`playwright.ts` 在浏览器缓存下含非目录条目时抛 `ENOTDIR` 而非 `BrowserPrerequisiteError`（`checks/lib/harness/playwright.ts` L51–L62、L127–L133）**：`launchChromium` 扫描 `PLAYWRIGHT_BROWSERS_PATH` 中 `chromium-*` / `chromium_headless_shell-*` 项后直接调 `findExecutable(join(cache, root))`，后者无条件调用 `readdirSync(dir)`——若缓存目录内存在损坏的下载残留普通文件（如 `chromium-9999` 占位/锁文件），会直接抛出未归类的系统错误 `ENOTDIR`（`isBrowserPrerequisiteError` 为 `false`），击穿 `BUG-788` 的 exit 2 约定；
2. **`backlog-archive-ledger` 与 `staged-change-pairing` 允许向无 `fixed_bug_hashes` 的旧 epoch 静默塞入伪造 BUG 编号（`checks/lib/repo/backlog-archive-ledger.ts` L341、`checks/lib/repo/staged-change-pairing.ts` L322–L339）**：`parseBacklogLedger` 仍将 `fixed_bug_hashes` 当作可缺省字段，而 `staged-change-pairing` 的棘轮对比只防**删减**旧 epoch 的 `fixed_bugs`，并不阻止把旧 `[[1, 5]]` 扩写成 `[[1, 6]]` 来伪造 `BUG-6` 已出树而无需任何 hash（也跳过该 epoch 本就不存在的 `prevEp.fixed_bug_hashes` 校验）；
3. **`guard-red-record` 留证正则缺单词边界与行注释锚定（`checks/verify/gates/f-repo.ts` L234）**：正则末尾直接使用 `...[^\\n]*${id}`，导致测试标题声称 `BUG-77` 时，注释 `// 负例留证 2026-12-13：BUG-777 test` 或不相干注释下一行代码里出现 `BUG-789` 即可假绿过关。

## 分诊与授权
- 严重级：P1 — 浏览器缓存普通文件打断 Chromium exit-2 契约；冷账本旧 epoch 可在无哈希护栏下被扩张；测试反证门禁存在前缀撞号与跨行绕过
- 表面 / 边界：harness / repo gate (`checks/lib/harness/playwright.ts`, `checks/lib/repo/backlog-archive-ledger.ts`, `checks/lib/repo/staged-change-pairing.ts`, `checks/verify/gates/f-repo.ts`) / 函数与隔离沙盒边界
- DSH 不变量：fail-loud & single oracle（前置缺失须结构化归类 `BrowserPrerequisiteError`；冷账本单调只允许整体追加新 epoch、严禁原地扩张历史 epoch；正则绑定必须含边界）
- 触及面：门禁与验收合同（共享 harness 与 repo gate 契约）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W2 — 单卡三处边界加固（浏览器前置 / 冷账本棘轮 / 留证正则）

## 复现
复现状态：稳定 — `launchChromium` 在 `PLAYWRIGHT_BROWSERS_PATH` 含普通文件 `chromium-9999` 时抛 `ENOTDIR`（`isBrowserPrerequisiteError === false`）；`parseBacklogLedger` 与 `stagedChangePairingProblems` 对扩张 `fixed_bugs` 的旧 epoch 返回空问题集；`f-repo.ts` L234 正则对 `BUG-77` 命中 `BUG-777`
边界：harness + repo-lib 边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isBrowserPrerequisiteError, launchChromium } from './checks/lib/harness/playwright.ts';
import { parseBacklogLedger } from './checks/lib/repo/backlog-archive-ledger.ts';
import { parseStagedChanges, stagedChangePairingProblems } from './checks/lib/repo/staged-change-pairing.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-812-'));
const origPw = process.env.PLAYWRIGHT_BROWSERS_PATH;
try {
  mkdirSync(sb, { recursive: true });
  writeFileSync(join(sb, 'chromium-9999'), 'broken');
  process.env.PLAYWRIGHT_BROWSERS_PATH = sb;
  let pwErr;
  try { await launchChromium({ async launch() { throw new Error('Executable doesn\'t exist'); } }); } catch (e) { pwErr = e; }
  const guardRx = (id) => new RegExp('^\\\\s*//\\\\s*(?:负例留证|夹具留证)\\\\s+\\\\d{4}-\\\\d{2}-\\\\d{2}：(?:[^\\\\n]*\\\\n(?:\\\\s*//[^\\\\n]*\\\\n)*)?[^\\\\n]*' + id, 'm');
  const headL = { schema: 1, watermark: { nextBugIdFloor: 10 }, permanentGuards: [], epochs: [{ id: 'ep1', date: '2026-11-01', parentSha: 'a'.repeat(40), fixed_bugs: [[1, 5]], settled_issues: [], research: [] }] };
  const nextL = { ...headL, epochs: [{ ...headL.epochs[0], fixed_bugs: [[1, 6]] }] };
  console.log({
    pwCode: pwErr?.code, pwIsPrereq: isBrowserPrerequisiteError(pwErr),
    guardMatch77via777: guardRx('BUG-77').test('// 负例留证 2026-12-13：BUG-777'),
    guardMatchNonComment: guardRx('BUG-789').test('// 负例留证 2026-12-13：ok\nexpect(x).toContain(\"BUG-789\")'),
    ledgerProblems: parseBacklogLedger(nextL).problems,
    pairingProblems: stagedChangePairingProblems({ staged: parseStagedChanges('M\t_backlog/_archived/ledger.json\n'), readHead: () => JSON.stringify(headL), read: () => JSON.stringify(nextL), exists: () => true }),
  });
} finally {
  if (origPw === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH; else process.env.PLAYWRIGHT_BROWSERS_PATH = origPw;
  rmSync(sb, { recursive: true, force: true });
}
"
```

实测输出：
- `pwCode`: `'ENOTDIR'`、`pwIsPrereq`: `false`；
- `guardMatch77via777`: `true`、`guardMatchNonComment`: `true`；
- `ledgerProblems`: `[]`、`pairingProblems`: `[]`。

## 根因（假设 → 已证）
已证：1）`playwright.ts` L127–L130 过滤目录项只按名称前缀匹配而未先检查 `withFileTypes: true` 的 `entry.isDirectory()`，使普通文件触发 `readdirSync` 的 `ENOTDIR`；2）`staged-change-pairing.ts` L322–L339 对历史 `epochs[i]` 仅检查未缺失旧编号、且仅在 `prevEp.fixed_bug_hashes` 已存在时核对哈希，未强制历史 epoch `fixed_bugs`/`settled_issues`/`research` 完全冻结不可原地增量改写；3）`f-repo.ts` L234 拼接 `${id}` 缺尾部 `(?!\d)` / `\b` 边界且末行未要求 `//` 注释前缀。

根因证据：`checks/lib/harness/playwright.ts` L51–L62 & L127–L133、`checks/lib/repo/backlog-archive-ledger.ts` L340–L367、`checks/lib/repo/staged-change-pairing.ts` L322–L339、`checks/verify/gates/f-repo.ts` L234，以及上方实测输出。
DSH 不变量：缓存探测只应遍历真实目录并在缺失可行可执行体时回退 `BrowserPrerequisiteError`；冷账本历史 epoch 一经入账必须不可变；测试留证必须严格匹配评论块与完整编号边界。

## 牵出的失败类
- 同机制第 2 次（紧接 `BUG-777`/`BUG-778`/`BUG-788` 修复后的边界尾漏）｜处置：类修（三处联动按各自不变量加固）

## 修法
1. 在 `checks/lib/harness/playwright.ts` 用 `readdirSync(cache, { withFileTypes: true })`（并在 `findExecutable` 入口加防御）过滤掉非目录文件，找不到任何有效可执行体时统一抛出 `BrowserPrerequisiteError`；
2. 在 `checks/lib/repo/staged-change-pairing.ts` 对既有 `epochs[i]` 强校验 `fixed_bugs` / `settled_issues` / `research` / `fixed_bug_hashes` 整组不可增删篡改（历史归档需按新 epoch 追加），并校验若存在 `fixed_bugs` 且非受容老基线（或经显式政策标明）时须含完整 `fixed_bug_hashes`；
3. 在 `checks/verify/gates/f-repo.ts` L234 给 `${id}` 加完整边界 `\\b${id}(?![0-9-])` 并要求包含 `${id}` 的行也是 `\\s*//` 注释行。

## 修复判据
- 报告例：缓存下含普通文件 `chromium-9999` 时，`launchChromium` 若无备用可执行体则抛出 `BrowserPrerequisiteError`（有有效目录时跳过占位文件正常拉起）；向已有旧 `epoch` 增写 `fixed_bugs` 返回暂存配对红错；`// 负例留证 2026-12-13：BUG-777` 不再满足 `BUG-77`；非注释代码行不再满足留证；
- 邻接变体：缓存下混有坏符号链接或 `chromium-9999` 文件 + `chromium-1200/chrome-headless-shell` 有效目录时，仍能正确回退启动后者；
- 负控/互补态：追加全新 `epochs[n]`（完整含 `fixed_bug_hashes`）与同一卡真实 `// 负例留证 2026-12-13：BUG-77 …` 注释块均正常通过。

## 修复关联
修复已进树（W2 批）：浏览器缓存只遍历真实目录并统一 `BrowserPrerequisiteError`；历史 epoch 整组冻结、新 epoch 非空 `fixed_bugs` 必须带完整 `fixed_bug_hashes`；留证只认连续 `//` 注释块内的完整编号。去向：none — 机械/局部修复，三处均为现有合同的边界加固，无新持久决定。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/lib/harness/playwright.ts", "checks/lib/repo/staged-change-pairing.ts", "checks/verify/gates/f-repo.ts", "checks/lib/harness/gates-cases.ts", "tests/run/harness/browser-cache.spec.ts", "tests/checks/repo/staged-change-pairing.test.ts", "tests/fixtures/guard-ledger/ledger.json", "tests/run/gates/node-gate-session.spec.ts"],
  "red": { "command": "node checks/smoke/gates.e2e.ts --case=guard-red-record-prefix-id,guard-red-record-code-line-id；node_modules/.bin/vitest run --project spec tests/run/harness/browser-cache.spec.ts -t 'BUG-812'；node_modules/.bin/vitest run --project checks tests/checks/repo/staged-change-pairing.test.ts -t 'BUG-812'（各注入旧实现）", "exit": 1, "output": "gates.e2e 两案例未被点名；缓存普通文件抛 ENOTDIR；旧棘轮放行 [[1,5]]→[[1,6]] 扩张" },
  "green": { "command": "node checks/smoke/gates.e2e.ts --case=guard-red-record-prefix-id,guard-red-record-code-line-id；node_modules/.bin/vitest run --project spec tests/run/harness/browser-cache.spec.ts -t 'BUG-812'；node_modules/.bin/vitest run --project checks tests/checks/repo/staged-change-pairing.test.ts -t 'BUG-812'", "exit": 0 },
  "guard": { "path": "checks/smoke/gates.e2e.ts" }
}
```

另：卡片原复现脚本修复后 `pwCode = BROWSER_PREREQUISITE_MISSING`、`pairingProblems` 点名 `epochs[0] fixed_bugs 是历史冻结集`；`parseBacklogLedger` 仍保持旧账本可读（历史缺哈希不误红），不可变由暂存棘轮承担。
