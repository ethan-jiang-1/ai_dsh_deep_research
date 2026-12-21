---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-893：`HOME_PATH` 不认 JSON 转义后的 Windows 本机路径（`C:\\Users\\…`）与 `<`/`[` 边界——path-hygiene 漏放

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；HOME_PATH 认 JSON 转义 Windows 路径与 <[|,> 边界）

## 抓法

读 `checks/lib/shared/path-hygiene.ts:10` 的 `HOME_PATH`（合同 = 同文件 2–5 行：「`/Users/<name>`、`/home/<name>`、`C:\Users\<name>` 会把作者机器路径带出去」）；`runtime/classics-round2/parsegap-hunter/probe2.ts` 直调 `findHomePaths`。

## 症状

`findHomePaths` 对 `"C:\\Users\\alice\\file.txt"`（JSON 文本里的实际形态：每个反斜杠被写成 `\\`）返回 0 命中；`<path>C:\Users\alice\file.txt</path>`、`[C:\Users\alice\file.txt]` 同样 0。`{"path":"C:\\Users\\alice\\file.txt"}` 也 0（同一行的 `C:/Users/...` 形态则命中）。`provenance/*.json` / `delivered.json` 里的 Windows 路径因此能通过 `run-accept` 的 path-hygiene 门。

## 分诊与授权

- 严重级：P1 — 本机 home 路径会随 bundle 移交；path-hygiene 是新 run 的卫生门，漏放即隐私/可移植性违约。
- 表面 / 边界：checks lib（`checks/lib/shared/path-hygiene.ts`） / ② 行为
- DSH 不变量：verify the world — 卫生判据要按文本真实形态匹配（JSON 里反斜杠转义）
- 触及面：门禁与验收合同 — path-hygiene
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe2.ts`

边界：② 行为（`findHomePaths` 纯函数）

```text
"C:\\Users\\alice\\file.txt" => 1
"C:/Users/alice/file.txt" => 1
"{\"path\":\"C:\\\\Users\\\\alice\\\\file.txt\"}" => 0
"<path>C:\\Users\\alice\\file.txt</path>" => 0
"[C:\\Users\\alice\\file.txt]" => 0
"see (C:\\Users\\alice\\file.txt)" => 1
```

## 根因（假设 → 已证）

已证：`HOME_PATH` 的 Windows 分支写的是单反斜杠 `[A-Za-z]:\\Users\\`（源码字面量，匹配一个 `\`），而 JSON 文本里的 Windows 路径是 `C:\\Users\\`（两个字符的 `\\`）；前导边界集 `[\s"'(（:：=\`]` 也不含 `<`、`[`。BUG-868 只补了扩展名/大小写/HTML 面，未动转义与边界。

## 牵出的失败类

- 同机制第 2 次（BUG-868 同族：path-hygiene 的文本面不全）｜处置：实例修 + 补「JSON 转义形态 / 边界字符」矩阵行。

## 修法

先对文本做一次 JSON 反转义（或同时匹配 `[A-Za-z]:\\\\?Users\\\\?` 的两种斜杠形态），并把前导边界补上 `<`、`[`、`|`、`,`；补「JSON 转义 Windows 路径必命中」的负控与正常 Linux 路径正控。

## 修复判据

`findHomePaths` 对 JSON 转义后的 `C:\\Users\\alice\\...`、`<path>…</path>`、`[… ]` 都命中；正常 URL `https://…/Users/…` 不误杀（负控）；`/Users/x` 与 `/home/x` 仍命中。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/path-hygiene.spec.ts BUG-893 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/path-hygiene.ts",
    "tests/run/gates/path-hygiene.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-893",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/path-hygiene.spec.ts -t BUG-893",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/path-hygiene.spec.ts"
  }
}
```
