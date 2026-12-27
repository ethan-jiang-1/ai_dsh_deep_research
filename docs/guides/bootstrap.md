# 首次启动（Fresh-Clone Bootstrap）

> 层：指南（tutorial）。回答「刚 clone 完本仓，按什么顺序把 L0 回归、vendor 产物、开发通道与提交钩子全部跑通」。
> 日常开发闭环与按改动面选测试见 [dev-loop.md](./dev-loop.md)；启动研究 run 与排障见 [run-ops.md](./run-ops.md)；Node 基线决策见 [nvmrc Note](../../notes/implemented/process/2026-12-13-nvmrc-and-bootstrap-node-floor.md) · [NODE_COMPILE_CACHE Note](../../notes/implemented/process/2026-12-27-node-compile-cache-adoption.md)。

## 1. 环境接管与最小 keyless 预检（无需 vendor 构建）

```sh
git clone --recurse-submodules <repo-url>
# 若克隆时漏了子模块：
git submodule update --init vendor/dsh

nvm use                    # 按根 .nvmrc 切到 Node（package.json engines.node = ^24.22.3 || >=26.13.1）
pnpm install
source tools/env.sh
mkdir -p research-workspace  # replay 场景声明的仓内相对工作区；整树 gitignored
pnpm verify
```

- `nvm use` 按根目录 [`.nvmrc`](../../.nvmrc) 对齐 `engines.node`（`^24.22.3 || >=26.13.1`；缺席或版本过低时 `bootstrap.sh` 与 `doctor` 会直接拦截）。
- 版本下限的人类副本、bootstrap 判定与发布手册同源由 `prereq-sync` 门禁把守；决定与反证见 [接手体检 GAP 收口 Note](../../notes/implemented/process/2026-12-16-handover-prereq-sync-doctor-scope.md)。

- `pnpm install` 以 `link:vendor/dsh/...` 解析工作区依赖（受 `vendor-links` 门禁校验）。
- `source tools/env.sh` 幂等完成四件事：① 将 `DSH_HOME` 指向 `runtime/harness-home`（数据面隔离，不动日用 `~/.dsh`）；② 拦截裸 `dsh` 指向本仓 `vendor/dsh` 源码（代码面隔离）；③ 激活 `tools/hooks/pre-commit` / `pre-push`（`hooks-active` 门禁校验）；④ 在 `NODE_COMPILE_CACHE` 未设置时将其默认指向 `${XDG_CACHE_HOME:-$HOME/.cache}/node-compile-cache`（保留既有覆写与 CI `runner.temp` 注入，不执行 `mkdir`，`NODE_DISABLE_COMPILE_CACHE=1` 可关闭；direnv 用户可选在本地保留未跟踪 `.envrc`）。
- `research-workspace/` 是 gitignored 的本地工作区占位；`snapshots/replay/research-face` 的 `workspace` 声明会校验它在仓内存在，因此 clean clone 跑 L0 前必须建空目录（CI 由 `setup-vendor` 的 `prepare-replay-workspace` 建同一目录；运行通道仍按需补登真实会话/工作区）。
- `pnpm test` 的 spec/checks 面会解析 pack 的 vendor peer 包与原生 addon，需要 §2 的 vendor 构建产物；`pnpm verify` 不依赖它。CI 的 `setup-vendor` 也先恢复/构建 vendor 再跑 test。
- **一键预检**：`bash tools/build/bootstrap.sh --check` 检查 Node/pnpm/git、submodule、依赖、vendor 与本包构建产物、`node-addon-require-builtin` 原生插件、env 与凭据状态；不带 `--check` 时幂等补齐缺件。注意 `bootstrap.sh --check` 检查的是**源码开发态就绪度**（profile 由 `run-driver.ts up` 首次装配），而 `dsh-deep-research-doctor` 检查的是**已装配 profile** 的完整性（源码态验证可运行 `node packages/deep-research-pack/scripts/doctor.mjs --home runtime/harness-home --install-anchor vendor/dsh`）。

## 2. 构建 vendor 与插件包产物（L0 回归 / L1 / L2 / `pnpm typecheck` / `pnpm dsh` / run 通道前置）

