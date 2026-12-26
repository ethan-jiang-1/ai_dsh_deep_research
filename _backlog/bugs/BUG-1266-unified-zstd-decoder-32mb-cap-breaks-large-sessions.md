---
status: 排查中
severity: P1
opened: 2026-12-27
source: audit
---

# BUG-1266：统一 zstd 解码后 checks 读取面多出 8MiB/帧、32MiB/累计上限：合法的大会话 JSONL.zstd 现在整份 unreadable

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2
## 复现
复现状态：静态确定（代码对照）；可造 >32MiB 解压 JSONL 的 zstd 测。
## 根因（假设 → 已证）
`decodeZstdFrames` 的默认上限面向 host（session 文件）但未给 checks 读者显式口径，且错误态没有 distinct code。
## 修法
把「大但合法」与 corrupt 区分：超限返回显式 over-limit（或随 readSessionLog 64MiB 上限对齐参数），并加回归。
## 修复判据
≤64MiB 合法日志仍可读；>32MiB 不得当 corrupt/unreadable（显式 too-large）；真损坏仍 null/unreadable。
