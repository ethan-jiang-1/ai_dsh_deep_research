---
status: 已结
opened: 2026-12-10
---

# 推敲：V6.1 终稿文件面健壮化——final/ 文件全集即事实，交付后补的 HTML 版要能呈现

**落地记录（2026-12-10）**：R1–R3 一次提交完成（`50eae9ed`）；双策略表登记（ARTIFACT_POLICY + EOF_NAME，一致性循环钉住）+ [html-views.ts](../../../packages/deep-research-pack/src/client/research-final/html-views.ts) 纯函数 + 终稿 HTML 视图 + 刷新两级。真机走查 4/4（无头 Chrome × GREEN 通道 × 赛默飞真实 bundle）：A1 交付时已有 html → 打开即见入口；A2 走查中向活体 bundle 补写 report-v2.html → 35s 内视图集合自动重载；A3 touch v1.md → 横幅「final/ 有更新：final/v1.md —— 重试载入最新」；A4 内嵌 srcDoc 29,966 字节 sandbox 渲染。全量 `pnpm test` 397/397、`pnpm verify`、`export-dist` 全绿。

> 立卡：2026-12-10 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做（A3 类型级自动发现 + 内容级带文件名提示 + HTML 内嵌视图；A4 产出纪律并行） ｜ 可关闭：是
> 去向：implemented — [notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md](../../../notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md)（技术验收：agent；业务验收：用户）

**问题与期望结果：** lead 交付后往 `final/` 补文件（赛默飞 run：手写 `report-v1.html`），终稿页签看不到 HTML 版（用户实机截图 +「终稿里面为什么没有 HTML 版本？」）。研究（[final-file-surfacing](../research/final-file-surfacing/README.md)）证实三层缺陷叠加：①视图映射白名单无 html 位；②在读用户对文件增补只得到一条不可懂的「重试」（token 被吞、不自动重载）；③提示不说变化内容。期望：**`final/` 文件全集 = 终稿页签的唯一事实**——按文件类型自动呈现视图，交付后补的文件能出现，刷新语义对正在读的人健壮。

**当前情况（已确定，带锚点）：**

- 视图白名单：[brief-status.ts](../../../packages/deep-research-pack/src/client/research-final/brief-status.ts) `loadFinalBundleArtifacts` 只读 audit/readable/brief/claims——无 html 位；`finalVersionOf`/`briefTargetOf` 文件名闭集无 html。
- 刷新语义：[ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx) 30s `probeWatch` → visible 时 `setStale(true)` 且 token 被吞（不自动 load）；`watchBriefName = resolvedBriefName ?? expectedBriefNameOf(version)` 兜底盯 brief——brief 补上能被探到，坏的只是提示。
- brief.json 管道健康：赛默飞 brief 实测 `parseBriefDocument` OK；补 brief 后点一次「重试」即出简报——但用户不知道。
- 实机取证（无头 Chrome dump）：`hasBriefSeg=false`、`staleBar=true`、html 无任何视图/监听。
- artifact 语义的正本 = [artifact-read.ts](../../../packages/deep-research-pack/src/lib/run/artifact-read.ts) `ARTIFACT_POLICY`（未登记名 → fail-loud invalid）——新类型必须在此登记。

**Owner 决定（2026-12-10，用户授权按 Owner 判断推进）：**

1. **A3 完整做**：视图集合 = `final/` 目录按类型映射的重算结果（类型级变化自动 load，不破坏阅读位置）；内容修订维持 stale 提示但**列具体文件名**（封顶 2 个 + 计数）。不做 A2（提示补丁）。
2. **HTML 内嵌视图**：`readArtifact` 读文本 → `iframe srcDoc`（sandbox）渲染 + 可新窗打开；实现期验证 vendor 边界（CSP/iframe），被阻断则降级为资源打开、入口保留。
3. **A4 并行**：lead 手册补产出纪律——可视化交付优先 `brief.json`；手写 HTML 落 `final/` 同样会被呈现。

**未决问题（实现期取定，不阻塞）：**

- U1：html 文件名闭集——登记 `final/report-vN.html`（本例惯例）+ 泛化 `final/*.html`（类型发现按后缀，内容读取按 policy）；发现与读取分离。
- U2：iframe 被 vendor CSP 阻断时降级路径——资源打开（file tree 同款地址）；实现期实测取定。
- U3：多 html 排序——文件名序最新（`report-v2.html` > `report-v1.html`），入口标文件名。

**下一步：** Owner 决定已定，按 R1（类型发现纯函数 + policy 登记）→ R2（HTML 视图 + 工具栏入口）→ R3（刷新语义两级 + 提示文案）推进，每步先红后绿；完成后全量门禁 + 真实通道走查 + Note + 归档。

## 判据形状

- 权威事实：`final/` 目录 listing（文件名全集）+ `ARTIFACT_POLICY` 闭集（新增 `final/*.html` 条目）+ 各工件 version token。
- 读取方：终稿页签视图集合、工具栏入口、stale 横幅文案。
- 坏输入：未登记新类型 → invalid（fail-loud 现状保留）；html 空/读失败 → 入口仍在、视图内可懂失败态；目录 list 失败 → 维持现状三态。
- 旧形态：无（html 是新类型，无迁移）。
- 反证：类型发现纯函数矩阵（html/brief/新版本/多版本/空/读失败 × 交付前后）；视图集合签名 diff（类型级 vs 内容级）矩阵；组件契约（入口渲染、iframe、降级）。

## 验收标准

| 编号 | 做成什么样 |
|---|---|
| A1 | 交付时 final/ 已有 `report-vN.html` → 打开终稿即见 HTML 入口（工具栏独立入口，标文件名），内嵌渲染可读 |
| A2 | 交付后补 html，用户正在读：视图集合变化自动重载 → HTML 入口自动出现，阅读位置不丢（S1 滚动恢复承接） |
| A3 | 已有文件内容修订：stale 提示列出变化文件名（封顶 2 + 计数），重试载入；「重试」不再是唯一可懂信息 |
| A4 | brief.json 与 html 并存 → 「简报」与「HTML」入口并列互不覆盖；只补 html 无 brief → HTML 入口照常 |
| A5 | 多 html（v2 > v1）入口取文件名序最新并标名；html 读失败/空 → 入口在、视图内可懂失败态 |
| A6 | vendor 边界实测：iframe 可用性验证有记录；被阻断则降级路径生效且入口保留 |
| A7 | 全量 `pnpm test`/`pnpm verify`/`pnpm build`/`export-dist` 绿；类型发现与视图签名纯函数先红后绿；真实通道走查记录在本卡 |
| A8 | 合同句（终稿精读台行）+ lead 手册产出纪律一句 + 新文案中英同变更 + V6.1 Note 与 V6.0 Note 互链 |

## 关闭条件

A1–A8 全绿 + Note 成立同变更归档；业务验收归用户（实机过目赛默飞 bundle）。
