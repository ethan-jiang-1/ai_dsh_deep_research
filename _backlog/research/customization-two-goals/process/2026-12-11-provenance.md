---
topic: customization-two-goals
intent: 给不在对话里的审阅：这一轮是谁写的、依据哪几份原件、为什么收成「说一句、看链」、相对已发布 0.4.10 碰了什么。界面代是 V6.2，基线是 V6.1；发包号现在不动。
---

# 来龙去脉

这一篇不是当前做法。当前做法以 [2026-12-11-where-we-are.md](2026-12-11-where-we-are.md) 为准。这一篇回答五个审阅问题：谁在写、想的时候读了什么、为什么收成现在这一刀、对已发布原版破坏到哪、两个版本号各动不动。界面代是 V6.2，基线是 V6.1。发包号仍是 0.4.10。

## 谁在写

写这些篇的是 2026-12-11 这一次会话里的编码代理，模型是 grok-4.7，跑在 DeepSeek Harness 里，工作目录是本仓。用户在对话里直派，没有 issue 卡。

「为什么这样收」留在这次会话里写。另一个拿不到这段改口的代理补不回这条线。版本号、内置条文、克隆路径、tag 是当场从仓里读的，下面每条都指到文件。

## 想的时候读了什么

用户改口的七句已经收在 where-we-are「用户改口」。下面是对得上盘的原件。

| 读它是为了 | 文件 |
|---|---|
| 发布身份只有一个号 | [release.md](../../../../docs/contracts/release.md)；两处 `package.json` 的 `version`；[安装手册](../../../../_dist/安装手册.md) 版本行 |
| 五条内置打法的原文 | [config-tables.ts](../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts) 的 `BUILTIN_PREFERENCES` 与 `DEMO_ENTRY`；正本在 [research-brief](../../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md) 方法预设表 |
| 人今天怎么从内置走到自己的库 | 文案「以此为基础开始」在 [zh.ts](../../../../packages/deep-research-pack/src/client/locales/zh.ts)；按钮在 [views.tsx](../../../../packages/deep-research-pack/src/client/method-library/views.tsx)；预填后进入访谈在 [useDraftState.ts](../../../../packages/deep-research-pack/src/client/method-library/useDraftState.ts)；访谈规矩在 [method-interview](../../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md) |
| 写进库的唯一工具 | [method-library-tool.ts](../../../../packages/deep-research-pack/src/method-library-tool.ts) 的 `method_library_upsert`，只允许 Method Editor |
| 子代理实际跟上的那一句 | [team-assembly](../../../../packages/deep-research-pack/presets/lead/skills/team-assembly/SKILL.md)、[question.md](../../../../packages/deep-research-pack/content/templates/run/question.md)、[protocol.json](../../../../packages/deep-research-pack/content/templates/run/protocol.json) 的 `method.fields`、[adversarial-review](../../../../packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md) 第 4 节「方法承诺核查」 |
| 已决、这一轮不重开 | [偏好层](../../../_archived/research/preference-layer/README.md)；两个目标的工作定义在 [two-goals](2026-12-11-two-goals.md) |
| 界面代基线 | [V6.1](../../../_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md)、[V6.0](../../../_archived/settled_issues/2026-12-09-v60-calm-return-experience.md)、[V5.5](../../../_archived/settled_issues/2026-12-06-v55-zero-confusion-native-research-ux.md) |

DSH 侧只作兼容基线。pack 的 `engines.dsh` 是 `>=0.2.2-rc.5 <=0.2.2`，Node 是 `>=24.9.0`，vendor 钉在 `dsh-v0.2.2-rc.5`。见根 [AGENTS.md](../../../../AGENTS.md) 与安装手册的版本门。

## 为什么收成这一刀

推理按用户改口的顺序。

1. 两个目标要同时成立。运行态这一刀不改目标 B 的家。行业技能、`bundledSkillDir` 留在 [native-skill-root](2026-12-11-native-skill-root.md)，不进使用的人这一页。
2. 空表填不对。四字段和 `SKILL.md` 都不是他要填的表。四字段仍是库的形状，因为偏好层已经定性，题名页写明 schema 不重开。
3. 各行业是同一副骨架换名词。骨架先由题型选一条内置打法，话不改题型。判型到打法的表已经在 research-brief，这一轮沿用它。
4. 一项项调偏好，专业的人也对不上流程。深度、输出、来源三个下拉留在项目默认里；话里没点名，它们留在自动。这和 V5.5 把旋钮让出首屏是同一侧：第一次进来做研究，仍走自动。
5. 子代理跟上的是派发时摘进任务书的那一句。人要看见的是链：原话，哪一格被盖住，侦察 / 取证 / 报告 / 审查多出来的那一句。没说到的格收成一行，仍用内置打法。
6. 说一句、看链、点头之后才入库。点头之前，子代理看不见这句偏好。
7. 五种说法（盖住了、没有钉子、想拿掉底线、两处来源打架、说的是另一道题）是为了让对照页和两篇正文用同一套判定，另一个代理只对文件审就能对上。

