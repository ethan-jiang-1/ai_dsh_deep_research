---
status: 已修
severity: P1
opened: 2026-12-25
source: runtime
---

# BUG-1232：run-driver probe 不检查 channelState().alive：死通道的陈旧 web.log 横幅也被当真，起浏览器探针后 RED exit 1 而非 NOT-RUN exit 2

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 状态差分/真入口（临时 STATE_DIR 死横幅 + 干净镜像，Node v24.23.0）

## 症状
web.log 横幅指向一个无监听的端口（39483）、镜像干净时：`run-driver.ts probe` 仍起真 cdp-probe → exit 1、level RED、host-mounted(booted=true frameMounted=false)。同文件 `url` 子命令却检查 `!s.alive` → exit 2。期望无监听 = 前置缺席 NOT-RUN exit 2。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / CLI（tools/channel/run-driver.ts）
- DSH 不变量：fail-loud
- 触及面：none — run-driver probe 入口
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-tools-channel — 同源：未跑 vs 红 的退出码契约；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：channel / CLI（tools/channel/run-driver.ts）
```
DSH_DEV_HOME=$PWD/runtime/bughunt8/tools-channel/tmp-home-probe \
DSH_RUN_STATE_DIR=$PWD/runtime/bughunt8/tools-channel/tmp-state-probe \
node --import tsx/esm tools/channel/run-driver.ts probe
# exit=1, level=RED, host-mounted(booted=true frameMounted=false)
```

## 根因（假设 → 已证）
`tools/channel/run-driver.ts:553-559` 的 probe 分支 `const s = channelState()` 后直接用 `s.url`，不查 `s.alive`；:169-175 channelState 在无监听时仍返回 web.log 的 url。对照 :537-543 的 url 子命令在 `!s.alive` 时 exit 2。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — probe 入口先走与 url 子命令同一的 alive/无通道判定（NOT-RUN exit 2）

## 修法
probe 分支先检查 `s.alive`（port 有 listener）与 `s.url`，不满足即打印「无通道（先 up）」并 exit 2，不起浏览器。

## 修复判据
死横幅（无监听）→ exit 2、不跑 probe、不写 RED verdict；活通道正常走 probe；url 子命令行为不变；`--port` 指定与默认路径同判。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "tools/channel/run-driver.ts",
    "tests/contracts/round8-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 7 failed (7)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave3.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave3.spec.ts"
  }
}
```
