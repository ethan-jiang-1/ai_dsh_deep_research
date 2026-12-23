---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1174：doctor/dsh-home 与 startup/settings resolveDshHome 漂移（未 trim、HOME=""、相对 .dsh）

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 双端对拍（BUG-1088 残差，Node v24.23.0 动态复现）

## 症状
同一 `env = { DSH_HOME: "  ~/my-dsh  ", HOME: "/Users/alice" }` 下 `doctor` 解析到 `<cwd>/  ~/my-dsh  ` 而 `startup` 解析到 `/Users/alice/my-dsh`；`HOME: ""` 时 `startup` 返回相对路径 `".dsh"`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：startup / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-dual-projection；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调对比
边界：startup / ② 行为
```ts
doctorResolveDshHome({ DSH_HOME: "  ~/my-dsh  ", HOME: "/Users/alice" }) // "<cwd>/  ~/my-dsh  "
settingsResolveDshHome({ DSH_HOME: "  ~/my-dsh  ", HOME: "/Users/alice" }) // "/Users/alice/my-dsh"
settingsResolveDshHome({ HOME: "", USERPROFILE: "/Users/fallback" }) // ".dsh"
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/doctor/dsh-home.ts:28-36` 未对 `env.DSH_HOME` trim；`startup/settings.ts:71-75` 默认分支漏 `resolve()`；两处均用 `env.HOME ??` 使空串阻断 fallback。
根因证据：Node v24.23.0 动态复现：`doc` 与 `set` 不一致，`emptyHome=".dsh"`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1088）｜处置：类修 — 合并为单一正本函数

## 修法
令 `startup/settings.ts` 复用 `doctor/dsh-home.ts`（统一 trim `DSH_HOME`、忽略空串 `HOME`、永远返回 `resolve(...)` 绝对路径）。

## 修复判据
两端在空白 `DSH_HOME`、`HOME=""`、`USERPROFILE` 组合下返回完全一致的绝对路径。

## 修复关联
BUG-1088 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/dsh-home.ts",
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1174\"",
    "exit": 1,
    "output": "AssertionError: DSH_HOME mismatch"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1174\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
