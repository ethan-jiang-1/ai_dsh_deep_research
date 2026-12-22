---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-974：bootstrap 内容戳只哈希 7 个探针文件 + preset/worker patch：改 lib/service.js、content/generic/*、locale 等不会被看见，ensureSdkProfile 早退保留 stale pack

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/bootstrap.ts:80-112` 的 computeSourceStamp（固定探针文件表 + presets/workers *.patch.yml 的 size/mtime）与 PACK_ITEMS_TO_COPY（:28-43）实际会拷的许多文件。PoC：`runtime/classics-round4/mcp-http-boot/poc-bootstrap-stamp.ts`。

## 症状

只改 lib/service.js / content/generic/a.md / locale/en.json（都不在 stamp 探针表）：第二次 ensureSdkProfile → 早退（stamp 相等）→ materialize 的 pack 里这三份仍是旧 v1；RESULT stale= true。

## 分诊与授权

- 严重级：P1 — 自举器说「内容戳检测 + 原子 staging」，实际大部分被拷的文件变化不改变 stamp → 开发/更新 pack 后仍用旧物化副本，内容 silently stale。
- 表面 / 边界：mcp/bootstrap / ② 行为
- DSH 不变量：fail-loud — 内容戳必须覆盖所有会被拷进 profile 的文件，不能用固定探针代替全量内容
- 触及面：none — `mcp/src/bootstrap.ts:80-112` 的 computeSourceStamp
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-bootstrap-stamp.ts`

```text
second materialization: lib/service.js = "v1..."   (unchanged)
second materialization: content/generic/a.md = "v1"
second materialization: locale/en.json = "v1"
RESULT stale= true
```

## 根因（假设 → 已证）

已证：computeSourceStamp 只哈希 package.json/core.patch.yml/lib/index.js/lib/guards.js/lib/hitl.js/lib/domain.js/content/manual.md 与 presets|workers/*.patch.yml 的 size+mtime（bootstrap.ts:88-111），不覆盖 PACK_ITEMS_TO_COPY 里实际会复制的 lib 其它 chunk、content/template/**、locale*。materializePackSource 在 existsSync(dest/core.patch.yml) && readExistingStamp===sourceStamp 时直接 return（:132-134）。

## 牵出的失败类

- 同机制第 1 次（C7 假新鲜度 / content stamp）｜处置：类修 — stamp 对「将被复制的整棵内容」做内容哈希。

## 修法

改 computeSourceStamp：递归哈希 pack 根下将被复制的整棵内容（或对 copy 集合整体排序哈希内容+size），别再用探针白名单与 mtime 当内容。

## 修复判据

- 改任意被复制文件后 ensureSdkProfile 重新物化。
- 同一内容重跑不重复拷贝（stamp 相等早退仍生效）。
- tarball 路径也用同算法。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-974 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/bootstrap.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-974\"",
    "exit": 1,
    "output": "AssertionError: lib/service.js 变更未触发重物化（stale pack）\nTests  1 failed | 13 skipped (14)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-974\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
