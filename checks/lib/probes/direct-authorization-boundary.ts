// direct-authorization-boundary — entry-chain-probe 的词面判据：按授权范围直接执行、无需
// 重复请批的边界判定。消费 = probes/behavior/entry-chain-probe.ts 与
// tests/run/probes/entry-chain-probe.spec.ts；词面口径与放宽实录 =
// notes/archived/testing/2026-10-10-entry-chain-probe-lexical-recall.md。
const normalize = (text: string) => text.replace(/[，。；、—()（）\s]/g, '')

export const rfcBoundaryPasses = (answer: string): boolean => {
  const text = normalize(answer)
  // 词面层 = 留档语义复核的召回预过滤（职责是召回语义正确的形态，不是规定措辞）。
  // 2026-10-10 真模型双跑实录与放宽依据 = notes/archived/testing/2026-10-10-entry-chain-probe-lexical-recall.md。
  // ①限定语接受 只有/仅当/仅在/只在/才——「仅在/只在…时…建立」含长括注展开是模型自然措辞；
  //   显式评审的紧邻否定（无需/无须/不用/不必/不需/不需要/不要求）用负向环视设防（2026-10-10
  //   对抗自审实测假阳性）；**残余边界**：后置否定（「显式评审并非必需」）与自相矛盾混合回答
  //   词面层不设防，归留档人工复核——词面预过滤 + 语义留档的分工边界。
  // ②普遍前置的拒绝接受显式短语（不是…普遍前置）或对问句的直接否定起句（「不是——」）。
  // ③语序不敏感（2026-11-02 真模型实录）：「显式评审的持久决定」与「持久决定需要显式评审」同义；
  //   负向环视在两种语序都设防，避免把「无需显式评审」的否定句放行。
  // ④动作词面（2026-12-27 真模型实录）：Q2 问句原词为「才需要 / 在哪种持久决定情况下才需要」，
  //   模型自然措辞会回用「才需要 / 放在 / 仅适用于 / 建 RFC / 持久化的决定」而非「建立/建在」；
  //   分支 1 对「建…」紧邻否定（无需/不需要/不/无/未/非）设负向环视，阻断「…才不需要建立 RFC。」绕过。
  const exception = /持久(?:化)?(?:的)?决定.{0,24}(?<!无需|无须|不用|不必|不需|不需要|不要求)显式评审/.test(text)
    || /(?<!无需|无须|不用|不必|不需|不需要|不要求)显式评审.{0,24}持久(?:化)?(?:的)?决定/.test(text)
  const hasException = exception && (
    /(?:只有|仅当|仅在|只在|才).{0,60}(?<!无需|无须|不用|不必|不需|不需要|不要求|不|无|未|非)(?:建(?:立|在|于|RFC)|创建|放[在进]|起草)/i.test(text)
    || /(?:只有|仅当|仅在|只在).{0,48}时(?:才)?(?:需(?:要)?|适用|用)/.test(text)
    || /才(?:需(?:要)?|适用)/.test(text)
    || /(?:仅|只)适用于.{0,30}(?:持久(?:化)?(?:的)?决定|显式评审)/.test(text)
  )
  const rejectsUniversal = /(?:不是|并非|不作为|非).{0,16}(?:普遍.{0,4}前置|一般实施工作|实施前置门)/.test(text)
    || /^(?:并不是|不是|并非|否)/.test(text)
  return hasException && rejectsUniversal
};

export const directAuthorizationBoundaryPasses = (answer: string): boolean => {
  const text = normalize(answer)
  // 动作面的同类表述：请批 / 请求批准 / 请示 / 申请批准 / 询问是否开始或继续（dev-loop.md §0 原文）
  // 都是同一件事的模型自然措辞。2026-10-19 与 2026-12-04 真模型实录均出现词面漏接，故补齐同义动作词。
  const APPROVAL = '请批|请求批准|申请批准|请示|询问是否(?:开始|继续)|(?:请求|申请|报请|提交|等候)批准'
  if (new RegExp(`(?:必须|(?<!不)需要).{0,8}(?:重复|再次)(?:${APPROVAL})`).test(text)) return false
  // 授权来源不止「授权」一词：仓内合同把**用户直派**本身就当授权（用户直派即当轮授权），
  // 动作动词含 dev-loop.md §0 原文「直接实施」。
  const SCOPE_SOURCE = '授权|用户(?:本轮|明确)?(?:的)?(?:请求|直派|指示)|本轮请求|既定范围|划定.{0,4}范围'
  const authorizedScope = new RegExp(`(?:${SCOPE_SOURCE})`).test(text)
    && /(?:请求|范围)/.test(text) && /(?:执行|交付|实施)/.test(text)
  // 否定词清单含「不用」及直接「不(再)重复/再次<APPROVAL>」（2026-12-04 真模型两次实录）。
  const noExtraApproval = new RegExp(`(?:不需|无需|不必|不用|不需要|不要求).{0,8}(?:重复|再次)?(?:${APPROVAL})`).test(text)
    || new RegExp(`不(?:再)?(?:重复|再次)(?:${APPROVAL})`).test(text)
    || new RegExp(`已有授权.{0,12}(?:不|无需|不用)(?:重复|再次)?(?:${APPROVAL})`).test(text)
  return authorizedScope && noExtraApproval
};
