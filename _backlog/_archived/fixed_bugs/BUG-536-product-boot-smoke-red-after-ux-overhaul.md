---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-536：`product-boot.entry.mjs` 冒烟门禁在 UI 改版后全红（3 处过时首屏断言）

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 对齐 product-boot 首屏校验至当前 Hero「研究助手」徽标、4 张起题灵感卡与新副标题，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
运行仓级无密钥产品启动冒烟 `node --import tsx/esm checks/smoke/product-boot.entry.mjs` 时直接失败（3 处断言飘红），阻塞 L2 冒烟验收链路。

## 分诊与授权
- 严重级：P1（仓级冒烟入口脚本当前呈红灯）
- 表面 / 边界：`checks/smoke/product-boot.entry.mjs` × `StartCard.tsx` / `locales/zh.ts` / `locales/zh-cockpit.ts`（`ec8e8462` 首屏改版后未同步合同）
- DSH 不变量：红灯阻断 / 门禁与实现单正本对齐
- 触及面：`checks/smoke/product-boot.entry.mjs:172, 175, 183`、`packages/deep-research-pack/src/client/StartCard.tsx:56-61`、`locales/{zh.ts,zh-cockpit.ts}`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — 直接执行冒烟命令必现
边界：keyless（无需 API key）

执行 `node --import tsx/esm checks/smoke/product-boot.entry.mjs` 实测输出（3 处失败）：
1. `首屏意图起步卡展示起题灵感卡且已绑定工作区无冗余路径框 -> templates=4 redundantWs=0`（`product-boot.entry.mjs:175` 仍断言 `templateCount >= 6`，而新版 `StartCard.tsx:56-61` 收敛为 4 张起题灵感卡）
2. `首屏有 Orca 品牌 -> Orca 深度研究 研究助手`（`product-boot.entry.mjs:172` 期待 `{ title: 'Orca 深度研究', badge: '多智能体' }`，新版 `zh.ts:8` 为 `'研究助手'`）
3. `首屏有起步卡（意图副标题在场且无重复外框大标题）`（`product-boot.entry.mjs:183` 检查 `body.includes('多角色协同检索')`，新版 `zh-cockpit.ts:288` 改为 `'告诉我你想弄清的问题，我来查证、核对并整理简报'`）

## 根因（假设 → 已证）
已证：最近提交（`ec8e8462`）重构了首屏 `StartCard` 与品牌 badge/副标题文案（起题卡从 6 张缩减为 4 张、badge 从「多智能体」改为「研究助手」），但未同步更新 `checks/smoke/product-boot.entry.mjs` 与相关文档/契约断言，也未在提交前复跑该冒烟。

## 牵出的失败类
- 同机制第 1 次｜处置：核查所有 `.entry.mjs` 冒烟门禁是否随 `2f11b1eb` / `ec8e8462` 改版一并重跑

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：先核对 [client-ui.md](../../../docs/contracts/client-ui.md) 确认 4 张灵感卡与新文案是否为正式产品态，再同步更新 `checks/smoke/product-boot.entry.mjs`（与相关契约/单测）并全绿跑通。

## 修复判据
1. `node --import tsx/esm checks/smoke/product-boot.entry.mjs` 全部通过（0 失败且清理临时现场目录）。
2. 首屏卡片数量、品牌 badge、副标题在代码、文档契约、冒烟三方口径一致。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "checks/smoke/product-boot.entry.mjs",
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "source tools/env.sh && node checks/smoke/product-boot.entry.mjs",
    "exit": 1,
    "output": "FAIL 首屏意图起步卡 (templates=4) / FAIL 首屏有 Orca 品牌 (研究助手) / FAIL 首屏有起步卡"
  },
  "green": {
    "command": "source tools/env.sh && node checks/smoke/product-boot.entry.mjs",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/product-boot.entry.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
