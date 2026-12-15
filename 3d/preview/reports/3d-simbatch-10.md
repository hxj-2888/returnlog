# 3D 批量模拟基线（2026-11-14T20:50:26）

- 引擎：Godot 4.6 / `scripts/sim/sim_state.gd`，seed 20261108 起 10 局，dt=0.1，上限 15 夜（17250 tick，2.5D simGame 口径）。
- **人类 70.0% / 异形 20.0% / 超时 1**（n=10）。2.5D 同口径读数只认 CHANGELOG 最新批次；3D 剩余偏差见 `HANDOFF.md` §0.4 与 `spec/mapping-layers.json#parity_budget`。
- 平均夜 4.70；场均发言 143.7 条 / 出刀 5.9 次 / 会议 8.3 次 / 末进度 17.4。
- 败因：维修 0 / 异形全部出局 7 / 人类全灭 2 / 超时 1。
- 驱逐 44 次（异形 28 / 人类 16，命中率 63.6%），末局存活异形 0.30。
- 存活：人类 5.20 / 异形 0.30；死亡 51 / 救起 22；超时局人类 1.00。
- 异形决策遥测：`{ "hides": 5, "knife_try": 74, "knife_ok": 59, "no_target": 401, "block_bold": 66, "block_cap": 110, "block_conceal": 41, "block_crowd": 13, "shot_ok": 16 }`。
- 行动事件（10 局合计）：`{ "game_start": 10, "meeting": 83, "account": 808, "chat": 1437, "meeting_overtime": 83, "night_start": 47, "dawn": 47, "sabotage": 65, "knife": 59, "fix": 61, "drag_away": 22, "drag_end": 58, "task": 195, "pipe": 19, "revive": 22, "report": 30, "vote": 624, "eject": 44, "drag_start": 38, "kill": 51, "vote_change": 41, "qual": 68, "supply": 58, "game_end": 9, "bot_hit": 4, "bot_down": 4, "search": 20, "shoot": 16, "terminator": 1 }`。
- 用时 133.7 秒。发言 S 轨已接入，讨论段按 `MEET.discussNight` 真实推进。