中途丢过一次库。对照页曾经把「研究打法与偏好」整页换成句子翻译，五条内置和投研尽调示范不在页上。用户指出真实库被丢掉之后，当前 [hub-approaches.prototype.html](../ux/hub-approaches.prototype.html) 改回：五条内置加「投研尽调（示范）」原文只读，先「以此为基础开始」克隆进我的库，再说一句，只盖说到的格子。那一版整页替换没有进包，也不是现在的做法。

## 对原版破坏到哪

已发布的原版有两个号。界面代基线是 V6.1，这一刀在它上面调，所以叫 V6.2。发包身份是 0.4.10：根 `package.json`、`packages/deep-research-pack/package.json`、安装手册版本行都是这个号。annotated tag `0.4.10` 与 HEAD 是同一个 commit `7bfc34b9`（`release: 0.4.10 — nightly deploy creates the replay workspace dir`）。

相对这个 tag，工作区只多了两处，都在 `_backlog/research/`：

- [research/README.md](../../README.md) 索引加了一行本题。
- 本题目录整棵还没进那次发布。里面是这几篇 markdown 和两页原型 HTML。

`packages/`、`presets/`、`content/`、`docs/`、两处 `version`、安装手册、`vendor/dsh/` 都没有这份研究的 diff。0.4.10 装出来的插件、方法库、驾驶舱，和 tag 上的那一版相同。原型没有接到立项，不写 `question.md`，也不改内置原文。

以后若把这一刀写进包，先碰到的是使用的人在方法库里的动作。schema 四字段仍在。

| 原版现在这样 | 这一刀若落地 |
|---|---|
| 四字段是找来源 / 怎么核实 / 报告怎么写 / 不承诺 | 字段名不动。说到的格子写进已有字段 |
| 五条内置加投研示范只读。正文在 research-brief，界面是投影 | 内置原文仍只读。改的是克隆出来的用户条目 |
| 「以此为基础开始」预填后进入访谈。method-interview 写明：内置是只读对照，不能直接复制成用户方法 | 原型是当场克隆四字段原文，再盖说到的格子。这和「不能照抄」冲突。落地前先改访谈规矩。原型里的当场克隆还不是产品允许的行为 |
| 共同底线六条：来源链、逐字摘录、独立信源、日期校准、缺口显式、readiness，正文在 `BASELINE_DISCIPLINES` | 原型只念三句：来源能追到证据、数字带口径、缺口写出来。六条仍在 skill 里，这一轮没删。落地时用这三句当作给人看的压缩，六条仍是执行面 |
| 写入只走 Method Editor 的 `method_library_upsert` | 原型不写盘。落地仍走这一条，不另开写库路径 |

六套引导（认题、对照、开口、看完改、访谈选项、长期三句）在 [guide-schemes](2026-12-11-guide-schemes.md) 里标成不算。产品里没有这套切换器。

## 版本号

界面代已经有名。用户 2026-12-11 定的：不管怎么调，都在 V6.1 这套驾驶舱上调，所以这一刀就是 V6.2。基线卡是 [V6.1 终稿文件面](../../../_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md)，它下面是 [V6.0](../../../_archived/settled_issues/2026-12-09-v60-calm-return-experience.md) 和 [V5.5](../../../_archived/settled_issues/2026-12-06-v55-zero-confusion-native-research-ux.md)。当前做法见 where-we-are。

发包号现在不动。

0.4.10 已经是 annotated tag，指在 `7bfc34b9`。[release.md](../../../../docs/contracts/release.md) 写明：已发布的 tag 不移动；发布后缺件发新版本，同版本不重发；`release-version` 不允许同名 tag 指在 HEAD 之前的旧 commit 上冒充当前版本。这一轮研究写不进 0.4.10，这个 tag 也不移。

「版本号要改一改」只在这一刀以后变成用户看得见的包行为时成立。那时按 release.md 的顺序：先另定一个新的 `X.Y.Z`，两处 `package.json` 同一个 diff，再 `export-dist` 重写手册和 tarball，然后打新 tag。合同里的「后续修复发新 patch」管的是发布之后补件，不是预先把这次交互改动判成 patch 或 minor。0.4.0 到 0.4.10 已发布的都是 patch，这条记录不能推出「用户可见就该升 minor」。

DSH 的 `engines.dsh` 与 vendor pin 这一轮不动。没有宣告新的 DSH 版本。题名页的边界仍是：手册、preset、驾驶舱、方法库 schema 这一轮不改。版本号留到真正改那些面的那一次发布再动。
