/* =============================================================
 * SKModes · 扩展模式注册表（Wave 0 解耦基座）
 * -------------------------------------------------------------
 * 职责：为 5 个写实战术新模式（extract / escape / control / escort / br）
 *       提供统一的注册与查询接口，避免各模式直接修改 js/game.js。
 * 依赖：无（必须在 js/modes/*.js 与 js/game.js 之前加载）。
 * 对外：window.SKModes = { register, get, has, list, ids }
 * ============================================================= */
(function (global) {
  'use strict';

  var REG = Object.create(null);
  var ORDER = [];

  function register(id, impl) {
    if (!id || typeof impl !== 'object' || !impl) return null;
    if (!REG[id]) ORDER.push(id);
    impl.id = id;
    REG[id] = impl;
    /* 母体 AI 基底钩子自动对接：模式注册时同步把 aiTick 登记为子体适配器 think，
       统一由 game.js（经 SKBotBase.getModeAdapter）调度，模式只专注特化逻辑 */
    if (typeof impl.aiTick === 'function' && global.SKBotBase && typeof global.SKBotBase.registerModeAdapter === 'function') {
      var adapter = { think: impl.aiTick, impl: impl };
      /* 可选模式特化：积分消费阈值偏好（购买动作仍唯一由母体 SKBotBase.tickWeaponEconAI 执行） */
      if (typeof impl.econPolicy === 'function') adapter.econPolicy = impl.econPolicy;
      global.SKBotBase.registerModeAdapter(id, adapter);
    }
    return impl;
  }

  function get(id) {
    return id ? (REG[id] || null) : null;
  }

  function has(id) {
    return !!(id && REG[id]);
  }

  function list() {
    return ORDER.map(function (id) { return REG[id]; });
  }

  function ids() {
    return ORDER.slice();
  }

  global.SKModes = {
    register: register,
    get: get,
    has: has,
    list: list,
    ids: ids
  };
})(window);
