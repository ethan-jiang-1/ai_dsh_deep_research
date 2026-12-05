#!/usr/bin/env node
// tools/test/checkjs-baseline.mjs — 测试代码 checkJs 棘轮的基线维护（operate/act）。
//
// 用法：
//   node tools/test/checkjs-baseline.mjs            # 只报告：总量 vs 基线、回归与新文件（不写盘）
//   node tools/test/checkjs-baseline.mjs --lower    # 总量下降时把基线写到 checks/checkjs-baseline.json；拒绝上调
// 判据正本 = checks/lib/test-infra/checkjs-ratchet.mjs；日常消费 = tests/checks/test-infra/tests-typecheck.test.mjs。
import { writeFileSync } from 'node:fs';
import {
  BASELINE_PATH, CLIENT_BASELINE_PATH, collectCheckJsDiagnostics, collectClientCheckJsDiagnostics,
  judgeRatchet, loadBaseline, nextBaseline,
} from '../../checks/lib/test-infra/checkjs-ratchet.mjs';

const LOWER = process.argv.includes('--lower');
const CLIENT = process.argv.includes('--client');
const baselinePath = CLIENT ? CLIENT_BASELINE_PATH : BASELINE_PATH;
const label = CLIENT ? 'checks/checkjs-client-baseline.json' : 'checks/checkjs-baseline.json';

const baseline = loadBaseline(baselinePath);
const { counts, fileCount, samples } = CLIENT ? collectClientCheckJsDiagnostics() : collectCheckJsDiagnostics();
const verdict = judgeRatchet(counts, baseline);
console.log(`checkjs 棘轮${CLIENT ? '（client）' : ''}：${fileCount} 个文件入面；诊断 ${verdict.total}（基线 ${verdict.baselineTotal}；${verdict.total <= verdict.baselineTotal ? '未升' : '已升'}）`);
for (const r of verdict.regressions) console.log(`  回归  ${r.file}: ${r.baseline} → ${r.current}`);
for (const n of verdict.newFiles) console.log(`  新文件 ${n.file}: ${n.count} 条（新文件须零诊断）`);
if (samples.length > 0 && (verdict.regressions.length > 0 || verdict.newFiles.length > 0)) {
  console.log('  样例：');
  for (const s of samples) console.log(`    ${s}`);
}

if (LOWER) {
  const decision = nextBaseline(counts, baseline);
  if (!decision.accepted) {
    console.error(`checkjs-baseline：拒绝重写——${decision.reason}`);
    process.exit(1);
  }
  writeFileSync(baselinePath, `${JSON.stringify(decision.next, null, 2)}\n`);
  console.log(`checkjs-baseline：基线已降 ${verdict.baselineTotal} → ${verdict.total}，写入 ${label}`);
}
process.exit(verdict.ok ? 0 : 1);
