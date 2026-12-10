# Agent Note: V6.1 终稿文件面健壮化——final/ 文件全集即事实，交付后补的 HTML 版要能呈现

Status: implemented

## Problem

用户实机（赛默飞 run）直派发现：lead 交付后往 `final/` 补写手写可视化 HTML（`report-v1.html`），终稿页签看不到——用户问「终稿里面为什么没有 HTML 版本？」。研究（[final-file-surfacing](../../../_backlog/_archived/research/final-file-surfacing/README.md)）证实三层缺陷叠加：①终稿视图模型没有 html 位（只认 `vN.md`/`readable`/`brief*.json`）；②在读用户对文件增补只得到一条不可懂的「重试」（token 被吞、不自动重载）；③提示不说变化内容。另发现读深策略第二张表 `readPolicyOf` 的 EOF 闭集也没登记 html——586 行的 html 被单页 40 行行窗截断成 `unreadable`。

## Decision

用户授权按 Owner 判断推进（「我需要长期做对，别短视」）。落地为 [issue 2026-12-10-v61-final-file-surfacing](../../../_backlog/_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md) 三步（R1 纯函数 + 双策略表登记 / R2 HTML 视图 / R3 刷新两级），全部先红后绿：

1. **`final/` 文件全集 = 终稿页签的唯一事实**（[html-views.ts](../../../packages/deep-research-pack/src/client/research-final/html-views.ts)）：`htmlViewNamesOf`（任意 `*.html`，版本序最新在前）、`finalViewSetSignatureOf`（html 载体 + 版本账 + brief 在场的稳定指纹，类型级变化检测）、`refreshActionOf`（两级刷新语义：类型级变化自动载入——在读也不吞；内容修订在读 → stale 提示、不在读 → 直接载入）、`changedWatchedNames`（提示文件名封顶 2 + 计数）。
2. **双策略表同变更登记**：`ARTIFACT_POLICY`（artifact-read）+ `EOF_NAME`（run-context 读深）都登记 `final/*.html`——两处一致由 [artifact-read.spec](../../../tests/cockpit/lib/run/artifact-read.spec.ts) 的「policy 非 null ⇒ eof」一致性循环钉住。
3. **HTML 一等视图**：终稿工具栏「HTML」入口（`final/*.html` 在场才出，不冒充）→ 内嵌 `iframe srcDoc` + `sandbox=""`（bundle 内容不执行脚本）→ 「新窗打开」走 blob URL（不经宿主网络面）；读失败/空 → 入口保留 + 视图内可懂失败态；与简报入口并列互不覆盖；多 html 取文件名序最新。
4. **提示带文件名**：stale 横幅文案 `finalStaleFiles`（「final/ 有更新：final/v1.md —— 重试载入最新」）。

合同正本同步：[client-ui.md](../../../docs/contracts/client-ui.md) 终稿精读台行 + 稳态阅读节（「文件面健壮化 V6.1」句）。

## Alternatives considered

- **A2 只改提示文案**：症状补丁——今天漏 html，明天补 PDF/数据附录会复发同一 bug；视图按类型映射的不变量立住后，新类型只登记一行。
- **A4 引导 lead 只产 brief.json、不做 html 视图**：手写 html 是已发生的真实行为，引导不等于健壮；两者并存（简报 = 结构化数据，HTML = 成品文件）。
- **模型可见手册同步加纪律句**：`content/manual.md` 被 snapshot-replay B 层逐字节钉住，一行纪律要重录整个快照——**延后**到下一次模型可见变更窗口（沿用 [2026-12-04 retire-decisions-ledger](../process/2026-12-04-retire-decisions-ledger.md) 的先例）；机制本身对 lead 行为健壮，纪律句是文档性收尾。

## Verification

- 先红后绿：[html-views.spec](../../../tests/cockpit/client/research-final/html-views.spec.ts)（policy 登记 + 发现/签名矩阵 + 盘面正本钉）+ [v61-final-html.spec](../../../tests/cockpit/client/v61-final-html.spec.ts)（工具栏入口 / iframe sandbox / blob 新窗 / 无 html 不冒充 / 刷新两级决策 / 文件名封顶）+ [artifact-read.spec](../../../tests/cockpit/lib/run/artifact-read.spec.ts) 的 eof 一致性钉（html 分支移除即红，已做反证留证）。
- **真机走查 4/4**（无头 Chrome × GREEN 通道 × 赛默飞真实 bundle）：A1 交付时已有 html → 打开即见入口；A2 走查中向活体 bundle 补写 `report-v2.html` → 35s 内视图集合自动重载、入口保持；A3 touch `v1.md` → 横幅「final/ 有更新：final/v1.md —— 重试载入最新」；A4 内嵌 srcDoc 29,966 字节 sandbox 渲染。
- 全量 `pnpm test`（397/397）、`pnpm verify`、`pnpm build`、`export-dist` 全绿。
- 未跑（如实分开）：业务验收归用户（刷新实机看赛默飞终稿的 HTML 入口）。

## Consequences

- 所得：交付后补的任何已登记类型文件都能自动呈现；新文件类型只需登记双策略表 + 类型映射，不复发；读位由 V6.0 S1 机制承接。
- 代价：30s 探针每轮多一次 `openRun + list`（目录 listing，廉价）；type-only 变化会触发自动重载（同文本不变，无感）。
- 具名延后：①模型可见手册的产出纪律句（见上，待模型可见变更窗口）；②「还在跑」卡与收件台的 openGraph 直达（S2 已实现）不在本变更范围。
