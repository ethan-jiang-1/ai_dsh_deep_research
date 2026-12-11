---
topic: 姊妹仓开发态实验插件隔离加固方案对本仓的借鉴评估
intent: 对照 ai_dsh_assitant @ 1af856da 的四口封堵与实例账本修复，逐源核查本仓真实缺口、差异约束与落地取舍
---

# 开发态实验插件隔离与通道复用防串台：对 `ai_dsh_assitant` 方案的逐源借鉴评估

> **外部参照锚点（参考仓，非本仓 vendor pin）**：姊妹仓 `ai_dsh_assitant` @ `1af856da`（`chore(gates,dev): harden dev-only experimental plugin isolation and release guards`），源卡 `ai_dsh_assitant/_backlog/_archive/settled_issues/261211-dev-only-experimental-isolation-hardening.md` 与底层研究 `ai_dsh_assitant/_backlog/_archive/research/261211-dev-only-experimental-plugins/261211-dev-only-experimental-plugins.md`。
> **本仓基线**：`vendor/dsh` 同钉 `dsh-v0.2.2-rc.5`（`9c2670d3bc`），`packages/deep-research-pack` `0.4.10`。
> **核查范围**：仅只读审计本仓真实代码、门禁、通道驱动、文档与活跃/归档 Notes（含全仓 ADR 二步找法），未改动源码或 `vendor/dsh/`。

---

## 0. 一句话结论与决策表

**值得借鉴，但必须“去壳取核、按本仓架构改造”，绝不能机械照抄。**

本仓在 2026-12-07 的两轮 DSH 0.2.2 工具链落地（[第一轮 Note](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) · [第二轮 Note](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)）中已经完成了 `--inspector` 三合一观测栈接入、`exploratory-overlay.ts` 唯一正本与探针缓存键隔离；但对照姊妹仓这次加固深挖后，本仓仍实证存在 **1 个实锤运行态 Bug、1 个真实结构性门禁盲区、1 处低成本文档安全口径补齐**，以及 **2 项无需照搬的部分**。

| 借鉴项（来自 `ai_dsh_assitant`） | 本仓实查现状 | 必要性 | 建议处置 |
|---|---|---|---|
| **① dev 实例账本防 `--debug`/`--inspector` 串用** | **实锤双向串台 Bug**：`tools/channel/run-driver.ts:599-630` 复用活通道只看 `web.log` + 端口 + 镜像漂移，完全不校验 `--inspector` / `MCP_PLAYWRIGHT` / `DSH_DEV_DIAG` / `--profile` | **高（强烈建议借）** | 落轻量通道启动身份记录并做复用一致性检查；不照抄直接 `kill`，沿本仓 `inFlightBlockersOf` 在飞守卫（BUG-007）处理 |
| **② 动态扫 `vendor/dsh/packages/experimental/` 封堵发布泄漏** | **真实门禁盲区 + 关键差异**：`vendor/dsh/packages/experimental/` 有 63 个包（21 个无 `dsh-experimental-` 前缀），本仓 `row-deps` / `pack-deps` 只验闭包不验实验包资格；但本仓**有意在发行包使用 1 个实验包** `@deepseek-ai/dsh-tool-session-query` | **中高（建议改造后借）** | **不新增门禁名**，直接并入既有 `pack-deps`；采用动态扫描 + 显式冻结 `APPROVED_EXPERIMENTAL_PEERS`（同 `HOST_ROW_PEERS` 纪律），而非一刀切零依赖 |
| **③ 排障手册与明文抓包边界对齐** | `probe-playbook.md` 较完整，但未明写 `captureFetch: true` 明文含 `Authorization`/`DEEPSEEK_API_KEY`；`run-ops.md` 全文未提 `--inspector` 与切换模式纪律 | **低–中（顺手补）** | 随 ① 落地同步补入 `docs/guides/run-ops.md` 与 `docs/guides/probe-playbook.md` |
| **④ 独立静态 `debug.overlay.yml` 文件体系** | 本仓已有 `checks/lib/harness/exploratory-overlay.ts`（`INSPECTOR_OVERLAY_ENTRIES` 唯一正本 + 与 `boot-run-body.sh` 双向单测对账） | **不需要** | 保持本仓现有单源机制，避免引入第二份静态 YAML |
| **⑤ 构建脚本单测 `inspector/lib/devtools` 探针** | `tools/build/vendor-build.sh` 全量跑 `tsdown`（触发 `inspector/tsdown.config.ts` `build:done → buildDevtools()`）+ ⑥b 断言全部主入口；`vendor-artifacts.ts` 刻意只查 2 个代表产物 | **不需要** | 登记备查即可，不破坏 `vendor-artifacts.ts` 的轻探针边界 |

