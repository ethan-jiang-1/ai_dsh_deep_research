---
status: 已结
opened: 2027-01-01
---

# 推敲：vendor/dsh 升 0.4.0-rc.2 — deep-research-pack 迁移适配

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [毕业 Note](../../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)（毕业 Note 与卡关闭同变更落；业务验收 owner = 用户）
> 研究：[dsh-vendor-040rc2-migration](../research/dsh-vendor-040rc2-migration/README.md)

**问题与期望结果：** 用户已在 2027-01-01 明确授权把 `vendor/dsh` 从官方
`dsh-v0.3.0-rc.4` 升到官方 `dsh-v0.4.0-rc.2`，第一优先级是 deep-research-pack 在新 pin 上
仍能安装、挂载并完成研究；不是只改版本号。期望 5 个研究角色与 `research-worker` 真挂载，
研究侧栏、`/` 命令与 `@` 触发、WorkspaceFiles 读盘、MCP 自检和快照链路都有目标 pin 上的
实证，未跑项如实列明。

**当前情况（详见研究正文）：**

- 目标删了 workflow/Ralph 整族、workflow run card 与 `research-wave`；本包还有 1 个 worker、
  固定配方、专属守卫/探针、Lead allowlist 与大量测试/文档依赖它。本轮明确退场脚本扇出，
  改用 Lead 原生 subagent 并行派 N 个 `research-worker`；失去 typed per-cell receipt 与
  单 executor 对账必须写进模型指导、README、issue 历史与毕业 Note。旧会话可看不可续。
- `ctx.commandUi` 的定义搬到 `client-commands`、`inputTriggers` 服务搬到
  `client-input-trigger`；两个旧 UI 包不再既管类型又管服务。新包只作 devDep +
  `dsh.client.inject`，不加 peer。客户端 Cordis 关联键 `.` → `:` 同批清零。
- Workspace 升 v3：只有 `workspaceId` 识别 workspace，目录只作主目录/cwd，多个 workspace
  可共享目录，只给 cwd 建会话不再自动归属。本包启动只存/比路径、客户端也按路径判成员，
  会把 Lead 建到同目录别的 workspace 或丢失上次会话。启动设置需持久化 id 并优先按 id 恢复。
  v3 还让 `runtime-clean-core` 把缺 `.path` 的正常记录误判为悬空，`--prune-home --yes`
  会裁掉 workspace 登记；必须修成识别 v3 且未知版本 fail-closed 不删。
- WorkspaceFiles 六个 RPC 改为 `(sessionId, { path, hostId? }, ...)` 且路径必须绝对；本包
  所有读盘调用与夹具必须集中改成新签名。运行时新增的 `dsh-util-workspace-path` 需内联进
  client bundle。本轮不扩展 remote exec-host（本包自建文件地址/右栏 tab 也无 hostId 面），
  只发本地请求并写清 Known Limitations。
- 目标还改了 compaction 默认尾形、会话搜索服务拆面、`sdk-preset` 的组合/默认 preset 语义、
  客户端 slots/API 与若干测试夹具。根依赖还要把整个 pi 家族对齐到 1.11.0，不能只改
  `@earendil-works/pi-ai` 版本号。
- **回滚边界比旧轮更硬**：升级后 workspace Session 首回合会写 `environment/change`，旧进程
  拒绝含该事件的新 Session 日志。因此回滚备份必须包含相关 stores 与 `sessions/`，不能只备份
  `workspace.json` / `schedule.json`。

**未决问题：** 研究层面无阻塞。真模型重录、MCP T1–T3、v2→v3 升级与隔离回滚演练、L4-lite
属于实施后的实跑证据；若环境阻断，只能按未跑记账，不能拿静态绿替代。当前不动正在服务
3080 的 `runtime/harness-home`，所有启动/升级演练走隔离 home。

**下一步：** 按研究方案的顺序实施：先 pin/依赖与构建，再拆 workflow 活动面，随后客户端、
Workspace v3/文件读面、清理器与机械面；完成后跑全档证据、写毕业 Note、归档本卡与研究题。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 = [client-ui](../../../docs/contracts/client-ui.md)、
  [presets](../../../docs/contracts/presets.md)、[data-model](../../../docs/contracts/data-model.md)、
  [release](../../../docs/contracts/release.md)；上一轮 [0.3.0-rc.4 升 pin Note](../../../notes/archived/process/2026-12-18-vendor-pin-bump-030rc4.md)
  是流程先例，本轮新 Note 接替“现行”。活跃 Note 中会同时收口：
  [single-entry-preset-surface](../../../notes/implemented/feature/2026-12-06-single-entry-preset-surface.md)、
  [worker-profiles](../../../notes/implemented/architecture/2026-11-11-worker-profiles.md)、
  [wave-execution-lens-fanout](../../../notes/archived/architecture/2026-11-10-wave-execution-lens-fanout.md)、
  [strategy-projection](../../../notes/implemented/architecture/2026-11-11-strategy-projection.md)、
  [runtime-compaction-anchor-and-hard-guards](../../../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)。
  未发现与“官方 pin 升级、插件先保挂载”相冲突的现行否决；
  `notes/rejected/architecture/2026-09-30-workflow-adoption.md` 的主通道否决仍有效，但其中
  “受控内线已落地”因上游删除原语改为退场，毕业 Note 负责接替，不改写冻结归档。
