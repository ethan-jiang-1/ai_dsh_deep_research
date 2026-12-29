---
name: reviewing-a-delivery
description: Use when preparing delivery, when a cross-surface diff (pack, docs, scripts, notes 中的多面) needs adversarial review, or when the user asks for a review — the semantic self-review layer between mechanical gates and user acceptance, re-reading the live diff against intent, current docs, and evidence selection.
---

# 交付前双轴隔离审查（语义自审层）

本技能是 **guidance，不是 checklist**：在机械门禁（`pnpm verify` / `pnpm test` / `typecheck`）与用户验收之间承担语义核查。判定四分离（机械检查 / 语义自审 / 用户批准 / 显式交互）正本 = [docs/testing.md](../../../docs/testing.md)。

## 触发与熔断

- 条目收尾前（[guides/dev-loop.md §0](../../../docs/guides/dev-loop.md) 反馈门③）、用户点名 review、或 diff 跨面（pack / docs / scripts / notes 多面）时必做。
- **物理隔离与并行双轴**：涉及跨面契约、门禁/验证机制、高风险逻辑或评测语料时，**并行派生两个互不污染的 Fresh-Context 只读审查子代理**（若当前运行时无子代理能力，则分两次全新上下文分别执行）；条件允许时优先异源模型独立复查，单厂商须在「显式未覆盖」注明局限。
- **盲修熔断**：同一失败断言连续两轮无法给出现实根因即停手，退回架构或人工确认，禁止继续碰运气补丁。

<a id="从什么开始"></a>

## 固定输入与双轴分工（严禁合并重排）

先锁定审查基准（`git status` + `git diff` 或 `<fixed-point>...HEAD`）及本轮授权 / Spec / Behavioral What。两轴**独立出具报告，严禁合并排序或用一轴绿掩盖另一轴红**：

### 轴一 · Spec Reviewer（是否做了要求的事，且未偷改别处）

只对照本轮授权、验收记录、受影响合同与 Behavioral What，逐条引用原文上报：

1. **需求与失败路径缺口**：要求的 `Current -> Desired`、失败路径（缺/空/损坏/切换/取消/越权）或全部真实消费者是否漏实现或仅部分实现？
2. **范围蔓延与未授权修改**：diff 是否私自改动需求之外的模块、接口、公共行为或兼容分支？
3. **语义错误与 docs 同 diff**：实现是否背离规格？改过的语义面是否同步更新了对应合同页与生成物（overlay / 索引），且零手改生成物？
4. **旧性质、旧 Note 与否决一致**：语义变更是否保留旧性质并在全部入口/消费者执行？是否让同机制旧 `implemented` Note 变假，或触及 `notes/rejected/` 的重启条件？`proposed` Note 毕业时是否同 diff 移动并改写为现在时？
5. **证据有效性与四分离**：证据账本是否如实区分「已跑绿 / 已跑红 / 未跑」（`SKIP ≠ PASS`，值级改动写明「值级不可证」）？新断言是否见过目标回归报红（反证）？UI 布局/裁切/打印改动是否附带真 Chromium 几何/活 DOM 证据（严禁用 `readFileSync` CSS 正则闭环）？模型可见面变更是否重录或刷新侧车且未放宽金标准？Note 触发是否先过[收件三问](../../../notes/README.md#何时写一篇)？

### 轴二 · Standards Reviewer（是否守住结构底线，防放手过程变泥球）

读取 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md)（RS1–RS7 + Fowler 坏味道基线）与当前 diff，**跳过一切 `oxlint` / `tsc` / `pnpm verify` / `semantic-guardrails` 已机械检查的项**，只报工具抓不到的结构与判断问题：

1. **RS1–RS4 / RS6–RS7 硬判断违例**：逐处引用 `file:line` 指出多头重复实现、未过 Deletion Test 的浅透传包装、新增 `readFileSync` 源码正则或绕过装配的 `stubAs` 假测、未穿全消费者的半拉子改动、缺失失败终态/回滚/dispose 清理、窄 Host 工具的注入/会话隔离/状态回退/描述漂移问题，以及 **RS7 反 Goodhart 违例**（未发布伪桶、剥空行/注释/JSDoc/`负例留证`、压缩单行模板/脚本、截断随包内容、篡改代理指标分子分母、放宽金标准或活文档/台账失实陈述）。
2. **RS5 坏味道建议**：标为判断建议（非硬违例），引用具体 hunk 与坏味道名称。
3. **高风险语义选查**（仅查 diff 触及面；未查须声明）：资源释放与失败路径、async 竞态/重入/detach、消费者特化泄漏进通用服务、无消费方的兼容分支/默认选项、拒绝路径是否堵全直接与替代入口、派生状态/缓存是否取自权威成功点、字节上限是否算上包装与元数据、是否走了真入口路径。
4. **抑制与豁免注释诚实性**：新增或触碰的 `oxlint-disable-next-line`、`@ts-expect-error`、`@silent-catch:` 与 `type-escape-baseline` 理由是否与源码事实一致（是否用假理由掩盖陈旧闭包、缺失依赖或可消除强转）。

## 聚合汇报与证据账本

1. **逐条核验再修**：把两轴发现当作**假设而非终审**——动手前先核对引用代码；修完所有实证 `blocker` 后收口，避免陷入「改完再审总有新意见」循环。
2. **分栏呈报**：输出固定分 `## Spec` 与 `## Standards` 两节，各自单列总数与该轴最重问题（不选跨轴总冠军）。
3. **证据账本**（非平凡交付必附，字段不留白）：

| 证据 | 层 | 覆盖的失败类 | 负控（见过红） | CI/收尾 |
|---|---|---|---|---|
| `tests/...` | unit / contract | 例：写绑定 / 同源判据 / 状态交错 | 是（注入什么）/ 否（理由） | `pnpm test` |
| `checks/smoke/...` | 装配 / 真入口 | 例：安装形状 / 浏览器装配 | 是 / 否 | CI job / 本地 |
| `snapshots/...` | 组装转录 | 模型可见漂移 | diff 人审 | job / 本地 |

- **够了判据**：七问（会红 / 真入口 / 验世界 / 模型可见钉住 / 最低层 / skip 可见 / 可重复）逐条标 ✅/❌；失败类选层可查[类级守卫方法](../../../_backlog/methods/class-level-guards.md)。
- **无副作用四重证明**（跨面/提示词/工具/客户端改动按面选齐）：① 未改动角色侧车零字节漂移（`snapshot-replay --read-only --layers a,b` 5/5 绿且未动角色零 diff）；② 真挂载与干净室安装（`preset.e2e` + `pack.e2e` + `release.entry --install-only`）；③ 编译产物真浏览器装配与几何（`client-load.entry`）；④ 目标能力评测 + 邻近对照行为探针（改技能/人格加跑 `eval-ai --seam all`，改文档/入口链加跑 `entry-chain-probe`）。
- **显式未覆盖 / 未跑**：明确写出未证边界与未运行命令；缺表 = 交付证据链不完整。
- **边界**：机械层先跑，本技能只做语义与结构判断，产品取舍交还用户。
