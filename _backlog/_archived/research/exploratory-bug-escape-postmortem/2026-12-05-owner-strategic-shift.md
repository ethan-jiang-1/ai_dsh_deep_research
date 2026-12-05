---
topic: 项目 Owner 深度战略反思：AI 原生富客户端插件的长期质量架构演进
intent: 超越单点修补，从仓库四个月演进规律、vendor/dsh 工程对照与 AI 研发非对称性出发，确立长期做对的五大战略转向、资产负债表再平衡方案与反虚荣北极星指标
---

# 项目 Owner 深度战略反思：为什么我们很重视测试，却还是反复踩坑——以及长期怎么彻底做对

> 本文是 [2026-12-05-escape-anatomy-and-data.md](2026-12-05-escape-anatomy-and-data.md) 与 [2026-12-05-structural-blind-spots-and-roadmap.md](2026-12-05-structural-blind-spots-and-roadmap.md) 的深水区续篇。前两篇回答了「漏了什么、直接断点在哪」；本篇站在**项目长期 Owner** 视角，回答更根本的问题：**这套质量体系为什么会演化成今天这个样子？今后在战略、架构、资产组合与研发机制上，究竟要做什么深层转向，才能换来 6–18 个月的复利收益而不是越堆越重的维护税？**

---

## 一、拉长到 4 个月全周期，看清一个被遮蔽的真相

如果只看最近 3 天的 205 个 bug，很容易得出局部结论（「UI 改大了」「mock 写假了」）。但把全仓 627 张归档缺陷卡（`BUG-001..639`）按时间窗拉开，一幅震撼的演进图谱立刻浮现：

| 阶段 | 缺陷区间 | 卡数 | 严重级（P0/P1/P2） | 缺陷主战场分布 | 当时仓库的真实形态 |
|---|---|---:|---|---|---|
| W1（9–10 月） | `BUG-001..050` | 50 | 0 / 9 / 24（17 旧卡无级） | 早期 run / preset / pack 底座 | ~5K LOC 的 Headless 研究套件 |
| W2（11 月初） | `BUG-051..200` | 150 | 0 / 20 / 130 | `pack-lib` 39、`checks/tools` 27、`client` 24 | 驾驶舱与 run 门禁同步扩张 |
| W3（11 月中） | `BUG-201..350` | 138 | 0 / 5 / 133 | **`checks/tools` 127（92%！）** | **验证与工具基建膨胀成「第二套软件」，大量自修** |
| W4（11 月底） | `BUG-351..514` | 164 | **5 / 57 / 102** | **`client` 91（55%）**、`checks/tools` 40（24%） | 驾驶舱演变为重状态 Web 应用 |
| W5（12-04~05） | `BUG-515..639` | 125 | **2 / 73 / 50** | **`client` 82（66%）**、`pack-lib` 22、`host` 11 | 接管 DSH 原生侧栏 + 视觉简报，全面富客户端化 |

**这张纵向表揭示了两个极其深刻的一级真相：**

1. **我们的产品形态已经完成了代际跃迁，但质量基础设施还停留在上一代。**
   - 9–10 月建测试体系时，本仓是一个以 YAML/Markdown/CLI 审计为核心的 Headless 插件，用无类型 `.mjs` 脚本 + 正则/盘面静态门禁完全够用；
   - 到 12 月，产品代码 40,288 行中，**`src/client`（24,651 行，61.2%）+ `src/lib`（11,013 行，27.3%）合计已占 88.5%**——它本质上已经是一个**深度嵌入宿主平台的重状态 React + 实时流 + 多面板协同 Web 应用**；
   - 然而我们的测试体系**至今没有完成这次代际升级**：334 个测试文件 100% 仍是无类型 `.mjs`，`tests/cockpit` 被排除在类型检查之外，生产代码积累了 170 处类型逃逸强转，且没有 `src/**` 粒度的 per-file 覆盖率诊断。

