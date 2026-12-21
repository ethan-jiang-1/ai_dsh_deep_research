---
topic: 2026-12-21 classics 第三轮探索 charter 计划
intent: 把 RE-31 / RE-51 两份手册第三轮增量消化成 8 条可证伪 charter，在第二轮 21 张修复后的 HEAD 上换维找下一批 20+ P0/P1，并冻结预算、去重与停止条件
---

# 第三轮 charter 计划（classics-round3）

## 0. 起点（冻结）

- 代码版本：`fce569cd docs(research): close out classics round-2 fixes`（本轮执行期间由外部快进 39c15adf → 15bba51d
  `test: type SessionId targets in BUG-909 helper test` → fce569cd；工作树干净）。
- 前两轮：BUG-856–888（33 张）与 BUG-889–909（21 张）已全部修复归档；不重报已修形态。
- 本轮目标：≥20 张新 P0/P1（P2 仅当确证且值得记），**只报不修**。
- 预算：keyless 单轮；不改 `vendor/dsh`，不改生产代码、测试与既有卡；PoC 落 `runtime/classics-round3/<hunter>/`
  （gitignored）。收口只新增 `_backlog/bugs/BUG-9xx-*.md`、本题名目录与本页索引。
- 已知残余：coverage radar 落盘于 `runtime/smoke-workspace/vitest-coverage/coverage-summary.json`（只作探索地图，不作 KPI）。
  低覆盖（<80%）集中在 `client/apply.ts`、`client/sidebar/ResearchSidebarShell.tsx`、`SidebarBrowserSections.tsx`、
  `ResearchSessionRow.tsx`、`ResearchEvidenceTab.tsx`、`GraphVersionRail.tsx`、`WorkerChips.tsx`、`DefaultsPanel.tsx`、
  `useDraftState.ts`、`useRunSourcePicker.ts`、`StudioInspectorPane.tsx`、`useEvidencePreview.ts`、`doctor/profile-read.ts`、
  `doctor/cli.ts`、`doctor/team-layer.ts`、`fetch-fallback/{index,config}.ts`、`lib/events/journal-wire.ts` 等。

## 1. 两份手册的第三轮消化（只留新招）

前两轮已经把「judge 负控 / ParseGap 差分 / 终态矩阵 / 装配 wiring / vendor seam parity / 事件形状 parity」用掉。
第三轮**换维**，不再重复扫 gate 的同一批输入：

### RE-31 动态验证五重武器

| 武器 | 第三轮可操作落点 |
|---|---|
| 变异测试 | 对**低覆盖分支**做「删掉这一条 `if`/`&&`，现有测试还绿吗」的临时 mutation（只在 PoC 里直接调用或临时拷贝，不改树）；重点：错误处理分支、empty/loading 分支、失败回滚。 |
| 差分 & 蜕变 | 同事实多投影/多 reader 对拍：UI 投影 vs 底稿、live 状态 vs 冷读、settings 写入 vs 读回、doctor 读 profile vs vendor 读 profile、命令入参 vs 命令解析。 |
| PBT | 对剩余纯函数做性质：`plan-*`、`graph-model`、`brief-*`、`text-fold`、`markdown-mask`、`runs-catalog`、`sidebar-partition`；不变量：幂等、排序稳定、全称守恒、丢弃不崩。 |
| Fuzzing | 喂边界输入：frontmatter/YAML/JSON 重复键、BOM、CRLF、全角标点、代理对、超长行、`..`/symlink/大小写/Windows 分隔符、空数组、未知枚举。 |
| 特征测试 | 投影保真：任何字段丢弃/截断/错误回退都是候选；「渲染不崩」不算证明。 |
| 分诊工厂 | 每条候选必须有一条可复跑命令 + 观察输出；纯读码猜测不入卡；先与 BUG-856–909 查重。 |
| Agent 层反博弈 | 门禁/runner 自身也会被骗：自述、可选参数默认值、`??` 回退、try/catch 吞错、测试只走 happy path。 |

### RE-51 测试即数据 / 约束 DSL / 双投影 / 三域

| 主题 | 第三轮可操作落点 |
|---|---|
| 双投影（Printer/Parser） | 驾驶舱的状态页 / 证据页 / 图页 / 侧栏 / 收件台是否都消费同一个 canonical 事实；哪一路还在读 `null` 当 0、读旧字段、丢字段。 |
| 审批与侧信道 | 方法库草稿/发布/删除/回滚是「状态写入」不是「文本显示」：读回、冲突、队列重入、失败回滚。 |
| 三域保护 | 测试数据/runner/生产代码的写边界：方法库写边界、profile/settings 写边界、doctor 是否只读、工具是否越权写。 |
| 载体阶梯 | 不造新 DSL；候选若有共享表价值，只在卡的「牵出的失败类」里写建议，本轮不落资产。 |
| 反认知投降 | 不追测试数量；只追「删掉守卫会红吗」与「真实入口下还成立吗」。 |

## 2. 本轮 charter（先冻结，再执行）

