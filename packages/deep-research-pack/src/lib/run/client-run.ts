/**
 * client-run.ts — 客户端观察面绑定、可信政策、终稿可用性探测、步骤与版本折算公开入口（client 面，零 Zod/yaml）。
 *
 * 显式具名导出 `./internal/{binding-trust,bundle-bind,final-availability,run-fold,run-version}.ts`；
 * 不使用 `export *` 假 barrel，外部模块与测试严禁直插私有 `./internal/`。
 */
export {
  bindingTrust,
  statusFaceMarker,
  type BindingTrust,
} from './internal/binding-trust.ts'

export {
  sessionBindingOf,
  sessionBundleOf,
  slugInArgs,
} from './internal/bundle-bind.ts'

export {
  finalAvailabilityKeyOf,
  probeFinalAvailability,
  type FinalAvailability,
  type FinalAvailabilityAnswer,
  type FinalAvailabilityProbe,
  type RunSourceProvider,
} from './internal/final-availability.ts'

export {
  deriveSteps,
  latestRunVersion,
  type EvidenceSignal,
  type RunStep,
  type RunStepInputs,
  type StepKey,
  type StepSignal,
} from './internal/run-fold.ts'

export {
  isRerunPendingDelivery,
  runVersionFaceOf,
  type RunVersionFace,
} from './internal/run-version.ts'
