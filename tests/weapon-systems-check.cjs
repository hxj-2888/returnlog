#!/usr/bin/env node
/* =====================================================================
 * 《新返航录》V4.4+ 枪械 / 道具 / 战备背包 真源自检（纯 Node，无浏览器）
 * 运行：node tests/weapon-systems-check.cjs
 * 覆盖：SKSanity 真源数值 · SKLoadout 功勋/背包/存档 · SKWeaponEcon 多主武器 · SKSlowCC 通用减速 · SKWeaponArt 站位注册
 * ===================================================================== */
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'js/ai/sanity.js'));
require(path.join(ROOT, 'js/data/weapon-art.js'));
require(path.join(ROOT, 'js/engine/loadout.js'));
require(path.join(ROOT, 'js/engine/weapon-economy.js'));
require(path.join(ROOT, 'js/ai/ai-tactics.js'));
require(path.join(ROOT, 'js/engine/slow-cc.js'));

const S = global.SKSanity, L = global.SKLoadout, E = global.SKWeaponEcon, CC = global.SKSlowCC, A = global.SKWeaponArt;
let pass = 0, fail = 0;
function eq(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + ' → got ' + a + ' want ' + b); }
}

console.log('== 1. SKSanity 真源 ==');
const P = S.WEAPON_ECON.primaries;
eq('primaryOrder', S.WEAPON_ECON.primaryOrder, ['rifle', 'smg', 'shotgun', 'lmg', 'dmr']);
eq('smg 弹药/射速', [P.smg.magMax, P.smg.reserveMax, P.smg.fireInterval, P.smg.dmg, P.smg.moveSpeedDelta], [25, 120, 0.083, 17, 0.6]);
eq('smg 3.5/7/15m 衰减', [2, 3.5, 4, 7, 8, 12].map(d => E.evalDamageFalloff(17, d, 3.5, 15, 7/17, P.smg.falloffBands).dmg), [17, 17, 14, 14, 7, 7]);
eq('护送博士对轻机枪减伤 50%', [S.MODES_EXT.escort.vipLmgDamageTakenMul, S.MODES_EXT.escort.vipHp], [0.5, 3000]);
eq('shotgun 弹丸/射程', [P.shotgun.pelletCount, P.shotgun.magMax, P.shotgun.reloadSec, P.shotgun.maxDist], [8, 2, 2.5, 10.5]);
eq('lmg 重移速/蔓延', [P.lmg.magMax, P.lmg.reserveMax, P.lmg.moveSpeedDelta, P.lmg.fireMoveSlow, P.lmg.adsSpreadMul], [50, 150, -0.8, 0.42, 0.26]);
eq('dmr 伤害/射程', [P.dmr.dmg, P.dmr.maxDist, P.dmr.bulletSpeed, P.dmr.adsSpreadMul, P.dmr.fireSlowHoldSec], [60, 26, 64, 0.06, 0.40]);
eq('解锁阶梯', [P.rifle.unlockCost, P.smg.unlockCost, P.shotgun.unlockCost, P.lmg.unlockCost, P.dmr.unlockCost], [0, 200, 200, 400, 400]);
eq('沙鹰 8 发弹匣与 +0.8 移速', [S.WEAPON_ECON.pistol.magMax, S.WEAPON_ECON.pistol.startAmmo, S.WEAPON_ECON.secondaries.pistol.magMax, S.WEAPON_ECON.secondaries.pistol.ammoPackGain, S.WEAPON_ECON.pistol.moveSpeedDelta, S.WEAPON_ECON.secondaries.pistol.moveSpeedDelta, S.WEAPON_ECON.secondaries.revolver.moveSpeedDelta], [8, 8, 8, 8, 0.8, 0.8, 0.8]);
eq('左轮启用', [S.WEAPON_ECON.secondaries.revolver.status, S.WEAPON_ECON.activeSecondaries.indexOf('revolver') >= 0], ['active', true]);
eq('左轮 8/20m 衰减与腰射散布', [
  ...[2, 8, 9, 20].map(d => E.evalDamageFalloff(55, d, 8, 20, 0.818, S.WEAPON_ECON.secondaries.revolver.falloffBands).dmg),
  S.WEAPON_ECON.secondaries.revolver.defaultScatter,
  S.WEAPON_ECON.secondaries.revolver.maxScatter,
  S.WEAPON_ECON.secondaries.revolver.scatterGrow,
  S.WEAPON_ECON.secondaries.revolver.moveScatterAdd,
], [55, 55, 45, 45, 0.022, 0.14, 0.052, 0.032]);
eq('投掷物调整', [S.THROWABLES.grenade.wallDmgMul === undefined, S.THROWABLES.molotov.radius, S.THROWABLES.molotov.durSec, S.THROWABLES.smoke.breatheAnim], [true, 2.7, 6, false]);
eq('道具槽位', [S.ITEM_SLOTS.lethalsOrder, S.ITEM_SLOTS.tacticalsOrder], [['grenade', 'molotov'], ['smoke']]);
eq('绊雷/凝墙废案已移除', [S.ITEM_SLOTS.lethals.tripmine === undefined, S.ITEM_SLOTS.tacticals.wall === undefined, S.GADGETS === undefined, global.SKGadgets === undefined, S.THROWABLES.grenade.wallDmgMul === undefined], [true, true, true, true, true]);
eq('AI_ADS 分武器', [S.AI_ADS.forWeapon('rifle').minDist, S.AI_ADS.forWeapon('smg').enterChance, S.AI_ADS.forWeapon('lmg').enterChance, S.AI_ADS.forWeapon('dmr').minDist], [7, 0.05, 0.8, 8]);