---

## 1. 逐项实查与代码锚点

### 1.1 项 ①（高优先级）：`run-driver.ts` 存在 `--inspector` ↔ 普通通道双向静默串台 Bug

#### 姊妹仓发现的问题
`ai_dsh_assitant` 发现 `start.sh` / `instance.ts` 账本未记启动参数，先跑 `pnpm start -- --debug` 再跑普通 `pnpm start` 会静默复用带检查器与 `captureFetch: true` 明文抓包的实例。

#### 本仓实查证据
检查 [tools/channel/run-driver.ts](../../../../tools/channel/run-driver.ts) 与 [tools/channel/boot-run-body.sh](../../../../tools/channel/boot-run-body.sh) 后，确认本仓存在**完全同根且双向都中招**的实锤缺陷：

1. **复用入口不核对通道启动身份**（`tools/channel/run-driver.ts:138-144`、`tools/channel/run-driver.ts:599-630`）：
   - `channelState()` 仅从 `web.log` 抓最后一条 URL 并用 `lsof` 检查端口监听；
   - `if (state.alive)` 直接打印「通道已存活，复用」，随后只做 `mirrorDrift()` 检查，**完全不比对当前活通道是否带 `--inspector`（`DSH_DEV_INSPECTOR=1`）、`MCP_PLAYWRIGHT`、`DSH_DEV_DIAG` 或 `--profile`**。
2. **方向 A — 安全面泄漏（`--inspector` → 普通 `up`）**：
   - 启用 `--inspector` 时，`tools/channel/boot-run-body.sh:328-347` 在 `$STATE_DIR/dev-overlay.yml` 中挂入 `@deepseek-ai/dsh-experimental-inspector` 且显式设置 `captureFetch: true`，同时把出厂禁用的 `session-log-download` 翻为 `disabled: false`（开放 `/api/session.export`）；
   - 实查本仓钉住的 `vendor/dsh/packages/experimental/inspector/src/host/inspection/network.ts:230`，`captureFetch: true` 直接导出 `[...headers.entries()]`（零脱敏，包含 `Authorization` / `DEEPSEEK_API_KEY` 等请求头）；
   - 先跑 `node tools/channel/run-driver.ts up --inspector`，后续跑普通 `node tools/channel/run-driver.ts up` 时，`run-driver` **静默复用该带明文抓包与会话导出接口的活通道**；如果 30 分钟内恰好存在普通态的 `probe-cache.json` GREEN 记录，甚至会直接走缓存命中打印普通呈交块。
3. **方向 B — 调试静默失灵（普通 `up` → `--inspector`）**：
   - 普通通道已存活时，开发者运行 `node tools/channel/run-driver.ts up --inspector` 想挂观测栈排障；
   - `state.alive` 为 `true`，`run-driver` **静默复用未挂观测栈的普通通道**；
   - 更糟的是，`tools/channel/run-driver.ts:708-720` 仍拿本次命令行的 `wantInspector = true` 算 `probeCacheKeyNow()`，把一个**其实没有 inspector** 的页面以 `inspector=1` 写进 `probe-cache.json`！
