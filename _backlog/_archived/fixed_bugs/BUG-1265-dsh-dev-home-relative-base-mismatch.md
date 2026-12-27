---
status: 已修
severity: P2
opened: 2026-12-27
source: toolchain
---

# BUG-1265：DSH_DEV_HOME 相对路径的解析基准不一致：env.sh 按 shell cwd，run-dsh 的 resolveDshHome 按 repoRoot（且不传 cwd）→ 两个 home

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 E 修复，审查：agent，去向：none — 结构性批修）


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
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 E P2 自授权
- 批：E — 开发工具链（同批：BUG-1261、1262、1265、1266）
## 复现
复现状态：静态确定 — 两段源码对照。
## 根因（假设 → 已证）
`resolveDshHome` 缺 cwd 传入（run-dsh 无 cwd），与 env.sh 的 shell cwd 基准不同。
## 修法
run-dsh 传 `cwd: process.cwd()`；env.sh 与 helper 对空串同一判据；或禁止相对 DSH_DEV_HOME（报错）。
## 修复判据
同一相对 DSH_DEV_HOME 在 `cd sub && source env.sh && pnpm dsh` 下解析同一路径；空串同判。

## 修复关联

none — 批 E 结构性修复（无独立 Note）；同批卡：BUG-1261、1262、1265、1266。

## 修复落地（2026-12-27）

审查：agent — 批 E 兄弟调用点扫描 + 全量 L0/typecheck；pnpm run 的脚本 cwd 是包根、调用者 shell cwd 在 INIT_CWD，wrapper 用 `resolveDshHomeForRun` 与 env.sh 对齐。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "checks/lib/channel/dev-home.ts",
    "tools/channel/run-dsh.ts",
    "tests/checks/channel/profile-guard.test.ts",
    "checks/smoke/cli-exit.e2e.ts",
    "checks/smoke/registry.json"
  ],
  "red": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cli-exit.e2e.ts",
    "exit": 1,
    "output": "pnpm dsh 相对 DSH_DEV_HOME 以 INIT_CWD 为基准（BUG-1265）: 未从 INIT_CWD 相对 home 读到 profile"
  },
  "green": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cli-exit.e2e.ts",
    "exit": 0
  },
  "guard": { "path": "checks/smoke/cli-exit.e2e.ts" }
}
```
