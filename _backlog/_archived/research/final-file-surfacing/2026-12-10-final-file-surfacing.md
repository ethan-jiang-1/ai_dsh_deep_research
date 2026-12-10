---
topic: final-file-surfacing
intent: 说清「交付后补进 final/ 的文件（HTML 版）在终稿页签不可见」的机制根因，给出把终稿页签整体健壮化的设计矩阵与推荐方案
---

# 交付后补进 final/ 的文件，终稿页签要能呈现

> 写于 2026-12-10，用户直派（赛默飞 run 实机截图：交付后 lead 手写 `final/report-v1.html`，终稿页签看不到 HTML 版）。本文是**研究**，不是实施授权；没有改任何包内代码。

## 0. 一页结论

1. **三层缺陷叠加**，缺任何一层都会让「补上的文件」到不了用户眼前：
   - **视图映射白名单**：终稿页签只认 `vN.md`（审计）、`readable*.md`（读者）、`brief*.json`（简报）——`*.html` 根本不在模型里，写进 `final/` 也无人读它；
   - **刷新语义对读者不友好**：文件增补被 30s watch 探到后，**正在读的用户只得到一条「重试」提示**（token 被吞、不自动重载）——提示还不说清「多了什么」；
   - **提示词不可懂**：「重试」不说清发生了什么（新增了 HTML 版？改了 v2？），用户不知道该不该点。
2. **brief.json 本身是健康的**：赛默飞 bundle 的 brief.json（lead 补写）逐字段过 `parseBriefDocument`——机制上「补文件能被发现」的管道是通的，坏的只是白名单与提示。
3. **推荐 A3（类型级自动发现 + 内容级显性提示）**：视图集合按 `final/` 文件类型自动重算（新类型出现 = 自动重载，因为「多了个视图」不破坏阅读）；纯内容修订维持 stale 提示但把文案改成有信息的（「final/ 新增 HTML 版」）；HTML 视图内嵌渲染并可新窗打开。

## 1. 现象与实机取证

用户截图（2026-12-10 16:28）：赛默飞 run，lead 交付后补写 `final/report-v1.html`（38KB 手写可视化 HTML）；终稿页签工具栏只有 `读者 | 审计 | 核查清单`，没有简报、没有任何 HTML 入口。用户问：「终稿里面为什么没有 HTML 版本？」

实机取证（无头 Chrome × GREEN 通道，打开该终稿页签后 dump DOM）：

```
segs: ["读者","审计","核查清单"]   hasBriefSeg: false
staleBar: true                     briefMention: true
toolbarText: "读者审计核查清单读者版 · v1分屏看状态专注阅读过程 →"
```

盘面事实（`research-workspace/drt_thermo-fisher/final/`）：`brief.json`(16:08, 6.6KB)、`readable.md`+`readable-v1.md`(16:08/16:13)、`v1.md`(16:12)、`report-v1.html`(16:14)；present @16:20。

**矛盾点**：brief.json 存在且逐字段通过 `parseBriefDocument`（实测 `PARSE OK headline=…`），页签却没渲染简报视图——所以这不是 brief 质量问题，是加载/刷新时序问题（见 §2.2）。

## 2. 机制根因（带源码锚点）

### 2.1 视图映射白名单：`*.html` 不在模型里

终稿页签的整套视图体系只认三类文件（[brief-status.ts](../../../../packages/deep-research-pack/src/client/research-final/brief-status.ts)）：

- `loadFinalBundleArtifacts` 只读取 `target.audit`（vN.md）、`FINAL_NAME`（final.md）、`review.md`、readiness、`target.reader`（readable）、`resolvedBriefName`（brief*.json）、claims/verdicts——**没有 html 位**；
- `finalTargetOf` / `briefTargetOf` / `finalVersionOf` 的文件名匹配闭集里没有 `*.html`；
- BriefView 是 brief.json 数据驱动的结构化简报，**不是**渲染 HTML 文件——lead 手写的 `report-v1.html` 即使被列出也无视图承载。

### 2.2 刷新语义：在读用户只得到「重试」，且 token 被吞

[ResearchFinalTab.tsx](../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx) 30s watch（`probeWatch` → `fetchWatchVersion`，盯 `primaryName` + `watchBriefName` 的 mtime）：

```
if (visibleRef.current) { versionRef.current = token; setStale(true) }
else void load(controller.signal)
```

- **在读（visible）**：只 `setStale(true)`——一条「重试」提示；token 已被写回 `versionRef`，之后不再触发。用户不点重试 = 永远看不到新文件；
- **不在读**：自动 `load()`——重列 final/ 目录，新 brief 会被发现。
- `watchBriefName = resolvedBriefName ?? expectedBriefNameOf(version)`：即便初始加载时 brief.json 缺席，watch 也会兜底盯 `final/brief.json`——所以 brief 的「补上后能被发现」管道是通的，坏的只是提示语义（§2.3）。
- 点「重试」→ `load()` → 重列目录 → brief.json 被发现 → 简报出现。**赛默飞的简报其实一次重试就能出来**——但用户不知道。

