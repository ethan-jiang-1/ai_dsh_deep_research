// dist-manual-body.ts — dist-manual-version 的正文新鲜度纯判据（无 I/O）。
//
// 为什么存在：门禁本体住 checks/verify/gates/e-workspace.ts，keyless 回归不能 import 驱动面
// （layering ③）；判据抽成纯函数后 tests/checks/repo/dist-manual-freshness.test.ts 可直接喂
// 输入矩阵（锚点缺席 / 源手册缺席 / 正文漂移 / 一致负控）。
//
// 输入约定：sourceText = null 表示源手册文件缺席（调用方用 existsSync 取事实）；manualText =
// 已导出的 _dist/安装手册.md 全文；values = 当前发布身份（pack package.json 的版本与 engines）。
//
// 契约（BUG-922/923）：锚点找不到、源手册缺席都必须返回失败原因（fail-loud），不许静默空跑；
// 正文比较从共享锚点开始（生成物表头的 date/sha256 由 export-dist.ts 注入，不参与比较）。

/** 源手册与生成手册共享的正文锚点（源手册首个一级章节标题）。 */
export const DIST_MANUAL_BODY_MARKER = '## 一、'

/** 正文占位符的取值（与 tools/release/export-dist.ts 同口径）。 */
export interface DistManualBodyValues {
  readonly version: string
  readonly tarballName: string
  readonly dshEngine: string
  readonly nodeEngine: string
}

/** 把源手册正文的占位符渲染成当前发布身份。 */
export function renderDistManualBody(sourceBody: string, values: DistManualBodyValues): string {
  return sourceBody
    .replaceAll('{{version}}', values.version)
    .replaceAll('{{tarballName}}', values.tarballName)
    .replaceAll('{{dshEngine}}', values.dshEngine)
    .replaceAll('{{nodeEngine}}', values.nodeEngine)
    .replaceAll('{{nodeEngineTable}}', values.nodeEngine.replaceAll('|', '\\|'))
}

/**
 * 比较源手册正文与生成手册正文。
 * @returns null = 一致；否则 = 失败原因（含修复入口）。
 */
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
