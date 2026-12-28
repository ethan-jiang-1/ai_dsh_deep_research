---
name: judgment-design
description: Design a machine judgment that reads prose or free-form input — name the structured authority, fail-closed bad-input rules, legacy exit, and invariant mutation matrix.
whenToUse: A change adds or modifies a gate, audit, delivery decision, status derivation, or parser over free-form input. Not for pure arithmetic or closed single-writer enums.
---

# 设计机器判据

凡打算靠关键词表、散文正则或「取最后/最像一条」做决定时先走本页。实施前在卡/RFC 填完 `## 判据形状`。

## 1. 四格 + 反证

| 格 | 必答 | 反例（不合格） |
|---|---|---|
| **权威事实** | 谁以何种**结构化**形式写入（JSON 字段 / 会话事件 / 受控字段）？ | 「模型写在 `review.md` 散文里」 |
| **读取方** | 哪个 gate / UI / 审计读它并作何决定？ | 「大家各自 parse Markdown」 |
| **坏输入** | 缺失 / 非法 / 互斥时如何处理？ | 「回退到最像的默认值」 |
| **旧形态退出** | 旧路径如何退场、删除条件是什么？ | 「永久保留兼容豁免」 |
| **反证** | 变异矩阵或不变量测试住哪？ | 「有一条报告原句样例测试」 |

铁律：**缺失/非法/互斥一律判红或显式 `unknown`**；单一权威写者（散文仅作人类副本与交叉核对，冲突判红不裁决）；旧路径须带删除条件。

## 2. 变异矩阵（先于解析器）

至少覆盖：缺/空/全空白、畸形（类型错/坏 JSON/截断）、互斥（两种矛盾读法）、重复（重键/重行）、旧形态、编码（全半角/`U+3000`/BOM/CRLF）、并发/顺序（双写/先后序）。断言写**不变量**（「存在互斥裸读法时必为 `null`/红」），不写样例复述。

## 3. 自检三问与完成判据

1. 判不出时是否默认放行？（是则停）
2. 读的是一手结构事实还是二手副本？
3. 换种说法是否判红而非猜测？

参考先例：`review/readiness.json`（替代散文关键词扫 `review.md`）；HITL2 会话事件链 `user-question-reply`（替代扫 `§Decisions` 文本）。四格齐备、变异矩阵变绿且旧形态有退出条件即完成。
