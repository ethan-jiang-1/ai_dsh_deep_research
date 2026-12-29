# Agent Note: 开发态 Tab 黑匣子探针、`live-incident` 与沙箱锁/端口安全诊断

Status: implemented
Archived: 2026-12-30

## Problem

开发通道在真实交互与沙箱排障中存在两类断层：

1. **浏览器瞬态故障无从回看，排障需要人手串联五处事实**：用户交互中的 Tab 遇到转瞬即逝的 Toast / `[role="alert"]`（如「当前会话已被占用」）、非 2xx HTTP 请求或未捕获 JS 异常时，[scene-capture.mjs](../../../probes/analyze/scene-capture.ts) 另起无头页面无法复现用户当时操作态，`web.log` 也不含前端事件，多 Tab 亦缺端口标识；切回 Agent 排障只能手工拼接 `web.log`、`session-events` 与 `lsof`。
2. **沙箱下端口收割盲区与 `session.lock` 撞锁发现缺位**：[port-reclaim.mjs](../../../checks/lib/harness/port-reclaim.ts) 的 `ps` 调用在沙箱 `EPERM` 下无法区分「进程已死」与「权限被拒」，直接拒绝回收本仓端口；同时，脱离 [start-channel.mjs](../../../tools/channel/start-channel.ts) 启动锁的残余进程若仍持有 `<DSH_HOME>/sessions/**/session.lock`，新起 web 要到用户发消息才在浏览器撞错。

## Decision

在不修改 `vendor/dsh/` 与生产包 [packages/deep-research-pack/](../../../packages/deep-research-pack/AGENTS.md) 的前提下，落地五项边界清晰的设计决策：

1. **dev-only 黑匣子插件住 `tools/channel/dev-tab-diag/`，仅经 `--patch` overlay 挂载**：利用 DSH `app-boot` 对 `--patch` 绝对路径插件的原生加载与 `ctx.connection.fetch.register` / `ctx.webServer.register` / `webserver/index-inject` / `ctx.logger.exporter` 能力，在 [tools/channel/boot-run-body.sh](../../../tools/channel/boot-run-body.sh) 将 `dev-tab-diag`（`DSH_DEV_DIAG=1` 默认开，`=0` 零挂载）与 `MCP_PLAYWRIGHT` 独立拼入 `$STATE_DIR/dev-overlay.yml`，并登记进 [tools/README.md](../../../tools/README.md) parity 表与 [docs/policy.md](../../../docs/policy.md) 例外清单。客户端与 Host 事件统一经 [dev-blackbox.mjs](../../../checks/lib/channel/dev-blackbox.ts) 脱敏、限容与单备轮转。
2. **黑匣子日志按通道实例隔离在 `$STATE_DIR/dev-blackbox.jsonl`**：不向 `$DSH_HOME` 新增非产品目录，由 [runtime-clean-core.mjs](../../../checks/lib/channel/runtime-clean-core.ts) 的 `LIVE_CHANNEL_CHILD_NAMES` 与 [docs/contracts/runtime-layout.md](../../../docs/contracts/runtime-layout.md) 统一纳管（含单备 `dev-blackbox.jsonl.1`）。
3. **`session.lock` 只认 `lsof` 活 FD 持锁，启动前 fail-loud 而不盲杀**：依据 `vendor/dsh` `SessionWriteLease` 释放锁后故意保留 inode 文件的 POSIX `flock(2)` 语义，[session-lock-scan.mjs](../../../checks/lib/channel/session-lock-scan.ts) 绝不按磁盘文件存在判占，而是通过 `lsof +D <DSH_HOME>/sessions` 扫描活进程打开 FD 并关联 TCP LISTEN 端口；[check-session-locks.mjs](../../../tools/channel/check-session-locks.ts) 在 `boot-run-body.sh` 启动 `dsh` 前执行只读预检，发现冲突立即 fail-loud 报出 PID/端口/sessionId 与人手 `kill -TERM` 指引，绝不自动强杀或删除 `session.lock`，且显式拒绝 `~/.dsh`；`lsof` 不可用时降级为 `unverified` 并告警。
4. **`port-reclaim` 仅在 `ps` 报 `EPERM`/`EACCES` 时回退 `lsof` 强锚点核验**：[port-reclaim-policy.mjs](../../../checks/lib/harness/port-reclaim-policy.ts) 保持正常 `ps` 路径不变；仅当 `isPsPermissionError` 为真时回退 `lsof -p <pid> -nP -F pcnT`，要求同时命中目标监听端口与强 DSH 运行时句柄（`vendor/dsh/`、`dsh-native-`、`@deepseek-ai/dsh` 或隔离 `homeDir/profiles/`），仅有仓内 `cwd` 的无关进程继续拒杀。
5. **一键只读活态现场归 `probes/analyze/live-incident.ts`（`show` 面）**：聚合控制面与幽灵监听对照、`session.lock` 活持锁、`dev-blackbox`（`live-api` 优先 + 离线回退磁盘 jsonl）、活跃会话尾部（关联 `drt_<slug>`）与脱敏 `web.log` 尾部，严格锁定在隔离 home/state，不泄漏启动横幅 token。

