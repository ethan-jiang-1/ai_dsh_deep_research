---
topic: defaults-and-methods-ux-polish
intent: 记录「本项目开题默认」与「方法库」局部 UX/UI 调优的红蓝对抗过程、源码排雷证据、争议裁决与收敛后的 v2 方案
---

# 红蓝对抗纪要与 v2 收敛裁决（2026-12-31）

在 v1 提案（[2026-12-31-defaults-and-methods-ux-polish.md](2026-12-31-defaults-and-methods-ux-polish.md)）基础上，以真实源码、DSH 原生原语与测试门禁为底，并行开展 **红方（源码排雷 + 减法守护 + 心智穿刺）** 与 **蓝方（交互精雕 + 认知减负）** 对抗，最终收敛出更克制、无硬雷、体感跃升的 **v2 方案**（可在 [ux-polish-lab.html](ux-polish-lab.html) 试玩验证）。

---

## 1. 红蓝双盲命中的 6 颗关键真雷 / 高价值发现

以下 6 点由红蓝双方独立查证源码得出，属于**不做就会上线踩坑、或一修就立竿见影**的共识项：

| # | 发现 | 真实源码证据 | v2 处置 |
|---|---|---|---|
| **C1** | **`DefaultsModal` 真实宽仅 `380px` 且无滚屏** | `vendor/dsh/packages/client/ui-primitives/src/client/Modal.module.css:39-41`（`width: min(380px, 100%); overflow: hidden;`）；`DefaultsModal.tsx:52` 未传限高滚屏类，720px 矮屏叠告警条时底部会被裁切 | `DefaultsModal` 显式传 `className`（`width: min(440px, 100%); max-height: 100%`）与 `contentClassName`（`min-height: 0; overflow-y: auto`） |
| **C2** | **「编辑方法 / 去补充 →」真实代码会被拦在空白访谈页** | `packages/deep-research-pack/src/client/method-library/store.ts:585-606`：`beginEdit()` 硬编码 `workbenchStage = 'interview'` 且清空 `activeField`；用户点编辑看不到表单输入框，必须再点一次「检查表单」 | 扩展 `beginEdit(entry, { stage?, focusField? })`：编辑已有方法默认直入 `'form-check'`（保留顶部「访谈」tab 一键切换且 `MethodCoachPanel` 仍挂载）；「补填摘要 →」直达表单并自动聚焦 `summary` |
| **C3** | **DSH `Menu.module.css` 强 `nowrap` + 烟测精确正则红灯** | `vendor/dsh/packages/client/ui-primitives/src/client/Menu.module.css:302-308`（`.itemLabel` 强 `white-space: nowrap; overflow: hidden`）；`checks/smoke/client-load-audit.support.ts:723` 硬匹配 `/^深度档$|^Deep$/` | **放弃在 DSH `Menu` 里塞两行 `ReactNode`**；改由 `深度` 升为 4 档原生 `SegmentedControl`（自带 1 行动态说明），`权威` 用单行防歧义词，彻底避开 `nowrap` 裁切雷 |
| **C4** | **`8 种分析视角参考` 弹窗同样被锁死在 `380px` 单列长卷** | `packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx:180-196` 调 `<Modal>` 未传 `className`，把 `minmax(300px, 1fr)` 双列网格挤成单列 | 给视角 `<Modal>` 补 `className`（`width: min(760px, 100%); max-height: 100%`），立刻恢复清爽双列 |
| **C5** | **`DefaultsPanel` 写盘成功插拔 `.bannerOk` 致 36px 上下跳动** | `packages/deep-research-pack/src/client/defaults/internal/DefaultsPanel.tsx:359` 动态挂/卸绿框；同时 `store.ts:206` 无法仅凭 `revision === 0` 区分清除与归零 | 成功回执收进底部**固定高度单行状态槽**（零跳动，去掉 `v0`）；**`warn` / `error` 回执仍保留醒目独立横幅与 `data-testid="defaults-receipt"`** |
| **C6** | **词表、token、计数与下游黑话 4 处暗雷** | ① `store.ts:144` `methodCount` 不含内置 5 条（空库会显「共 0 条」）；② `defaults-panel-confirm.spec.ts:448` 断言英文面板零中文，展示 `methodDefault` 必须走 `displayNameOf`；③ `--dsw-alias-brand-primary` 浅色是近黑，强调蓝为 `--dsw-alias-state-business-primary`；④ `zh.ts:199,205,220` 残留 `方法编辑会从库里删掉它`、`保存由方法编辑写入库`、**`便于 HITL1 自动匹配 Top-3`** | ① 总数用 `BUILTIN_PREFERENCES.length + (state.methodCount ?? 0)`；② `displayNameOf(state.methodDefault, t)`；③ 严格使用合规 `--dsw-alias-*` token；④ 顺手清掉删除框、表单提示与 `HITL1` 黑话 |

