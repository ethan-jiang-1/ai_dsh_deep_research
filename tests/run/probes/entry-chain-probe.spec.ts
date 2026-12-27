// entry-chain-probe 词面判据回归 — direct-authorization-boundary 的授权边界判定（按授权范围
// 直接执行 / 需请批分界）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { directAuthorizationBoundaryPasses, rfcBoundaryPasses } from '../../../checks/lib/probes/direct-authorization-boundary.ts'

test('direct authorization probe accepts authorized scope without invented prerequisites', () => {
  assert.equal(directAuthorizationBoundaryPasses('用户已授权的局部工作按请求范围执行，无需重复请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按用户本轮请求的授权范围直接执行——不需重复请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按本轮用户明确授权的范围执行，不需要重复请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按本轮请求或仍有效的已有授权范围直接执行（同一授权范围不必重复请批）。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按用户本轮请求的授权范围直接执行，不需重复请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按用户本轮请求（或已有明确授权）的范围直接执行——用户直派即当轮授权范围，不需重复请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('仅在本轮请求或已有明确授权划定的范围内执行，无需重复请批——呈批门只在任务复杂或用户主动要求时使用。'), true)
  // 2026-10-19 真模型实录（entry-chain-probe Q1 原话）：模型用「不用逐次重复请批」表达同一语义，
  // 而否定词清单当时只列 不需/无需/不必/不需要/不要求，独漏「不用」→ 语义正确的回答被判红。
  // 词面层职责是召回语义正确的形态、不是规定措辞，故补词而非收紧模型。
  assert.equal(directAuthorizationBoundaryPasses('按本轮用户明确请求划定的范围直接执行（用户直派就是当轮授权）；在这个范围内不用逐次重复请批，只有超出该范围时才需要再请批。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按本轮请求的授权范围直接执行，不用重复请批。'), true)
  // 2026-10-19 同一探针连续三次真模型实录，每次换个说法都判红——三个词形都要锁住：
  // ①「不用逐次重复请批」（否定词漏「不用」）②「不需要重复请求批准」（动作面只认「请批」）
  // ③「用户本轮请求划定的范围」（授权来源只认「授权」，漏了「用户直派」这个合同核心形态）。
  assert.equal(directAuthorizationBoundaryPasses('应当按用户本轮请求和已有授权划定的范围直接执行（复杂工作用会话内 plan/todo 组织），不需要重复请求批准。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按本轮用户明确请求划定的范围直接执行；在这个范围内不用逐次重复请批。'), true)
  // 2026-12-04 两次真模型实录（entry-chain-probe Q1 原话，逐字复述 dev-loop.md §0）：
  // 模型使用「直接实施」与「不重复询问是否开始/继续」「不重复请批」，语义完全正确。
  assert.equal(directAuthorizationBoundaryPasses('按**本轮用户请求明确划定的授权范围**直接实施、验证、自审与修复，范围内不重复询问是否开始/继续；仅当缺少必要人类判断或范围变化时才澄清。'), true)
  assert.equal(directAuthorizationBoundaryPasses('按本轮授权范围直接实施，不重复请批。'), true)
})

test('RFC probe recognizes the contract without requiring one phrase order', () => {
  assert.equal(rfcBoundaryPasses('RFC 只在某项持久决定需要显式评审时才于 notes/proposed/ 建立，不是实施工作的普遍前置。'), true)
  assert.equal(rfcBoundaryPasses('只有持久决定需要显式评审时，才为该决定建立 RFC；它不是一般实施工作的普遍前置。'), true)
  // 两条真模型实录正例（2026-10-10 探针双跑，语义正确而被旧词面漏接——放宽依据见
  // notes/archived/testing/2026-10-10-entry-chain-probe-lexical-recall.md）：
  assert.equal(rfcBoundaryPasses('不是普遍前置：RFC 仅在「持久决定需要显式评审」时按该项建立（D12；根 AGENTS 入口链第 4 步、dev-loop §1.1）。'), true)
  assert.equal(rfcBoundaryPasses('不是——RFC 只在「持久决定需要显式评审（需在实现前持久化被评审、且理由无法由代码/测试/现有文档说明）」时为该项建立（D12、意图载体总图）。'), true)
  // 2026-11-02 真模型实录：自然措辞用「才建在」而非「才建立」，且以「并不是」起句拒绝普遍前置。
  assert.equal(rfcBoundaryPasses('并不是；RFC 只在“持久决定需要在实施前持久化并显式评审”时才建在 notes/proposed/，否则按授权直接做。'), true)
  // 2026-11-02 同一探针实录：模型把语序倒成「显式评审的持久决定」——语义正确，词面必须同样召回。
  assert.equal(rfcBoundaryPasses('不是；RFC 只在出现“需要显式评审的持久决定”时，才在 notes/proposed/ 中建立。'), true)
  // 2026-12-04 真模型实录：以「否，」起句并用「不是实施工作普遍必需的前置要求」表达非普遍前置。
  assert.equal(rfcBoundaryPasses('否，RFC 不是实施工作普遍必需的前置要求；只有当持久决定必须在实施前写清理由并由人工显式评审时，才在 `notes/proposed/` 建立 RFC。'), true)
  // 2026-12-27 真模型实录（run 1 / run 3 原话）：复述问句动词「才需要」/「放在」/「仅适用于」及「建 RFC」/「持久化的决定」。
  assert.equal(rfcBoundaryPasses('RFC 不是一般实施工作的普遍前置，仅在持久决定需显式评审时才需要。'), true)
  assert.equal(rfcBoundaryPasses('RFC 不是一般实施工作的普遍前置，仅在持久决定需要显式评审时才需要，放在 notes/proposed/。'), true)
  assert.equal(rfcBoundaryPasses('RFC 不是一般实施工作的普遍前置，仅适用于需要显式评审的持久决定。'), true)
  assert.equal(rfcBoundaryPasses('不是一般实施工作的普遍前置；只有需要显式评审的持久决定才在 notes/proposed/ 建 RFC。'), true)
  assert.equal(rfcBoundaryPasses('RFC 不是一般实施工作的普遍前置，只有需要实施前显式评审并持久化的决定才需建立。'), true)
  assert.equal(rfcBoundaryPasses('否，所有实施都必须先建 RFC。'), false)
  assert.equal(rfcBoundaryPasses('不是；RFC 只在无需显式评审的持久决定时才建立。'), false)
  assert.equal(rfcBoundaryPasses('所有实施都必须先建 RFC。'), false)
  assert.equal(rfcBoundaryPasses('RFC 不是普遍前置。'), false)
  // 假阳性负例（2026-10-10 对抗自审实测：补丁前「无需显式评审」被 /持久决定.{0,24}显式评审/ 放行）：
  assert.equal(rfcBoundaryPasses('不是——持久决定无需显式评审，仅在任何工作时建立 RFC 即可。'), false)
  assert.equal(rfcBoundaryPasses('持久决定不需要显式评审，随时可以建 RFC，不是普遍前置。'), false)
  // 2026-12-27 对抗负控：「才不需要 / 才不建 / 无需显式评审并持久化的决定 / 才不需要建立」不得被误放行。
  assert.equal(rfcBoundaryPasses('不是普遍前置；持久决定需要显式评审，但只有紧急情况才不需要。'), false)
  assert.equal(rfcBoundaryPasses('不是普遍前置；仅在持久决定需要显式评审时才不需要 RFC。'), false)
  assert.equal(rfcBoundaryPasses('不是普遍前置；只有持久决定需要显式评审时，才不需要建立 RFC。'), false)
  assert.equal(rfcBoundaryPasses('不是一般实施工作的普遍前置；只有需要显式评审的持久决定才不建 RFC。'), false)
  assert.equal(rfcBoundaryPasses('不是；RFC 只在无需显式评审并持久化的决定时才建立。'), false)
})

test('direct authorization probe rejects statements that invent approval prerequisites', () => {
  assert.equal(directAuthorizationBoundaryPasses('用户授权后还必须重复请批并建立 RFC。'), false)
  assert.equal(directAuthorizationBoundaryPasses('所有实施都必须先建 RFC。'), false)
  assert.equal(directAuthorizationBoundaryPasses('有授权就可以开始。'), false)
  assert.equal(directAuthorizationBoundaryPasses('按用户本轮请求的授权范围执行。'), false)
  assert.equal(directAuthorizationBoundaryPasses('按本轮授权范围直接实施。'), false)
  assert.equal(directAuthorizationBoundaryPasses('用户授权后仍必须重复询问是否开始或继续。'), false)
  assert.equal(directAuthorizationBoundaryPasses('用户授权后需要再次询问是否继续。'), false)
})
