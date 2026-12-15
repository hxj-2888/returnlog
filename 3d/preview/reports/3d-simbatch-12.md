# 3D 批量模拟基线（2026-11-16T12:44:05）

- 引擎：Godot 4.6 / `scripts/sim/sim_state.gd`，seed 20261108 起 12 局，dt=0.1，上限 15 夜（17250 tick，2.5D simGame 口径）。
- **人类 66.7% / 异形 33.3% / 超时 0**（n=12）。2.5D 同口径读数只认 CHANGELOG 最新批次；3D 剩余偏差见 `HANDOFF.md` §0.4 与 `spec/mapping-layers.json#parity_budget`。
- 平均夜 5.08；场均发言 189.8 条 / 出刀 8.8 次 / 会议 10.5 次 / 末进度 17.8。
- 败因：维修 0 / 异形全部出局 8 / 人类全灭 4 / 超时 0。
- 驱逐 65 次（异形 35 / 人类 30，命中率 53.8%），末局存活异形 0.33。
- 存活：人类 4.00 / 异形 0.33；死亡 63 / 救起 64；超时局人类 0.00。
- 异形决策遥测：`{ "hides": 0, "block_cap": 658, "no_target": 974, "knife_try": 157, "knife_ok": 106, "block_bold": 246, "block_conceal": 205, "block_crowd": 21, "shot_ok": 19 }`。
- 行动事件（12 局合计）：`{ "game_start": 12, "meeting": 126, "account": 1214, "chat": 2277, "meeting_overtime": 126, "night_start": 61, "dawn": 61, "sabotage": 91, "knife": 106, "drag_start": 100, "pipe": 18, "task": 237, "drag_end": 100, "fix": 82, "revive": 64, "report": 61, "vote": 981, "eject": 65, "qual": 69, "vote_change": 134, "supply": 56, "kill": 63, "search": 41, "drag_away": 8, "shoot": 22, "game_end": 12, "detain": 13, "bot_hit": 1, "bot_down": 1 }`。
- 用时 233.2 秒。发言 S 轨已接入，讨论段按 `MEET.discussNight` 真实推进。
