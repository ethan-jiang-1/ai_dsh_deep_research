---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-685：cdp-probe 的 clickRowByText 漏写 await 且未兼容 V5.5 折叠侧栏，导致 cdp-ask.entry 切会话失效并向新空白会话误发消息

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — cdp-probe 补齐 await/V5.5 折叠区展开与 --open-session 失手显红，cdp-ask.entry 9/9 全绿，去向：none — 探针与冒烟修复，审查：agent（2026-12-07）

## 症状

运行真模型端到端冒烟 `node --import tsx/esm checks/smoke/cdp-ask.entry.mjs --port 3175` 失败（exit 1）：
- 阶段 ①（空闲态）：`cdp-probe --ask` 点击了「发送消息」，但对账目标 `session-bcaccbf0-...` 扫描到 **0 条用户事件**（`landed: false`）；
- 阶段 ③（在飞态）：`cdp-probe` 的 `domSessionId` 指向自动创建的新会话 `session-699749c4-...` 而非目标在飞会话 `session-bcaccbf0-...`，导致 `sentBy` 为 `"发送消息"` 而非在飞排队标签（`Queue` / `加入队列`）。

## 分诊与授权

- 严重级：P1 — 生产排障/人工代发探针 `probes/browser/cdp-probe.mjs` 按会话名切换目标会话的功能实质失效，在 V5.5 侧栏下会把 `--ask` 消息误发到错误会话
- 表面 / 边界：probe（`probes/browser/cdp-probe.mjs`） / 浏览器（CDP + `cdp-ask.entry.mjs`）
- DSH 不变量：fail-loud
- 触及面：none — 探针自身异步与定位修复，不改动产品包运行时
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 静态源码缺陷 + 真模型 `cdp-ask.entry` 100% 复现（exit 1）
边界：浏览器 CDP（`checks/smoke/cdp-ask.entry.mjs`）

```sh
source tools/env.sh
node --import tsx/esm checks/smoke/cdp-ask.entry.mjs --port 3175
```

## 根因（已证）

1. **`probes/browser/cdp-probe.mjs:167, 186` 漏写 `await`**：
   - `const dispatch = evaluate(...) === true;` 与 `return evaluate(...) === true;` 中 `evaluate(...)` 返回 `Promise`，与 `true` 严格比较恒为 `false`，导致点击从未等待完成且返回值永远误报失败；
2. **未兼容 V5.5 折叠「其他对话」分组与 `data-row-key` 锚点**：
   - V5.5 `ResearchSidebarBrowser` 将无 `drt_` 绑定的普通对话收在默认折叠的「其他对话」分组内；`clickRowByText` 仅展开 `SHOW_MORE_SESSIONS_PATTERN` 而不展开折叠分组，且不优先匹配 `[data-row-key="session:<id>"]`；
   - 因此 `cdp-probe` 停留在 `ensureProductWorkspace` 自动打开的新空白 Lead 会话上，把 `--ask` 消息错发到错误会话（事后盘侧取证证实 `session-699749c4-...` 收到了阶段 ③ 文本，而 `session-bcaccbf0-...` 根本未收到阶段 ① 文本）。
- 根因证据：实跑输出 `domSessionId: session-699749c4-...` 与目标 `session-bcaccbf0-...` 失配，配合两份会话日志内容及 `cdp-probe.mjs:166-198` 源码实证。
- DSH 不变量：违反 fail-loud —— 切会话失败时未阻断 `--ask`，反而静默向当前错误会话发消息。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 除补齐 `await` 与 V5.5 折叠分组展开外，为 `cdp-probe --ask` 增加「显式指定 `--session` 但切会话未命中目标时 fail-loud 拒发」守卫（绝不向错误会话误发消息）。

## 修法

在 `probes/browser/cdp-probe.mjs` 中：
1. `clickRowByText` 两处 `evaluate(...)` 全部补 `await`；
2. 支持展开 V5.5 侧栏折叠分组（如「其他对话」/ `[aria-expanded="false"]`）并优先支持 `[data-row-key^="session:"]` 匹配；
3. 若调用方传入了 `--session` 但切换后未能定位/选中目标会话，直接 fail-loud 报错退出，禁止继续执行 `--ask` 发送；
4. 补充对应纯单测或静态契约校验，并用 `cdp-ask.entry.mjs` 实跑复验。

## 修复判据

1. `probes/browser/cdp-probe.mjs` 无裸 `evaluate(...) === true` 漏 `await` 形态，且切会话失败时拒发 `--ask`；
2. `source tools/env.sh && node --import tsx/esm checks/smoke/cdp-ask.entry.mjs --port 3175` 阶段 ①②③ 全绿退出 0（或阶段 ③ 在模型未开子代理时诚实 exit 2，绝不误发到别家会话）；
3. `pnpm verify` 与 `pnpm test` 全绿。

## 修复关联

- 落地：`probes/browser/cdp-probe.mjs` 修复 `clickRowByText` 两处漏 `await`、优先按 `[data-row-key^="session:"]` 定位并展开 V5.5 `overflow:` / `workspace:` 折叠区，且 `--open-session` 失手时显红拒发 `--ask`；`cdp-ask.entry.mjs` 改用时间戳唯一标题并先以续跑唤醒让新会话退出 V5.5 隐藏的 `blank` 草稿态，再完整验收空闲态与在飞态（9/9 PASS）。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "probes/browser/cdp-probe.mjs",
    "checks/smoke/cdp-ask.entry.mjs",
    "tests/checks/repo/smoke-child-paths.test.mjs"
  ],
  "red": {
    "command": "node --test tests/checks/repo/smoke-child-paths.test.mjs",
    "exit": 1,
    "output": "AssertionError: clickRowByText 中每次调用 evaluate() 必须紧跟 await"
  },
  "green": {
    "command": "node --test tests/checks/repo/smoke-child-paths.test.mjs && source tools/env.sh && node --import tsx/esm checks/smoke/cdp-ask.entry.mjs --port 3177",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/smoke-child-paths.test.mjs"
  }
}
```
