---
status: 排查中
severity: P2
opened: 2026-12-27
source: toolchain
---

# BUG-1265：DSH_DEV_HOME 相对路径的解析基准不一致：env.sh 按 shell cwd，run-dsh 的 resolveDshHome 按 repoRoot（且不传 cwd）→ 两个 home

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


## 抓法
contract/toolchain 源码对照：`checks/lib/channel/dev-home.ts:14` 的 `resolve(input.cwd ?? input.repoRoot, explicit)`；
`tools/channel/run-dsh.ts:9` 调用不传 cwd → 永远 repoRoot；`tools/env.sh:35-37` 按当前 shell cwd `cd "$DSH_DEV_HOME"`。
## 症状
`cd <subdir>; DSH_DEV_HOME=./h source tools/env.sh` → DSH_HOME=<subdir>/h（绝对）；
随后 `pnpm dsh` → wrapper 用 repoRoot/./h 覆盖 DSH_HOME → 换到另一个 home。
空串边界也不一致（env.sh 视为已设 → `-n`?；helper trim 后视为未设）。
## 分诊与授权
- 严重级：P2 — 配置解析不一致 → 可能写错/读错 home。
- 表面 / 边界：toolchain / ① 纯函数
- DSH 不变量：fail-loud
- 触及面：none（开发环境入口）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2
## 复现
复现状态：静态确定 — 两段源码对照。
## 根因（假设 → 已证）
`resolveDshHome` 缺 cwd 传入（run-dsh 无 cwd），与 env.sh 的 shell cwd 基准不同。
## 修法
run-dsh 传 `cwd: process.cwd()`；env.sh 与 helper 对空串同一判据；或禁止相对 DSH_DEV_HOME（报错）。
## 修复判据
同一相对 DSH_DEV_HOME 在 `cd sub && source env.sh && pnpm dsh` 下解析同一路径；空串同判。
