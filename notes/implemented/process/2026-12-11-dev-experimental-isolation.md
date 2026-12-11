# Agent Note: 开发通道复用防串台与发行包实验依赖护栏

Status: implemented

## Problem

两处缺口都在 2026-12-11 的姊妹仓借鉴调研中逐源核实，来源卡见 [_backlog/_archived/settled_issues/2026-12-11-dev-experimental-isolation-and-channel-reuse.md](../../../_backlog/_archived/settled_issues/2026-12-11-dev-experimental-isolation-and-channel-reuse.md)：

1. **开发通道双向静默串台**：`tools/channel/run-driver.ts` 的复用分支只核对 `web.log` 横幅、端口监听与 pack 镜像漂移，不核对活实例的启动模式。先 `up --inspector` 再普通 `up` 会静默复用开着 `captureFetch: true` 的实例——请求头（含 `Authorization` 与 `DEEPSEEK_API_KEY`）以明文留在本机调试日志里；反过来普通通道活着时再 `up --inspector` 会静默复用无观测栈实例，并以 `inspector=1` 写进 `probe-cache.json`。两种方向都没有任何一行输出提示。
2. **发行包没有实验包资格层**：`vendor/dsh/packages/experimental/` 是上游实验包的唯一事实源（当前 63 个，其中 21 个不带 `dsh-experimental-` 前缀）。`row-deps` 与 `pack-deps` 只验依赖闭包——把任意实验包写进 `package.json` 依赖或 `dsh.client.inject`、`cordis.patch.yml`、`presets/*.patch.yml`、`workers/*.patch.yml` 或 `src/**`，L0 全绿放行。

本仓明确要保留的唯一上游实验包是 `@deepseek-ai/dsh-tool-session-query`（Lead/Critic 跨会话检索，工具行在 `presets/lead.patch.yml` 与 `presets/critic.patch.yml`），所以护栏不能是一刀切零依赖。

## Decision

**S1 · 启动模式元数据 + 四态判据。**

- 唯一写方 = `tools/channel/boot-run-body.sh`：起 web 之前，用 `channel-cache.ts` 的 `writeJsonAtomic` 原子写出 `$STATE_DIR/channel-meta.json`（`schemaVersion: 1` / `profile` / `port` / `workspace`（`pwd -P` 归一）/ `inspector` / `mcp` / `diag` / `startedAt`）。写失败即不起 web——模式没记下来就允许复用等于把串台放回来。
- 判据 = [`checks/lib/channel/channel-reuse.ts`](../../../checks/lib/channel/channel-reuse.ts) 的纯函数 `channelReuseDecision`，四态：`compatible` / `mismatch` / `legacy-missing` / `corrupt`。不猜测、不默认放行；端口以 `web.log` 横幅上的**活端口**为准，不是 `--port` 参数。
- 接线 = `run-driver up`：只有 `compatible` 才热复用；其余三态先在飞守卫（BUG-007，`inFlightBlockersOf`）放行后停旧、按本次模式在原端口重建，被挡则 exit 2 并打印放行命令。**重建后回读 `channel-meta.json` 复判**，不一致即 NOT-RUN——不信「我刚才应该是这么起的」。
- 缓存纪律：只有 `compatible`（以及本次新建/重建成功）的 GREEN 才写 `probe-cache.json`；模式不一致重建的通道不读旧缓存（键里的 `inspector` 可能是串台时写进去的）。
- 开关谓词两侧同义：只有字面量 `1` 为开，**空串 = 未设置**（与 bash `${VAR:-default}` 一致）。`MCP_PLAYWRIGHT=` 这类设置不会再让每次 `up` 都判不一致。
- `channel-meta.json` 登记进 [`checks/lib/channel/runtime-clean-core.ts`](../../../checks/lib/channel/runtime-clean-core.ts) 的可知运行态文件表，在飞通道不按未知残留清理。

**S2 · 实验包资格并入 `pack-deps`（不新增门禁名）。**

- 事实源 = 动态读 `vendor/dsh/packages/experimental/*/package.json` 的 `name`；少于 20 个即红（空扫描不能当成「没有实验包」）。
- 冻结 allowlist = [`checks/lib/repo/pack-deps.ts`](../../../checks/lib/repo/pack-deps.ts) 的 `APPROVED_EXPERIMENTAL_PEERS`，逐条附非空理由，当前只有 `@deepseek-ai/dsh-tool-session-query`。
- 五个入口面（统一抽取器，注释与字符串字面量不进结果）：`package.json` 三份依赖表 + `dsh.client.inject`、`cordis.patch.yml`、`presets/*.patch.yml`、`workers/*.patch.yml`、`src/**` 运行时 `import`/`require`/动态 `import()`。子路径归到包名。
- 反向防腐烂：豁免缺理由、条目已离开实验目录（上游转正/改名）、或已不被发行包引用，都判红逼着清账。
- 接线 = [`checks/verify/gates/b-pack-deps.ts`](../../../checks/verify/gates/b-pack-deps.ts)（源码层之后、产物层之后跑，fresh clone 无 `lib/` 也可判）。

