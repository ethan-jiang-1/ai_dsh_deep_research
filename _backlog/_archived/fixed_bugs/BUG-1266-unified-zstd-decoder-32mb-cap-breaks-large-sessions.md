---
status: 已修
severity: P1
opened: 2026-12-27
source: audit
---

# BUG-1266：统一 zstd 解码后 checks 读取面多出 8MiB/帧、32MiB/累计上限：合法的大会话 JSONL.zstd 现在整份 unreadable

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 E 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 读法：`checks/lib/shared/session-log.ts:234-238` 改为委托 `decodeZstdFrames`（默认 8MiB/帧、32MiB/累计，host/zstd-frames.ts:120-121,148-161），
但 readSessionLog 的原始文件上限还是 64MiB（session-log.ts:18,292）；旧 decodeSessionLog 无上限。
## 症状
一份解压后 >32MiB 的合法会话 JSONL.zstd → decodeZstdFrames 返回 null → readSessionLog 整份 unreadable（丢掉历史）。
旧实现能读；单文件 64MiB 上限仍在，但新的 32MiB 把合法会话提前判死；错误还是 unreadable（无法区分）。
## 分诊与授权
- 严重级：P1 — 大会话读取回退（边界）；会把「太大」当「损坏」。
- 表面 / 边界：checks shared / ① 判据核
- DSH 不变量：fail-loud
- 触及面：none（checks 读取工具）
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 E P1 自授权
- 批：E — 开发工具链（同批：BUG-1261、1262、1265、1266）
## 复现
复现状态：静态确定（代码对照）；可造 >32MiB 解压 JSONL 的 zstd 测。
## 根因（假设 → 已证）
`decodeZstdFrames` 的默认上限面向 host（session 文件）但未给 checks 读者显式口径，且错误态没有 distinct code。
## 修法
把「大但合法」与 corrupt 区分：超限返回显式 over-limit（或随 readSessionLog 64MiB 上限对齐参数），并加回归。
## 修复判据
≤64MiB 合法日志仍可读；>32MiB 不得当 corrupt/unreadable（显式 too-large）；真损坏仍 null/unreadable。

## 修复关联

none — 批 E 结构性修复（无独立 Note）；同批卡：BUG-1261、1262、1265、1266。

## 修复落地（2026-12-27）

审查：agent — 批 E 兄弟调用点扫描 + 全量 L0/typecheck；checks 解码显式对齐 readSessionLog 的 64MiB 原始日志上限，host 默认 8/32MiB 防炸弹口径不改（fallback 既有 BUG-1132 守卫仍绿）。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/session-log.ts",
    "tests/run/shared/session-log.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/shared/session-log.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 1 failed | 10 passed (11) — BUG-1266 33MiB 解压日志用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/shared/session-log.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/run/shared/session-log.spec.ts" }
}
```
