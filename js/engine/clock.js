/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 空间与资源
 * definedBy : 相位与时间账
 * truth     : js/engine/clock.js#SKClock
 * verify    : tools/test-clock.cjs
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 未接线历史模块，非现行相位真源
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * SKClock / SKSlots / SKActions · 实时化的三块地基（批 RTA-0 / R2 · 2026-10-28）
 * -------------------------------------------------------------
 * 职责：
 *   ① 相位时钟：夜 90s / 昼 60s，tick 0.25s —— 取代"每步等人决策"；
 *   ② 个人技能槽：一夜用掉任一"夜技" ⇒ **本人**其余夜技本夜不可用（不影响别人）；
 *   ③ 动作请求队列：六道校验（动作/权能/场所/距离/视线/冷却）→ 入队 → 按固定键排序结算。
 *
 * 不变量（违反必红，见 tools/test-clock.cjs）：
 *   · **纯逻辑**：不读 DOM、不读 global 业务对象、不自己起定时器（时间由调用方注入），
 *     这样 Node 门禁与浏览器可以跑出**逐位相同**的结果；
 *   · **随机只在结算时抽**，且顺序由固定键 (room, playerId, actionId) 决定 ——
 *     不允许"谁点得快谁先结算"（那会把 g.rng 的抽取顺序变成玩家手速，毁掉复盘/蒙特卡洛）；
 *   · 个人技能槽**按人隔离**：一个人用掉，不影响其他人。
 *
 * 说明：本批**不接入引擎**（R4 才接），所以行为指纹不变；这里只把"时钟/槽位/队列"
 * 做成可单独测试的纯函数。
 * ============================================================= */
(function (global) {
  'use strict';

  const PHASE_MS = { night: 90000, day: 60000 };
  const TICK_MS = 250;          /* 砍到 0.25s：0.5s 的出刀 = 2 tick，1s 的枪击 = 4 tick */
  const MAX_CATCHUP = 8;        /* 一帧最多补 8 个 tick（切后台回来不许一次结算 360 个） */

  /* ---------------- ① 相位时钟 ---------------- */
  /* durMs 可选：V3 规则要 120s 的夜 / 60s 的开局讨论，而老口径是 90/60。
     给一个**可选覆盖**而不是改 PHASE_MS —— 老口径与 test:clock 的读数必须逐位不变。 */
  function newPhase(phase, nowMs, durMs) {
    const dur = durMs || PHASE_MS[phase] || PHASE_MS.night;
    return { phase: phase, startedAt: nowMs, endsAt: nowMs + dur, dur: dur, tickMs: TICK_MS, lastTick: -1 };
  }
  function remaining(st, nowMs) { return Math.max(0, st.endsAt - nowMs); }
  function expired(st, nowMs) { return nowMs >= st.endsAt; }
  /* 自上次推进以来应该结算的 tick 序号（含补帧，但不超过 MAX_CATCHUP） */
  function dueTicks(st, nowMs) {
    /* tick k 在 (k+1)*tickMs **走完**时才算到期 —— 否则 0.5s 会算出 3 个（含刚开始的那个）。
       这条边界错一次，整局的结算次数就多 1/3。 */
    const done = Math.floor((Math.min(nowMs, st.endsAt) - st.startedAt) / st.tickMs) - 1;
    const upto = Math.max(-1, done);
    const out = [];
    for (let k = st.lastTick + 1; k <= upto && out.length < MAX_CATCHUP; k++) out.push(k);
    if (out.length) st.lastTick = out[out.length - 1];
    return out;
  }
  function fmt(ms) {
    const t = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(t / 60), s = t % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* ---------------- ② 个人技能槽 ---------------- */
  /* 一夜一个"夜技槽"：动作用的冷却类型来自动作映射表（cd.type === 'night'）。
     劳务型（repair/craft 等 cd.type !== 'night'）不吃这个槽 —— 与表里的规定一致。 */
  const SLOTS = {};
  function resetSlots(g) { SLOTS.night = {}; return SLOTS; }
  function nightOf(g) {
    if (!SLOTS.night || SLOTS.night.__night !== (g && g.night)) {
      SLOTS.night = { __night: (g && g.night) || 0 };
    }
    return SLOTS.night;
  }
  /* 只把"带共享组的夜技"计入槽位：带 group 的才是"技能"（G1/G2/G3）；
     维修这类"个人每夜 1 次"的劳务虽然也是 night 冷却，但**不占技能槽**（否则工程师的
     追加维修会被自己的维修挡掉，与原文冲突）。 */
  function isNightSkill(action) {
    return !!(action && action.cd && action.cd.type === 'night' && action.cd.group);
  }
  function canUse(g, playerId, action) {
    if (!isNightSkill(action)) return true;              /* 劳务不受槽位限制 */
    const n = nightOf(g);
    return !n[playerId];                                  /* 本夜还没用掉自己的槽 */
  }
  function useSlot(g, playerId, action) {
    if (!isNightSkill(action)) return false;
    const n = nightOf(g);
    if (n[playerId]) return false;
    n[playerId] = action.id;
    return true;
  }
  function usedBy(g, playerId) { return nightOf(g)[playerId] || null; }

  /* ③ SKActions（动作请求队列）已于 2027-01-02 移除（BUG-07）：其依赖的 global.SKActionMap 全仓从未定义，
     且 validate/request/flush 无任何调用方；保留 SKClock 与 SKSlots 两个仍在运行的底座（纯逻辑，无未定义全局依赖）。 */

  global.SKClock = {
    PHASE_MS: PHASE_MS, TICK_MS: TICK_MS, MAX_CATCHUP: MAX_CATCHUP,
    newPhase: newPhase, remaining: remaining, expired: expired, dueTicks: dueTicks, fmt: fmt,
  };
  global.SKSlots = {
    resetSlots: resetSlots, canUse: canUse, useSlot: useSlot, usedBy: usedBy, isNightSkill: isNightSkill,
  };
})(typeof window !== 'undefined' ? window : globalThis);
