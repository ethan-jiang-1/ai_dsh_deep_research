---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-788：未安装 Playwright Chromium 时 cockpit-locale 与 client-load 退出码 1（误报 FAIL）而非契约规定的 2（前置缺席 SKIP）

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

`checks/test/run-lane.ts` 与 `checks/smoke/cockpit-locale.entry.ts:9` 明确规定入口脚本的三态退出码契约：
- `0` = 全通过（PASS）；
- `1` = 断言真红（FAIL）；
- `2` = 前置缺席（SKIP：未 `build` / **无浏览器** / 无空闲端口），未跑绝不充数通过也不误报断言红。

但在未安装 Playwright 缓存 Chromium 的宿主机器上实际执行两项浏览器入口：
1. `cockpit-locale.entry.ts`（第 280-281 行）调用 `loadChromium` / `launchChromium` 时未捕获缺失浏览器错误，不仅先耗时起了一整套 DSH Web 服务器，最后还在 `finally` 未把退出码置为 `2`，直接抛未捕获异常退出码 **1**；
2. `client-load.entry.ts`（第 645-675 行）把 `launchChromium` 的 `"Executable doesn't exist"` / `"Chromium 未安装"` 捕获进 `failures` 而非 `hostNotRun` / 前置缺席，同样退出码 **1**。

由此导致 `pnpm test:entry`（`run-lane.ts` 第 72-74 行仅把 `exit === 2` 记为 SKIP、其余非零一律判 `FAIL`）把缺少本地浏览器环境一律打成红灯失败。

## 分诊与授权

- 严重级：P1 — 破坏 `run-lane` / `cli-exit` 0/1/2 三态裁决契约，导致无浏览器环境无法区分「环境前置缺席（exit 2）」与「代码断言回归（exit 1）」
- 表面 / 边界：`checks/smoke/` + `checks/lib/harness/`（`cockpit-locale.entry.ts`、`client-load.entry.ts`、`playwright.ts`） / entry（真实子进程 CLI 入口）
- DSH 不变量：fail-loud（三态区分明确：`0=PASS / 1=FAIL / 2=NOT-RUN|SKIP`，缺前提不得伪装成业务断言失败）
- 触及面：none — 按 `cockpit-locale.entry.ts:9` 已明文写好的退出码契约补齐前置错误码映射
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 在未安装 `~/Library/Caches/ms-playwright/chromium*` 的环境运行两条真入口 100% 稳定返回 `EXIT=1`。
边界：`checks/smoke/` — `checks/smoke/client-load.entry.ts` 与 `checks/smoke/cockpit-locale.entry.ts`

```sh
node --import tsx/esm checks/smoke/cockpit-locale.entry.ts
```

实测输出：
```text
Error: Chromium 未安装：先 `pnpm exec playwright install chromium`，或设置 `PLAYWRIGHT_BROWSERS_PATH` 指向已有缓存（guides/dev-loop §2）。原始错误：Error: browserType.launch: Executable doesn't exist at .../chrome-headless-shell
    at launchChromium (.../checks/lib/harness/playwright.ts:113:11)
    at async main (.../checks/smoke/cockpit-locale.entry.ts:281:27)
=== END cockpit-locale.entry EXIT=1 ===
=== END client-load.entry EXIT=1 ===
```

## 根因（假设 → 已证）

`checks/lib/harness/playwright.ts:95,113` 在找不到 playwright 包或 Chromium 可执行文件时仅抛出普通 `new Error(...)`，没有具名错误类/错误码；而 `cockpit-locale.entry.ts:280-281` 仅在前置（缺 bundle / 缺空闲端口）显式 `process.exit(2)`，未识别来自 `playwright.ts` 的无浏览器错误；`client-load.entry.ts` 则将主 `try` 内所有异常一律并入 `failures` 并在第 675 行输出 `1`。

根因证据：实跑 `client-load.entry.ts` 与 `cockpit-locale.entry.ts` 均因 `chrome-headless-shell` 缺失报错并退出 `1`，违背同文件第 9 行文档契约与 `checks/test/run-lane.ts:73` 对 `status === 2` 的 SKIP 识别逻辑。
DSH 不变量：同一 CLI 退出码正本应在端口/bundle/build/浏览器全前置项上一致遵守 `exit 2`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 审计 `checks/smoke/*.entry.ts` 中所有调用 `loadChromium`/`launchChromium` 的入口（包括 `snapshot-replay.entry.ts` 的 C 层与 `product-boot.entry.ts`），统一对 `ChromiumPrereqError`（或浏览器启动前探测缺席）返回 `EXIT.NOT_RUN (2)`。

## 修法

1. 在 `checks/lib/harness/playwright.ts` 定义具名 `class BrowserPrerequisiteError extends Error` 供 `loadChromium` / `launchChromium` 在缺少 playwright 或 Chromium 可执行文件时抛出；
2. 各浏览器 smoke 入口在 `bootWeb` 之前（或统一 `catch` 中）识别 `error instanceof BrowserPrerequisiteError`，如实打印缺浏览器说明并以 `process.exitCode = 2`（`EXIT.NOT_RUN`）干净退出。

## 修复判据

1. 报告例：当 `PLAYWRIGHT_BROWSERS_PATH` 指向空目录（模拟未安装 Chromium）时，`cockpit-locale.entry.ts` 与 `client-load.entry.ts` 均不启动多余失败断言，清晰打印缺浏览器提示且进程退出码 `=== 2`；`pnpm test:entry --only cockpit-locale` 归类为 `SKIP` 而非 `FAIL`。
2. 邻接变体：`snapshot-replay.entry.ts`（开启 C 层时）与 `product-boot.entry.ts` 在 `PLAYWRIGHT_BROWSERS_PATH=/nonexistent` 下同返退出码 `2`。
3. 负控：浏览器正常启动后页面真实抛出 `pageerror`、脚本断言失败或 HTTP 5xx 时，仍然严格返回退出码 `1`。

## 修复落地

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/playwright.ts",
    "checks/smoke/cockpit-locale.entry.ts",
    "checks/smoke/client-load.entry.ts",
    "checks/smoke/product-boot.entry.ts",
    "checks/smoke/client-hitl.entry.ts",
    "checks/smoke/snapshot-replay.entry.ts",
    "probes/analyze/session-replay.ts",
    "checks/smoke/cli-exit.e2e.ts",
    "tests/run/harness/browser-cache.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "PLAYWRIGHT_BROWSERS_PATH=<empty> node --import tsx/esm checks/smoke/cockpit-locale.entry.ts",
    "exit": 1,
    "output": "Error: Chromium 未安装（launchChromium at cockpit-locale.entry.ts:281）"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/harness/browser-cache.spec.ts && node --import tsx/esm checks/smoke/cli-exit.e2e.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/harness/browser-cache.spec.ts"
  }
}
```
