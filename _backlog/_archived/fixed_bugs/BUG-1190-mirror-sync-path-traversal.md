---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1190：mirror-sync 与 boot-run-body.sh sync_mirror 未校验 .. 可向 $PROFDIR 外部写文件

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 路径穿越实测（Node v24.23.0 实跑 `mirror-sync.ts`）

## 症状
向 `mirror-sync.ts` 传入 `../../../../../../tmp/escape.d.ts` 时以 `exit 0` 分类进 `plan.doc`（允许原地同步），`boot-run-body.sh` 随即 `mkdir -p` 并原子覆写 `$PROFDIR/node_modules/dsh-deep-research-pack/` 外部路径。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-symlink-escape；批 Note：待补

## 复现
复现状态：稳定 — CLI 实跑
边界：channel / ② 行为
```bash
printf "../../../../../../tmp/escape.d.ts\n" | node checks/lib/channel/mirror-sync.ts packages/deep-research-pack
# exit=0 (stdout empty = no host drift)
```

## 根因（假设 → 已证）
`checks/lib/channel/mirror-sync.ts:55-64`、`channel-cache.ts:76-82` 与 `tools/channel/boot-run-body.sh:151-156` 均未拒绝 `..` 段、前导 `/` 或 `\`。
根因证据：真实 CLI 输出：`status=0 stdout= stderr=`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 双端校验纯相对包内路径

## 修法
在 `classifyDrift` 与 `readShippedCache` 中拒绝前导 `/`、`\`、空段与 `..` 段；在 `sync_mirror` shell 侧同步二次校验并在逃逸时中止。

## 修复判据
`../../escape.d.ts`、`/etc/x.d.ts`、`a\..\b.d.ts` 均非 0 拒绝；正常 `lib/index.d.ts` 仍进 `plan.doc`。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/channel/mirror-sync.ts",
    "tools/channel/boot-run-body.sh",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1190\"",
    "exit": 1,
    "output": "AssertionError: traversal path accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1190\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
