/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 战斗状态
 * definedBy : 通用减速 CC 通道
 * truth     : js/engine/slow-cc.js#SKSlowCC
 * verify    : 门禁移动减速读数
 * flag      : F  (F=现行事实 / N=规范裁定)
 * note      : 通用减速 CC 通道
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * SKSlowCC · 通用减速 CC 通道（母底模块 · 2027-01-02 自 SKGadgets 抽离）
 * -------------------------------------------------------------
 * 职责：   给任意角色施加 / 查询 / 衰减「移动减速」状态（生化人类英雄步枪命中减速等共用）。
 * 不变量： · 只写角色自身的 _slowT / _slowRatio 字段，不改任何武器 / 角色数值真源；
 *          · 减速倍率由 js/game.js#moveSpeed 消费，双方同源；上限 95%；
 *          · 逐帧衰减在 SKWeaponEcon.tickAgent 中调用 tickAgentEffects，玩家与 AI 同一路径。
 * 依赖：   无。
 * 对外：   window.SKSlowCC = { applySlow, getSlowFactor, tickAgentEffects }
 * ============================================================= */
(function (global) {
  'use strict';

  function applySlow(tg, ratio, sec) {
    if (!tg) return;
    tg._slowT = Math.max(tg._slowT || 0, sec);
    tg._slowRatio = Math.max(tg._slowRatio || 0, ratio);
  }
  function getSlowFactor(a) {
    if (!a || !((a._slowT || 0) > 0)) return 1;
    return 1 - Math.min(0.95, Math.max(0, a._slowRatio || 0));
  }
  function tickAgentEffects(a, dt) {
    if (!a) return;
    if ((a._slowT || 0) > 0) {
      a._slowT = Math.max(0, a._slowT - Math.max(0, dt || 0));
      if (a._slowT <= 0) a._slowRatio = 0;
    }
  }

  global.SKSlowCC = Object.freeze({
    applySlow: applySlow,
    getSlowFactor: getSlowFactor,
    tickAgentEffects: tickAgentEffects,
  });
})(typeof window !== 'undefined' ? window : globalThis);
