# 3D 批量模拟基线（2026-11-16T12:55:04）

- 引擎：Godot 4.6 / `scripts/sim/sim_state.gd`，seed 20261108 起 20 局，dt=0.1，上限 15 夜（17250 tick，2.5D simGame 口径）。
- **人类 80.0% / 异形 20.0% / 超时 0**（n=20）。2.5D 同口径读数只认 CHANGELOG 最新批次；3D 剩余偏差见 `HANDOFF.md` §0.4 与 `spec/mapping-layers.json#parity_budget`。
- 平均夜 5.15；场均发言 188.8 条 / 出刀 8.8 次 / 会议 10.4 次 / 末进度 20.1。
- 败因：维修 1 / 异形全部出局 15 / 人类全灭 4 / 超时 0。
- 驱逐 108 次（异形 58 / 人类 50，命中率 53.7%），末局存活异形 0.25。
- 存活：人类 4.40 / 异形 0.25；死亡 99 / 救起 106；超时局人类 0.00。
- 异形决策遥测：`{ "hides": 0, "block_cap": 1113, "no_target": 1255, "knife_try": 269, "knife_ok": 177, "block_bold": 361, "block_conceal": 392, "block_crowd": 32, "shot_ok": 26 }`。
- 行动事件（20 局合计）：`{ "game_start": 20, "meeting": 208, "account": 2034, "chat": 3775, "meeting_overtime": 208, "night_start": 103, "dawn": 103, "sabotage": 143, "knife": 177, "drag_start": 166, "pipe": 24, "task": 427, "drag_end": 166, "fix": 123, "revive": 106, "report": 97, "vote": 1646, "eject": 108, "qual": 135, "vote_change": 228, "supply": 110, "kill": 99, "search": 64, "drag_away": 13, "shoot": 32, "game_end": 20, "detain": 18, "bot_hit": 1, "bot_down": 1 }`。
- 用时 369.8 秒。发言 S 轨已接入，讨论段按 `MEET.discussNight` 真实推进。
