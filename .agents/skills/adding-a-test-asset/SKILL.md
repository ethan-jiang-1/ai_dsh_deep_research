---
name: adding-a-test-asset
description: Repo-specific test-layer delta for global tdd/codebase-design — 5-step evidence ladder, naming-is-lane routing, keyless import closure, negative-control proof, and per-plugin-type required steps.
---

# 加测试资产（全局 `tdd` / `codebase-design` 的仓级增量）

> **双 OS 分工**：红→绿垂直切片、Seam 选择与反 tautological/implementation-coupled 原则直接使用全局 **`tdd`** 与 **`codebase-design`**；本页仅保留 `ai_dsh_deep_research` 独有的车道、五台阶证据梯、隔离与负控规则。

## 1. 先读 owner（判据正本不在本页）

| 问题 | 正本 |
|---|---|
| 五个评估面、失败类 C1–C12、DSH 原生武器库 W1–W5、E2E 雷达宪章 | [docs/testing.md](../../../docs/testing.md) |
| 命名即车道（后缀 = 档位）、目录放置 | [tests/AGENTS.md](../../../tests/AGENTS.md) · [checks/AGENTS.md](../../../checks/AGENTS.md) |
| 机械门禁写法 / 异步资源测试设计 | [writing-a-gate](../writing-a-gate/SKILL.md) · [references/reliability.md](references/reliability.md) |
| 领域专有流程 | `adding-a-research-role` · `changing-node-topology` · `changing-ui-copy` · `bumping-vendor-pin` |

## 2. 仓级五台阶与对象必选矩阵

台阶不是新测试层：1–3 落在 `pnpm test` 进程内，4 落在真 Loader/产物冒烟，5 落在快照车道。

| 台阶 | 抓什么失败 | 本仓载体 |
|---|---|---|
| ① 导出形态 | `export default` 混入让 Loader 丢弃命名空间 | [export-shape.vendor.spec](../../../tests/vendor/export-shape.vendor.spec.ts) · [pack 静态守卫](../../../tests/pack/contract/export-shape.spec.ts) |
| ② 行为 / 谓词 | 逻辑、边界、错误路径、事件顺序 | `tests/` 下对应 domain spec（挂真依赖，只 stand-in 最外层） |
| ③ 注册生命周期 | dispose 后贡献残留、built-in 被误删 | [method-library-tool-hmr](../../../tests/pack/contract/method-library-tool-hmr.spec.ts) · [host-projection-plugin](../../../tests/pack/contract/host-projection-plugin.spec.ts) · [guards-concurrency-and-lifecycle](../../../tests/pack/guards/guards-concurrency-and-lifecycle.spec.ts) |
| ④ 真实组合 | 真 Loader / 真 YAML / 真产物下失败 | [loader-composition.vendor.spec](../../../tests/vendor/loader-composition.vendor.spec.ts) · [bundle-composition.vendor.spec](../../../tests/vendor/bundle-composition.vendor.spec.ts) · `checks/smoke/*.entry.ts` |
| ⑤ 组装转录 | 模型可见 schema / prompt / 工具结果漂移 | [snapshots/README.md](../../../snapshots/README.md) + `snapshot-replay.entry` |

| 对象类型 | 必选台阶 | 仓级增补 |
|---|---|---|
| 工具插件 / provider | ①②③④⑤ / ①②④ | schema 拒绝路径、外部世界断言、fault-injection + with-key 成对 |
| 服务 / guard 插件 | ①②③ / ①②③④ | 贡献可撤销；guard 必带“不触发”负例矩阵与竞态两序 |
| client UI / bundle / 纯判据 | ①②③ / ①④ / ② | 组件 spec（jsdom）+ 真浏览器仅 CSS 几何 + i18n 门；真 profile boot；纯判据变异矩阵 |

## 3. 仓级硬边界：keyless 闭包、沙箱与负控

- **keyless import 闭包**：`tests/` 零网络/零子进程/零 `fetch` 闭包，`layering` 按 import 闭包判；带 `fetch`/`node:net` 的证据迁去 owning 车道（如 [fetch-fallback.e2e](../../../checks/smoke/fetch-fallback.e2e.ts)）。
- **沙箱隔离**：会 `session/create` 或写 run bundle 的 smoke/probe/录制器必须经 [e2e-sandbox.ts](../../../checks/lib/harness/e2e-sandbox.ts)（`runtime/smoke-workspace/e2e-*`；成功自清、失败/`--keep` 留现场），不碰持久 `runtime/harness-home/` 与 `research-workspace/`。
- **负控证据**：注入目标回归 → 看到断言红 → 还原 → 把原始输出写入文件头「负例留证」块；守卫具体事故保持 `test('...BUG-nnn...')` 标题可追溯。
- **零 TS 诊断与抗脆标尺**：新测试件须通过 [tsconfig.tests.json](../../../tsconfig.tests.json) / [tsconfig.tests.client.json](../../../tsconfig.tests.client.json)；测公开输入/输出、DOM 语义与协议结果，禁 `readFileSync` CSS/源码正则锁私有实现。

## 4. 分布自检（五问）

1. 绝大多数用例在便宜层吗？2. 每条 e2e/浏览器/快照能一句话说出“便宜层为何看不见”吗？3. 每个模型可见面都有金样或快照吗？4. 新豁免/底座带移除条件吗？5. 手动档（真模型/浏览器/dev-only）不在 required 且每个 skip 可见吗？
