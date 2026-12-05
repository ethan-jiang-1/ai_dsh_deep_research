---
status: 已结
opened: 2026-12-05
---

# 推敲：借鉴开发态 Tab 黑匣子探针与沙箱安全锁诊断机制

> 立卡：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做（已落地） ｜ 可关闭：是
> 去向：implemented — [dev-tab-blackbox-and-lock-diagnostics Note](../../../notes/implemented/process/2026-12-05-dev-tab-blackbox-and-lock-diagnostics.md)
> 来源参考：兄弟仓 `ai_dsh_assitant` 已结卡 `261205-generic-dev-tab-incident-probe.md` 与 `261205-dev-single-instance-and-lock-contention-mechanism.md`

**问题与期望结果：** 对比兄弟仓 `ai_dsh_assitant` 沉淀的两套开发期机制，识别本仓（`ai_dsh_deep_research`）已覆盖部分与真实缺口，沉淀一版**贴合本仓架构、三面边界与双 home 铁律**的可借鉴方案留存待议：
1. **现场黑匣子与单命令活态诊断（缺口明显，值得借鉴）**：本仓已有 `run-driver` / `session-events` / `scene-capture` / `run-trajectory`，但 `scene-capture` 是临时另起无头浏览器访问 URL，无法捕获用户在**自己交互中的浏览器 Tab** 刚遇到并消散的 Toast/`role="alert"` 弹窗（如「当前会话已被占用」）、非 2xx 请求或 JS 未捕获异常；切回 Agent 询问「刚才页面发生了什么」时，仍需人工串联 `web.log`、`session-events`、`lsof` 与端口检查。
2. **启动单实例锁与沙箱安全进程/锁校验（部分已覆盖，两处补强值得借鉴）**：本仓通道启动锁（`start-channel.mjs` + `start-lock.mjs`）与进程组静默探测（`kill(-pgid, 0)`，BUG-346）已比兄弟仓旧实现更严格，且本仓明确拒绝自动接管/盲杀进程；但仍存在两处实缺口——`port-reclaim.mjs` 仍单点依赖 `/bin/ps`（沙箱 `EPERM` 下拒绝回收自身端口），且全仓缺乏对 `DSH_HOME/sessions/**/session.lock` 持锁者的扫描与启动前撞锁预警。

**当前情况：** 已完成两张来源卡与本仓现有机制的逐项核对（见下节对照表）；暂未改动任何运行代码、测试或文档，仅在 `_backlog/issues/` 留存本设计备忘。
**未决问题（已由 owner 拍板落地）：**
1. 排期与范围：按方向 B（`port-reclaim` 沙箱 `EPERM` 回退 + `session.lock` 启动前撞锁预警）→ 方向 A（`dev-tab-diag` 黑匣子 + `live-incident` 只读探针）两片连续全量交付；
2. dev-only 黑匣子日志落点：选定 **`$STATE_DIR/dev-blackbox.jsonl`**（含单备 `.1`，随实例控制面隔离并纳管进 `runtime-layout.md` / `runtime-clean-core.mjs`），不向 `$DSH_HOME` 新建非产品目录；
3. dev-only 黑匣子插件归属：选定 **`tools/channel/dev-tab-diag/`**（非面驱动，经 `dev-overlay.yml` `--patch` 注入，`DSH_DEV_DIAG=1` 默认开启、`=0` 关闭），并在 `tools/README.md` parity 表与 `docs/policy.md` 同步登记。

**下一步：** 已完成双方向落地、真进程/真浏览器实证、文档与索引同步、Note 沉淀，随同变更归档至 `settled_issues/`。

---

## 与本仓现有机制的对照（不重复造轮子）

### 1. 历史 ADR 与本仓既有边界核对（二步找法）

- 已核 [`docs/contracts/run-forms.md`](../../../docs/contracts/run-forms.md) §7（多实例与启动锁）、[`docs/guides/run-ops.md`](../../../docs/guides/run-ops.md) §0.1 / §9、[`docs/contracts/runtime-layout.md`](../../../docs/contracts/runtime-layout.md)、[`docs/policy.md`](../../../docs/policy.md) 三面合同、[`tools/README.md`](../../../tools/README.md) parity 表与 [`notes/rejected/process/2026-10-12-channel-restart-selfheal.md`](../../../notes/rejected/process/2026-10-12-channel-restart-selfheal.md)。
- 必须遵守的本仓红线：
  1. **`vendor/dsh/` 绝对只读**，且不得向生产 [`packages/deep-research-pack/cordis.patch.yml`](../../../packages/deep-research-pack/cordis.patch.yml) 或生产 `src/client/` 塞入实验/调试代码；
  2. **dev-only 插件只能走 `--patch "$DEV_OVERLAY"`**（[`tools/channel/boot-run-body.sh`](../../../tools/channel/boot-run-body.sh) 已具此机制），且新增 dev-only 差异必须登记到 [`tools/README.md`](../../../tools/README.md) 的 parity 表（`dev-parity` 门禁把守）；
  3. **三面职责分离**（[`docs/policy.md`](../../../docs/policy.md)）：只读活态诊断入口归 `probes/analyze/`（`show` 面，须带六字段头注并刷新 `probes/INDEX.generated.md`），启动前检/清理归 `tools/channel/`（`operate` 面），共享纯函数归 `checks/lib/`；
  4. **严格双 home 隔离 + 拒绝盲杀/自动抢锁**：绝不触碰 `~/.dsh`；延续 [`start-channel.mjs`](../../../tools/channel/start-channel.mjs) 与 `run-forms.md §7` 原则——不自动接管 `channel-start.lock`，不盲杀未确认身份或可能仍在写日志尾部的进程（`BUG-007`）。

