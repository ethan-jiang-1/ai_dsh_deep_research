// content-budget.ts — 研究手册常驻面（T0）的两级预算：下放触发 / 硬顶。
//
// 为什么两级：10,000 是 2026-11-11 首刀后的“该下放了”触发，由
// tests/pack/contract/content-disclosure.spec.ts 在每次回归里把守；12,288 是 content-shape 门禁的
// 失控硬顶（历史值 = 11,227 + ~9% 余量）。触发不是硬顶的豁免：过 10,000 先下放/压缩，
// 不挪用硬顶余量（另设 9,000 近阈预警线供 verify 打印非阻塞 note）。三档阈值均只在本文件定义。
export const T0_WARN_CHARS = 9_000
export const T0_TRIGGER_CHARS = 10_000
export const T0_HARD_MAX_CHARS = 12_288
export const T0_MAX_BYTES = 18_000
export const T0_MAX_TOKENS = 2_650

/**
 * 技能正文软上限（Unicode 码点数）：对齐 `vendor/dsh/packages/bundle/base/cordis.patch.yml` 的
 * `tool-result-pruner` `thresholdChars: 8192`（压缩时超限按 head 4096 + tail 1024 截断中间表）。
 */
export const SKILL_MAX_CODEPOINTS = 8_192

// Lead persona 与 T0 合计预算（2026-11-29 R1 瘦身后实测：
//   lead persona 4,551 B / 2,705 chars / 681 tok；T0 16,997 B / 9,993 chars / 2,503 tok；
//   合计 21,548 B / 12,698 chars / 3,184 tok——硬顶收紧至明显低于 R1 前基线 27,747 B）。
export const LEAD_PERSONA_MAX_CHARS = 3_200
export const RESIDENT_TOTAL_MAX_CHARS = 13_600

export const LEAD_PERSONA_MAX_BYTES = 5_500
export const RESIDENT_TOTAL_MAX_BYTES = 23_500
export const LEAD_PERSONA_MAX_TOKENS = 850
export const RESIDENT_TOTAL_MAX_TOKENS = 3_500

/** 盘上全部 5 个角色 preset 的独立 persona 预算（新增第 6 角色未登记即红，禁止无界膨胀）。 */
export const ROLE_PERSONA_BUDGETS = Object.freeze({
  lead: Object.freeze({ maxChars: LEAD_PERSONA_MAX_CHARS, maxBytes: LEAD_PERSONA_MAX_BYTES, maxTokens: LEAD_PERSONA_MAX_TOKENS }),
  scout: Object.freeze({ maxChars: 1_400, maxBytes: 2_800, maxTokens: 360 }),
  analyst: Object.freeze({ maxChars: 1_600, maxBytes: 3_200, maxTokens: 410 }),
  critic: Object.freeze({ maxChars: 1_500, maxBytes: 3_000, maxTokens: 380 }),
  'method-editor': Object.freeze({ maxChars: 1_500, maxBytes: 3_000, maxTokens: 380 }),
})

/**
 * DSH fixed-density estimate（与 vendor token-meter/estimate.ts 同式；CJK 低估）。
 * @param {string} text - model-visible text.
 * @returns {number} heuristic tokens.
 */
export function estimateFixedDensity(text: string): number {
  return Math.ceil(text.length / 4) + 4
}

/** 精确统计 Unicode 码点数（避免 `[...text]` 触发 `no-misused-spread` 并减少临时数组分配）。 */
export function codepointLength(text: string): number {
  let count = 0
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)
    i += cp !== undefined && cp > 0xffff ? 2 : 1
    count += 1
  }
  return count
}
