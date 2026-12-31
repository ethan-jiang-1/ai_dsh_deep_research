---
status: 已结
opened: 2027-01-01
---

# 推敲：交付回执损坏后 Lead 没有可用的自愈通道

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/feature/2027-01-01-delivery-receipt-self-heal.md)（业务验收：用户）

**问题与期望结果：** 2027-01-01「赛默飞公司详细调研」会话里，终稿页报「交付回执格式不兼容或已损坏」。Lead 定位到 `drt_thermo-fisher/delivered.json` 的 `present.path` 写成了 `drt_thermo-fisher/final/report-v1.html`（不属于 `final/vN.md` / `readable-vN.md` / `brief-vN.json` 终稿族）；但 `edit` / `apply_patch` 修它被 `[guard:ops-artifact-readonly]` 拒绝，会话里又没有 shell 可跑 `run-accept`。用户要的是**插件/Lead 自身有这条自愈能力**，否则装好 Harness 后遇到同类 run 就处理不了，只能靠用户开终端。期望：这种已知的交付回执损坏，能在会话内被合法修好，或按契约明确降级，不依赖用户手工改盘。

**用户澄清（2027-01-01）——这是产品诉求，不是开发者便利：** 最终用户看到界面上明晃晃的红错，产品就必须在**同一个红错面**给出用户看得见、点得了、点了有效的恢复出口（如「修回执」「重新验收」「重跑」）。不能只说「报告仍可读」，不能把出路放在开发者终端里，也不能只有拿到 root/仓库权限的会话才修得了。**凡是暴露给用户的错误，都要配一个用户能做的一招；修不了时也要明说下一步。** 「重跑」是兜底之一，不是唯一形态。

**当前情况：**

- 坏回执：`research-workspace/drt_thermo-fisher/delivered.json` 的 `present.path = drt_thermo-fisher/final/report-v1.html`；`decodeDeliveredReceipt` 报 `delivered.json present.path must belong to drt_<slug>/ final family`。报告 / 读者版 / 证据都在；`final/v1.md` 与 `final/readable-v1.md` 可读。
- 来历：这份回执是 2026-12-10 Lead 为「把 HTML 列进终稿」手写的（含 `manifest.json`）；`ops-artifact-readonly` 护栏是 2026-12-29 的 `260a6282` 才引入的。**先有手写、后设护栏**，于是成了现在「拦住了修的人」的旧债。按 [手册](../../../packages/deep-research-pack/content/manual.md) 的回执三态，只有安装包、没有审计工具时本不该手造 `delivered.json`（应写 `run.md` 的 `delivered:` + journal 的 `no machine audit (install-only)`）；「操作侧 run-accept」只存在于仓库 `checks/`，不在发布包 `files` 白名单里。
- 会话内实测：`edit`、`apply_patch` 删改均被 `OPS_ARTIFACT_BARE_WRITE` 拦下（seq 1238/1244）；最后一次 request header 的工具表无 `bash`/`shell`（有文件读写、检索、subagent、Playwright MCP 等）；Playwright 当天首次调用也因 `~/Library/Caches/ms-playwright-mcp` `EPERM` 失败。它确实没有一条合法的修盘路径，不是推诿。
- 可用的临时材料：Lead 已把验证可解码的修正稿写到 `research-workspace/drafts/delivered-fix-drt_thermo-fisher.json`（我实测 `decodeDeliveredReceipt` = ok；原文件 = fail），并写了 `research-workspace/fix-delivery.sh`（尚未执行）。用户尚未跑。
- 正式 ops 路：`node checks/run-gates/run-accept.ts research-workspace/drt_thermo-fisher --no-write` 当前被多条预检红拦住（protocol-audit schema、node-gate 计数、evidence-audit、verdict-audit），不是可用的立即修法。

**已决（2027-01-01 用户拍板）：**

