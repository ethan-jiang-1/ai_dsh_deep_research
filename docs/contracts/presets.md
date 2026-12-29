# 内容组织：按寿命分家，按需披露

> **读法**：本页是 `packages/deep-research-pack/{presets,content}` 的内容组织合同——只定**新内容放哪、怎么长、什么时候动结构**，不维护手写文件清单（盘上目录与 [reference/package-catalog.generated.md](../reference/package-catalog.generated.md) 是清单正本）。
> 相关：常驻面预算 = `content-shape` 门禁；接线守卫 = `tests/pack/contract/{presets-wiring,content-coverage}.spec.ts`；测试落家 = [testing.md](../testing.md)；上游参照（只读，不随仓）= `ai_dsh_company/docs/content-charter.md`。

## 0. 一句话

**先问“这段内容跟谁一起变”，再问“它是不是每轮都必须在场”，最后才决定放哪。** 结构为寿命服务，
不为整齐服务；能按需读的，不放进常驻面；能用盘上枚举验证的，不维护手写清单。

## 1. 四槽：先分清是什么

| 槽 | 本仓对应物 | 典型家 |
|---|---|---|
| 人 | 身份、职责边界、工具面、必须每轮在场的硬规则 | `presets/<role>.patch.yml` 的 persona / 工具行 |
| 流程 | 角色怎么做；跨角色怎么交接 | `presets/<role>/skills/`；跨角色协议在 `content/manual.md` |
| 方法 | 研究视角、题型选择、用户偏好 | `content/lenses/`、lead 的 `question-patterns` skill、workspace `method-library.md` |
| 政策 | 研究类型的条件性、深度、证据门槛、HITL | 分散在 `team-assembly` / `research-brief` / `nodes-contract` / 模板 |
| 实例 | 这一次 run 的变量 | workspace 的 `drt_<slug>/`；不进包 |

“政策”不是第五层；它是 run-type 的条件性，住在使用它的流程/skill/模板里，不另造目录。

## 2. 三层 + 一实例

| 层 | 回答 | 本仓落点 |
|---|---|---|
| engine / contract | 系统怎么跑；随 DSH pin 变 | preset 工具行、`src/content` 注入、`cordis.patch.yml` |
| generic | 所有研究都成立吗 | `content/manual.md`（T0）+ `content/generic/`（按需） |
| run-type | 快速事实 / 探索地图 / 主张验证的差异 | 组队矩阵、research-brief、nodes-contract、模板的条件句 |
| instance | 这一次 run 的具体变量 | run bundle（workspace） |

方法（lens / 题型 / 方法库）是**正交轴**，不是第四层。它跨 run-type 存在，住在数据与选择逻辑里。

## 3. 放哪：按“变更时一起动”分

| 家 | 跟什么一起变 | 怎么长 |
|---|---|---|
| `presets/<role>.patch.yml` | 角色身份 / 工具面 / DSH pin | 加角色或改工具行 |
| `presets/<role>/skills/` | 这个角色的做事方式 | 加 skill 目录；persona 或同角色 skill 点名 |
| `content/manual.md`（T0） | 跨角色、且不加载任何 skill 也必须知道的**不变量与索引** | 加不变量或指针；撞顶时下放，不扩顶 |
| `content/generic/`（缝） | 跨角色、但可以按需读的细则 | 加文件 + T0 指针；每个文件都要被点名 |
| `content/templates/run/` | run 工件的结构（schema 实例） | 加模板 + 写者/解析者/门禁消费者 |
| `content/lenses/` | 证据面数据 | 加文件 + 进 P1–P8 选择表 |
| `content/waves/` | 可执行的研究配方 | 加 recipe + workflow 消费者 |
| workspace `method-library.md` / run bundle | 用户偏好 / 本次实例 | 不进包；harness 只读 |

**判定顺序**：换角色要改吗 → 角色 skill；换研究类型要改吗 → 条件句/模板；换方法要改吗 → lens/题型/库；
只有机制变才改吗 → engine；只有这次 run 变吗 → bundle。四问全“不” = 还没找到不变量，停。

## 4. 生长协议（加新内容的五步）

1. **定性**：用 §1 的四槽和 §3 的“跟什么一起变”选家；不按文件后缀选。
2. **选家**：优先放进已有家。确实没有家，才加新家——并且同一变更里写清“它跟什么一起变、谁消费、
   什么触发搬家”，不先建空层。
3. **接消费边**：内容不是放进目录就生效。persona/手册/skill 点名、P1–P8 选择表、模板写者/解析者、
   run 门禁——至少一条入边；没有入边的资产就是孤儿。
