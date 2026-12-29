// dist-manual-body.ts — dist-manual-version 的正文新鲜度纯判据（无 I/O）。
//
// 契约（BUG-922/923）：锚点找不到、源手册缺席都必须返回失败原因（fail-loud），不许静默空跑；
export const DIST_MANUAL_BODY_MARKER = '## 一、'
export interface DistManualBodyValues {
  readonly version: string
  readonly tarballName: string
  readonly dshEngine: string
  readonly nodeEngine: string
}
export function renderDistManualBody(sourceBody: string, values: DistManualBodyValues): string {
  return sourceBody
    .replaceAll('{{version}}', values.version)
    .replaceAll('{{tarballName}}', values.tarballName)
    .replaceAll('{{dshEngine}}', values.dshEngine)
    .replaceAll('{{nodeEngine}}', values.nodeEngine)
    .replaceAll('{{nodeEngineTable}}', values.nodeEngine.replaceAll('|', '\\|'))
}
export function distManualBodyProblem(
  sourceText: string | null,
  manualText: string,
  values: DistManualBodyValues,
): string | null {
  if (sourceText === null) {
    return 'tools/release/product-manual.md 缺席——源手册是正文新鲜度的判定面（fail-loud）；恢复源手册后跑 node tools/release/export-dist.ts'
  }
  const sourceAt = sourceText.indexOf(DIST_MANUAL_BODY_MARKER)
  const manualAt = manualText.indexOf(DIST_MANUAL_BODY_MARKER)
  if (sourceAt === -1 || manualAt === -1) {
    const missing = [
      sourceAt === -1 ? 'tools/release/product-manual.md' : null,
      manualAt === -1 ? '_dist/安装手册.md' : null,
    ].filter((p): p is string => p !== null).join(' 与 ')
    return `${missing} 缺正文锚点「${DIST_MANUAL_BODY_MARKER}」——锚点缺席时正文比较会空跑（fail-loud）；恢复锚点或同步 export-dist.ts 的导出标题`
  }
  if (renderDistManualBody(sourceText.slice(sourceAt), values) !== manualText.slice(manualAt)) {
    return '源手册正文与 _dist/安装手册.md 不一致——改源后跑 node tools/release/export-dist.ts'
  }
  return null
}
