---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-796：`duplicateFinalTabIds` 使用 `path.indexOf('drt_')` 切分 run 身份，目录名含 `drt_` 子串导致不同研究包终稿页签互关

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)）

## 症状
在 `packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts`（L27–L36）中，右侧栏终稿页签去重逻辑（`BUG-735`）通过 `const dirAt = path.indexOf('drt_')` 提取 `drt_<slug>` 作为分组键的一部分：
`const key = ${tab.sessionId}\u0000${path.slice(0, dirAt)}\u0000${slug}`。

如果研究工作区路径或上层父目录名碰巧包含 `drt_` 子串（如 `projects/my_drt_workspace/drt_alpha/final.md` 与 `projects/my_drt_workspace/drt_beta/final/v1.md`），`indexOf('drt_')` 会提前命中父目录里的 `drt_workspace`，导致**两个完全不同的研究 run**被归入同一个分组键，打开第二个 run 的终稿页签时会错误关闭另一个 run 的终稿页签。

## 分诊与授权
- 严重级：P1 — 用户在含 `drt_` 字符的路径/目录下无法同时打开不同研究 run 的终稿页签对照查看，已被自动强关
- 表面 / 边界：client（`client/contract/final-tab-dedupe.ts`） / 纯函数行为边界（`node --import tsx/esm`）
- DSH 不变量：地址族提取必须使用段边界锚点（如复用正本 `bundleDirOf`），不得用无边界 `indexOf('drt_')`
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W10 — 批 Note：[2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)

## 复现
复现状态：稳定 — 对同一工作区父目录含 `my_drt_workspace` 的 `drt_alpha/final.md` 与 `drt_beta/final/v1.md` 调用 `duplicateFinalTabIds`，误返回 `['t-beta']`
边界：client 纯函数契约边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { duplicateFinalTabIds } from './packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts';
console.log(duplicateFinalTabIds([
  { sessionId: 's1', tabId: 't-alpha', kind: 'research-final', contentId: 'projects/my_drt_workspace/drt_alpha/final.md' },
  { sessionId: 's1', tabId: 't-beta', kind: 'research-final', contentId: 'projects/my_drt_workspace/drt_beta/final/v1.md' },
]));
"
```

实测输出：
- `[ 't-beta' ]`。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts`（L28–L32）没有复用 `packages/deep-research-pack/src/lib/run/final-target.ts` 中的路径段正本正则（或段前缀匹配 `(?:^|\/)(?:archive\/|_abandoned\/)?drt_`），而是直接用 `path.indexOf('drt_')` 查找子串，导致路径段中间的 `drt_` 截断并吞掉真实 bundle 目录 `drt_alpha` vs `drt_beta`。

根因证据：`packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts` L27–L36，以及上方复现输出 `[ 't-beta' ]`。
DSH 不变量：不复制弱化的第二套路径提取规则；run 目录提取统一沿用段边界正本。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（改用与 `bundleDirOf` / `final-target.ts` 一致的路径段解析提取真正的 run bundle 根路径，保留工作区前置子目录不互相碰撞）

## 修法
1. 在 `packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts` 中使用段锚定提取 bundle 根路径（或直接复用 `final-target.ts` 的段正则匹配最后一个合法 `(?:archive\/|_abandoned\/)?drt_[\w.-]+` 目录），区分 `my_drt_workspace/drt_alpha` 与 `my_drt_workspace/drt_beta`；
2. 补充父目录含 `my_drt_workspace/` 及嵌套 `drt_` 命名的正负对比单测。

## 修复判据
- 报告例：`projects/my_drt_workspace/drt_alpha/final.md` 与 `projects/my_drt_workspace/drt_beta/final/v1.md` 共存时，`duplicateFinalTabIds` 返回 `[]`；
- 邻接变体：`archive/my_drt_dir/drt_alpha/final.md` 与 `drt_alpha/final.md` 若属不同前缀不误关，而同一 bundle `projects/my_drt_workspace/drt_alpha/final.md` 与 `projects/my_drt_workspace/drt_alpha/final/v1.md` 仍正确去重关闭后者；
- 负控/互补态：普通无前缀重复（`drt_alpha/final.md` 与 `drt_alpha/final/v2.md`）继续保留 `final.md` 并关闭 `v2.md`。

## 修复关联
修复已进树（W10 批）：页签去重改用 `finalFamilyPathOf` + `bundleDirOf` 段锚定分组，父目录含 `drt_` 子串不再碰撞。去向：implemented — 批 Note [2026-12-13-final-address-family-and-receipt-ownership](../../../notes/implemented/bug-fix/2026-12-13-final-address-family-and-receipt-ownership.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts", "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts -t 'BUG-796'（注入旧 indexOf 分组）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts -t 'BUG-796'", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts" }
}
```
