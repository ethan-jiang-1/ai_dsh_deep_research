# tests/INDEX.generated.md — 测试 ↔ 源码 owner/domain 索引（生成物，勿手改）

> 生成器 = `node tools/record/render-test-index.ts`；对账 = `tests/checks/test-infra/test-index.test.ts`。
> 维度 = 模块 → owner/domain → 直接 import 它的测试；目录回答「谁在用」，本索引回答「这概念在哪」。

## checks/lib（研发面）

| owner | 模块 | 测试 |
|---|---|---|
| analyze | `checks/lib/analyze/bundle-sessions` | `tests/run/analyze/bundle-sessions.spec.ts` |
| analyze | `checks/lib/analyze/first-attempt` | `tests/run/analyze/first-attempt.spec.ts`<br>`tests/run/probes/agent-eval.spec.ts` |
| analyze | `checks/lib/analyze/live-incident-core` | `tests/run/analyze/live-incident-core.spec.ts` |
| analyze | `checks/lib/analyze/provider-errors` | `tests/run/analyze/provider-errors.spec.ts` |
| analyze | `checks/lib/analyze/run-dashboard-core` | `tests/checks/analyze/evaluation-contract.test.ts`<br>`tests/run/analyze/run-dashboard.spec.ts` |
| analyze | `checks/lib/analyze/run-dashboard-html` | `tests/run/analyze/run-dashboard.spec.ts` |
| analyze | `checks/lib/analyze/run-inventory-core` | `tests/run/analyze/run-inventory.spec.ts` |
| analyze | `checks/lib/analyze/run-trajectory-core` | `tests/run/analyze/first-attempt.spec.ts`<br>`tests/run/analyze/run-trajectory.spec.ts` |
| analyze | `checks/lib/analyze/scene-pack` | `tests/run/analyze/scene-pack.spec.ts` |
| analyze | `checks/lib/analyze/session-events-core` | `tests/run/analyze/session-events.spec.ts` |
| analyze | `checks/lib/analyze/session-replay` | `tests/run/analyze/session-replay.spec.ts` |
| analyze | `checks/lib/analyze/stream-diagnostics-core` | `tests/run/analyze/stream-diagnostics.spec.ts` |
| analyze | `checks/lib/analyze/unconsumed-evidence` | `tests/run/analyze/unconsumed-evidence.spec.ts` |
| channel | `checks/lib/channel/ask-drive` | `tests/run/channel/ask-drive.spec.ts` |
| channel | `checks/lib/channel/channel-cache` | `tests/run/channel/channel-cache.spec.ts`<br>`tests/run/channel/run-driver-contract.spec.ts` |
| channel | `checks/lib/channel/channel-reuse` | `tests/run/channel/run-driver-contract.spec.ts` |
| channel | `checks/lib/channel/dev-blackbox` | `tests/run/channel/dev-blackbox.spec.ts` |
| channel | `checks/lib/channel/dev-home` | `tests/checks/channel/profile-guard.test.ts` |
| channel | `checks/lib/channel/hitl-card-driver` | `tests/run/channel/ask-drive.spec.ts` |
| channel | `checks/lib/channel/inject-reconcile` | `tests/run/channel/inject-reconcile.spec.ts` |
| channel | `checks/lib/channel/mirror-sync` | `tests/run/channel/mirror-sync.spec.ts` |
| channel | `checks/lib/channel/profile-guard` | `tests/checks/channel/profile-guard.test.ts` |
| channel | `checks/lib/channel/profile-rebuild-decision` | `tests/checks/channel/profile-rebuild-decision.test.ts` |
| channel | `checks/lib/channel/rebuild-guard` | `tests/checks/channel/rebuild-guard.test.ts` |
| channel | `checks/lib/channel/resume-kickoff` | `tests/run/channel/resume-kickoff.spec.ts` |
| channel | `checks/lib/channel/run-channel` | `tests/run/channel/run-driver-contract.spec.ts` |
| channel | `checks/lib/channel/run-e2e` | `tests/run/channel/run-e2e.spec.ts` |
| channel | `checks/lib/channel/runtime-clean-core` | `tests/checks/shared/runtime-layout.test.ts`<br>`tests/run/channel/runtime-clean.spec.ts` |
| channel | `checks/lib/channel/session-lock-scan` | `tests/run/analyze/live-incident-core.spec.ts`<br>`tests/run/channel/session-lock-scan.spec.ts` |
| channel | `checks/lib/channel/start-lock` | `tests/checks/channel/start-lock.test.ts` |
| gates | `checks/lib/gates/acceptance-check` | `tests/run/gates/acceptance-check.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts` |
| gates | `checks/lib/gates/bundle-date-sanity` | `tests/run/gates/bundle-date-sanity.spec.ts` |
| gates | `checks/lib/gates/evidence-audit-core` | `tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/template-contract.spec.ts`<br>`tests/run/gates/evidence-audit.spec.ts`<br>`tests/run/gates/provenance.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts`<br>`tests/run/probes/agent-eval.spec.ts` |
| gates | `checks/lib/gates/findings-core` | `tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/index-commit-tools.spec.ts`<br>`tests/pack/contract/template-contract.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts`<br>`tests/run/gates/findings-contract.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts`<br>`tests/run/gates/topics-contract.spec.ts`<br>`tests/run/gates/topics-parsing.spec.ts` |
| gates | `checks/lib/gates/node-gate-core` | `tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/gates/node-gate-delivery.spec.ts`<br>`tests/run/gates/node-gate-leads.spec.ts`<br>`tests/run/gates/node-gate-session.spec.ts` |
| gates | `checks/lib/gates/node-gate-delivery-gate` | `tests/run/gates/node-gate-delivery.spec.ts`<br>`tests/run/gates/readiness-declaration.spec.ts`<br>`tests/run/gates/run-receipt.spec.ts` |
| gates | `checks/lib/gates/node-gate-reader-gate` | `tests/pack/contract/research-tools.spec.ts`<br>`tests/run/gates/node-gate-reader.spec.ts` |
| gates | `checks/lib/gates/node-gate-run-gates` | `tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/run/gates/findings-contract.spec.ts`<br>`tests/run/gates/node-gate-contracts.spec.ts`<br>`tests/run/gates/node-gate-leads.spec.ts`<br>`tests/run/gates/node-gate-session.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts` |
| gates | `checks/lib/gates/plan-gate` | `tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/template-contract.spec.ts`<br>`tests/run/gates/node-gate-contracts.spec.ts`<br>`tests/run/gates/plan-gate.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts` |
| gates | `checks/lib/gates/protocol-audit-core` | `tests/pack/contract/eight-tool-lifecycle.spec.ts`<br>`tests/pack/contract/research-tools.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/gates/prevention-negative-corpus.spec.ts`<br>`tests/run/gates/protocol-core.spec.ts` |
| gates | `checks/lib/gates/protocol-core` | `tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/content-coverage.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/eight-tool-lifecycle.spec.ts`<br>`tests/pack/contract/method-presets-contract.spec.ts`<br>`tests/pack/defaults/research-defaults.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts`<br>`tests/run/gates/protocol-core.spec.ts`<br>`tests/run/gates/topics-parsing.spec.ts` |
| gates | `checks/lib/gates/provenance` | `tests/pack/contract/evidence-tool.spec.ts`<br>`tests/run/gates/provenance.spec.ts` |
| gates | `checks/lib/gates/review-contract` | `tests/run/gates/review-contract.spec.ts` |
| gates | `checks/lib/gates/run-accept-args` | `tests/run/gates/node-gate-delivery.spec.ts` |
| gates | `checks/lib/gates/run-gate-cli` | — |
| gates | `checks/lib/gates/run-source-node` | `tests/run/gates/run-context-node.spec.ts` |
| gates | `checks/lib/gates/schema-scan-core` | `tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/contracts/run-bundle-charter.spec.ts`<br>`tests/run/gates/node-gate-contracts.spec.ts`<br>`tests/run/gates/run-receipt.spec.ts`<br>`tests/run/gates/schema-scan.spec.ts` |
| gates | `checks/lib/gates/silent-zone-core` | `tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/gates/silent-zone-core.spec.ts` |
| gates | `checks/lib/gates/strategy-core` | `tests/run/gates/strategy-core.spec.ts` |
| gates | `checks/lib/gates/verdict-audit-core` | `tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/cross-surface-matrices.spec.ts`<br>`tests/pack/contract/research-tools.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/gates/prevention-negative-corpus.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts`<br>`tests/run/gates/verdict-audit-fixture.spec.ts`<br>`tests/run/gates/verdict-audit.spec.ts` |
| harness | `checks/lib/harness/baseline-preflight` | `tests/checks/harness/baseline-preflight.test.ts` |
| harness | `checks/lib/harness/browser-cache` | `tests/run/harness/browser-cache.spec.ts` |
| harness | `checks/lib/harness/browser-tripwire` | `tests/run/harness/browser-tripwire.spec.ts` |
| harness | `checks/lib/harness/change-scope-route` | `tests/checks/harness/change-scope-route.test.ts` |
| harness | `checks/lib/harness/clean-room` | — |
| harness | `checks/lib/harness/clean-room-policy` | `tests/checks/harness/clean-room-policy.test.ts` |
| harness | `checks/lib/harness/cockpit-smoke-predicates` | `tests/checks/harness/role-picker.test.ts`<br>`tests/checks/harness/settings-leak.test.ts`<br>`tests/run/harness/client-load-select.spec.ts` |
| harness | `checks/lib/harness/e2e-sandbox` | `tests/checks/harness/e2e-sandbox.test.ts` |
| harness | `checks/lib/harness/gates-cases` | `tests/checks/harness/verify-gates.test.ts`<br>`tests/checks/shared/doc-surface-shapes.test.ts` |
| harness | `checks/lib/harness/gates-cli` | `tests/run/harness/gates-cli.spec.ts` |
| harness | `checks/lib/harness/host-health` | `tests/run/harness/host-health.spec.ts` |
| harness | `checks/lib/harness/json-parse-ratchet` | `tests/checks/harness/change-scope-route.test.ts`<br>`tests/checks/harness/no-raw-json-parse.test.ts` |
| harness | `checks/lib/harness/json-ratchet-index` | — |
| harness | `checks/lib/harness/playwright` | `tests/run/harness/browser-cache.spec.ts` |
| harness | `checks/lib/harness/port-reclaim` | — |
| harness | `checks/lib/harness/port-reclaim-policy` | `tests/checks/harness/probe-port-policy.test.ts`<br>`tests/run/harness/port-reclaim.spec.ts` |
| harness | `checks/lib/harness/process-group` | `tests/run/harness/replay-lifecycle.spec.ts`<br>`tests/run/harness/run-lock.spec.ts` |
| harness | `checks/lib/harness/process-tree` | — |
| harness | `checks/lib/harness/replay-lifecycle` | `tests/run/harness/replay-lifecycle.spec.ts` |
| harness | `checks/lib/harness/replay-network-offline` | — |
| harness | `checks/lib/harness/replay-network-offline-policy` | `tests/run/harness/replay-network-offline.spec.ts` |
| harness | `checks/lib/harness/replay-scene` | `tests/run/harness/replay-fixtures.spec.ts`<br>`tests/run/harness/replay-pins.spec.ts`<br>`tests/run/harness/replay-project.spec.ts`<br>`tests/run/harness/replay-request.spec.ts`<br>`tests/run/harness/replay-scene.spec.ts` |
| harness | `checks/lib/harness/replay-workspace` | `tests/run/harness/replay-workspace.spec.ts` |
| harness | `checks/lib/harness/run-accept-fixture` | `tests/run/harness/run-accept-fixture.spec.ts` |
| harness | `checks/lib/harness/run-lock` | `tests/run/harness/run-lock.spec.ts` |
| harness | `checks/lib/harness/scripted-messages-mock` | — |
| harness | `checks/lib/harness/session-lock-probe` | — |
| harness | `checks/lib/harness/smoke-checks` | — |
| harness | `checks/lib/harness/snapshot-mode` | `tests/checks/harness/snapshot-readonly.test.ts` |
| harness | `checks/lib/harness/vendor-artifacts` | `tests/run/harness/vendor-artifacts.spec.ts` |
| harness | `checks/lib/harness/viewport-geometry` | `tests/run/harness/viewport-geometry.spec.ts` |
| harness | `checks/lib/harness/write-boundary` | `tests/checks/harness/write-boundary.test.ts` |
| probes | `checks/lib/probes/collateral-check` | `tests/run/probes/eval-stats.spec.ts` |
| probes | `checks/lib/probes/direct-authorization-boundary` | `tests/run/probes/entry-chain-probe.spec.ts` |
| probes | `checks/lib/probes/eval-ai-core` | `tests/run/probes/eval-ai.spec.ts` |
| probes | `checks/lib/probes/eval-ai-multiround` | `tests/run/probes/eval-ai.spec.ts` |
| probes | `checks/lib/probes/eval-ai-overlays` | `tests/run/probes/eval-ai.spec.ts` |
| probes | `checks/lib/probes/eval-stats` | `tests/run/probes/agent-eval.spec.ts`<br>`tests/run/probes/eval-stats.spec.ts` |
| probes | `checks/lib/probes/harvest-eval-core` | `tests/run/probes/eval-ai.spec.ts` |
| probes | `checks/lib/probes/judge-calibration` | `tests/run/probes/judge-calibration.spec.ts`<br>`tests/vendor/bundle-composition.vendor.spec.ts` |
| probes | `checks/lib/probes/llm-stream-tee-core` | `tests/run/probes/llm-stream-tee-core.spec.ts` |
| probes | `checks/lib/probes/probe-contracts` | `tests/run/probes/eval-stats.spec.ts` |
| probes | `checks/lib/probes/probe-runs` | `tests/run/probes/eval-stats.spec.ts` |
| probes | `checks/lib/probes/probe-send-target` | `tests/run/probes/probe-send-target.spec.ts` |
| probes | `checks/lib/probes/producer-fidelity` | `tests/run/probes/producer-fidelity.spec.ts` |
| probes | `checks/lib/probes/transcript-audit` | `tests/run/probes/transcript-audit.spec.ts` |
| repo | `checks/lib/repo/client-domain-graph` | `tests/checks/repo/client-domain-graph.test.ts` |
| repo | `checks/lib/repo/client-vocab` | `tests/checks/repo/client-vocab.test.ts` |
| repo | `checks/lib/repo/content-budget` | `tests/pack/contract/content-disclosure.spec.ts` |
| repo | `checks/lib/repo/content-integrity` | `tests/checks/repo/content-integrity.test.ts` |
| repo | `checks/lib/repo/dist-manual-body` | `tests/checks/repo/dist-manual-freshness.test.ts`<br>`tests/checks/repo/gate-core-four-state.test.ts` |
| repo | `checks/lib/repo/doc-prose-paths` | `tests/checks/repo/doc-prose-paths.test.ts` |
| repo | `checks/lib/repo/doc-surface` | `tests/checks/shared/doc-surface-shapes.test.ts` |
| repo | `checks/lib/repo/docs-reference` | `tests/checks/repo/docs-reference.test.ts` |
| repo | `checks/lib/repo/git-env` | — |
| repo | `checks/lib/repo/language-discipline` | `tests/checks/repo/language-discipline.test.ts` |
| repo | `checks/lib/repo/module-entrypoint-graph` | `tests/checks/repo/module-entrypoint-graph.test.ts` |
| repo | `checks/lib/repo/no-unknown-casts` | `tests/checks/repo/no-unknown-casts.test.ts` |
| repo | `checks/lib/repo/note-paths` | `tests/checks/repo/note-paths.test.ts` |
| repo | `checks/lib/repo/note-scan` | `tests/checks/shared/note-scan.test.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts` |
| repo | `checks/lib/repo/note-tree` | `tests/checks/repo/note-tree.test.ts` |
| repo | `checks/lib/repo/pack-deps` | `tests/checks/repo/pack-deps.test.ts`<br>`tests/pack/contract/package-contract.spec.ts` |
| repo | `checks/lib/repo/pack-surface` | `tests/checks/repo/gate-core-four-state.test.ts` |
| repo | `checks/lib/repo/publish-manifest` | `tests/checks/repo/publish-manifest.test.ts`<br>`tests/vendor/bundle-composition.vendor.spec.ts` |
| repo | `checks/lib/repo/redirect-ledger` | `tests/checks/repo/redirect-ledger.test.ts` |
| repo | `checks/lib/repo/release-anchor` | `tests/checks/repo/release-anchor.test.ts` |
| repo | `checks/lib/repo/root-layout` | `tests/checks/repo/gate-core-four-state.test.ts`<br>`tests/checks/repo/root-layout.test.ts` |
| repo | `checks/lib/repo/shipped-surface` | `tests/checks/repo/shipped-surface.test.ts`<br>`tests/checks/shared/runtime-layout.test.ts`<br>`tests/pack/contract/package-contract.spec.ts` |
| repo | `checks/lib/repo/type-escape-ledger` | `tests/checks/repo/semantic-guardrails.test.ts`<br>`tests/checks/repo/type-escape-ledger.test.ts` |
| repo | `checks/lib/repo/wide-suppress` | `tests/checks/repo/wide-suppress.test.ts` |
| shared | `checks/lib/shared/agent-preset` | `tests/run/shared/run-state.spec.ts` |
| shared | `checks/lib/shared/artifact-freshness` | `tests/checks/shared/artifact-freshness.test.ts` |
| shared | `checks/lib/shared/boot-port` | `tests/run/harness/port-reclaim.spec.ts` |
| shared | `checks/lib/shared/cdp-driver` | — |
| shared | `checks/lib/shared/cli-entry` | `tests/checks/shared/cli-entry.test.ts`<br>`tests/run/gates/gate-cli-args.spec.ts` |
| shared | `checks/lib/shared/cli-exit` | `tests/checks/shared/cli-exit-contract.test.ts` |
| shared | `checks/lib/shared/env` | `tests/run/channel/env-credentials.spec.ts`<br>`tests/run/shared/sandbox-capability.spec.ts` |
| shared | `checks/lib/shared/final-version` | `tests/run/gates/final-version.spec.ts` |
| shared | `checks/lib/shared/frontmatter` | `tests/contracts/skill-parser-contract.spec.ts`<br>`tests/run/gates/protocol-core.spec.ts`<br>`tests/run/probes/producer-fidelity.spec.ts`<br>`tests/run/shared/frontmatter.spec.ts` |
| shared | `checks/lib/shared/hitl-provenance` | `tests/run/channel/ask-drive.spec.ts`<br>`tests/run/channel/hitl-provenance.spec.ts`<br>`tests/run/gates/node-gate-witness.spec.ts` |
| shared | `checks/lib/shared/local-date` | `tests/checks/shared/local-date-usage.test.ts`<br>`tests/run/gates/schema-scan.spec.ts`<br>`tests/run/shared/local-date.spec.ts` |
| shared | `checks/lib/shared/node-gate-contracts` | `tests/contracts/verdict-conformance.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/run/channel/ask-drive.spec.ts`<br>`tests/run/gates/node-gate-contracts.spec.ts`<br>`tests/run/gates/node-gate-delivery.spec.ts`<br>`tests/run/gates/readiness-declaration.spec.ts`<br>`tests/run/gates/review-readiness.spec.ts` |
| shared | `checks/lib/shared/node-gate-session-gates` | `tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/run/channel/ask-drive.spec.ts`<br>`tests/run/gates/node-gate-delivery.spec.ts`<br>`tests/run/gates/node-gate-session.spec.ts`<br>`tests/run/gates/node-gate-witness.spec.ts`<br>`tests/run/gates/run-receipt.spec.ts`<br>`tests/run/gates/silent-zone-core.spec.ts` |
| shared | `checks/lib/shared/overlay-freshness` | `tests/checks/shared/overlay-freshness.test.ts` |
| shared | `checks/lib/shared/path-hygiene` | `tests/run/gates/path-hygiene.spec.ts` |
| shared | `checks/lib/shared/plan-card` | `tests/run/gates/plan-card.spec.ts` |
| shared | `checks/lib/shared/port` | `tests/run/shared/port.spec.ts` |
| shared | `checks/lib/shared/probe-index` | `tests/checks/shared/smoke-contract.test.ts`<br>`tests/run/probes/probe-index.spec.ts` |
| shared | `checks/lib/shared/probe-status-tab` | `tests/run/probes/probe-status-tab.spec.ts` |
| shared | `checks/lib/shared/profile-health` | `tests/run/channel/profile-health.spec.ts` |
| shared | `checks/lib/shared/replay-pins` | `tests/run/harness/replay-fixtures.spec.ts`<br>`tests/run/harness/replay-pins.spec.ts`<br>`tests/run/harness/replay-request.spec.ts` |
| shared | `checks/lib/shared/replay-project` | `tests/run/harness/replay-project.spec.ts`<br>`tests/run/harness/replay-request.spec.ts` |
| shared | `checks/lib/shared/replay-request` | `tests/run/harness/replay-request.spec.ts` |
| shared | `checks/lib/shared/roles` | `tests/cockpit/lib/run/artifact-codec.spec.ts`<br>`tests/pack/contract/content-disclosure.spec.ts`<br>`tests/pack/contract/core-decoupling.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/cross-surface-matrices.spec.ts`<br>`tests/pack/contract/evidence-tool.spec.ts`<br>`tests/pack/contract/role-consumer-matrix.spec.ts`<br>`tests/pack/contract/run-anchor.spec.ts`<br>`tests/pack/contract/subagent-team-orchestration.spec.ts`<br>`tests/pack/defaults/defaults-effect.spec.ts`<br>`tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.ts`<br>`tests/pack/guards/guards-access-and-paths.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts`<br>`tests/pack/scripts/presets.spec.ts`<br>`tests/run/gates/strategy-core.spec.ts`<br>`tests/run/gates/verdict-audit.spec.ts`<br>`tests/run/harness/replay-fixtures.spec.ts`<br>`tests/run/harness/replay-pins.spec.ts`<br>`tests/run/harness/replay-project.spec.ts`<br>`tests/run/harness/replay-scene.spec.ts` |
| shared | `checks/lib/shared/run-receipt` | `tests/contracts/run-bundle-charter.spec.ts`<br>`tests/run/gates/prevention-negative-corpus.spec.ts`<br>`tests/run/gates/run-receipt.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts` |
| shared | `checks/lib/shared/run-state` | `tests/run/harness/crash-recovery-replay.spec.ts`<br>`tests/run/shared/run-state.spec.ts` |
| shared | `checks/lib/shared/safe-write` | `tests/checks/shared/safe-write.test.ts` |
| shared | `checks/lib/shared/secret-scan` | `tests/run/shared/secret-scan.spec.ts` |
| shared | `checks/lib/shared/session-log` | `tests/run/gates/verdict-audit-fixture.spec.ts`<br>`tests/run/shared/run-state.spec.ts`<br>`tests/run/shared/session-log.spec.ts` |
| shared | `checks/lib/shared/skill-golden` | `tests/checks/shared/skill-golden.test.ts` |
| shared | `checks/lib/shared/turn-shape` | `tests/run/shared/turn-shape.spec.ts` |
| shared | `checks/lib/shared/unknown-readers` | `tests/checks/shared/unknown-readers.test.ts` |
| shared | `checks/lib/shared/web-banner` | `tests/checks/shared/boot-timer.test.ts`<br>`tests/run/channel/startup-hint.spec.ts` |
| shared | `checks/lib/shared/web-harness` | — |
| shared | `checks/lib/shared/web-ui-nav` | `tests/checks/shared/web-ui-nav-bilingual.test.ts`<br>`tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/run/probes/web-ui-nav.spec.ts` |
| shared | `checks/lib/shared/workspace-root` | `tests/run/shared/workspace-root.spec.ts` |
| test-infra | `checks/lib/test-infra/ci-workflow` | `tests/checks/test-infra/ci-jobs.test.ts`<br>`tests/checks/test-infra/ci-routing.test.ts`<br>`tests/checks/test-infra/ci-workflow-oracle.test.ts`<br>`tests/checks/test-infra/ci-workflow.test.ts`<br>`tests/checks/test-infra/model-workflow.test.ts`<br>`tests/checks/test-infra/smoke-registry.test.ts` |
| test-infra | `checks/lib/test-infra/e2e-sandbox-isolation` | `tests/checks/test-infra/e2e-sandbox-isolation.test.ts` |
| test-infra | `checks/lib/test-infra/keyless-imports` | `tests/checks/shared/boot-timer.test.ts`<br>`tests/checks/test-infra/layering.test.ts`<br>`tests/checks/test-infra/pack-mirror.test.ts`<br>`tests/checks/test-infra/smoke-imports.test.ts`<br>`tests/checks/test-infra/test-index.test.ts`<br>`tests/checks/test-infra/test-lanes.test.ts`<br>`tests/checks/test-infra/test-owner-mirror.test.ts`<br>`tests/checks/test-infra/test-surface.test.ts` |
| test-infra | `checks/lib/test-infra/method-presets` | `tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/lib/method-library/method-index.spec.ts`<br>`tests/cockpit/lib/shared/method-presets.spec.ts`<br>`tests/pack/contract/method-presets-contract.spec.ts` |
| test-infra | `checks/lib/test-infra/mutation-core` | `tests/checks/test-infra/mutation-core.test.ts` |
| test-infra | `checks/lib/test-infra/run-silent-core` | `tests/checks/test-infra/run-silent-core.test.ts` |
| test-infra | `checks/lib/test-infra/selftest-library` | `tests/cockpit/lib/method-library/library-fold.spec.ts` |
| test-infra | `checks/lib/test-infra/smoke-assets` | `tests/checks/test-infra/smoke-assets.test.ts`<br>`tests/checks/test-infra/smoke-cost-budget.test.ts`<br>`tests/checks/test-infra/smoke-oracle-surface.test.ts`<br>`tests/checks/test-infra/smoke-registry.test.ts` |
| test-infra | `checks/lib/test-infra/smoke-lane` | `tests/checks/shared/cli-exit-contract.test.ts`<br>`tests/checks/test-infra/smoke-lane.test.ts` |
| test-infra | `checks/lib/test-infra/test-index` | `tests/checks/test-infra/pack-mirror.test.ts`<br>`tests/checks/test-infra/test-index.test.ts`<br>`tests/checks/test-infra/test-owner-mirror.test.ts`<br>`tests/checks/test-infra/test-surface.test.ts` |
| test-infra | `checks/lib/test-infra/worker-budget` | `tests/checks/test-infra/worker-budget.test.ts` |
| test-infra | `checks/lib/test-infra/workspace-parsers` | `tests/checks/shared/note-scan.test.ts`<br>`tests/checks/test-infra/ci-routing.test.ts`<br>`tests/checks/test-infra/workspace-parsers.test.ts`<br>`tests/cockpit/lib/plan/plan-mdast.spec.ts`<br>`tests/cockpit/lib/run/citation-linkify.spec.ts`<br>`tests/cockpit/lib/shared/markdown-mask-diff.spec.ts`<br>`tests/cockpit/lib/shared/text-fold.spec.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts`<br>`tests/contracts/verdict-conformance.spec.ts`<br>`tests/run/harness/replay-fixtures.spec.ts` |

