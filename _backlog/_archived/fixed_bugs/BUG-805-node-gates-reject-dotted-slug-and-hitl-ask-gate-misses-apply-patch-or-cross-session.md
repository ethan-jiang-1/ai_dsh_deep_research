---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-805：`auditCriticalCount` 拒收带点号的合法 slug，且 `hitlAskGate` 漏检 `apply_patch` 并允许跨会话正文关键词劫持

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)）

## 症状
run-gates 共享基础设施（`checks/lib/shared/`）同时存在两处与运行态及 `BUG-774` 脱节的判据漏洞：
1. **`auditCriticalCount`（`checks/lib/shared/node-gate-contracts.ts` L105）拒收含点号 `.` 的合法 bundle slug**：`research-projection.ts` 的 `RUN_SLUG_RE` 允许含 `.` 的 slug（例如基准测评或版本号命名 `drt_gpt-5.2-eval`），但 `auditCriticalCount` 的标题正则写死 `([a-z0-9][a-z0-9_-]*)`（少了 `.`），导致 `# Evidence Audit — drt_gpt-5.2-eval` 恒返回 `{ valid: false, reason: '... 标题 缺失；目录 drt_gpt-5.2-eval' }`；
2. **`hitlAskGate`（`checks/lib/shared/node-gate-session-gates.ts` L533–L543）漏检 `apply_patch`/`edit` 且用裸字符串 `args.includes(bindMark)` 导致跨会话假绿**：
   - 仅判断 `d.name === 'write'`，若合法会话通过 `apply_patch` 创建 `drt_demo/question.md`（即使规范做完了 HITL1），门①仍报 `RED`（`写过 question.md 的会话 0 个`）；
   - 将所有工具参数序列化成一条字符串直接执行 `args.includes('drt_demo/question.md')`，于是会话 A 裸写 `drt_demo/question.md` 跳过 HITL1，只要同一语料目录里另有一场无关会话 B 在 `write({ path: 'drt_other/notes.md', content: '...drt_demo/question.md...' })` 正文中提到过该路径并做过 HITL1，门①就会错判为 **`PASS`**。

## 分诊与授权
- 严重级：P1 — 含 `.` 版本号 slug 的证据审计门禁全红不可用；门① HITL1 对 `apply_patch` 误杀且可被无关会话文本提及伪造成 `PASS`
- 表面 / 边界：run-gates shared (`node-gate-contracts.ts`, `node-gate-session-gates.ts`) / 纯函数门禁调用边界（`node --import tsx/esm`）
- DSH 不变量：verify the world（只认真实路径字段且对齐 `WRITE_TOOLS` 含 `apply_patch`/`edit`，slug 文法全仓单源）
- 触及面：门禁与验收合同（共享 run-gate 判据）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W7 — 批 Note：[2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)

