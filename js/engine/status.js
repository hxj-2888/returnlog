/* =============================================================
 * SKStatus · 角色状态效果引擎（P0 可复用基础层）
 * -------------------------------------------------------------
 * 职责：管理角色身上的限时/永久增益与减益（减速、击退抗性、霸体、
 *       护盾吸收、持续伤害 DoT、持续回血 Regen、伤害倍率与叠加策略）。
 * 依赖：无（可选配合 SKSanity.hpClamp，独立加载零副作用）。
 * 对外：window.SKStatus = {
 *         apply, tick, absorbDamage, getModifiers, clear, has
 *       }
 * ============================================================= */
(function (global) {
  'use strict';

  function _num(v, def) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : def;
  }

  function _ensureList(agent) {
    if (!agent || typeof agent !== 'object') return null;
    if (!Array.isArray(agent._skStatuses)) agent._skStatuses = [];
    return agent._skStatuses;
  }

  function _readHp(agent) {
    if (agent._extHp != null) {
      return {
        field: '_extHp',
        cur: Number(agent._extHp) || 0,
        max: Math.max(1, Number(agent._extHpMax || agent.hpMax || agent.maxHp || 100))
      };
    }
    if (agent.hp != null) {
      return {
        field: 'hp',
        cur: Number(agent.hp) || 0,
        max: Math.max(1, Number(agent.hpMax || agent.maxHp || agent._extHpMax || 100))
      };
    }
    if (agent._brawlHp != null) {
      return {
        field: '_brawlHp',
        cur: Number(agent._brawlHp) || 0,
        max: Math.max(1, Number(agent._brawlHpMax || 100))
      };
    }
    return null;
  }

  function _writeHp(agent, info, nextVal) {
    if (!info) return;
    var clamped = Math.max(0, Math.min(info.max, nextVal));
    agent[info.field] = clamped;
    if (info.field === '_extHp' && agent.hp != null) {
      agent.hp = clamped;
    }
  }

  function apply(agent, spec) {
    var list = _ensureList(agent);
    if (!list || !spec || !spec.id) return null;

    var id = String(spec.id);
    var dur = spec.dur != null ? _num(spec.dur, 0) : Infinity;
    if (dur <= 0) return null;

    var policy = spec.stack || 'refresh';
    var existing = null;
    if (policy !== 'multi') {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) {
          existing = list[i];
          break;
        }
      }
    }

    var speedMul = _num(spec.speedMul, 1);
    var knockbackMult = _num(spec.knockbackMult, 1);
    var ccImmune = !!spec.ccImmune;
    var shield = Math.max(0, _num(spec.shield, 0));
    var dot = Math.max(0, _num(spec.dot, 0));
    var regen = Math.max(0, _num(spec.regen, 0));
    var dmgMul = _num(spec.dmgMul, 1);

    if (existing) {
      if (policy === 'keep' || policy === 'ignore') {
        return existing;
      }
      if (policy === 'extend') {
        existing.rem = (Number.isFinite(existing.rem) && Number.isFinite(dur)) ? (existing.rem + dur) : Infinity;
        existing.dur = Math.max(existing.dur, existing.rem);
        existing.shield = Math.max(existing.shield, shield);
        existing.speedMul = speedMul;
        existing.knockbackMult = knockbackMult;
        existing.ccImmune = existing.ccImmune || ccImmune;
        existing.dot = Math.max(existing.dot, dot);
        existing.regen = Math.max(existing.regen, regen);
        existing.dmgMul = dmgMul;
        return existing;
      }
      if (policy === 'max') {
        existing.rem = Math.max(existing.rem, dur);
        existing.dur = Math.max(existing.dur, dur);
        existing.shield = Math.max(existing.shield, shield);
        existing.dot = Math.max(existing.dot, dot);
        existing.regen = Math.max(existing.regen, regen);
        existing.ccImmune = existing.ccImmune || ccImmune;
        existing.speedMul = speedMul < 1 ? Math.min(existing.speedMul, speedMul) : Math.max(existing.speedMul, speedMul);
        existing.knockbackMult = Math.min(existing.knockbackMult, knockbackMult);
        existing.dmgMul = dmgMul < 1 ? Math.min(existing.dmgMul, dmgMul) : Math.max(existing.dmgMul, dmgMul);
        return existing;
      }
      if (policy === 'add' || policy === 'stack') {
        var maxStacks = _num(spec.maxStacks, Infinity);
        if (existing.stacks < maxStacks) {
          existing.stacks += 1;
          existing.shield += shield;
          existing.dot += dot;
          existing.regen += regen;
          existing.speedMul *= speedMul;
          existing.knockbackMult *= knockbackMult;
          existing.dmgMul *= dmgMul;
        }
        existing.ccImmune = existing.ccImmune || ccImmune;
        existing.rem = Math.max(existing.rem, dur);
        existing.dur = Math.max(existing.dur, dur);
        return existing;
      }
      /* 默认 refresh / replace：刷新时长与护盾值 */
      existing.dur = dur;
      existing.rem = dur;
      existing.speedMul = speedMul;
      existing.knockbackMult = knockbackMult;
      existing.ccImmune = ccImmune;
      existing.shield = shield;
      existing.dot = dot;
      existing.regen = regen;
      existing.dmgMul = dmgMul;
      existing.stacks = 1;
      existing._dotAcc = 0;
      existing._regenAcc = 0;
      return existing;
    }

    var entry = {
      id: id,
      dur: dur,
      rem: dur,
      speedMul: speedMul,
      knockbackMult: knockbackMult,
      ccImmune: ccImmune,
      shield: shield,
      dot: dot,
      regen: regen,
      dmgMul: dmgMul,
      stack: policy,
      stacks: 1,
      _dotAcc: 0,
      _regenAcc: 0
    };
    list.push(entry);
    return entry;
  }

  function tick(agent, dt, hooks) {
    if (!agent || !Array.isArray(agent._skStatuses) || !agent._skStatuses.length) return;
    var step = Math.max(0, _num(dt, 0));
    var h = hooks || {};
    var list = agent._skStatuses;
    var canActOnHp = agent.alive !== false;
    var expired = [];

    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      if (!st) continue;

      var effDt = Number.isFinite(st.rem) ? Math.min(step, Math.max(0, st.rem)) : step;

      if (canActOnHp && effDt > 0) {
        if (st.dot > 0) {
          st._dotAcc = (st._dotAcc || 0) + st.dot * effDt;
          var dmgInt = Math.floor(st._dotAcc + 1e-9);
          if (dmgInt >= 1) {
            st._dotAcc = Math.max(0, st._dotAcc - dmgInt);
            var hpInfoD = _readHp(agent);
            var dealt = dmgInt;
            if (hpInfoD) {
              var nextD = Math.max(0, hpInfoD.cur - dmgInt);
              dealt = hpInfoD.cur - nextD;
              _writeHp(agent, hpInfoD, nextD);
            }
            if (typeof h.onDot === 'function') {
              h.onDot(agent, dealt, st);
            }
          }
        }

        if (st.regen > 0) {
          var hpInfoR = _readHp(agent);
          if (!hpInfoR || hpInfoR.cur < hpInfoR.max) {
            st._regenAcc = (st._regenAcc || 0) + st.regen * effDt;
            var healInt = Math.floor(st._regenAcc + 1e-9);
            if (healInt >= 1) {
              st._regenAcc = Math.max(0, st._regenAcc - healInt);
              var gained = healInt;
              if (hpInfoR) {
                var nextR = Math.min(hpInfoR.max, hpInfoR.cur + healInt);
                gained = nextR - hpInfoR.cur;
                _writeHp(agent, hpInfoR, nextR);
              }
              if (gained > 0 && typeof h.onRegen === 'function') {
                h.onRegen(agent, gained, st);
              }
            }
          } else {
            st._regenAcc = 0;
          }
        }
      }

      if (Number.isFinite(st.rem)) {
        st.rem -= step;
        if (st.rem <= 1e-9) {
          expired.push(st);
        }
      }
    }

    for (var j = list.length - 1; j >= 0; j--) {
      var cur = list[j];
      if (!cur || (Number.isFinite(cur.rem) && cur.rem <= 1e-9)) {
        list.splice(j, 1);
      }
    }
    if (typeof h.onExpire === 'function') {
      for (var k = 0; k < expired.length; k++) {
        h.onExpire(agent, expired[k]);
      }
    }
  }

  function absorbDamage(agent, dmg) {
    var rem = Math.max(0, _num(dmg, 0));
    if (!agent || !Array.isArray(agent._skStatuses) || rem <= 0) return rem;

    var list = agent._skStatuses;
    for (var i = 0; i < list.length && rem > 0; i++) {
      var st = list[i];
      if (!st || !(st.shield > 0)) continue;
      var take = Math.min(st.shield, rem);
      st.shield -= take;
      rem -= take;
      if (st.shield <= 1e-9) {
        st.shield = 0;
        if (!Number.isFinite(st.rem) && st.speedMul === 1 && st.knockbackMult === 1 && !st.ccImmune && st.dot === 0 && st.regen === 0 && st.dmgMul === 1) {
          list.splice(i, 1);
          i--;
        }
      }
    }
    return Math.max(0, rem);
  }

  function getModifiers(agent) {
    var out = {
      speedMul: 1,
      knockbackMult: 1,
      ccImmune: false,
      shieldTotal: 0,
      dmgMul: 1,
      activeIds: []
    };
    if (!agent || !Array.isArray(agent._skStatuses) || !agent._skStatuses.length) return out;

    var seen = Object.create(null);
    for (var i = 0; i < agent._skStatuses.length; i++) {
      var st = agent._skStatuses[i];
      if (!st || (Number.isFinite(st.rem) && st.rem <= 0)) continue;
      out.speedMul *= Math.max(0, _num(st.speedMul, 1));
      out.knockbackMult *= Math.max(0, _num(st.knockbackMult, 1));
      out.dmgMul *= Math.max(0, _num(st.dmgMul, 1));
      if (st.ccImmune) out.ccImmune = true;
      if (st.shield > 0) out.shieldTotal += st.shield;
      if (!seen[st.id]) {
        seen[st.id] = true;
        out.activeIds.push(st.id);
      }
    }
    return out;
  }

  function clear(agent, id) {
    if (!agent || !Array.isArray(agent._skStatuses)) return false;
    if (id == null) {
      var had = agent._skStatuses.length > 0;
      agent._skStatuses.length = 0;
      return had;
    }
    var target = String(id);
    var removed = false;
    for (var i = agent._skStatuses.length - 1; i >= 0; i--) {
      if (agent._skStatuses[i] && agent._skStatuses[i].id === target) {
        agent._skStatuses.splice(i, 1);
        removed = true;
      }
    }
    return removed;
  }

  function has(agent, id) {
    if (!agent || !Array.isArray(agent._skStatuses) || id == null) return false;
    var target = String(id);
    for (var i = 0; i < agent._skStatuses.length; i++) {
      var st = agent._skStatuses[i];
      if (st && st.id === target && (!Number.isFinite(st.rem) || st.rem > 0)) return true;
    }
    return false;
  }

  global.SKStatus = {
    apply: apply,
    tick: tick,
    absorbDamage: absorbDamage,
    getModifiers: getModifiers,
    clear: clear,
    has: has
  };
})(typeof window !== 'undefined' ? window : globalThis);
