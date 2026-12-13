---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-806：`protocol-audit` 在缺少 `method` 时直接崩溃、在有 `library_fields_sha256` 时跳过被篡改的 `method.fields`，且放行缺 `quality` 与跨编号后缀豁免的证据卡

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)）

## 症状
在 `checks/lib/gates/protocol-audit-core.ts`（L609–L633、L699–L747）中存在三处 fail-open 与未防卫崩溃缺陷：
1. **`protocol.method` 缺失时直接抛出 `TypeError` 崩溃（L703–L705）**：`checkMethodLibrary` 直接读取 `method.library_fields_sha256` 而不判空，`protocol.json` 缺 `method` 字段时整门非结构化崩溃而非给出 `red` 发现；
2. **`BUG-786` 后有 `library_fields_sha256` 时仍完全忽略 `protocol.method.fields` 内容篡改（L724–L730）**：当 `method.kind === 'library'` 且 `library_fields_sha256` 与 `method-library.md` 哈希吻合时，L729 直接 `return []` 提前返回，根本不校验同时携带的 `protocol.method.fields`（哪怕 `fields` 已被改为完全无关或冲突内容，门禁依然绿灯放行）；
3. **`checkEvidenceThreshold` 放行未标/乱填 `quality` 的关键证据，且 `deviations` 子串匹配把 `evidence/e10.md` 豁免扩散到 `evidence/e1.md`（L624–L631）**：
   - L627 写死 `if (qRank === undefined || qRank >= thresholdRank) continue`——只要关键证据卡把 `quality` 留空（`''`）或填成非枚举字符串（如 `'garbage'`），`rank.get(q)` 返回 `undefined` 便被直接跳过（fail-open），反而不触发 threshold 红灯；
   - L629 用 `devs.includes(stem)` 判断豁免，若 `deviations` 记录的是 `evidence/e10.md`，`stem = 'e1'` 同样命中子串并把 `evidence/e1.md` 降级为 warning 放过。

## 分诊与授权
- 严重级：P1 — 协议方法自相矛盾（hash 真而 fields 假）、关键证据漏标评级与跨编号偏差匹配全部静默放行，缺 `method` 直接崩溃审计流程
- 表面 / 边界：run-gates (`checks/lib/gates/protocol-audit-core.ts`) / 纯函数审计核边界（`node --import tsx/esm`）
- DSH 不变量：fail-loud & no fail-open（任何不达标或未知评级必须红或交由明确分支拒绝，不得因 `undefined` / `return []` / 子串匹配静默通过）
- 触及面：门禁与验收合同（`checks/lib/gates/protocol-audit-core.ts`）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W7 — 批 Note：[2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)