console.log('== 2. SKLoadout 功勋 / 背包 / AI 抽包 ==');
L.reset();
eq('初始仅步枪', [L.getMerit(), L.isUnlocked('rifle'), L.isUnlocked('smg')], [0, true, false]);
eq('无功勋解锁被拒', L.unlockWeapon('smg').reason, 'no_merit');
eq('胜场功勋区间', [L.awardMatchResult({ win: true, kills: 0, objScore: 0, rng: () => 0 }).total, L.awardMatchResult({ win: true, kills: 0, objScore: 0, rng: () => 0.999 }).total], [120, 150]);
eq('负场功勋区间', [L.awardMatchResult({ win: false, rng: () => 0 }).base, L.awardMatchResult({ win: false, rng: () => 0.999 }).base], [70, 90]);
eq('战绩加成封顶 60', L.awardMatchResult({ win: true, kills: 100, objScore: 100, rng: () => 0 }).bonus, 60);
L.reset(); L.awardMerit(200);
eq('200 功勋解锁 smg', [L.unlockWeapon('smg').ok, L.getMerit()], [true, 0]);
eq('未解锁主武器不能入包', L.setBagField(0, 'primary', 'lmg').reason, 'locked');
eq('解锁后可入包', [L.unlockWeapon('smg').reason, L.setBagField(0, 'primary', 'smg').ok], ['unlocked', true]);
eq('左轮可选并入包', [L.setBagField(0, 'secondary', 'revolver').ok, L.getBag(0).secondary], [true, 'revolver']);
eq('背包 5 套', L.bagCount(), 5);
L.reset(); L.awardMerit(2000); ['smg', 'shotgun', 'lmg', 'dmr'].forEach(id => L.unlockWeapon(id)); L.setBagField(0, 'primary', 'smg');
const Gp = { extMode: 'control', agents: [] }; const pa = { alive: true, i: 0 }; Gp.me = pa; Gp.agents = [pa];
const applied = L.applyToAgent(Gp, pa);
eq('玩家取当前出战背包', [applied.primary, pa._primaryId, pa._bagId], ['smg', 'smg', 0]);
const T = global.SKAiTactics;
const aiApplied = L.applyToAgent(Gp, { i: 3 }, { rng: () => 0.5 });
eq('V4.8 AI 按战术配装（合法主武器 + 仅现役道具）', [P[aiApplied.primary] != null, aiApplied.tactical, ['grenade', 'molotov'].indexOf(aiApplied.lethal) >= 0], [true, 'smoke', true]);
const pushA = { i: 4, _ctrlRole: 'push' }, anchorA = { i: 5, _ctrlRole: 'anchor' };
const Gt = { extMode: 'control', agents: [pushA, anchorA], modeState: { points: [{ id: 'a', contested: false, controller: 'empty' }], hotIdx: 0 } };
const scPush = T.primaryScores(Gt, pushA), scAnchor = T.primaryScores(Gt, anchorA);
eq('AI 前压偏好近战 / 锚点偏好远程', [scPush.smg > scAnchor.smg, scAnchor.dmr > scPush.dmr, scPush.shotgun > scAnchor.shotgun], [true, true, true]);
eq('AI 抽包权重', L.rollAiLoadout('control', () => 0.01).primary, 'rifle');
eq('AI 抽包可取连狙', L.rollAiLoadout('demolition', () => 0.99).primary, 'dmr');
eq('AI 抽池不含 pending', [L.rollAiLoadout('control', () => 0.01).tactical, L.rollAiLoadout('bio', () => 0.01).lethal], ['smoke', 'grenade']);

