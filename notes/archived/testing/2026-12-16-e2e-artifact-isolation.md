# Agent Note: E2E 产物隔离——测试会话/run 沙箱与静态守卫

Status: implemented
Archived: 2026-12-30

## Problem

- 2026-12-16 用户反馈：重新启动开发通道后，GUI 的「未分组」等位置出现大量来自端到端测试的会话/run 内容，真研究与测试残留混在一起。
- 根因是真模型冒烟/探针/角色 fixture 录制器直接把 `runtime/harness-home` 当 DSH_HOME 建会话；`client-hitl.entry` 还把测试会话建进已注册的 `research-workspace` 组；人工 E2E 也可能往 `research-workspace` 写 `drt_*`。`vendor/dsh` 的 `groupByWorkspace` 会把未归属工作区的会话列进「未分组」，所以即使测试工作区不在真实工作区列表里，测试会话仍会出现在同一个 GUI 里。
- [runtime-layout](../process/2026-12-03-runtime-layout-and-cleanup.md) 已有「测试不污染 `harness-home`」的原则，但缺少创建期隔离与机械守卫；`record-role-fixture` 的历史注释甚至要求按会话标题手工清理，而生成式标题会变，清理不可靠。

## Decision

- **创建即隔离（option 2）+ 成功自清（option 1 的安全版）**：会 `session/create` 或写 run bundle 的冒烟/探针/录制器统一经 [`e2e-sandbox.ts`](../../../checks/lib/harness/e2e-sandbox.ts) 在 `runtime/smoke-workspace/e2e-<label>-<pid>-<time>/{home,workspace}` 运行；dev home 只作只读 seed，复制 `.credentials.yaml` 与显式声明的 profile（profile 内 symlink 物化为实体文件，失败现场可被 `runtime-clean` 的 symlink 守卫整棵清除）。
- **失败留现场**：进程 exit 0 自动删除沙箱；非 0、信号、`--keep` 或 `E2E_SANDBOX_KEEP=1` 保留整个 `e2e-*` 目录（会话、workspace、日志、owner.json 在同一处）。整条研究 run 的 E2E 沿用 `runtime/instances/<name>/`（test-only 桶，已有隔离）；测试 run bundle 不进 `research-workspace/`。
- **全量迁移**：`l4-lite`、`team-preflight`、`client-hitl`、`cdp-ask`、`preset`、七个 `probes/behavior` 探针与 `record-role-fixture` 全部改用沙箱。仅两份自带隔离实现的入口留在允许清单：`client-load.entry`（seed / isolated bootHome）与 `snapshot-replay.entry`（`REPLAY_HOME`）。
- **机械守卫**：`tests/checks/test-infra/e2e-sandbox-isolation.test.ts` 扫描 `checks/smoke`、`probes`、`tools/record` 中所有 `session/create` 调用：必须 import 且调用 `createE2ESandbox`，或在允许清单登记理由；允许清单项失配（文件消失、不再建会话、已改用沙箱）也判红。
- **常驻化**：根 [AGENTS.md](../../../AGENTS.md) 硬红线 7 固定该规则（含「用户请求的端到端验证/清理直接执行，不另发批准/权限请求」）；[runtime-layout](../../../docs/contracts/runtime-layout.md)、[testing](../../../docs/testing.md)、dev-loop / run-ops / probe-playbook 与三个开发技能同变更挂链。
- **清理口径**：成功自清；失败现场在 `runtime/smoke-workspace/e2e-*`。要整批清，用唯一入口 `node tools/clean/runtime-clean.ts --older-than 0`（先 dry-run，`--yes` 才删）；历史 dev-home 测试会话组归 `--prune-home`；两者都不触 `research-workspace` 与 `harness-home` 的凭据/正常会话，也不按标题扫删。

## Alternatives considered

- **只做 option 1（测完删除）**：失败时无法保留 bug 现场，进程崩溃/中断也会漏删；不影响测试期间污染 dev home 的根因。否决。
- **只做 option 2（集中前缀/workspace，不隔离 home）**：测试会话仍写进持久 `harness-home`，GUI 仍会显示；前缀只能事后辨认，不能阻止污染。否决。
- **事后按标题/前缀搬移会话或修改 GUI 过滤**：依赖生成式标题（历史上已漏过）、与在飞 GUI 竞态，且把测试卫生变成产品 UI 的长期负担。否决。
- **把全部测试统一到 `DSH_DEV_HOME` 单一持久测试 home**：并发实例互相影响且仍带一份长期测试状态；`run-e2e` 已有每实例自包含沙箱，短活验证用每进程沙箱更干净。否决。

## Consequences

- 测试会话/工作区不再进入 `runtime/harness-home`（`l4-lite` 实测运行后 dev home 组数不变）；成功测试不留 `e2e-*`；失败现场的清理是确定性路径前缀操作，不再靠标题指纹。
- 每个真模型/录制脚本多复制一次其需要的 profile（如 `deep-research`，约 2.8 MB）与凭据；keyless 档可 `credentials: false`。`l4-lite` 与 `preset.e2e` 已实测通过。
- 历史已存在的 dev-home 测试会话不在本变更自动删除范围内（避免误删历史 bug 现场）；由用户显式 `--prune-home` 清理。
- 新增会建会话的测试资产若绕过沙箱，keyless 守卫会红；新增自有隔离实现必须登记允许清单并给出理由。

## Verification

- `node_modules/.bin/vitest run --project checks tests/checks/harness/e2e-sandbox.test.ts tests/checks/test-infra/e2e-sandbox-isolation.test.ts` → 8 tests passed（含 helper 复制/回滚/清理与扫描负控）。
- `source tools/env.sh && node --import tsx/esm checks/smoke/l4-lite.e2e.ts --port 3101` → ALL PASS（真模型；跑完 `runtime/smoke-workspace` 无 `e2e-*`，dev home 会话组数不变）。
- `source tools/env.sh && DSH_SMOKE_REAL=1 node --import tsx/esm checks/smoke/preset.e2e.ts --port 3099`（源码域）与 `--profile deep-research --no-patch --port 3098`（安装域、profile 复制）→ 均 ALL PASS，沙箱成功自清。
- `source tools/env.sh && pnpm typecheck`、`pnpm lint` → 0 错误（迁移面与新增测试）。
- `source tools/env.sh && pnpm test` → 3029 passed；仅剩 2 个与本次无关的既有失败（README 的 tarball 版本仍是 0.4.18，而 pack/manual 已是 0.4.19）；`node checks/verify/verify.ts` 除既有 `dist-tarball` 制品过期外全绿。

## Related

- [runtime-layout 合同](../../../docs/contracts/runtime-layout.md)（隔离与清理正本）
- [验证宪法](../../../docs/testing.md)（§2.4 E2E 雷达宪章）
- [E2E 发现雷达与 DSH 原语下沉 Note](../../archived/testing/2026-11-29-e2e-as-radar-dsh-native-assets.md)
- [e2e-sandbox.ts](../../../checks/lib/harness/e2e-sandbox.ts)
