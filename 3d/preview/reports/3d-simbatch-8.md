# 3D 批量模拟基线（2026-11-13T17:56:03）

- 引擎：Godot 4.6 / `scripts/sim/sim_state.gd`，seed 20261108 起 8 局，dt=0.1，上限 15 夜（17250 tick，2.5D simGame 口径）。
- **人类 75.0% / 异形 12.5% / 超时 1**（n=8）。2.5D 同口径读数只认 CHANGELOG 最新批次；3D 剩余偏差见 `HANDOFF.md` §0.4 与 `spec/gameplay-parity.json#budget`。
- 平均夜 5.00；场均发言 157.1 条 / 出刀 4.6 次 / 会议 9.1 次 / 末进度 14.4。
- 败因：维修 0 / 异形全部出局 6 / 人类全灭 1 / 超时 1。
- 驱逐 50 次（异形 26 / 人类 24，命中率 52.0%），末局存活异形 0.38。
- 存活：人类 3.38 / 异形 0.38；死亡 40 / 救起 2；超时局人类 2.00。
- 异形决策遥测：`{ "block_cap": 97, "knife_try": 5292, "block_bold": 104, "knife_ok": 37, "block_conceal": 187, "no_target": 1011, "block_crowd": 24, "shot_ok": 6 }`。
- 用时 155.2 秒。发言 S 轨已接入，讨论段按 `MEET.discussNight` 真实推进。
