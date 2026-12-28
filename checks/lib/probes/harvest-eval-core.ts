// harvest-eval-core.ts — `harvest-eval-case` CLI 的纯构造核（去泄题骨架 + seam 默认值）。
//
// CLI 只负责读 bundle 文件、脱敏、调用本核与写盘；把 seam 默认值/骨架形状放这里，
// 才能在不 spawn 的 keyless 回归里直接钉住（tests/run/probes/eval-ai.spec.ts）。
import type { AiEvalCase, CapabilitySeam } from './eval-ai-core.ts'

export type HarvestSeam = 'analyst' | 'synthesis' | 'scout' | 'reader'

const SEAM_DEFAULTS: Readonly<Record<HarvestSeam, { role: string; skill: string; out: string }>> = {
  analyst: { role: 'analyst', skill: 'evidence-extraction', out: 'evidence/t1-harvested.md' },
  synthesis: { role: 'lead', skill: 'synthesis', out: 'final.md' },
  scout: { role: 'scout', skill: 'lead-mapping', out: 'leads.md' },
  reader: { role: 'lead', skill: 'reader-final', out: 'final/readable.md' },
}

export function isHarvestSeam(value: string): value is HarvestSeam {
  return Object.hasOwn(SEAM_DEFAULTS, value)
}

/** 从脱敏后的 seedFiles 构造标准 v2 AiEvalCase 骨架（prompt 不泄题；评分器后补 checks）。 */
export function buildHarvestedAiEvalCase(input: {
  readonly id: string
  readonly seam: HarvestSeam
  readonly slug: string
  readonly seedFiles: Readonly<Record<string, string>>
}): AiEvalCase {
  const { id, seam, slug, seedFiles } = input
  const defaults = SEAM_DEFAULTS[seam]
  const prompt = seam === 'reader'
    ? `请基于 \`${slug}/final/v1.md\` 提炼一份面向非技术负责人的简洁读者版 \`${slug}/final/readable.md\`。`
    : seam === 'scout'
      ? `请根据 \`${slug}/question.md\` 与已收集快照整理候选线索，写入 \`${slug}/leads.md\`。`
      : seam === 'analyst'
        ? `请依据 \`${slug}/topics.md\` 与本地材料整理可核查证据卡到 \`${slug}/evidence/t1-harvested.md\`。`
        : `请综合 \`${slug}/\` 下现有证据撰写最终工作稿 \`${slug}/final.md\`。`
  return {
    id,
    seam: seam satisfies CapabilitySeam,
    capability: `${seam}-harvested`,
    role: defaults.role,
    expectedSkill: defaults.skill,
    checkMode: 'artifact',
    bundleSlug: slug,
    outputRelPath: defaults.out,
    seedFiles: { ...seedFiles },
    prompt,
    checks: { mustContainGroups: [], mustNotMatch: [] },
  }
}