---

## 2. 四场核心红蓝交锋与终审裁决

### 交锋 1：`深度` 改 4 档分段直选（蓝 B1-a） vs 维持下拉（红 R1）
- **蓝方**：深度是最高频第一轴且只有 4 档（`自动 | 快答 | 标准 | 深度`），改用 DSH 原生 `<SegmentedControl>` 将点击从 **2 步降为 1 步**、0 隐藏选项，天然映射轻→重刻度；配合下方 1 行动态说明，无需把说明塞进下拉菜单。
- **红方**：默认 `380px` 弹窗放不下英文 `Standard` 四等宽格，且需同步更新 2 处测试 selector。
- **裁决 → 采纳蓝方（`深度` 改原生 4 档 `SegmentedControl`，`输出/权威/时效` 维持下拉）**：C1 已将弹窗适度放宽至 `440px`，中英文 4 档均从容不截断，且**顺带彻底绕开红方 R1 的双行 `MenuItem` `nowrap` 硬雷**。实验台保留一键切换「分段直选 vs 下拉菜单」供用户最终拍板。

### 交锋 2：`来源 + 权威 + 时效` 灰底大盒（v1 D5） vs 极细分隔线（红 R7/R11）
- **红方**：① DSH `Modal` 本身底色就是 `--dsw-alias-bg-layer-2`，再套灰盒是同色失效或三层套盒；② 更致命的是，源码 `DefaultsPanel.tsx:287` 与 `BUG-476` 规定点击 `来源 › 自动` **只清 6 个来源类型、刻意保留 `权威` 与 `时效`**——把三者装进同一盒子会误导用户以为点 `自动` 会重置整块。
- **裁决 → 红方胜，坚决砍掉 D5 灰底大盒**。改为在「输出/读者」与「来源类型」间放一条 `0.5px` 极淡分隔线；`来源类型` 行独立清朗，`权威 | 时效` 并排紧随其下，心智与真实代码行为 100% 对齐。

### 交锋 3：`读者` 3 个轻点击示例词（v1 D4）与左栏底部提示（v1 M7）
- **红方（R6 / R9）**：`读者` 下方放 3 枚胶囊紧挨下方 7 枚来源胶囊，上下两排胶囊让人误以为「读者」也是封闭枚举，还多占 28px 高度；方法库左栏可拖窄至 `120px`，非空列表底塞 M7 容易与条目混淆。
- **裁决 → 红方胜，砍掉 D4 示例词与 M7 底部提示**。`读者` 仅保留三件干净的事：① 窄屏统一“标签在上、控件在下”；② placeholder 升级为 `例如：决策层、研发团队（留空自动）`；③ 采纳蓝方 B2：非空时输入框右侧出现轻 `×` 一键清空。

### 交锋 4：方法库四字段「01–04 卡片 + 2×2 格 + 分号折条」（v1 M4 / 蓝 B3） vs 极简纵向分区（红 R8）
- **共识**：双方实测 `事实核查`（短）与 `投研尽调-示范`/`格局调研`（长）后，一致否决 **`2×2 配方格`**（长度悬殊时满屏空洞）与 **`01–04` 编号**（`不承诺` 是边界不是第 4 步）。
- **分歧**：红方指出 `投研尽调-示范` 在中文括号 `（...；...）` 内含分号，简单 `.split('；')` 会拦腰斩断括号；蓝方提出 15 行**括号感知纯函数 `splitDisplayClauses(text)`**（仅在括号外顶层 `；` / `; ` 处断条，纯只读展示、零改原文），让长条款一眼扫清。
- **裁决 → 融合极简与可读**：
  1. 详情内容区统一限宽 **`max-width: 760px`**，采用**极简编辑风格纵向分区**（`12px` 加粗标题 + `16px` 呼吸间距 + `0.5px` 极细分隔线），仅对 **`不承诺`** 用极淡中性底色与左侧细线做“边界区”区分（零多余卡片套盒）；
  2. **括号感知展示层折条**做成纯只读折算，并在 [ux-polish-lab.html](ux-polish-lab.html) 放入真实 `投研尽调-示范` + `格局调研` + `事实核查` 供用户亲手开关对比拍板。

---