4. **现有测试盲区**：
   - `tests/run/channel/run-driver-contract.spec.ts:327-344` 目前只验证了 `driverSubprocessEnv`、`probeCacheKeyOf` 与 `boot-run-body.sh` 文本存在性，没有测试「活实例模式与请求模式不一致时拒绝复用」。
   - `checks/lib/channel/channel-cache.ts:206-216` 虽已把 `inspector` 放进 `probeIdentityOf`，但只隔离了「探针缓存键」，没有隔离「活实例复用本身」。

#### 为什么不能直接照抄 `ai_dsh_assitant` 的做法
- `ai_dsh_assitant` 遇参数不匹配直接杀掉旧实例再新起；
- 本仓存在强约束：**在飞研究 run 会持续写盘 5–20 分钟，盲杀通道会截断正在写回合的日志尾部（BUG-007）**，且 `docs/guides/run-ops.md §0` 明确纪律「在飞通道别另起」，已有 [checks/lib/channel/rebuild-guard.ts](../../../../checks/lib/channel/rebuild-guard.ts)（`inFlightBlockersOf` + `rebuildDecision`）和 `--rebuild` 显式放行阀；
- **适合本仓的设计**：
  - `boot-run-body.sh` 启动前把本次生效的通道身份原子写入 `$STATE_DIR/channel-meta.json`（含 `profile`、`inspector`、`mcp`、`diag`、`workspace`、`port`）；
  - `run-driver.ts up` 在 `state.alive` 分支先读 `channel-meta.json` 与本次请求身份比对（旧实例缺 `channel-meta.json` 时视为模式未知，向后兼容普通态或提示显式重建）；
  - **模式不一致时绝不静默复用、绝不污染 `probe-cache.json`**：按 `inFlightBlockersOf` + `rebuildDecision` 走同款有护栏重建路径（无在飞回合则停旧重起，或在 `--rebuild` 放行下重建；有在飞回合时 fail-loud `exit 2` 并明确告知「当前活通道模式为 X、请求为 Y，带在飞回合拒绝切换，可用 `--rebuild` 或 `--port`」）。

---

### 1.2 项 ②（中高优先级）：动态扫描 `vendor/dsh/packages/experimental/` 封堵发布包实验依赖盲区

#### 姊妹仓发现的问题
`vendor/dsh/packages/experimental/` 下存在大量**不带 `dsh-experimental-` 前缀**的实验包，手工维护黑名单必然漏网；需动态扫描 `vendor/dsh/packages/experimental/*/package.json` 作为唯一事实源，封堵发布包的所有入口（`cordis.patch.yml`、其他 patch、`package.json`、`src/**`）。

#### 本仓实查证据
1. **上游实验包实盘计数**（2026-12-11 实扫 `vendor/dsh/packages/experimental/*/package.json`）：
   - 共 **63 个实验包**；
   - 其中 **21 个不带 `dsh-experimental-` 前缀**：`@deepseek-ai/dsh-action-cards`、`@deepseek-ai/dsh-client-ui-action-cards`、`@deepseek-ai/dsh-client-ui-creation-recommendations`、`@deepseek-ai/dsh-client-ui-plugin-recommendations`、`@deepseek-ai/dsh-creation-recommendations`、`@deepseek-ai/dsh-cua`、`@deepseek-ai/dsh-cua-bundle`、`@deepseek-ai/dsh-deepseek-chat-import`、`@deepseek-ai/dsh-hook-protocol`、`@deepseek-ai/dsh-hooks-claude-code`、`@deepseek-ai/dsh-hooks-codex`、`@deepseek-ai/dsh-personalized-recommendations`、`@deepseek-ai/dsh-plugin-recommendations`、`@deepseek-ai/dsh-session-title-all-prompts-llm`、`@deepseek-ai/dsh-skill-badge`、`@deepseek-ai/dsh-terminal-panel`、`@deepseek-ai/dsh-tool-ralph`、`@deepseek-ai/dsh-tool-session-query`、`@deepseek-ai/dsh-tool-terminal`、`@deepseek-ai/dsh-webhook`、`@deepseek-ai/dsh-webhook-github`。
