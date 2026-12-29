# Run — drt_<slug>

<!-- 状态头（D28）。3–6 行 + 机器可读键；仅顶层 Lead 可写（ops 可写交付/停放回执）。
     delivered.json / audit.md / node-gate.md / acceptance.md / manifest.json / protocol-audit.md 由操作侧落盘，禁任何角色裸写。
     这是声明，不是真理：与文件事实冲突时以事实为准，门禁判红；不自证批准/交付。 -->

- schema: 2                    # 契约版本（整数；门禁按整数分档，与日期无关。无本行 = 旧形态，按 contract 日期断代）
- created: YYYY-MM-DD          # 立项日（来源：time-context 读数 / 用户消息 / 本 run 已落笔文件；不确定就写"未知（依据：…）"）
- phase: briefing              # briefing | research | synthesis | review | delivery | accepted | parked
- next: HITL1                  # 下一步（可执行；终态写 none）
- delivered: none              # 交付回执指针：vN @ ISO 时间 · present callId（非交付期 none）；若写 delivered.json 须按 content/templates/run/delivered.json（version=1/slug/acceptedAt/gate.status=PASS/present|final）
- parked: none                 # 停放原因/复活条件（非停放期 none）
