/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T3
 * domain    : 角色身旁技能冷却圈表现层
 * definedBy : 美术资产驱动（assets/ui/cd-ring-frame.webp）的角色侧翼冷却圈
 * truth     : js/view/player-cd-rings.js#SKPlayerCdRings
 * verify    : node --check js/view/player-cd-rings.js
 * flag      : F
 * note      : 只读 G 与 me，绝不反向修改判定状态
 * ============================================================== */
(function (global) {
  'use strict';

  var RING_FRAME_SRC = 'assets/ui/cd-ring-frame.webp';
  var _ringImg = null;
  var _ringFailed = false;

  function getRingImg() {
    if (_ringFailed) return null;
    if (!_ringImg && typeof Image !== 'undefined') {
      _ringImg = new Image();
      _ringImg.onerror = function () { _ringFailed = true; };
      _ringImg.src = RING_FRAME_SRC;
    }
    if (_ringImg && _ringImg.complete && _ringImg.naturalWidth > 0) return _ringImg;
    return null;
  }

  /* 页面加载即启动预加载，避免首次开局闪烁 */
  if (typeof Image !== 'undefined') {
    getRingImg();
  }

  function fmtSec(sec) {
    if (sec >= 10) return String(Math.ceil(sec));
    if (sec >= 1) return String(Math.ceil(sec));
    return sec.toFixed(1);
  }

  function getKnifeLockLeft(G, S) {
    if (!G || G.brawlMode || G.bioMode || G.extMode || G.tutorialMode || G.designMode) return 0;
    if (typeof G._knifeLockLeft === 'number') return Math.max(0, G._knifeLockLeft);
    var lockSec = (S.KNIFE && S.KNIFE.startLock) || 15;
    var nightLen = (S.NIGHT && S.NIGHT.len) || 75;
    if (typeof G.t === 'number' && G.night >= 1) {
      var elapsed = nightLen - G.t;
      if (elapsed >= 0 && elapsed < lockSec) return lockSec - elapsed;
    }
    return 0;
  }

  function collectSkills(G, me) {
    if (!G || !me || !me.alive) return [];
    var S = global.SKSanity || {};
    var BRW = S.BRAWL || {};
    var EXT = S.MODES_EXT || {};
    var extCfg = (G.extMode && EXT[G.extMode]) || {};
    var aliveReady = !!(me.alive && !me.downed && !me.detained);
    var items = [];
    var econ = global.SKWeaponEcon;
    var isRifleMode = !!(econ && typeof econ.isRifleMode === 'function' && econ.isRifleMode(G));

    /* 0. 步枪换弹扇形倒计时圆环（优先级最高，角色身旁直接掌握换弹节奏） */
    if (isRifleMode && (me._rifleReloadT || 0) > 0) {
      var rCfg = (S.WEAPON_ECON && S.WEAPON_ECON.rifle) || {};
      var rMax = (me._rifleReloadDur > 0) ? me._rifleReloadDur : ((rCfg.reloadSec != null && rCfg.reloadSec > 0) ? rCfg.reloadSec : 1.6);
      items.push({
        id: 'rifle_reload',
        tag: '换',
        cd: Math.max(0, me._rifleReloadT || 0),
        cdMax: Math.max(0.1, Math.max(me._rifleReloadT || 0, rMax)),
        ready: false,
        accent: SKPal.sand,
        prio: 5
      });
    }

    /* 1. 开枪 / 超级步枪 / 手雷 */
    if (G.bioMode && me._brawlUlt) {
      var BIO = S.BIO || {};
      var curMag = me._rifleMag | 0;
      if (!((me._rifleReloadT || 0) > 0)) {
        items.push({
          id: 'super_rifle',
          tag: '枪',
          cd: 0,
          cdMax: 0.125,
          ready: aliveReady && curMag > 0,
          count: String(curMag),
          accent: SKPal.sand,
          prio: 10
        });
      }
      var gnCD = Math.max(0, me._bioHeroNadeCD || 0);
      var gnMax = BIO.ultGrenadeCD || 3.0;
      items.push({
        id: 'bio_grenade',
        tag: '雷',
        cd: gnCD,
        cdMax: Math.max(0.1, gnMax),
        ready: aliveReady && gnCD <= 0,
        accent: SKPal.sand,
        prio: 11
      });
    } else if (isRifleMode && (G.extMode === 'control' || G.extMode === 'demolition' || !me.alien)) {
      var slot = me._weaponSlot === 2 ? 2 : 1;
      var curAmmo = slot === 2 ? (me._pistolAmmo | 0) : (me._rifleMag | 0);
      var shCD0 = Math.max(0, me._shotCD || me.shotCD || 0);
      var shMax0 = slot === 2
        ? (((S.WEAPON_ECON && S.WEAPON_ECON.pistol && S.WEAPON_ECON.pistol.fireInterval) || 0.34))
        : (((S.WEAPON_ECON && S.WEAPON_ECON.rifle && S.WEAPON_ECON.rifle.fireInterval) || 0.125));
      if (!((me._rifleReloadT || 0) > 0 && slot === 1)) {
        items.push({
          id: 'shoot',
          tag: slot === 2 ? '副' : '枪',
          cd: shCD0 > 0.16 ? shCD0 : 0,
          cdMax: Math.max(0.1, shMax0),
          ready: aliveReady && shCD0 <= 0 && curAmmo > 0,
          count: curAmmo > 0 ? String(curAmmo) : '',
          accent: SKPal.sand,
          prio: 20
        });
      }
    } else {
      var bCur = me.bullet | 0;
      var bMax = G.extMode === 'control'
        ? (extCfg.bulletMax != null ? extCfg.bulletMax : 4)
        : (G.extMode === 'escort'
          ? (me.alien ? (extCfg.ambushBulletMax != null ? extCfg.ambushBulletMax : 2) : (extCfg.bulletMax != null ? extCfg.bulletMax : 2))
          : (G.bioMode ? ((me._brawlEvo | 0) >= 3 ? 2 : 1) : (G.brawlMode ? 2 : 0)));
      var shCD = Math.max(0, me._shotCD || me.shotCD || 0);
      var shMax = (S.SHOT && S.SHOT.cooldown) || 1.2;

      if (G.extMode === 'escort' && bMax > 0 && bCur < bMax && (me._bulletRegenT || 0) > 0) {
        shCD = Math.max(0, me._bulletRegenT || 0);
        shMax = me.alien
          ? (extCfg.ambushBulletRegenSec != null ? extCfg.ambushBulletRegenSec : 5)
          : (extCfg.bulletRegenSec != null ? extCfg.bulletRegenSec : 5);
      }

      if (!me.alien || bCur > 0 || bMax > 0 || shCD > 0) {
        items.push({
          id: 'shoot',
          tag: '枪',
          cd: shCD,
          cdMax: Math.max(0.1, shMax),
          ready: aliveReady && shCD <= 0 && bCur > 0,
          count: bCur > 0 ? String(bCur) : '',
          accent: SKPal.sand,
          prio: 20
        });
      }
    }

    /* 2. 出刀 / 飞刀 / 袭击（内鬼） */
    if (me.alien && !(G.bioMode && me._brawlUlt) && G.extMode !== 'control' && G.extMode !== 'demolition') {
      if (G.brawlMode || G.bioMode) {
        var thCD = Math.max(0, me._brawlThrowCD || 0);
        var thMax = BRW.alienThrowCD || 8;
        items.push({
          id: 'throw_knife',
          tag: '刀',
          cd: thCD,
          cdMax: Math.max(0.1, thMax),
          ready: aliveReady && thCD <= 0,
          accent: SKPal.red,
          prio: 15
        });
      } else {
        var lock = getKnifeLockLeft(G, S);
        var kCount = me.knife | 0;
        var kMaxCD = (G.extMode === 'escort' && extCfg.knifeCooldownSec != null)
          ? extCfg.knifeCooldownSec
          : ((S.KNIFE && S.KNIFE.cooldown) || 60);
        var kLockMax = (S.KNIFE && S.KNIFE.startLock) || 15;
        var kCD = 0;
        var kCDMax = kMaxCD;
        if (kCount >= 1 && lock > 0) {
          kCD = lock;
          kCDMax = Math.max(lock, kLockMax);
        } else if (kCount < 1) {
          kCD = Math.max(0, me.knifeCD || 0);
          kCDMax = Math.max(kCD, kMaxCD);
        }
        items.push({
          id: 'knife',
          tag: '刀',
          cd: kCD,
          cdMax: Math.max(0.1, kCDMax),
          ready: aliveReady && kCD <= 0 && kCount >= 1,
          accent: SKPal.red,
          prio: 15
        });
      }
    }

    /* 3. 投掷物（手雷 / 燃烧弹 / 烟雾弹，热点争夺及带投掷物模式） */
    if (G.extMode === 'control' || me._throwType || me._ctrlNades != null || (isRifleMode && (me._nadeAmmo | 0) > 0)) {
      var tType = me._throwType || 'grenade';
      var TH = S.THROWABLES || {};
      var tCfg = TH[tType] || TH.grenade || {};
      var nMax = tCfg.max != null ? tCfg.max : 1;
      var nCur = isRifleMode
        ? (me._nadeAmmo != null ? (me._nadeAmmo | 0) : (me._ctrlNades != null ? (me._ctrlNades | 0) : 0))
        : (me._ctrlNades != null ? (me._ctrlNades | 0) : nMax);
      var nCD = isRifleMode ? 0 : ((nCur <= 0) ? Math.max(0, me._nadeRegenT || 0) : 0);
      var nCDMax = Math.max(0.1, tCfg.regenSec || tCfg.cooldown || 14);
      var tTag = tType === 'molotov' ? '火' : (tType === 'smoke' ? '烟' : '雷');
      var tAcc = tType === 'molotov' ? SKPal.sand : (tType === 'smoke' ? SKPal.n150 : SKPal.sand);
      items.push({
        id: 'throwable',
        tag: tTag,
        cd: nCD,
        cdMax: Math.max(nCD, nCDMax),
        ready: aliveReady && nCur > 0 && nCD <= 0,
        count: nCur > 0 ? String(nCur) : '',
        accent: tAcc,
        prio: 16
      });
    }

    /* 4. 治疗 / 医疗包 */
    var mCur = me.medkit | 0;
    var mCD = 0;
    var mCDMax = 1;
    if (G.brawlMode && !G.bioMode && !me.alien && mCur <= 0 && (me._brawlMedT || 0) > 0) {
      mCD = Math.max(0, me._brawlMedT || 0);
      mCDMax = Math.max(mCD, BRW.medRegenSec || 12);
    }
    if (mCD > 0 || mCur > 0) {
      items.push({
        id: 'medkit',
        tag: '疗',
        cd: mCD,
        cdMax: Math.max(0.1, mCDMax),
        ready: me.alive && mCD <= 0 && mCur > 0,
        count: mCur > 0 ? String(mCur) : '',
        accent: SKPal.greenBright,
        prio: 25
      });
    }

    /* 5. 战术主动技能（冲刺 / 管道冷却） */
    if (me.alien && G.brawlMode && !G.bioMode) {
      var dCD = Math.max(0, me._brawlDashCD || 0);
      var dMax = BRW.alienDashCD || 12;
      items.push({
        id: 'dash',
        tag: '技',
        cd: dCD,
        cdMax: Math.max(0.1, dMax),
        ready: aliveReady && dCD <= 0,
        accent: SKPal.n250,
        prio: 28
      });
    } else if (G.extMode !== 'demolition' && (me.alien || G.extMode === 'control')) {
      var pCD = Math.max(0, me._pipeCD || 0);
      var pMax = G.extMode === 'control'
        ? (extCfg.pipeCooldownSec != null ? extCfg.pipeCooldownSec : 12)
        : ((S.PIPE && S.PIPE.cooldown) || 20);
      if (pCD > 0 || me.alien || G.extMode === 'control') {
        items.push({
          id: 'pipe',
          tag: '技',
          cd: pCD,
          cdMax: Math.max(0.1, Math.max(pCD, pMax)),
          ready: aliveReady && pCD <= 0,
          accent: SKPal.n250,
          prio: 30
        });
      }
    }

    /* 最多显示 4 个核心项：正在冷却中的优先，其余按 prio 升序 */
    if (items.length > 4) {
      items.sort(function (a, b) {
        var ac = a.cd > 0 ? 0 : 1;
        var bc = b.cd > 0 ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return a.prio - b.prio;
      });
      items = items.slice(0, 4);
      items.sort(function (a, b) { return a.prio - b.prio; });
    }
    return items;
  }

  function drawSingleRing(ctx, img, cx, cy, r, item) {
    var cooling = item.cd > 0;
    var ratio = cooling ? Math.max(0, Math.min(1, item.cd / Math.max(0.1, item.cdMax))) : 0;

    ctx.save();
    /* 1. 底盘暗钢圆 */
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = cooling ? 'rgba(8, 12, 18, 0.84)' : (item.ready ? 'rgba(11, 16, 23, 0.62)' : 'rgba(8, 11, 16, 0.48)');
    ctx.fill();

    /* 2. 美术资产工业环形框（未就绪时极简工业钢灰+暗青铜回退） */
    if (img) {
      ctx.save();
      ctx.globalAlpha = cooling ? 0.96 : (item.ready ? 0.66 : 0.36);
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r - 1.2, 0, Math.PI * 2);
      ctx.lineWidth = cooling ? 2.2 : 1.5;
      ctx.strokeStyle = cooling ? SKPal.n400 : (item.ready ? 'rgba(143,134,118, 0.58)' : 'rgba(90, 102, 117, 0.38)');
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 3.0, 0, Math.PI * 2);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = cooling ? 'rgba(143,134,118, 0.62)' : 'rgba(90, 102, 117, 0.24)';
      ctx.stroke();
    }

    /* 3. 冷却中：ctx.arc 扇形遮罩裁剪显示真实剩余比例 + 高亮外弧 */
    if (cooling) {
      var startAng = -Math.PI * 0.5;
      var endAng = startAng + ratio * Math.PI * 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 1.5, startAng, endAng, false);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = 'rgba(143,134,118, 0.26)';
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      if (img) {
        ctx.globalAlpha = 0.45;
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 1.6, startAng, endAng, false);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = item.accent || SKPal.sand;
      ctx.stroke();

      /* 居中清晰剩余秒数 + 底部极简 1 字标识 */
      var secTxt = fmtSec(item.cd);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(r * 0.78) + 'px ui-monospace, Consolas, monospace';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(5, 7, 10, 0.94)';
      ctx.strokeText(secTxt, cx, cy - r * 0.14);
      ctx.fillStyle = SKPal.sandBright;
      ctx.fillText(secTxt, cx, cy - r * 0.14);

      ctx.font = '700 ' + Math.max(8, Math.round(r * 0.56)) + 'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 2.2;
      ctx.strokeText(item.tag, cx, cy + r * 0.48);
      ctx.fillStyle = item.accent || SKPal.sand;
      ctx.fillText(item.tag, cx, cy + r * 0.48);
    } else {
      /* 就绪态：低存在感暗钢环 + 轻微暗青铜高亮，不抢视野 */
      if (item.ready) {
        ctx.beginPath();
        ctx.arc(cx, cy, r - 1.6, 0, Math.PI * 2);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(237,187,99, 0.42)';
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + Math.max(9, Math.round(r * 0.68)) + 'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = 'rgba(5, 7, 10, 0.82)';
      ctx.strokeText(item.tag, cx, cy + 0.5);
      ctx.fillStyle = item.ready ? 'rgba(237,187,99, 0.82)' : 'rgba(138, 148, 163, 0.46)';
      ctx.fillText(item.tag, cx, cy + 0.5);
    }
    ctx.restore();
  }

  function draw(ctx, G, me, sx, sy, s, T) {
    if (!ctx || !G || !me || !me.alive) return;
    if (G.spectMode || G.designMode || G.camView) return;
    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !(s > 0)) return;

    var items = collectSkills(G, me);
    if (!items.length) return;

    var img = getRingImg();
    var diam = Math.max(24, Math.min(30, s * 0.72));
    var r = diam * 0.5;
    /* 紧跟角色本体右侧弧形紧凑排列，不遮挡角色与准星 */
    var anchorX = sx;
    var anchorY = sy - s * 0.46;
    var orbitR = Math.max(22, s * 0.66) + r;
    var n = items.length;
    var step = Math.min(0.56, (diam + 4) / Math.max(20, orbitR));
    var baseAng = -step * (n - 1) * 0.5;

    for (var i = 0; i < n; i++) {
      var ang = baseAng + i * step;
      var cx = anchorX + Math.cos(ang) * orbitR;
      var cy = anchorY + Math.sin(ang) * orbitR;
      drawSingleRing(ctx, img, cx, cy, r, items[i]);
    }
  }

  global.SKPlayerCdRings = {
    draw: draw,
    collectSkills: collectSkills
  };
})(typeof window !== 'undefined' ? window : globalThis);