2. **我们的验证基建（`checks/` 32,594 行）自身已经膨胀成一座需要重兵运维的「次生 Bug 工厂」。**
   - W3 单波就在 `checks/tools` 修了 **127 个 bug**，W4 又修了 40 个，12-03 SBTM 再修 30+ 个——累计 **~200 个缺陷竟然花在修我们自己写的门禁、正则解析器、CLI 包装器和测试壳上**！
   - 反观 `vendor/dsh` 自身（对照 `vendor/dsh/docs/testing.md` 与 `vendor/dsh/docs/defensive-patterns/`）：上游几乎不靠 60 道手写正则门禁护体，而是靠**强 TypeScript 测试面 + 真实小型客户端测试运行时（`@deepseek-ai/dsh-client-test-runtime`）+ per-file 100% 覆盖率（用于删死代码与扫未测分支）+ 少量极硬的架构防御法则**。

---

## 二、深层根因：为什么「强调测试」在 AI 原生研发下反而会失效？

作为这个项目的 Owner，必须直面一个很少被说破的**AI-Native 研发非对称规律**：

- **生成态（写新功能）**：无论是人类还是 Agent，在实现一个大特性（如 `ec8e8462` +6,308 行）时，天然沿**最低阻力路径**推进——
  - 查不清 `vendor/dsh` 某个内部类型？顺手写个 `(layout as { activePanelId?: string })` 让 `tsc` 闭嘴；
  - 单测需要 `scoped.layout`？顺手在无类型 `.mjs` 里写个 `{ activePanelId: 'research-hub' }`——**同一个大脑/上下文同时写了错误实现和迎合该错误的 Mock（确认偏误闭环）**；
  - 新组件要过滤工作区？顺手写个局部 `useState`，不去重构四个兄弟面板共享的 Store；
  - 接管 `ui-sidebar` / `sidebar.workspaces`？看到 UI 渲染出来、三个分组对了，就以为接管完成了，根本不知道上游 `vendor/dsh/packages/client/ui-workspace/tests/` 里躺着 **~420 KB 的类型化交互测试**（`workspace-browser` 132KB、`workspaces-service` 71KB、`rows` 61KB、`apply` 48KB、`session-actions` 42KB、`tree` 39KB、`shortcuts` 12KB、`rename-assembly` 12KB）在默默守护几十条长尾交互不变量！
- **对抗态（探索性测试）**：换一个独立上下文，唯一目标是「对照真实 `vendor/dsh` 源码和真实浏览器把系统打坏」，瞬间就能把生成态埋的所有捷径成批挖出来。

**这条非对称规律推出一条决定长期成败的铁律：**
> **在 AI 高速产出的仓库里，任何「依赖开发者/Agent 自觉记住并遵守的散文纪律」，在大改动压力下都会系统性失守；唯一长期复利有效的，是把纪律改造成「物理上绕不过的编译器墙」和「走正道比走捷径更省代码的成功之坑（Pit of Success）」。**

---

## 三、长期做对的五大战略转向

不是零碎补几个单测，而是从**测试资产哲学、平台集成架构、资产负债表、验证方法、研发闭环**五个层面做战略校准。

### 战略转向 1：测试资产代际升级——从「无类型 `.mjs` + 手写 Stub」迁徙到「类型化 `.ts`/`.tsx` + 真 DSH 运行时夹具」

这是全仓 **ROI 最高、最不可绕过** 的根本投资。

1. **新测试全面 TypeScript 化（告别无类型 `.mjs` 盲区）**：
   - `tests/cockpit/**` 与 `tests/pack/**` 的新建测试文件支持并默认采用 `.spec.ts` / `.spec.tsx`（Node 经 `--import tsx/esm` 原生跑，零新框架依赖），并纳入 client/host 对应 `tsconfig` 检查面；
   - 存量 `.mjs` 测试不搞大爆炸重写，按「触碰即迁 + client-plane 棘轮只降不升」自然新陈代谢。
   - **直接收益**：只要 `layout` 的类型来自真 `ILayout`，`activePanelId` 这种虚构字段在测试文件和源码里**双边都编译不过**，`BUG-613` 整类共享幻觉从源头绝迹。

