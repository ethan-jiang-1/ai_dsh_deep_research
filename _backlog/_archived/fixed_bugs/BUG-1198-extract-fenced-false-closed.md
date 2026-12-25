---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1198：extractFencedBlocks 按末行 endsWith 围栏字符误报 closed，截断 body 并让未闭合围栏过门禁

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 格式变异 / mdast 结构差分（Node v24.23.0）

## 症状
`extractFencedBlocks("```\nx ```")` 返回 `[{info:"", body:"", closed:true, topLevel:true}]`，而 mdast 是一个未闭合 code 节点、value 为 `x ``` `；`"> ```\n> x ```\n\nafter\n"` 同样被误报 `closed:true body:""` 且 `scanMarkdownFences` 把内容行标成 `isFenceBoundary`。`parseMethodDraft` 因此接受未闭合的 method-draft 围栏（且 body 丢末行）；backlog-liveness 的「修复就绪需要可复演 fenced block」门禁也会把未闭合 sh 围栏（末行 `echo \`\`\``）判过。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib（+ checks 门禁消费） / ② 行为
- DSH 不变量：fail-open
- 触及面：pack 公共行为 — method-draft / backlog-liveness / fix-evidence 共用 `extractFencedBlocks`
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-markdown-mask — 同源：mdast 围栏投影；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：pack lib（+ checks 门禁消费） / ② 行为
```
node --import tsx/esm runtime/bughunt8/markdown-mask/repro.mts
node --import tsx/esm runtime/bughunt8/markdown-mask/probe-backlog-gate.mts

输入 "```\nx ```"             -> closed:true body:"" （mdast: 未闭合 code）
输入 "> ```\n> x ```\n..."     -> closed:true body:"" （blockquote 内未闭合）
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/shared/markdown-mask.ts:181` 的 `closing = endLine > startLine && endColumn > 1 && endText.trimEnd().endsWith(char.repeat(marker.length))` 只看字符串后缀，不要求关闭围栏行是 CommonMark 的「仅围栏标记 + 空白」；:182/:187 的 `bodyEnd = endLine - 1` 于是把最后一行内容删掉，:211 还把该行标成边界。旧手写状态机要求关闭行尾部空白（已回归）。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1136/1137 的围栏解析族）｜处置：类修 — 关闭判定改由 mdast 结构位置给出，不再自造语法

## 修法
用 mdast code 节点的位置/关闭行原文做结构判定：关闭行（去掉容器前缀后）须只含 ≤3 空格 + 至少 marker 长的同字符围栏 + 空白；未闭合块 body 必须含全部内容行。`scanMarkdownFences` 的 boundary/inFence 同步。

## 修复判据
` ```\nx ``` ` 与 blockquote 容器退出的未闭合围栏均 closed:false 且 body 含末行；真正闭合围栏 closed:true 不变；parseMethodDraft 拒绝未闭合 method-draft；backlog 门禁对上述未闭合围栏卡报「无可复演命令」；合法对照不变。

## 修复关联
none — 机械/局部修复（round8-wave1）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/markdown-mask.ts",
    "tests/contracts/round8-wave1.spec.ts",
    "tests/contracts/markdown-mask-conformance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave1.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 2 failed (2)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave1.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave1.spec.ts"
  }
}
```
