# Agent Note: 根目录顶层白名单与 untracked scratch（root-layout 门禁）

Status: implemented

## Problem

根目录结构已经成熟，但此前没有任何机械约束：新增一个根目录或根文件只需 `mkdir` + `git add`，
之后所有扫描面（md-links、docs 地图、tests 落点、`secrets-untracked` 的排除带、只读树的阅读顺序）
都会把它当成既有事实。一个人（或 agent）如果不熟悉目录结构，最省力的做法就是"在根上新开一个
目录放东西"——而根目录是进入仓库的第一眼坐标系，一次偶然的扩张会被后续所有工作继承。

用户 2026-12-09 指令：结构已成熟（扣除不进 GIT 的部分），要一个 Gate 一类的约束，免得今后被不
清楚目录结构的人在根部生产莫名其妙的目录；今后凡是会进 GIT 的根目录，必须先与人商量。

## Decision

根目录的 **tracked 顶层条目 = 冻结面**，由三件互相咬合的事实把守：

- **登记簿** = [`checks/root-layout.json`](../../../checks/root-layout.json)：唯一白名单。每条登记
  `path` / `kind`（dir | file）/ `role`（一句话职责）/ `approved`（人类同意日期）/ `note`（用反引号
  点名该路径的 implemented 决策 Note）。冻结基线共享顶层 `freeze`（2026-12-09）与 `note`（本篇）作缺省。
- **判据** = 门禁 `root-layout`（`checks/verify/gates/f-repo.ts` + 纯判据
  [`checks/lib/repo/root-layout.ts`](../../../checks/lib/repo/root-layout.ts)）：`git ls-files` 派生的
  顶层集合与登记簿双向对账，tracked 面与登记簿 / Note 都读**索引**（同一个待提交快照；路径限定提交
  与 `GIT_INDEX_FILE` 下不会一半读盘一半读索引）。未登记即红；幽灵条目（登记了但 tracked 面没有）即红；
  `kind` 与盘上形态不一致即红；`approved` 非法或早于 `freeze` 即红；`note` 不在 `notes/implemented/`、
  含 `..` 穿越、不存在、或没有反引号形态的路径 token 即红；`git ls-files --others --exclude-standard
  --directory` 查到的未跟踪且未忽略根顶层条目（空目录也算）同样红。防空语料：顶层条目或登记条数骤减也红。
- **合同** = [`docs/contracts/git-boundary.md` §根目录准入](../../../docs/contracts/git-boundary.md)：
  写明范围、流程与"只判机械结构、不判该不该有"的边界；根 `AGENTS.md` 有一条常驻硬红线指向它。

**范围 = tracked 面 + worktree 的 untracked 非忽略根顶层**。`runtime/`、`research-workspace/`、
`node_modules/`、`.pnpm-store/` 等 gitignored 根目录不登记、不受约束——它们本就不进 git。
`$OUT/`、`$SCRATCH/` 这类未忽略的 scratch 根目录即使未 `git add` 也被门禁拒收，应移到 `runtime/`
或 `$TMPDIR`。
**新增根条目的流程**：① 先与人类商量，说明为什么必须在根目录（而不是既有子树里）；② 同意后写一篇
`notes/implemented/` 决策 Note，正文用反引号点名该路径（形如 `` `website/` ``）；③ 在登记簿 `entries` 加
一条（`approved` = 同意日期，`note` = 该 Note）；④ 与目录/文件同变更 `git add`（门禁只判暂存面）。
删除或改名同理——先删/改登记，再动盘。

## 冻结基线（2026-12-09，人类确认结构已成熟）

