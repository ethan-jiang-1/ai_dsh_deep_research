---
status: 已定性
opened: 2026-12-10
---

# 交付后补进 final/ 的文件（HTML 版等）要能在终稿里呈现

> 状态：已定性（2026-12-10，机制根因三层 + 用户确认 A3 方向；已落地为 V6.1 issue，见结论）
> 问题：lead 在交付后往 `final/` 补文件（如手写 HTML 版），终稿页签要么只给一条「重试」提示、要么永远不认——终稿页签该把 `final/` 文件全集当事实，按类型自动呈现，且刷新语义对「正在读的人」健壮。
> 消费者：用户 2026-12-10 直派（赛默飞 run 实机截图 +「终稿里面为什么没有 HTML 版本？」）；现行合同 [终稿精读台](../../../../docs/contracts/client-ui.md)
> 产出的卡：—（研究定性后立卡）
> 结论：确立「final/ 文件全集 = 终稿页签唯一事实」——视图按类型自动映射、类型级变化自动呈现、内容修订带文件名提示、HTML 内嵌 sandbox 渲染；落地为 [V6.1 issue](../../../../_backlog/_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md) 并实现，真机走查 4/4，详见 [V6.1 Note](../../../../notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-10-final-file-surfacing.md](2026-12-10-final-file-surfacing.md) | 现象、机制根因（三层，带源码锚点）、实机取证、健壮性设计矩阵与方案对比、待拍板项 | 2026-12-10 |
| [prototype-html-surfacing.html](prototype-html-surfacing.html) | 交互原型：现状 vs A3 对照（lead 补 html/brief/修订内容 → 观察面的实时反应 + 视图集合签名），用户已确认方向 | 2026-12-10 |

## 怎么读

1. 先读材料的「现象」与「机制根因」——三层缺陷各自独立又叠加；
2. 设计选项在「方案」节，推荐 A3（类型级自动发现 + 内容级显性提示）；
3. 待拍板项在文末。