- **重议条件：** 如果用户要求保留同质脚本扇出、remote exec-host 或同目录多 workspace 的
  独立研究侧栏，另开 issue；不塞进本轮兼容迁移。

## 方案与取舍

1. **pin 与依赖**：官方 tag/子模块零改动；pin/engines/peer/README/生成物同 diff。根
   `pnpm-workspace.yaml` 的 pi-ai override/patch、八包版本与 release-age 豁免对齐 1.11.0；
   对照实际闭包处理目标新增安全 override，root install → vendor frozen install → clean build。
2. **workflow 活动面退场**：删 worker、配方、专属 guards/probe、活动文案和路由；
   `research-worker` 改由 Lead 原生并行派发。保留研究图 waves 拓扑、历史 plan 的
   `strategy-core` / `protocol-audit` 读侧识别，以及本包自己的历史 `spawn_teammate`/worker
   标签呈现；不声称恢复已删的 workflow run card。
3. **Workspace 身份**：启动设置增加可选 `workspaceId`（旧文件仍可读），优先按 id 恢复并使用
   其默认环境主目录；客户端成员判断改读 `sessionIds`，创建新研究取真实 workspaceId。
   研究侧栏仍以目录为选择单位，同目录多个上游 workspace 的限制写进 `client-ui.md`。
4. **清理/首启安全**：`runtime-clean-core` 与 product-boot 改读 v3 环境/资源；未知版本、坏环境、
   无法枚举 session 时只保留不删。v3 fixture、旧 v2 fixture 与未知版本负例同批落地，先有
   dry-run 再有 destructive prune。
5. **客户端/文件面**：迁到新命令/触发包与冒号键，替换旧 UI devDeps；WorkspaceFiles 适配集中
   取根、拼绝对路径、无根 fail-loud，更新所有假件；util 内联并登记 peer 理由。补
   `SidebarSectionOwnerProps.collapsed`、`WorkspaceView.defaultEnvironmentId` 与右栏 controller
   参数等编译断点。
6. **搜索/压缩等机械面**：两份补丁把 `session-search-sqlite` 钉成内存索引并重述目标 warmup；
   compaction 保持旧尾形（`retainTail: true`）与 `thresholdRatio: 0.6`，用模型矩阵记录新校验
   的支持边界；MCP 以目标 sdk-preset 的 6 个 preset/worker patch、default=lead 与未知 preset
   拒绝做断言。
7. **证据与收口**：构建 → L0 → L1 真挂载/真实子代理 allowlist → L2（含 v2 fixture 升 v3）
   → client-load 真浏览器 `/`、`@`、会话成员 → MCP T0–T3 → 事件层真模型重录五角色 →
   L4-lite；再写毕业 Note、更新活跃 Note、升 0.5.4 并重导 `_dist`。快照 `codeAnchor` 只用
   实际被装配的本仓 commit，先做本地 commit，未获授权不 push/tag。

**输掉的方案：** ① 自写 workflow 替代引擎/调度器——本轮会变成新产品编排与真模型验收，
超出兼容迁移，另票；② 只改 pin/engines 或只删几个 workflow 测试——bundle 行、Workspace v3、
RPC 与客户端类型会直接挂；③ 只给 WorkspaceFiles 传本地 path、不给 hostId 但宣称支持远端——
文件地址/右栏也未升级，会得到半支持；④ 把未知 storage 版本当空/删记录——升级后可能静默
清掉用户 workspace，不可接受。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：pack `engines.dsh` 与 peer、`presets/lead.patch.yml` allowlist、
  `dsh.client.inject`/`tsdown.config.ts`、`deep-research/settings.json` 的 `workspaceId` 与
  workspace v3 的 `defaultEnvironmentId`/environment resources、WorkspaceFiles location、
  `session-search-sqlite` 两份 patch、`sdk-preset` preset roster、snapshot `codeAnchor`。
- 读取方：`pnpm verify`、`pnpm test`/`typecheck`、pack 合同与 L1、product-boot/lifecycle、
  client-load 真浏览器、MCP doctor/contract、snapshot replay、责任人手工升级/回滚演练。
- 坏输入：未知 workspace storage 版本/无法解析环境/无法枚举 session → 只保留不删；
  WorkspaceFiles 无绝对根或仍相对 → fail-loud；不存在/default 未挂载的 preset → 拒绝；
  `session-search-sqlite` 丢 config 键或写持久 cache → 合同/补丁测试红；`codeAnchor` 不是
  实际装配 commit → 不允许重录为绿。
