#!/usr/bin/env node
// evidence-audit —— run bundle 证据溯源审计（keyless：纯 fs + zstd CLI；防伪造链接/转写幻觉/
// 溯源断链——RFC evidence-reliability L3）。
//
// 为什么存在：evidence/*.md 是模型从 tool result **手写**的——URL 可伪造、引句可转写错/编造、
// final 引用可断链。会话日志存着全部真相（model-visible ⟺ logged：每次取回工具调用的
// 原始结果都在 zstd 日志里），本工具拿它对账，把"谁知道是不是幻觉"变成机检报告。
//
// 三条断言（RFC 判据）：
//   ① source_url 溯源：evidence 声称的每个 URL（frontmatter source_url，无 frontmatter 的
//      存量文件则取正文全部 http(s) 链接）必须**在本 run 语料窗内的取回事件里**真实出现过——
//      取回事件 = web_fetch/web_search 的调用与结果 + **MCP 工具结果**（浏览器 MCP 是真实取回
//      路径，2026-10-16 BUG-029 类别②）；URL 形态含 %XX 编码 / 协议相对 `//host` / 裸域名
//      （裸域名只算"域名见过"，不冒充 URL 级命中）。模型口头提过的 URL 不算（防伪造链接）；
//   ② 摘录转写回溯：原文摘录（blockquote）规范化后在取回结果语料中可找到（防转写幻觉；
//      规范化 = 去空白/markdown 强调符 + 小写——CJK 安全；匹配不到的如实列出，报告覆盖率）；
//   ③ final 溯源链：final/ 当前版每条 [来源: evidence/xx.md] 指向真实存在的证据文件
//      （**反引号内的格式说明占位不算引用**——首场 run 审计的假阳性，实测修正）。
// 附带：契约符合性（frontmatter 硬五字段；无 frontmatter = 契约不符 MAJOR——首场 run 31 份
// 全无 frontmatter，如实揭出）与佐证结构（按 supports 分组数独立域名，<2 标单域）。
//
// 输出：审计报告写 <bundle>/audit.md（run bundle 的新增文件，不改既有文件）+ 控制台摘要；
//       存在 CRITICAL（伪造链接 / final 断链）→ exit 1（供 CI/收尾判据用）。
// 分层（2026-10-09 layering 二代）：判据核心（auditBundle/buildCorpus/normalize 族）住
// checks/lib/gates/evidence-audit-core.ts（keyless 纯逻辑，tests 消费——tests/ 层禁子进程，
// keyless 测试走纯 .jsonl 夹具直调）；本文件 = CLI 驱动壳 + zstd 日志 reader（多帧拼接
// CLI 可解全帧）注入。
// 用法：node checks/run-gates/evidence-audit.ts <run-bundle-dir> [--sessions <会话根>] [--write]（缺省 $DSH_HOME/sessions）
//       node checks/run-gates/evidence-audit.ts --latest [--write]（取 research-workspace 最新 drt_*——根 / archive/ / _abandoned/ 三桶并扫）
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditBundle } from '../lib/gates/evidence-audit-core.ts'
import { createSessionLogReader, resolveRunGateTarget } from '../lib/gates/run-gate-cli.ts'
import { SafeWriteError, safeWriteFile } from '../lib/shared/safe-write.ts'
import { isMain } from '../lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** 读一个会话日志文件（.jsonl 直读 / .jsonl.zstd 走 zstd CLI——多帧拼接 CLI 可解全帧）。
 *  解压失败 stderr 报文件名后返回 null（调用方跳过该文件，语料缺失偏红方向——单文件失败
 *  不吞整个目录：旧实现 return 会静默丢弃同目录剩余全部日志，红无线索）。
 *  注入给 auditBundle 的 opts.readLog（lib 默认纯 reader 不解压 .zstd）；失败契约 = 本壳声明。 */
const readLog = createSessionLogReader({ gate: 'evidence-audit', onDecompressFailure: 'skip' })

// ── CLI ──
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const noWrite = !argv.includes('--write') || argv.includes('--no-write')
  // 前言（参数 / 会话根 / bundle 定位）正本 = lib/gates/run-gate-cli.ts；失败一律 exit 2。
  // D28：根 / archive/ / _abandoned/ 都是操作桶，--latest 三处并扫取 mtime 最新（同名时根优先）。
  const { bundleDir, sessionsRoot } = await resolveRunGateTarget({
    gate: 'evidence-audit',
    root: ROOT,
    argv,
    usage: '<run-bundle-dir> [--sessions <dir>] [--write]',
    buckets: ['root', 'archive', 'abandoned'],
    homeMismatchNote: '；本脚本不自作主张换 home（实测会审到别的 home 的会话，结论不可比）',
  })
  const { stats, report, criticalCount } = auditBundle(bundleDir, sessionsRoot, { readLog })
  if (!noWrite) {
    try { safeWriteFile(bundleDir, join(bundleDir, 'audit.md'), report) } catch (error) {
      console.error(`evidence-audit: REFUSE 写 audit.md——${error instanceof SafeWriteError ? error.message : String(error)}`)
      process.exit(1)
    }
  }
  console.log(`evidence-audit: ${stats.evidence} 份证据 · URL 溯源 ${stats.urlOk}/${stats.urlTotal} · `
    + `source_url 真抓过 ${stats.srcFetched}（未抓 ${stats.srcNeverFetched}）· `
    + `摘录回溯 ${stats.quoteOk}/${stats.quoteTotal}（复合 ${stats.quoteComposite} / 不符 ${stats.quoteBad}）· `
    + `final 链 ${stats.finalRefs - stats.finalBroken}/${stats.finalRefs}`)
  console.log(`  发现：CRITICAL ${stats.critical} · MAJOR ${stats.major} · INFO ${stats.info} —— ${noWrite ? '报告未写（默认只读；--write 才落盘）' : `报告已写 ${join(bundleDir, 'audit.md')}`}`)
  process.exit(criticalCount === 0 ? 0 : 1)
}