2. **本仓现有门禁确实存在“只验闭包、不验资格”的盲区**：
   - `checks/verify/gates/b-pack.ts:164-182`（`row-deps`）：只检查 YAML 里引用的 `@deepseek-ai/*` 是否写进了 `peerDependencies`；
   - [checks/verify/gates/b-pack-deps.ts](../../../../checks/verify/gates/b-pack-deps.ts) 与 [checks/lib/repo/pack-deps.ts](../../../../checks/lib/repo/pack-deps.ts)（`pack-deps`）：检查源码/产物导入 ⊆ `peerDependencies`、client 导入 ⊆ `dsh.client.inject` ∩ `peerDependencies`、死 peer、以及 peer 版本范围 = `engines.dsh`；
   - **没有任何门禁检查包是否属于 `vendor/dsh/packages/experimental/`**。若有人顺手把 `@deepseek-ai/dsh-experimental-inspector`、`@deepseek-ai/dsh-cua`、`@deepseek-ai/dsh-tool-ralph` 写入 `packages/deep-research-pack/package.json` + `cordis.patch.yml` / `presets/*.patch.yml` / `workers/*.patch.yml` / `src/**`，全部 L0 门禁均会绿灯放行。
3. **本仓的关键事实差异（不可照抄“零实验包”铁律）**：
   - 对 `packages/deep-research-pack/{package.json,cordis.patch.yml,presets/**,workers/**,src/**}` 全量扫描这 63 个实验包名，**命中且仅命中 1 个包**：
     - **`@deepseek-ai/dsh-tool-session-query`**（上游路径 `vendor/dsh/packages/experimental/tool-session-query/`），见于：
       - `packages/deep-research-pack/package.json:90`（可选 `peerDependencies`）
       - `packages/deep-research-pack/presets/lead.patch.yml:83-84`
       - `packages/deep-research-pack/presets/critic.patch.yml:62-63`
   - **为什么它当前在安装态能跑通**：上游 `vendor/dsh/apps/cli/package.json` 依赖 `@deepseek-ai/dsh-experimental-session-search`，后者依赖 `@deepseek-ai/dsh-tool-session-query`；启动时经 `dsh-app-boot` 安装闭包 BFS 解析可命中；
   - **历史决策锚点**：2026-09-30 经 `notes/archived/feature/2026-09-30-plugin-shelf-adoption.md` 有意采纳（供 Lead 跨 run 找历史证据、Critic 交叉核查）；但上游在 `vendor/dsh/packages/experimental/README.md:26` 明确声明 experimental 组无产品稳定承诺、行为或 API 可变甚至可撤回；
   - **顺带核实无隐患的两处相邻引用**：
     - `packages/deep-research-pack/src/guards/index.ts:52-76`：`publishGuardHit` 仅经 `getOptionalHostService(ctx, 'inspector')` 做鸭子类型探测，无任何对 `@deepseek-ai/dsh-experimental-inspector` 的导入或 peer 声明（纯软遥测，零依赖）；
     - `packages/deep-research-pack/src/doctor/team-layer.ts:8`：`LEGACY_TEAM_LAYER = '@deepseek-ai/dsh-experimental-agent-team-profile'` 仅为诊断卸载提示用的字符串字面量，非模块导入（这也证明 `src/**` 检查必须复用 `pack-deps.ts` 已有的词法导入提取器，不能做全文子串扫描）。

