# Agent Note: 交付回执旧形自愈（用户「修回执」入口 + Lead 窄工具）

Status: implemented

## Problem

2027-01-01 的「赛默飞公司详细调研」终稿页报「交付回执格式不兼容或已损坏」：`drt_thermo-fisher/delivered.json` 的 `present.path` 是旧版 Lead 手写的 `final/report-v1.html`，不在 `decodeDeliveredReceipt` 认可的终稿族（`final/vN.md` / `readable-vN.md` / `brief-vN.json`）。报告本身可读，但 Lead 用 `edit`/`apply_patch` 修回执被 `ops-artifact-readonly` 挡住、会话无 shell，用户只能开终端粘命令。

产品的期望不是给 Lead 放权，而是：**红错面上要有一个用户看得见、点得了、点了有效的恢复动作**；同一条自愈能力也要让 Harness 里的 Lead 能走。原始证据与取舍见归档卡 [2027-01-01-delivery-receipt-self-heal](../../../_backlog/_archived/settled_issues/2027-01-01-delivery-receipt-self-heal.md)。

## Decision

1. **纯修复核**（[final-target.ts](../../../packages/deep-research-pack/src/lib/run/internal/final-target.ts) 的 `repairDeliveredReceipt`，由 [bundle.ts](../../../packages/deep-research-pack/src/lib/run/bundle.ts) re-export）：只处理「回执可解析、`decodeDeliveredReceipt` 唯一失败原因是 `present.path` 不在终稿族、`present.version`/`final.version` 指向盘上实际存在的 `final/vN.md`」这一种旧形；只把 `present.path` 改成 `<bundleDir>/final/vN.md` 后重跑原解码器。不创建回执，不改 `gate` / `acceptedAt` / version；其余非法形仍 unrepairable。
2. **Host 共享核**（[delivery-receipt-repair.ts](../../../packages/deep-research-pack/src/host/delivery-receipt-repair.ts)）：从 cwd 内的 bundle 读 `delivered.json`、列 `final/vN.md`、调纯核、原子写、回读原解码器复验。
3. **用户出口**：`/research-repair-receipt <bundle>` host command（通过 [optional-command.ts](../../../packages/deep-research-pack/src/host/optional-command.ts) 与 `/research-defaults` 共用可选注册器）。研究状态页的回执红错旁出现「修回执」按钮；左侧「研究档案」损坏回执的悬停卡也出同款按钮，行菜单同步加入口。两个观察面经 [receipt-repair.ts](../../../packages/deep-research-pack/src/client/contract/receipt-repair.ts) 的跨面信号 `notifyReceiptRepaired` 一起重扫（否则会一面已好、另一面还红）。失败反馈给原因与下一步（重新扫描 / 交给 Lead）。
4. **Lead 窄工具**：`repair_delivered_receipt`（[repair-receipt-tool.ts](../../../packages/deep-research-pack/src/host/research-tools/repair-receipt-tool.ts)，只挂 lead 模式）走同一 host 核；仅顶层 Lead 可调，同样不改 gate/acceptedAt。
5. **不动边界**：通用 `write/edit/apply_patch` 仍被 `ops-artifact-readonly` 拦；不新增 bash/shell；不放宽 `sandbox_permissions`；不把 `run-accept` 搬进插件。

## Alternatives considered

- **读面兼容旧形（不写盘）** / 只放宽 `decodeDeliveredReceipt`：会放低整张回执的 schema 严格性、掩盖其它损坏；不选。
- **直接给 Lead write 权限 / 加 bash / 走审批**：会把「AI 不得自证已交付」的护栏整条绕开；且 `sandbox_permissions` 已被 guard 一律阻断，`run-accept` 也不在发行包里；不选。
- **把完整 `run-accept` 做进插件**：能治「没有审计工具」的根，但本轮旧 bundle 的预检本身多红、工程大；留后续。`run-accept` 仍是开发/操作侧工具。

## Verification

- **真实 UI 验证（2027-01-01）**：重建并重启 3083 通道后，在「赛默飞公司详细调研」打开「分屏看状态」→ 点红错旁的「修回执」→ 反馈 `已修好交付回执：drt_thermo-fisher/final/v1.md`、出现已交付徽标、修回执按钮消失、「研究档案」的异常行随跨面重扫消失（count 2→1）。磁盘 `delivered.json` 的 `present.path` 由 `final/report-v1.html` 变为 `final/v1.md`，`decodeDeliveredReceipt` 由 false→true；其余字段**解析值**逐值相等（重新序列化会规范 JSON 空白；前后副本在 runtime/tmp 留证）。
- **回归**：`tests/run/gates/receipt-repair.spec.ts`（纯核正反例）、`tests/pack/contract/receipt-repair-host.spec.ts`（真实落盘 + archive 前缀 + 坏 JSON/坏版本）、`tests/cockpit/client/receipt-repair.spec.ts`（命令文本收窄/反馈/跨工作区 carrier）、`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`（点按钮 → 重扫 → 已交付；unrepairable 不伪造；「交给 Lead 查看」预填）、`tests/cockpit/client/runs-view-ownership.spec.ts`（档案菜单「修回执」）、`tests/pack/contract/research-tools.spec.ts`（Lead 工具可用、analyst 被拒）。
- **门禁**：`pnpm verify`、`pnpm test`（389 文件 / 3,580 用例全 pass）、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm docs:check`、`pnpm release:check` 全绿；0.5.3 的 `_dist` 同源重建。`pnpm release:check` 的 `tag=0.5.2` 是 HEAD 尚未打 0.5.3 tag 的发布前态（`release-version` 允许同版本温度差）。
- **快照 / 真实入口**：`snapshot-replay.entry --read-only --layers a,b` ALL PASS（5 场景；`--refresh-sidecars --why <本 Note>` 只新增 lead 第 41 个工具 `repair_delivered_receipt` 的 schema 与 `lastRewrite`）；`client-load.entry` ALL PASS、`lifecycle.entry` ALL PASS、`release.entry` ALL PASS、`product-boot.entry` GREEN。
- **双轴独立审查（Fresh-Context Spec + Standards）**：Spec 0 Blocker / 3 Major / 2 Minor，Standards 0 Blocker / 2 Major / 4 Minor。Major 全清：补刷 tool-schema 快照侧车并复跑 snapshot-replay；unrepairable 改为可点「交给 Lead 查看」预填（`inputActions`），加断言；多工作区 orphan 修回执用 `anchorSessionId`（`receiptRepairCarrierOf`）并由回归钉住；tool description 的 scope 措辞对齐实际。另清 async 跨会话 stale guard、写前 pre-image + 复验失败回滚、把「只改 present.path」的宣称限定为解析值级。未改 model-visible manual（改它会要求重录场景）；模型经 tool schema 发现该工具，合同页已记。

## Consequences

- 用户看到回执红错即可一键修；Lead 也能在无终端时调用同核，不再把用户逼到终端。
- 只救这一种已知旧形，不能顺手修任意回执（仍按原解码器红）；`gate` 与 `acceptedAt` 的真实性不变。
- `research-workspace/drt_thermo-fisher/delivered.json` 已被真实验证修好（用户的研究数据）；`manifest.json` 与旧 `fix-delivery.sh` 未动（它们不是本轮红错来源）。
- 下一次回执损坏不是这种形时，UI 会给出原因与下一步，但不会自动修——这正是希望的行为边界。
