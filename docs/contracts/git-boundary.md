# Git 入库边界与跨环境纪律

> **读法**：本页拥有“什么内容该进 git、什么不该进、跨环境怎么不互相污染”的三问判据；新增文件、调整 `.gitignore` 或标记 tracked 生成物前先按本页分类。
> 决定理由与输掉的方案 = [git-boundary-policy Note](../../notes/implemented/process/2026-10-25-git-boundary-policy.md)。

## 一个前提：用户装的东西 ≠ 贡献者 clone 的东西

- **用户**安装的是 `packages/deep-research-pack` 的 tarball / npm 包；包内边界由
  `package.json` 的 `files` 白名单决定，`tests/`、`docs/`、`notes/`、`_backlog/`、`runtime/`
  都不随包。
- **贡献者** clone 的是整个开发仓库；`vendor/dsh` 是 pinned submodule，`runtime/` 是本地运行态，
  `research-workspace/` 是开发通道的运行场实例（**整树不入库的本地占位**——run 通道前置补登/按需自建）；
  产品工作区 = 任意目录（首屏选择/`DEEP_RESEARCH_WORKSPACE`）。
- 因此“用户不装垃圾”靠 pack `files` + 发布冒烟；“仓库不反复打扫”靠 `.gitignore` +
  入库判据 + 门禁。两者不是同一件事。

## 三问判据

对每个候选文件问三句，按顺序命中即停：

1. **它是不是源、合同、确定性内容，或门禁消费的证据？**
   是 → 进 git（源码、配置、presets/skills、模板、文档、决策 Note、测试、fixtures、快照证据）。
2. **它能不能只由 tracked 源 + lockfile + 生成器确定性重建？**
   是 → 不进 git（构建产物、依赖、缓存、tarball、日志、运行态）。
3. **它是不是只对某台机器、某个人、某次 run 为真？**
   是 → 不进 git（凭据、home、会话、run bundle、用户数据、本机路径/编辑器配置）。

**tracked 生成物**是唯一需要额外条件的类别：必须同时有生成器、新鲜度门禁、以及“为什么必须在
树内”的理由。现有例子 = `_dist/安装手册.md`（`dist-manual-version`）、`tools/record/research.overlay.yml`
（`overlay-fresh`）。没有门禁的生成物不进 git。

## 必须进 git

- 源码、构建配置、`pnpm-lock.yaml`、`package.json`、`.gitattributes`、`.editorconfig`
- `packages/deep-research-pack/` 的 presets、skills、`content/`、`cordis.patch.yml`、doctor
- `docs/`、`notes/`、`_backlog/`、`.agents/skills/`、`AGENTS.md`、README/CONTRIBUTING/SECURITY
- `checks/` 门禁、冒烟、生成器；`probes/` 探针；`tests/` keyless 回归与 fixtures
- `snapshots/` 中被回放/审计消费的场景证据（录制流、声明、期望文件）
- `LICENSE`、CI workflow、发布边界需要的 tracked 手册

## 绝不进 git

- 凭据：`.credentials.yaml`、`.env*`（`.env.example` 除外）、`.envrc`、`*.pem`、`*.key`
- 运行态：`runtime/` 全目录整棵忽略（零 tracked 文件；四桶布局、写入隔离与清理边界见 [runtime-layout.md](./runtime-layout.md)）
- 研究工作区整树（dev 实例 = `research-workspace/`；2026-12-05 起连 `drafts/` 过程稿也不 track——
  理由与输掉的方案 = [workspace-placeholder Note](../../notes/implemented/process/2026-12-05-workspace-placeholder.md)）：
  `<workspace>/drt_*`、`archive/`、`_abandoned/`、`method-library.md`、`drafts/`
  （用户数据/本机真值，无版本史；pack 侧只有格式正本；旧「开发证据」草稿仍在 git 历史可考）
- 依赖/构建：`node_modules/`、`.pnpm-store/`、`packages/deep-research-pack/lib/`、`*.tgz`（pnpm 11 配置统一住 `pnpm-workspace.yaml`，不保留根 `.npmrc`；详见 [研发流程尾部治理 Note](../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)）
- 临时/缓存/日志：`*.log`、`*.tmp`、`.tmp*/`、`_tmp/`、`_cache/`、`coverage/`
- OS/编辑器/本机：`.DS_Store`、`Thumbs.db`、`Desktop.ini`、`.idea/`、`.vscode/`、`.cursor/`、`*.local`、`*.swp`（且本仓不用 Claude Code，禁建 `.claude/` 或 `CLAUDE.md`）
- 本机参考仓与绝对路径：`/Users/<name>/...`、`/home/<name>/...`、`C:\Users\<name>\...`
  （`notes/`、`_backlog/`、`snapshots/`、`tests/fixtures/` 中的历史证据已冻结，见下）

## 跨环境：不假定别人和你一样

- **路径**：仓库内只用相对路径；脚本用 `ROOT` / `import.meta.url` 定位，不写 home、用户名、
  OS 盘符。需要展示路径时用环境变量或 `<workspace>` 占位。
- **DSH home / 凭据**：`DSH_HOME` 默认由 `tools/env.sh` 指向 `runtime/harness-home`；多实例的
  隔离根/profile/端口/state 变量与默认值 = [contracts/run-forms.md §4](./run-forms.md)（单一 owner）。
  凭据由使用者自己提供，不入库。不要假定 `~/.dsh`、全局 `dsh` 或某个已安装 profile 在场。