## pack src/lib（产品面）

| domain | 模块 | 测试 |
|---|---|---|
| events | `events/activity-fold` | `tests/cockpit/shared/i18n.spec.ts`<br>`tests/run/harness/replay-fixtures.spec.ts`<br>`tests/run/shared/activity-fold.spec.ts` |
| events | `events/hitl-fold` | `tests/cockpit/lib/events/research-projection.spec.ts`<br>`tests/cockpit/lib/events/status-feed.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/run/channel/hitl-fold.spec.ts`<br>`tests/run/channel/hitl-signature-contract.spec.ts`<br>`tests/run/gates/node-gate-witness.spec.ts`<br>`tests/vendor/prevention-seam-parity.vendor.spec.ts` |
| events | `events/journal-wire` | `tests/cockpit/lib/events/research-projection.spec.ts`<br>`tests/pack/contract/cognitive-tools.spec.ts`<br>`tests/pack/contract/cross-surface-matrices.spec.ts`<br>`tests/pack/contract/eight-tool-lifecycle.spec.ts`<br>`tests/pack/contract/host-session-titles.spec.ts`<br>`tests/pack/guards/guards-delivery-and-hitl.spec.ts`<br>`tests/run/shared/journal-wire.spec.ts`<br>`tests/vendor/path-parity.vendor.spec.ts` |
| events | `events/member-activity` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/run/shared/member-activity-fold.spec.ts` |
| events | `events/patch-targets` | `tests/run/shared/journal-wire.spec.ts`<br>`tests/vendor/patch-targets-parity.vendor.spec.ts` |
| events | `events/research-projection` | `tests/cockpit/client/research-session-row.spec.ts`<br>`tests/cockpit/lib/events/research-projection.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/lib/workspace/sidebar-partition.spec.ts`<br>`tests/pack/contract/eight-tool-lifecycle.spec.ts`<br>`tests/pack/contract/host-projection-plugin.spec.ts`<br>`tests/pack/contract/run-anchor.spec.ts`<br>`tests/run/harness/crash-recovery-replay.spec.ts` |
| events | `events/research-references` | `tests/cockpit/lib/events/research-references.spec.ts` |
| events | `events/run-anchor` | `tests/pack/contract/run-anchor.spec.ts` |
| events | `events/stream-failure` | `tests/run/shared/stream-failure.spec.ts` |
| events | `events/team-members` | `tests/cockpit/client/research-status/research-tool-card.spec.ts`<br>`tests/cockpit/lib/events/team-members.spec.ts` |
| events | `events/tool-card` | `tests/cockpit/client/research-status/research-tool-card.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/run/harness/replay-fixtures.spec.ts`<br>`tests/run/shared/tool-card.spec.ts` |
| method-library | `method-library/library-fold` | `tests/cockpit/client/builtin-display.spec.ts`<br>`tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-model.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-write.spec.ts`<br>`tests/cockpit/shared/client-pure-logic.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts`<br>`tests/pack/contract/method-library-tool-defaults.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts` |
| method-library | `method-library/method-draft` | `tests/cockpit/client/method-library/method-library-state-machine.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/lib/method-library/method-draft.spec.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts` |
| method-library | `method-library/method-index` | `tests/cockpit/lib/method-library/method-index.spec.ts` |
| method-library | `method-library/method-library-commands` | `tests/cockpit/lib/method-library/method-library-commands.spec.ts`<br>`tests/pack/contract/host-projection-plugin.spec.ts`<br>`tests/pack/contract/host-title-state-machine.spec.ts` |
| method-library | `method-library/method-library-events` | `tests/cockpit/client/method-library/method-library-queue.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-operation-state.spec.ts` |
| method-library | `method-library/method-library-hash` | `tests/cockpit/lib/method-library/method-library-read.spec.ts` |
| method-library | `method-library/method-library-operation` | `tests/cockpit/lib/method-library/method-library-commands.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-write.spec.ts` |
| method-library | `method-library/method-library-operation-state` | `tests/cockpit/client/method-library/method-library-model.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-operation-state.spec.ts` |
| method-library | `method-library/method-library-read` | `tests/cockpit/client/defaults/defaults-store.spec.ts`<br>`tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-queue.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-read.spec.ts` |
| method-library | `method-library/method-library-source` | `tests/cockpit/lib/method-library/method-library-read.spec.ts`<br>`tests/cockpit/lib/method-library/run-source-picker.spec.ts` |
| method-library | `method-library/method-library-write` | `tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/lib/method-library/method-library-write.spec.ts` |
| method-library | `method-library/method-of-question` | `tests/cockpit/lib/method-library/method-of-question.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts` |
| plan | `plan/graph-model` | `tests/cockpit/lib/plan/graph-model.spec.ts`<br>`tests/cockpit/lib/plan/plan-index.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| plan | `plan/plan-core` | `tests/pack/guards/guards-post-execute.spec.ts` |
| plan | `plan/plan-diff` | `tests/cockpit/lib/plan/plan-diff.spec.ts`<br>`tests/cockpit/lib/plan/plan-mdast.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| plan | `plan/plan-graph` | `tests/cockpit/lib/plan/plan-graph.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| plan | `plan/plan-index` | `tests/cockpit/client/research-graph/graph-state.spec.ts`<br>`tests/cockpit/lib/plan/graph-model.spec.ts`<br>`tests/cockpit/lib/plan/plan-diff.spec.ts`<br>`tests/cockpit/lib/plan/plan-index.spec.ts`<br>`tests/cockpit/lib/plan/plan-mdast.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts` |
| plan | `plan/plan-validate` | `tests/pack/guards/guards-post-execute.spec.ts` |
| review | `review/internal/hitl-decisions` | — |
| review | `review/internal/legacy-prose-verdict` | — |
| review | `review/internal/readiness-declaration` | — |
| review | `review/review-readiness` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-status/status-scan.spec.ts`<br>`tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/lib/workspace/runs-catalog.spec.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts`<br>`tests/contracts/verdict-conformance.spec.ts`<br>`tests/pack/contract/host-tool-pipeline.spec.ts`<br>`tests/run/gates/prevention-negative-corpus.spec.ts`<br>`tests/run/gates/protocol-core.spec.ts`<br>`tests/run/gates/readiness-declaration.spec.ts`<br>`tests/run/gates/review-readiness-property.spec.ts`<br>`tests/run/gates/review-readiness.spec.ts`<br>`tests/run/gates/run-context.spec.ts`<br>`tests/run/gates/schema-scan.spec.ts`<br>`tests/run/gates/text-encoding-equivalence.spec.ts`<br>`tests/run/harness/run-accept-fixture.spec.ts`<br>`tests/run/probes/agent-eval.spec.ts`<br>`tests/run/probes/eval-ai.spec.ts`<br>`tests/run/probes/eval-stats.spec.ts` |
| run | `run/artifact-codec` | `tests/cockpit/lib/run/artifact-codec.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/index-commit-tools.spec.ts` |
| run | `run/brief-fold` | `tests/cockpit/lib/run/brief-fold.spec.ts`<br>`tests/cockpit/lib/run/run-property.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| run | `run/brief-schema` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/run/brief-deck.spec.ts`<br>`tests/pack/contract/core-decoupling.spec.ts`<br>`tests/pack/contract/research-brief-contract.spec.ts` |
| run | `run/bundle` | `tests/cockpit/client/cockpit-truth-matrix.spec.ts`<br>`tests/cockpit/client/final-availability-store.spec.ts`<br>`tests/cockpit/client/research-evidence/research-evidence.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/run-source-browser.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/lib/run/artifact-content.spec.ts`<br>`tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/run/brief-deck.spec.ts`<br>`tests/cockpit/lib/run/claims-verdicts.spec.ts`<br>`tests/cockpit/lib/run/final-availability.spec.ts`<br>`tests/cockpit/lib/run/run-property.spec.ts`<br>`tests/cockpit/lib/workspace/runs-catalog.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts`<br>`tests/contracts/present-version-conformance.spec.ts`<br>`tests/pack/contract/core-decoupling.spec.ts`<br>`tests/pack/contract/eight-tool-lifecycle.spec.ts`<br>`tests/pack/guards/guards-delivery-and-hitl.spec.ts`<br>`tests/run/gates/final-target.spec.ts`<br>`tests/run/gates/prevention-negative-corpus.spec.ts`<br>`tests/run/gates/prevention-parsegap-parity.spec.ts`<br>`tests/run/gates/run-context-node.spec.ts`<br>`tests/run/gates/run-context.spec.ts`<br>`tests/run/gates/run-receipt.spec.ts`<br>`tests/run/shared/run-fold.spec.ts` |
| run | `run/citation-linkify` | `tests/cockpit/lib/run/citation-linkify.spec.ts` |
| run | `run/claims-verdicts` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/run/claims-verdicts.spec.ts`<br>`tests/cockpit/lib/run/evidence-preview.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts` |
| run | `run/client-run` | `tests/cockpit/client/research-status/protocol-radar.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/lib/run/final-availability.spec.ts`<br>`tests/cockpit/lib/run/run-property.spec.ts`<br>`tests/cockpit/lib/run/run-version.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/contracts/present-version-conformance.spec.ts`<br>`tests/run/gates/binding-trust.spec.ts`<br>`tests/run/gates/bundle-bind.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/gates/final-version.spec.ts`<br>`tests/run/shared/run-fold.spec.ts` |
| run | `run/deck-html` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/brief-deck.spec.ts` |
| run | `run/evidence-card` | `tests/cockpit/client/research-evidence/research-evidence.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/evidence-card.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/run/gates/final-target.spec.ts` |
| run | `run/evidence-matrix` | `tests/cockpit/client/research-status/radar-interactive.spec.ts`<br>`tests/cockpit/lib/run/evidence-matrix.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/contract/evidence-tool.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts`<br>`tests/run/probes/producer-fidelity.spec.ts` |
| run | `run/evidence-preview` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/evidence-preview.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts` |
| run | `run/findings-schema` | `tests/run/gates/findings-contract.spec.ts` |
| run | `run/health` | `tests/cockpit/lib/run/health.spec.ts` |
| run | `run/internal/artifact-content` | — |
| run | `run/internal/artifact-read` | — |
| run | `run/internal/binding-trust` | — |
| run | `run/internal/bundle-bind` | — |
| run | `run/internal/final-availability` | — |
| run | `run/internal/final-target` | — |
| run | `run/internal/run-context` | — |
| run | `run/internal/run-fold` | — |
| run | `run/internal/run-version` | — |
| run | `run/leads-schema` | `tests/run/gates/node-gate-leads.spec.ts` |
| run | `run/protocol-fold` | `tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/run/protocol-fold.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts`<br>`tests/run/gates/bundle-scale-cross-check.spec.ts` |
| run | `run/protocol-schema` | `tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts` |
| run | `run/readable-schema` | `tests/pack/guards/guards-post-execute.spec.ts`<br>`tests/run/probes/eval-ai.spec.ts` |
| run | `run/rerun-triage` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/lib/run/rerun-triage.spec.ts`<br>`tests/cockpit/lib/run/showcase-fixture.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/contracts/rerun-triage-contract.spec.ts` |
| run | `run/topics-schema` | `tests/pack/contract/cross-surface-conformance.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts` |
| run | `run/verdicts-schema` | `tests/pack/contract/index-commit-tools.spec.ts`<br>`tests/pack/guards/guards-delivery-and-hitl.spec.ts`<br>`tests/pack/guards/guards-post-execute.spec.ts` |
| shared | `shared/config-tables` | `tests/cockpit/client/builtin-display.spec.ts`<br>`tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/lib/method-library/library-fold.spec.ts` |
| shared | `shared/credentials-parse` | `tests/pack/scripts/credentials-status.spec.ts` |
| shared | `shared/error-detail` | `tests/cockpit/lib/shared/error-detail.spec.ts` |
| shared | `shared/i18n` | `tests/cockpit/client/builtin-display.spec.ts`<br>`tests/cockpit/client/coach-sessions.spec.ts`<br>`tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/research-evidence/research-evidence.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-graph/graph-notices.spec.ts`<br>`tests/cockpit/client/research-status/protocol-radar.spec.ts`<br>`tests/cockpit/client/research-status/radar-interactive.spec.ts`<br>`tests/cockpit/client/research-status/research-tool-card.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-status/status-scan.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/client/start-card.spec.ts`<br>`tests/cockpit/client/v60-inbox-contracts.spec.ts`<br>`tests/cockpit/lib/events/research-references.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/contracts/rerun-triage-contract.spec.ts` |
| shared | `shared/json-strict` | `tests/pack/contract/core-decoupling.spec.ts`<br>`tests/pack/guards/guards-delivery-and-hitl.spec.ts` |
| shared | `shared/markdown-mask` | `tests/cockpit/lib/shared/markdown-mask-diff.spec.ts`<br>`tests/contracts/markdown-mask-conformance.spec.ts`<br>`tests/contracts/skill-parser-contract.spec.ts` |
| shared | `shared/pack-manifest` | — |
| shared | `shared/text-fold` | `tests/cockpit/lib/run/artifact-content.spec.ts`<br>`tests/cockpit/lib/run/artifact-read.spec.ts`<br>`tests/cockpit/lib/shared/text-fold.spec.ts` |
| shared | `shared/uuid` | `tests/cockpit/lib/shared/uuid.spec.ts` |
| shared | `shared/version-range` | `mcp/tests/unit/cli-entry.spec.ts`<br>`tests/pack/scripts/presets.spec.ts`<br>`tests/pack/scripts/version-range.spec.ts` |
| workspace | `workspace/research-defaults` | `tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/lib/events/research-references.spec.ts`<br>`tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/lib/workspace/research-defaults-property.spec.ts`<br>`tests/cockpit/shared/client-pure-logic.spec.ts`<br>`tests/cockpit/shared/defaults-ui.spec.ts`<br>`tests/pack/defaults/defaults-command.spec.ts`<br>`tests/pack/defaults/defaults-effect.spec.ts`<br>`tests/pack/defaults/research-defaults.spec.ts` |
| workspace | `workspace/runs-catalog` | `tests/cockpit/lib/workspace/runs-catalog.spec.ts` |
| workspace | `workspace/sidebar-partition` | `tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-browser.spec.ts`<br>`tests/cockpit/lib/workspace/sidebar-partition.spec.ts` |
| workspace | `workspace/start-card` | `tests/cockpit/lib/workspace/start-card.spec.ts` |
| workspace | `workspace/workspace-title` | `tests/cockpit/lib/workspace/workspace-title.spec.ts` |

## pack src/client（观察面）

| 区 | 文件 | 测试 |
|---|---|---|
| (root) | `apply` | `tests/cockpit/client/browser-plugin.spec.ts` |
| contract | `contract/BrandMark` | `tests/cockpit/client/method-library/locales.spec.ts` |
| contract | `contract/builtin-display` | `tests/cockpit/client/builtin-display.spec.ts`<br>`tests/cockpit/client/research-status/protocol-radar.spec.ts` |
| contract | `contract/coach-sessions` | `tests/cockpit/client/coach-sessions.spec.ts` |
| contract | `contract/cross-panel-state` | `tests/cockpit/client/cross-panel-state-machine.spec.ts` |
| contract | `contract/css-modules.d` | — |
| contract | `contract/defaults-contract` | `tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts`<br>`tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| contract | `contract/delivery-watch` | `tests/cockpit/client/delivery-watch.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/run/gates/final-target.spec.ts` |
| contract | `contract/directory-browse` | `tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/start-card.spec.ts` |
| contract | `contract/dsh-seam` | `tests/cockpit/client/cross-panel-state-machine.spec.ts` |
| contract | `contract/final-availability-store` | `tests/cockpit/client/final-availability-store.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts` |
| contract | `contract/final-tab-dedupe` | `tests/cockpit/client/research-tabs.spec.ts` |
| contract | `contract/hub-types` | `tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts` |
| contract | `contract/keys` | `tests/cockpit/client/assembled-client-boot.spec.ts`<br>`tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/cross-panel-state-machine.spec.ts`<br>`tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/preset-surface.spec.ts`<br>`tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/session-stream-store.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-browser.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts`<br>`tests/cockpit/client/watch-method-mutations-pbt.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts`<br>`tests/pack/contract/cross-surface-matrices.spec.ts`<br>`tests/vendor/slot-parity.vendor.spec.ts` |
| contract | `contract/lead-prompt` | `tests/cockpit/shared/client-pure-logic.spec.ts` |
| contract | `contract/prefill` | `tests/cockpit/client/research-final/prefill.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| contract | `contract/rightbar-nav` | `tests/cockpit/client/assembled-client-boot.spec.ts`<br>`tests/cockpit/client/cross-panel-state-machine.spec.ts`<br>`tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/product-startup.spec.ts`<br>`tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| contract | `contract/run-bundle-scan` | — |
| contract | `contract/run-session-store` | — |
| contract | `contract/run-source-browser` | `tests/cockpit/client/remote-stream-cockpit.spec.ts`<br>`tests/cockpit/client/run-source-browser.spec.ts` |
| contract | `contract/session-follow` | `tests/cockpit/client/delivery-watch.spec.ts`<br>`tests/cockpit/client/remote-stream-cockpit.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/client/session-follow-pbt.spec.ts`<br>`tests/cockpit/client/session-follow.spec.ts`<br>`tests/cockpit/client/session-stream-store-pbt.spec.ts`<br>`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`<br>`tests/cockpit/client/session-stream-store.spec.ts` |
| contract | `contract/session-observation` | `tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts` |
| contract | `contract/session-start-ownership` | `tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/product-startup.spec.ts` |
| contract | `contract/session-stream-store` | `tests/cockpit/client/session-stream-store-pbt.spec.ts`<br>`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`<br>`tests/cockpit/client/session-stream-store.spec.ts` |
| contract | `contract/startup` | `tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/product-startup.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/workspace-boot.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| contract | `contract/status-types` | `tests/cockpit/client/defaults/defaults-store.spec.ts`<br>`tests/cockpit/client/delivery-watch.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/session-follow-pbt.spec.ts`<br>`tests/cockpit/client/session-follow.spec.ts`<br>`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`<br>`tests/cockpit/client/session-stream-store.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| contract | `contract/styles` | `tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/method-library/coach-panel.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/vendor/bundle-composition.vendor.spec.ts` |
| contract | `contract/useContainerWidth` | — |
| contract | `contract/workspace-boot` | `tests/cockpit/client/product-startup.spec.ts`<br>`tests/cockpit/client/start-card.spec.ts`<br>`tests/cockpit/client/workspace-boot.spec.ts` |
| contract | `contract/workspace-files` | `tests/cockpit/client/workspace-files.spec.ts` |
| defaults | `defaults/DefaultsButton` | `tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts`<br>`tests/cockpit/shared/defaults-ui.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| defaults | `defaults/DefaultsModal` | `tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts` |
| defaults | `defaults/DefaultsPanel` | `tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/shared/defaults-ui.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| defaults | `defaults/labels` | `tests/cockpit/shared/client-pure-logic.spec.ts` |
| defaults | `defaults/SelectMenu` | — |
| defaults | `defaults/store` | `tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts`<br>`tests/cockpit/client/defaults/defaults-store.spec.ts`<br>`tests/cockpit/shared/defaults-ui.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| defaults | `defaults/watch-method-mutations` | `tests/cockpit/client/defaults/defaults-store.spec.ts`<br>`tests/cockpit/client/watch-method-mutations-pbt.spec.ts` |
| (root) | `index` | `tests/cockpit/client/assembled-client-boot.spec.ts`<br>`tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/preset-surface.spec.ts`<br>`tests/cockpit/client/research-session-row.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts`<br>`tests/pack/contract/export-shape.spec.ts` |
| (root) | `locales` | `tests/cockpit/client/builtin-display.spec.ts`<br>`tests/cockpit/client/coach-sessions.spec.ts`<br>`tests/cockpit/client/cockpit-truth-matrix.spec.ts`<br>`tests/cockpit/client/cross-panel-state-machine.spec.ts`<br>`tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts`<br>`tests/cockpit/client/design-system-contracts.spec.ts`<br>`tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/locales/client-locale.spec.ts`<br>`tests/cockpit/client/method-library/coach-panel.spec.ts`<br>`tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/method-library/method-library-queue.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts`<br>`tests/cockpit/client/method-library/method-library-tool-card.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/client/preset-surface.spec.ts`<br>`tests/cockpit/client/remote-stream-cockpit.spec.ts`<br>`tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/research-evidence/research-evidence.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-final/prefill.spec.ts`<br>`tests/cockpit/client/research-graph/dag-map.spec.ts`<br>`tests/cockpit/client/research-graph/graph-notices.spec.ts`<br>`tests/cockpit/client/research-graph/state-note.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/client/research-session-row.spec.ts`<br>`tests/cockpit/client/research-status/protocol-radar.spec.ts`<br>`tests/cockpit/client/research-status/radar-interactive.spec.ts`<br>`tests/cockpit/client/research-status/research-tool-card.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/research-turn.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-browser.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts`<br>`tests/cockpit/client/start-card.spec.ts`<br>`tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/client/v60-inbox-contracts.spec.ts`<br>`tests/cockpit/lib/events/status-feed.spec.ts`<br>`tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/lib/method-library/run-source-picker.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts`<br>`tests/contracts/rerun-triage-contract.spec.ts` |
| locales | `locales/en` | — |
| locales | `locales/en-cockpit` | `tests/cockpit/client/locales/client-locale.spec.ts` |
| locales | `locales/en-fold` | — |
| locales | `locales/en-v55` | `tests/cockpit/client/locales/client-locale.spec.ts` |
| locales | `locales/preset-fallback` | `tests/cockpit/client/locales/client-locale.spec.ts` |
| locales | `locales/zh` | `tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/cockpit/shared/defaults-ui.spec.ts` |
| locales | `locales/zh-cockpit` | `tests/cockpit/client/locales/client-locale.spec.ts` |
| locales | `locales/zh-fold` | `tests/cockpit/lib/method-library/library-fold.spec.ts`<br>`tests/contracts/rerun-triage-contract.spec.ts` |
| locales | `locales/zh-v55` | `tests/cockpit/client/locales/client-locale.spec.ts` |
| method-library | `method-library/coach` | `tests/cockpit/client/method-library/coach-panel.spec.ts`<br>`tests/cockpit/client/method-library/method-library-queue.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| method-library | `method-library/coach-prompts` | `tests/cockpit/shared/client-pure-logic.spec.ts` |
| method-library | `method-library/ColumnHandle` | — |
| method-library | `method-library/method-library-reducer` | `tests/cockpit/client/method-library/method-library-reducer.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts` |
| method-library | `method-library/MethodLibraryToolCard` | `tests/cockpit/client/method-library/method-library-tool-card.spec.ts` |
| method-library | `method-library/MethodLibraryView` | `tests/cockpit/client/method-library/method-library-queue.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts` |
| method-library | `method-library/model` | `tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-model.spec.ts`<br>`tests/cockpit/client/method-library/method-library-reducer.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts` |
| method-library | `method-library/operation-prompts` | `tests/cockpit/shared/client-pure-logic.spec.ts` |
| method-library | `method-library/styles` | `tests/cockpit/client/method-library/method-library-selection.spec.ts` |
| method-library | `method-library/useDraftState` | `tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts` |
| method-library | `method-library/useLibraryData` | `tests/cockpit/client/method-library/method-library-hooks.spec.ts` |
| method-library | `method-library/useOperationQueue` | `tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-state-machine.spec.ts` |
| method-library | `method-library/useRunSourcePicker` | `tests/cockpit/lib/method-library/run-source-picker.spec.ts` |
| method-library | `method-library/views` | `tests/cockpit/client/method-library/locales.spec.ts`<br>`tests/cockpit/client/method-library/method-library-hooks.spec.ts`<br>`tests/cockpit/client/method-library/method-library-reducer.spec.ts`<br>`tests/cockpit/client/method-library/method-library-selection.spec.ts`<br>`tests/cockpit/client/method-library/method-library-views.spec.ts`<br>`tests/cockpit/shared/client-pure-logic.spec.ts` |
| research-evidence | `research-evidence/ResearchEvidenceTab` | `tests/cockpit/client/research-evidence/research-evidence.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-final | `research-final/brief-status` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts` |
| research-final | `research-final/BriefView` | `tests/cockpit/client/research-final/final-studio-views.spec.ts` |
| research-final | `research-final/CitationHoverLayer` | `tests/cockpit/client/research-final/final-studio-views.spec.ts` |
| research-final | `research-final/ClaimsAuditView` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-final | `research-final/final-bundle-state` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts` |
| research-final | `research-final/FinalFollowupFooter` | `tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/research-final/prefill.spec.ts` |
| research-final | `research-final/FinalStatusBanners` | — |
| research-final | `research-final/FinalToc` | `tests/cockpit/client/research-final/final-studio-views.spec.ts` |
| research-final | `research-final/FinalToolbar` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-final | `research-final/html-views` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/run/gates/prevention-parsegap-parity.spec.ts` |
| research-final | `research-final/panel-state` | `tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| research-final | `research-final/ResearchFinalTab` | `tests/cockpit/client/cockpit-truth-matrix.spec.ts`<br>`tests/cockpit/client/research-final/final-lifecycle.spec.ts`<br>`tests/cockpit/client/research-final/final-studio-views.spec.ts`<br>`tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-final | `research-final/StudioInspectorPane` | — |
| research-final | `research-final/useEvidencePreview` | `tests/cockpit/client/research-final/final-studio-views.spec.ts` |
| research-final | `research-final/useFinalBundleLoader` | `tests/cockpit/client/research-final/final-lifecycle.spec.ts` |
| research-graph | `research-graph/DagMap` | `tests/cockpit/client/research-graph/dag-map.spec.ts` |
| research-graph | `research-graph/format` | `tests/cockpit/shared/client-pure-logic.spec.ts` |
| research-graph | `research-graph/graph-state` | `tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-graph/graph-state.spec.ts`<br>`tests/cockpit/client/research-graph/state-note.spec.ts` |
| research-graph | `research-graph/GraphNotices` | `tests/cockpit/client/research-graph/graph-notices.spec.ts` |
| research-graph | `research-graph/GraphVersionRail` | — |
| research-graph | `research-graph/NodeCard` | `tests/cockpit/client/research-graph/graph-notices.spec.ts` |
| research-graph | `research-graph/ResearchGraphTab` | `tests/cockpit/client/cockpit-truth-matrix.spec.ts`<br>`tests/cockpit/client/remote-stream-cockpit.spec.ts`<br>`tests/cockpit/client/research-graph/dag-map.spec.ts`<br>`tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-graph | `research-graph/state-note` | `tests/cockpit/client/research-graph/state-note.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts` |
| research-graph | `research-graph/styles` | — |
| research-graph | `research-graph/types` | `tests/cockpit/client/research-graph/dag-map.spec.ts`<br>`tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts` |
| research-graph | `research-graph/useGraphFeed` | `tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts` |
| research-graph | `research-graph/WorkerChips` | — |
| research-hub | `research-hub/HubSearchInput` | — |
| research-hub | `research-hub/LensesView` | `tests/cockpit/client/research-hub-panel.spec.ts` |
| research-hub | `research-hub/ResearchHubPanel` | `tests/cockpit/client/browser-plugin.spec.ts`<br>`tests/cockpit/client/research-hub-panel.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| research-hub | `research-hub/RunsView` | `tests/cockpit/client/research-hub-panel.spec.ts` |
| research-status | `research-status/InheritedBaselineCard` | `tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/ProtocolCard` | `tests/cockpit/client/research-status/protocol-radar.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/QualityRadar` | `tests/cockpit/client/research-status/protocol-radar.spec.ts`<br>`tests/cockpit/client/research-status/radar-interactive.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/research-turn` | `tests/cockpit/client/research-turn.spec.ts` |
| research-status | `research-status/ResearchGuideTab` | `tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/ResearchHeaderPill` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/runs-view-ownership.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/ResearchMilestoneCard` | `tests/cockpit/client/research-turn.spec.ts` |
| research-status | `research-status/ResearchStatusTab` | `tests/cockpit/client/cockpit-truth-matrix.spec.ts`<br>`tests/cockpit/client/remote-stream-cockpit.spec.ts`<br>`tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-tabs.spec.ts`<br>`tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/lib/events/status-feed.spec.ts`<br>`tests/cockpit/shared/i18n.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/ResearchToolCard` | `tests/cockpit/client/research-status/research-tool-card.spec.ts` |
| research-status | `research-status/status-scan` | `tests/cockpit/client/research-status/status-scan.spec.ts`<br>`tests/pack/contract/eight-tool-lifecycle.spec.ts` |
| research-status | `research-status/status-state` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/research-status/status-state.spec.ts`<br>`tests/cockpit/lib/events/status-feed.spec.ts`<br>`tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/StatusActivitySection` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts` |
| research-status | `research-status/StatusRecoveryBanners` | `tests/cockpit/shared/v55-studio-contracts.spec.ts` |
| research-status | `research-status/TrackRail` | `tests/cockpit/client/research-status/protocol-radar.spec.ts` |
| research-status | `research-status/useMemberActivity` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts` |
| research-status | `research-status/useStatusFeed` | `tests/cockpit/client/research-status/status-feed-behavior.spec.ts`<br>`tests/cockpit/client/tabs-fault-matrix.spec.ts`<br>`tests/cockpit/lib/events/status-feed.spec.ts` |
| sidebar | `sidebar/research-sidebar-wiring` | `tests/cockpit/client/cross-panel-state-machine.spec.ts`<br>`tests/cockpit/client/host-capability-matrix.spec.ts`<br>`tests/cockpit/client/research-commands-shortcuts.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-browser.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| sidebar | `sidebar/ResearchSessionRow` | `tests/cockpit/client/research-session-row.spec.ts` |
| sidebar | `sidebar/ResearchSidebarBrowser` | `tests/cockpit/client/cross-panel-state-machine.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-browser.spec.ts`<br>`tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts`<br>`tests/cockpit/shared/ui-perturbation-contract.spec.ts` |
| sidebar | `sidebar/ResearchSidebarShell` | `tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts` |
| sidebar | `sidebar/ResearchTabMenuItem` | `tests/cockpit/client/research-tabs.spec.ts` |
| sidebar | `sidebar/sidebar-scroll-handoff` | `tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts` |
| sidebar | `sidebar/SidebarBrowserSections` | — |
| sidebar | `sidebar/SidebarRowMenu` | `tests/cockpit/client/sidebar/sidebar-browser.spec.ts` |
| sidebar | `sidebar/useSidebarSessionActions` | `tests/cockpit/client/sidebar/sidebar-browser.spec.ts` |
| start-and-chrome | `start-and-chrome/directory-browse-wiring` | — |
| start-and-chrome | `start-and-chrome/DirectoryBrowseDialog` | `tests/cockpit/client/start-card.spec.ts` |
| start-and-chrome | `start-and-chrome/inbox-model` | `tests/cockpit/client/v60-inbox-contracts.spec.ts` |
| start-and-chrome | `start-and-chrome/NonLeadHeaderBadge` | `tests/cockpit/client/preset-surface.spec.ts` |
| start-and-chrome | `start-and-chrome/preset-surface` | `tests/cockpit/client/preset-surface.spec.ts` |
| start-and-chrome | `start-and-chrome/research-commands` | `tests/cockpit/client/research-commands-shortcuts.spec.ts` |
| start-and-chrome | `start-and-chrome/research-shortcuts` | `tests/cockpit/client/research-commands-shortcuts.spec.ts` |
| start-and-chrome | `start-and-chrome/research-triggers` | `tests/cockpit/client/research-commands-shortcuts.spec.ts` |
| start-and-chrome | `start-and-chrome/ResearchInboxCard` | `tests/cockpit/client/v60-inbox-contracts.spec.ts` |
| start-and-chrome | `start-and-chrome/StartCard` | `tests/cockpit/client/start-card.spec.ts`<br>`tests/cockpit/shared/sidebar-cross-panel.spec.ts` |

## mcp/src（服务面）

| 模块 | 测试 |
|---|---|
| `artifacts` | `mcp/tests/unit/service-idempotency.spec.ts`<br>`tests/contracts/markdown-metamorphic-oracle.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts` |
| `atomic-fs` | `mcp/tests/unit/deals-guard-compat.spec.ts` |
| `bootstrap` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
| `cli-entry` | `mcp/tests/unit/cli-entry.spec.ts` |
| `doctor` | `mcp/tests/unit/cli-entry.spec.ts`<br>`mcp/tests/unit/deals-guard-compat.spec.ts` |
| `fake-runner` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/http-server.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
| `hitl-resolver` | `mcp/tests/unit/hitl-resolver.spec.ts`<br>`tests/pack/contract/cross-surface-conformance.spec.ts` |
| `http-server` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/http-server.spec.ts` |
| `index` | `mcp/tests/unit/cli-entry.spec.ts` |
| `jobs/index` | `mcp/tests/unit/service-idempotency.spec.ts` |
| `jobs/internal/answer-format` | — |
| `jobs/internal/job-fingerprint` | — |
| `jobs/internal/job-persistence` | — |
| `jobs/internal/queue-scheduler` | — |
| `jobs/internal/status-waiter` | — |
| `schemas` | `mcp/tests/unit/deals-guard-compat.spec.ts` |
| `sdk-client` | `mcp/tests/unit/deals-guard-compat.spec.ts` |
| `sdk-runner` | `mcp/tests/unit/service-idempotency.spec.ts` |
| `service` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/http-server.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
| `stdio-client` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
| `tools` | `mcp/tests/unit/deals-guard-compat.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
| `types` | `mcp/tests/unit/hitl-resolver.spec.ts`<br>`mcp/tests/unit/service-idempotency.spec.ts` |