- 采用 **A + C 共用同一修复核**：用户点红错面的「修回执」按钮 + Lead 的窄工具 `repair_delivered_receipt`；B（读面宽容）不做主方案；D（放开写/加 shell/审批）与 E（搬全套 `run-accept`）不做。
- 只处理「回执已存在，唯一缺陷是 `present.path` 不在终稿族，且 `present.version` / `final.version` 指向实际存在的 `final/vN.md`」。只改 `present.path` 为 `drt_<slug>/final/vN.md`，不改 `gate` / `acceptedAt` / 版本，不创建新回执；其余非法形仍红。
- 用户入口是硬要求，Lead 工具是同一修复核的第二入口；不许用 `write/edit` 绕过 `ops-artifact-readonly`。

**下一步：** 已结归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/contracts/data-model.md](../../../docs/contracts/data-model.md)：研究完成依据 = 文件事实链 + `run-accept` 回执；`delivered.json`/`acceptance.md` 等是操作侧产物。
  - [docs/contracts/approval-ux.md](../../../docs/contracts/approval-ux.md)：正常路径不弹审批；[docs/contracts/presets.md §8.5](../../../docs/contracts/presets.md) 与 [role-ownership.ts](../../../packages/deep-research-pack/src/guards/internal/role-ownership.ts) 对 `sandbox_permissions` 一律阻断。**「开权限/走审批」不是一条合法出路**——这是插件级护栏，不是 OS 沙箱。
  - [手册](../../../packages/deep-research-pack/content/manual.md)「回执三态」「操作侧专属产物」：无审计工具时只写 `run.md`/journal；任何角色不得裸写 ops 产物。`notes/rejected/` 未查到针对该组合的既有否决；[final-target.ts](../../../packages/deep-research-pack/src/lib/run/internal/final-target.ts) 的 `decodeDeliveredReceipt` 是判据单一正本。
  - [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 的 `writeTargetsForExec` 只把通用写工具算写；`bundle_freeze_delivery` 等窄工具不写回执（它的返回只给 `presentFiles`）。

## 方案与取舍

**A. Lead 专属的窄修工具（倾向推荐）：** 例如 `repair_delivered_receipt`。只给顶层 Lead、只对当前工作区内的 bundle、只在 `delivered.json` 已存在且**唯一缺陷**是 `present.path` 不在终稿族时可用：从 `present.version`（或 `final.version`）核对 `final/vN.md` 真实存在后，把 path 归一成 `drt_<slug>/final/vN.md`，并用 `decodeDeliveredReceipt` 复验后原子写；不改 `gate`/`acceptedAt`/版本，不创建回执，修不了就红。护栏继续禁通用 `write/edit`，不新增 shell，不放宽 `sandbox_permissions`。代价：新增 host 工具 + 校验纯函数 + 测试 + docs 合同一条（「给工具，不给权限」）。

**B. 读面兼容旧形（不写盘）：** `decodeDeliveredReceipt` 在 `present.path` 只差终稿族时，若 `present.version` 对应的 `final/vN.md` 存在，就按其版本定位并只给 warning，不把整张回执判红。代价：放低回执 schema 的严格性，可能掩盖别的损坏；需要钉死只认这一种旧形。

**C. UI/操作侧入口：** 红错条旁出一个「修回执」按钮（Host 执行同样的归一化），并可与 A 共用同一个修复核。用户澄清后，这一条从「补充」升为**硬要求**：任何选型（A 或 B）都必须让最终用户在红错面有一个可见、可点、有效的动作；Agent 能修但用户没有入口不算完成。

**D. 直接给 Lead 写权限 / 加 bash / 走审批：** 不建议。会让角色能用通用写工具伪造「已交付」；按契约 `sandbox_permissions` 已一律被 guard 拦，审批也不是合法出口；且 `run-accept` 不在发布包内，装了也没得跑。

**E. 把正式 `run-accept` 全量做进插件：** 能治「没有审计工具」的根，但要搬门禁/审计/协议审计一整套；本轮这条旧 bundle 的预检本身多红，不是最小修法。可另立后续。

## 判据形状

- 权威事实：修后的 `delivered.json` 必须能通过 `decodeDeliveredReceipt`，且 `present.path` 指向当前 bundle 内实际存在的 `final/vN.md`；修复只得改 `present.path`（及其由标准化带出的空白），不动 `gate` / `acceptedAt` / 版本。
- 读取方：现有 `decodeDeliveredReceipt` 与 UI 状态；修后仍走既有 `run.bundle` 读取路径。
- 坏输入：缺 `delivered.json` → 不创建；坏 JSON / 缺 slug / gate 非 PASS / 找不到对应 `final/vN.md` → 仍红并给出原因；不用 `try/catch` 折成成功。
- 旧形：只认「该 receipt 解码失败且 detail 为 `present.path must belong to drt_<slug>/ final family`，同时 version 可定位到现存 `final/vN.md`」这一种；其它旧形不猜。
- 反证：现有坏回执 → 修复后 decoder ok；把 version 指向不存在的 final → 拒；修改 gate/acceptedAt 或伪造 receipt 的路径 → 不通过。

## 验收标准

- **红错面自带动作**：终稿页/书架出现「交付回执格式不兼容」时，同一条红错提示上至少有一个用户能点的恢复动作（修回执 / 重新验收 / 重跑），不能只有「重新扫描」这类重读按钮或「去终端跑命令」的引导。
- **点了有效**：在当前 `drt_thermo-fisher` 的坏回执上点「修回执」后红条消失、终稿可读、说明改了什么；`已交付` 按真实证据保留或降级。
- **修不了也有下一步**：不能自动修的回执要明确告诉用户可选的下一步（重新验收 / 重跑 / 下载报告），不能把同一个红字再丢回来。
- **边界不破**：通用 `write/edit` 仍被 `ops-artifact-readonly` 拦住；不伪造 `gate` 结论/审计；不必开终端、不加 bash、不走 `sandbox_permissions` 审批。
- 若做 Lead 侧窄工具：Lead 在会话内也能走同一修复路径；同一份回归要含现有坏回执 → 修好、坏 JSON → 仍红、通用写仍被拦。

## 关闭条件

验收标准全部通过、双轴审查通过后，同变更建 `notes/implemented/feature/2027-01-01-delivery-receipt-self-heal.md`、翻 `已结` 并归档本卡。

## 修复落地

- **changes**：纯核 `repairDeliveredReceipt`（[final-target.ts](../../../packages/deep-research-pack/src/lib/run/internal/final-target.ts)）+ host 共享核（[delivery-receipt-repair.ts](../../../packages/deep-research-pack/src/host/delivery-receipt-repair.ts)）+ `/research-repair-receipt` host command + 研究状态/研究档案「修回执」（跨面重扫信号）+ Lead 窄工具 `repair_delivered_receipt`；共用可选命令注册器抽到 [optional-command.ts](../../../packages/deep-research-pack/src/host/optional-command.ts)。
- **red**：修前 `decodeDeliveredReceipt` = false（`present.path must belong to drt_<slug>/ final family`）；真实 UI 红错 + 「修回执」按钮在，`已交付` 徽标不在。
- **green**：2027-01-01 真实浏览器点「修回执」→ 反馈 `已修好交付回执：drt_thermo-fisher/final/v1.md` → `已交付` 徽标出现、修回执按钮消失、研究档案异常行消失；`decodeDeliveredReceipt` = true，且 before/after 的解析值除 `present.path` 外逐值相等（重新序列化会规范化 JSON 空白）。
- **修不了**：红错仍在，反馈给原因 + 可点「交给 Lead 查看」预填（真 `inputActions`），不是只能重读；真实跨工作区 orphan 用 `anchorSessionId` 发命令（已由 `receiptRepairCarrierOf` 回归钉住）。
- **guard**：通用 `write/edit` 仍被 `ops-artifact-readonly` 拦；analyst 调 Lead 工具被拒；坏 JSON / 缺 `final/vN.md` 仍 unrepairable，不伪造成功。
- **review**：双轴审查见 [Note](../../../notes/implemented/feature/2027-01-01-delivery-receipt-self-heal.md) §Verification。