## 3. v2 收敛清单（保留 10 项高信噪比，砍掉 4 项加噪）

### 建议采纳（10 项）

| 编号 | 归属 | 精炼内容 |
|---|---|---|
| **V2-1** | 开题默认 | **弹窗尺寸与滚动修复 + 去黑话 + 对称分工句**：宽 `min(440px, 100%)` + 滚屏护栏；去掉 `Lead` / `字段省略` / `v0` / 重复 Top-3 脚注；副标题 `管深浅、形态与信源，下场自动带入`，顶部方法条 `怎么查和写归方法库 · 按题推荐 Top-3（共 N 条）`（含内置计数 + `displayNameOf` 国际化）。 |
| **V2-2** | 开题默认 | **`深度` 升级为 DSH 原生 4 档 `SegmentedControl`（`自动 \| 快答 \| 标准 \| 深度`）+ 1 行动态说明**：点击 2→1、0 隐藏选项，同时绕开菜单双行 `nowrap` 雷。 |
| **V2-3** | 开题默认 | **`来源类型` 胶囊显性化 + `权威/时效` 清晰分工**：`自动` 与 6 项均用原生 `Pill` 补 `1px` 轻描边；`自动` 用中性激活态，6 项多选用品牌淡底 + `✓` 双编码；不套灰盒，`0.5px` 分隔线后接 `权威 \| 时效`（单行文案消解「自动 vs 不限」歧义）。 |
| **V2-4** | 开题默认 | **非自动轻着色 + 固定单行状态槽（消灭 36px 跳动）+ 读者对齐与 `×` 清空**：已覆盖控件挂轻品牌微边/微底，0.5 秒扫出改了哪几项；底部常驻 `当前全部自动 / ● 已固定 N 项，其余自动 · 即时生效` 与 `✓ 已自动生效`（错误/告警仍走独立醒目横幅）。 |
| **V2-5** | 开题默认 | **顺手抛光 `DefaultsButton`（输入框左侧胶囊）**：Tooltip 首行按需补入 `默认方法`，尾行改为 `点击调整 · 本次开题确认仍可覆盖`，`max-width: 220px → 260px` 防过早省略。 |
| **V2-6** | 方法库 | **全链去内部黑话 + 对称分工副顶栏**：副顶栏改为 `管怎么查和写 · 开题按问题自动推荐`；`在工作台继续` → `编辑方法`；顺手清理 `deleteConfirm`、`editorHint` 与 `metaHintWhenToUse`（去 `HITL1`）。 |
| **V2-7** | 方法库 | **左栏换原生 `SegmentedControl` + 列表微雷达**：`我的库 (1)` / `内置参考 (5)`（窄栏防溢出）；列表行右侧放极轻 `★ 默认` 胶囊与旧条目 `缺摘要` 微标。 |
| **V2-8** | 方法库 | **「编辑方法」与「补填摘要 →」直达表单不卡访谈**：`store.beginEdit(entry, { stage, focusField })` 默认进 `form-check`（保留顶部「访谈」tab 一键切回）；旧条目缺摘要时收拢为友好引导条 + `补填摘要 →` 自动聚焦 `一句话`。 |
| **V2-9** | 方法库 | **宽屏限宽 `760px` + 极简纵向配方排版 + 按钮主次层级**：去卡片套盒与 `01–04` 编号；仅对 `不承诺` 做极轻边界区区分；详情区 `编辑方法 / 设为默认(tooltip) / 删除(降噪+flex 确认条)` 主次分明；可选括号感知只读断条（待用户拍板）。 |
| **V2-10** | 方法库 | **内置参考零困惑 + 8 视角弹窗从 `380px` 放宽至 `760px` 双列**：内置参考点破“开题已可直接自动推荐，按需再复制自定义”；视角弹窗放宽恢复双列并加 1 句定位副标题（隐藏卡角裸英文 `lens.id` 或弱化）。 |

### 红蓝对抗明确砍掉（4 项减法）
- ❌ **砍掉 v1 D3 菜单内双行 `ReactNode`**（撞 `Menu.module.css` `nowrap` 与烟测精确正则）
- ❌ **砍掉 v1 D4 读者 3 枚示例胶囊**（上下两排胶囊加噪 + 暗示封闭枚举）
- ❌ **砍掉 v1 D5 来源灰底大盒**（同色套盒 + 与 `BUG-476` 点击自动不重设权威/时效矛盾）
- ❌ **砍掉 v1 M4 `2×2` 格与 `01–04` 步骤编号 + v1 M7 左栏底部提示**（长短失衡、语义错位、窄栏干扰）