#### 适合本仓的设计（不增新门禁名）
- **扩既有 `pack-deps` 门禁（`b-pack-deps.ts` + `checks/lib/repo/pack-deps.ts`）**，不膨胀 `context.ts` 的 `gates` 总数（遵守门禁精兵纪律）：
  1. 在 `checks/lib/repo/pack-deps.ts` 新增纯函数 `experimentalPackageIssues(...)`，入参接收动态扫描自 `vendor/dsh/packages/experimental/*/package.json` 的实验包集合（空集/过小 `< 20` 时在 `b-pack-deps.ts` fail-loud 防空语料）；
  2. 一次性覆盖本仓 5 个面：`package.json`（`dependencies` / `optionalDependencies` / `peerDependencies` / `dsh.client.inject`）、`cordis.patch.yml`、`presets/*.patch.yml`、`workers/*.patch.yml`、`src/**`（含静态/动态 `import`/`export`/`require` 及子路径导入）；
  3. 效仿同文件 `HOST_ROW_PEERS`（`checks/lib/repo/pack-deps.ts:119-142`） 的显式登记 + 反向防腐烂机制，定义 `APPROVED_EXPERIMENTAL_PEERS`（逐条登记理由，当前仅 `@deepseek-ai/dsh-tool-session-query`）：
     - 任何未登记实验包进入发行面 → 红；
     - 登记条目若未来从上游 `experimental/` 毕业或从本仓撤出（不再存在于实验包集或 `peerDependencies`）→ 红，强制同变更清理 allowlist。
- **附带需人工拍板的产品问题**：是否继续把 `@deepseek-ai/dsh-tool-session-query` 保留为唯一显式豁免项（推荐，保留 Lead/Critic 既有能力），还是借机重新评估它在发行包中的稳定性风险？

---

### 1.3 项 ③（低成本补齐）：文档安全边界与排障入口对齐

实查结果：
- `docs/guides/probe-playbook.md:60-62`、`docs/guides/probe-playbook.md:176` 与 `docs/testing.md:239` 已明确写出 `--inspector` 三合一观测栈与 `session-log-download` 重开语义，没有 `ai_dsh_assitant` 整改前那种过时入口/删掉功能仍在手册里的严重漂移；
- **仍可补齐的两句关键事实**：
  1. `docs/guides/probe-playbook.md:61` 补充明示：`--inspector` 开启的 `captureFetch: true` 为全明文抓包（含 `Authorization` / `DEEPSEEK_API_KEY` 请求头），严禁与常规开发通道混用或长期挂着；
  2. [docs/guides/run-ops.md](../../../../docs/guides/run-ops.md) §0.1 补一小条指向 `node tools/channel/run-driver.ts up --inspector` 的调试模式说明及「普通模式 ↔ `--inspector` 不静默复用」的切换规程（若项 ① 落地，同 diff 对齐）。

---

### 1.4 项 ④ 与 ⑤（不建议照搬的部分）

1. **不引入静态 `tools/dev/overlays/debug.overlay.yml`**：
   - 本仓已于 2026-12-07 在 [checks/lib/harness/exploratory-overlay.ts](../../../../checks/lib/harness/exploratory-overlay.ts) 建立了 `INSPECTOR_OVERLAY_ENTRIES` 唯一正本，并与 `tools/channel/boot-run-body.sh` 的 `# BEGIN dev-inspector-block` 做了双向单测对账；再另建静态 YAML 只会制造第二事实源。
2. **不改 `vendor-artifacts.ts` 去额外探测 `inspector/lib/devtools`**：
   - 本仓 [tools/build/vendor-build.sh](../../../../tools/build/vendor-build.sh) 已走全量 host/client `tsdown`（自动触发 `vendor/dsh/packages/experimental/inspector/tsdown.config.ts:29-33` 的 `buildDevtools()`）且 ⑥b 断言全量主入口；[checks/lib/harness/vendor-artifacts.ts](../../../../checks/lib/harness/vendor-artifacts.ts) 的契约边界是只查 2 个代表产物（typert + client），避免把轻自检做成全量枚举。

---

## 2. 备选方案与否决路线

1. **备选 A：完全不借鉴，维持现状**
   - 否决理由：`run-driver.ts` 的 `--inspector` ↔ 普通 `up` 双向串台是可复现的真实缺陷（且附带明文 API Key 抓包残留与 `probe-cache.json` 缓存污染）；发行包无实验包资格门禁也在未来升 pin 或加工具时构成静默泄漏风险。
