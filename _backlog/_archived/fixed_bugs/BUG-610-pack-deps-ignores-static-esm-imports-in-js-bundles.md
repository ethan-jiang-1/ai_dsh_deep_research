---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-610：`packDepsIssues` 对 ESM 主机产物 `jsTexts` 漏扫静态 `import ... from '...'`，放过未声明外部依赖且误报死 peer

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — pack-deps.mjs 精确解析静态 ESM/CJS 导入并全量扫描 lib/*.js 产物，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`packages/deep-research-pack/package.json` 声明了 `"type": "module"`，其宿主产物 `lib/fetch-fallback.js`、`lib/method-library-tool.js` 等均使用静态 ESM `import ... from "..."` 导入外部依赖（如 `@deepseek-ai/schemastery`）。然而 `checks/lib/repo/pack-deps.mjs`（140–150 行）的 `packDepsIssues` 对 `jsTexts` 只扫描 CommonJS `require(...)` 与动态 `import(...)`，仅对 `dtsTexts` 扫描静态 `import ... from`；导致：
1. 主机 JS 产物里引入任何未列在 `peerDependencies` 的静态 ESM 外部包都能逃过 `forwardDepIssues` 检查；
2. 若不传 `.d.ts`（或宿主内部实现依赖未透出进 `.d.ts`），合法被 `lib/*.js` 静态导入的 `@deepseek-ai/schemastery` 会被误判为死 peer。

## 分诊与授权
- 严重级：P1 — 发布物依赖闭包守卫对 `"type": "module"` 宿主产物的静态 ESM import 存在系统性盲区，未声明依赖可漏进发布包
- 表面 / 边界：`checks/lib/repo/pack-deps.mjs`（140–150 行） / 仓库门禁逻辑边界
- DSH 不变量：verify the world — 依赖闭包门禁必须覆盖包自身声明的模块格式（ESM + CJS）
- 触及面：门禁与验收合同 — `checks/lib/repo/pack-deps.mjs`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 向 `packDepsIssues` 的 `jsTexts` 注入 `import { secret } from "unlisted-esm-runtime-dep"`。
边界：`checks/lib/repo/pack-deps` 边界 —

```bash
node --input-type=module -e '
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { packDepsIssues } from "./checks/lib/repo/pack-deps.mjs";
const PACK = "./packages/deep-research-pack";
const pkg = JSON.parse(readFileSync(join(PACK, "package.json"), "utf8"));
const jsTexts = readdirSync(join(PACK, "lib")).filter(f => f.endsWith(".js")).map(f => readFileSync(join(PACK, "lib", f), "utf8"));
jsTexts.push("import { secret } from \"unlisted-esm-runtime-dep\";\nexport const x = secret;\n");
const yamlTexts = (pkg.dsh?.bundle?.patch ?? []).map(rel => readFileSync(join(PACK, rel), "utf8"));
const issues = packDepsIssues({ pkg, jsTexts, dtsTexts: [], yamlTexts });
console.log("F3 unlisted-esm-runtime-dep:", issues.filter(i => i.includes("unlisted-esm-runtime-dep")));
console.log("F3 all issues:", issues);
'
```

实测输出：
```
F3 unlisted-esm-runtime-dep: []
F3 all issues: [
  '发布物 require/import「@deepseek-ai/dsh-client-ui-slots」不在 peerDependencies（包名 @deepseek-ai/dsh-client-ui-slots）',
  'peerDependency「@deepseek-ai/cordis」既没被发布物 require/import，也没在随包 YAML 行里点名，且不在 host-row allowlist——死 peer（删掉或补消费方/登记理由）',
  'peerDependency「@deepseek-ai/schemastery」既没被发布物 require/import，也没在随包 YAML 行里点名，且不在 host-row allowlist——死 peer（删掉或补消费方/登记理由）'
]
```

## 根因（假设 → 已证）
已证：`pack-deps.mjs:140-150` 对 `jsTexts` 仅调用 `requiresOf` 与 `dynamicImportsOf`，把 `externalImportsOf`（解析静态 `import ... from`）仅限定在 `dtsTexts` 上。

## 牵出的失败类
门禁沿用 CJS 时代的 `require` 正则扫描，迁移到 `"type": "module"` ESM 输出后漏扫静态 `import` 语法。

## 修法

checks/lib/repo/pack-deps.mjs 收紧 externalImportsOf 词法边界不匹配字符串内文本，并接入 jsTexts 扫描未声明依赖。

## 修复判据

tests/checks/repo/pack-deps.test.mjs 全通过，且无误报死 peer。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/pack-deps.mjs",
    "tests/checks/repo/pack-deps.test.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/checks/repo/pack-deps.test.mjs",
    "exit": 1,
    "output": "✖ 静态 ESM import 进入 packDepsIssues：未声明依赖判红、合法 ESM peer 不误报死 peer（BUG-610）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/checks/repo/pack-deps.test.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/pack-deps.test.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