### 2.3 提示词不可懂

stale 提示只说「内容已更新 · 重试」（[FinalStatusBanners](../../../../packages/deep-research-pack/src/client/research-final/FinalStatusBanners.tsx)），不说**多了什么**。用户面对「终稿里为什么没有 HTML 版本」的疑问，无从知道答案藏在一条「重试」按钮后面。

## 3. 实测证据汇总

| 检查 | 命令/方式 | 结果 |
|---|---|---|
| brief.json 可解析 | node + parseBriefDocument 直读 | OK（headline 在） |
| 页签有无简报段 | 真实 GUI dump `[class*=segmented]` | 无（hasBriefSeg=false） |
| 刷新提示在场 | dump 文本含「重试」 | 是（staleBar=true） |
| html 文件有无任何视图/监听 | 源码扫描 + DOM | 无 |

## 4. 设计原则（健壮性）

1. **`final/` 文件全集 = 唯一事实**：终稿页签每次 load 重列目录，按**文件类型**映射视图；新增类型 = 视图集合变化，自动重载（不破坏阅读——多一个视图入口不是打断）。
2. **刷新语义分两级**：
   - **类型级**（出现新视图载体：html/brief/新版本）：自动 `load()`——用户「补上后能呈现」的期望直接满足；
   - **内容级**（已有文件 mtime 变化）：维持 stale 提示，但文案带上**具体变化**（「final/ 新增 report-v1.html」「v2.md 已交付」），重试按钮变成有信息的动作。
3. **不猜类型语义**：html 是成品文件 → 内嵌渲染 + 新窗打开；brief.json 是结构化数据 → BriefView。两者并存时工具栏并列两个入口，不互相覆盖。
4. **版本配对从简**：`report-vN.html` 不进版本切换器（那是审计源 vN.md 的账），HTML 入口按目录内文件名排序取最新，入口上标文件名。

## 5. 方案空间

| 方案 | 做法 | 得 | 失 |
|---|---|---|---|
| **A1 自动重载（在读也自动）** | token 变化一律 `load()`；滚动位由 V6.0 S1 的恢复机制承接 | 补文件无感呈现 | 正在读时正文可能跳变；与「不打断」原则的部分场景冲突 |
| **A2 只改提示文案** | stale 文案带具体变化清单；其余不动 | 改动最小 | 用户仍需手动点；「健壮」只到提示为止 |
| **A3 类型级自动 + 内容级提示（推荐）** | 视图集合变化自动 load；内容修订维持 stale + 具体文案 | 补 HTML/brief 自动出现；内容修订不打断阅读且提示可懂 | 需把「视图集合」做成可比较的纯函数 + load 后视图入口重算 |
| **A4 brief 化（引导 lead 产 brief.json 而非手写 html）** | 手册/lead 纪律：可视化交付走 brief.json（终稿页签已支持 + HTML 导出） | 不新增视图 | 手写 html 是已发生的真实行为，引导不等于健壮；两者应并存 |

推荐 A3 + A4 并行：A3 是机制健壮性（任何补文件都能呈现），A4 是产出纪律（结构化简报优先，手写 html 也能呈现）。

## 6. 健壮性矩阵（实现后的判据底稿）

| 场景 | 期望 |
|---|---|
| 交付时 final/ 已有 html | 打开终稿即见 HTML 入口 |
| 交付后补 html，用户正在读 | 视图集合变化 → 自动出现 HTML 入口（不打断当前位置） |
| 交付后补 html，用户不在读 | 下次打开即见 |
| 交付后补 brief.json | 同上（管道已通，补提示语义） |
| 已有文件被修订（vN.md 编辑） | stale 提示带「final/v1.md 已更新」；重试载入 |
| html / brief 同时在场 | 两个入口并列，互不覆盖 |
| 只补 html、无 brief | HTML 入口照常出现（不要求 brief 在场） |
| 多个 html（report-v1/v2.html） | 入口取文件名序最新，入口标文件名 |
| html 解析/渲染失败 | 入口仍在，视图内给出可懂的失败态（不静默消失） |

## 7. 待用户拍板

1. 方案取向：A3（推荐）还是 A2 先行、A4 是否同步写进 lead 纪律；
2. HTML 视图的呈现形态：终稿页签内嵌 iframe（推荐）还是仅「新窗口打开」；
3. 内容修订的 stale 文案要不要列**具体文件名**（更可懂 vs 信息噪音）。
