---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1067：protocol-core 未遮罩 lensScanOf/取首匹配版本号/等号空白分裂；run-accept 未剥 BOM 且提前跳过审查

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：逐行对照 `protocol-core.ts:215-225,276,311`、`protocol-audit.ts:47,75`、`run-accept.ts:110,138-140`。

## 症状

4 处 ParseGap：(1) `lensScanOf` 未调 `maskMarkdownLines`，围栏内 `- lenses: [a, b]` 计入 cells；(2) `decisionsProtocolVersionOf` 返回首个 `protocol: vN`（追加 `v2` 后仍读到 `v1`）；(3) `versionLinesOf` 要求紧贴 `=` 而 `protocol-audit.ts` 允许空白；(4) `run-accept.ts` 未剥 BOM 且在 `protocol-audit` 验证前就根据 `protocol.gates.critic === "none"` 跳过 `verdict-audit` 与 `--no-review`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（protocol-core.ts · protocol-audit.ts · run-accept.ts） / ② 行为
- DSH 不变量：fail-loud — 协议校验前不得采信未校验的 `gates.critic === "none"` 自免
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认上述精确行号

```text
// run-accept.ts:110 raw JSON.parse (no stripBom)
// run-accept.ts:138-140 honors protocol.gates.critic==='none' BEFORE protocol-audit validates protocol.json
```

## 根因（假设 → 已证）

已证：多个协议读者未统一复用 `maskMarkdownLines`/`stripBom`/共享正则，执行顺序倒置。

## 牵出的失败类

- 同机制第 3 次（ParseGap 跨文件漂移 + 校验前自免）｜处置：类修。

## 修法

`lensScanOf` 接 `maskMarkdownLines`；`decisionsProtocolVersionOf` 取最新（或与 `§Decisions` 最新在上约定对齐）；共享 `design_sha256` 正则；`run-accept` 先剥 BOM 并先校验 `protocol.json` 合法性再读取 `gates`。

## 修复判据

- 围栏内 `- lenses:` 不计入；`v1`+`v2` 均在 `§Decisions` 时按最新批准版判定；BOM `protocol.json` 正常解析；非法 `protocol.json` 不得自免审查。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-core.ts",
    "checks/run-gates/protocol-audit.ts",
    "checks/run-gates/run-accept.ts",
    "tests/run/gates/protocol-core.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-1067",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-1067",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/protocol-core.spec.ts"
  }
}
```
