// 多轮规模化大 bundle 门禁 × 驾驶舱折算 × 静默区审计交叉校验（Batch 3 件 ⑤C）。
// 直接消费 checks/lib/gates/* 与 packages/deep-research-pack/src/lib/run/*，以 220+ 行真实规模多轮研究束
// 同时驱动门禁核（gateBundle / evaluateBundle / auditClaimVerdicts / acceptanceCheck / auditSilentZone）与驾驶舱折算层。
//
// 负例留证 2026-12-07：BUG-385 / BUG-436 / BUG-437 / BUG-463——从 verdicts-r2 抽走 1 条 critical claim（C1）裁决时，
//   `auditClaimVerdicts` 必须报 `coverage-gap` 且驾驶舱 `joinClaimsVerdicts` 必须显性标为 1 条 `UNVERIFIED`；
//   220+ 行多轮大 bundle 下任一核心工件读取截断或跨轮裁决丢批立即报红。
// 负例留证 2026-12-07：BUG-491——在 post-contract Lead 会话的 HITL1 计划确认卡与 HITL2 ask 之间注入一条可见 assistant 播报时，
//   `auditSilentZone` 必须立即由 PASS 转红（RED/MAJOR）；契约日前会话按 PRE-CONTRACT 报告、不断代无锚点按 N/A 处理。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeClaims, decodeVerdicts, joinClaimsVerdicts } from '../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts'
import { foldEvidenceMatrix } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { decodeProtocol } from '../../../packages/deep-research-pack/src/lib/run/protocol-fold.ts'
import { deriveSteps } from '../../../packages/deep-research-pack/src/lib/run/client-run.ts'
import { acceptanceCheck, acceptanceExitCode } from '../../../checks/lib/gates/acceptance-check.ts'
import { gateBundle } from '../../../checks/lib/gates/node-gate-core.ts'
import { evaluateBundle } from '../../../checks/lib/gates/protocol-audit-core.ts'
import { auditSilentZone } from '../../../checks/lib/gates/silent-zone-core.ts'
import { auditClaimVerdicts } from '../../../checks/lib/gates/verdict-audit-core.ts'

