# Agent Note: 2026-11-16 · 子进程管道输出统一 setEncoding('utf8')（多字节 chunk 边界假红）

Status: implemented
Archived: 2026-12-03

## Problem

消费子进程管道输出的入口普遍用 `out += String(chunk)` 累加：管道 chunk 按字节切分，边界落在多字节字符中间时逐 chunk 解码产生 U+FFFD，随后含中文的 `expect` / `includes` 判据即假红。`gates.e2e` 的 133 个案例里有 9 个 `expect` 含非 ASCII，正是历史 Linux 运行中随机失败的那一族；同一类缺陷在 11 个入口复述（冷启动/安装/发布/产品首屏都拿管道输出做中文断言）。把假红当噪声、或给 `expect` 做归一化，会把真实乱码与真实缺文本一起吞掉，等于把假红换成假绿。本决定让流本身用 `StringDecoder`（`setEncoding('utf8')` 做的正是这件事）并加类级守卫。

## Decision

- 所有消费子进程管道输出的入口统一先 `child.stdout.setEncoding('utf8')` / `stderr`，再累加字符串；累加式由 `String(chunk)` 改为直接拼 `chunk`。共 11 处：`checks/smoke/{gates.e2e,cold-start.entry,lifecycle.entry,product-boot.entry,release.entry,cdp-ask.entry}.mjs`（当时的 `data.entry` 已并入 `lifecycle.entry`、`profile-concurrency.entry` 与 `install-shape.entry` 已退役）、`checks/lib/shared/web-banner.mjs`、`tools/record/record-role-fixture.mjs`。
- 新增类级守卫 = `tests/checks/shared/smoke-contract.test.mjs` 的「管道输出消费者必须 setEncoding('utf8')」一测：凡入口（`scripts/` 分组入口 + `probes/` + web-banner + record-role-fixture）出现 `.stdout.on('data'` 即要求同文件有 `.stdout.setEncoding('utf8')`。
- 机制（实证）：管道 chunk 按字节切分，边界落在多字节字符中间时 `String(chunk)` 产生 U+FFFD；随后用含中文的 `expect` / `includes` 判据即假红。`gates.e2e` 的 133 个案例里有 9 个 `expect` 含非 ASCII，正是历史 Linux 运行中随机失败的那一族。
- `tests/checks/shared/boot-timer.test.mjs` 的假流补 `setEncoding` no-op（契约变了；行为判据仍看 timer 清理与监听摘除，未弱化）。

## Alternatives considered

- **只在 `gates.e2e` 修一处**：同一类缺陷在 10 个入口复述（冷启动/安装/发布/产品首屏都拿管道输出做中文断言），单点修 = 留同族隐患；改为「修全部 + 机械守卫」。
- **给 `expect` 做归一化（去 U+FFFD / 模糊匹配）**：那会把真实乱码与真实缺文本一起吞掉，等于把假红换成假绿（守卫哲学不允许）。
- **依赖 pipe 默认 utf8**：`String(buffer)` 确实默认 utf8，但**逐 chunk 解码**无法跨边界拼字符——必须让流本身用 `StringDecoder`（`setEncoding` 做的正是这件事）。

## Verification

- **机制实证（红）**：`node -e` 让子进程输出 65535 个 ASCII 字节 + 「必须给 liveness」→ 父进程 `out += String(chunk)` → `replacementChars=3`、`includes=false`；同一脚本改用 `setEncoding('utf8')` → `replacementChars=0`（Linux 容器与 macOS 同判）。
- **守卫红证**：临时删掉 `release.entry.mjs` 的 `setEncoding` → 守卫点名该文件红（`+ 'scripts/smoke/release.entry.mjs'`）；重放修复 → 绿。
- `pnpm test:checks` → **214/214 绿**；`node scripts/verify/verify.mjs` → 全绿。
- **未解决（如实）**：Linux 容器内 `gates.e2e` 的 9 个非 ASCII-expect 案例**在本次修复后仍失败**，且失败案例在多次运行间轮换；同一提交在 macOS 宿主 `--jobs=1` 全量 133 案例全绿。进一步观察：同一 fixture 连续两次 `verify` 的输出长度不同（10344 vs 11265），期望文本时有时无 → 复现环境（Docker Desktop + macOS bind mount virtiofs + root）**可能不忠实于 GitHub runner**（ext4 本地盘），根因未定。**因此本 Note 只声称「UTF-8 边界加固」，不声称「Linux CI 已绿」**。

## Consequences

- **代价 = 11 处入口逐处改累加式**：先 `child.stdout.setEncoding('utf8')`（`stderr` 同）再直接拼 `chunk`，`tests/checks/boot-timer.test.mjs` 的假流还要补 no-op；换来的是逐 chunk 解码能跨边界拼字符，U+FFFD 假红不再出现。
- **代价 = 新增一条类级守卫**：凡入口出现 `.stdout.on('data'` 即要求同文件有 `.stdout.setEncoding('utf8')`；换来的是同一类缺陷新增入口时会在 `smoke-contract` 里被点名，而不是再靠人记得。
- **代价 = 不做模糊匹配**：不给 `expect` 去 U+FFFD 或放宽匹配；换来的是真实乱码与真实缺文本仍会红，守卫哲学不破。

## Related

- 类级守卫 = [smoke-contract.test.mjs](../../../tests/checks/shared/smoke-contract.test.mjs)；测试策略 = [docs/testing.md](../../../docs/testing.md)。
- **残留风险**：Linux 容器内 `gates.e2e` 的 9 个非 ASCII-expect 案例修复后仍失败且失败案例轮换，复现环境（Docker Desktop + macOS bind mount virtiofs + root）可能不忠实于 GitHub runner，根因未定——本篇只声称「UTF-8 边界加固」，不声称「Linux CI 已绿」。
