---
name: class-level-guards
description: Turn a discovered defect into a guard that catches its whole input class — six reusable shapes, selection matrix, and anti-patterns.
whenToUse: A bug/incident is fixed and adjacent variants should fail too; a parser, judgment, state machine, path handler, consumer set, or slow-shell oracle is added or repaired. Not for one-off arithmetic or closed single-writer enums.
---

# 类级守卫形态库

判「补的时候写成什么形状」。三条可判据（缺一不算类级）：

1. **显式 ∀**：命题对一族输入成立，而非报告里的单个字符串。
2. **同源变体**：变体由同一事实的两种写法 / 两个读者 / 两个时刻生成，而非随机 fuzz。
3. **邻近负控**：能指名一个未出现在原报告里的邻近变体让守卫真红（`prove-it-red` 经真实入口）。

<a id="01-旧性质随变更继承"></a>

## 0.1 旧性质随变更继承

[开发环语义准入](../../docs/guides/dev-loop.md#13-语义变更的验收准备)触发后，从当前 owner 与已有测试追溯适用性质，而非从新文件名猜同类。优先让调用者与测试经过同一公共 Interface；复用失败须说明语义差异。

用独立行为承诺定义 expected，让原有反例与正常对照在新实现上运行；失败/取消同时断言外部状态。两个共享算法结果相等只证一致，不单独证正确。若确需保留多实现，在家族 suite 列出批准实现并逐个运行适用性质。真实入口核对归 [reviewing-a-delivery](../../.agents/skills/reviewing-a-delivery/SKILL.md)，证明边界归 [五关](../../docs/testing.md#22-五关与四账)。

## 1. 六种可复用形态

| 形态 | 适用失败类 | 输入空间与 Oracle | 负控 | 何时不用 |
|---|---|---|---|---|
| **1. 语法/解析矩阵** | 同一事实多种等价写法，解析器只认一种 | 装饰 × 分隔符 × 空白类（含 `\t` / `\u3000` / CRLF）× 括号宽度 × 标记位置；类内同值、类外 `null` | 散文提及、模板行、行内引用必须为 `null` | 单写者封闭枚举 |
| **2. 同源 codec / round-trip** | 两个读者口径漂移（fold vs upsert、门 vs pack） | `render(parse(render(x))) === render(x)` + 用户手写等价表 `HEADS` 两侧同判 | 只一侧接受的形态必须红 | 故意非对称（须写明理由） |
| **3. 消费者清单** | 新工件/字段/角色出现后有消费者漏接 | 盘扫生产者全集（非手写），断言零孤儿 + 全覆盖 + 防空语料（`>= 1`） | 注入未登记生产者或删登记必须红 | 生产者不在盘上 |
| **4. 状态/交错矩阵** | 到达顺序不同结果不同（abort vs timeout、并发锁） | 时刻 × 身份 × 顺序；时间竞态用 fake timers 或屏障（禁 `sleep`）；断言终态与零副作用 | 非法顺序（释放他人锁）必须失败 | 协议规定单一固定序 |
| **5. 路径/形态矩阵** | 边界形态漏挡（symlink/hardlink/穿越/空格/unicode） | 绝对/`..`/symlink/hardlink/目录当文件/空格/unicode；拒绝必抛且**外部世界逐字节不变** | 合法带空格/unicode 文件必须放行 | 仓内受控常量路径 |
| **6. 假绿 oracle** | 测试绿但产品坏（空语料、回显放行、自报成功） | 盘侧重读/真实事件、计数 `>= 1`、明细集合相等、在场 ≠ 有内容（三态 `PASS/FAIL/UNATTESTED`） | 删必过判据或清空输入必须红 | 状态仅外部不可读（改测副作用） |

## 2. 最小骨架（零依赖 `node:assert/strict`）

- **形态 1（解析矩阵）**：正半边（无前导）遍历值，负半边（有散文前导）断言 `null`；另测行内引用/模板行必为 `null`。
- **形态 2（同源）**：canonical 条目跑 `render → fold` 不动点，并把半角括号、`U+3000`、反序标记放入 `HEADS` 断言 `fold` 与 `upsert` 命中同一条目。
- **形态 3（清单）**：`walk` 扫描目录并断言 `items.length >= N` 防空语料，再逐项断言消费者覆盖。
- **形态 4（交错）**：每个状态转移建独立 `mkdtemp` 或假时钟，验证失败路径不篡改属主或状态。
- **形态 5（路径）**：拒绝路径先快照外部文件内容，断言 `throws` 后逐字节未变；合法带空格 unicode 路径放行。
- **形态 6（假绿）**：空输入/仅 prompt 回显/缺 `turn/end` 均判 `UNATTESTED` 或 `FAIL`，拒绝静默通过。

## 3. 选择与反模式

| 问题 | 选型 |
|---|---|
| 同一事实多种写法？ | 1 + 2 |
| 两个实现或门禁漂移？ | 2（新增消费者加 3） |
| 异步/锁/超时顺序敏感？ | 4（真并发用子进程） |
| 接受外部路径？ | 5 |
| 判据曾出现假绿？ | 6（叠加于 1–5） |

反模式：
- 只抄 BUG 报告原句作回归（漏邻近变体）。
- 用 `readFileSync` 正则锁私有变量名或样式文本（破坏等价重构）。
- 只测 `assert.throws` 不检查外部文件未被半写。
- 靠 `sleep` 制造并发竞态或忽略 `executed === 0` 空语料。
- 在标题写场景不写不变量（优先 `cannot / never / must` 命题句）。
