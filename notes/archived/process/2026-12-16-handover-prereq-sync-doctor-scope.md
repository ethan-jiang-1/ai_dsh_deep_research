# Agent Note: 接手体检 GAP 收口——兼容下限同源、doctor 安装形状口径与打包自足

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-16 的 L1 接手体检（12 维打分，视角 A · 新人源码接手）确认了五类「表面绿、接手会踩空」的口径：

1. **版本下限多副本漂移**。`engines.node` 已是 `^24.22.3 || >=26.13.1`，但 `AGENTS.md`、根 README、
   `CONTRIBUTING.md`、bootstrap 指南、pack 双语 README、安装手册模板里仍复制 `>=24.9.0`；
   `tools/build/bootstrap.sh` 用硬编码 `n>=9` 自证，能在不受支持的 Node 上报绿。包描述还写着 DSH 0.2.2。
2. **doctor 被当成运行时验收**。根 README 曾把 `dsh-deep-research-doctor` 全绿当作「装好」，
   但 doctor 的挂载检查只跑 `dsh --dump-config`（不装载插件、不评估 `!!js`）；同时手册承诺其
   「只读、不写 profile」，而 DSH 的 `--dump-config` 会经 `prepareProfile` 重写空根 `cordis.yml`。
3. **补跑完整证据面时还出现**：内联后的 `@deepseek-ai/dsh-util-text-search` 在 `lib/client.js`
   留下 `//#region ../../vendor/dsh/...` 开发路径；`pack.e2e` 仍按旧根导入断言 `/client` 子路径必须
   作为 inject/peer 身份；`client-load` 在宿主迟挂 Preview Notice 时把 `unknown` 当通过，随后 mask
   拦截点击；方法库「内置参考」按钮曾用即时 `isVisible` 判值，数据晚到即偶发红；doctor 冒烟
   仍用 0.2.2-rc.5 fake anchor。
4. **冷源安装被 strictDepBuilds 拦**。根 `pnpm-workspace.yaml` 自称镜像 vendor 的 `allowBuilds`，
   却漏了 vendor 0.3.0 新增的飞书 CLI 与腾讯会议 CLI 两项；fresh clone 的 `pnpm install` 自动改写
   tracked 文件（本机 pnpm 11.7.0 写下两枚 placeholder 键）并以 `ERR_PNPM_IGNORED_BUILDS` 退出 1；
   暖树没有暴露这条首跑路径。
5. **干净 clone 的 L0 前置漏两项**。`snapshots/replay/research-face` 声明
   `workspace: research-workspace`，加载器要求仓内相对路径真实存在；CI setup-vendor 的
   `prepare-replay-workspace` 会 `mkdir -p`，但本地 fresh-clone 入口只教 `source tools/env.sh`。
   同时 bootstrap/testing/AGENTS 把 L0 写成无需 vendor 构建，而 spec/checks 面会解析 pack 的
   vendor peer 包与 native addon；干净 clone 未构建时 `pnpm test` 有 13 个测试文件加载/断言失败。
   CI setup-vendor 本来就先建空目录并恢复/构建 vendor，这两条本地前置没被镜像。

## Decision

- **版本下限只认 manifest**：根/包 `engines.node` 与 vendor 对齐；人类副本必须携带同一个范围，
  `product-manual.md` 用 `{{nodeEngineTable}}` 由 `export-dist` 注入表格安全形态；`bootstrap.sh` 直接读取
  `package.json` 并复用 `version-range.ts` 的 `satisfiesVersion`，不再写死版本判断。
- **新增 L0 门禁 `prereq-sync`**（[b-pack.ts](../../../checks/verify/gates/b-pack.ts)）：校验根/包
  `engines.node` 同值、兼容基线副本与 manifest 一致（AGENTS / 根 README / CONTRIBUTING / bootstrap
  指南 / pack 双语 README / 生成安装手册）、Node 模板与导出注入在场、bootstrap 实际 import/读
  `engines.node`/调用共享 SemVer 核、description 不写死 DSH 版本，以及面向前言文档不残留旧
  DSH 小版本；表格行里未转义的 Node 范围也直接点名。它进入 `ALWAYS_VERIFY_GATES`，五个注入
  案例在 [gates-cases.ts](../../../checks/lib/harness/gates-cases.ts)。
- **doctor 明确定位为安装形状/配置诊断**：[cli.ts](../../../packages/deep-research-pack/src/doctor/internal/cli.ts)
  把「挂载行」更名为「配置行」，输出固定 `note 运行时装载 — ... 不替代真启动`；根 README 与安装契约
  改为以真实 `dsh --profile deep-research --no-open --port 0` 启动作为装入后的运行时验收。手册明确：
  doctor 的配置对账会重写固定根 `cordis.yml`（同内容），不写研究数据或设置。
