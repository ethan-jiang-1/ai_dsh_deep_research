// review-contract.ts — checks 兼容门面；唯一实现已下沉到 pack review 域。
// 消费方（node-gate / 测试）保持原 import 面，产品工具与门禁共享同一 parser。
export {
  activeReviewScope,
  coverageIssues,
  coverageTableOf,
  severityIssues,
  reviewContractIssues,
} from '../../../packages/deep-research-pack/src/host/review-contract.ts'