### 2. 逐项对照：已有 vs 缺口 vs 明确不借

| 能力点 | 来源卡做法 | 本仓现状 | 判定 |
|---|---|---|---|
| **通道启动锁与进程组静默探测** | `instance.mjs` 账本 + `ps` 判活（补 `EPERM` → `lsof` 回退） | [`start-channel.mjs`](../../../tools/channel/start-channel.mjs) + [`start-lock.mjs`](../../../checks/lib/channel/start-lock.mjs) 已用双原子锁目录覆盖全生命期，且进程组静默已改用 `kill(-pgid, 0)` 避开 `/bin/ps` `EPERM`（`BUG-346`） | **本仓已更强，不借账本机制** |
| **启动前自动强杀持锁进程** | `start.sh` 调 `--stop-home-holders` 自动清理脱账进程 | `run-forms.md §7` 与 `channel-restart-selfheal` 明确禁止盲杀与自动接管锁（防截断在飞日志尾部 `BUG-007`） | **不借自动强杀；改为 fail-loud 发现 + 显式人手命令** |
| **dev-only 浏览器 ↔ Host 黑匣子** | 独立零依赖 `@dsh-dev/tab-diag` 经 dev overlay 挂载：捕获 `[role="alert"]`/Toast、非 2xx、JS 异常、Cordis `WARN/ERROR`，标题加 `[<tag>:<port>]` | `scene-capture.mjs` 仅能事后另起无头 Chrome 抓新页，看不到用户交互 Tab 刚弹完的 Toast 与 JS 报错；`web.log` 无前端事件；Tab 无端口标签 | **值得借鉴（核心缺口）** |
| **单命令活态现场探针** | `dev-tab-probe` / `--live`：一屏输出进程/端口、`session.lock` 持锁、黑匣子快照、活跃会话尾部与 `web.log` | 现需人手串联 `run-driver url` + `web.log` + `bundle-sessions` + `session-events` + 手敲 `lsof` | **值得借鉴（合入 `probes/analyze/`）** |
| **`session.lock` 持锁扫描与撞锁预警** | `lsof +D <home>` 扫 `sessions/**/session.lock`，识别 `session/writer-held` 冲突 PID/端口 | 全仓仅 `client-load.entry.mjs` 忽略路径时提到 `session.lock`，无持锁诊断与启动前发现 | **值得借鉴（诊断 + `boot-run` 启动前警告/阻断）** |
| **端口收割器沙箱 `ps EPERM` 回退** | `verifyPidIsDshInstance` 在 `ps` 报 `EPERM` 时回退 `lsof` 句柄 + 监听端口校验 | [`checks/lib/harness/port-reclaim.mjs`](../../../checks/lib/harness/port-reclaim.mjs) 的 `commandOf` 仍单点调 `ps`，`EPERM` 时直接拒绝回收本仓端口 | **值得借鉴（精准修复潜伏沙箱脆点）** |

---

## 方案与取舍（拟借鉴设计）

拆为两个可独立落地的方向：

### 方向 A：开发态 Tab 黑匣子与一键活态现场探针（`dev-tab-diag` + `probes/analyze/`）

1. **零业务耦合的 dev-only 黑匣子插件（`tools/channel/dev-tab-diag/`）**：
   - 仅在 [`tools/channel/boot-run-body.sh`](../../../tools/channel/boot-run-body.sh) 生成的 `$STATE_DIR/dev-overlay.yml` 中注入（可用 `DSH_DEV_DIAG=0` 关闭），绝不进入 `packages/deep-research-pack/` 或 `cordis.patch.yml`。
   - **客户端**：`MutationObserver` 捕获 `[role="alert"]`、错误态 `[role="status"]` 与 Toast 文案；包装 `fetch` 记录非 2xx；监听 `window.error` / `unhandledrejection`；读取当前 URL/会话 ID 并在 `document.title` 前置 `[dr:<port>]`（或 `[dev:<port>]`）以便多 Tab 辨识；所有文本按 token / Bearer / `sk-` / `apiKey` 规则脱敏后 POST `/api/dev-diag/event`，失败静默降级不阻塞正常研究对话。
   - **服务端**：注册 Cordis logger exporter 采集 `WARN`/`ERROR`，与客户端事件共同写入内存环形缓冲 + 轮转 jsonl 日志（落点待拍板：`$STATE_DIR/dev-blackbox.jsonl` 或 `$DSH_HOME/logs/dev-blackbox.jsonl`），并提供受 DSH 鉴权保护的只读端点 `GET /api/dev-diag/snapshot`。
   - **合规同步**：在 [`tools/README.md`](../../../tools/README.md) parity 表新增「dev-only 黑匣子诊断行（`allow-diff`）」并在 [`docs/policy.md`](../../../docs/policy.md) 登记非面插件例外。
