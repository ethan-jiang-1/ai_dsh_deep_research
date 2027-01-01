---
status: 已结
opened: 2027-01-01
---

# 落地：hitl-answer 首答使用共享预览关闭与会话行就绪谓词

> 立卡：2027-01-01 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)（业务验收：用户）

**问题与期望结果：** DSH 0.4 的中文预览说明按钮是「继续」，`hitl-answer` 自带的测试须知循环只认 `Continue / 我知道了 / Got it`；新浏览器上下文被遮罩挡住，HITL 首答报「会话行点击超时 / 零可见行」。另外它只固定等 6 秒就开始扫行，页面慢时会把「尚未就绪」误报成 `not-in-scope`。期望：复用共享 `dismissPreviewNotice`，把会话行等待变成谓词等待，并让诊断区分未就绪与会话不在范围。

**当前情况：** 隔离实例首答 `HITL 代答 → exit 3`；日志先是点击 10s 超时，随后「侧栏零可见行」，但独立浏览器能看到行。手动用共享 `dismissPreviewNotice` 关掉遮罩后同一命令 exit 0，2 次点击、3/3 题。第二次失败出现在 load≈43 的窗口，独立浏览器当前测量行出现 0.85–2.5s；`sidebarMissVerdict` 只有扫行/搜索判据，没有「页面未就绪」态。证据 = [研究题](../research/post-040-live-ui-audit/README.md) F01。

**范围与排除：** 只改 `tools/channel/hitl-answer.ts` 的首屏关闭/会话行等待/诊断、`checks/lib/shared/web-ui-nav.ts` 的共享等待 helper 与对应测试。**不**在本卡改 `--auto-hitl2` 门禁（另卡）、不扩大 HITL 问询语义、不改 UI 组件。

**已知与未决：**

- **历史 ADR 与否决边界核对：** [run-ops.md](../../../docs/guides/run-ops.md) §3/§5（HITL 代答、侧栏定位、600s/活等待）· [data-model.md](../../../docs/contracts/data-model.md)（session log 执行事实）· [2027-01-01 vendor pin migration](../../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)（0.4 Preview Notice 在首轮窗口后挂出、遮罩问题）· [research-config-explicitness](../../../notes/implemented/feature/2026-10-18-research-config-explicitness.md)（HITL 可见行边界）。`notes/rejected/` 未查到禁止复用共享遮罩 helper 的否决。
- **未决：** 第二次 `not-in-scope` 的精确根因未用带延迟的浏览器夹具完全复现；本卡用「共享关闭 + 行谓词 + 诊断二分」消除该类，不声称已证明当时就是 6s 超时。

## 方案与取舍

**A（采用）· 共享关闭 + 谓词等待：** `hitl-answer` 调用 `dismissPreviewNotice`（唯一关闭知识）；新增/复用共享会话行等待 helper，在超时内轮询 `[data-row-key="session:<id>"]` 的可见性；找不到时再走既有搜索兜底；诊断先报「页面/会话行未就绪」再报范围。

**B（不采用）· 只补「继续」标签：** 能解本轮，但保留两份弹窗 owner，下一次标签变化仍会漂移。

**C（不采用）· 加长固定 sleep：** 慢机器仍会假红，且拖慢快路径；谓词等待才是正确形状。

## 判据形状

- 权威事实：共享 `PREVIEW_NOTICE_CONTINUE`（含「继续」）与会话行 `data-row-key`；`dismissPreviewNotice` 只在**含标题的 dialog/mask 内**找关闭钮（不退回页面级按钮）；`revealSessionRow` 的行键/搜索兜底。
- 读取方：`hitl-answer` 的浏览器首屏与会话定位；`run-e2e` 的自动代答。
- 坏输入：遮罩标题不在场 → 不盲点；标题在场但 dialog 容器未找到 → 返回 unknown，不点页面级同名按钮；行永不出现 → 超时并明确「未就绪/不在范围」；侧栏壳可见但首个 session 行隐藏、后续行可见 → 仍算页面就绪（任一可见行），不误报 not-ready；搜索兜底失败 → 仍 exit 3，不伪造已打开。
- 旧形态：旧版 `Continue`/`我知道了`/`Got it` 继续可用；搜索兜底与行键定位保持原语义。
- 反证：带「继续」的新浏览器上下文首答成功；延迟出现会话行（>6s）仍能等到；页面级与 dialog 内同时有同名「继续」时只点 dialog 内按钮（真浏览器 probe 已实证 pageClicked=false / dialogClicked=true）。

## 验收标准

- `hitl-answer` 不再自持弹窗关闭标签表，改为调用共享 helper；`PREVIEW_NOTICE_CONTINUE` 的「继续」路径有测试/真浏览器证据。
- 共享行等待 helper 有纯/假页面测试：行先缺席、后出现能成功；永不出现会超时；诊断不再把未就绪直接写成 `not-in-scope`。
- 现有 `hitl-answer` 行为不回退：盘侧自拒、会话 ID 复核、意图对账、provenance 记账保持；`pnpm verify`、受影响测试与 typecheck 绿。
- 不新增固定 sleep 作为唯一等待；不把遮罩标题不存在时的盲点文本当成关闭。

## 关闭条件

上述验收通过、双轴审查通过，交付记录与批次 Note 同变更落盘，卡片归档。

## 修复落地

- **changes：** `tools/channel/hitl-answer.ts` 改用共享 `dismissPreviewNotice`、`waitForSessionRow`、`anySessionRowVisible` 与 `pageReady`/`not-ready` 诊断；`checks/lib/shared/web-ui-nav.ts` 增加行谓词等待、任一可见行、含标题 dialog/mask 容器选择；`checks/lib/channel/ask-drive.ts` 的 `sidebarMissVerdict` 增加 `not-ready`；对应单测。
- **red：** 真实首答 `HITL 代答 → exit 3`；旧共享关闭器页面级按钮可能被同名「继续」误点（审查抓出）；`not-in-scope` 把未就绪误报成范围外。
- **green：** `pnpm exec vitest run tests/run/channel/run-e2e.spec.ts tests/run/probes/web-ui-nav.spec.ts tests/run/channel/ask-drive.spec.ts tests/run/shared/run-state.spec.ts` 127/127 passed；真浏览器 probe `preview-scope-probe.ts` 返回 `result=dismissed, pageClicked=false, dialogClicked=true`；`c2-wait-probe.ts` 返回 `notice=absent,row=true`。
- **guard：** 假页面 `previewDialogOf` 测试、`dismissPreviewNotice` 的 dialog 内按钮反证（通过真实 probe）、`waitForSessionRow` 延迟/超时测试、`anySessionRowVisible` 首个隐藏但后续可见测试、`sidebarMissVerdict` not-ready 测试。
- **review：** Spec 轴首轮抓出页面级同名按钮误点与诊断只查 first 行，均已修；Standards 轴首轮抓出重复谓词/类型签名/吞错，均已修；第二轮复核仅剩 C4 日志措辞（已修）。
