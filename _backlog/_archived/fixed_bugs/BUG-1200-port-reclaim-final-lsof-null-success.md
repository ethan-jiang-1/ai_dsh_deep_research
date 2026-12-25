---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1200：reclaimPort 收尾最后一次 listenersOn 返回 null（lsof 不可读）时静默当端口已释放（BUG-1195 邻接）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 反例注入（PATH 假 lsof + 真监听 + process.kill 噪声，Node v24.23.0）

## 症状
三轮收割后收尾的 `const left = listenersOn(port); return left !== null && left.length > 0 ? ... : null`：当 lsof 在最后探针 exit 1+stderr 返回 null 时返回 null（=端口已释放），而端口仍有 TCP 监听。探针命令输出 `{"verdict":null,"stillListening":true,"lsofCalls":4}`。循环内部的 `listenersOn()===null` 分支却正确返回降级描述。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness lib（checks/lib/harness/port-reclaim.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 探针 finally 收割共用的判据内部
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-port-reclaim — 同源：lsof 不可读的 fail-closed（承接 BUG-1195）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：harness lib（checks/lib/harness/port-reclaim.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/pack-lib/probe-reclaim-final-lsof.mts
-> {"verdict":null,"stillListening":true,"lsofCalls":4}
```

## 根因（假设 → 已证）
`checks/lib/harness/port-reclaim.ts:123-127`：`left === null` 被当作「无残留」。同文件头部说明「无法校验就不宣称已释放」，循环内 (:100) 对 null 返回描述；只有循环后的最后 read 反了。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1195）｜处置：类修 — listenersOn 三态（[] / null / pid[]）的两个消费分支同一口径

## 修法
收尾读也把 null 判成不可确认：`if (left === null) return "端口 ... lsof 不可读，无法确认释放"`；只有 `left.length === 0` 才返回 null。

## 修复判据
最后探针 lsof 不可读 → 非 null 描述（不误报已释放）；三轮后确实无人监听 → null；列表非空 → 残留描述；循环内 lsof 缺席分支不变。

## 修复关联
none — 机械/局部修复（round8-wave3）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/port-reclaim.ts",
    "tests/contracts/round8-wave3.spec.ts",
    "checks/lib/harness/port-reclaim-policy.ts"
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