console.log('== 3. SKWeaponEcon 多主武器 ==');
const G = { extMode: 'control', agents: [] }; const a = { alive: true, downed: false, detained: false, i: 0 }; G.me = a; G.agents = [a];
const setP = (id) => { L.setBagField(0, 'primary', id); E.initAgent(G, a, { resetCredits: true }); };
setP('rifle');
eq('默认步枪 20/20', [a._primaryId, a._rifleMag, a._rifleReserve, a._rifleReloadDur], ['rifle', 20, 20, 1.6]);
const f = (d) => E.evalDamageFalloff(20, d, 5, 20, 0.5, P.rifle.falloffBands).dmg;
eq('步枪四段衰减', [f(4), f(8), f(12), f(18)], [20, 15, 12, 10]);
eq('连狙 20m 衰减', E.evalDamageFalloff(60, 20, 16, 26, 0.75, P.dmr.falloffBands).dmg, 45);
setP('smg');
eq('SMG 初始化', [a._rifleMag, a._rifleReserve, E.getReserveMax(G, a), E.getRifleSpec(G, a).reloadSec], [25, 25, 120, 1.35]);
let r = E.consumeShot(G, a);
eq('SMG 开火结果', [r.ok, r.weaponId, r.dmg, r.interval, r.fireMoveSlow, r.fireSlowHoldSec], [true, 'smg', 17, 0.083, 0.08, 0.18]);
eq('开火写入滞留计时', a.fireSlowTimer, 0.18);
eq('SMG 移速 +0.6 与开火减速', Math.round(E.applyMoveModifiers(G, a, 4) * 1000) / 1000, Math.round(4.6 * 0.92 * 1000) / 1000);
a.fireSlowTimer = 0; a._scatter = P.smg.defaultScatter;
eq('SMG ADS 散布 ×0.65', Math.round(E.getCurrentScatter(G, a, false) * 1000) / 1000, 0.01);
a._ads = true;
eq('SMG ADS 初散 0.0065', E.getCurrentScatter(G, a, false).toFixed(4), '0.0065');
a._ads = false;
setP('shotgun');
r = E.consumeShot(G, a);
eq('霰弹 8 弹丸 / 15 伤 / 0.30s', [r.pelletCount, r.dmg, r.interval, Math.round(r.pelletFan * 100) / 100, a._rifleMag], [8, 15, 0.3, 0.2, 1]);
a.fireSlowTimer = 0; a._ads = true; a._scatter = P.shotgun.defaultScatter;
eq('霰弹 ADS 初散 0.0195', E.getCurrentScatter(G, a, false).toFixed(4), '0.0195');
a._ads = false;
setP('lmg');
a._ads = true; a.fireSlowTimer = 1; a._scatter = P.lmg.defaultScatter;
eq('LMG 移速地板 35%', Math.round(E.applyMoveModifiers(G, a, 4) * 1000) / 1000, 1.4);
eq('LMG ADS 初散 0.0234', E.getCurrentScatter(G, a, false).toFixed(4), '0.0234');
a._ads = false; a.fireSlowTimer = 0;
setP('dmr');
eq('DMR 初散 0.110', a._scatter, 0.11);
a._ads = true;
eq('DMR ADS 初散 0.0066', E.getCurrentScatter(G, a, false).toFixed(4), '0.0066');
a._ads = false;
setP('rifle'); L.setBagField(0, 'lethal', 'molotov'); L.setBagField(0, 'tactical', 'smoke'); E.initAgent(G, a, { resetCredits: true });
eq('V4.8 复活默认携 1 伤害 + 1 战术道具', [a._throwBag.molotov, a._throwBag.smoke, a._throwBag.grenade, a._throwType], [1, 1, 0, 'molotov']);
a._rifleMag = 5; a._rifleReserve = 10; a._credits = 150;
r = E.buyAmmo(G, a);
eq('Z 两个弹匣 100 分（步枪 +40 备弹）', [r.ok, r.mags, r.gained, a._rifleReserve, a._credits], [true, 2, 40, 50, 50]);
a._credits = 300;
r = E.buySupplies(G, a);
eq('X 道具补齐 100 分（伤害+战术各 +1，上限 2）', [r.ok, r.lethalAdded, r.tacticalAdded, a._throwBag.molotov, a._throwBag.smoke, a._credits], [true, 1, 1, 2, 2, 200]);
r = E.buySupplies(G, a);
eq('道具已满 2/2 不再可买', [r.ok, r.reason, a._credits], [false, 'full', 200]);
r = E.buyArmor(G, a);
eq('C 护甲板 100 分（+15 护盾 1 层）', [r.ok, r.added, r.armorHp, r.plates, a._credits], [true, 15, 15, 1, 100]);
r = E.buyArmor(G, a);
eq('护甲板 2 层上限 30', [r.ok, r.armorHp, r.plates, a._credits], [true, 30, 2, 0]);
r = E.buyArmor(G, a);
eq('护甲满 2 层不可再买', [r.ok, r.reason], [false, 'no_credits']);
a._credits = 500;
r = E.buyArmor(G, a);
eq('护甲满 2 层（有积分）拒绝', [r.ok, r.reason], [false, 'full']);
const armAbs = E.absorbArmor(a, 20);
eq('护甲先吸收伤害且不回复', [armAbs.absorbed, armAbs.remain, a._armorHp, a._armorPlates], [20, 0, 10, 1]);
eq('呼吸回血不回护甲（初始化为 0 后保持）', (function () { const z = { _armorHp: 0 }; E.initAgent(G, z, { resetCredits: true }); return z._armorHp; })(), 0);
eq('AI 商店选品：缺弹优先两个弹匣', (function () {
  setP('dmr'); E.initAgent(G, a, { resetCredits: true });
  a._rifleMag = 2; a._rifleReserve = 4; a._credits = 100; a._throwBag = { grenade: 1, molotov: 0, smoke: 1 };
  return T.chooseShopAction(G, a, null);
})(), 'ammo');
eq('AI 商店选品：道具见底且敌火在旁 → 道具补齐', (function () {
  setP('dmr'); E.initAgent(G, a, { resetCredits: true });
  a._rifleMag = 8; a._rifleReserve = 32; a._credits = 100; a._throwBag = { grenade: 0, molotov: 0, smoke: 0 };
  return T.chooseShopAction(G, a, null);
})(), 'supplies');
eq('绊雷/凝墙不可装配/购买', [L.setBagField(0, 'lethal', 'tripmine').reason, L.setBagField(0, 'tactical', 'wall').reason, E.buyThrowable(G, a, 'tripmine').reason, E.buyThrowable(G, a, 'wall').reason], ['unknown', 'unknown', 'bad_type', 'bad_type']);
const Gb = { bioMode: true, agents: [] }; const b = { alive: true, i: 1 }; Gb.me = b; Gb.agents = [b];
L.setBagField(0, 'primary', 'shotgun'); E.initAgent(Gb, b, { resetCredits: true });
eq('生化备弹按弹匣折算(霰弹 2/6)', [b._rifleMag, b._rifleReserve, E.getReserveMax(Gb, b)], [2, 6, 6]);
L.setBagField(0, 'primary', 'lmg'); E.initAgent(Gb, b, { resetCredits: true });
eq('生化备弹按弹匣折算(LMG 50/150)', [b._rifleMag, b._rifleReserve], [50, 150]);

