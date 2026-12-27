# Agent Note: DSH 插件缺陷修复：边界优先的证据模型

Status: implemented
Archived: 2026-12-27

## Problem

bug 轨原本只有「四态状态机 + 落地证据」，没有 DSH 插件专用的表面/边界判据：L1/L2/浏览器/模型可见的 bug 会被当纯函数修，低边界绿掩盖高边界红。三组证据与状态翻转没有绑定，修复就绪到修复落地缺红证/绿证/守卫的固定形状；多张卡同批修时也没有聚类与共享根因的写法，同一根因会在第 2、3 张卡上重复交学费。卡模板里没有分诊授权、复现边界、根因证据的固定首行，这些只能靠人记得填；DSH 不变量（fail-loud、model-visible ⟺ logged、registrations are effects、plugins not loop changes、host read-only）也不会进入根因。不把流程显性化，缺陷修复就会停在低边界绿，而 vendor 只读与上述不变量仍不受保护。

## Decision

把 bug 轨从“四态状态机 + 落地证据”补成一套 DSH 插件专用的显性流程：

- **先判表面/边界**：pack lib / client / host plugin / preset / content / startup / install / run / vendor seam；最低真实边界 = ② 行为 / ③ 注册 / ④ 真挂载 / L1 / L2 / 浏览器 / snapshot B/C / L4-lite / 真 run。低边界绿不算修好（[evaluation 的四分离](../../../docs/testing.md)：能加载 ≠ 有行为证据 ≠ 能安装 ≠ 已获交付批准）。
- **三组证据随状态翻转**：排查中 → 修复就绪 = 复现状态 + 根因证据 + 类决策 + 修法 + `## 修复判据` + 分诊授权；修复就绪 → 修复落地 = 红证（同边界、exit≠0、红因正确）+ 绿证（同一命令 exit 0）+ 守卫；修复落地 → 已修 = 判据逐项 + 审查/跳过 + 四分离 + 去向 + 同暂存集。
- **批修复模式**：多张活跃卡同批修时先聚类（卡 → 症状 → 表面/边界 → 共同根因），按根因决定一次修/拆修；共同根因/共享决定 → 一篇批 Note + 每卡自己的 `fix-evidence` + 共享守卫 + `去向：implemented — 批 Note`；卡与 Note 同变更归档；独立机械修复（单卡或同批无共享决定）仍可 `none`。
- **DSH 不变量进入根因**：fail-loud、model-visible ⟺ logged、registrations are effects、plugins not loop changes、host read-only；vendor 只读，机制走 `vendor/dsh/`，不 patch、不以全局安装为依据。
- **卡模板**：[bugs/README](../../../_backlog/bugs/README.md) 增 `## 分诊与授权`（严重级/表面/边界/不变量/触及面/授权）、`## 复现` 的 `复现状态：`/边界、`## 根因` 的 `根因证据：`、`## 牵出的失败类` 的结构化首行、`## 修法`；`## 修复落地` 的 guard 明确“与缺陷同边界”。
- **入口**：bugs/README 顶部与缺陷通道、[_backlog/README](../../../_backlog/README.md)、[methods/README](../../../_backlog/methods/README.md)、[guides/60](../../../docs/guides/dev-loop.md) 都指向方法；guides/60 的证据句与现行 `json fix-evidence` 对齐。
- **不加新门禁**：现有 `backlog-liveness`（判据/fix-evidence/guard）与 `staged-change-pairing`（同暂存集）继续咬落地证据；前端证据先靠模板 + 方法。触发 = 第一张新卡漏了类/授权/根因证据，或第一批共享根因的卡没有互链批 Note；届时按 promote-on-recurrence 评估 presence 门禁（只查在场，不查语义），带红先反证。

## Alternatives considered

- **通用 bug 修复流程（不带 DSH 表面/边界）**：会把 L1/L2/浏览器/模型可见的 bug 当纯函数修；低边界绿掩盖高边界红。不选。
- **新增状态/队列**：破坏四态状态机与 [backlog 制度](./2026-10-12-backlog-process-borrow.md)；不选。
- **现在就加 presence 门禁**：只能证“填了”，不能证“填对”；先让方法和模板跑一张卡，按仓的 promote-on-recurrence 等触发再评估。不选。
- **复述 `diagnosing-bugs` / `reproducing-a-failure`**：方法只做路由和证据标准，诊断技术仍归技能；不选。
- **把 vendor 当可改面 / 把全局安装当机制依据**：违反 [vendor 只读铁律](../../../docs/architecture.md) 与 vendor-pin 纪律；不选。
- **把 `## 修法` 留在 `## 修复关联` 事后补**：翻转时没有“选了什么、为什么不是别的”的记录；不选。
- **逐卡顺序修**：同一根因在第 2、3 张卡上重复交学费，共享守卫也容易缺席；不选。
- **共享守卫替代单卡证据**：共享绿命令没证明每张卡的复现例；不选。

## Verification

- `pnpm verify` → exit 0；`pnpm test` → exit 0。
- `node --test tests/checks/backlog-liveness.test.mjs` → exit 0（方法 frontmatter 与新卡模板未破坏既有生命周期断言）。
- 手工对账：方法 → 卡模板 → bugs/README / _backlog/README / methods/README / guides/60 的链接均解析；guides/60 的证据句与现行 `json fix-evidence` 一致。

## Related

> 2026-11-15 ｜ 决定载体：[bug 修复方法](../../../_backlog/methods/bug-to-fix.md)

## Consequences

- **代价 = 卡模板字段变多**：`## 分诊与授权`、`## 复现` 的 `复现状态：`/边界、`## 根因` 的 `根因证据：`、`## 牵出的失败类` 结构化首行、`## 修法`；换来的是每张卡在状态翻转时有可核的在场证据，落地的 guard 明确「与缺陷同边界」。
- **代价 = 本轮不加新门禁**：只有 `backlog-liveness` 与 `staged-change-pairing` 继续咬落地证据，前端证据靠模板 + 方法；换来的是不以 presence 门禁冒充语义正确，触发条件写死 = 第一张新卡漏了类/授权/根因证据，或第一批共享根因的卡没有互链批 Note。
- **代价 = 批修复要求先聚类**：多张活跃卡同批修要先聚类（卡 → 症状 → 表面/边界 → 共同根因）再按根因决定一次修/拆修，并写一篇批 Note + 每卡自己的 `fix-evidence`；换来的是共享根因不再重复交学费，共享守卫也不缺席。
- **残留风险**：方法只做路由与证据标准，诊断技术仍归 `diagnosing-bugs` / `reproducing-a-failure`；presence 门禁要等第一张真实卡跑完再按 promote-on-recurrence 评估，在触发出现前「填了」不等于「填对」。