## 复现
复现状态：稳定 — `method: undefined` 抛出 `TypeError`；携带正确 sha256 与篡改 `fields` 返回 `[]`；`quality: ''` 与 `'garbage'` 返回 `0` 条红错且 `deviations: ['evidence/e10.md']` 将 `evidence/e1.md` (`quality=D`) 豁免为 warning
边界：run-gates 纯函数入口边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { checkEvidenceThreshold, checkMethodLibrary, libraryFieldsSha } from './checks/lib/gates/protocol-audit-core.ts';
const realFields = { source: 'SEC 10-K', verify: 'cross-check', report: 'memo', limit: 'US only' };
const proto = {
  version: 1, status: 'approved', created: '2026-12-13', approval_basis: 'card',
  method: { id: 'm1', kind: 'library', library_name: 'DeepDive', library_fields_sha256: libraryFieldsSha(realFields), fields: { source: 'TAMPERED', verify: 'NONE', report: 'BLOG', limit: 'NONE' } },
  source_scope: { families: ['official'], language: ['en'], authority: 'primary' },
  effort: { band: 'standard', nodes_max: 5, cells_max: 5, waves_max: 2, allowed_depths: ['standard'] },
  output: { shape: 'full_report', sections: ['Summary'], format: 'markdown', audience: 'exec' },
  gates: { evidence_threshold: 'B' },
  deviations: ['evidence/e10.md'],
};
let crash;
try { checkMethodLibrary({ ...proto, method: undefined }, null); } catch (e) { crash = String(e); }
console.log({
  crash,
  tamperedFieldsFindings: checkMethodLibrary(proto, { name: 'DeepDive', fields: realFields }),
  evidenceThresholdFindings: checkEvidenceThreshold(proto, [
    { file: 'evidence/e2.md', quality: '' },
    { file: 'evidence/e3.md', quality: 'garbage' },
    { file: 'evidence/e1.md', quality: 'D' },
  ], 'standard', ['evidence/e2.md', 'evidence/e3.md', 'evidence/e1.md']),
});
"
```

实测输出：
- `crash`: `"TypeError: Cannot read properties of undefined (reading 'library_fields_sha256')"`；
- `tamperedFieldsFindings`: `[]`；
- `evidenceThresholdFindings`: 仅返回 `evidence/e1.md` 的 `warning`（`已记 deviations 例外`），`e2.md`（空 quality）与 `e3.md`（`'garbage'`）完全零报错。

## 根因（假设 → 已证）
已证：`BUG-786` 仅在 `!hasSha` 路径增设了 `method.fields` 比对，但在 `hasSha` 路径仍保留了早退 `return []`；`checkMethodLibrary` 开篇未做 `!isRecord(protocol.method)` 防护；`checkEvidenceThreshold` 错把 `qRank === undefined` 与 `qRank >= thresholdRank` 并列跳过，且 `deviations` 用非分词字符串包含检查取代精确 token/路径匹配。

根因证据：`checks/lib/gates/protocol-audit-core.ts` L622–L632 & L699–L747，以及上方实测输出。
DSH 不变量：缺失字段与未知等级不能静默 `continue`；有哈希的声明字段若存在明文副本仍需一致性对齐；豁免必须边界精确。

## 牵出的失败类
- 同机制第 2 次（`BUG-786` 回归补洞不彻底：只核 `sha256=null` 的 `method.fields`，遗漏有 sha 时的 `fields` 与 `method` 缺失防护）｜处置：类修（统一 `checkMethodLibrary` 校验、修正 `checkEvidenceThreshold` 未知评级与边界匹配）

## 修法
1. 在 `checkMethodLibrary` 入口判空 `!isRecord(protocol.method)` 返回结构化 `red` finding；当 `hasSha && isRecord(method.fields)` 时同步用 `libraryFieldsSha(normalizedProto)` 核对明文 `method.fields` 与工作区条目四字段一致（或仅当 `fields` 显式省略时只凭哈希）；
2. 在 `checkEvidenceThreshold` 对未知/缺席 `qRank === undefined` 的关键证据返回明确 `red` finding（除非精确豁免），并把 `deviations` 匹配改为精确路径或单词边界匹配（不让 `evidence/e10.md` 命中 `e1`）。

## 修复判据
- 报告例：`method: undefined` 返回结构化 `red` 而不抛异常；携带有效 `library_fields_sha256` 但篡改 `method.fields` 返回 `red`；关键证据 `quality` 为 `''` 或非法字符返回 `red`；`deviations: ['evidence/e10.md']` 不再豁免 `evidence/e1.md`；
- 邻接变体：`method.fields` 仅含部分字段或空白填充与库条目不一致时亦判 `red`；
- 负控/互补态：仅带匹配 `library_fields_sha256`（不带 `fields` 或 `fields` 四字段与库完全一致）仍通过；合法声明 `deviations: ['evidence/e1.md']` 精确豁免 `e1.md`。

## 修复关联
修复已进树（W7 批）：`checkMethodLibrary` 总判缺失/非对象 method 并核明明文 fields；`checkEvidenceThreshold` 空/乱填 quality 判红、deviations 精确 token。去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/lib/gates/protocol-audit-core.ts", "tests/run/gates/protocol-core.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/protocol-core.spec.ts -t 'BUG-806'（注入 qRank===undefined 继续跳过）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/protocol-core.spec.ts -t 'BUG-806'", "exit": 0 },
  "guard": { "path": "tests/run/gates/protocol-core.spec.ts" }
}
```