- **运行时**：Node 区间与 pnpm 版本由 `package.json` 钉住；LF 由 `.gitattributes` 强制；
  macOS/Linux 差异走运行时判断（如 `process.platform`），不提交平台二进制或 `.cmd` 脚本。
- **夹具/录制**：新录制/新 fixture 不得嵌入本机绝对路径、端口、时间戳或机器名；需要确定性时
  显式归一化或在测试里注入日期（例：node-gate 的契约日注入）。历史 JSONL 中的旧路径保留为
  证据，不再扩写。
- **生成配置**：`research.overlay.yml` 等由生成器产出；贡献者不手改生成物，
  改源后跑生成器与新鲜度门禁。
- **干净 clone 是底线**：`git worktree`/fresh clone + `pnpm install --frozen-lockfile` +
  `source tools/env.sh` + `mkdir -p research-workspace` + `bash tools/build/vendor-build.sh` +
  `pnpm verify && pnpm test` 必须绿。只在作者机器上绿不算绿。
- **移交不是复制工作树**：源码移交 = `node tools/release/export-handoff.ts`（只含 tracked 源，不含运行态/凭据/run 数据/依赖；包内 HANDOFF.md 给接收命令，tar 路径用 cacheinfo 写 gitlink，未 push 也成立）；插件移交 = `export-dist.ts` 的 tarball；run bundle 单独按研究数据移交。`tools/` 只住源码驱动，门禁 `dev-runtime-clean` 直接看盘。

## 新文件怎么判

1. 先看路径：命中 `.gitignore` 的已知运行区 → 默认不进；要进必须写理由。
2. 再看来源：源/合同/content → 进；生成物 → 找生成器与门禁；机器态 → 不进。
3. 最后看环境：内容里出现本机路径、用户名、OS 专属命令 → 改写成环境无关形式；
   改不了就说明它只属于运行区。
4. 仍拿不准 → 按“不进 git + 在文档/脚本里给出重建方式”处理；不要“先提交再说”。

## 根目录准入（顶层白名单 + untracked scratch 面）

根目录是仓库结构的第一眼坐标系：一个未经商量的根目录或根文件，会被后续的扫描、索引与归档当成
既有事实。因此**根目录顶层条目 = 冻结面**。判据 = 门禁 `root-layout`，登记簿 =
[`checks/root-layout.json`](../../checks/root-layout.json)，决定理由 =
[root-layout Gate Note](../../notes/implemented/process/2026-12-09-root-layout-gate.md)。

- **范围**：`git ls-files` 派生的全部 tracked 顶层条目（目录与根文件；权威清单 = 登记簿，人类可读的
  结构导览见 [AGENTS 布局表](../../AGENTS.md)）。gitignored 运行区根目录（`runtime/`、`research-workspace/`、
  `node_modules/` 等）不进登记簿、不受此约束——它们本就不进 git。worktree 中未 tracked 且未被
  gitignore 的根顶层条目同样不得出现（`$OUT/`、`$SCRATCH/` 等 scratch 请移到 `runtime/` 或
  `$TMPDIR`；确需根条目走下方流程）。
- **新增 / 改名 / 删除的流程**：① 先与人类商量，说明为什么必须在根目录而不是既有子树里；② 同意后
  写一篇 `notes/implemented/` 决策 Note，正文用反引号点名该路径（形如 `` `website/` ``）；③ 在登记簿
  `entries` 加一条（`path`、`kind` = dir | file、`role`、`approved` = 同意日期、`note` = 该 Note）；
  ④ 与目录 / 文件同变更落盘（门禁只判**暂存面**：登记簿、Note 与条目必须一起 `git add`）。
- **判据**：未登记即红；幽灵条目（登记了但 tracked 面没有）即红；`kind` 与盘上形态不一致即红；
  `approved` 不是合法日历日或早于 `freeze` 即红；`note` 不在 `notes/implemented/`、不存在、或没有
  反引号形态的路径 token 即红；`git ls-files --others --exclude-standard --directory` 的非忽略
  untracked 根顶层条目（空目录也算）即红。顶层条目或登记条数骤减同样红（防空语料）。
- **边界**：门禁只证"登记与批准证据在场"，不证"这个条目该不该进根目录"，也不证"人类确实点了头"；
  语义裁决仍在人手里。

## 执行面

- [`.gitignore`](../../.gitignore) 两段式：位置性运行区（中部）与绝不进库置底段（末尾）。
- `secrets-untracked`：tracked 清单零凭据/依赖/日志/临时目录/构建中间产物/研究工作区项
  （`research-workspace/` 整树占位不入库——2026-12-05 决定，理由 =
  [workspace-placeholder Note](../../notes/implemented/process/2026-12-05-workspace-placeholder.md)）。
- `root-layout`：tracked 顶层条目逐条登记于 [`checks/root-layout.json`](../../checks/root-layout.json)，
  未登记 / 幽灵 / `kind` 漂移 / 批准证据缺失均红；worktree 的 untracked 非忽略根顶层条目同样红
  （gitignored 运行区不登记）。
- `host-paths`：live 文档/源码/随包内容零绝对 home 路径（历史 `notes/`、`_backlog/`、
  `snapshots/`、`tests/fixtures/` 豁免）。
- `overlay-fresh` / `dist-manual-version`：tracked 生成物不漂移。
- 干净 clone / CI：`pnpm verify` + `pnpm test` keyless；平台差异走运行时判断，不写死环境。
- 例外：确实必须 tracked 的本机/生成内容 → 同 diff 写 Note，说明消费者、生成器、门禁与
  跨环境替代方案；没有这些就不进。