test('① 多轮规模化大 bundle 双面交叉校验（BUG-385 / BUG-436 / BUG-437 / BUG-463）：gate 核心 × 驾驶舱折算 × 负控突变', () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-multi-round-scale-'))
  const wsRoot = join(root, 'workspace')
  const slug = 'multi-round-scale'
  const bundleDir = join(wsRoot, `drt_${slug}`)
  const sessionsRoot = join(root, 'sessions')

  try {
    mkdirSync(join(bundleDir, 'evidence'), { recursive: true })
    mkdirSync(join(bundleDir, 'final'), { recursive: true })
    mkdirSync(join(bundleDir, 'review'), { recursive: true })
    mkdirSync(join(sessionsRoot, 'session-lead'), { recursive: true })
    mkdirSync(join(sessionsRoot, 'session-critic-r1'), { recursive: true })
    mkdirSync(join(sessionsRoot, 'session-critic-r2'), { recursive: true })

    const protocolObj = {
      schema: 1,
      version: 1,
      status: 'approved',
      created: '2026-12-06T09:00:00.000Z',
      approved_at: '2026-12-06T09:05:00.000Z',
      approval_basis: 'card',
      method: {
        id: '方案比较',
        kind: 'preset',
        library_name: null,
        library_fields_sha256: null,
        fields: {
          source: '官方发布说明与真实基准文档',
          verify: '多轮逐条 claim 原句核对并重抓来源 URL',
          report: '按决策/选项/标准/权衡/风险五节展开',
          limit: '不基于未公开商业路线图作预测',
        },
        adjustments: [],
      },
      source_scope: {
        families: ['official', 'web'],
        domains: [],
        exclude_domains: [],
        recency: '12m',
        language: ['zh', 'en'],
        authority: 'primary',
      },
      effort: {
        band: 'deep',
        band_v: 1,
        nodes_max: 24,
        cells_max: 16,
        waves_max: 12,
        allowed_depths: ['L1', 'L2'],
      },
      output: {
        shape: 'full_report',
        sections: ['decision', 'options', 'criteria', 'tradeoffs', 'risks'],
        length: { min: 1, max: 10, unit: 'pages' },
        format: 'md',
        audience: '工程架构评审委员会',
      },
      gates: {
        hitl1: 'protocol_projection',
        hitl2: 'review',
        evidence_threshold: 'B',
        critic: 'both',
        claim_verification: 'on',
      },
      deviations: [],
    }
    const protocolText = JSON.stringify(protocolObj, null, 2)
    writeFileSync(join(bundleDir, 'protocol.json'), protocolText, 'utf8')

    const questionText = [
      `# Question — ${slug}`,
      '',
      '## 研究问题（定稿）',
      '',
      '比较三种插件宿主隔离架构在高并发与热重载场景下的工程取舍与故障恢复边界。',
      '',
      '## 研究方法（本次实际采用）',
      '',
      '- 采用: 方案比较',
      '- 来源: 推荐接受',
      '- 本次视角: official + adversarial',
      '',
      '## Protocol（本次研究设计）',
      '',
      '- 方法: 方案比较',
      '- 来源: official, web；12m；zh, en；primary',
      '- 投入: 深度（≤24 节点 / ≤16 cells / L1–L2）',
      '- 输出: full_report；sections = decision, options, criteria, tradeoffs, risks；audience = 工程架构评审委员会；md',
      '- 版本: protocol: v1（approved 2026-12-06T09:05:00.000Z）；全文 = protocol.json / plan.md',
      '',
      '## Decisions（append-only，最新在上）',
      '',
      '- 2026-12-07 HITL2 定稿（delta: 新增；protocol: v1；final: v2；agent interpretation: 用户拍板按 final/v2.md 定稿）',
      '- 2026-12-06 HITL1 定稿（delta: 新增；protocol: v1；agent interpretation: 按方案比较深档启动；用户原话: "按计划开跑"）',
    ].join('\n')
    writeFileSync(join(bundleDir, 'question.md'), questionText, 'utf8')

    const topicsText = [
      `# Topics — ${slug}`,
      '',
      '## T1: 宿主插件组合与作用域边界',
      '- must_answer:',
      '  - 子作用域隔离是否阻止服务泄漏？',
      '  - 热重载卸载时 effect 回收是否完整？',
      '- scope_role: primary',
      '- depends_on: 无',
      '- lenses: [official, adversarial]',
      '',
      '## T2: 长链路崩盘恢复与幂等重放',
      '- must_answer:',
      '  - 中断 tool/call 恢复后是否保持协议闭合？',
      '  - 重放时注入前缀是否逐字节单调一致？',
      '- scope_role: primary',
      '- depends_on: T1',
      '- lenses: [official, adversarial]',
      '',
      '## T3: 门禁机械契约与多轮仲裁闭环',
      '- must_answer:',
      '  - 关键结论是否全部经过独立核查与复验？',
      '  - 读者版是否无溯源泄露且口径严格一致？',
      '- scope_role: synthesis',
      '- depends_on: T1',
      '- lenses: [official, adversarial]',
    ].join('\n')
    writeFileSync(join(bundleDir, 'topics.md'), topicsText, 'utf8')

    const planText = [
      `# Plan — ${slug}`,
      '',
      '> 图版本：v1',
      '> protocol: v1',
      '> - 策略: 通道=team；worker=research-worker；预算=24/16/L1-L2',
      '',
      '## 节点表',
      '',
      '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|',
      '| W1.1 | — | active | broad-scan | 检索三大主题一手来源 | scout | — | leads.md | 字段齐 | 3 | L1 | task-1 |',
      '| W2.1 | — | active | deep-dive | 深挖宿主隔离边界 | analyst | W1.1 | evidence/e1.md | 双源 | 2 | L1 | task-2 |',
      '| W2.2 | — | active | deep-dive | 深挖崩盘恢复与前缀 | analyst | W1.1 | evidence/e3.md | 双源 | 2 | L2 | task-3 |',
      '| W3.1 | — | active | cross-check | 核查门禁与反例边界 | analyst | W2.1,W2.2 | evidence/e5.md | 反例齐 | 1 | L2 | task-4 |',
      '| W4.1 | — | active | synthesis | 综合成定稿 | lead | W3.1 | findings.md + final.md | 证据闭环 | — | L1 | task-5 |',
      '| W5.1 | — | active | review | 多轮 claim 裁决 | critic | W4.1 | review.md | PASS | — | L1 | task-6 |',
      '',
      '## 剩余工作',
      '',
      '| node | state |',
      '|---|---|',
      '| W5.1 | 完成 |',
    ].join('\n')
    writeFileSync(join(bundleDir, 'plan.md'), planText, 'utf8')

    writeFileSync(join(bundleDir, 'leads.md'), [
      `# Leads — ${slug}`,
      '',
      '## 方向一：Cordis 作用域与卸载回收（T1）',
      '- 状态: 建议挖深',
      '- 支持来源: https://example.com/spec/cordis（A）',
      '- 检索器: 官方域',
      '- 关键线索: 作用域停用时同步回收全部注册 effect',
      '- 建议 owner: analyst（T1）',
      '',
      '## 方向二：JSONL 日志崩溃恢复与前缀快照（T2 / T3）',
      '- 状态: 建议挖深',
      '- 支持来源: https://example.com/spec/session-v4（B）',
      '- 检索器: 官方域',
      '- 关键线索: resume 自动补齐中断 tool/result 保持 turn 成对闭合',
      '- 建议 owner: analyst（T2 / T3）',
    ].join('\n'), 'utf8')

    const cardsSpec = [
      { id: 'e1', topic: 'T1', lens: 'official', tier: 'primary', quality: 'A', url: 'https://example.com/e1' },
      { id: 'e2', topic: 'T1', lens: 'adversarial', tier: 'primary', quality: 'B', url: 'https://example.com/e2' },
      { id: 'e3', topic: 'T2', lens: 'official', tier: 'primary', quality: 'A', url: 'https://example.com/e3' },
      { id: 'e4', topic: 'T2', lens: 'adversarial', tier: 'secondary', quality: 'B', url: 'https://example.com/e4' },
      { id: 'e5', topic: 'T3', lens: 'official', tier: 'primary', quality: 'A', url: 'https://example.com/e5' },
      { id: 'e6', topic: 'T3', lens: 'adversarial', tier: 'primary', quality: 'B', url: 'https://example.com/e6' },
    ]
    const protocolEvidences: Array<{ file: string; quality: string }> = []
    const matrixCards: Array<{ name: string; state: 'ok'; text: string }> = []
    for (const c of cardsSpec) {
      const cardText = [
        '---',
        `source_url: ${c.url}`,
        'publisher: Example Spec Org',
        `source_tier: ${c.tier}`,
        `quality: ${c.quality}`,
        `topic: ${c.topic}`,
        `supports: ${c.topic}`,
        `lens: ${c.lens}`,
        'captured_at: 2026-12-06',
        '---',
        '',
        `# Evidence ${c.id}`,
        '',
        `针对 ${c.topic}（${c.lens} 视角）的实测取证显示系统具备可验证边界，且保留完整的故障恢复锚点。`,
      ].join('\n')
      writeFileSync(join(bundleDir, 'evidence', `${c.id}.md`), cardText, 'utf8')
      protocolEvidences.push({ file: `evidence/${c.id}.md`, quality: c.quality })
      matrixCards.push({ name: `${c.id}.md`, state: 'ok', text: cardText })
    }

    writeFileSync(join(bundleDir, 'findings.md'), [
      `# Findings — ${slug}`,
      '',
      '## F1: 宿主隔离与卸载无泄漏',
      '- 支撑证据: evidence/e1.md, evidence/e2.md',
      '- lenses: [official, adversarial]',
      '- lens_gaps: 无',
      '- gap: supported',
      '- 备注: 双视角实测均已验证。',
      '',
      '## F2: 恢复闭环与多轮仲裁达标',
      '- 支撑证据: evidence/e3.md, evidence/e4.md, evidence/e5.md, evidence/e6.md',
      '- lenses: [official, adversarial]',
      '- lens_gaps: 无',
      '- gap: supported',
      '- 备注: 含反例压测与双轮复核。',
    ].join('\n'), 'utf8')

    const claims = Array.from({ length: 12 }, (_, idx) => {
      const num = idx + 1
      const topic = num <= 4 ? 'T1' : num <= 8 ? 'T2' : 'T3'
      const ev = `evidence/e${(idx % 6) + 1}.md`
      const url = `https://example.com/e${(idx % 6) + 1}`
      return {
        id: `C${num}`,
        text: `结论条目 ${num}：在 ${topic} 场景下宿主运行边界经过双视角独立核查并满足零泄漏要求。`,
        critical: num <= 6,
        topics: [topic],
        evidence: [ev],
        urls: [url],
      }
    })
    const claimsText = JSON.stringify({
      version: 2,
      finalRef: 2,
      critical_exemption: null,
      claims,
    }, null, 2)
    writeFileSync(join(bundleDir, 'review', 'claims.json'), claimsText, 'utf8')

    const finalLines = [
      `# 研究报告 — ${slug}`,
      '',
      '## 决策摘要',
      '',
      '建议采用基于宿主作用域隔离与 V4 日志持久化的混合架构方案，全面满足工程热重载与崩溃自愈要求。',
      '',
      ...claims.slice(0, 3).map(c => `- ${c.text} [来源: ${c.evidence[0]}]`),
      '',
      '## 备选与取舍',
      '',
      ...claims.slice(3, 6).map(c => `- ${c.text} [来源: ${c.evidence[0]}]`),
      '',
      ...claims.slice(8, 10).map(c => `- ${c.text} [来源: ${c.evidence[0]}]`),
      '',
      '## 关键依据',
      '',
      ...claims.slice(6, 8).map(c => `- ${c.text} [来源: ${c.evidence[0]}]`),
      '',
      '## 目前不能判断',
      '',
      ...claims.slice(10, 12).map(c => `- ${c.text} [来源: ${c.evidence[0]}]`),
    ]
    const finalText = finalLines.join('\n')
    writeFileSync(join(bundleDir, 'final', 'v1.md'), `${finalText}\n\n<!-- draft v1 -->\n`, 'utf8')
    writeFileSync(join(bundleDir, 'final', 'v2.md'), finalText, 'utf8')
    writeFileSync(join(bundleDir, 'final.md'), finalText, 'utf8')
    const oldDelivery = new Date('2026-12-06T12:00:00.000Z')
    utimesSync(join(bundleDir, 'final.md'), oldDelivery, oldDelivery)

    writeFileSync(join(bundleDir, 'final', 'readable-v2.md'), [
      `# 决策摘要 — ${slug}`,
      '',
      '> 对应 canonical: final/v2.md（以 canonical 为准）',
      '',
      '## 结论',
      '推荐采用宿主作用域隔离搭配崩溃日志自愈架构，确保长期多轮研究稳定交付。',
      '',
      '## 为什么',
      '实测证明作用域名回收与断点续跑双机制均可零人工干预收口，无静默泄漏。',
      '',
      '## 这对你意味着什么',
      '日常研发热更新与长链路中断重启都能安全恢复，降低运维代价。',
      '',
      '## 什么会改变这个结论',
      '若下游运行时放弃标准日志线协议，则需重新评估恢复策略。',
      '',
      '## 目前不能判断',
      '跨主机分布式持久化的长尾延迟分布尚缺现网大数据。',
      '',
      '## 依据与延伸',
      '详见方案核心契约与公开规范文档。',
    ].join('\n'), 'utf8')

    // Round 1 故意包含 supported / partially_supported / unsupported / unverifiable 混合态，Round 2 全部收口为结论性裁决
    const r1RawArr = claims.map((c, idx) => ({
      claim_id: c.id,
      verdict: idx === 4 ? 'unsupported' : idx === 5 ? 'unverifiable' : idx % 3 === 0 ? 'partially_supported' : 'supported',
      quote: idx === 4 || idx === 5 ? '' : `原文摘录：${c.text}`,
      reason: idx === 4 ? 'R1 暂缺反例补强，待修订后复核' : idx === 5 ? 'R1 外部镜像超时' : '已由来源文档逐条核实',
      rechecked_urls: idx === 4 || idx === 5 ? [] : c.urls,
      source_tier_ok: true,
    }))
    const r1RawStr = JSON.stringify(r1RawArr)
    const r1DocText = JSON.stringify({
      version: 1,
      round: 1,
      batches: [{ session: 'critic-r1', preset: 'critic', depth: 1, raw: r1RawStr }],
      verdicts: r1RawArr.map(v => ({ ...v, batch: 0 })),
    }, null, 2)
    writeFileSync(join(bundleDir, 'review', 'verdicts-r1.json'), r1DocText, 'utf8')

    const r2RawArr = claims.map((c, idx) => ({
      claim_id: c.id,
      verdict: idx % 4 === 0 ? 'partially_supported' : 'supported',
      quote: `R2 复验确认：${c.text}`,
      reason: 'R2 交叉重抓并通过来源分级校验',
      rechecked_urls: c.urls,
      source_tier_ok: true,
    }))
    const r2RawStr = JSON.stringify(r2RawArr)
    const r2DocText = JSON.stringify({
      version: 1,
      round: 2,
      batches: [{ session: 'critic-r2', preset: 'critic', depth: 1, raw: r2RawStr }],
      verdicts: r2RawArr.map(v => ({ ...v, batch: 0 })),
    }, null, 2)
    writeFileSync(join(bundleDir, 'review', 'verdicts-r2.json'), r2DocText, 'utf8')

    writeFileSync(join(bundleDir, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      round: 2,
      at: '2026-12-06T12:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 12 },
    }, null, 2), 'utf8')

    const reviewText = [
      '# Review',
      '',
      'readiness: **PASS**',
      '',
      '## Topic × Lens 覆盖',
      '',
      '| topic | official | adversarial |',
      '|---|---|---|',
      '| T1 | 1 卡（evidence/e1.md） | 1 卡（evidence/e2.md） |',
      '| T2 | 1 卡（evidence/e3.md） | 1 卡（evidence/e4.md） |',
      '| T3 | 1 卡（evidence/e5.md） | 1 卡（evidence/e6.md） |',
      '',
      '经 R1 初筛与 R2 复验（依据 review/claims.json 与 review/verdicts-r2.json），12 条核心断言全部达到可交付标准。',
      '',
    ].join('\n')
    const auditText = [
      `# Evidence Audit — drt_${slug}（2026-12-06T12:00:00.000Z）`,
      '',
      '## 概要',
      '',
      '| 检查 | 结果 |',
      '|---|---|',
      '| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |',
      '',
      '## CRITICAL（伪造链接 / 溯源断链）',
      '',
      '（无）',
      '',
    ].join('\n')
    writeFileSync(join(bundleDir, 'review.md'), reviewText, 'utf8')
    writeFileSync(join(bundleDir, 'audit.md'), auditText, 'utf8')
    writeFileSync(join(bundleDir, 'journal.md'), '# Journal\n\n- 2026-12-07 完成 R1/R2 复核与 v2 定稿。\n', 'utf8')
    writeFileSync(join(bundleDir, 'run.md'), [
      `# Run — drt_${slug}`,
      '',
      '- schema: 2',
      '- contract: 2026-12-06',
      '- created: 2026-12-06',
      '- phase: accepted',
      '- next: none',
      '- delivered: v2',
      '- parked: none',
      '',
    ].join('\n'), 'utf8')

    // 种盘 Lead 会话日志（确保 gateBundle 与 auditSilentZone 全绿）
    const leadLogPath = join(sessionsRoot, 'session-lead', 'session.jsonl')
    const t0 = Date.parse('2026-12-06T09:00:00.000Z')
    const leadLines = [
      JSON.stringify({ type: 'session', version: 4, id: 'lead-scale-1', createdAt: t0, isSeeded: false, cwd: wsRoot, delegationDepth: 0, agentPreset: 'lead' }),
      JSON.stringify({ type: 'turn/start', seq: 1, time: t0 + 1, data: { turn: 1 } }),
      JSON.stringify({ type: 'tool/call', seq: 2, time: t0 + 2, data: { turn: 1, step: 1, callId: 'c-w1', name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/question.md`, content: questionText }) } }),
      JSON.stringify({ type: 'tool/call', seq: 3, time: t0 + 3, data: { turn: 1, step: 1, callId: 'c-hitl1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'research_type', header: '定型', prompt: '选择类型', options: [{ label: '方案比较' }] }] }) } }),
      JSON.stringify({ type: 'tool/result', seq: 4, time: t0 + 4, data: { turn: 1, step: 1, message: { id: 'm1', role: 'tool', toolCallId: 'c-hitl1', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'research_type', selected: ['方案比较'] }] }) }], source: { kind: 'tool', callId: 'c-hitl1' } } } }),
      JSON.stringify({ type: 'tool/call', seq: 5, time: t0 + 5, data: { turn: 1, step: 2, callId: 'c-plan', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'plan_confirm', header: '研究计划确认', prompt: '按计划开跑？', options: [{ label: '按计划开跑' }] }] }) } }),
      JSON.stringify({ type: 'tool/result', seq: 6, time: t0 + 6, data: { turn: 1, step: 2, message: { id: 'm2', role: 'tool', toolCallId: 'c-plan', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'plan_confirm', selected: ['按计划开跑'] }] }) }], source: { kind: 'tool', callId: 'c-plan' } } } }),
      JSON.stringify({ type: 'tool/call', seq: 7, time: t0 + 7, data: { turn: 1, step: 3, callId: 'c-hitl2', name: 'ask_user_question', arguments: JSON.stringify({ timeout: -1, questions: [{ id: 'hitl2_delivery', header: '交付拍板', prompt: '确认交付 v2？', options: [{ label: '按现稿定稿' }] }] }) } }),
      JSON.stringify({ type: 'tool/result', seq: 8, time: t0 + 8, data: { turn: 1, step: 3, message: { id: 'm3', role: 'tool', toolCallId: 'c-hitl2', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'hitl2_delivery', selected: ['按现稿定稿'] }] }) }], source: { kind: 'tool', callId: 'c-hitl2' } } } }),
      JSON.stringify({ type: 'tool/call', seq: 9, time: t0 + 9, data: { turn: 1, step: 4, callId: 'c-present', name: 'present', arguments: JSON.stringify({ files: [{ path: `drt_${slug}/final/v2.md` }] }) } }),
      JSON.stringify({ type: 'deliverables/presented', seq: 10, time: t0 + 10, data: { callId: 'c-present', turn: 1, files: [{ path: `drt_${slug}/final/v2.md` }] } }),
      JSON.stringify({ type: 'turn/end', seq: 11, time: t0 + 11, data: { turn: 1, reason: { kind: 'completed' } } }),
    ]
    writeFileSync(leadLogPath, `${leadLines.join('\n')}\n`, 'utf8')

    const totalArtifactLines = [questionText, topicsText, planText, finalText, claimsText, r1DocText, r2DocText, reviewText, auditText]
      .reduce((sum, txt) => sum + txt.split('\n').length, 0)
    assert.ok(totalArtifactLines >= 220, `规模化多轮 bundle 总行数必须 ≥220（实际 ${totalArtifactLines}）`)

    const readLog = (p: string): string => readFileSync(p, 'utf8')
    const gated = gateBundle(bundleDir, sessionsRoot, { readLog })
    assert.equal(gated.red, false, `gateBundle 不得报 RED：${JSON.stringify(gated.gates)}`)
    assert.equal(gated.unattested, false, `gateBundle 不得报 UNATTESTED：${JSON.stringify(gated.gates)}`)
    assert.equal(auditSilentZone(sessionsRoot, slug, { readLog }).status, 'PASS')

    const protoReport = evaluateBundle({
      protocol: protocolObj,
      questionText,
      planText,
      topicsText,
      auditText,
      finalText,
      evidences: protocolEvidences,
      criticalEvidence: claims.filter(c => c.critical).flatMap(c => c.evidence),
    })
    const protoReds = protoReport.filter(item => item.level === 'red')
    assert.deepEqual(protoReds, [], `evaluateBundle 不得有 red：${JSON.stringify(protoReds)}`)

    const bundleFiles = [
      'question.md', 'topics.md', 'plan.md', 'leads.md', 'findings.md', 'review.md', 'audit.md', 'final.md',
      'final/v1.md', 'final/v2.md', 'final/readable-v2.md',
      'review/claims.json', 'review/verdicts-r1.json', 'review/verdicts-r2.json',
      ...protocolEvidences.map(e => e.file),
    ]
    const childSessions = {
      'critic-r1': { preset: 'critic', depth: 1, parentSession: 'lead-scale-1', assistantTexts: [r1RawStr], toolNames: ['read', 'web_fetch'] },
      'critic-r2': { preset: 'critic', depth: 1, parentSession: 'lead-scale-1', assistantTexts: [r2RawStr], toolNames: ['read', 'web_fetch'] },
    }
    const verdictRes = auditClaimVerdicts({
      required: true,
      claimsText,
      rounds: [{ round: 1, text: r1DocText }, { round: 2, text: r2DocText }],
      finalVersion: 2,
      finalText,
      reviewText,
      sessions: childSessions,
      bundleFiles,
      topicsText,
      readinessPass: true,
    })
    assert.deepEqual(verdictRes.problems, [], `auditClaimVerdicts 不得报错：${JSON.stringify(verdictRes.problems)}`)
    const verdictStats: unknown = verdictRes.stats
    if (typeof verdictStats !== 'object' || verdictStats === null || !('claims' in verdictStats) || !('rounds' in verdictStats)) {
      assert.fail('auditClaimVerdicts 必须返回含 claims/rounds 的 stats 对象')
    }
    assert.equal(verdictStats.claims, 12)
    assert.equal(verdictStats.rounds, 2)

    const acc = acceptanceCheck(bundleDir, [
      { type: 'file_exists', path: 'final/v2.md' },
      { type: 'file_contains', path: 'review.md', needle: 'readiness: **PASS**' },
      { type: 'frontmatter_fields', file: 'evidence/e1.md', fields: ['source_url', 'source_tier', 'quality', 'topic', 'lens', 'captured_at'] },
    ])
    assert.equal(acceptanceExitCode(acc.summary), 0)

    // 驾驶舱共享折算侧对齐
    const decodedProto = decodeProtocol(protocolObj)
    assert.equal(decodedProto.ok, true)
    const matrix = foldEvidenceMatrix({
      topicsState: 'ok',
      topicsText,
      evidenceState: 'ok',
      cards: matrixCards,
    })
    assert.equal(matrix.state, 'ok')
    assert.equal(matrix.validCards, 6)
    const dClaims = decodeClaims(JSON.parse(claimsText))
    const dVerdicts = decodeVerdicts(JSON.parse(r2DocText))
    assert.equal(dClaims.ok, true)
    assert.equal(dVerdicts.ok, true)
    if (dClaims.ok && dVerdicts.ok) {
      const joined = joinClaimsVerdicts(
        { state: 'ok', text: claimsText, value: dClaims.value },
        { state: 'ok', text: r2DocText, value: dVerdicts.value },
      )
      assert.equal(joined.counts.total, 12)
      assert.equal(joined.counts.unverified, 0)
    }
    const steps = deriveSteps({
      question: 'present', team: 'present', leads: 'present',
      evidence: 6, findings: 'present', review: 'present', final: 'present',
    }, undefined, { delivered: true })
    assert.equal(steps.every(s => s.state === 'done'), true)

    // 负控突变（BUG-385 / BUG-436 / BUG-437 / BUG-463）：从 verdicts-r2 剔除 1 条 critical claim 裁决
    const droppedR2Arr = r2RawArr.filter(item => item.claim_id !== 'C1')
    const droppedR2Raw = JSON.stringify(droppedR2Arr)
    const droppedR2Text = JSON.stringify({
      version: 1,
      round: 2,
      batches: [{ session: 'critic-r2', preset: 'critic', depth: 1, raw: droppedR2Raw }],
      verdicts: droppedR2Arr.map(v => ({ ...v, batch: 0 })),
    }, null, 2)
    const mutatedAudit = auditClaimVerdicts({
      required: true,
      claimsText,
      rounds: [{ round: 1, text: r1DocText }, { round: 2, text: droppedR2Text }],
      finalVersion: 2,
      finalText,
      reviewText,
      sessions: {
        ...childSessions,
        'critic-r2': { ...childSessions['critic-r2'], assistantTexts: [droppedR2Raw] },
      },
      bundleFiles,
      topicsText,
      readinessPass: true,
    })
    assert.ok(mutatedAudit.problems.some(p => p.code === 'coverage-gap'), '缺失 critical 裁决时门禁核心必须报 coverage-gap')
    const mutatedDecVerdicts = decodeVerdicts(JSON.parse(droppedR2Text))
    assert.equal(mutatedDecVerdicts.ok, true)
    if (dClaims.ok && mutatedDecVerdicts.ok) {
      const mutatedJoined = joinClaimsVerdicts(
        { state: 'ok', text: claimsText, value: dClaims.value },
        { state: 'ok', text: droppedR2Text, value: mutatedDecVerdicts.value },
      )
      assert.equal(mutatedJoined.counts.unverified, 1, '缺失 critical 裁决时驾驶舱折算必须显性标为 1 条 UNVERIFIED')
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('② 静默区跨态与断代校验（BUG-491）：契约前 PRE-CONTRACT / 不断代无锚点 N/A / 区内插播负控转 RED', () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-silent-zone-cross-'))
  const wsRoot = join(root, 'workspace')
  const slug = 'silent-cross'
  const sessionsRoot = join(root, 'sessions')
  const readLog = (p: string): string => readFileSync(p, 'utf8')

  try {
    mkdirSync(join(wsRoot, `drt_${slug}`), { recursive: true })
    mkdirSync(join(sessionsRoot, 's-pre'), { recursive: true })
    mkdirSync(join(sessionsRoot, 's-post'), { recursive: true })

    // 1. createdAt=1000（早于契约纪元）且无 HITL1 锚点：默认报 PRE-CONTRACT，不断代严格模式下报 N/A
    writeFileSync(join(sessionsRoot, 's-pre', 'session.jsonl'), [
      JSON.stringify({ type: 'session', version: 4, id: 'lead-pre-1', createdAt: 1000, cwd: wsRoot, delegationDepth: 0, agentPreset: 'lead' }),
      JSON.stringify({ type: 'turn/start', seq: 1, time: 1001, data: { turn: 1 } }),
      JSON.stringify({ type: 'tool/call', seq: 2, time: 1002, data: { turn: 1, step: 1, callId: 'c-w', name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/notes.md`, content: 'draft' }) } }),
      JSON.stringify({ type: 'turn/end', seq: 3, time: 1003, data: { turn: 1, reason: { kind: 'completed' } } }),
    ].join('\n') + '\n', 'utf8')
    assert.equal(auditSilentZone(sessionsRoot, slug, { readLog }).status, 'PRE-CONTRACT')
    assert.equal(auditSilentZone(sessionsRoot, slug, { contract: null, readLog }).status, 'N/A')

    // 2. 负控：post-contract 会话在计划确认卡与 HITL2 ask 之间注入可见播报 → 必须转 RED/MAJOR
    const t0 = Date.parse('2026-12-06T10:00:00.000Z')
    writeFileSync(join(sessionsRoot, 's-post', 'session.jsonl'), [
      JSON.stringify({ type: 'session', version: 4, id: 'lead-post-1', createdAt: t0, cwd: wsRoot, delegationDepth: 0, agentPreset: 'lead' }),
      JSON.stringify({ type: 'turn/start', seq: 1, time: t0 + 1, data: { turn: 1 } }),
      JSON.stringify({ type: 'tool/call', seq: 2, time: t0 + 2, data: { turn: 1, step: 1, callId: 'c-w2', name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/question.md`, content: '# Q' }) } }),
      JSON.stringify({ type: 'tool/call', seq: 3, time: t0 + 3, data: { turn: 1, step: 1, callId: 'c-plan', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'plan_confirm', header: '计划确认', prompt: '按计划开跑？', options: [{ label: '按计划开跑' }] }] }) } }),
      JSON.stringify({
        type: 'assistant/message',
        seq: 4,
        time: t0 + 4,
        data: { turn: 1, message: { id: 'a-1', role: 'assistant', content: [{ type: 'text', text: '请问是否需要继续下一轮搜索？' }] } },
      }),
      JSON.stringify({ type: 'tool/call', seq: 5, time: t0 + 5, data: { turn: 1, step: 2, callId: 'c-hitl2', name: 'ask_user_question', arguments: JSON.stringify({ timeout: -1, questions: [{ id: 'hitl2_delivery', header: '交付拍板', prompt: '确认交付？', options: [{ label: '按现稿定稿' }] }] }) } }),
      JSON.stringify({ type: 'turn/end', seq: 6, time: t0 + 6, data: { turn: 1, reason: { kind: 'completed' } } }),
    ].join('\n') + '\n', 'utf8')
    const dirty = auditSilentZone(sessionsRoot, slug, { readLog })
    assert.ok(dirty.status === 'RED' || dirty.status === 'MAJOR', `静默区插播必须拦截，实际 ${dirty.status}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