| 路径 | 形态 | 职责 |
|---|---|---|
| `.agents/` | dir | 仓级开发技能 |
| `.github/` | dir | CI 工作流 |
| `_backlog/` | dir | 问题澄清与证据池 |
| `_dist/` | dir | 发布面 tracked 生成物 |
| `checks/` | dir | judge 面（门禁 / 冒烟 / run 门 / 发布裁决 / 支撑库） |
| `docs/` | dir | 现行架构与合同 |
| `notes/` | dir | 决策记忆 |
| `packages/` | dir | 唯一自写包 deep-research-pack |
| `probes/` | dir | show 面（探针与只读投影） |
| `snapshots/` | dir | 场景证据层 |
| `tests/` | dir | oracle 面（keyless 回归与 fixtures） |
| `tools/` | dir | operate 面（运行 / 构建 / 录制 / 发布 / 清理 / 钩子） |
| `vendor/` | dir | pinned 只读 submodule（机制唯一权威） |
| `AGENTS.md` | file | 每轮常驻指令 |
| `CONTRIBUTING.md` | file | 贡献指南与研发宪章 |
| `README.md` | file | 人类门面 |
| `SECURITY.md` | file | 安全披露 |
| `LICENSE` | file | 许可 |
| `package.json` | file | 根清单与脚本 |
| `pnpm-lock.yaml` | file | 依赖锁 |
| `pnpm-workspace.yaml` | file | workspace 口径 |
| `tsconfig.json` / `tsconfig.scripts.json` / `tsconfig.tests.json` / `tsconfig.tests.client.json` / `tsconfig.tsx.json` | file | 各面类型工程 |
| `vitest.config.ts` | file | 测试车道配置 |
| `.editorconfig` / `.gitattributes` / `.gitignore` / `.gitmodules` / `.git-blame-ignore-revs` | file | 仓级约定与入库边界 |
| `.jscpd.json` / `.npmrc` / `.oxlintrc.json` / `.oxlintrc.staged.json` / `.rgignore` | file | 工具与搜索面配置 |

## Alternatives considered

**只写散文（AGENTS.md 条款）**：零成本，但没有任何会红的判据；不熟悉结构的人照做不算违规，
守规矩的人本来就不会犯。输——用户要的是 Gate，不是一句劝告。

**在门禁里硬编码目录清单**：同样能红，但每次结构决定都要改代码，且批准证据（日期 / Note /
职责）无处安放；二审时只能从 git diff 猜"这是不是商量过的"。输给可读的登记簿。

**允许任意新增 + 靠 code review 兜底**：CR 确实能看到 diff，但本仓是单人 + agent 的文件工作流，
没有强制评审环节；"先提交再说"正是要防的路径。输。

**只拦目录、不拦根文件**：根文件同样会变成既有事实（`NOTES.md`、临时脚本、第二种 tsconfig），
且成本几乎相同。输——白名单按"会进 git 的顶层条目"定义，不按形态挑。

**用 `.gitignore` 反向登记（只禁止已知坏名字）**：黑名单永远落后于新发明的目录名，且它管的是
untracked，不是入库。输。

## Consequences

- **所得**：静默新增根条目在 `pnpm verify` / pre-commit 与 `gates.e2e` 上都会红；白名单让"根上有什么、
  为什么在"可一眼复核；删除 / 改名留下的幽灵条目不会装成"已批准"。
- **代价**：新增根条目多一步商量 + Note + 登记——这是刻意的摩擦，只为罕见的结构决定付费。
- **不证明什么**：门禁不证"这个目录该不该有"，也不证"同意真的发生过"（Note 可以写假话，`freeze` 也是
  自声明）。它证的是**没有静默新增**：任何扩张都必须留下可复核的登记与决策记录，剩下的人类裁决仍在
  人手里。
- **维护义务**：目录被清空或改名时，同变更删登记；`freeze` 之前的批准日期会让门禁红（基线之前不存在
  待登记的根条目），不要为了绕过它而改 `freeze`。基线表是历史证据节，删除/改名条目时不必追改本表
  （登记簿才是现行清单）。
- **重估条件**：若根目录扩张变频繁、或登记簿维护成为负担，重议是否把准入下沉到各子树（根只留稳定锚点）。

## Testing

- 注入案例（`checks/smoke/gates.e2e.ts --gate=root-layout`）：未登记根目录、未登记根文件、untracked
  scratch 根目录、幽灵条目、Note 未点名路径、kind 形态不一致；正向控制 = "新增根文件 + 同变更登记 +
  点名 Note" 必须 PASS。
- 纯判据负控 = `tests/checks/repo/root-layout.test.ts`（合法输入、每类边界形态、`..` 穿越、防空语料）。
- 收尾按 L0：`pnpm verify` + `pnpm test`；pre-commit 路由把本条门禁列入常驻安全门（`ALWAYS_VERIFY_GATES`），
  因为新增根条目可能出现在任意路径上，无法按前缀路由；改登记簿 / 判据会同路由本条单测。