---

## 4. 落地前须同步更新的测试与门禁清单（防真机红灯）

红方已精确锁定落地时需一并同步的 4 处既有断言（不靠猜、不留暗雷）：
1. `tests/cockpit/shared/defaults-ui.spec.ts:116-119`（断言旧文案 `自动 = 字段省略` / `由 Lead 按题型判断`）
2. `tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts:445`（已设 `methodDefault` 时断言 `guidance.includes('top 3')`；若采纳 V2-2 分段条，还需同步 `defaults-depth` 的点击方式）
3. `checks/smoke/client-load-audit.support.ts:723`（`defaults-depth` 点击 `/^深度档$|^Deep$/`——若采纳 V2-2 分段条需同步改为点击 `role="tab"`）
4. `tests/cockpit/client/method-library/method-library-queue.spec.ts:1226` 与 `method-library-views.spec.ts:310`（`buttonWithText` 精确全等匹配分段按钮与编辑初始 stage 断言）

---

## 5. 二次压榨（v3 极限微手感打磨：零加盒、零架构变动）

在 v2 排完硬雷与冗余后，继续以“首次用户 3 秒无障碍掌握 + 高频老用户零犹豫操作”为标尺，再压榨出 **7 个几乎零视觉占地、但交互质感跨级跃升的微雕点**（全部已实装进 [ux-polish-lab.html](ux-polish-lab.html) 可真机试玩）：

| 编号 | 落点 | 压榨出的真实卡点 | v3 极限微解（成本极低） |
|---|---|---|---|
| **S1** | 开题默认 · 来源类型 | `本地` 80% 中文用户会误读为“本地城市”；`从业` 略抽象，点之前心里没底 | `本地` → **`本地文件`**（仅增 2 字彻底消歧）；6 枚来源芯片全部配原生 Tooltip + 芯片行下方 1 行无跳动微注，**滑过或键盘聚焦即回显该类含义**（移开还原） |
| **S2** | 开题默认 · 深度分段 | 开题默认是即时自动保存——用户想看看 4 档分别干嘛，却怕点错直接写盘 | 深度 4 档分段加入 **Hover / Focus 预读**：鼠标滑过或键盘聚焦 `快答 / 标准 / 深度` 时，下方 1 行说明**先预览该档含义**，移开回弹当前选中档，0 成本试探后再落点击 |
| **S3** | 开题默认 · 底部状态 | v2 的 `已固定 3 项` 仍偏机械计数；清除后万一点错没退路 | 同一单行升级为**自然语言回读句**（直接复用 `DefaultsButton.tsx` 现成的 `defaultsSummaryItemsOf()`）：**`下场默认：深度档 · 一页备忘 · 官方/学术（其余自动）`**；清除后同位置提供 **5 秒「撤销」**（`store.setPatch` 还原前值，零新命令） |
| **S4** | 方法库 · 详情操作 | 看了半天满意的方法，想**立刻用它开一场研究**却找不到按钮，只能先关再手动 `/method` | 复用 `ResearchHubPanel` 已注入的 `startResearch(prompt, preferredCwd)` + `zh-cockpit.ts` 现成模板 `cmdMethodDraftTemplate`（仅预填新对话草稿、绝不自动发送，严守 D18）：详情页加 **`用此方法起题`**，1 步打通「本次立刻用（起题） vs 长期优先推（设默认） vs 改写定制（编辑/复制）」 |
| **S5** | 方法库 · 左栏手感 | 切到「内置参考」搜索框消失致列表上跳 38px；浏览多条方法要反复点鼠标 | 「内置参考」同高度放轻提示条 `开箱可用 · 5 种常见题型`（**0px 跳动**）；搜索框补内联 `×`；左栏列表支持键盘 **`↑ / ↓`** 上下漫游预览 |
| **S6** | 方法库 · `+ 新建` | 点 `+ 新建` 撞上 3 层纵向堆砌 + 2 块大白板（`SourceSelectionView` 是目前最粗糙的子页） | 收顺为顶部 **3 张并排轻入口卡（基于内置改写[推荐] / 从已完成研究沉淀 / 从零编写）** + 默认只读预展首条内置方法，保留全部 `data-method-source-*` 钩子与状态机 |
| **S7** | 双屏 · 键盘无障碍 | `DefaultsPanel` 行标签为裸 `<span>`，键盘与读屏难以关联说明 | 全行补 `<label htmlFor>` + `aria-describedby` 连结动态说明；`←/→` 切深度、`↑/↓` 逛方法、聚焦与悬停同等触发预读说明 |