console.log('== 4. SKSlowCC 通用减速通道 ==');
const enemy = { x: 5, y: 5, alive: true, hp: 100 };
eq('初始无减速', CC.getSlowFactor(enemy), 1);
CC.applySlow(enemy, 0.9, 1.0);
eq('90% 减速 1.0s', [Math.round(enemy._slowT * 100) / 100, Math.round(CC.getSlowFactor(enemy) * 100) / 100], [1, 0.1]);
CC.tickAgentEffects(enemy, 0.6);
eq('减速衰减', Math.round(enemy._slowT * 100) / 100, 0.4);
CC.tickAgentEffects(enemy, 1.0);
eq('到期恢复', [enemy._slowT, enemy._slowRatio, CC.getSlowFactor(enemy)], [0, 0, 1]);
CC.applySlow(enemy, 0.45, 1.2); CC.applySlow(enemy, 0.2, 0.5);
eq('叠加取强值', [enemy._slowT, enemy._slowRatio], [1.2, 0.45]);
eq('减速上限 95%', Math.round(CC.getSlowFactor({ _slowT: 1, _slowRatio: 1.5 }) * 100) / 100, 0.05);

console.log('== 5. SKWeaponArt 枪械站位注册表 ==');
eq('主武器槽位齐全', A.list('primary').map(s => s.id), ['rifle', 'smg', 'shotgun', 'lmg', 'dmr']);
eq('锚点齐全', ['muzzle', 'sight', 'grip', 'stock'].every(k => !!A.anchor('dmr', k)), true);
eq('缺省资源为占位态', [A.isReady('smg'), A.getSlot('smg').assetState, A.getSlot('smg').sprite], [false, 'placeholder', 'assets/weapons/smg.webp']);
eq('世界站位长度', ['rifle', 'smg', 'shotgun', 'lmg', 'dmr'].map(id => A.worldLen(id)), [0.78, 0.64, 0.74, 0.92, 1.0]);
eq('道具站位齐全', A.list('gadget').map(s => s.id).sort(), ['grenade', 'molotov', 'smoke']);

console.log('\n===== 结果：' + pass + ' PASS / ' + fail + ' FAIL =====');
process.exit(fail ? 1 : 0);
