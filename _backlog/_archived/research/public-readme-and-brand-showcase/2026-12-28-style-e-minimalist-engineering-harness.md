---
topic: README 风格 E：极简硬核工程 / 方法论极客型
intent: 拆解 deepseek-harness 上游、oh-my-opencode、superpowers 与 opencode 的克制工程化写法，提供可直接仿写的根部 README 骨架。
---

# 风格 E：极简硬核工程 / 方法论极客型（Minimalist Engineering & Spec）

## 一、风格画像与一句话气质

**「零多余修饰、零视觉废话，用最克制的文字、最直接的命令、最清晰的架构/目录结构赢得工程师尊重。」**

这是开源基础设施、CLI、框架与方法论仓库的正统古典写法。它靠的是**信息纯度、锋利主张与坦诚的边界声明**——绝不硬凑没必要的截图或花哨 Banner，让开发者扫一眼就觉得「这作者懂行、不忽悠」。

## 二、外部真实标杆拆解

- **`deepseek-ai/deepseek-harness`**（DSH 上游自身）— 克制官方范本：
  - 首行 `English | 中文` 简洁互切，无夸张大图，开篇直接给出架构定位（*everything-is-a-plugin*）与文档链接；
  - 醒目的 `Developer preview` 提醒 + `SAFETY.md` 链接；
  - `Run` 节只有极简命令；
  - 清楚列出社区渠道、`dsh-plugin` Topic、开发文档与 MIT License。
- **`code-yeongyu/oh-my-opencode`** — 高密度硬核编排工具代表：
  - 几乎不依赖 UI 截图，用紧凑徽章、锋利主张与**多代理编排流图**代替视觉装饰；
  - 配置直接展示真实 JSON Schema 片段。
- **`obra/superpowers`** — 技能与方法论框架代表：
  - 零多余徽章、零凑数截图，极短定位句讲清能力边界；
  - 核心版面直接给**目录树分解**与不同 Agent 的接入指南。
- **`anomalyco/opencode`** — 终端工具极速入口代表：
  - 多语言横条 + 多种包管理器一行安装矩阵 + 内建模式对比表 + 环境变量配置表。

## 三、视觉、品牌与结构配方

- **Logo / Hero**：纯文字 H1（或极克制的纯几何小徽标），不铺占满首屏的大 Banner。
- **徽章**：极简（0–3 枚，如 License、CI、版本）。
- **双语**：首行 `English | 中文`（或按仓根预算维持单语）。
- **视觉元素**：不硬凑 GUI 截图；用 **ASCII / Mermaid 架构图**、**目录树**、**模式/命令矩阵表**承载信息密度。
- **安装与开发**：通常合并或紧邻，优先给最快一条运行命令，其次源码构建、配置示例与文档路由。
- **尾注**：可选 `Status / Safety Notice`、`Contributing`、`License`。

## 四、可直接仿写的根部 README 结构骨架（Blueprint）

````markdown
# project-name

A short, exact one-sentence technical definition (what it is, what runtime it plugs into, and what invariant it guarantees).

Documentation: `<link>`

## Status / Notice

Explicit maturity statement (compatibility range, safety notice link).

## Run / Install

### Quick install
```sh
dsh plugin --profile <name> add <package>
```

### From source
```sh
git clone https://github.com/<owner>/<repo>.git
cd <repo>
pnpm install && pnpm build
```

## Architecture

```text
user / host
  ├── core/          # pure, zero-framework rules
  ├── host/          # thin runtime adapter & policy gates
  └── client/        # UI slots over native shell
```

## Modes / Capabilities Matrix

| Mode / Preset | Read / Write | Network | Shell | Purpose |
|---|---|---|---|---|
| `preset-a` | ... | ... | ... | ... |
| `preset-b` | ... | ... | ... | ... |

## Documentation & Community

- Architecture: `docs/architecture.md`
- Contracts / Specs: `docs/contracts/...`
- Contributing: `CONTRIBUTING.md` (or `AGENTS.md`)
- Topic: `dsh-plugin`

## License

[MIT](LICENSE)
````

## 五、适用场景 vs 不适用场景

- **最适合**：
  - 底层 harness、SDK、CLI、纯后端/协议插件、方法论或技能包集合；
  - 受众 100% 是工程师与 AI Agent 维护者，根本不需要图形界面视觉说服；
  - 团队追求极低文档维护摩擦、最高信噪比。
- **不适合**：
  - 花了大量心血打磨视觉体验、全屏三栏精读、质量雷达与 150ms 悬停溯源的桌面工作台插件——如果单用风格 E，外部访客完全感受不到它的 UI 品质与产品差异。

## 六、落地成本、维护开销与避坑提醒

- **落地成本**：最低。几乎零美工依赖，全靠准确的技术写作和结构抽象。
- **维护开销**：最低。没有截图腐烂问题，只要架构/命令/矩阵变更时同步更新文字即可。
- **常见坑**：
  1. **误把「内部开发便签」当成「极简工程风」**：真正的风格 E 高度提炼、零背景可读；堆满未解释的内部代号只是没整理的草稿；
  2. **缺乏「一眼吸引点」**：对广泛受众而言，纯文字停留率天然低于带图门面。