- 旧形态：v2 workspace store 自动升 v3（回滚恢复 store+sessions）；v2 启动 settings 无 id
  仍可读并按路径首升后写 id；历史 workflow plan 保持读侧审计，历史会话可读但旧 preset
  不可续；v3 单向性不做兼容 shim。
- 反证：`runtime-clean-core` 的 v2/v3/未知版本负例、startup 同目录双 workspace 测试、
  WorkspaceFiles 无根/相对/切目录负例、真实 Lead allowlist 的 worker 正例与 wave/method-editor
  拒绝、client-load 对 `/` 候选与 `@` 候选的真实 DOM 断言、v2 fixture 的 product-boot 升级
  断言。

## 验收标准

1. `vendor/dsh` 精确官方 `dsh-v0.4.0-rc.2`（`29eacede0b60be1d4943f53ab40854d55a207ffd`），
   工作树零修改；pin/engines/peer/根与 pack 文档/生成物一致，范围覆盖本 minor rc 与 final。
2. 根与 vendor 依赖闭包按目标 pin 对齐：pi 家族 1.11.0 与 patch/豁免齐；root/vendor frozen
   install、`bash tools/build/vendor-build.sh --clean`、`pnpm build` 通过。
3. 本包 patch 全部命中目标组合，42 个当前 id 只删不存在的 `ui-workflow-run`；客户端行已由
   标准 web-app 提供，不重复插入；`session-search-sqlite` 两份 config 完整且索引只在内存。
4. 没有活动 workflow 执行/路由/配方/专属守卫或 `research-wave` 授权；5 角色 + 1 worker 挂载，
   Lead 的真实 allowlist 能解析/启动 `research-worker`，`method-editor`/wave 被拒；原生并行
   替代与能力退场写入 skills、README、合同和 Note；旧 plan 读侧审计不假红。
5. Workspace v3 下 Leads 按 `workspaceId` 建立/恢复；同目录多 workspace 时保存 id 命中正确
   归属；启动 settings、客户端成员判定、运行时清理与首启 fixture 不再把路径当身份。
6. WorkspaceFiles 所有调用使用绝对 location；无根/相对明确失败；util 已内联且 peer 登记正确；
   客户端命令/触发、冒号键、`collapsed`、`defaultEnvironmentId`、右栏 controller 参数全部
   `typecheck` 通过；`client-load` 的真实 `/`、`@` 与会话成员证据绿。
7. `runtime-clean` 的 v2/v3/未知版本测试与 dry-run 证明不误删；product-boot 的 v2 fixture
   原地升 v3 后保留 id/title/order/资源路径、Lead 归入该 workspace、无重复记录。
8. L0 全档（verify/test/typecheck/lint/dup/docs/release）绿；L1、L2、MCP T0–T3 实跑通过或
   逐项把阻断写清；快照 B 按 bumping skill 真模型重录五个 research-face 角色并更新
   `codeAnchor`，A/B 回放绿；L4-lite 按实际证据记录，不能以 cwd-only 代替 workspace 归属证明。
9. 隔离 home 的旧 0.5.3 profile + v2 store 原地升级、过一回合、停进程、恢复包含 sessions 的
   整份备份到旧版环境的演练成功（旧版插件/Lead 可开，升级后 log 可读）；或如实记录未跑。
10. 版本 0.5.4、`_dist` 重导出、生成物与活跃 Note 更新；毕业 Note 写全 54 篇指南处置、破坏面、
    证据与未跑项；本卡与研究题按默认闭环归档。

## 关闭条件

- 验收 1–10 有实测证据或逐项如实标注未跑/阻断；业务验收归用户，技术证据归 agent。
- 毕业 Note 与当前事实更新、版本/制品、issue 与研究题归档同变更完成；不把“未跑”写成通过。

## 关闭记录（2027-01-01）

- 实施与证据：见 [毕业 Note](../../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)。L0（verify/typecheck/lint/dup/release:check/test 3572）、L1 真挂载、L2 lifecycle/product-boot、client-load 真浏览器、MCP T1–T3、五角色真模型快照 A/B、L4-lite 均通过；compaction 矩阵支持边界已写入 Note。
- 未跑：旧 0.5.3 profile + v2 store 的完整旧版回滚闭环。本机只有 DSH 0.4.0-rc.2 与旧 tarball，0.5.3 在隔离 home 被 `engines.dsh` 拒绝安装并回滚事务，无 DSH 0.3.0-rc.4 可执行物；替代证据 = `product-boot.entry` 的 v2→v3 原地升级与启动设置补写，不冒充完整回滚通过。
- 业务验收 owner = 用户；技术证据归 agent。
