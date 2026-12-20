---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-887：首页 `brief` 排序选错版本 + Hub 旧 `v1` 遮 `v2` + 多工作区同名 slug 驱逐自动归档 + 缺 `final/` 跳过悬空回执

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；brief 版本排序与收件台过滤、sidebar cwd+slug、Hub 版本/状态、悬空回执/finalMissing 徽章同判据；去向：none — 机械修复；审查：通过 — agent 自审，4 spec 47 passed）

## 抓法
读 `ResearchInboxCard.tsx` / `inbox-model.ts` 的排序、`runs-catalog.ts` 的 `preferredFinalPathOf` / `deriveStatus`、`sidebar-partition.ts` 的 `winnerBySlug`、`useStatusFeed.ts` / `ResearchStatusTab.tsx`；临时 node 脚本跑 `preferredFinalPathOf` / `partitionSidebarSessions`。

## 症状
- 首页按 `.length` 排序 brief 文件，同长时 `brief-v1.json` 胜 `brief-v2.json`（`E8c_INBOX_BRIEF_SORT_BUG: brief-v1.json`），且不过滤归档 / seeded / rewind / 已删盘 run。
- Hub 盲选 `latestReaderVersion` 无视更高 `latestFinalVersion`（`E7b_STALE_V1: drt_demo/final/readable-v1.md`）；`deriveStatus` 未核终稿在盘，并在 verdict fail / conflict 前抢返 delivered。
- sidebar `winnerBySlug` 仅按 slug 未拼 cwd → 多工作区同名 slug 互相驱逐进 other，并在 7 天后进 `staleOtherIds` 自动归档（`D4_SIDEBAR: {"delivered":["sB"],"other":["sA"],"stale":["sA"]}`）。
- `useStatusFeed` 仅 `finalState === 'ok'` 且有版本号才检 `danglingReceipt`，缺 `final/` 目录 / 仅路径回执直接绕过；`ResearchStatusTab` 缺 `!finalMissing` 门控，缺失提示下仍亮绿。

## 分诊与授权
- 严重级：P1 — 展示面显示旧版 / 错状态；多工作区报告被误归档；缺 final 仍显示已就绪。
- 表面 / 边界：client + lib（`src/client`、`src/lib/workspace`） / ② 行为
- DSH 不变量：观察面不得撒谎 — 单一事实源
- 触及面：pack 公共行为 — 驾驶舱与书架
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`preferredFinalPathOf` / `partitionSidebarSessions`）

```text
E8c_INBOX_BRIEF_SORT_BUG: brief-v1.json
E7b_STALE_V1: drt_demo/final/readable-v1.md
D4_SIDEBAR: {"delivered":["sB"],"other":["sA"],"stale":["sA"]}
```

## 根因（假设 → 已证）
版本排序用字符串长度；去重 key 缺 cwd；状态判定多源且未按 final-availability 单一事实。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「版本按 length 排；slug 去重未拼 cwd；状态来源分裂」。

## 修法
版本号排序而非长度；去重用 `cwd+slug`；状态判定统一走 final-availability 单源；status 徽章与 banner 同判据。

## 修复判据
上述三例正确；负控：正常最新版显示与归档不被误触。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；inbox / sidebar-partition / runs-catalog / tabs-fault-matrix 等 BUG-887 九测试全过）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts", "packages/deep-research-pack/src/client/start-and-chrome/ResearchInboxCard.tsx", "packages/deep-research-pack/src/client/apply.ts", "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts", "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts", "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts", "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx", "tests/cockpit/client/v60-inbox-contracts.spec.ts", "tests/cockpit/lib/workspace/sidebar-partition.spec.ts", "tests/cockpit/lib/workspace/runs-catalog.spec.ts", "tests/cockpit/client/tabs-fault-matrix.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/client/v60-inbox-contracts.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/tabs-fault-matrix.spec.ts -t BUG-887", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/client/v60-inbox-contracts.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/tabs-fault-matrix.spec.ts -t BUG-887", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/tabs-fault-matrix.spec.ts" }
}
```