## 复现
复现状态：稳定 — `auditCriticalCount` 对 `drt_gpt-5.2-eval` 返回 `valid: false`；`hitlAskGate` 对 `apply_patch`+HITL1 返回 `RED`，对未问 HITL1 + 邻场正文提及路径返回 `PASS`
边界：run-gates 纯函数入口边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditCriticalCount } from './checks/lib/shared/node-gate-contracts.ts';
import { hitlAskGate } from './checks/lib/shared/node-gate-session-gates.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-805-'));
try {
  const auditMd = '# Evidence Audit — drt_gpt-5.2-eval\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL=0 · MAJOR=0 · INFO=0 |\n\n## CRITICAL\n\n（无）\n';
  const auditRes = auditCriticalCount(auditMd, 'drt_gpt-5.2-eval');
  const bDir = join(sb, 'drt_demo'), s1 = join(sb, 's1'), s2 = join(sb, 's2');
  mkdirSync(bDir, { recursive: true }); mkdirSync(s1, { recursive: true }); mkdirSync(s2, { recursive: true });
  writeFileSync(join(bDir, 'question.md'), '# Q\nWhat is X?\n');
  writeFileSync(join(s1, 'a.jsonl'), [
    JSON.stringify({ type: 'tool/call', data: { name: 'ask_user_question', arguments: { questions: [{ id: 'research_type', header: '研究类型' }] } } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Add File: drt_demo/question.md\n+# Q\n*** End Patch' } } }),
  ].join('\n'));
  writeFileSync(join(s2, 'a.jsonl'), JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: { path: 'drt_demo/question.md', content: '# Q' } } }));
  writeFileSync(join(s2, 'b.jsonl'), [
    JSON.stringify({ type: 'tool/call', data: { name: 'ask_user_question', arguments: { questions: [{ id: 'research_type', header: '研究类型' }] } } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: { path: 'drt_other/notes.md', content: 'ref drt_demo/question.md only' } } }),
  ].join('\n'));
  console.log({
    auditRes,
    hitlPatch: hitlAskGate(bDir, s1, undefined, p => readFileSync(p, 'utf8')),
    hitlHijack: hitlAskGate(bDir, s2, undefined, p => readFileSync(p, 'utf8')),
  });
} finally { rmSync(sb, { recursive: true, force: true }); }
"
```

实测输出：
- `auditRes`: `{ valid: false, reason: 'audit.md 报告 bundle 标识与目录不符（标题 缺失；目录 drt_gpt-5.2-eval）' }`；
- `hitlPatch.status`: `'RED'`（`写过 question.md 的会话 0 个`）；
- `hitlHijack.status`: `'PASS'`（`写过 question.md 的会话 2 个：HITL1 签名 ask 1 次`）。

## 根因（假设 → 已证）
已证：1）`checks/lib/shared/node-gate-contracts.ts` L105 私有标题正则遗漏了点号 `.`（而 `RUN_SLUG_RE`、`DRT_BUNDLE_RE` 等允许 `[A-Za-z0-9._-]`）；2）`checks/lib/shared/node-gate-session-gates.ts` L533–L535 在 `BUG-774` 全链路接入 `WRITE_TOOLS` / `toolWritePathsOf` 时被遗漏，仍硬编码 `d.name === 'write'` 并拿未结构化解析的整个 `args` 字符串做 `.includes(bindMark)`，直接把 `content` 正文提及也算作文件写操作。

根因证据：`checks/lib/shared/node-gate-contracts.ts` L105 与 `checks/lib/shared/node-gate-session-gates.ts` L524–L543，以及上方实测输出。
DSH 不变量：同一产品域正则与写入识别全部经共享函数（`toolWritePathsOf` / `WRITE_TOOLS`）单源收敛，禁止在参数 `content` 正文里做子串碰撞。

## 牵出的失败类
- 同机制第 2 次（`BUG-774` 漏掉 `node-gate-session-gates` 里的 `hitlAskGate`；正则字符集与 `RUN_SLUG_RE` 再次漂移）｜处置：类修（同步审校 `node-gate-session-gates.ts` 其余按工具名或裸字符串过滤参数的位置，全部改用 `WRITE_TOOLS` + `toolWritePathsOf`）

## 修法
1. 将 `checks/lib/shared/node-gate-contracts.ts` L105 `auditCriticalCount` 的 bundle 标识正则扩展为允许点号（`[a-z0-9][a-z0-9._-]*`，对齐 `RUN_SLUG_RE`）；
2. 在 `checks/lib/shared/node-gate-session-gates.ts` 的 `hitlAskGate`（及邻接门）改用 `WRITE_TOOLS.has(d.name)` + `toolWritePathsOf(d.name, d.arguments)` 提取**真实写路径**，判断路径规范化后是否以 `drt_<slug>/question.md` 结尾（排除 `content` 正文误命中，并覆盖 `apply_patch` / `edit`）。

## 修复判据
- 报告例：`drt_gpt-5.2-eval` 的合规 `audit.md` 判 `valid: true, count: 0`；通过 `apply_patch` 写 `drt_demo/question.md` + HITL1 的会话判 `PASS`；仅在其它文件 `content` 中提及 `drt_demo/question.md` 的会话不被视为 writerSession，仍稳定判 `RED`；
- 邻接变体：经 `edit` 改动 `drt_demo/question.md`、或通过 `apply_patch` 同批改写多文件含 `question.md` 的会话均可正确识别并核查其自身 HITL1 签名；
- 负控/互补态：非 `question.md`（如 `drt_demo/notes/question.md`）不被当作顶层 `question.md` 匹配。

## 修复关联
修复已进树（W7 批）：slug 正则对齐 `RUN_SLUG_RE`；writer 判定改用 `WRITE_TOOLS`/`toolWritePathsOf` 的结构化路径。去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/lib/shared/node-gate-contracts.ts", "checks/lib/shared/node-gate-session-gates.ts", "tests/run/gates/node-gate-delivery.spec.ts", "tests/run/gates/node-gate-session.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/node-gate-delivery.spec.ts tests/run/gates/node-gate-session.spec.ts -t 'BUG-805'（注入旧 slug 正则与 write/args.includes）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/node-gate-delivery.spec.ts tests/run/gates/node-gate-session.spec.ts -t 'BUG-805'", "exit": 0 },
  "guard": { "path": "tests/run/gates/node-gate-session.spec.ts" }
}
```