- **打包文本自足**：[tsdown.config.ts](../../../packages/deep-research-pack/tsdown.config.ts) 为 client
  构建设置 `inputOptions.experimental.attachDebugInfo: 'none'`，关闭模块 debug region 注释而保留
  JSDoc/legal 注释；`pack.e2e` 的 BUG-608 断言按包名归一 `/client` 运行时 require，并让 publint
  的 npm cache/log 落在 gitignored 的 smoke workspace。
- **不同 clone 路径的建物一致**：Lightning CSS 把 `filename` 算进 CSS Modules `[hash]`；插件改传
  包内相对 `filename`，因此同一 tag 在不同 clone 上生成的 class 名、`client.js`、tarball 与手册
  sha 一致。`build-manifest.json` 的 sourceFingerprint 仍含绝对路径，只作本机 freshness 对账
  （`release-check --receiver` 不把它当跨机证据）。
- **Markdown 表格不吞掉兼容分支**：根 AGENTS、pack 双语 README 与生成手册的表格内 Node 范围
  写 `\|`；手册用 `{{nodeEngineTable}}` 注入；`docs-reference` 生成器不再给 Node 范围既有的
  转义再叠一层；`docs-reference.test.ts` 钉住 package catalog 的单次竖线转义。根 README /
  CONTRIBUTING / bootstrap 指南的非表格副本保持原始范围。
- **冷装策略与 vendor 同镜像**：根 `pnpm-workspace.yaml` 补齐飞书 CLI / 腾讯会议 CLI 的 `allowBuilds`
  项（与 vendor 同版本、同 false）；`install-copies.test.ts` 按扁平的 `allowBuilds` 块行逐项对账两侧
  策略，保证后续换 pin 或新增原生 CLI 时不会再次只暖树可装。
- **本地 fresh clone 镜像 CI 的 L0 前置**：bootstrap 拆成「环境/空 `research-workspace` + 可无
  构建的 `pnpm verify`」与「`vendor-build` + `pnpm test`/typecheck」两段；AGENTS、CONTRIBUTING、
  dev-loop、bootstrap 指南与 git-boundary/testing 都写明两条前置；docs README 的首跑行改为
  §1→§2 阶段摘要 + owner 链接，不复制完整命令（hub 预算约束下的下放）。
- **门禁只对真实阻断报绿**：`dismissPreviewNotice` 等标题真实可见后再判定，按钮先出现只作兜底；
  `client-load` 要求 overlay 为 `absent`/`dismissed`，允许该冒烟在故意 WS 断连中取消的
  deviceHub housekeeping `ERR_ABORTED`，方法库「内置参考」按钮也按显式可见等待；`doctor.e2e`
  的 fake anchor 从 vendor CLI manifest 派生。
- 新门禁的回归由注入案例承担，既有纯函数测试与真机入口各自补证据；不新增 runtime 门禁的 mock 面。

## Consequences

- 任何修改 `engines.node` 或兼容说明的提交都必须同步七处人类副本与手册模板；`prereq-sync` 是
  pre-commit 常跑门，漂移会在本地而不是发版时才红。升 pin 时无需再靠「人类副本同步」口头验收。
- doctor 的输出不再被当作装载证据，真实启动成为根 README / 安装手册的验收步骤；这避免把安装形状误读为
  运行时成功，同时不把 doctor 扩成会挑服务/凭据的 runtime 启动器。
- 客户端 bundle 不再携带 vendor 源路径；JSDoc 与 legal 注释保留。若未来依赖再次把路径带进产物，
  `pack.e2e` 的零 dev 引用断言会红。
- 打包 T0、doctor 冒烟与浏览器冒烟恢复了对当前 vendor 钉版的真实覆盖；0.3.0 迁移时未执行的
  nightly 面不再以旧 anchor / 旧 import 断言假绿。
- 冷 clone 的 `pnpm install` 不再修改 tracked 文件或以 ignored-builds 退出；vendor 构建脚本策略的
  唯一正本仍是 `vendor/dsh/pnpm-workspace.yaml`，根只镜像并在契约测试里对账。
- `pnpm test` 在干净 clone 上不再依赖开发者先前手工留下的 `research-workspace/`；入口成本只是
  一条显式建空目录命令 + §2 的 vendor 构建，运行通道创建真实工作区/会话的职责不变。
- 本轮不扩大 L0 门禁数量到运行时数据面；`prereq-sync` 是纯静态文本/清单对账，不依赖构建产物。

## Alternatives considered

- **只改文案、不加门**：Node 范围已有三处不同值并持续从模板复制，人工同步在每次换 pin 都会复现；
  **输给可注入变异的 `prereq-sync` + 常跑路由**。
