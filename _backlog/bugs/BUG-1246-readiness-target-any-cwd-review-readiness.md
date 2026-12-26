---
status: 排查中
severity: P2
opened: 2026-12-27
source: contract
---

# BUG-1246：isReadinessDeclarationTarget 兜底过宽：任何 cwd 下的 review/readiness.json（非 bundle 也）都被判为「禁裸写」

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


## 抓法
contract 纯判据核：`probe-10-askguard-edge.ts` #7；
`isReadinessDeclarationTarget('review/readiness.json','/ws','/ws') === true`（/ws 下无 drt_* bundle）。

## 症状
工作区根（无 bundle）或 bundle 子目录（如 cwd=`drt_demo/evidence`）用 write 写
`review/readiness.json` → 被 `READINESS_BARE_WRITE` 拒（`[guard:readiness-tool-only]`）。
函数名/注释说的是 `drt_<slug>/review/readiness.json`，但 `bundleRelativeOf` 为 null 时会落到
`READINESS_BUNDLE_REL_RE.test(norm)` 的裸形状匹配（policy.ts:434）→ 任何相对该名字都命中。

## 分诊与授权
- 严重级：P2 — 误伤面小；但会让「非 bundle 的 review 目录」写守卫报错文案误导。
- 表面 / 边界：pack guards / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 写守卫
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定 — probe-10 #7 输出 `true`。

## 根因（假设 → 已证）
`policy.ts:426-435` 的 `isReadinessDeclarationTarget` 末尾 `return READINESS_BUNDLE_REL_RE.test(norm)`
对未落在 bundle 内的相对路径同样 true（`bundleRelativeOf===null` 时）。
同族函数 `isCriticRestrictedTarget` 也用 `READINESS_BUNDLE_REL_RE.test(norm)` 兜底（440 行）——可能同类。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 去掉无 bundle 归属的纯形状兜底（或限定 cwd 本身是 drt_*）。
- 横切：440 行 critic 版本的同一兜底是否也误伤。

## 修法
`bundleRelativeOf` 得到 null 时不应凭相对形状命中；cwd 本身是 bundle 时由 bundleRelativeOf 正常返回。
负控：cwd `/ws` 下 `review/readiness.json` 不拦；`/ws/drt_demo/review/readiness.json` 仍拦。

## 修复判据
见上；同时检查 cwd=`/ws/drt_demo/evidence` 的相对路径都不得误判。