2. **建设「成功之坑」——仓内唯一真 DSH 测试运行时夹具（对标 `vendor/dsh` `client-runtime`）**：
   - 现状为什么 88% 客户端测试都在手写假 stub？因为直接装配真实 `Context` + `SlotRegistry` + `LayoutController` + `LocaleRuntime` + `SidebarRightTabRegistry` + `SessionStore` + `SessionTitleService` + 规范 `tool/result` 事件太繁琐，Agent 本能会手搓一个 10 行假对象！
   - **治本之策**：在 `tests/` 沉淀两套薄而完备的**类型化真运行时夹具**：
     - `createResearchClientRuntime()`：真实 `Context` + `SlotRegistry` + `LocaleRuntime` + `SidebarRightTabRegistry` + **`LayoutController`** + **`RemoteMock`** + 经真实 DSH 类型约束的 `sessions`/`workspaces`/`uiWorkspace`/`shortcuts` 控制器；
     - `createResearchHostRuntime()`：真实 `Context` + **`SessionStore`** + **`SessionProjectionRegistry`** + **`SessionTitleService`** + **`ToolRuntime`** + 经 `vendor/dsh/packages/session/session-format-v0-to-v1` 校验过的事件构造器。
   - 当 5 行代码就能起真 DSH 运行时、且手写假对象过不了类型检查时，**正确做法就成了阻力最小的路径**。

3. **建立单点受控的 DSH Anti-Corruption Layer（防腐缝层），清零匿名强转**：
   - 全包 170 处 `as unknown as` / `as any` / 匿名结构强转全部冻结为只降不升基线（接入已有 `semantic-guardrails.test.mjs`）；
   - 所有对 `vendor/dsh` 服务的读取、事件解包与可选能力适配，收口到**唯一的 `src/client/dsh-seam.ts` 与 `src/host/dsh-seam.ts`**，业务组件与纯折叠模块只消费强类型出口，**零匿名强转**。未来每次升级 `vendor/dsh` pin，也只需审这两个缝文件，换 pin 成本同步断崖下降。

---

### 战略转向 2：确立「平台表面替换红线」与「内化 DSH 防御架构铁律」

技术债不能全指望测试兜底——**架构设计决定了一个模块会不会天然长出 50 个 bug**。

1. **表面替换引力法则（Composition >> Replacement）**：
   - `ec8e8462` 的 60+ 侧栏缺陷给出最贵的架构教训：每替换一个像 `ui-workspace`（420 KB 测试）这样成熟的上游表面，就会瞬间接盘它全部长尾交互复杂度；
   - 今后任何 UI/UX 演进，严格按三梯队决策：① 优先槽位插入 + 词典/令牌定制 + 投影数据驱动；② 次选上游可扩展点（如未来 DSH 开放 `sidebar.newSession` / 分组槽时立刻回迁瘦身）；③ 确需替换原生表面时，**必须先从 `vendor/dsh/packages/client/<pkg>/tests/` 反向提取上游行为对等契约（Parity Contract）**——至少逐项明确 6 个维度：**破坏性操作撤销与二次确认、快捷键与面板激活门、A11y 树/焦点/IME、错误与退化态、多工作区与冷会话生命周期、引用释放与清理落点**。

2. **把 `vendor/dsh/docs/defensive-patterns/` 的核心法则真正落实到本包客户端架构**：
   复查上游 5 篇 `defensive-patterns/*.zh.md` 可以看到，本轮爆发的多波缺陷几乎逐条命中上游早已总结的反模式，必须从架构上一次性收口：
   - **「共享状态只有一个所有者」**：建立薄的客户端共享状态域（`selectedWorkspacePath`、`archivedSessionIds`、`hubLeaveGuard`、`deliveredReceipt`），侧栏 / StartCard / Hub / HeaderPill / StatusTab 全部只读订阅，严禁组件各自持局部副本或各自判定；
   - **「一个值只表达一个事实」**：彻底分离 `persistedTitle` vs `displayTitle`、分离 `unreadable` / `corrupt` vs `absent` / `pending`，严禁把读失败折算成「尚未生成」或「正常进行中」；
   - **「Projection 是唯一的读取与计算路径，冷读是最后手段」**：清理各组件私自回扫文件/重算状态的分叉，统一经 Host Projection 与单一 `readArtifact` / `decodeDeliveredReceipt` 出口；
   - **「异步状态不是同步状态，时序不承载正确性」**：凡含并发拉取/轮询/流订阅的 Hook（`MethodLibrary`、`FinalTab`、`Status/Graph/Config` Feed），统一使用单一代次令牌（epoch/generation）+ 统一中止清理模型，禁止手写散落 `ref` 拼时序。

