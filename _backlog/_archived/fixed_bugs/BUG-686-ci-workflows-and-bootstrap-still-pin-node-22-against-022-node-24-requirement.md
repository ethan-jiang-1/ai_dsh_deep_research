---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-686：CI 工作流、bootstrap.sh 与文档台账仍钉 Node 22，违背 0.2.2 的 Node >=24.9.0 强制要求

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 全部 5 份 CI 工作流/bootstrap.sh/doctor 与台账对齐 Node >=24.9.0，去向：none — 打包与 CI 版本对齐，审查：agent（2026-12-07）

## 症状

升级至 DSH `0.2.2-rc.5` 后，根 `package.json` 与 `packages/deep-research-pack/package.json` 已按上游升级指南（`vendor/dsh/docs/upgrade-guide/v0.2.1-rc.2/node-24/guide.zh.md`）要求 `engines.node: ">=24.9.0"`，但全仓多处执行面仍钉死在 Node 22：
1. 全部 5 份 GitHub Actions 工作流（8 个 job：`ci.yml` ×2、`client-ui.yml`、`model-smoke.yml`、`nightly.yml` ×3、`release-anchor.yml`）仍写 `node-version: 22`；
2. `tools/build/bootstrap.sh:32-35` 仍按 `^22.19.0 || >=24.0.0` 放行 Node 22.19+ 与 24.0–24.8；
3. `checks/smoke/client-load-seed.support.mjs:97`、`tools/channel/demo-showcase.mjs:61` 与 `docs/reference/alignment-ledger.json:697` 仍残留旧 `^22.19 || >=24` 说法；
4. `packages/deep-research-pack/scripts/doctor.mjs` 仅校验 `engines.dsh`，未同步检查运行态 `process.versions.node` 是否满足 `engines.node`（`>=24.9.0`）。

## 分诊与授权

- 严重级：P1 — 推送至 CI 时 8 个 GitHub Actions job 将因 Node 22 与 `engines.node >=24.9.0` 冲突而全线失败，且 `bootstrap.sh` / `doctor.mjs` 会放行不满足 `>=24.9.0` 的本地环境
- 表面 / 边界：CI / bootstrap / doctor packaging（`.github/workflows/*.yml`、`tools/build/bootstrap.sh`、`packages/deep-research-pack/scripts/doctor.mjs`） / ② 行为（单测 + `doctor.e2e`）
- DSH 不变量：fail-loud
- 触及面：none — 对齐已定 `engines.node: ">=24.9.0"` 与上游 `node-24` 升级指南
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 静态扫描与版本判定直接复现
边界：② 行为（工作流配置与 Node 版本判据）

```sh
node -e '
const fs = require("node:fs");
const yml = fs.readFileSync(".github/workflows/ci.yml", "utf8");
if (/node-version:\s*22\b/.test(yml)) { console.error("ci.yml still pins node-version: 22"); process.exit(1); }
'
```

## 根因（已证）

- `vendor/dsh/apps/cli/package.json:188` 与 `vendor/dsh/docs/upgrade-guide/v0.2.1-rc.2/node-24/guide.zh.md` 要求 `>=24.9.0` 且明确要求「更新开发环境、容器和 CI 任务中固定的 Node 版本」；
- 0.2.2 迁移时更新了 `package.json`、`CONTRIBUTING.md`、`README*` 与 `product-manual.md`，但漏改 `.github/workflows/*.yml`、`tools/build/bootstrap.sh`、两处错误文案与 `alignment-ledger.json`；且缺乏校验「工作流 `node-version` 与 `package.json` `engines.node` 主版本一致」的机械守卫。
- DSH 不变量：违反 fail-loud（`bootstrap.sh` 与 `doctor.mjs` 会对 Node 22 或 24.0–24.8 静默放行）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `tests/checks/test-infra/ci-jobs.test.mjs` 新增机械守卫：所有 `.github/workflows/*.yml` 的 `node-version` 必须满足根 `package.json` `engines.node` 主版本下限，防止未来升级 Node 再次遗漏 CI。

## 修法

1. 将 `.github/workflows/{ci,client-ui,model-smoke,nightly,release-anchor}.yml` 全部 8 处 `node-version: 22` 升级为 `node-version: 24`；
2. 将 `tools/build/bootstrap.sh:32-35` 判据更新为 `m > 24 || (m === 24 && n >= 9)`（提示 `>=24.9.0`）；
3. 更新 `checks/smoke/client-load-seed.support.mjs:97`、`tools/channel/demo-showcase.mjs:61` 与 `docs/reference/alignment-ledger.json:697` 消除旧 `^22.19` 残留；
4. 在 `packages/deep-research-pack/scripts/doctor.mjs`（及纯核 `doctor-core.mjs` 若适用）增加只读 `engines.node` 校验（对齐 `package.json` `engines.node`），并在 `tests/checks/test-infra/ci-jobs.test.mjs` 与 `tests/pack/scripts/doctor-core.spec.mjs` 补齐永久守卫。

## 修复判据

1. 全仓 5 份 `.github/workflows/*.yml` 不含 `node-version: 22`，且新守卫测试在注入 `node-version: 22` 时报红、改为 `24` 后转绿；
2. `tools/build/bootstrap.sh` 拒绝 `22.19.0` 与 `24.8.0`，放行 `>=24.9.0`；
3. `doctor.mjs` / `doctor-core` 校验 `engines.node`（`24.8.0` 红、`24.9.0+` 绿），`doctor.e2e.mjs`、`pnpm verify`、`pnpm test` 全绿。

## 修复关联

- 落地：升级 5 份 `.github/workflows/*.yml`（8 job）至 `node-version: 24`、更新 `tools/build/bootstrap.sh` 判据至 `>=24.9.0`、清理 3 处旧 `^22.19` 文案/台账，并在 `profile-read.mjs` / `doctor.mjs` 接入 `engines.node` 校验与 `ci-jobs.test.mjs` / `doctor-core.spec.mjs` 永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    ".github/workflows/ci.yml",
    ".github/workflows/client-ui.yml",
    ".github/workflows/model-smoke.yml",
    ".github/workflows/nightly.yml",
    ".github/workflows/release-anchor.yml",
    "tools/build/bootstrap.sh",
    "checks/smoke/client-load-seed.support.mjs",
    "tools/channel/demo-showcase.mjs",
    "docs/reference/alignment-ledger.json",
    "packages/deep-research-pack/scripts/lib/profile-read.mjs",
    "packages/deep-research-pack/scripts/doctor.mjs",
    "tests/checks/test-infra/ci-jobs.test.mjs",
    "tests/pack/scripts/doctor-core.spec.mjs"
  ],
  "red": {
    "command": "node --test tests/checks/test-infra/ci-jobs.test.mjs",
    "exit": 1,
    "output": "AssertionError: ci.yml 存在过时 node-version: 22（< engines.node 主版本 24）"
  },
  "green": {
    "command": "node --test tests/checks/test-infra/ci-jobs.test.mjs tests/pack/scripts/doctor-core.spec.mjs && node checks/smoke/doctor.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/test-infra/ci-jobs.test.mjs"
  }
}
```
