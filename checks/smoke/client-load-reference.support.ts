// client-load-reference.support.ts — client-load 冒烟的磁盘参考对象构建器（smoke 层支援件）。
// 被谁消费：checks/smoke/client-load.entry.ts（静态 import）与 checks/smoke/e2e-021rc2.entry.ts
// （动态 import）——绑定候选排序/过滤、富度地板、终稿目标与 bundle 根优先于 archive 的选取
// 顺序都是这两处冒烟的期望值合同。怎么不改坏：改选取或排序判据 = 同 diff 改两冒烟的期望值。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clientHistoryWindow, readSessionEvents, resolveSessionLog } from '../lib/shared/session-log.ts'
import { isEvidenceCardName } from '../../packages/deep-research-pack/src/lib/run/artifact-content.ts'
import { sessionBundleOf } from '../../packages/deep-research-pack/src/lib/run/bundle-bind.ts'
import { deriveSteps, latestRunVersion } from '../../packages/deep-research-pack/src/lib/run/run-fold.ts'
import { foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { readinessOfSources } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { decodeDeliveredReceipt, latestFinalDelivery } from '../../packages/deep-research-pack/src/lib/run/final-target.ts'
import type { SelectableSession } from '../lib/harness/client-load-select.ts'
import { selectBoundSession } from '../lib/harness/client-load-select.ts'

/** 事件最小可读视图（会话事件在盘侧是未定形的 JSON；本件只按 `in`/typeof 收窄）。
 *  非 shared recordOf：数组也按记录收（只判 `typeof object`），shared 版排除数组。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** 绑定候选（`SelectableSession` 的选择面 + 会话身份与磁盘位置）。 */
interface BoundSessionCandidate extends SelectableSession {
  readonly sessionId: string
  readonly slug: string
  readonly events: readonly unknown[]
  readonly logPath: string
  readonly marker: string | null
  readonly tailAskPending: boolean
}

/** 未绑定负样本候选（只带会话身份，供侧栏行键点开）。 */
interface UnboundSessionCandidate {
  sessionId: string
  title: string
}

/** 已交付终稿目标（`tail` = 交付事件离日志末尾的距离，越小越新）。 */
interface DeliveredSessionTarget {
  sessionId: string
  title: string
  slug: string
  path: string
  eventCount: number
  tail: number
}

/** `prepareClientLoadReference` 入参。 */
export interface ClientLoadReferenceInput {
  root: string
  sessionsRoot: string
  sessionGroup: string
}

/** `fileFaceOf` 的入参（`delivered` 覆盖回执推导的交付态）。 */
export interface FileFaceOptions {
  delivered?: boolean
}

/**
 * 从 dev home 会话与研究 bundle 盘上事实建立 client-load 冒烟的参考对象。
 *
 * 调用方先完成 `researchWorkspaceGroup` 缺席时的 exit 2 判定，再在原启动点调用本函数；
 * 模块导入不做 I/O，本函数只在调用点同步读取磁盘事实，不操作进程、浏览器或输出。绑定候选
 * 排序/过滤、未绑定候选限制、富度地板，以及 bundle 根目录优先于 archive 的选取顺序，都是
 * smoke 的期望值合同。
 */
export function prepareClientLoadReference({ root, sessionsRoot, sessionGroup }: ClientLoadReferenceInput) {
  // 绑定谓词 = pack bundle-bind（journal 工具调用路径里的 drt_<slug>/）；带历史 = 有回合。
  const hasTurns = (events: readonly unknown[]): boolean => events.some(j => asRecord(j)?.type === 'turn/end')
  // 顶层会话才进侧栏（子代理子会话 delegationDepth > 0——run 12 实测其不显示，点了也白点）
  const isTopLevel = (events: readonly unknown[]): boolean => {
    const sessionEvent = events.find(j => asRecord(j)?.type === 'session')
    return asRecord(sessionEvent)?.delegationDepth === 0
  }
  const lastTitleOf = (events: readonly unknown[]): string | null => {
    const titles = events.filter(j => asRecord(j)?.type === 'session/title')
    const lastTitle = titles[titles.length - 1]
    const value = asRecord(asRecord(lastTitle)?.data)?.title
    return typeof value === 'string' ? value : null
  }

  const unboundCandidates: UnboundSessionCandidate[] = []
  const candidates: BoundSessionCandidate[] = []
  // 终稿端到端的独立目标：dev home 里最新一场**已交付**（journal 有 present）的冷会话。
  // 为什么独立：渐进面断言绑的会话可能在飞——终稿只在交付之后出现，不能拿在飞 run 验它。
  const deliveredSessions: DeliveredSessionTarget[] = []
  // 标题频次：dev home 里存在多份近同名会话（「…发布线跟踪/追踪」四变体），按标题点开
  // 必然可能点到另一条——绑定对象优先选**标题唯一**的候选（2026-10-20 实测假红根因）。
  const titleCounts = new Map<string, number>()
  let scanned = 0
  for (const { logPath, m, sessionId } of readdirSync(join(sessionsRoot, sessionGroup))
    .map((d) => {
      const entryLogPath = resolveSessionLog(join(sessionsRoot, sessionGroup, d))
      let mtime = 0
      try { if (entryLogPath) mtime = statSync(entryLogPath).mtimeMs } catch { /* 缺席日志不作为候选 */ }
      return { logPath: entryLogPath, m: mtime, sessionId: d }
    })
    .sort((a, b) => b.m - a.m)) {
    if (m === 0 || logPath === null) continue
    const { readable, events } = readSessionEvents(logPath)
    if (!readable || !hasTurns(events) || !isTopLevel(events)) continue
    const title = lastTitleOf(events)
    if (title === null || title.trim() === '') continue
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1)
    // 绑定谓词按**客户端窗口**取（UI 折的就是开场快照那一窗）：全量日志绑上、窗内没有
    // bundle 动作的老会话，页签会显示"未绑定"——拿全量 log 当期望会假红（2026-10-20 实测）。
    const windowedEvents = clientHistoryWindow(events)
    const header = asRecord(events[0])
    const workspaceRoot = header?.type === 'session' && typeof header.cwd === 'string' ? header.cwd : undefined
    const slug = sessionBundleOf(windowedEvents, workspaceRoot)
    // 会话身份 marker：末条 assistant 正文片段——按行键点开后用它核"主视图真的切过去了"
    // （点到了行 ≠ 视图切换成功；2026-10-20 五问假红就是"以为开了 A、其实还在 B"）。
    const assistantTexts = events.filter(e => asRecord(e)?.type === 'assistant/message')
      .map((e) => {
        const content = asRecord(asRecord(asRecord(e)?.data)?.message)?.content
        if (!Array.isArray(content)) return ''
        return content
          .filter(c => asRecord(c)?.type === 'text')
          .map(c => asRecord(c)?.text)
          .filter(text => typeof text === 'string')
          .join(' ').trim()
      })
      .filter(t => t.length >= 40)
    const lastAssistantText = assistantTexts[assistantTexts.length - 1]
    const marker = lastAssistantText === undefined ? null : lastAssistantText.slice(0, 24)
    // 尾窗挂起谓词（BUG-003 合流：回边盘侧真值 = deriveAnchors 直调——锚点判型走 lib 同一
    // 函数，不再手抄镜像；events 留存供 fileFacts 合成）
    // 绑定候选排除（2026-10-13 自测轮定案）：①本冒烟自建的探针标题会话——事故实录：被面板
    // 指令唤醒的真模型 lead 会在探针壳里长成富会话并绑到真 bundle，混入渐进面真值源；②近
    // 30 分钟仍写盘的会话——在飞 run 与断言存在竞态，渐进面断言的稳定前提 = 绑定对象静止
    // （当日实红：绑到在飞 run 后 UI NaN / 行数漂移）。两者只出绑定候选；未绑定负样本不受限。
    const probeTitled = title === '渐进面探针会话'
    const stillHot = Date.now() - m < 30 * 60_000
    // 交付目标必须落在**客户端窗口内**：follow 开场快照 = 最近 50 条消息，窗口外的交付在状态页签
    // 里看不见（只显示承诺行）——拿全量日志选目标会选到"历史上交付过、但这会儿看不见"的会话。
    // `tail` = 交付事件离日志末尾的距离（越小越新），选取顺序按它排。
    const windowed = windowedEvents
    const delivery = latestFinalDelivery(windowed, join(root, 'research-workspace'))
    // 交付目标也只在**窗口内可绑**时成立（否则 ⑤ 区整个不渲染，门根本不存在）。
    if (slug !== undefined && delivery !== null && !probeTitled && !stillHot && deliveredSessions.length < 8) {
      let tail = Number.POSITIVE_INFINITY
      for (let i = windowed.length - 1; i >= 0; i--) {
        if (latestFinalDelivery([windowed[i]]) !== null) { tail = windowed.length - 1 - i; break }
      }
      deliveredSessions.push({ sessionId, title, slug, path: delivery.path, eventCount: events.length, tail })
    }
    if (slug !== undefined) {
      // 绑定但被排除（探针壳 / 在飞）不进任何候选——塞进未绑定候选会污染负样本（当日实红：
      // 点到绑定探针 → 渐进面无提示行）
      if (!probeTitled && !stillHot) {
        const sessionEvent = events.find(j => asRecord(j)?.type === 'session')
        const rawPreset = asRecord(sessionEvent)?.agentPreset
        candidates.push({
          sessionId,
          title,
          slug,
          events,
          logPath,
          eventCount: events.length,
          marker,
          tailAskPending: foldHitlPending(windowedEvents).pending,
          agentPreset: typeof rawPreset === 'string' ? rawPreset : '',
        })
      }
    } else if (unboundCandidates.length < 5) {
      // sessionId 一并带出：干净 home 的侧栏标题来自 vendor 投影缓存（sessionProjectionCache），
      // 夹具 home 首次启动没有缓存 → 冷会话行只显示「Untitled」，按标题点会 miss（2026-11-03
      // seed 实测）。负样本的定位与正样本同纪律 = 行键（id）优先；title 只保留给步骤信息。
      unboundCandidates.push({ sessionId, title })
    }
    scanned++
    if (candidates.length >= 5 && unboundCandidates.length >= 1 && deliveredSessions.length >= 3) break
    if (scanned >= 150) break
  }
  // 绑定 = 近窗内（新→旧前 5 个 slug 会话）**富度地板之上取最新**：观察面断言的意图对象是
  // 真实 run 的渐进面，而一次性短会话（录制/红证探针/收尾判终态）事件数只有真实 run 的零头
  // （BUG-001 同族：期望随绑定态漂移——第三例即短会话被绑定）。地板按事件数划线，取最新
  // 保证 GUI 侧栏可见性（旧富会话可能被侧栏窗口挤出——实红教训）。
  const RICH_FLOOR = 60
  deliveredSessions.sort((a, b) => a.tail - b.tail)
  const boundSession = selectBoundSession(candidates, titleCounts, RICH_FLOOR)

  // 绑定 bundle 的磁盘真值（evidence 计数 / 交付态 / 问题行首行——与页签折算同口径；
  // slug 无 drt_ 前缀、目录名有——拼回）。D28 三操作桶：工作区根 / archive/
  // （已交付）/ _abandoned/（未交付停放，2026-10-16 立）——观测面按绑定会话找盘上真值，
  // 停在哪一处都是同一份 bundle（停放场照样有渐进面；不认第三处 = 会话绑定的 run 被判"缺"）。
  const bundleBaseOf = (slug: string): string | null => {
    for (const base of [
      join(root, 'research-workspace', `drt_${slug}`),
      join(root, 'research-workspace', 'archive', `drt_${slug}`),
      join(root, 'research-workspace', '_abandoned', `drt_${slug}`),
    ]) {
      if (existsSync(base)) return base
    }
    return null
  }
  // 盘侧真值取数函数化（2026-10-11 首验教训）：绑定对象可能是在飞 run——evidence/final.md
  // 随分析员写盘而增长，boot 前取的快照到断言时刻可能已过期（实测首验红：UI 4 份 vs 快照 2 份）。
  // 断言处用 fileFaceOf 现扫；快照版 expectedFace 只供前置判空与非时敏字段（问题行）。
  const fileFaceOf = (slug: string, opts: FileFaceOptions = {}) => {
    const base = bundleBaseOf(slug)
    if (base === null) return null
    const names = new Set(readdirSync(base))
    const evidenceCount = existsSync(join(base, 'evidence')) ? readdirSync(join(base, 'evidence')).filter(f => isEvidenceCardName(f)).length : 0
    const questionText = names.has('question.md') ? readFileSync(join(base, 'question.md'), 'utf8') : null
    // G3（RFC cockpit-flow-face）：与页签同口径——剥 markdown 强调符再截断（72 字 + 省略号）。
    const rawLine = questionText?.split('\n').find(l => l.trim() !== '' && !l.startsWith('#')) ?? null
    const flatLine = rawLine !== null ? rawLine.replace(/\*\*/g, '').replace(/`/g, '').trim() : null
    const firstLine = flatLine === null ? null : flatLine.slice(0, 72)
    // 业务摘要 goal 的期望值必须用**客户端同款**截断（>72 补省略号）——上面那行是不补省略号的
    // 既有形态（研究问题行断言按首 12 字锚定，不受影响），两者不可混用。
    const questionLine = flatLine === null || flatLine === '' ? null : flatLine.length > 72 ? `${flatLine.slice(0, 72)}…` : flatLine
    // review 终局 readiness：规则与客户端**同源**（pack lib `review-readiness.terminalReadiness`）——
    // 冒烟里不再抄第二版 regex。2026-10-11 实测教训：抄来的「未锚行首末位匹配」把 review.md 文末
    // 附录保留的首轮 `readiness: FAIL` 读成终局，于是盘侧期望与 UI 渲染对不上（红得对）。
    const reviewText = names.has('review.md') ? readFileSync(join(base, 'review.md'), 'utf8') : null
    // 与 UI/门禁同一判据（D51）：声明件优先，散文只做副本；无 review/ 的旧场回退散文。
    const declarationText = names.has('review') && existsSync(join(base, 'review', 'readiness.json'))
      ? readFileSync(join(base, 'review', 'readiness.json'), 'utf8')
      : null
    const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir: names.has('review') })
    const reviewFail = reading.source === 'declaration' || reading.source === 'prose'
      ? (reading.pass ? false : true)
      : null
    const versions = existsSync(join(base, 'final')) ? latestRunVersion(readdirSync(join(base, 'final'))) : 0
    let receiptDelivered = false
    if (names.has('delivered.json')) {
      try {
        const parsedReceipt: unknown = JSON.parse(readFileSync(join(base, 'delivered.json'), 'utf8'))
        receiptDelivered = decodeDeliveredReceipt(parsedReceipt).ok
      } catch {
        receiptDelivered = false
      }
    }
    const delivered = opts.delivered ?? receiptDelivered
    // 步态盘侧真值（BUG-001 / BUG-512）：done/current 期望随磁盘文件与交付态走；
    // 仅当交付已确认（present 或合法回执）时最后一步 final 才由 current 收口为 done。
    const steps = deriveSteps({
      question: names.has('question.md') ? 'present' : 'absent',
      team: names.has('question.md') ? 'present' : 'absent',
      leads: names.has('leads.md') ? 'present' : 'absent',
      evidence: evidenceCount,
      findings: names.has('findings.md') ? 'present' : 'absent',
      review: names.has('review.md') ? 'present' : 'absent',
      final: names.has('final.md') ? 'present' : 'absent',
    }, undefined, { delivered })
    return { base, evidenceCount, delivered: names.has('final.md'), hasQuestion: names.has('question.md'), firstLine, questionLine, steps, reviewFail, versions }
  }

  return { boundSession, unboundCandidates, deliveredSessions, fileFaceOf }
}
