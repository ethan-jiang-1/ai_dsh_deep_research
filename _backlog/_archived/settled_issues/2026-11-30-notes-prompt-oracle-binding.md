---
status: 已结
opened: 2026-11-30
---

# 推敲：C4 prompt 决定的 oracle 绑定——先试点五篇，再决定要不要门禁

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 约定与五篇试点记录见本卡；政策层归 notes/proposed/process 的规则/表面 RFC（Wave 1 已提交）
> 父卡：[notes 信噪比计划](../../issues/2026-11-30-notes-signal-to-noise-program.md) ｜ 证据：[体检材料 §4](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** 146 篇活跃 Note 里 72 篇提到 preset/presets，多数决定的落点是 persona、skill、手册或行配置；但 prompt 没有编译器，snapshot B 只证明「渲染文本变了、要重录」，不证明「Note 里那句还成立」。今天没有一篇 Note 指名一个稳定的 oracle，于是 prompt 面的漂移只有重读才能发现。期望：模型可见面的 Note 至少指名一个可解析的 oracle（snapshot case / `model-experience` / `preset.e2e` 断言），让「这条规则由谁钉住」可查；**先试点五篇，证明约定稳定后再谈门禁**。

**当前情况：** 可用的 oracle 已存在：`snapshot-replay` 的 B 层、`checks/smoke/model-experience.e2e.mjs`、`checks/smoke/preset.e2e.mjs`、`tests/pack/scripts/presets.spec.mjs` 的角色工具面断言。缺的是 Note 与它们的连接；`## Verification` 节里只有命令与数字，没有稳定 id。

**未决问题：** ① 约定形态——在 `## Verification` / `## Testing` 里加一行 `- Oracle: <名称> — <相对路径>`，还是只写路径；推荐带链接，`md-links` 免费把「oracle 还在」变成红灯。② 五篇试点选谁——候选是 `run-bundle-charter`、`data-plane-hardening`、`cockpit-ux-v2-and-dsh-showcase`、`worker-profiles`、`t0-budget-two-tier`；最终按「决定的落点是模型可见文本且 oracle 可指名」定。③ 试点后是否加门禁——先看五篇能不能用同一形态写出来，再决定；不预设答案。

**下一步：** 定约定 → 五篇试点 → 记录「门禁 yes/no + 理由」→ 把约定写进 notes/README 的收件节（或链接到 C2 的 owner 节）。

## 已知与未决

- 已知：四类 oracle 的位置与命令；snapshot B 的语义边界（变更探测，不是真值探测）。
- 未决：约定的字段形态；五篇的最终名单；门禁是否值得做——如果五篇里三篇都指不出 oracle，说明约定不成立，应停在 review 提示。

## 方案与取舍

- **直接加 `note-oracle` 门禁，要求所有模型可见面 Note 指名 oracle**：当前没有稳定形态，会逼出「随便链一个测试」；先试点。
- **给 Note 加 `Oracle:` 头字段**：格式偏离上游；且头字段与正文语义重复；否决。
- **只写命令、不写 oracle id**：命令会变，id 才是稳定锚；否决。
- **把 oracle 写进 `## Consequences`**：语义不对；oracle 是证据，不是代价；否决。

## 判据形状

- **权威事实**：Note 的 `## Verification` / `## Testing` 里的 `Oracle:` 行；oracle 文件的路径与案例 id。
- **读取方**（试点期）：人工 review；（若加门禁）`note-oracle` 只验路径可解析、文件内出现案例 id，不验行为真假。
- **坏输入**：`Oracle:` 指向不存在的路径 → `md-links` 红；指向一个没有该案例 id 的文件 → 门禁红（若加）；指向 Note 自身 → 不计。
- **旧形态**：只对试点五篇生效；其余按 write-time 触达收敛。
- **反证**：把一篇试点的 oracle 改成不存在的 case → 预期红（若门禁落地）；试点期用 review 记录代替。

## 验收标准

1. 约定写在一处（notes/README 或 C2 的 owner 节），含一个正例和一个反例。
2. 五篇试点各有一行可解析的 `Oracle:`；每行指出它钉住的具体断言，不写「见测试」。
3. 五篇里至少三篇能指到具体 case/断言；指不出的如实写「无稳定 oracle」并说明原因。
4. 「是否加门禁」的决定与理由记录在卡上；加则带 `gates.e2e` 案例，不加则写明 review 检查点。
5. `pnpm verify && pnpm test` 绿。

## 执行记录

- **约定**：模型可见面的 Note 在 `## Related` 加一行 `- Oracle: <名称> — <相对链接> — <钉住的断言>`；指不出稳定 oracle 就写「无稳定 oracle」+ 重议条件，不造空链接。
- **五篇试点**：
  - worker-profiles → `tests/pack/scripts/presets.spec.mjs`（角色工具面行 / Lead 禁挂 tool-web）；
  - data-plane-hardening → `snapshots/replay/research-face/snapshot.json`（time-context 注入 turn/step）+ `checks/lib/repo/content-budget.mjs`（手册预算）；
  - run-read-intents → `snapshots/replay/research-face/snapshot.json`（手册状态头/读序）+ `checks/lib/repo/content-budget.mjs`；
  - model-visible-semantics → `checks/smoke/model-experience.e2e.mjs`（首请求手册/工具面）+ `tests/fixtures/skill-golden/manifest.json`；
  - t0-budget-two-tier → `checks/lib/repo/content-budget.mjs`（两档常量）。
- **门禁决定：不加**。`md-links` 已证 oracle 路径可解析；「这一篇是否模型可见」没有稳定分类器，强制门会逼出凑数链接。重议条件 = 出现一次「模型可见变更落地但无 oracle、且造成真实漂移」。
- **宪章改动**：约定先在 RFC 与试点记录；notes/README 的强制条款待 RFC 批准后再落，避免提案未审先改宪章。
- **验证**：五行 `Oracle:` 的链接全部可解析（`md-links` 绿）；`pnpm verify` / `pnpm test` 绿。

## 关闭条件

五条验收有证据；报告列出五篇的 oracle 解析结果与门禁决定；残余（无稳定 oracle 的模型可见面）指向下一张卡。