2. **只读活态现场探针（暂定 `probes/analyze/live-incident.mjs`，纯解析核放 `checks/lib/analyze/`）**：
   - **严格 scoped 到当前隔离 home/state**（`DSH_DEV_HOME` / `runtime/harness-home` 与 `DSH_RUN_STATE_DIR` / `runtime/smoke-workspace`；兼容 `runtime/instances/<name>/`），绝不读取 `~/.dsh`。
   - 一屏聚合：① `run-driver.pid` / `channel-start.lock` / `web.log` 与 `lsof` 实际监听进程对照（标出脱离 supervisor 的幽灵进程）；② `<DSH_HOME>/sessions/**/session.lock` 持锁 PID、端口与冲突告警；③ `/api/dev-diag/snapshot` + `dev-blackbox.jsonl` 最近前端报错/Toast/Host 警告；④ 最近活跃会话尾部摘要（复用 `checks/lib/shared/session-log.mjs`）+ `web.log` 尾部；⑤ 可选通过 `research-projection` / `bundle-sessions` 把 `sessionId` 映射为研究 `drt_<slug>` 与阶段。

### 方向 B：`port-reclaim` 沙箱 `EPERM` 回退与 `session.lock` 撞锁发现

1. **修复 [`checks/lib/harness/port-reclaim.mjs`](../../../checks/lib/harness/port-reclaim.mjs) 的 `ps EPERM` 盲区**：
   - 当 `ps -o command= -p <pid>` 正常返回时保持现有 `isOwnListener(command)` 校验不变；
   - 仅当 `ps` 因沙箱权限（`EPERM` / `Operation not permitted`）失败时，回退至 `lsof -p <pid> -Fn` + 监听端口校验——确认该 PID 确实持有本仓路径 / `vendor/dsh` / `dsh-native-` 句柄且正在监听目标端口后才允许回收，否则仍拒绝误杀无关进程。
2. **启动前 `session.lock` 脱账持锁检查（fail-loud，不自动盲杀）**：
   - 在 `boot-run-body.sh` / `run-driver.mjs` 启动新 `dsh` 前（已过 `channel-start.lock` 但尚未起 web 时），复用 `lsof +D <DSH_HOME>` 检查是否存在仍打开 `<DSH_HOME>/sessions/**/session.lock` 的活进程：
     - 若存在，fail-loud 打印持锁 PID、端口、关联会话 ID 与明确的人工/显式停止指令（不静默覆盖启动，也不未经确认自动 `SIGKILL`），避免新起页面一发消息才在浏览器撞出「当前会话已被占用」。

### 取舍说明

- **不借「双写实例账本 `runtime/state/start/instance-*.json`」**：本仓已由 [`start-channel.mjs`](../../../tools/channel/start-channel.mjs) + `runtime/smoke-workspace/` + `runtime/instances/<name>/` 管理通道身份，再加第二份实例账本会制造双事实源。
- **不借「启动脚本默认自动杀掉旧持锁进程」**：遵循 `run-forms.md §7` 与 `BUG-007` 教训，先报清真相再由人或显式命令决定停止，避免误截断正在写的 `drt_*` 研究会话。

---

## 验收标准（待排期时细化）

- 若启用方向 A：
  1. 启用 dev overlay 后，页面标题出现端口标识，浏览器触发 `[role="alert"]` / 非 2xx fetch / JS 异常时 `/api/dev-diag/snapshot` 与 jsonl 日志均记录脱敏事件；关闭开关（`DSH_DEV_DIAG=0`）时零挂载。
  2. 生产包 `packages/deep-research-pack/`、`cordis.patch.yml` 与客户端构建产物体积零增长；`pnpm verify`（含 `dev-parity`、`probe-registry`、`runtime-layout`）全绿。
  3. 无头浏览器/隔离 temp home 测试覆盖黑匣子捕获与 `live-incident` 跨进程脱敏回读。
- 若启用方向 B：
  1. 在模拟 `/bin/ps` 返回 `Operation not permitted`（`EPERM`）的测试夹具下，`port-reclaim` 能准确识别本仓 `dsh` 监听进程，同时对无关进程（如当前测试进程 PID）继续拒绝误杀。
  2. 隔离 temp home 下存在脱账进程持有 `session.lock` 时，`live-incident` 与启动前检查能准确报出持锁 PID 与会话 ID，且绝不触碰 `~/.dsh`。

## 关闭条件

- 已由 owner 拍板采纳方向 B + 方向 A 全量交付（连同文档/parity/索引/Note 与真进程、真浏览器实证），随同变更归档；审查 = 独立上下文 `Delivery Reviewer` 对抗复核。
