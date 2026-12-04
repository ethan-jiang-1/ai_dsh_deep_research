// note-owner.mjs — Agent Note 承接边纯判据（2026-11-30 C3/C6；2026-12-04 对称扩至 notes/rejected/）。
//
// 为什么单列纯模块：让 `c-notes.mjs` 门禁与 `tests/checks/repo/note-owner.test.mjs` 共用同一套判定核，
// 不依赖真盘即可跑正/反/坏输入变异矩阵（D51/D52）。
//
// 两条规则：
//   ① implemented：每篇活跃 implemented Note 必须有 ≥1 条可解析承接边（出链指向 OWNER 现行面，或
//      来自 AGENTS.md / docs/ / tests/ / checks/ 的入链）；Note→Note 与卡-only 不计。
//   ② rejected：每篇活跃 rejected Note 必须有 ≥1 条来自活 docs/（architecture / testing / policy /
//      decisions / contracts/* / guides/*）的**入链**（单向出链、Note 互链或 _backlog 链均不计），
//      杜绝否决件沦为隐身孤岛。
import { posix } from 'node:path';
import { maskFencedCode } from './note-scan.mjs';

/** implemented Note 可认领的现行 owner 出链前缀。 */
export const IMPL_OWNER_TARGET = /^(?:AGENTS\.md|docs\/(?:decisions|testing|policy|architecture)\.md|docs\/(?:contracts|guides)\/|tests\/|checks\/)/;

/** rejected Note 必须被其入链的活 docs/ 文档集合（不含 reference 生成物与 README）。 */
export const REJECTED_LIVE_DOC = /^docs\/(?:(?:architecture|testing|policy|decisions)\.md|(?:contracts|guides)\/.+\.md)$/;

/**
 * 从 Markdown 正文（剥除围栏与反引号内联代码）抽取仓内相对链接目标。
 * @param {string} fromRel 源文件相对仓根的 POSIX 路径
 * @param {string} text 源文件全文
 * @param {(repoRel: string) => boolean} exists 路径存在谓词
 * @returns {string[]}
 */
export function extractExistingLinks(fromRel, text, exists) {
  const fromDir = posix.dirname(fromRel);
  /** @type {string[]} */
  const out = [];
  for (const line of maskFencedCode(text)) {
    const bare = line.replace(/`[^`\n]*`/g, '');
    for (const match of bare.matchAll(/\]\(([^)\s]+)\)/g)) {
      const raw = (match[1] ?? '').split('#')[0];
      if (!raw || /^[a-z]+:/i.test(raw)) continue;
      const resolved = posix.normalize(fromDir === '.' ? raw : posix.join(fromDir, raw));
      if (resolved.startsWith('..')) continue;
      if (exists(resolved)) out.push(resolved);
    }
  }
  return out;
}

/**
 * 校验活跃 implemented 与 rejected Note 的承接边 / 活 docs/ 入链。
 * @param {{
 *   implemented: Array<{ rel: string, text: string }>,
 *   rejected: Array<{ rel: string, text: string }>,
 *   liveDocs: Array<{ rel: string, text: string }>,
 *   exists: (repoRel: string) => boolean,
 * }} input
 * @returns {{ problems: string[], implementedCount: number, rejectedCount: number }}
 */
export function noteOwnerProblems({ implemented, rejected, liveDocs, exists }) {
  /** @type {string[]} */
  const problems = [];
  if (implemented.length === 0) {
    problems.push('notes/implemented/ 为零——承接边检查失去对象（防空语料）');
  }
  if (liveDocs.length === 0) {
    problems.push('防空语料：未扫到任何现行面 .md');
    return { problems, implementedCount: implemented.length, rejectedCount: rejected.length };
  }

  const implSet = new Set(implemented.map((item) => item.rel));
  const rejectedSet = new Set(rejected.map((item) => item.rel));

  /** @type {Set<string>} */
  const implOwned = new Set();
  for (const item of implemented) {
    if (extractExistingLinks(item.rel, item.text, exists).some((p) => IMPL_OWNER_TARGET.test(p))) {
      implOwned.add(item.rel);
    }
  }

  /** @type {Set<string>} */
  const rejectedAnchored = new Set();
  for (const doc of liveDocs) {
    const targets = extractExistingLinks(doc.rel, doc.text, exists);
    const isRejectedAnchor = REJECTED_LIVE_DOC.test(doc.rel);
    for (const target of targets) {
      if (implSet.has(target)) implOwned.add(target);
      if (isRejectedAnchor && rejectedSet.has(target)) rejectedAnchored.add(target);
    }
  }

  for (const item of implemented) {
    if (!implOwned.has(item.rel)) {
      problems.push(`${item.rel}: 无现行 owner 承接边——正文没有指向 AGENTS.md、docs/contracts|guides|architecture|testing|policy|decisions、tests/、checks/ 的链接，也没有现行面链回它；补 owner 或归档`);
    }
  }

  for (const item of rejected) {
    if (!rejectedAnchored.has(item.rel)) {
      problems.push(`${item.rel}: 无活 docs/ 入链——活跃否决件必须被所属活文档（docs/architecture|testing|policy|decisions 或 docs/contracts|guides）挂入链，防成隐身孤岛；补挂入链，或若已无防复犯价值则按 notes/rejected/AGENTS.md 删除`);
    }
  }

  return {
    problems,
    implementedCount: implemented.length,
    rejectedCount: rejected.length,
  };
}
