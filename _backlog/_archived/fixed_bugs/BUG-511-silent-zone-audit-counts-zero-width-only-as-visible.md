---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-511：静默区审计把「仅零宽占位」的收尾消息计成可见播报——真模型用 U+200B 收回合被判假红

> 状态：已修 — 可见文本判据先剥 Unicode Cf 格式符（U+200B/ZWJ/软连字符/bidi 控制等）再 trim；
> 仅零宽占位的消息单独计数、不计可见播报。真跑复判：agent-d run 11 条零宽占位 → PASS（可见文本 0）；
> 守卫 `silent-zone-core.spec` 三例（零宽-only / 零宽+正文 / ZWJ emoji）。（去向：none — 判据精度修复，
> 审查：agent — 语义自审）（2026-12-01）｜严重级：P2（门假红，非产品行为）
> 发现于：BUG-508 复测 run `runtime/instances/agent-d/workspace/drt_deepseek-api-model-list`（`session-e950cdc0`）。

**症状：** BUG-508 的机制修复（派发后唯一动作 = 写 journal、对话零可见文本）在真模型 run 里生效后，
`silent-zone-audit` 仍判 RED——逐条摘录是**单个零宽空格** `​`（U+200B）：

```text
silent-zone-audit — drt_deepseek-api-model-list: RED — 静默区可见文本 8 条（合同要求 0）
    RED seq531 turn4 ​
    RED seq549 turn4 ​
    ...
```

会话日志里这些是 `assistant/message` 的 `{type:'text', text:'​'}` 块（常与 `glob` / `wait_agent`
调用同 step）——模型按「对话零可见文本」收尾时用零宽字符占位，用户看不到任何字形。门把不可见占位
计成「播报」，与 BUG-508 的验收口径冲突：机制已生效，门却永远不能转绿。

## 分诊与授权

- 严重级：P2 — 判据假红（误拦方向不误放）：它不改变产品行为，但让 BUG-508 的 3 场复测无法成立。
- 表面 / 边界：run 门 `silent-zone-audit` 的可见文本谓词 / 真实 run 日志 × 机械门。
- DSH 不变量：verify the world（判据必须与用户实际看见的东西一致）。
- 触及面：门禁判据（`checks/lib/gates/silent-zone-core.mjs`）——按仓规本应 `等人拍板`；本轮用户
  直派「把这两个 bug 修好」= 该判据精度修复的授权。
- 授权：判据精度修复（不是放宽合同：剥掉不产生字形的格式符后，真实播报照旧计红）。

## 复现

复现状态：稳定（同一 run 的日志在盘，审计命令可重放）：

```sh
node checks/run-gates/silent-zone-audit.mjs \
  runtime/instances/agent-d/workspace/drt_deepseek-api-model-list \
  --sessions runtime/instances/agent-d/home/sessions
# 修复前：RED — 静默区可见文本 8 条；摘录全部为单字符 U+200B
# 修复后：PASS — 静默区可见文本 0 条（零宽占位 11 条不计）
```

## 根因（已证）

`visibleTextBlocksOf` 的判空用 `text.trim() !== ''`。JS `trim()` 只剥 Unicode `White_Space`；
U+200B（ZERO WIDTH SPACE）属于 Cf（格式）类别、不是 White_Space——于是「零宽占位」被当正文。
对照：同一日志里包含正文的 text 块（如 `我继续等三路取证`）仍然应计红；修复只剥格式符，不吞正文。

## 修法

1. `silent-zone-core.mjs` 增加 `visibleTextOf`：剥 Cf/零宽格式符（`U+00AD`、`U+061C`、`U+180E`、
   `U+200B–200F`、`U+202A–202E`、`U+2060–2064`、`U+2066–206F`、`U+FEFF`）后 `trim`；
2. 仅零宽占位的块计入 `invisibleOnly`（会话/聚合 detail 显性化「零宽占位 N 条不计」），不算违约；
3. 真实播报（含零宽混排）仍以剥后文本计红，`chars`/`excerpt` 用剥后文本。

## 修复判据

1. 仅 U+200B / 软连字符占位的 text 块 → 不产生违约，会话 detail 报「零宽占位 N 条」；
2. 零宽 + 真实文本 → 仍计违约，摘录从真实文本起（不带零宽），`chars` = 可见字符数；
3. ZWJ emoji（👨‍👩‍👧）剥 ZWJ 后主体仍可见 → 仍计违约；
4. 修复前后同一真实 run 的审计：RED（8 条）→ PASS（0 条可见 + 11 条零宽占位）；
5. `pnpm test`（含 silent-zone 全量 21 例）绿。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-511-silent-zone-audit-counts-zero-width-only-as-visible.md",
    "checks/lib/gates/silent-zone-core.mjs",
    "tests/run/gates/silent-zone-core.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node --import tsx/esm --test --test-name-pattern=BUG-511 tests/run/gates/silent-zone-core.spec.mjs",
    "exit": 1,
    "output": "2 红：仅 U+200B/软连字符占位仍被计违约；零宽+正文例的摘录带零宽前缀"
  },
  "green": {
    "command": "node --import tsx/esm --test tests/run/gates/silent-zone-core.spec.mjs",
    "exit": 0,
    "output": "21/21（含 BUG-511 三例：零宽-only 不计 / 零宽+正文仍红 / ZWJ emoji 仍红）"
  },
  "guard": { "path": "tests/run/gates/silent-zone-core.spec.mjs" }
}
```

## 证据与边界

| 关键事实 | 证据 | 边界 |
|---|---|---|
| 真模型 run 用 U+200B 收回合 | agent-d 日志 `{type:'text',text:'​'}` 11 处；`wait_agent`/`glob` 同 step | 单场；模型/版本相关 |
| 门的判空只看 `trim()` | `silent-zone-core.mjs` 修复前 `text.trim() !== ''`；U+200B 非 White_Space | 只修「可见文本」测量，不修模型的零宽习惯 |
| 修复后同一 run 转 PASS | 上述审计命令：0 可见 + 11 零宽占位 | 零宽占位仍会渲染出空消息行；若产品要求「连空行也没有」，另立判据 |

**不证明：** 不证明 Web UI 不渲染空消息行（未做像素级验证）；不证明模型不再发零宽占位（修的是判据，
不是模型习惯）；不替代 BUG-508 的 3 场复测——本卡只把「不可见占位」从播报口径里摘出去。
