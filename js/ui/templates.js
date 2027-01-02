/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 交互 UI
 * truth     : js/ui/templates.js#v3-root
 * verify    : 门禁 DOM 断言
 * flag      : F  (F=现行事实 / N=规范裁定)
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * SKUITemplates · 游戏界面样式与结构模板（返航录V3 · 2026-10-29）
 * -------------------------------------------------------------
 * 职责：   集中存放 `#v3-root` 的 CSS 与 HTML 字符串，供 js/game.js 注入页面。
 * 不变量： · 纯字符串常量，不读 DOM、不执行逻辑；
 *          · 与 js/game.js 的 DOM id 一一对应（改 id 必须同批改这里与 game.js）。
 * 依赖：   无。
 * 对外：   window.SKUITemplates = { CSS, HTML }
 * ============================================================= */
(function (global) {
  'use strict';

  /* 样式已外置至 css/screens/templates.css（由 index.html 统一加载） */
  const CSS = '';

  const HTML = String.raw`<canvas id="cv"></canvas>
<div id="hud">
  <div><span id="pg-lbl">维修</span> <b><span id="pg">0</span> / <span id="pgmax">48</span></b></div>
  <div id="bar"><i id="pgi"></i></div>
  <div id="tm-row">剩余 <b id="tm">120</b> 秒<span id="night-wrap"> · 第 <b id="nt">1</b> 夜 · <b id="pwr">照明正常</b></span></div>
  <div class="surv">存活 <b id="alive">15</b> 人 · <span id="hum-lbl">人类</span> <b id="hum">11</b> · <span id="ali-lbl">内鬼</span> <b id="ali">4</b></div>
  <div>你是 <b id="role">人类</b><span id="dnwrap" class="hide"> · 濒死 <b id="dn">0</b> 人</span></div>
  <div id="personal">任务 <b id="tk">0</b>/4 · 申请单 <b id="ql">0</b> · 待领 <b id="qp">0</b> · 弹 <b id="bl">0</b> · 包 <b id="md">0</b> · 报告 <b id="rp">2</b>/2 · 会议 <b id="mt">0</b>/2<span id="knife-wrap" class="hide"> · 刀 <b id="kf">就绪</b></span><span id="qual-hint" class="hide"> · 回圆桌领取</span></div>
  <div id="tasks"></div>
  <div id="dmgline" class="hide"></div>
  <div id="devline" class="hide">DEV <b>无敌 · 全知</b> · 断言 <b id="inv">0</b> 失败</div>
  <div id="aidiff-line" title="当前 AI 难度组合（设置面板可实时调整）">AI <b id="aidiff-val">敌中/友中</b></div>
</div>
<div id="tip" class="hide"></div>
<div id="brawl-core-hud" aria-label="人类守卫核心状态">
  <span class="bc-title">人类守卫核心</span>
  <span class="bc-main" id="brawl-core-txt">剩余 90s · 存活人类 3 / 击倒 0</span>
</div>
<div id="bio-vs" aria-label="存活人类与僵尸人数对比">
  <div class="bv-main">
    <span class="bv-hum">人类<b id="bio-vs-hum">15</b></span>
    <span class="bv-vs">VS</span>
    <span class="bv-zom"><b id="bio-vs-zom">0</b>僵尸</span>
  </div>
  <div class="bv-sub" id="bio-vs-sub">爆发倒计时 10s</div>
</div>
<div id="tac-hud" class="hide" aria-label="战术状态与技能栏">
  <div class="tac-vitals">
    <div class="tac-hp-row"><span class="tac-hp-lbl" id="tac-hp-lbl">生命</span><span class="tac-hp-val" id="tac-hp-val">存活</span></div>
    <div class="tac-hp-pips" id="tac-hp-pips"></div>
    <div class="tac-res-row">
      <span class="tac-res-item ammo">弹 <b id="tac-ammo">0</b><span id="tac-reload-hint" class="pc-reload-hint hide"><span class="pc-keycap">R</span>换弹</span></span>
      <span class="tac-res-item med">包 <b id="tac-med">0</b></span>
      <span class="tac-res-item qual" id="tac-qual-wrap">单 <b id="tac-qual">0</b></span>
    </div>
  </div>
  <div class="tac-sep"></div>
  <div class="tac-slots" id="tac-slots"></div>
  <div class="tac-sep hide" id="tac-econ-sep"></div>
  <div class="tac-econ hide" id="tac-econ" aria-label="积分与快捷兑换">
    <div class="tac-econ-head"><span class="tac-econ-lbl">战局积分</span><b class="tac-econ-val" id="tac-credits">0</b></div>
    <div class="tac-econ-btns" id="tac-econ-btns">
      <button type="button" class="tac-buy-btn" data-buy="ammo" title="按 Z 购买两个弹匣（100 积分）"><span class="pc-keycap">Z</span>双弹匣 100</button>
      <button type="button" class="tac-buy-btn" data-buy="supplies" title="按 X 补齐伤害道具与战术道具各 1 件（100 积分）"><span class="pc-keycap">X</span>道具补齐 100</button>
      <button type="button" class="tac-buy-btn" data-buy="armor" title="按 C 补齐护甲板：+15 不可回复护盾，最多 2 层（100 积分）"><span class="pc-keycap">C</span>护甲板 100</button>
      <button type="button" class="tac-buy-btn" data-buy="cancel" title="按 V 取消投掷"><span class="pc-keycap">V</span>取消</button>
    </div>
  </div>
</div>
<div id="pc-hint-bar" class="hide" aria-hidden="true">
  <span class="pc-hint-item"><span class="pc-keycap">右键</span>开镜</span>
  <span class="pc-hint-sep">·</span>
  <span class="pc-hint-item"><span class="pc-keycap">G</span>投掷</span>
  <span class="pc-hint-sep">·</span>
  <span class="pc-hint-item"><span class="pc-keycap">R</span>换弹</span>
  <span class="pc-hint-sep">·</span>
  <span class="pc-hint-item"><span class="pc-keycap">B</span>背包</span>
</div>
<div id="pc-context-hint" class="hide" aria-hidden="true">
  <span class="pc-keycap">左键</span> 投掷 <span style="color:rgba(255,255,255,.28)">·</span> <span class="pc-keycap">右键 / V</span> 取消
</div>
<div id="dragtag" class="hide" title="点击或按 X 放下">拖拽中 · 按 X 或点这里放下</div>
<div id="invfail" class="hide"></div>
<div id="dev" class="hide">
  <div class="dt"><span>DEV · 全知总览</span><span class="dt2">F2 关闭 · 攻击与驱逐对你无效 · 尸体信息显示凶手 · 每人资源见卡片</span></div>
  <div id="dev-rows"></div>
</div>

<div id="body" class="ov hide"><div class="card">
  <h2 id="b-t">尸检记录</h2><div class="sub" id="b-s"></div>
  <div id="b-rows"></div>
  <div class="bd-note" id="b-note">查看只取证；点物资栏领取。</div>
  <div class="btns"><button class="p" id="b-close">关闭 (X / Esc)</button></div>
</div></div>

<div id="pipe" class="ov hide"><div class="card pipe-card">
  <h2>地道 · 选择出口</h2><div class="sub" id="pipe-sub">选择要去的那一端</div>
  <div class="pipe-list" id="pipe-list"></div>
  <div class="btns"><button id="pipe-cancel">取消</button></div>
</div></div>

<div id="sabot" class="ov hide"><div class="card pipe-card">
  <h2>破坏 · 选择目标舱室</h2><div class="sub" id="sabot-sub">每夜一次 · 抵达目标舱室后损毁设备 · 40 秒内未修复则维修进度 -3</div>
  <div class="pipe-list" id="sabot-list"></div>
  <div class="btns"><button id="sabot-cancel">取消</button></div>
</div></div>

<div id="wheel" class="ov hide"><div class="wheel-card">
  <div class="wheel-title">选择交互</div>
  <div id="wheel-opts"></div>
  <div class="wheel-sub">数字键 / 点击选择 · ESC 取消</div>
</div></div>

<div id="cam" class="ov hide"><div class="cam-panel">
  <div class="cam-head">
    <div><span class="cam-title">全船监控</span> <span class="cam-sub">CCTV · 10 路画面</span></div>
    <div class="cam-right"><span id="cam-state">● 信号正常</span><span id="cam-meta"></span></div>
  </div>
  <canvas id="camcv" width="1080" height="620"></canvas>
  <div class="cam-foot"><span>画面只显示在场人员与倒地者，不显示身份 · 配电室拉闸会切断全部信号</span>
    <button id="cam-close">关闭 (V / Esc)</button></div>
</div></div>

<div id="meet" class="ov hide"><div class="mtg">
  <div class="col say">
    <div class="ch">发言</div>
    <div class="say-wrap">
      <div id="m-say"></div>
      <button id="m-new" title="有新发言，点击跳到最新">↓ 新消息</button>
    </div>
    <div id="m-tpl" class="hide">
      <div class="tpl-row">
        <select id="m-tpl-target" title="指定玩家"></select>
        <select id="m-tpl-room" title="指定舱室"></select>
        <select id="m-tpl-when" title="口供时段">
          <option value="">不指定时段</option>
          <option value="recent">刚才</option>
          <option value="night">整晚</option>
        </select>
      </div>
      <div id="m-tpl-btns">
        <button data-tpl="accuse">怀疑</button>
        <button data-tpl="vote">投他</button>
        <button data-tpl="support">作证</button>
        <button data-tpl="wronglead">他反复带节奏</button>
        <button data-tpl="grateful">我为他背过书</button>
        <button data-tpl="pipe">看见钻管道</button>
        <button data-tpl="red">看见红光</button>
        <button data-tpl="knife">看见出刀</button>
        <button data-tpl="sabotage">看见破坏设备</button>
        <button data-tpl="bot">看见机器人停摆</button>
        <button data-tpl="breaker">看见拉闸</button>
        <button data-tpl="where">我在…</button>
        <button data-tpl="deny">不是我</button>
      </div>
      <div class="tpl-hint">先选对象 / 舱室，再点模板；模板会直接发出，并按规则进入 AI 的证据与发言链。「看见钻管道」只会在真正有管道口的舱室附带地点；证据模板不选舱室就不声称地点。「我在… / 不是我」不选舱室时用你当前所在舱室，时段（刚才 / 整晚）只作用于这两项口供。</div>
    </div>
    <div class="inp"><input id="m-text" placeholder="自由发言，回车发送"><button id="m-send">发送</button></div>
  </div>
  <div class="col mid">
    <h2 id="m-title">紧急会议</h2>
    <div class="sub" id="m-sub"></div>
    <div id="m-rows">
      <div class="row"><span>报告地点</span><b id="m-room">—</b></div>
      <div class="row"><span>发起报告</span><b id="m-by">—</b></div>
      <div class="row"><span id="m-vic-l">伤者</span><b id="m-vic">—</b></div>
    </div>
    <div class="row"><span>阶段</span><b id="m-ph">讨论</b></div>
    <div class="btns"><button id="m-skip">跳过讨论</button></div>
  </div>
  <div class="col vote">
    <div class="ch">投票</div>
    <div class="who" id="m-who"></div>
    <button id="m-skip-vote" class="vote-skip hide" title="结束剩余投票时间；已选目标保留，未选视为弃权">跳过投票</button>
    <div id="m-tally"></div>
  </div>
</div></div>

<div id="end" class="ov hide"><div class="card" data-outcome="win">
  <div class="end-head">
    <div class="end-title-wrap">
      <div class="end-title-row">
        <h2 id="e-t">结束</h2>
        <span id="e-meta"></span>
      </div>
      <div class="sub" id="e-s"></div>
    </div>
    <div id="e-score-hero" class="end-score-hero"></div>
  </div>
  <div class="end-body">
    <div id="e-score" class="end-board"></div>
    <div id="e-post-report" class="end-post-report">
      <div class="end-post-col end-post-left">
        <div class="end-panel" id="e-team-cmp-box">
          <div class="end-panel-hdr"><span>团队对比</span><em id="e-team-cmp-sub">TEAM COMPARISON</em></div>
          <div id="e-team-cmp" class="end-cmp-list"></div>
        </div>
        <div class="end-panel" id="e-my-card-box">
          <div class="end-panel-hdr"><span>我的战报</span><em id="e-my-rank-tag">PERSONAL REPORT</em></div>
          <div id="e-my-card" class="end-my-card"></div>
        </div>
      </div>
      <div class="end-post-col end-post-right">
        <div class="end-panel" id="e-mvp-box">
          <div class="end-panel-hdr"><span>MVP 焦点</span><em id="e-mvp-sub">MOST VALUABLE</em></div>
          <div id="e-mvp-card" class="end-mvp-card"></div>
        </div>
        <div class="end-panel end-timeline-panel" id="e-timeline-box">
          <div class="end-panel-hdr"><span>本局关键事件流</span><em id="e-tl-hint">点击节点跳转复盘</em></div>
          <div id="e-timeline" class="end-timeline"></div>
        </div>
      </div>
    </div>
    <div id="e-deduct-extra" class="end-deduct-extra">
      <div class="eblk"><div class="eh">本局身份</div><div id="e-ids" class="etbl"></div></div>
      <div class="eblk"><div class="eh">谁投了谁</div><div id="e-votes" class="etbl"></div></div>
    </div>
  </div>
  <div class="btns end-foot">
    <div class="end-foot-sec">
      <button class="end-btn" id="e-lobby">返回大厅</button>
      <button class="end-btn" id="e-save">导出回放</button>
      <button class="end-btn" id="e-rep">复盘</button>
      <button class="end-btn end-btn-ghost" id="e-feedback">提交反馈</button>
    </div>
    <button class="p end-btn-primary" id="e-r">再来一局</button>
  </div>
</div></div>

<div id="pause" class="ov hide"><div class="card pause-card">
  <div class="pause-head">
    <span class="pause-kicker">TACTICAL PAUSE · 战术暂停</span>
    <h2>已暂停</h2>
    <div class="sub">单机模式 · 夜里的倒计时和 AI 都已冻结</div>
  </div>
  <div class="pause-rows">
    <div class="row"><span>继续游戏</span><b>ESC / P</b></div>
    <div class="row"><span>当前进度</span><b id="p-info">—</b></div>
    <div class="row"><span>AI 难度</span><b id="p-aidiff">敌中 / 友中</b></div>
    <div class="row"><span>版本</span><b data-version>返航录V1.0</b></div>
  </div>
  <div class="pause-acts">
    <button class="p pause-resume" id="p-resume">继 续 游 戏</button>
    <div class="pause-grid">
      <button id="p-set">设置</button>
      <button id="p-feedback">提交反馈</button>
      <button id="p-restart">重开本局</button>
      <button id="p-exit">退出到开始页</button>
    </div>
  </div>
</div></div>`;

  global.SKUITemplates = Object.freeze({ CSS: CSS, HTML: HTML });
})(typeof window !== 'undefined' ? window : globalThis);
