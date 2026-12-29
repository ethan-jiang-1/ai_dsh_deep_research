---
name: reviewing-a-delivery
description: Repo-specific delivery delta for global code-review — dual-axis isolation, RS1–RS7 (especially RS7 anti-Goodhart and RS6 Host tool boundaries), four-separation evidence ledger, and four-way no-side-effect proof.
---

# 交付前双轴隔离审查（全局 `code-review` 的仓级增量）

> **双 OS 分工**：通用双轴审查流程、子代理派发与 12 条 Fowler 坏味道基线直接使用全局 **`code-review`** 技能；本页仅保留 `ai_dsh_deep_research` 独有的合同、门禁与证据账本增量，不重复全局正文。

## 1. 仓级触发与熔断

- 条目收尾前（[guides/dev-loop.md §0](../../../docs/guides/dev-loop.md) 反馈门③）、用户点名 review、或 diff 跨面（pack / docs / scripts / notes 多面）时必做。
- 涉及跨面契约、门禁/验证机制、高风险逻辑或评测语料时，并行派生两个互不污染的 Fresh-Context 只读审查子代理；单厂商运行时须在「显式未覆盖」注明局限。
- **盲修熔断**：同一失败断言连续两轮无法给出现实根因即停手，退回架构或人工确认。

## 2. 双轴仓级增量（正本各自独立，严禁合并重排）

判定四分离（机械检查 / 语义自审 / 用户批准 / 显式交互）正本 = [docs/testing.md](../../../docs/testing.md)。

### 轴一 · Spec 增量（在全局 `code-review` Spec 轴之上加查）

- **合同与生成物同 diff**：改过语义面是否同步对应合同页与生成物，且零手改 `*.generated.md` / overlay？
- **旧性质与否决一致**：是否让同机制旧 `implemented` Note 变假，或触及 `notes/rejected/` 重启条件？新写/毕业 Note 是否先过[收件三问](../../../notes/README.md#何时写一篇)？
- **四分离与真证据**：`SKIP ≠ PASS`；值级改动写明「值级不可证」；UI 布局/裁切/打印改动附真 Chromium 几何/活 DOM 证据（禁 CSS 正则闭环）；模型可见面变更已同步快照/侧车且未放宽金标准。

### 轴二 · Standards 增量（映射全局 `code-review` Standards 轴）

仓级成文标准正本 = [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md)（`RS1–RS7`）；跳过一切 `oxlint` / `tsc` / `pnpm verify` / `semantic-guardrails` 已机械检查的项，只报：

- **RS1–RS4**：多头重复实现、未过 Deletion Test 的浅透传包装、新增 `readFileSync` 源码正则或 `stubAs` 假测、未穿全消费者（pack / `checks/lib/` / `mcp/src/` / `src/client/`）、缺失失败终态/回滚/`dispose` 清理。
- **RS6 窄 Host 工具边界**：YAML 标量校验（`assertSafeYamlScalar`）、`ownSessionEventsOf` 裁除继承前缀、冻结件禁覆写与逆序回滚、模型可见 `description` 与实现一致。
- **RS7 反 Goodhart**：禁未发布 `export *` 伪桶、禁剥空行/注释/JSDoc/`负例留证`、禁压缩多行模板/脚本或截断随包内容、禁篡改代理指标分子分母或放宽金标准、禁活文档/台账失实陈述。
- **豁免注释诚实性**：新增/触碰的 `oxlint-disable-next-line`、`@ts-expect-error`、`@silent-catch:` 与 `type-escape-baseline` 理由须与源码事实一致。

## 3. 分栏汇报与证据账本

输出固定分 `## Spec` 与 `## Standards` 两节，各自单列总数与该轴最重问题（不选跨轴总冠军）。非平凡交付必附证据账本：

| 证据 | 层 | 覆盖的失败类 | 负控（见过红） | CI/收尾 |
|---|---|---|---|---|
| `tests/` 下对应 spec | unit / contract | 写绑定 / 同源判据 / 状态交错 | 是（注入什么）/ 否（理由） | `pnpm test` |
| `checks/smoke/` 对应入口 | 装配 / 真入口 | 安装形状 / 浏览器装配 | 是 / 否 | CI job / 本地 |
| `snapshots/` 对应场景 | 组装转录 | 模型可见漂移 | diff 人审 | job / 本地 |

- **够了七问**：会红 / 真入口 / 验世界 / 模型可见钉住 / 最低层 / skip 可见 / 可重复（逐条标 ✅/❌；选层可查[类级守卫方法](../../../_backlog/methods/class-level-guards.md)）。
- **无副作用四重证明**（按改动面选齐）：① 未动角色侧车零字节漂移（`snapshot-replay --read-only --layers a,b`）；② 真挂载与干净室安装（`preset.e2e` + `pack.e2e` + `release.entry --install-only`）；③ 编译产物真浏览器几何（`client-load.entry`）；④ 改技能/人格跑 `eval-ai --seam all`，改文档/入口链跑 `entry-chain-probe`。
- **显式未覆盖 / 未跑**：明确写出未证边界与未运行命令；缺表 = 交付证据链不完整。
