---
status: 已定性
opened: 2026-12-11
---

# 两个目标：运行态极简定制，开发态把研究思路写明

> 状态：已定性（2026-12-13 用户确认按 Owner 7 项拍板落两张独立 Issue 卡）
> 问题：这套研究插件作为后来的人能改的基座，要同时成立哪两个目标；运行态的「极致简单的定制」与开发态的「隐性知识显性化」各自改什么、成功长什么样，哪些已决事实不重开。
> 消费者：[研究思路显性化（Goal B，已结）](../../settled_issues/2026-12-13-research-thinking-explicitness.md) · [运行态极简定制闭环（Goal A，已结）](../../settled_issues/2026-12-13-runtime-customization-closure.md)（用户 2026-12-11 直派，2026-12-13 拍板收口）
> 产出的卡：[2026-12-13-research-thinking-explicitness.md](../../settled_issues/2026-12-13-research-thinking-explicitness.md)（Goal B，先行，已结）· [2026-12-13-runtime-customization-closure.md](../../settled_issues/2026-12-13-runtime-customization-closure.md)（Goal A，继行，已结）
> 结论：两个目标拆分落两张独立 Issue（先 B 后 A）：B 补一页「引擎 vs 研究思路」地图、以 DSH `references/` 把两份大技能压回 ≤8,192 并立守卫、补齐三处内置打法对钉与第 0 层实证；A 补同轮正文回读 + 紧凑确认卡、接通 `kind=library`、给 Lead 挂安全窄写库工具并拦截裸改、收口 Method Editor 内置起步只改差异。详见 [2026-12-13-conclusion.md](2026-12-13-conclusion.md)。
> 归档：2026-12-13（下游 Goal B 与 Goal A 两张 Issue 卡均已落地结案归档）
> 界面代：V6.2（基线 V6.1）。首挖 0.4.13，2026-12-13 已按 0.4.14 复核定性。

## 读序

1. [2026-12-13-conclusion.md](2026-12-13-conclusion.md)：当前唯一声音。结论、决策表、最小验证、什么会改变结论。
2. [2026-12-13-evidence.md](2026-12-13-evidence.md)：事实底座与锚点。DSH 原生能力、0.4.13 现状、与过程稿的出入、原型差异。
3. `process/`：2026-12-11 的七篇过程稿。**已被取代**，只为看见改口；其中的做法不再有效。

## 材料

| 文件 | 作用 | 现在算不算 |
|---|---|---|
| [2026-12-13-conclusion.md](2026-12-13-conclusion.md) | 结论、决策表 D1–D6、最小验证、什么会改变结论 | 算，先读 |
| [2026-12-13-evidence.md](2026-12-13-evidence.md) | 事实与锚点（原生能力 / 现状 / 出入 / 原型） | 算，按需查 |
| [process/2026-12-11-two-goals.md](process/2026-12-11-two-goals.md) | 两个目标的工作定义（第一版） | 过程稿；§1 的目标 A 已被结论 D2 取代 |
| [process/2026-12-11-where-we-are.md](process/2026-12-11-where-we-are.md) | 当晚收口的当前立场 | 过程稿；五种说法判定仍被结论沿用 |
| [process/2026-12-11-speech-hooks.md](process/2026-12-11-speech-hooks.md) | 流程文件链与按角色摘句 | 过程稿；链的机制描述仍成立，回读一节未落地 |
| [process/2026-12-11-native-skill-root.md](process/2026-12-11-native-skill-root.md) | 建议用 `bundledSkillDir` 接行业技能 | 过程稿；机制判断成立，结论补了第 0 层与第三条路 |
| [process/2026-12-11-who-fills.md](process/2026-12-11-who-fills.md) | 非专业的人填不对四字段 | 过程稿；「填不对」仍成立 |
| [process/2026-12-11-guide-schemes.md](process/2026-12-11-guide-schemes.md) | 五件事的表 + 六套引导 | 过程稿；五件事仍算，六套引导不算 |
| [process/2026-12-11-provenance.md](process/2026-12-11-provenance.md) | 那一轮谁写的、读了什么、相对 0.4.10 碰了什么 | 过程稿；版本与边界陈述已过期 |

资产：[ux/hub-approaches.prototype.html](ux/hub-approaches.prototype.html)（V6.2 对照页）、[ux/speech-hooks.prototype.html](ux/speech-hooks.prototype.html)（同一套判定的不带工作台片段）。两页都不写盘、不接立项；与正文的差异见 evidence §4。

## 边界

- 本题只钉两个目标的分界、成功画面与现状事实。不改手册、preset、驾驶舱、方法库 schema。
- 不重开已归档的偏好层收口：`protocol.json` 六个 typed 面、lens 留在 `topics.md`、method-library 不动 schema、style 留 v2。正本 = [偏好层](../preference-layer/README.md)。（其中「单场自定义视角写 `custom:<名>`」在 0.4.13 代码里不成立，见 evidence §2.5。）
- 「极致简单」是运行态定制这个动作的质量条；「写明」是开发态的质量条。两者不互相替代。
- `vendor/dsh/` 只读；本轮零改动。