4. **加守卫**：优先**盘上枚举**（新增资产自动进入检查），不维护手写清单。研究类型、P1–P8 这类
   **闭集词表**是例外：它们是决策，不是清单，改它们要同时改三处消费面 + 测试。
5. **补证据**：模型可见变更（persona/skill/手册/模板）要带 L1 真挂载；改手册/提示词装配还要
   snapshot B / L4-lite。keyless 绿只证文件与引用，不证行为。

## 5. 三条缝（可生长，不预建）

- **T0 ↔ generic**：T0 是每轮注入的常驻面，只收“不加载 skill 也必须知道”的不变量与指针；
  细则放 `content/generic/`，由 T0 用 `{{research_pack_root}}/content/generic/...` 指过去。
  撞顶处置序 = **下放 > 压缩 > 升顶**；升顶须同变更登记理由。
- **角色 skill ↔ 共享 skill**：只有**第二个角色**真的要复用同一套方法时，才建
  `presets/_shared/skills/` 并在相关 preset 声明根；不预建。届时 `presets-wiring` 的“只装自己
  skills 目录”断言要**有意**放宽为“自己的根 + 已声明的共享根”，不是静默改。
- **包内容 ↔ run 实例**：包内 `content/` 只读；一切 per-run 变量写进 bundle。run 期间零写回
  手册/模板；`harness(bundle)` 这条不破。

## 6. 什么时候动结构（trigger）

- **manual 撞顶**：`content/manual.md` 超预算，或剩余空间装不下一条新规则 → 先下放一节到
  `generic/`，再谈扩顶；一次下放一节，带 L1/snapshot 证据。
- **第二个角色复用同一 skill**：建 `_shared`，放宽 presets-wiring 的根断言。
- **`presets.spec.ts` 膨胀**：>500 行，或出现第二个**独立合同模型**（不是多一个主题），才按模型拆；
  不按 structure/delegation/hitl 这类主题切片。
- **content 顶层出现新的寿命**（不是新文件）：更新本页 + 加消费边 + 加守卫；不直接往根目录扔文件。
- **新增研究类型 / 题型**：闭集词表变更，同 diff 改模板枚举、组队矩阵、research-brief、测试。

**不算 trigger**：文件数本身、审美上的对称、“参照仓有所以我们也要有”。

## 7. 不做什么

- 不造 product-type / delivery-mode / company 层：本仓只有一套方法论，没有多公司/多产品轴。
- 不造 `content/manifest.json` 或全量清单：清单会腐；盘上枚举 + 消费边才是正本。
- 不预建 `_shared/`、不预拆 `tests/pack/`、不预拆 `presets.spec.ts`：等 trigger。
- 不把能按需读的程序塞进 persona；**例外 = 必须每轮在场的硬门**（HITL 两点、交付顺序、veto），
  因为 skill 加载不保证。
- 不在没有 L1/snapshot 证据时改模型可见内容；不在 keyless 层假装行为已被证明。

## 8. 当前债与下一步

`content/manual.md` 的下放触发（10,000 字符）与硬顶（12,288 字符）正本住 `checks/lib/repo/content-budget.ts`，分别由 `tests/pack/contract/content-disclosure.spec.ts` 与 `content-shape` 门禁把守；硬顶只防失控，不是可挪用的余量。

状态头/读序/恢复细则住 `content/generic/state-and-recovery.md`，证据分级与研究视角细则住 `content/generic/evidence-and-lenses.md`；下放记录、证据与重录窗口边界见 [content-organization-t0 Note](../../notes/implemented/architecture/2026-11-11-content-organization-t0.md)。下一刀候选 = 目录约定，trigger = T0 触及 10,000 字符或新增跨角色规则装不下。

## 8.5 权限面

本包在 `cordis.patch.yml` 自己声明 `permission` 行，**不继承 vendor 整表**：仅保留
`workspace-write`（`approval: ask`）单档并将 `defaultPreset` 钉在 `workspace-write`；
既不提供免审批的 `danger-full-access` 预设，也不暴露 `read-only` 预设（防 `/permission read-only` 穿透被禁用的 `ui-permission` 下拉瘫痪 `drt_<slug>/` 写盘；Critic 只读围栏由 Host 守卫承担）。模型侧的 `sandbox_permissions` 升级请求由
`src/guards/` 的 `ctx.tools.guard` 单调阻断（`[guard:no-sandbox-escalation]`）——研究角色的
全部产物都住在 run 工作区，升级没有合法用途。判据 =
[permission-surface.spec.ts](../../tests/pack/contract/permission-surface.spec.ts) +
[guards-access-and-paths.spec.ts](../../tests/pack/guards/guards-access-and-paths.spec.ts)（⑥）；
决策依据 = [permission-surface-and-sandbox-escalation Note](../../notes/implemented/bug-fix/2026-12-01-permission-surface-and-sandbox-escalation.md)。
面向用户的审批 UX 不变量（正常启动/运行零弹窗；极端例外明示）= [approval-ux.md](./approval-ux.md)。