---

### 战略转向 3：对测试与门禁做「资产负债表再平衡」——该砍的砍、该补的补

88K 行测试/检查对 40K 行产品代码（2.19×）的现实警告我们：**继续盲目增加测试和门禁总量是短视的；真正高长期收益的是结构换血。**

#### A. 明确「冻结与减法」的资产（不再往里投精力）
1. **冻结新增纯文档/元数据/流程格式类 L0 门禁**：62 道门禁里已有 ~48 道守外壳，边际安全收益接近零，反而在每次合法改动时消耗大量维护精力；持续按 D61 R4 合并重叠检查，让 `checks/`（32.6K 行）和 `tests/checks/`（77 份）**停涨缓降**。
2. **废除「为每个 BUG 堆一条孤立样例」的测试膨胀惯性**：单点回归用例只做短期止血；只要某类问题出现第 2 次，优先升级成**共享原语 + 编译器规则或状态机属性测试**，并清理被吸收的冗余样例。
3. **清零「僵尸 `dev-only` 冒烟」**：一条冒烟如果既不进 Push/Nightly 自动执行、也没有明确退役计划，就会像 `product-boot` / `cockpit-locale` / `channel-start` 一样静默腐烂。铁律：**要么进 CI/Nightly 保持活血，要么把断言下沉进进程内快测后直接删除，不留半死不活的中间态。**
4. **修正失真的度量账本**：重写 `asset-ledger.mjs` 的 `oracleType` 推导，取消 `prodImports.length >= 2` 自动判 `canonical` 的虚高规则，让「真 DSH 原语测试」与「手写 stub 测试」在账本里黑白分明。

#### B. 明确「必须战略补足」的四类高复利资产
1. **第一级防线：全仓 `ts.TypeChecker` 架构与原语语义守卫（毫秒~数秒，全仓一击必杀）**
   - 直接扩展已在 `pre-commit` 运行的 [`semantic-guardrails.test.mjs`](../../../../tests/checks/repo/semantic-guardrails.test.mjs)，用 **6 条跨文件硬禁令** 替代几十个容易漏兄弟文件的局部测试：
     1. 禁止业务代码新增 `as unknown as` / `as any` / 匿名 DSH 接口强转（棘轮清债）；
     2. 禁止绕过唯一 BOM-safe 读取原语直接 `JSON.parse(readFileSync(...))`；
     3. 禁止绕过唯一大小写无关原语写裸 `.endsWith('.md')`；
     4. 禁止在仓内维护第二套跨进程文件锁实现（全仓唯一原子接管锁原语）；
     5. 禁止在非 seam/store 模块直接私自拼装交付态或跨面板工作区筛选态；
     6. 现有 4 条（`RunView` 唯一入口 / 闭集穷举 / 静默 catch / `AbortController`）持续护航。
   - **同步补齐两处毫秒级 L0 断档**：① `packDepsIssues`（含 ESM + CJS + `dsh.client.inject`）接入 L0 `pnpm verify` 与 Push CI `typecheck` job，彻底消灭 P0 `BUG-608` 逃逸；② 修复 `change-scope-route.mjs` 的单星 glob 漏洞（`tests/cockpit/client/**/*.spec.mjs`）。

