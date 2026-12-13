---
topic: customization-two-goals
intent: 建议下一步用 DSH 原生 skill-filesystem 的 bundledSkillDir 当研究思路的家，不新造框架，也不打开默认技能根。
---

# 下一步：用原生技能根接住研究思路

上一篇把两个目标钉住。这一篇回答「接下来怎么做合理」，并按用户 2026-12-11 补充的约束：充分用 DSH 原生插件，不另起一套定制框架。

这是建议，不是已拍板的实施。题名页仍是 `调研中`。

## 1. 原生对象已经在

研究思路的原生载体是技能：一个目录里的 `SKILL.md`（或根上的 `<name>.md`），带 `name` 与 `description`。`@deepseek-ai/dsh-skill-filesystem` 扫描它，`@deepseek-ai/dsh-skill` 按层与秩合并，`@deepseek-ai/dsh-tool-skill` 把目录交给模型，模型用 `skill` 工具按需加载正文，人也可以用 `/name` 点名。目录变化下一步就进目录，不用重启。正本 = `vendor/dsh/packages/skill/skill-filesystem/README.md`、`vendor/dsh/docs/subsystems/skills.md`。

扫描秩（数字小的赢同名）：

| 秩 | 根 |
|---|---|
| 100 | 工作区 `<project>/.dsh/skills` |
| 200 | 工作区 `<project>/.agents/skills` |
| 300 | `customSkillDirs` |
| 400 | `$DSH_HOME/skills` |
| 500 | `$AGENTS_HOME/skills` |
| 600 | `bundledSkillDir` |

同一层里同名按秩决出赢家。预设层比全局层更近，同名时预设层赢。新名字会合并进来——这就是 0.2.2 的全局 `skill-office` 能穿过角色隔离的原因，本包已在 bundle 里把那一行 `disabled: true`。

## 2. 现在把定制门关上了

四个研究角色、两个 worker、Method Editor 的 `skill-filesystem` 都是 `includeDefaultRoots: false`，只有一条 `customSkillDirs` 指向自己的 `presets/<role>/skills`。Lead 的那一行见 [lead.patch.yml](../../../../../packages/deep-research-pack/presets/lead.patch.yml)。

这件事做对了一半：角色互相看不见对方的技能，引擎的技能不被工作区里的编程技能或用户主目录里的同名文件盖掉。`includeDefaultRoots: true` 会把秩 100 的 `.dsh/skills` 放到角色技能前面，同名的 `research-brief` 会被工作区文件替掉。

另一半是代价：后来的人没有一个原生位置可以放进行业技能。要改 Lead 的技能根，按 DSH 的预设覆盖规则必须把整份 `config` 重述一遍。换行业所以像打猎。

## 3. 建议的一刀

只动 Lead 的那一行 `skill-filesystem`，加上原生字段 `bundledSkillDir`，指向包内一个新目录 `content/approaches/`。其余不动。

- `includeDefaultRoots` 保持 `false`。角色隔离还在，工作区和用户主目录的技能不进研究会话。
- 角色技能仍在 `customSkillDirs`（秩 300）。行业技能在 `bundledSkillDir`（秩 600）。同名时引擎技能赢，行业内容盖不掉 `research-brief`。
- 只挂在 Lead。Scout / Analyst / Critic / Method Editor 不扫这个目录。行业打法仍然由 Lead 在派发里点名，跟现在「派发点名方法动作」一致。
- 目录里放 `<name>/SKILL.md`。不要放会被扫成技能的根上 `README.md`：没有合法 frontmatter 会每次扫描报警告。
- 不新插件、不新 schema、不新编辑器。研究手册仍走现有的 `systemPrompt.context`（`research:manual`），那是引擎契约，不是行业内容。

这一刀对上目标 B：换行业时要改的思路，家就是这个目录里的技能。读者是能写一份 `SKILL.md` 的人——改包的作者，或懂这一行研究、能写清楚打法的人。格式是 DSH 已经给模型看的那个格式。

目标 A 这一刀不动。跑着的人仍用现有方法库四字段和三个旋钮。那是工作区数据，不是第二套方法论语言。视角仍是出厂内容；单场自定义视角仍写 `topics.md` 的 `custom:<名>`。这些已决边界不重开。

## 4. 为什么不先做运行态入口

运行态的极简表面已经有了：工作台里的方法库。它难找，是因为 V5.5 把纯自动时的按钮藏起来。把按钮再摆回首屏，不会让换行业变得容易，也不用上原生插件多出来的能力。

先把思路的家放到原生技能根上，后来的运行态才知道自己要不要往那里写。现在就让 Method Editor 改写 `SKILL.md`，会碰上一个原生缺口：`customSkillDirs` 是启动时的绝对路径，不跟会话工作区走；会跟工作区走的只有默认根里的 `.dsh/skills`，而打开默认根会让它压过引擎技能。这个缺口没补上之前，运行态继续写 `method-library.md`。

## 5. 明确不做的

- 不把 `includeDefaultRoots` 改成 `true`。
- 不在 Host 上再挂一个全局技能提供方来装行业包。新名字会进入每个预设，Method Editor 会再次看到不该属于它的研究打法，跟 `skill-office` 那次穿透同一类。
- 不用第二个 bundle 去覆盖整份 Lead 预设。那是 DSH 的合法手段，但它把「加一份打法」变成「拷贝整份角色组合」。本次基座要的是前者。
- 不把八个视角改成可在界面里编辑的对象。它们以后若要随行业换，也是放进这个技能根，不是新开一个抽屉。

## 6. 三口的建议答

1. 目标 B 的读者 = 能写 `SKILL.md` 的人。家是目录本身，不是另外一张地图。
2. 目标 A 的表面停在四字段加三个旋钮。视角不进这一步的运行态编辑。
3. 先做目标 B 的这一刀。目标 A 的下一步才是让已有的方法库找得到，而不是新做一个编辑器。

用户点头之后再立实施卡。本文不改预设、不建目录。
