// content-budget.ts — 研究手册常驻面（T0）的两级预算：下放触发 / 硬顶。
//
export const T0_WARN_CHARS = 9_000
export const T0_TRIGGER_CHARS = 10_000
export const T0_HARD_MAX_CHARS = 12_288
export const T0_MAX_BYTES = 18_000
export const T0_MAX_TOKENS = 2_650
export const SKILL_MAX_CODEPOINTS = 8_192
export const LEAD_PERSONA_MAX_CHARS = 3_200
export const RESIDENT_TOTAL_MAX_CHARS = 13_600
export const LEAD_PERSONA_MAX_BYTES = 5_500
export const RESIDENT_TOTAL_MAX_BYTES = 23_500
export const LEAD_PERSONA_MAX_TOKENS = 850
export const RESIDENT_TOTAL_MAX_TOKENS = 3_500
export const ROLE_PERSONA_BUDGETS = Object.freeze({
  lead: Object.freeze({ maxChars: LEAD_PERSONA_MAX_CHARS, maxBytes: LEAD_PERSONA_MAX_BYTES, maxTokens: LEAD_PERSONA_MAX_TOKENS }),
  scout: Object.freeze({ maxChars: 1_400, maxBytes: 2_800, maxTokens: 360 }),
  analyst: Object.freeze({ maxChars: 1_600, maxBytes: 3_200, maxTokens: 410 }),
  critic: Object.freeze({ maxChars: 1_500, maxBytes: 3_000, maxTokens: 380 }),
  'method-editor': Object.freeze({ maxChars: 1_500, maxBytes: 3_000, maxTokens: 380 }),
})
export function estimateFixedDensity(text: string): number {
  return Math.ceil(text.length / 4) + 4
}
export function codepointLength(text: string): number {
  let count = 0
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)
    i += cp !== undefined && cp > 0xffff ? 2 : 1
    count += 1
  }
  return count
}