## Alternatives considered

- **把黑匣子写进 `packages/deep-research-pack/` 生产客户端/Host**：污染生产包发布集与包体积，违反 dev/prod 边界，否决。
- **黑匣子日志落 `$DSH_HOME/logs/`**：`$DSH_HOME` 是跨 profile 持久 home（受双 home 与清理保护约束），按 `$STATE_DIR/dev-blackbox.jsonl` 落点天然跟随实例生命周期隔离，故不落 `$DSH_HOME`。
- **启动前自动 `SIGKILL` 持锁进程或在线删除 `session.lock`**：违反 [run-forms.md §7](../../../docs/contracts/run-forms.md#7-独立环境与多实例) 与 `channel-restart-selfheal` 否决纪律，且删除 `session.lock` 会破坏 `flock(2)` inode 互斥，故改为 fail-loud 发现 + 显式人手停止。
- **在 `port-reclaim` 回退中凡 `cwd` 在本仓的进程一律放行**：会误杀测试进程本身及仓内其它脚本，故必须要求目标监听端口 + 强 DSH 运行时句柄同时成立。

## Consequences

- 开发者与 Agent 可通过单条 `node probes/analyze/live-incident.ts` 获取浏览器瞬态故障、Host 告警、控制面幽灵进程与 `session.lock` 持锁全貌，且全链路强制脱敏 token/凭据。
- `boot-run-body.sh` 启动新 `dsh` 前可提前拦住脱账 `session.lock` 冲突，沙箱 `ps EPERM` 下 `port-reclaim` 不再拒绝回收本仓 DSH 端口。
- 残余边界：若运行环境完全禁用或缺失 `lsof`，`session.lock` 扫描与 `port-reclaim` 回退会显式降级为 `unverified`/拒杀并告警，不伪装成已验证。

## Verification

- 回归单测：`tests/run/harness/port-reclaim.spec.ts`（含 `ps EPERM` 正反例）、`tests/run/channel/session-lock-scan.spec.ts`、`tests/run/channel/dev-blackbox.spec.ts`、`tests/run/channel/dev-tab-diag-client.spec.ts`、`tests/run/channel/dev-tab-diag-plugin.spec.ts`、`tests/run/analyze/live-incident-core.spec.ts`、`tests/checks/test-infra/layering.test.ts`、`tests/checks/repo/scripts-typecheck.test.ts`。
- 真进程与真浏览器实证：
  - 常驻 e2e：`node checks/smoke/channel-start.e2e.ts`（14/14 场景全绿）；
  - 随需隔离真边界实证（临时 home + 真构建 `vendor/dsh/apps/cli/lib/bin.js` + 无头 Chromium 一次性验真）：`check-session-locks.mjs` 捕获真实 FD 持锁 PID/`sessionId`（exit 1）且进程退出后即使盘上保留 `session.lock` 仍复归 exit 0；`DSH_DEV_DIAG=1` 下标题前置 `[dr:<port>]`、DOM `[role="alert"]`/非 2xx fetch/JS 异常经脱敏进 `/api/dev-diag/snapshot` 与 `$STATE_DIR/dev-blackbox.jsonl` 并由 `live-incident.mjs` 无 token 泄漏回读；`DSH_DEV_DIAG=0` 互补对照组零挂载。
- 全仓门禁与静态检查：`pnpm verify`、`pnpm test`、`pnpm lint`、`pnpm docs:check` 全绿。