- **让 doctor 真启动 profile 再报通过**：doctor 会因此依赖服务、端口、可能的凭据和浏览器，
  且改变其安装形状诊断的定位；**输给保持 doctor 轻量、把真启动放回验收命令**。
- **用 `comments: false` 清注释**：Rolldown 的 `comments` 过滤不掉 module debug region，且会一并
  丢掉 JSDoc/legal 注释；**输给 `attachDebugInfo: 'none'`**。
- **允许随包 bundle 保留 `vendor/` 源路径注释**：会破坏既有零开发面引用契约，并把构建机布局
  带进发布文本；**输给构建期关闭 debug region**。
- **把 `/client` 写进 inject/peer 以满足 BUG-608**：vendor 官方 client 包的身份是包名，`/client`
  只是模块表子路径；**输给在断言端归一并继续用包名声明**。
- **只补根 `allowBuilds` 两行、不钉镜像测试**：上次 0.3.0 换 pin 已经证明手抄会漏，漏一次就会在
  fresh clone 的首跑上红；**输给 `install-copies` 的 vendor ↔ root 逐项断言**。
- **在 `source tools/env.sh` 或 replay 加载器里隐式建目录**：前者让每次开 shell 都写仓内工作区、
  后者掩盖「场景声明的路径必须先在盘上」的环境前置；**输给在 fresh-clone L0 入口显式列一步**。
- **让 `pnpm test` 自己偷偷补 vendor 构建**：把最贵的构建塞进每条回归链，且让分层回归失去可预测
  成本；**输给文档把「无构建的 `pnpm verify`」与「需 vendor 构建的 `pnpm test`」分开**。

## Evidence

- 红（版本门）：`node checks/verify/verify.ts --only=prereq-sync` 在未重导手册时点名
  `_dist/安装手册.md` 的 Node 下限；注入案例 `prereq-sync-node-copy-drift` /
  `prereq-sync-node-table-unescaped` / `prereq-sync-bootstrap-hardcoded` /
  `prereq-sync-manual-placeholder` / `prereq-sync-dsh-baseline-drift` 均红。还原后
  `node checks/smoke/gates.e2e.ts --gate=prereq-sync` → 5 个注入案例全绿。
- 绿（门禁/文档）：`source tools/env.sh && pnpm verify`、`pnpm docs:check` 全绿；
  `node checks/smoke/doctor.e2e.ts` → ALL PASS（含「明确标注运行时装载未验证」）；
  共享 `satisfiesVersion` 拒绝 24.9.0，`bash tools/build/bootstrap.sh --check` 在 24.23.0 上通过；
  package catalog 的 Node 范围单次转义由 `docs-reference.test.ts` 钉住。
- 绿（打包）：`pnpm build` 后 `lib/client.js` 的 188 个 `//#region` 与 `vendor/dsh/...` 文本归零；
  `node checks/smoke/pack.e2e.ts` → ALL PASS（99 条目、publint、NodeNext 类型消费全绿）。
- 绿（冷源）：最终 tag 的 fresh clone（无 `node_modules` / 无 vendor 构建）上 `pnpm install
  --frozen-lockfile --prefer-offline` exit 0 且不改写 tracked 文件；随后 `mkdir -p
  research-workspace`、`bash tools/build/vendor-build.sh`、`node tools/release/export-dist.ts`，
  再跑 `pnpm verify` 与 `pnpm test` → 392 files / 3002 tests 全绿；该 clone 的 tarball sha 与
  main 一致，`_dist/安装手册.md` 未因重导出改写。
- 红（冷源首跑）：干净 clone 上只 `pnpm install`、不建 `research-workspace`/不构建 vendor 时，
  `pnpm test` 有 13 个测试文件加载/断言失败；CI setup-vendor 之前已隐式提供两前置。
- 红（冷装）：干净 clone 上未镜像 allowBuilds 时 `pnpm install --frozen-lockfile` exit 1
  `ERR_PNPM_IGNORED_BUILDS`，同一轮 `pnpm-workspace.yaml` 被 pnpm 11.7.0 写入两枚 placeholder
  allowBuilds 键；镜像后 exit 0 且 tracked 文件保持干净。
- 绿（四底线，本轮改动）：`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`
  5 角色 + 2 worker 真挂载 ALL PASS；`node checks/smoke/release.entry.ts --install-only` 干净室安装
  + 卸载 ALL PASS；`node checks/smoke/client-load.entry.ts --seed ...` 真浏览器 ALL PASS；
  `node checks/smoke/product-boot.entry.ts` 首屏 GREEN。
- 绿（全量回归）：`pnpm test` → 392 files / 3002 tests 全过；`pnpm typecheck`、`pnpm lint`、
  `pnpm lint:type-aware`、`pnpm dup`、`pnpm release:check` 全过。
