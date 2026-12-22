---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-956：0 字节的 final/readable-vN.md 会遮蔽有效的 final/vN.md——默认 report 读回 totalChars=0/content:''

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:921-929`：primaryRel 选 preferred（reader），safeRead 对空文件返回 exists=true/content=''（不是 null），随后 text === null 的 fallback 不触发。PoC：`runtime/classics-round4/mcp-artifacts/poc-02-empty-reader-shadows-audit.ts`。

## 症状

delivered 后把 final/readable-v1.md 清成 0 字节（其它文件完好，final/v1.md 有正文）：默认 research_report(view='brief'/'full') 返回 totalChars:0, content:'', hasMore:false；artifact='final' 仍能读到审计正文。inspectBundleState 照常把 preferred=readable-v1.md。

## 分诊与授权

- 严重级：P1 — 同一报告的默认读面（readable）被空文件整体吞掉；行的存在性被当作内容可用，「空」不是一种状态。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：fail-loud — 空/不可读的 preferred 必须退回 audit，而不是当成功报告返回
- 触及面：none — `mcp/src/service.ts:921-929` 的 fallback 条件（safeRead 只在 null 时触发）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-02-empty-reader-shadows-audit.ts`

```text
before: audit text length 185 contains 结论? true
inspected.finalFiles.preferred = final/readable-v1.md
after: totalChars = 0 returnedChars = 0 hasMore = false
after content === "" ? true
artifact=final still has audit text? true
```

## 根因（假设 → 已证）

已证：readJobArtifactRaw 的 readable 分支（service.ts:922-929）判断 text === null 才往下 fallback；readBundleFileSafe 对存在的 0 字节文件返回 {exists:true, content:''}，safeRead 直接 return ''。没有 empty/unreadable 状态判断（canonical 把 absent/empty/unreadable 分开）。

## 牵出的失败类

- 同机制第 1 次（C1 空态 fail-open / 双投影）｜处置：类修 — 把「空/不可读」也当无此 preferred（或统一用 canonical artifact state）。

## 修法

在首选读者版为空（trim 后空）时回退 audit（再 fallback content）；inspectBundleState 的 hasReadable 也不要把 empty 当可读。

## 修复判据

- 空 readable-vN.md 场景默认 report 读到 audit 正文（非空）。
- 正常 reader 有内容时仍首选 reader。
- 全空/无 final 时返回 ARTIFACT_NOT_FOUND（不虚构）。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-956 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-956\"",
    "exit": 1,
    "output": "AssertionError: 空 reader 不得把默认 report 变成 0 字 — service-idempotency.spec.ts:1317 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-956\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