每条：`ID｜要杀死的命题｜最低层｜oracle / 变异｜停止条件`。

| ID | 假设（要杀死的命题） | 最低层 | oracle / 变异 | 停止条件 |
|---|---|---|---|---|
| **R3-C1** UI 交互与状态机 | 「低覆盖 UI 组件的交互/effect/搜索/排序/键盘/弹窗已被测试覆盖」 | React 组件 + 纯状态（jsdom） | 触发事件与真实 props 变化；对拍同一事实的 UI 投影与底稿；核对 effect 依赖、reset、stale closure、索引漂移 | 找到 ≥1 个新可复现缺陷或 30 分钟无新 |
| **R3-C2** 方法库并发与文件事务 | 「草稿/操作队列/监听/写边界已覆盖冲突、失败、重入、回滚」 | 纯函数 + fake timers + 临时 fs | 交错序列（编辑+保存、删除+重读、并发 op、watch 触发）、symlink/路径、失败后重试 | ≥1 个新缺陷或 30 分钟 |
| **R3-C3** doctor / startup / settings / profile | 「安装形状、flags、环境优先级、设置默认值、读回都对」 | 纯函数 + 临时 home + spawn | 同输入喂 doctor 与 vendor 读面；空/缺/坏/重复/大小写；`--home`/`--profile`/`--install-anchor` 边界；写入后读回 | ≥1 个新缺陷或 30 分钟 |
| **R3-C4** 工具链门禁自身 | 「verify / gates / release / docs / clean / build 脚本不会空跑、误绿或漏报」 | 临时目录 + 直接跑脚本 | 在临时副本上删一个文件/改一个字段看 gate 是否仍绿；对 `NO_CASE_GATES`、`allFiles()` 跳过面、入口 exit 码；参数解析边界 | ≥1 个新缺陷或 30 分钟 |
| **R3-C5** 事件折叠与投影剩余面 | 「journal-wire / patch-targets / brief / receipt / protocol / run-fold / activity / team-members 等剩余折叠器只测了正常出口」 | 纯函数 | 喂 unknown kind、重复 seq、乱序、缺字段、压缩事件、seeded fork、非 user source；同事件多折叠器对拍 | ≥1 个新缺陷或 30 分钟 |
| **R3-C6** run 门禁 / plan / evidence 剩余面 | 「final-target / artifact-read / evidence-matrix / brief-schema / claims-verdicts / plan-* / review-readiness 的边界已封」 | 纯函数 + 临时 bundle | 对抗性合法形状（空、缺、0、null、重复、互斥、跨轮、跨 cwd）；计数守恒；parser vs executor 对拍 | ≥1 个新缺陷或 30 分钟 |
| **R3-C7** content / presets / guards / host / fetch-fallback | 「授权、工具面、内容过滤、URL 策略与 host 装配的边角已覆盖」 | 纯函数 + 临时 fs + 真 Cordis 原语 | 越权写、路径/URL/主机名边界、preset 切换、content 注入、guard 参数形状、socket/fetch 回退 | ≥1 个新缺陷或 30 分钟 |
| **R3-C8** workspace catalog / sidebar partition / inbox / titles | 「工作区/侧栏/收件台/标题的 scope key 与排序去重已同源」 | 纯函数 + jsdom | 同 slug 跨 cwd、版本排序、删除/重命名、缺失目录、unreadable、inbox 状态映射、标题回退 | ≥1 个新缺陷或 30 分钟 |

### 已预判的高价值方向（不占 charter 名额，先打）

1. `client/apply.ts` 的 effect / 注册 / dispose 是否成对；HMR 重挂是否残留旧 listener 或旧 store。
2. `useDraftState` / `useOperationQueue`：并发操作、失败后草稿是否回滚、保存期间切换条目是否把 A 的草稿写进 B。
3. `doctor/cli.ts`：`--profile`、`--home`、`--install-anchor`、`--install-only` 的参数组合与相对路径。
4. `checks/verify` / `tools/*`：某个 gate 在临时副本删掉关键输入后仍绿（vacuous pass）。
5. `GraphVersionRail` / `WorkerChips` / `StudioInspectorPane` / `ResearchEvidenceTab`：空/loading/缺失/错误态。
6. `lib/events/journal-wire.ts`、`patch-targets.ts`、`research-references.ts`：wire 形态、引用解析、补丁目标。

## 3. 分诊与交付

- 每条候选：一条命令可复跑 PoC → 输出与预期对照 → 与 BUG-856–909 查重 → 建 `_backlog/bugs/BUG-<N>-<slug>.md`
  （`status: 排查中`，`severity: P0|P1|P2`，`source: contract|audit|toolchain|e2e`）。
- 授权行写「用户 2026-12-21 直派探索（只报不修）」。
- 收口：回填题名页 `产出的卡` 与 `结论`；更新 `_backlog/research/README.md` 索引；跑 `pnpm verify` 确认新卡不破门禁。
- 本轮**不改生产代码、不加测试、不修 bug**。