**文档合同**：[`docs/guides/run-ops.md` §0.1](../../../docs/guides/run-ops.md) 与 [`docs/guides/probe-playbook.md`](../../../docs/guides/probe-playbook.md) 写明 `captureFetch` 的明文凭据边界、模式复用纪律与换模式的真实处方（活通道分支按活端口重建，同 `STATE_DIR` 下 `--port` 解决不了；要并行实例须换 `DSH_RUN_STATE_DIR`）。

## Alternatives considered

**复用前直接 kill 旧进程再起**：能消除串台，但跳过在飞守卫会截断在写回合的日志尾部（BUG-007 的正题），且用户会莫名丢掉正在跑的 run。输给「先判兼容、再走在飞守卫」。

**把模式写进 `web.log` 横幅再解析散文**：横幅是给人看的，没有格式契约，改一行文案就静默失效。输给单独的结构化 JSON。

**从进程 argv / 文件 mtime 猜模式**：`ps` 输出会被截断、子进程包装层不可见，mtime 也不表达模式。输给写入方自报。

**照抄姊妹仓的一刀切零实验依赖**：会把本仓有意采纳的 `session-query` 打红，逼着「先删功能再放行」，而且删掉后 L0 依然绿——护栏变成功能税。输给显式 allowlist + 反向防腐烂。

**另建静态黑名单或新门禁名**：黑名单永远落后于新实验包；新门禁名违反 L0 精兵收敛。输给并入既有 `pack-deps`。

**只写规程不写判据**：没有任何会红的检查，守规矩的人本来就不会犯。输。

## Consequences

- **所得**：模式不一致不再静默复用，也不会把另一种模式写进探针缓存；有在写回合时 exit 2 并给可复制的放行命令，不会盲杀；实验包进入发行面即 L0 红，豁免腐烂也会自己红；两处边界都写进了操作指南。
- **代价**：每次 boot 多写一个几百字节的 JSON；每次复用多一次读盘 + 结构比对；换模式必然要停旧重起（这是正确性的代价，不是缺陷）。
- **不证明什么**：`tools/channel/run-e2e.ts` 的实例通道自管状态目录、未接本判据，那条路径若用 `--inspector` 起过实例，复用仍不看模式（已知边界，出现需求再收口）。`vendor/dsh` 未初始化时实验包层按 note 跳过——fresh clone 与 `gates.e2e` 副本需要 L0 可跑，此时该层不构成保护。allowlist 的**语义**判断（这个包该不该被采纳）不在门禁里，人负责。
- **维护义务**：新增任何实验包依赖必须先在 `APPROVED_EXPERIMENTAL_PEERS` 写理由，否则 L0 红；`session-query` 转正或不再被引用时反向守卫会逼着删豁免；`channel-meta.json` 改字段必须同时升 `CHANNEL_META_SCHEMA_VERSION` 并改四态测试。
- **重估条件**：需要同一 `STATE_DIR` 下并行多条通道时，元数据要改成按端口/实例分文件；届时四态判据与清理表一起改。

## Testing

- 纯判据矩阵：[`tests/run/channel/run-driver-contract.spec.ts`](../../../tests/run/channel/run-driver-contract.spec.ts)（缺/坏/端口互斥/双向模式不一致/同参复用/缓存门/空串谓词）、[`tests/checks/repo/pack-deps.test.ts`](../../../tests/checks/repo/pack-deps.test.ts)（五个入口面、无前缀实验包、子路径与动态导入、注释与字符串零误报、空语料下限、豁免腐烂）。
- 门禁自测：`node checks/smoke/gates.e2e.ts --gate=pack-deps`（未审批实验包注入 → 真红；还原 → 真绿；对照组零注入 PASS）。
- 真实通道互补态（2026-12-12 同机 3083 实测）：旧实例无 meta → `legacy-missing` 拒绝并重建；普通 → `--inspector` 与 `--inspector` → 普通两个方向都 `mismatch` 拒绝并重建；同参再 `up` 命中热复用；完整 `up` 出 `浏览器面：GREEN`、exit 0、写 GREEN 缓存。逐次记录见来源卡 §实施证据。
- 收尾（2026-12-12）：`pnpm verify` / `pnpm test`（spec 2389 + checks 399）/ `pnpm typecheck` / `pnpm lint` / `pnpm lint:type-aware` / `pnpm release:check` 全绿；`git -C vendor/dsh status --porcelain` 空。
