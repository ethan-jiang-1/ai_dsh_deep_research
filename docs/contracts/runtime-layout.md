# 运行态目录契约（`runtime/` 布局、写入隔离与清理边界）

> **读法**：本页拥有本仓本地运行态目录 `runtime/` 的布局闭集、写入隔离纪律与清理边界（只写 now）；具体命令行参数与操作入口归 [tools/clean](../../tools/clean/README.md)，Git 入库三问归 [git-boundary.md](./git-boundary.md)，多实例变量与启动锁归 [run-forms.md §7](./run-forms.md#7-独立环境与多实例)。
> 决定理由与历史清理教训 = [runtime 布局与清理 Note](../../notes/implemented/process/2026-12-03-runtime-layout-and-cleanup.md) · [dev 黑匣子与锁诊断 Note](../../notes/implemented/process/2026-12-05-dev-tab-blackbox-and-lock-diagnostics.md) · [E2E 产物隔离与沙箱 Note](../../notes/implemented/testing/2026-12-16-e2e-artifact-isolation.md)。

## 1. 纯运行态边界（零 tracked 文件）

`runtime/` 全目录由 `.gitignore` 整棵忽略，**禁止在 `runtime/` 内放置任何 git 跟踪文件**（不含 `README.md`、`.gitkeep` 或配置模板）。任意环境随时可安全删除整棵 `runtime/` 重建；所有写入脚本负责自行 `mkdir -p` 创建所需目录。

## 2. 顶层四桶契约（闭集）

| 顶层桶 | 生命周期 | 谁写入 | 清理边界 |
|---|---|---|---|
| `runtime/harness-home/` | **持久开发态 `DSH_HOME`**（凭据 `.credentials.yaml`、活跃 `deep-research` profile、主工作区 `research-workspace/` 会话与 `storages/workspace.json`） | `tools/env.sh` 指向后的开发 `dsh` 进程 | 默认永不自动删；仅允许显式 `--prune-home` 清理历史留尸、弃用 profile 与 smoke 污染会话组 |
| `runtime/smoke-workspace/` | **默认通道运行态 + 短寿命验证区**（在飞通道控制面 `web.log` / `channel-meta.json` / `dev-blackbox.jsonl`（含单备 `.1`）/ `run-driver.pid` / `channel-start.lock` / `dev-overlay.yml` / `run-pack/` / `dashboard.html` + 缓存 `npm-cache/` / `pnpm-store/` + 滚动 `run-verdicts/` + 临时沙箱/探针产物） | `run-driver`、`boot-run`、`smoke`、`probe`、`run-silent` | 在飞时锁保护控制面；缓存可用 `--cache` 清；`run-verdicts/` 滚动保留最新 N 份；其余按子树最新 mtime 过期清理 |
| `runtime/instances/` | **独立多实例沙箱**（`<name>/{home,state,workspace,runs}`，全套自包含，与 `harness-home/` 隔离） | `tools/channel/run-e2e.ts` | 整实例按子树最新 mtime 过期清理；存在活锁或活 PID 时跳过 |
| `runtime/scenes/` | **人工/回放五件套场景包**（每包目录仅含 `page.png` / `page.html` / `body.txt` / `console.txt` / `meta.json`；token 脱敏；读取判据 = `checks/lib/analyze/scene-pack.ts`） | `probes/analyze/scene-capture.ts`、`probes/analyze/session-replay.ts` | 不自动 GC，人工分拣清理；有长期回归价值者迁入 `snapshots/` |

除上述四桶外，仅允许用于临时实验的已登记前缀目录（`tmp-*`、`probe-*`、`explore-*`、`spike-*`、`field-sim*`、`research-tmp`、`ab-prompts`、`gate-out`、`audit`、`repair-backup`）；任何脚本（`checks/`、`tools/`、`probes/`）不得在代码里发明未登记的 `runtime/<name>` 路径，由 [runtime-layout.test.ts](../../tests/checks/shared/runtime-layout.test.ts) AST 守卫与 `checks/lib/channel/runtime-clean-core.ts` 统一把守。

## 3. 四条写入与隔离纪律

1. **闭集写入**：源码内所有指向 `runtime/` 的路径必须落在已登记桶或实验前缀内；禁止在 `runtime/` 根下长期留置散文件，禁止在 `runtime/scenes/` 根下平铺裸图或非五件套散件。
2. **禁止在 `harness-home/` 原地留尸**：既然 `runtime/` 本身就是可再生/可丢弃运行态，清理时要么确认无用后直接删除，要么将确有证据价值的样本迁出至 `snapshots/` 或 `_backlog/`；禁止在 `harness-home/` 内以改名方式保留 `_archive-*`、`_removed-*`、`_quarantine-*` 或 `*.bak*`。
3. **测试会话与 E2E run 不进持久状态**：会 `session/create` 或写 run bundle 的冒烟/探针/录制器经 [`e2e-sandbox.ts`](../../checks/lib/harness/e2e-sandbox.ts) 在 `runtime/smoke-workspace/e2e-<label>-<pid>-<time>/{home,workspace}` 跑（dev home 只读复制凭据与所需 profile；成功退出自动删，失败/`--keep`/`E2E_SANDBOX_KEEP=1` 留现场）；整条研究 run 的 E2E 用 `runtime/instances/<name>/`（仅只读复制凭据）。测试会话不得写进 `harness-home/sessions/`（会以「未分组」出现在 GUI），测试 run bundle 不得写进 `research-workspace/`；新增会建会话的脚本由 [e2e-sandbox-isolation.test.ts](../../tests/checks/test-infra/e2e-sandbox-isolation.test.ts) 把守（走沙箱或登记允许清单）。
4. **活通道先判后清**：任何批量清理动作前，先核验 `channel-start.lock` 与 `run-driver.pid`；通道或实例在飞时，保护对应控制面与最新投影。

## 4. 四档清理与触发条件

触发阈值：`du -sh runtime` > 500MB，或 `runtime/smoke-workspace/` 下条目 > 20，或磁盘压力持续（同步登记于 [`_backlog/triggers.md`](../../_backlog/triggers.md)）。固定按四档从低风险到高风险执行，全部经唯一入口 `tools/clean/runtime-clean.ts`（默认 dry-run，`--yes` 才删）：

1. **只读体检**：`node tools/clean/runtime-clean.ts --audit` 查看四桶体积、未知顶层、`harness-home` 留尸/弃用 profile/smoke 污染会话与 `scenes/` 裸件。
2. **日常瘦身（缓存 + 滚动 + 过期项）**：`node tools/clean/runtime-clean.ts --cache`（dry-run）→ `--yes`（清 `npm-cache`/`pnpm-store`、`run-verdicts/` 超限旧件与超过保留期 14 天的子项及 idle 实例，自动跳过在飞锁与顶层 symlink）。
3. **home 专项减负**：`node tools/clean/runtime-clean.ts --prune-home`（dry-run）→ `--yes`（清理 `harness-home/` 内留尸目录、旧 backup、弃用 profile（保留 `deep-research`）与 `smoke-workspace` 污染会话组，不动凭据与主工作区会话）。
4. **场景证据分拣**：`node probes/analyze/scene-capture.ts --list` 复核 `runtime/scenes/`，清理已完成任务的一次性调试抓拍。

**E2E 产物专项**：成功退出的沙箱自清；保留现场都在 `runtime/smoke-workspace/e2e-*`。要整批清：`node tools/clean/runtime-clean.ts --older-than 0`（先 dry-run 看 REMOVE 清单，`--yes` 才删；测试 run 实例一并清，活通道保护仍生效）；历史 dev-home 测试会话组归 `--prune-home`（同样先 dry-run；活通道在飞时这类候选受保护，先停通道）。两者都不触 `research-workspace` 与 `harness-home` 的凭据/正常会话；不要按会话标题手工扫删——先修创建路径，再用清理工具收尾。