2. **第二级防线：核心有状态交互的「状态机 / 属性交错测试（Stateful Property Testing）」**
   - W4/W5 实证表明，传统「步骤 A → 断言 B」的脚本测试抓不住异步交错缺陷（`BUG-595/596/601/607/614/616/618/626/629`）。
   - 长期最划算的投入，不是写 200 条静态 UI 快照，而是为本包最复杂的 **4 个有状态核心** 建立轻量操作序列/属性模型测试（快至百毫秒级，跑进 `pnpm test`）：
     1. **方法库操作队列 + 教练流状态机**：随机/系统交错 `edit / save / cancel / turn-end / stream-drop / retry / switch-draft`，恒定断言「永不卡死 `sending`、取消绝不脏写、`edit` 永不覆写只读名、断流后必可重试」；
     2. **终稿多产物加载与缓存状态机**：交错 `mount / switch-session / reload / abort / brief-corrupt / body-absent / verdicts-r3+`，恒定断言「旧请求中止永不污染新态、故障永不静默隐藏、有效视图不被缺件锁死」；
     3. **侧栏 × StartCard × Hub 跨面板导航与工作区联动状态机**：交错 `select-workspace / delete-workspace / archive-current / undo / switch-hub / shortcut(new/fork/rename/archive)`，恒定断言「删目录不锁死、归档不死屏、Hub 离页守卫不可被任意路径绕过」；
     4. **Host 会话标题与冷恢复状态机**：直挂真 `SessionStore` + `SessionTitleService`，交错 `live turn/end / in-flight LLM title / guard remediation / cold zstd / legacy event`，恒定断言「零重入崩溃、不杀在途命名、不污染人类输入投影」。

3. **第三级防线：`packages/deep-research-pack/src/**` 专属 Per-File 覆盖率雷达（补齐 D62 缺口）**
   - 借鉴 `vendor/dsh/docs/testing.md`，不搞机械 100% 刷分，而是把当前无用的全仓 `all files 76%` 改造成 **`src/**` per-file 覆盖率诊断**（Push CI / 本地可查）：
     - 专门照亮两件事：① **冷门错误分支与退化态（0% 覆盖的 `catch` / `unreadable` / `corrupt` / `undefined` 分支）**——本轮 `BUG-603/604/623/627/633/636` 几乎全死在从未执行过的退化分支；② **改版后残留的死代码**（直接删，不补废测试）。

4. **第四级防线：稳定可跑的薄真浏览器装配层（把真浏览器变成“真雷达”，而不是“永远 NOT-RUN”）**
   - 重校 `host-health.mjs`：停止在 `client-load.entry` 启动前因开发机常态 `load/cpu > 1.5` 就直接 `exit 2 NOT-RUN`；改为启动前记录主机快照但照常运行，**仅当真失败且伴随连接死亡/超时时**才按主机不健康归因 `NOT-RUN`；
   - 把 `product-boot` 的关键首屏契约与 `cockpit-locale` 的中英窄屏几何断言整合到统一、精简、进 CI/Nightly 的真浏览器薄壳中，加上 **3 条高危真实用户端到端主旅程**（归档→撤销→还原；Hub 编辑→快捷键离页拦截；已交付报告→终稿/简报/窄屏无截断），且全程强制 DSH `pageerror` + `console.error` 零异常守卫。

---

### 战略转向 4：把「探索性测试」从「上线后大扫雷」前移为「高风险改动合入前门关」

既然探索性测试已经证明是本仓**检出率最高的武器**，战略上就不该等合入 +9,000 行之后再花 5 波救火：

1. **切片上限纪律**：单个 UI/UX 或跨面特性合入尽量控制在可独立探索的垂直薄片（避免 `+6,000` 行大爆炸提交）；
2. **高风险改动触发「合入前 1 轮独立上下文对抗探索」**：当且仅当改动满足以下任一条件时，在合入前强制跑 1 轮短预算（keyless）独立上下文探索——① 禁用/替换 DSH 原生插件或槽位；② 新增跨面板共享状态或快捷键接管；③ 新增/重改 Host 会话生命周期或持久化编解码；
3. **探索固定打三张牌（不靠临场发挥）**：① **源码契约核对**（逐个核对新触及的 `vendor/dsh` 服务与事件定义）；② **退化交叉矩阵**（正常主路径 × `BOM / .MD / unreadable / abort / deleted-workspace / cold-session`）；③ **兄弟调用点横扫（Sibling Sweep）**——凡修一处结构类 bug，同次必须全仓 grep 全部同类消费者并收口到共享原语，终结「今天修 A、明天 B 复发」的消耗战。

---

### 战略转向 5：换掉虚荣指标，用四条「反虚荣北极星指标」牵引长期演化

今后衡量本仓质量工程是否真正变强，**不再看「测试条数又涨了多少」「门禁又加了几道」**，而是只盯四条硬指标：

