---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-680：0.2.2 headless loader-smoke 夹具禁用 headless-startup 后未覆盖 sandbox-policy，导致 method-library-tool 与 model-experience 冒烟挂死

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 夹具补齐 0.2.2 sandbox-policy 覆盖行，去向：none — 测试夹具局部适配，审查：agent（2026-12-07）

## 症状

全量测试资产回归时，两条 nightly 级别真 Loader E2E 冒烟同时失败（exit 1）：
- `node checks/smoke/method-library-tool.e2e.mjs`
- `node checks/smoke/model-experience.e2e.mjs`

两条脚本均输出 `warning: 22 entries did not activate`（`sandbox-policy` 等待 `headlessStartup`，连带阻塞 `fs-sandbox` → `fs` → `working-directory` → 全部工具行），随后在 `agentPresets.mount()` 抛出 `RemoteError: agent-preset/invalid`。

## 分诊与授权

- 严重级：P1 — 两条 nightly CI 真 Loader 回归全红，掩盖方法库写工具与全角色首请求 token 膨胀防线
- 表面 / 边界：pack test fixtures（`tests/fixtures/{method-library-tool,model-experience}/cordis.patch.yml`） / ④ 真挂载（Loader）
- DSH 不变量：fail-loud
- 触及面：none — 仅测试夹具补齐上游 0.2.2 组合契约
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 两条命令均 100% 稳定复现（exit 1）
边界：④ 真挂载（`@deepseek-ai/dsh-loader-smoke`）

```sh
node checks/smoke/method-library-tool.e2e.mjs
node checks/smoke/model-experience.e2e.mjs
```

## 根因（已证）

- `vendor/dsh/packages/bundle/headless/cordis.patch.yml:29` 在 `0.2.2` 中使 `sandbox-policy` 行依赖 `inject: [headlessStartup]`；
- 上游文档 `vendor/dsh/packages/bundle/headless/README.md:185` 明确约定：自定义测试组合若禁用 `headless-startup`，必须同步覆盖 `- id: sandbox-policy` 并将 `inject: []` 与 `mode` / `workspaceRoot` 显式配置（对照上游示范 `vendor/dsh/packages/goal/goal/tests/fixtures/domain/goal.patch.yml:33-37`）；
- 本仓 `tests/fixtures/method-library-tool/cordis.patch.yml` 与 `tests/fixtures/model-experience/cordis.patch.yml` 仅禁用了 `headless-startup`，漏掉了 `sandbox-policy` 覆盖行。
- 根因证据：实跑 stderr 明确列出 `sandbox-policy (@deepseek-ai/dsh-sandbox-policy): pending (waiting for service: headlessStartup)` 与 21 条下游级联阻塞项。
- DSH 不变量：不适用（上游文档化的测试组合显式契约）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 横切检查全仓所有引用 `headless-startup` 的测试 overlay，确认无第三处遗漏。

## 修法

在 `tests/fixtures/method-library-tool/cordis.patch.yml` 与 `tests/fixtures/model-experience/cordis.patch.yml` 中按上游 `goal.patch.yml:33-37` 补齐：
```yaml
- id: sandbox-policy
  inject: []
  config:
    mode: !!js process.env.DSH_PERMISSION_MODE ?? 'workspace-write'
    workspaceRoot: !!js process.cwd()
```
并同步核查 `tests/fixtures/method-library-tool/driver.ts` 与 `tests/fixtures/model-experience/driver.ts` 在 0.2.2 下有无其余契约变更（如 `zod`、首请求 token 上限等）。

## 修复判据

1. `node checks/smoke/method-library-tool.e2e.mjs` 退出 0，stderr 为空，`checks >= 10` 全绿；
2. `node checks/smoke/model-experience.e2e.mjs` 退出 0，stderr 为空，全部 5 角色首请求 token 与 `manual.md` 占比通过上限棘轮；
3. 全仓 `git grep "headless-startup" tests/ checks/` 确认所有禁用 `headless-startup` 的夹具均已覆盖 `sandbox-policy`。

## 修复关联

- 落地：两份 headless loader-smoke 夹具按上游 `goal.patch.yml` 补齐 `sandbox-policy`（`inject: []` + `mode` / `workspaceRoot`）；全仓横切核查无第三处遗漏。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "tests/fixtures/method-library-tool/cordis.patch.yml",
    "tests/fixtures/model-experience/cordis.patch.yml",
    "tests/checks/repo/smoke-child-paths.test.mjs"
  ],
  "red": {
    "command": "node checks/smoke/method-library-tool.e2e.mjs",
    "exit": 1,
    "output": "warning: 22 entries did not activate (sandbox-policy pending waiting for service: headlessStartup); RemoteError: agent-preset/invalid"
  },
  "green": {
    "command": "node --test tests/checks/repo/smoke-child-paths.test.mjs && node checks/smoke/method-library-tool.e2e.mjs && node checks/smoke/model-experience.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/smoke-child-paths.test.mjs"
  }
}
```