DSH 0.1.7+ 启动与双半类型检查依赖 vendor 构建产物（逐包 `lib/types`、`lib/typert.<face>.js`、`lib/client.js` 与前端壳），浏览器与打包冒烟另依赖本包 `packages/deep-research-pack/lib/`。fresh clone 首次跑 L0 回归（`pnpm test`）、L1/L2/typecheck/run 通道，或每次换 `vendor/dsh` pin 后，执行：

```sh
bash tools/build/vendor-build.sh          # 首次构建 vendor（换 pin 后加 --clean 清旧产物）
pnpm build                                # 构建 packages/deep-research-pack/lib/ 与 mcp/lib/（host + client + types + mcp）
pnpm test                                 # L0 回归（spec + checks + vendor + mcp）；先有上一行的构建产物
pnpm typecheck && pnpm lint               # 验证全仓严格 TS 类型与极速档 oxlint
```

构建细节与换 pin 全流程由 [bumping-vendor-pin 技能](../../.agents/skills/bumping-vendor-pin/SKILL.md) 拥有。

**四底线可跑性预检**：`node checks/lib/harness/baseline-preflight.ts` 只读判定 ② 真挂载 / ③ 真浏览器 / ④ 干净室安装的前置，逐条给「缺什么 + 用哪条命令补」（`bash tools/build/bootstrap.sh --check` 的 ④d 段同源）。缺 Chromium 只拦 ③，按 remedy 装即可；预检绿只代表「能开始跑」，证据绿仍由各入口 `exit 0` 说话（未跑 ≠ 通过，判据 = [testing.md §1](../testing.md)）。

## 3. 配置模型凭据与启动研究通道（按需）

L0 / L1（`preset.e2e`）/ L2（`release.entry`、`lifecycle.entry`、`product-boot.entry`）均无需模型凭据；L2 浏览器档（`client-load`/`product-boot`）另需 Chromium：首次 `pnpm run browser:install`（与 harness 同源的 Playwright CLI；或 `PLAYWRIGHT_BROWSERS_PATH` 指向已有缓存），缺浏览器 exit 2、不是通过；L4-lite 与真实研究 run 需要 `DEEPSEEK_API_KEY`（与 web 搜索共用同一把钥匙，见 [architecture.md §4](../architecture.md)）：

1. 在 `runtime/harness-home/.credentials.yaml` 配置 `DEEPSEEK_API_KEY`（gitignored，永不提交）。
2. 启动开发通道并验收浏览器面：

```sh
node tools/channel/run-driver.ts up
```

该入口自 `source tools/env.sh`，自动完成环境自检、profile 组合检查/补装、漂移门与浏览器面探针验收，全绿后输出可打开的 Web URL（详规见 [run-ops.md](./run-ops.md)）。

## 4. 环境隔离与端口约定

| 项目 | 本仓约定 | 原因 |
|---|---|---|
| 开发 home | `runtime/harness-home/`（可用 `DSH_DEV_HOME` 覆盖） | 与日用 `~/.dsh` 彻底隔离崩溃半径 |
| 机制基线 CLI | `pnpm dsh` 或 `source tools/env.sh` 后的 `dsh` | 钉住 `vendor/dsh` 源码，全局 `which dsh` 不作依据 |
| 端口分配 | `3080` 开发 GUI · `3081` 让渡外部项目（勿占） · `3083` run 通道缺省 · `3084` 观察窗 | 防止本地并发撞口（冒烟端口由 `port-exclusive` 把守） |
| 提交门禁 | `tools/hooks/pre-commit`（`git diff --cached --check` + 写边界守卫 + 暂存面路由门禁/测试；`PRE_COMMIT_FULL=1` 强制全量） | 红灯拦 commit；应急 `--no-verify` 须在 commit message 写明理由 |
| 模块编译缓存 | `NODE_COMPILE_CACHE` 默认 `${XDG_CACHE_HOME:-$HOME/.cache}/node-compile-cache`（CI 指向 `${{ runner.temp }}/node-compile-cache`） | 短命 Node/pnpm/tsx 入口提速且不污染工作区；不加速 `tsc`，与 `NODE_V8_COVERAGE` 自动互斥，`NODE_DISABLE_COMPILE_CACHE=1` 可关 |