2. **备选 B：完全照抄 `ai_dsh_assitant`（一刀切禁止全部 63 个实验包 + 账本不一致直接杀旧进程）**
   - 否决理由：① 一刀切会立刻误杀本仓已采纳的 `@deepseek-ai/dsh-tool-session-query`（破坏 Lead/Critic 跨会话检索契约与 L1 挂载）；② 直接 `kill` 活通道会违反本仓 BUG-007 在飞回合防截断守卫与 `run-ops.md §0` 纪律。
3. **备选 C：仅做文档提醒，不加代码/门禁护栏**
   - 否决理由：违背本仓「承诺了边界却没有机械校验 = 必回漂移」纪律，且 `run-driver.ts` 串台只需约数十行纯函数 + 元数据文件即可根治。

---

## 3. 若决定落地：建议的最小两切片（供立卡参考）

若拍板采纳，建议只拆 **2 个紧实垂直切片**（总改动量小、零外部依赖、零 `vendor/dsh/` 触碰、不新增 L0 门禁名）：

- **切片 S1（高优先级 · 修通道串台 Bug）**：
  - `tools/channel/boot-run-body.sh` 启动时原子写 `$STATE_DIR/channel-meta.json`（记 `profile` / `inspector` / `mcp` / `diag` / `workspace` / `port`）；
  - `checks/lib/channel/` 新增纯函数判定复用兼容性（与 `run-driver.ts` 接入），模式不匹配时走 `inFlightBlockersOf` + `rebuildDecision` 护栏（空载重建、在飞拒切并给清晰处方，绝不污染 `probe-cache.json`）；
  - 同 diff 在 `tests/run/channel/run-driver-contract.spec.ts` 补互补态单测（`--inspector` → 普通拒复用、普通 → `--inspector` 拒复用、同模式热复用、缺 meta 旧实例降级行为），并同步补 `docs/guides/run-ops.md` 与 `docs/guides/probe-playbook.md` 两句安全与切换口径。
- **切片 S2（中高优先级 · 扩 `pack-deps` 动态实验包护栏）**：
  - 在 `checks/lib/repo/pack-deps.ts` 与 `checks/verify/gates/b-pack-deps.ts` 并入动态扫描 `vendor/dsh/packages/experimental/*/package.json` + 显式冻结 `APPROVED_EXPERIMENTAL_PEERS`（当前仅 `@deepseek-ai/dsh-tool-session-query`），覆盖 `package.json` 全依赖段 + `dsh.client.inject` + 全部随包 YAML + `src/**` 导入；
  - 同 diff 在 `tests/checks/repo/pack-deps.test.ts` 与 `checks/smoke/gates.e2e.ts --gate=pack-deps` 补负例红→绿（无前缀实验包如 `dsh-cua`、检查器包写入 `cordis.patch.yml` / `presets/` / `peerDependencies` / `src/` 均必红，字符串字面量与注释零误报，失效 allowlist 必红）。

---

## 4. 什么观察会改变上述结论

1. 若上游在后续 DSH 版本中将 `@deepseek-ai/dsh-tool-session-query` 晋升移出 `packages/experimental/`：本仓 `APPROVED_EXPERIMENTAL_PEERS` 将自动触发反向守卫提醒清空，届时本仓自然收口为“发行包零实验依赖”。
2. 若本仓后续决定取消 Lead/Critic 的跨会话检索工具（或上游撤回 `dsh-tool-session-query`）：同上，`APPROVED_EXPERIMENTAL_PEERS` 直接清零。
3. 若 `run-driver.ts` 未来支持单机多实例默认按模式分端口（而非默认共享 `3083` + `runtime/smoke-workspace`）：项 ① 的冲突形态会改为按状态目录隔离，但复用前核对 `channel-meta.json` 仍是有价值的防线。
