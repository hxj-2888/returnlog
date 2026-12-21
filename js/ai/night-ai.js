/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2/AI
 * domain    : AI 夜间决策与动作执行（薄装配门面 Facade）
 * definedBy : 装配 base-sense / base-move / body-ops / human-brain / alien-brain
 * truth     : js/ai/night-ai.js#SKNightAI
 * verify    : npm test
 * flag      : F
 * note      : 2026-12-21 从 3001 行单文件无损拆解为 5 个高内聚子模块 + 本门面
 * ============================================================== */
(function (global) {
  'use strict';

  function create(R) {
    const peer = {};
    const sense = global.SKBaseSense.create(R, peer);
    Object.assign(peer, sense);
    const move = global.SKBaseMove.create(R, peer);
    Object.assign(peer, move);
    const body = global.SKBodyOps.create(R, peer);
    Object.assign(peer, body);
    const human = global.SKHumanBrain.create(R, peer);
    Object.assign(peer, human);
    const alien = global.SKAlienBrain.create(R, peer);
    Object.assign(peer, alien);

    return {
      aiIdleRoam: peer.aiIdleRoam,
      aiGhost: peer.aiGhost,
      aiDowned: peer.aiDowned,
      draggerOf: peer.draggerOf,
      syncDragOf: peer.syncDragOf,
      startDrag: peer.startDrag,
      releaseDragBy: peer.releaseDragBy,
      releaseDrag: peer.releaseDrag,
      releaseAllDrags: peer.releaseAllDrags,
      dragSound: peer.dragSound,
      aiScanBodies: peer.aiScanBodies,
      aiReportApproach: peer.aiReportApproach,
      inMedRoom: peer.inMedRoom,
      medDropSpot: peer.medDropSpot,
      aiHuman: peer.aiHuman,
      hideSpotFor: peer.hideSpotFor,
      hideRoomFor: peer.hideRoomFor,
      sightRangeAt: peer.sightRangeAt,
      watchersAt: peer.watchersAt,
      alienAudienceInfo: peer.alienAudienceInfo,
      disguiseOptions: peer.disguiseOptions,
      disguiseRiskParts: peer.disguiseRiskParts,
      alienPlan: peer.alienPlan,
      ambushSpotFor: peer.ambushSpotFor,
      aiAlien: peer.aiAlien
    };
  }

  global.SKNightAI = { create };
})(typeof window !== 'undefined' ? window : globalThis);