### 8.6 运行态压缩、离散锚点与硬边界

- **隔离 compaction**：DSH 0.3.0 的 `web-app` 在 Host 禁用 `compaction-basic` / `command-compact` / `tool-result-pruner` 后，本包 5 个研究 preset + 2 个 worker 各自在 `config.plugins` 内挂 `cordis:group`（`isolate.compaction` / `isolate.toolResultPruner`，`thresholdRatio: 0.6`，pruner 保持 `8192/4096/1024`）；`package.json` 三个对应包为 optional peer。
- **离散 `research:run-anchor`**：只由 `researchRun` 投影离散渲染 `slug/phase/hitlKind/deliveredPath/readiness`（不含时间戳/字节数）；`required: true` 只给该 context（重发由 DSH `RuntimeContextProjection` 自动完成，`required` 只用于穿透 `includeRuntimeContext: false` 抑制），且非深研 preset/worker（`method-editor` 明确排除）或未绑定 `slug` 返回 `''`。`research:manual` / `research:defaults` **不加** `required`，避免穿透 `minimal` 的 `includeRuntimeContext: false`。
- **统一 Tier 1 方法索引与 2B 协议能力（V7）**：`research:method-index`（`order: 207`）公开内置 5 条与工作区 `method-library.md` 的紧凑索引（30 条 < 1,000 tokens；`〔默认偏好〕` 收紧为同题排序加权），并在协议锁定后停注；`hitl1_plan` 计划确认卡归入 `hitl1`；`protocol.json` 仍保持 `method.fields` 四字段与 `library_fields_sha256` 口径不变，`defaults/context.ts` 对损坏/读错/未知键/多默认冲突显性注入诊断。决定依据 = [V7 终局 UX 架构收口](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)。
- **运行态硬边界**：`guards` 的 `workflow` tools/execute 事件总超时包装（默认 600s）+ 按 Agent 隔离的连败告警/熔断（4/8，guard 错误豁免，成功/人类消息清零）；`fetch-fallback` 对 `200 OK` Cloudflare/CAPTCHA 空壳只写 `soft_blocked` fail-loud 警示，绝不调用 API 或绕过反爬。
- 证据与边界（含值级调参边界）= [Issue 4 Note](../../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)；真挂载 = `preset.e2e`，投影重发 = [run-anchor.spec.ts](../../tests/pack/contract/run-anchor.spec.ts)，故障谱 = [stream-fault.e2e.ts](../../checks/smoke/stream-fault.e2e.ts)。

## 9. 指针

- 常驻面预算与准入规则 = [`content-shape` 门禁](../../checks/verify/gates/e-workspace.ts)
- 内容接线守卫 = [presets-wiring](../../tests/pack/contract/presets-wiring.spec.ts) · [content-coverage](../../tests/pack/contract/content-coverage.spec.ts) · [method-presets-contract](../../tests/pack/contract/method-presets-contract.spec.ts) · Skill/模板↔解析器双向契约 = [state-machine-and-contract-architecture](../../notes/implemented/architecture/2026-11-23-state-machine-and-contract-architecture.md) · 研究思路显性化与 `SKILL.md ≤ 8,192` 决策 = [research-thinking-explicitness](../../notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md) · 运行态极简定制闭环 = [runtime-customization-closure](../../notes/implemented/feature/2026-12-13-runtime-customization-closure.md)
- 运行期预设认领 = `agentPresets.presetForSession` + `agent-preset/selected`（header 只是创建快照；方法库工具与投影同源，决定理由 = [method-library runtime preset Note](../../notes/implemented/bug-fix/2026-12-13-method-library-runtime-preset.md)）
- 权限与沙箱边界 = [permission-surface.spec.ts](../../tests/pack/contract/permission-surface.spec.ts) · [apply_patch 与写守卫闭环](../../notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md) · [写守卫物理路径解析](../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)
- 换行业与研究思路定制指南 = [research-customization.md](../guides/research-customization.md)
- 测试落家与证据分层 = [testing.md §3 测试词汇与落家序](../testing.md) · [testing.md §L0/L3](../testing.md)
- V7 统一方法元数据与驾驶舱收口 = [V7 终局 UX 架构收口](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)
- 参照仓内容宪章（只读） = `ai_dsh_company/docs/content-charter.md`
