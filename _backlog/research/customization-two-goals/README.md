---
status: 调研中
opened: 2026-12-11
---

# 两个目标：运行态极简定制，开发态把研究思路写明

> 状态：调研中
> 问题：这套研究插件作为后来的人能改的基座，要同时成立哪两个目标；运行态的「极致简单的定制」与开发态的「隐性知识显性化」各自改什么、成功长什么样，哪些已决事实不重开。
> 消费者：用户 2026-12-11 在本对话直派（尚无 issue 卡）。
> 产出的卡：—
> 结论：未定性。审阅先读 [2026-12-11-where-we-are.md](2026-12-11-where-we-are.md)。更早的篇是过程，文首或文末有后记，后记以前的做法不再有效。
> 界面代：V6.2。基线是已结案的 [V6.1](../../_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md)。发包号仍是 0.4.10。

## 读序

1. [2026-12-11-where-we-are.md](2026-12-11-where-we-are.md)：当前立场。不在对话里的审阅只读这一篇也能审。
2. [2026-12-11-speech-hooks.md](2026-12-11-speech-hooks.md)：流程怎么挂。与上一篇同一套说法。
3. [2026-12-11-two-goals.md](2026-12-11-two-goals.md)：两个目标的工作定义。第 1 节尚未按晚上这一刀改写。
4. 过程篇：[who-fills](2026-12-11-who-fills.md)、[guide-schemes](2026-12-11-guide-schemes.md)。
5. 目标 B，与运行态这一刀分开：[native-skill-root](2026-12-11-native-skill-root.md)。

## 材料

| 文件 | 作用 | 现在算不算 |
|---|---|---|
| [2026-12-11-where-we-are.md](2026-12-11-where-we-are.md) | 当前立场、改口、请审的点。界面代是 V6.2，基线是 V6.1 | 算，先读 |
| [2026-12-11-provenance.md](2026-12-11-provenance.md) | 这一轮谁写的、读了哪些原件、相对 0.4.10 碰了什么 | 交代，不当做法 |
| [2026-12-11-speech-hooks.md](2026-12-11-speech-hooks.md) | 流程文件链，以及一句话怎么摘进任务书 | 算，与上篇一起 |
| [2026-12-11-two-goals.md](2026-12-11-two-goals.md) | 两个目标的工作定义 | 目标仍算；目标 A 的成功画面原文待审 |
| [2026-12-11-native-skill-root.md](2026-12-11-native-skill-root.md) | 目标 B：用原生 `bundledSkillDir` 接行业技能 | 算，不进使用的人这一页 |
| [2026-12-11-who-fills.md](2026-12-11-who-fills.md) | 空表填不对 | 「填不对」算；文末后记以前的三问和下拉不算 |
| [2026-12-11-guide-schemes.md](2026-12-11-guide-schemes.md) | 各行业共同的五件事，以及当晚提过的六套引导 | 五件事算；六套做法不算 |

资产：[ux/hub-approaches.prototype.html](ux/hub-approaches.prototype.html)（当前要打开的这一页。工作台壳不变，左边点一次研究，在「研究打法与偏好」里说一句。）、[ux/speech-hooks.prototype.html](ux/speech-hooks.prototype.html)（同一套判定的片段，不带工作台。）

## 边界

- 本题只钉两个目标的分界与成功画面。不改手册、preset、驾驶舱、方法库 schema。
- 不重开已归档的偏好层收口：`protocol.json` 六个 typed 面、lens 留在 `topics.md`、method-library 不动 schema、style 留 v2。正本 = [偏好层](../../_archived/research/preference-layer/README.md)。
- 「极致简单」是运行态定制这个动作的质量条；「写明」是开发态的质量条。两者不互相替代。