| # | 北极星指标 | 当前基线（2026-12-05） | 6 个月健康目标 | 为什么它不能造假 |
|---|---|---:|---:|---|
| 1 | **`src/` 类型逃逸数**（业务代码内 `as unknown as` / `as any` / 匿名 DSH 强转） | **170 处** | **≤ 15 处**（且 100% 收口在唯一 `dsh-seam.ts`） | 直接度量编译期对 DSH 边界的真实可见度 |
| 2 | **真 DSH 原语测试占比**（校准 `asset-ledger` 后，client/host 测试直挂真 DSH 类或规范 schema 的比例） | **~12%**（client 6/50） | **≥ 70%** | 戳穿「手写 stub 假 `canonical`」泡沫 |
| 3 | **特性合入后 7 天逃逸密度**（P0/P1 逃逸数 ÷ 净增 KLOC）& **同类跨文件 30 天复发数** | 近期 UI 大改 **~8.3 P0/P1 / KLOC**；多类 48h 复发 | **< 1.0 P0/P1 / KLOC**；同类跨文件复发 **= 0** | 用带分母结果度量「是不是真的不漏了」 |
| 4 | **验证体量效率比**（`tests+checks` / `src` LOC 比 & `checks/` 净行数） | **2.19×** / `checks/` 32.6K 行 | **≤ 2.0×** 且 `checks/` 净缩减 | 强制逼出「高杠杆替换 + 减法代谢」，防官僚反弹 |

---

## 四、按长期复利排序的演进路线（分三步走，绝不搞大爆炸重写）

如果作为 Owner 亲自带队推进这套战略升级，**最稳妥、最小破坏、最高复利**的落地顺序是：

1. **第一步 · 立刻止血 + 校准仪表盘（1–2 天，极低风险）**：
   - 补上最痛的两处执行断档：`packDepsIssues` 进 L0/Push CI（根治 P0 `BUG-608`）、修 `change-scope-route.mjs` 嵌套 glob 漏跑；
   - 重校 `host-health.mjs` 解除本地真浏览器永久 `NOT-RUN`，清查并收口 `dev-only` 僵尸冒烟；
   - 校准 `asset-ledger.mjs` 去掉虚高 `canonical` 规则，并补出 `packages/deep-research-pack/src/**` per-file 覆盖率视图——**先让仪表盘说真话**。

2. **第二步 · 建「成功之坑」+ 竖「编译器墙」（1–2 周，最高长期复利）**：
   - 落地 `createResearchClientRuntime()` / `createResearchHostRuntime()` 两套真 DSH 测试运行时夹具，开启 `tests/cockpit/` 与 `tests/pack/` 新测试 `.spec.ts(x)` 类型化；
   - 在 `semantic-guardrails.test.mjs` 上线 5 条高杠杆全仓禁令（类型逃逸棘轮、BOM-safe 读、大小写无关 `.md`、唯一文件锁、唯一共享态出口），优先重构返修最高的 5 个热点模块（`research-sidebar-wiring` / `health.ts` / `src/index.ts` / `StartCard` / `ResearchFinalTab`）并抽薄 `dsh-seam.ts` 与客户端共享 Store；
   - 为 4 个最复杂状态机补齐轻量操作序列属性测试。

3. **第三步 · 制度内化 + 持续做减法（长期常驻）**：
   - 将「表面替换 Parity 清单」「高风险薄片合入前 1 轮独立对抗探索」「修 Bug 兄弟清零」写入 `dev-loop` 与 `exploratory-verification` 触发条件（只增高杠杆触发，不加日常机械审批）；
   - 冻结纯文档/元数据 L0 门禁增长，按季度做 `checks/` 瘦身代谢，按四条北极星指标复盘。

---

## 五、一句话总结（Owner 的长期定力）

**我们过去一年最宝贵的资产，是已经建立了「重证据、先红后绿、诚实分列未跑、不迷信 E2E」的工程文化；但下一步能不能真正越走越轻松，不取决于再多写多少条单测或再多加多少道文档门禁，而取决于我们能否勇敢完成一次重心切换：把验证从「外围流程外壳 + 事后补样例 + 无类型手写 Mock」，彻底搬回「编译器强类型契约 + 真 DSH 运行时夹具 + 全仓共享原语 + 有状态交错模型 + 合并前薄片对抗」。**
