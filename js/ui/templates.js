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

  const CSS = String.raw`html,body,#v3-root,#v3-root *{-webkit-text-size-adjust:none;text-size-adjust:none;max-height:999999px}
  html,body{margin:0;height:100%;background:#07090C;overflow:hidden;
    font-family:system-ui,"Microsoft YaHei",sans-serif;color:#E5E7EB}
  #cv{display:block;width:100vw;height:100vh}
  #hud{position:fixed;left:14px;top:12px;font-size:12.5px;line-height:1.75;
    background:linear-gradient(rgba(14,18,24,.84),rgba(10,13,18,.92)),url('assets/ui/hud-dock-plate.webp') center/cover no-repeat;
    border:1px solid #5C4321;border-left:3px solid #D4A862;border-radius:2px;
    padding:9px 12px;min-width:196px}
  #hud::after{content:"";position:absolute;top:2px;right:2px;width:18px;height:18px;
    background:url('assets/ui/frame-corner-plate.webp') center/contain no-repeat;opacity:.65;pointer-events:none}
  #hud b{color:#E0B66E;font-weight:500}
  #bar{height:6px;background:#2B333E;border-radius:0;margin:5px 0 7px;overflow:hidden}
  #bar i{display:block;height:100%;background:linear-gradient(90deg,#B88B4A,#E2AE55);width:0}
  #tip{display:none !important}
  /* 生化模式顶部居中人类 VS 僵尸人数对比（替代左上角信息面板） */
  #bio-vs{display:none;position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:4;
    flex-direction:column;align-items:center;justify-content:center;min-width:240px;padding:7px 22px 6px;
    background:linear-gradient(rgba(14,18,24,.9),rgba(10,13,18,.94)),url('assets/ui/hud-dock-plate.webp') center/cover no-repeat;
    border:1px solid #5C4321;border-top:2px solid #D4A862;border-radius:2px;
    box-shadow:0 6px 20px rgba(0,0,0,.45);pointer-events:none;user-select:none;font-variant-numeric:tabular-nums}
  #bio-vs .bv-main{display:flex;align-items:baseline;gap:14px;font-size:14px;font-weight:600;letter-spacing:1px}
  #bio-vs .bv-main b{font-size:24px;font-weight:800;margin:0 4px;font-family:ui-monospace,Consolas,monospace}
  #bio-vs .bv-hum{color:#CBD5E1}
  #bio-vs .bv-zom{color:#FF7B72}
  #bio-vs .bv-vs{color:#F0C674;font-size:16px;font-weight:800;letter-spacing:1px}
  #bio-vs .bv-sub{margin-top:2px;font-size:11px;color:#A9B4C2;letter-spacing:.5px}
  /* 人类守卫核心顶部常驻倒计时：与生化/爆破/护送顶部条同一套暗钢底板风格 */
  #brawl-core-hud{display:none;position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:4;
    align-items:center;justify-content:center;gap:10px;min-width:260px;padding:8px 22px 7px;
    background:linear-gradient(var(--cfg-veil-strong),var(--cfg-veil-strong)),url('assets/ui/hud-dock-plate.webp') center/cover no-repeat;
    border:1px solid var(--bronze-dark);border-top:2px solid var(--border-bright);border-radius:var(--radius-edge);
    box-shadow:var(--shadow-panel);pointer-events:none;user-select:none;font-variant-numeric:tabular-nums}
  #brawl-core-hud .bc-title{color:var(--bronze-bright);font-size:13px;font-weight:700;letter-spacing:1px}
  #brawl-core-hud .bc-main{color:var(--text-primary);font-size:12.5px;font-weight:600}
  /* 底部居中工业战术技能与状态栏（挂载 status-hud-plate.webp 美术底板 + cd-ring-frame.webp 槽位环框） */
  #tac-hud{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:4;
    display:flex;align-items:stretch;gap:10px;padding:7px 12px;
    background:url('assets/ui/status-hud-plate.webp') center/100% 100% no-repeat,linear-gradient(180deg,rgba(17,21,28,.95),rgba(10,13,18,.97));
    background-size:100% 100%,100% 100%;
    border:1px solid #5C4321;border-top:2px solid #B88B4A;border-radius:2px;
    box-shadow:0 8px 24px rgba(5,7,10,.78);pointer-events:none;user-select:none}
  #tac-hud.hide{display:none}
  html[data-mobile="1"] #tac-hud{display:none !important}
  .tac-vitals{display:flex;flex-direction:column;justify-content:center;gap:7px;min-width:118px;padding-right:2px}
  .tac-hp-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;line-height:1}
  .tac-hp-lbl{color:#9AA6B4;letter-spacing:1px;font-weight:600;font-size:10px}
  .tac-hp-val{color:#E0B66E;font:700 11.5px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .tac-hp-val.danger{color:#E06055}
  .tac-hp-pips{display:flex;gap:3px;height:6px}
  .tac-hp-pip{flex:1;min-width:10px;background:#2B333E;border:1px solid #3C4654}
  .tac-hp-pip.on{background:#C8A252;border-color:#E0B66E}
  .tac-hp-pip.low{background:#C9443A;border-color:#E06055}
  .tac-res-row{display:flex;align-items:center;gap:8px;font-size:10.5px;color:#9CA3AF;line-height:1;margin-top:4px}
  .tac-res-item{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
  .tac-res-item b{color:#E5E7EB;font:700 11px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .tac-res-item.ammo b{color:#E0B66E}
  .tac-res-item.med b{color:#C8D8A8}
  .tac-res-item.qual b{color:#CBD5E1}
  .tac-sep{width:1px;background:#2B333E;align-self:stretch;margin:2px 0}
  .tac-slots{display:flex;align-items:center;gap:6px}
  .tac-slot{position:relative;width:54px;height:54px;box-sizing:border-box;
    background:url('assets/ui/cd-ring-frame.webp') center/100% 100% no-repeat,#151A22;
    background-size:100% 100%;
    border:1px solid #2B333E;border-radius:2px;overflow:hidden;
    display:flex;flex-direction:column;align-items:center;justify-content:center}
  .tac-slot.ready{border-color:var(--steel-mid);box-shadow:none}
  .tac-slot.active{border-color:var(--bronze-bright);background-color:var(--holo-15);box-shadow:inset 0 0 0 1px var(--border-active)}
  .tac-slot.cooling{border-color:#5A6675}
  .tac-slot.empty{border-color:#2B333E;opacity:.52}
  .tac-key{position:absolute;left:2px;top:2px;z-index:4;padding:1px 3px;
    background:rgba(7,9,12,.88);border:1px solid #2B333E;border-radius:0;
    color:#9AA6B4;font:700 8.5px/1 ui-monospace,Consolas,monospace;letter-spacing:0}
  .tac-slot.ready .tac-key{color:var(--steel-light);border-color:var(--steel-dark)}
  .tac-slot.active .tac-key{color:var(--bronze-bright);border-color:var(--bronze-dark)}
  .tac-cnt{position:absolute;right:2px;top:2px;z-index:4;padding:1px 3px;
    background:rgba(7,9,12,.88);color:#F3DFB8;
    font:700 8.5px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .tac-cnt.hide{display:none}
  .tac-ico{width:22px;height:22px;margin-top:5px;color:#CBD5E1;display:flex;align-items:center;justify-content:center}
  .tac-slot.ready .tac-ico{color:var(--steel-light)}
  .tac-slot.active .tac-ico{color:var(--text-bright)}
  .tac-ico svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:square;stroke-linejoin:miter}
  .tac-ico img{width:22px;height:22px;object-fit:contain;display:block;pointer-events:none}
  .tac-lbl{margin-top:2px;font-size:9.5px;line-height:1;color:#9CA3AF;letter-spacing:.5px;white-space:nowrap}
  #tac-slots.z-slots .tac-slot{width:66px}
  #tac-slots.z-slots .tac-lbl{font-size:9.5px;letter-spacing:0}
  .tac-slot.ready .tac-lbl{color:var(--text-secondary)}
  .tac-slot.active .tac-lbl{color:var(--bronze-bright)}
  /* 试点模式：右侧紧凑工业积分余额与一键快捷兑换微按钮 */
  .tac-econ{display:flex;flex-direction:column;justify-content:center;gap:4px;min-width:168px;padding-top:5px;pointer-events:auto}
  .tac-econ.hide,.tac-sep.hide{display:none}
  .tac-econ-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:10.5px;line-height:1;padding-top:2px}
  .tac-econ-lbl{color:#9AA6B4;letter-spacing:.8px;font-weight:600}
  .tac-econ-val{color:#E0B66E;font:700 12.5px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .tac-econ-btns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}
  .tac-buy-btn{padding:3px 5px;font:600 9.5px/1.15 ui-monospace,Consolas,system-ui,sans-serif;
    background:#12161D;color:#6E7887;border:1px solid #262D38;border-radius:1px;
    cursor:not-allowed;white-space:nowrap;text-align:center;transition:border-color .12s,background .12s,color .12s}
  .tac-buy-btn.can-buy{background:#231B11;color:#E6C27A;border-color:#7A5B2E;cursor:pointer}
  .tac-buy-btn.can-buy:hover{background:#322616;border-color:#D4A862;color:#FFF1CE}
  .tac-buy-btn:disabled{opacity:.58;cursor:not-allowed}
  /* 单顺时针扇形冷却圈（conic-gradient + 居中剩余秒数，绝不叠加第二进度条） */
  .tac-cd-sweep{position:absolute;inset:0;z-index:2;pointer-events:none;display:none;
    background:conic-gradient(from 0deg,rgba(7,9,12,.82) 0deg var(--cd-deg,0deg),rgba(7,9,12,0) var(--cd-deg,0deg) 360deg)}
  .tac-cd-num{position:absolute;inset:0;z-index:3;pointer-events:none;display:none;
    align-items:center;justify-content:center;
    font:700 13.5px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;
    color:#F3DFB8;text-shadow:0 1px 3px #07090C,0 0 6px rgba(7,9,12,.95)}
  .tac-slot.cooling .tac-cd-sweep{display:block}
  .tac-slot.cooling .tac-cd-num{display:flex}
  #tasks{margin-top:8px;border-top:1px solid #2B333E;padding-top:7px;font-size:11.5px}
  #qual-hint{color:#E0B66E;font-weight:600}
  #tasks .th{color:#9CA3AF;letter-spacing:1.5px;font-size:10.5px;margin-bottom:3px}
  #tasks .tr{display:flex;gap:6px;align-items:baseline;padding:2px 0;color:#C4CCD6;line-height:1.45}
  #tasks .tr .no{color:#646E7A;font-variant-numeric:tabular-nums;min-width:15px}
  #tasks .tr .tag{flex:0 0 auto;font-size:9.5px;padding:0 4px;border-radius:0;border:1px solid #5A6675;color:#9AA6B4}
  #tasks .tr.hard .tag{color:#FF9A90;border-color:#7A3530;background:rgba(90,28,26,.35)}
  #tasks .tr.normal .tag{color:#CBD5E1;border-color:#5A6675;background:rgba(43,51,62,.48)}
  #tasks .tr .loc{color:#E0B66E}
  #tasks .tr .nm{color:#E5E7EB;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #tasks .tr.now{background:rgba(212,168,98,.10);border-radius:0;padding-left:2px}
  #tasks .tr.done{opacity:.42}
  #tasks .tr.done .nm{text-decoration:line-through}
  /* 设计者纯净模式：26 个任务点全列出来，必须可滚动，否则把左半屏盖满 */
  #tasks.design{max-height:42vh;overflow-y:auto;scrollbar-width:thin}
  #tasks.design .th{color:#E0B66E}
  .ov{position:fixed;inset:0;background:rgba(5,7,10,.88);display:flex;
    align-items:center;justify-content:center}
  .card{position:relative;background:linear-gradient(rgba(14,18,24,.86),rgba(10,13,18,.94)),url('assets/ui/panel-steel-bg.webp') repeat;
    background-size:auto,256px 256px;border:1px solid #5C4321;border-radius:2px;padding:22px 26px;
    min-width:min(420px,92vw);max-width:min(560px,94vw);max-height:90dvh;overflow-y:auto;
    box-shadow:0 16px 48px rgba(0,0,0,.78)}
  .card::before{content:"";display:block;height:8px;margin:-22px -26px 14px;
    background:url('assets/ui/frame-bronze-bar.webp') center/cover no-repeat;border-bottom:1px solid #5C4321}
  .card h2{margin:0 0 4px;font-size:16px;font-weight:500;color:#E5E7EB}
  .card .sub{color:#9CA3AF;font-size:12px;margin-bottom:14px}
  .row{display:flex;justify-content:space-between;padding:7px 0;border-top:1px solid #2B333E;font-size:13px}
  .row span:first-child{color:#9CA3AF}
  .row b{color:#E0B66E;font-weight:500}
  .btns{margin-top:16px;display:flex;gap:10px;flex-wrap:wrap}
  /* 结算页全屏工业战报：100% 真全屏视口 + 顶边零黑条 + 顶/中/底三段式 + 压过 #fps-hud + 预留背景图槽位 */
  body:has(#end:not(.hide):not([hidden])) #fps-hud{display:none !important}
  #end{position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;
    display:flex;flex-direction:column;overflow:hidden;
    border-radius:0;clip-path:none;box-sizing:border-box;z-index:10006;background:#0A0E14}
  #end[hidden],#end.hide{display:none !important}
  #end .card{flex:1 1 auto;width:100%;height:100%;max-width:none;max-height:none;min-width:0;margin:0;padding:0;
    display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;
    --end-bg-img:none; /* 预留背景图槽位：放置 assets/ui/end-bg.webp 后设 url('assets/ui/end-bg.webp')，缺失时零 404 平滑回退 */
    background:#0A0E14;
    background-image:linear-gradient(180deg,rgba(14,19,27,.92) 0%,rgba(8,11,16,.96) 100%),var(--end-bg-img),url('assets/ui/panel-steel-bg.webp');
    background-repeat:no-repeat,no-repeat,repeat;background-size:auto,cover,256px 256px;background-position:center,center,0 0;
    border:none;border-radius:0;clip-path:none;box-shadow:none}
  #end .card::before{display:none;content:none}
  #end .card::after{content:"";position:absolute;top:6px;right:10px;width:44px;height:44px;pointer-events:none;opacity:.28;
    background:url('assets/ui/frame-corner-plate.webp') center/contain no-repeat}
  #end .end-head{flex:0 0 auto;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px 20px;
    width:100%;min-width:0;margin:0;box-sizing:border-box;
    padding:12px clamp(16px,3vw,36px) 11px;border-top:2px solid #B88B4A;border-bottom:1px solid #2B333E;
    background:linear-gradient(90deg,rgba(26,33,44,.82) 0%,rgba(14,18,24,.55) 65%,rgba(22,28,38,.78) 100%)}
  #end .card[data-outcome="win"] .end-head{border-top-color:#E0B66E;border-bottom-color:rgba(212,168,98,.48);
    background:linear-gradient(90deg,rgba(72,52,22,.56) 0%,rgba(16,20,28,.62) 60%,rgba(22,28,38,.76) 100%)}
  #end .card[data-outcome="lose"] .end-head{border-top-color:#D9534F;border-bottom-color:rgba(196,68,58,.46);
    background:linear-gradient(90deg,rgba(78,24,24,.54) 0%,rgba(16,20,28,.62) 60%,rgba(22,28,38,.76) 100%)}
  #end .card[data-outcome="draw"] .end-head{border-top-color:#5A91CD;border-bottom-color:rgba(90,145,205,.46);
    background:linear-gradient(90deg,rgba(28,48,74,.54) 0%,rgba(16,20,28,.62) 60%,rgba(22,28,38,.76) 100%)}
  #end .end-title-wrap{min-width:0}
  #end .end-title-row{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
  #end #e-t{margin:0;font-size:clamp(22px,2.4vw,30px);font-weight:700;letter-spacing:2px;line-height:1.15;color:#E5E7EB}
  #end .card[data-outcome="win"] #e-t{color:#F3D28A}
  #end .card[data-outcome="lose"] #e-t{color:#FF8B80}
  #end .card[data-outcome="draw"] #e-t{color:#93C5FD}
  #end #e-meta{font-size:12px;color:#9AA6B4;letter-spacing:.6px;font-variant-numeric:tabular-nums;white-space:nowrap}
  #end #e-s{margin:4px 0 0;font-size:12.5px;color:#B8C2CE;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-score-hero{display:flex;align-items:baseline;justify-content:flex-end;gap:12px;
    font-variant-numeric:tabular-nums;white-space:nowrap}
  #end .end-sc-team{display:inline-flex;align-items:baseline;gap:7px;font-size:13px;font-weight:600;letter-spacing:1px}
  #end .end-sc-team b{font-size:clamp(24px,2.8vw,34px);line-height:1;font-weight:700}
  #end .end-sc-blue{color:#7CC0FF}
  #end .end-sc-red{color:#FF8075}
  #end .end-sc-gold{color:#F3D28A}
  #end .end-sc-sep{font-size:22px;color:#64748B;font-weight:600}
  #end .end-sc-kpi{font-size:clamp(16px,1.7vw,21px);font-weight:700;color:#E5E7EB;letter-spacing:.6px}
  #end .end-body{flex:1 1 auto;min-height:0;width:100%;box-sizing:border-box;
    display:flex;flex-direction:column;gap:12px;
    overflow-y:auto;overflow-x:hidden;padding:12px clamp(16px,3vw,36px);scrollbar-width:thin}
  #end .end-board{flex:0 0 auto;display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box}
  #end .end-dual-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start;
    width:100%;max-width:100%;min-width:0;box-sizing:border-box}
  #end .end-team-box{background:rgba(12,16,22,.82);border:1px solid #263140;border-radius:2px;
    min-width:0;max-width:100%;overflow:hidden;box-sizing:border-box}
  #end .end-team-box.team-a{border-top:2px solid #4A98E8}
  #end .end-team-box.team-b{border-top:2px solid #D9534F}
  #end .end-team-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;
    background:rgba(20,27,36,.88);border-bottom:1px solid #263140;font-size:12px;font-weight:600;letter-spacing:.8px;
    min-width:0;white-space:nowrap}
  #end .end-team-box.team-a .end-team-hdr{color:#7CC0FF}
  #end .end-team-box.team-b .end-team-hdr{color:#FF8A80}
  #end .end-team-stat{color:#9AA6B4;font-weight:500;font-size:11.5px;font-variant-numeric:tabular-nums}
  #end .end-tbl{width:100%;table-layout:fixed;border-collapse:collapse;font-size:12px;text-align:left;
    font-variant-numeric:tabular-nums}
  #end .end-tbl thead th{padding:6px 6px;color:#8EA0B5;font-weight:600;font-size:11px;letter-spacing:.4px;
    background:rgba(15,20,28,.9);border-bottom:1px solid #263244;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-tbl tbody td{padding:6px 6px;border-bottom:1px solid rgba(42,54,72,.42);color:#D5DCE6;vertical-align:middle}
  #end .end-tbl tbody tr:last-child td{border-bottom:none}
  #end .end-tbl tbody tr.end-row-mvp{background:rgba(245,158,11,.09);box-shadow:inset 3px 0 0 #F59E0B}
  #end .end-tbl tbody tr.end-row-me{background:rgba(224,182,110,.15);box-shadow:inset 3px 0 0 #E0B66E;font-weight:600}
  #end .end-tbl tbody tr.end-row-me td{color:#F8FAFC}
  #end .end-tbl .col-r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  #end .end-tbl .col-c{text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
  #end .end-tbl .col-rank{color:#7D8DA1;white-space:nowrap;font-variant-numeric:tabular-nums}
  #end .end-tbl .col-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-tbl .col-score{color:#F0C674;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
  #end .end-tbl .col-extra{color:#9BA8B8;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-dual-grid .end-tbl th:nth-child(1),#end .end-dual-grid .end-tbl td:nth-child(1){width:7%}
  #end .end-dual-grid .end-tbl th:nth-child(2),#end .end-dual-grid .end-tbl td:nth-child(2){width:35%}
  #end .end-dual-grid .end-tbl th:nth-child(3),#end .end-dual-grid .end-tbl td:nth-child(3){width:13%}
  #end .end-dual-grid .end-tbl th:nth-child(4),#end .end-dual-grid .end-tbl td:nth-child(4){width:16%}
  #end .end-dual-grid .end-tbl th:nth-child(5),#end .end-dual-grid .end-tbl td:nth-child(5){width:15%}
  #end .end-dual-grid .end-tbl th:nth-child(6),#end .end-dual-grid .end-tbl td:nth-child(6){width:14%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(1),#end .end-board > .end-team-box > .end-tbl td:nth-child(1){width:5%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(2),#end .end-board > .end-team-box > .end-tbl td:nth-child(2){width:24%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(3),#end .end-board > .end-team-box > .end-tbl td:nth-child(3){width:10%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(4),#end .end-board > .end-team-box > .end-tbl td:nth-child(4){width:10%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(5),#end .end-board > .end-team-box > .end-tbl td:nth-child(5){width:11%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(6),#end .end-board > .end-team-box > .end-tbl td:nth-child(6){width:10%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(7),#end .end-board > .end-team-box > .end-tbl td:nth-child(7){width:20%}
  #end .end-board > .end-team-box > .end-tbl th:nth-child(8),#end .end-board > .end-team-box > .end-tbl td:nth-child(8){width:10%}
  #end .end-badge{display:inline-block;margin-left:5px;padding:1px 5px;border-radius:2px;font-size:10px;
    font-weight:700;line-height:1.35;letter-spacing:.3px;vertical-align:1px}
  #end .end-badge-me{background:rgba(224,182,110,.24);border:1px solid #D4A862;color:#F8E1AC}
  #end .end-badge-mvp{background:rgba(245,158,11,.22);border:1px solid #F59E0B;color:#FCD34D}
  #end .end-badge-title{background:rgba(90,102,117,.22);border:1px solid #475569;color:#CBD5E1;font-weight:500}
  #end .end-deduct-extra{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:0;
    width:100%;max-width:100%;min-width:0;box-sizing:border-box}
  /* 下半区战后战报与复盘区（flex:1 填满空白） */
  #end .end-post-report{flex:1 1 auto;min-height:190px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;
    align-items:stretch;width:100%;max-width:100%;min-width:0;box-sizing:border-box}
  #end .end-post-col{display:flex;flex-direction:column;gap:12px;min-height:0;min-width:0}
  #end .end-panel{background:rgba(12,16,22,.84);border:1px solid #263140;border-radius:2px;padding:10px 12px;
    display:flex;flex-direction:column;gap:8px;min-width:0;box-sizing:border-box}
  #end .end-panel-hdr{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
    padding-bottom:6px;border-bottom:1px solid rgba(42,54,72,.68);font-size:12px;font-weight:600;color:#E0B66E;letter-spacing:.8px}
  #end .end-panel-hdr em{font-style:normal;font-size:10.5px;font-weight:500;color:#7D8DA1;letter-spacing:.6px;font-family:ui-monospace,Consolas,monospace}
  #end .end-cmp-list{display:flex;flex-direction:column;gap:7px}
  #end .end-cmp-row{display:grid;grid-template-columns:56px minmax(0,1fr) 56px;align-items:center;gap:8px;font-size:11.5px;font-variant-numeric:tabular-nums}
  #end .end-cmp-val-a{color:#7CC0FF;font-weight:700;text-align:right;white-space:nowrap}
  #end .end-cmp-val-b{color:#FF8A80;font-weight:700;text-align:left;white-space:nowrap}
  #end .end-cmp-mid{display:flex;flex-direction:column;gap:3px;min-width:0}
  #end .end-cmp-lbl{text-align:center;font-size:10.5px;color:#9AA6B4;letter-spacing:.4px;line-height:1.1}
  #end .end-cmp-bar{display:flex;height:7px;background:rgba(24,32,44,.9);border:1px solid rgba(58,72,92,.55);border-radius:1px;overflow:hidden}
  #end .end-cmp-fill-a{background:linear-gradient(90deg,#2F7AD4,#60A5FA);height:100%;transition:width .25s ease}
  #end .end-cmp-fill-b{background:linear-gradient(90deg,#F87171,#C9443A);height:100%;transition:width .25s ease}
  #end #e-my-card-box{flex:1 1 auto}
  #end .end-my-card{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;justify-content:space-between}
  #end .end-my-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
  #end .end-kpi{background:rgba(18,24,33,.88);border:1px solid rgba(46,60,78,.72);border-radius:2px;padding:7px 8px;
    display:flex;flex-direction:column;gap:2px;min-width:0}
  #end .end-kpi span{font-size:10px;color:#8EA0B5;letter-spacing:.4px;white-space:nowrap}
  #end .end-kpi b{font-size:15px;font-weight:700;color:#F1F5F9;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-kpi.gold b{color:#F3D28A}
  #end .end-medals{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  #end .end-medal{padding:2px 8px;font-size:11px;font-weight:600;border-radius:2px;
    background:rgba(212,168,98,.16);border:1px solid rgba(212,168,98,.52);color:#F6D794}
  #end .end-medal-muted{background:rgba(51,65,85,.35);border-color:#334155;color:#94A3B8;font-weight:500}
  #end .end-mvp-card{display:flex;align-items:center;gap:12px;min-width:0}
  #end .end-mvp-ava{flex:0 0 46px;width:46px;height:46px;border-radius:3px;display:flex;align-items:center;justify-content:center;
    font:700 16px/1 ui-monospace,Consolas,monospace;color:#0A0E14;border:2px solid #F59E0B;
    box-shadow:0 0 14px rgba(245,158,11,.28)}
  #end .end-mvp-info{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px}
  #end .end-mvp-name{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:14.5px;font-weight:700;color:#F8FAFC}
  #end .end-mvp-stats{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:11.5px;color:#B8C2CE;font-variant-numeric:tabular-nums}
  #end .end-mvp-stats b{color:#F3D28A;font-weight:700;margin-left:3px}
  #end .end-timeline-panel{flex:1 1 auto;min-height:110px;overflow:hidden}
  #end .end-timeline{flex:1 1 auto;min-height:0;max-height:210px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;
    padding-right:4px;scrollbar-width:thin}
  #end .end-tl-item{display:grid;grid-template-columns:48px 42px minmax(0,1fr);align-items:center;gap:8px;
    width:100%;padding:5px 8px;text-align:left;background:rgba(18,24,33,.78);border:1px solid rgba(42,54,72,.68);
    border-radius:2px;color:#D5DCE6;font-size:11.5px;cursor:pointer;box-sizing:border-box;
    transition:border-color .12s ease,background-color .12s ease}
  #end .end-tl-item:hover{background:rgba(30,40,54,.92);border-color:#B88B4A;color:#F8FAFC}
  #end .end-tl-item.active{background:rgba(68,50,22,.45);border-color:#E0B66E}
  #end .end-tl-t{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:#8EA0B5;font-variant-numeric:tabular-nums;white-space:nowrap}
  #end .end-tl-tag{text-align:center;font-size:10px;font-weight:700;padding:1px 4px;border-radius:2px;
    background:rgba(90,102,117,.28);border:1px solid #475569;color:#CBD5E1;white-space:nowrap}
  #end .end-tl-tag.kill{background:rgba(201,68,58,.22);border-color:rgba(201,68,58,.58);color:#FCA5A5}
  #end .end-tl-tag.streak{background:rgba(245,158,11,.22);border-color:rgba(245,158,11,.6);color:#FCD34D}
  #end .end-tl-tag.obj{background:rgba(74,152,232,.22);border-color:rgba(74,152,232,.58);color:#93C5FD}
  #end .end-tl-txt{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #end .end-tl-empty{padding:12px 6px;text-align:center;font-size:11.5px;color:#7D8DA1}
  #end .eblk{margin-top:0;text-align:left;background:rgba(12,16,22,.72);border:1px solid #263140;border-radius:2px;padding:8px 10px;min-width:0}
  #end .eh{font:600 11.5px/1.5 system-ui;color:#9AA6B4;letter-spacing:.8px;margin-bottom:4px}
  #end .etbl{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;font:500 11px/1.55 system-ui}
  #end .etbl .row{width:100%;display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:3px 0}
  #end .end-foot{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
    width:100%;box-sizing:border-box;
    margin:0;padding:12px clamp(16px,3vw,40px);border-top:1px solid #3B3224;
    background:linear-gradient(180deg,rgba(15,19,26,.96) 0%,rgba(10,13,18,.99) 100%)}
  #end .end-foot-sec{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  #end .end-foot button{min-height:36px;padding:8px 16px;font-size:13px;font-weight:500;letter-spacing:.6px;
    border-radius:2px;cursor:pointer;
    transition:background-color 120ms ease,border-color 120ms ease,color 120ms ease,opacity 120ms ease}
  #end .end-foot button.end-btn{background:#161C25;border:1px solid #3A4656;color:#D4DCE6}
  #end .end-foot button.end-btn:hover{background:#212A37;border-color:#8A99AC;color:#F8FAFC}
  #end .end-foot button.end-btn:active{background:#0F141B;border-color:#B88B4A}
  #end .end-foot button.end-btn:disabled{opacity:.42;cursor:not-allowed}
  #end .end-foot button.end-btn-ghost{background:transparent;border-color:#2A3442;color:#9AA6B4}
  #end .end-foot button.end-btn-ghost:hover{background:rgba(30,38,50,.75);border-color:#5A6675;color:#E5E7EB}
  #end .end-foot button.end-btn-primary{min-width:144px;padding:9px 24px;font-size:14px;font-weight:700;letter-spacing:1.4px;
    background:#4D3718;border:1px solid #E0B66E;color:#FFF4D8;box-shadow:0 0 18px rgba(212,168,98,.22)}
  #end .end-foot button.end-btn-primary:hover{background:#66491F;border-color:#F6D794;color:#FFFFFF}
  #end .end-foot button.end-btn-primary:active{background:#3A2911;border-color:#C4964C}
  #end .end-foot button.end-btn-primary:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
  @media (max-width:900px){
    #end{padding:0}
    #end .card{width:100%;height:100%;max-width:none;max-height:none}
    #end .end-head{grid-template-columns:1fr;padding:calc(10px + env(safe-area-inset-top,0px)) calc(14px + env(safe-area-inset-right,0px)) 10px calc(14px + env(safe-area-inset-left,0px));gap:6px}
    #end .end-score-hero{justify-content:flex-start}
    #end .end-body{padding:12px calc(12px + env(safe-area-inset-right,0px)) 12px calc(12px + env(safe-area-inset-left,0px))}
    #end .end-dual-grid,#end .end-deduct-extra,#end .end-post-report{grid-template-columns:1fr;gap:10px}
    #end .end-my-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
    #end .end-foot{padding:10px calc(12px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px))}
    #end .end-foot button.end-btn-primary{flex:1 1 auto}
  }
  .chip{padding:1px 6px;border-radius:2px;background:#151A22;border:1px solid #2B333E;color:#CBD5E1}
  .chip.ali{border-color:#7a3b39;color:#ff9a90}
  .chip.hum{border-color:#5A6675;color:#E5E7EB}
  .chip.dead{opacity:.6}
  .chip.ex{border-color:#B88B4A;color:#E0B66E}
  .mtg{width:100%;margin-top:6px;padding-top:4px;border-top:1px dashed #2B333E;color:#9AA6B4}
  button{background:#151A22;color:#E5E7EB;border:1px solid #2B333E;border-radius:2px;
    padding:8px 14px;font-size:13px;cursor:pointer;font-family:inherit}
  button:hover{background:#1E2530;border-color:#B88B4A}
  button.p{background:#3A2C18;border-color:#D4A862;color:#F3DFB8}
  .who{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .who button{padding:6px 11px;font-size:12.5px}
  /* 2026-11-22：投票名单里的同族队友标注 */
  .who button.vote-mate{background:rgba(46,12,12,.94);border-color:#7A2A2A}
  .who button.vote-mate:hover{background:rgba(70,18,18,.96);border-color:#C9443A}
  .who button.vote-mate .mate-badge{margin-left:6px;color:#E0574F;font-weight:700;font-size:11.5px}
  .vote-skip{width:100%;margin-top:8px;padding:8px 12px;font-size:12.5px}
  .hide{display:none}
  .mtg{display:grid;grid-template-columns:1fr 1.05fr .95fr;gap:14px;width:min(1180px,94vw);
    height:min(620px,86vh)}
  .mtg .col{background:linear-gradient(rgba(14,18,24,.86),rgba(10,13,18,.94)),url('assets/ui/panel-steel-bg.webp') repeat;
    background-size:auto,256px 256px;border:1px solid #5C4321;border-top:2px solid #B88B4A;border-radius:2px;padding:16px 18px;
    display:flex;flex-direction:column;min-height:0}
  .mtg .ch{font-size:12px;color:#E0B66E;letter-spacing:2px;margin-bottom:10px}
  .mtg .mid h2{margin:0 0 4px}
  .mtg .col.say .say-wrap{flex:1;position:relative;min-height:0;min-width:0;display:flex}
  #m-say{flex:1;overflow-y:auto;font-size:13px;line-height:1.9;padding-right:4px;min-width:0}
  #m-new{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:none;
    padding:4px 12px;border-radius:2px;clip-path:polygon(6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%,0 6px);
    border:1px solid #D4A862;background:rgba(17,21,28,.96);
    color:#E0B66E;font-size:12px;cursor:pointer;z-index:5;white-space:nowrap}
  #m-new.on{display:block}
  #m-say .ln{margin-bottom:6px;color:#D1D5DB;word-break:break-word}
  #m-say .ln b{color:#9AA6B4;font-weight:500;margin-right:8px}
  #m-say .ln.me b{color:#E0B66E}
  #m-say .ln.hit{box-shadow:inset 2px 0 0 #E2AE55;background:rgba(212,168,98,.08);
    padding-left:8px;border-radius:0}
  #hud .surv b{font-variant-numeric:tabular-nums}
  #hud #hum{color:#CBD5E1}
  #hud #ali{color:#E06055}
  #pwr.off{color:#C9443A !important}
  #pwr.full{color:#C8A252 !important}
  #cam{z-index:8}
  #cam .cam-panel{position:relative;background:linear-gradient(rgba(14,18,24,.88),rgba(8,10,14,.95)),url('assets/ui/panel-steel-bg.webp') repeat;
    background-size:auto,256px 256px;border:1px solid #5C4321;border-radius:2px;
    padding:14px 16px 12px;box-shadow:0 24px 80px rgba(0,0,0,.72);max-width:calc(100vw - 28px)}
  #cam .cam-panel::before{content:"";display:block;height:8px;margin:-14px -16px 10px;
    background:url('assets/ui/frame-bronze-bar.webp') center/cover no-repeat;border-bottom:1px solid #5C4321}
  .cam-head{display:flex;align-items:baseline;justify-content:space-between;gap:18px;margin-bottom:9px}
  .cam-title{font-size:14px;letter-spacing:2px;color:#E0B66E}
  .cam-sub{font-size:10.5px;color:#646E7A;letter-spacing:1px}
  .cam-right{display:flex;gap:14px;align-items:baseline;font-size:11px;color:#9CA3AF}
  #cam-state{color:#C8A252}
  #cam-state.cut{color:#C9443A}
  #camcv{display:block;width:min(1080px,calc(92vw - 32px));max-height:66dvh;height:auto;object-fit:contain;border-radius:2px;
    background:#07090C;border:1px solid #2B333E}
  .cam-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;
    margin-top:9px;font-size:11px;color:#9CA3AF}
  .cam-foot b{color:#E0B66E;font-weight:500}
  .cam-foot button{padding:5px 10px;font-size:11.5px}
  #wheel{z-index:9;background:rgba(5,7,10,.72)}
  .wheel-card{position:relative;width:min(520px,92vw,84dvh);height:min(520px,92vw,84dvh);border-radius:2px;
    clip-path:polygon(28% 0,72% 0,100% 28%,100% 72%,72% 100%,28% 100%,0 72%,0 28%);
    background:linear-gradient(rgba(17,21,28,.92),rgba(9,12,16,.97)),url('assets/ui/panel-steel-bg.webp') repeat;
    background-size:auto,256px 256px;
    border:2px solid #B88B4A;box-shadow:0 24px 90px rgba(0,0,0,.78),inset 0 0 40px rgba(184,139,74,.10)}
  .wheel-title{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#E0B66E;
    font-size:14px;letter-spacing:3px;text-align:center;line-height:1.6;pointer-events:none}
  .wheel-sub{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);color:#9CA3AF;
    font-size:11px;letter-spacing:1px;white-space:nowrap}
  #wheel-opts{position:absolute;inset:0}
  #wheel-opts button{position:absolute;transform:translate(-50%,-50%);width:150px;padding:8px 9px;
    display:flex;align-items:center;gap:7px;justify-content:flex-start;white-space:nowrap;
    clip-path:polygon(6px 0,calc(100% - 6px) 0,100% 6px,100% calc(100% - 6px),calc(100% - 6px) 100%,6px 100%,0 calc(100% - 6px),0 6px)}
  #wheel-opts .pn{display:inline-flex;width:17px;height:17px;border-radius:0;align-items:center;
    clip-path:polygon(3px 0,100% 0,100% calc(100% - 3px),calc(100% - 3px) 100%,0 100%,0 3px);
    justify-content:center;background:rgba(212,168,98,.20);color:#E0B66E;font-size:10px;flex:0 0 auto}
  #wheel-opts .pl{font-size:12px;color:#E5E7EB;overflow:hidden;text-overflow:ellipsis}
  #pipe{z-index:8}
  .pipe-card{width:min(520px,88vw);min-width:0}
  .pipe-list{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
  .pipe-list button{display:flex;align-items:center;gap:9px;text-align:left;padding:10px 11px}
  .pipe-list .pn{color:#E0B66E;font-variant-numeric:tabular-nums;font-size:11px}
  .pipe-list .pr{color:#E5E7EB;font-size:13px}
  .pipe-list .pd{margin-left:auto;color:#646E7A;font-size:10.5px}
  .pipe-card .sub{margin-bottom:2px}
  #sabot .pipe-list .pn{color:#E06055}
  #dmgline{margin-top:8px;border-top:1px solid #4A2320;padding-top:6px;
    font-size:11.5px;color:#FF9A90;line-height:1.55;max-width:236px}
  #dmgline b{color:#C9443A;font-weight:500}
  .inp{display:flex;gap:8px;margin-top:10px}
  .inp input{flex:1;background:#0E1217;border:1px solid #2B333E;border-radius:2px;
    color:#E5E7EB;padding:8px 10px;font-size:13px;font-family:inherit;outline:none}
  .inp input:focus{border-color:#D4A862}
  .inp input:disabled{opacity:.45;border-color:#2B333E;cursor:not-allowed;
    background:#0B0E13;color:#9CA3AF}
  .inp button:disabled{opacity:.45;cursor:not-allowed}
  .vote .who{flex:0 0 auto;max-height:52%;overflow-y:auto}
  .vote #m-tally{flex:1;overflow-y:auto;margin-top:10px}
  #m-tally{margin-top:12px}
  .tl-h{font-size:12px;color:#9CA3AF;margin-bottom:4px}
  .tl{display:flex;justify-content:space-between;padding:5px 0;border-top:1px solid #2B333E;font-size:12.5px}
  .tl b{color:#E0B66E;font-weight:500}
  .tl-note{margin-top:10px;font-size:12.5px;color:#D1D5DB;line-height:1.6}
  .ex-role{font-weight:700;letter-spacing:.5px}
  .ex-role.ali{color:#E06055}
  .ex-role.hum{color:#CBD5E1}
  #devline{color:#E0B66E}
  /* DEV 总览：顶部横栏 */
  #dev{position:fixed;left:0;right:0;top:0;z-index:6;
    background:linear-gradient(180deg,rgba(10,13,18,.96),rgba(10,13,18,.84));
    border-bottom:1px solid #5C4321;box-shadow:0 10px 26px rgba(0,0,0,.48);
    padding:4px 10px 5px;display:flex;flex-direction:column;gap:3px;
    font-size:11.5px;line-height:1.4;pointer-events:none}
  #dev.hide{display:none}
  #dev .dt{color:#E0B66E;letter-spacing:1.4px;font-size:10px;display:flex;gap:12px;
    align-items:baseline;flex:0 0 auto;min-height:15px;white-space:nowrap}
  #dev-rows{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));
    gap:4px 5px;pointer-events:auto}
  #dev .dr{min-width:0;background:rgba(21,26,34,.88);border:1px solid #2B333E;
    border-radius:2px;padding:3px 6px 4px;display:flex;flex-direction:column;gap:0}
  #dev .dr .top{display:flex;gap:5px;align-items:baseline;justify-content:space-between}
  #dev .dr b{color:#D1D5DB;font-weight:500;font-size:11px}
  #dev .dr span{color:#9CA3AF;font-size:9.5px}
  #dev .dr i{color:#646E7A;font-style:normal;font-size:9.5px;white-space:nowrap;
    overflow:hidden;text-overflow:ellipsis}
  #dev .dr u{color:#D4A862;text-decoration:none;font-size:9.5px;white-space:nowrap;
    overflow:hidden;text-overflow:ellipsis}
  #dev .dr.al b{color:#C9443A}
  #dev .dr.al u{color:#FF9E96}
  #dev .dr.dead{opacity:.5}
  #dev .dr.me{border-color:#B88B4A}
  #dev .dr.me b{color:#E0B66E}
  #dev .dt2{color:#646E7A;font-size:10px}
  @media (max-width:1100px){#dev-rows{grid-template-columns:repeat(5,minmax(0,1fr))}}
  @media (max-width:760px){#dev-rows{grid-template-columns:repeat(3,minmax(0,1fr))}}
  #dragtag{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);font-size:12px;
    color:#E0B66E;background:rgba(14,18,24,.92);border:1px solid #B88B4A;border-radius:2px;
    padding:4px 12px;z-index:5;cursor:pointer;user-select:none}
  #invfail{position:fixed;left:50%;top:10px;transform:translateX(-50%);font-size:12px;color:#FF8A80;
    background:rgba(40,8,8,.94);border:1px solid #7A2A2A;border-radius:2px;padding:6px 12px;z-index:50}
  #body .card{width:min(460px,88vw)}
  #body .row{display:flex;justify-content:space-between;gap:18px;padding:7px 0;
    border-top:1px solid #2B333E;font-size:13px;align-items:flex-start}
  #body .row span:first-child{color:#9CA3AF;flex:0 0 auto}
  #body .row b{color:#E0B66E;font-weight:500;text-align:right;word-break:break-word}
  #body .bd-note{margin-top:12px;font-size:12px;color:#9CA3AF;line-height:1.7}
  #body .bd-loot{cursor:pointer}
  #body .bd-loot:hover b{color:#FFF1CE}
  #body .bd-loot b{text-decoration:underline dotted rgba(212,168,98,.5)}
  #body .bd-bad{color:#C9443A}
  @keyframes qpop{0%{transform:scale(1)}35%{transform:scale(1.9);color:#FFF3C4;text-shadow:0 0 12px #E2AE55}100%{transform:scale(1)}}
  @keyframes barsoon{0%,100%{filter:brightness(1)}50%{filter:brightness(1.32);box-shadow:0 0 10px rgba(226,174,85,.55)}}
  #bar.soon #pgi{background:linear-gradient(90deg,#B88B4A,#E2AE55);animation:barsoon 1.3s ease-in-out infinite}
  #hud b.pop{display:inline-block;animation:qpop .75s ease}
  #m-say .ln.sys{color:#9CA3AF;font-size:12px}
  #m-tpl{margin-top:8px;border-top:1px solid #2B333E;padding-top:7px}
  #m-tpl .tpl-row{display:flex;gap:6px;margin-bottom:6px}
  #m-tpl select{flex:1;min-width:0;background:#0E1217;border:1px solid #2B333E;border-radius:2px;
    color:#E5E7EB;padding:4px 6px;font-size:11.5px;font-family:inherit;outline:none}
  #m-tpl select#m-tpl-when{flex:0 0 96px}
  #m-tpl select:focus{border-color:#D4A862}
  #m-tpl-btns{display:flex;flex-wrap:wrap;gap:5px}
  #m-tpl-btns button{padding:4px 8px;font-size:11px;background:#151A22;border-color:#2B333E;color:#CBD5E1}
  #m-tpl-btns button:hover{background:#1E2530;border-color:#B88B4A}
  #m-tpl .tpl-hint{font-size:10px;color:#646E7A;margin-top:5px;line-height:1.4}

  /* 手机竖屏 / 窄屏局内自适应（不锁横屏，竖屏同样完整可玩） */
  @media (orientation:portrait) and (max-width:640px), (max-width:600px){
    #hud{left:8px;top:calc(env(safe-area-inset-top,0px) + 8px);padding:6px 9px;
      font-size:11px;line-height:1.55;min-width:0;max-width:calc(100vw - 16px)}
    #tasks{margin-top:5px;padding-top:5px;font-size:10.5px;max-height:20vh;overflow-y:auto}
    #dmgline{max-width:calc(100vw - 36px);font-size:10.5px}
    #tip{left:8px;right:8px;transform:none;bottom:calc(env(safe-area-inset-bottom,0px) + 74px);
      max-width:none;font-size:11px;line-height:1.45;padding:5px 9px}
    #tac-hud{bottom:calc(env(safe-area-inset-bottom,0px) + 8px);padding:5px 7px;gap:6px;max-width:calc(100vw - 16px)}
    .tac-vitals{min-width:92px}
    .tac-slot{width:44px;height:44px}
    .card{min-width:0;width:min(460px,92vw);max-width:94vw;padding:16px 16px}
    .card::before{margin:-16px -16px 10px}
    .mtg{grid-template-columns:1fr;gap:10px;width:94vw;height:auto;max-height:90dvh;
      overflow-y:auto;-webkit-overflow-scrolling:touch;align-content:start}
    .mtg .col{padding:12px 13px}
    .mtg .col.say{min-height:210px;max-height:36dvh}
    .vote .who{max-height:28dvh}
    .who button{padding:7px 10px;min-height:36px}
    .pipe-list{grid-template-columns:1fr}
    .wheel-card{width:min(340px,90vw);height:min(340px,90vw)}
    #wheel-opts button{width:118px;padding:6px 7px}
    #wheel-opts .pl{font-size:11px}
    #cam .cam-panel{padding:10px 10px;max-width:calc(100vw - 16px)}
    .cam-head,.cam-foot{flex-wrap:wrap;gap:6px}
    #dragtag{bottom:calc(env(safe-area-inset-bottom,0px) + 64px);font-size:11px}
  }`;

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
      <span class="tac-res-item ammo">弹 <b id="tac-ammo">0</b></span>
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
      <button type="button" class="tac-buy-btn" data-buy="ammo" title="按 Z 兑换 +10 发主武器备弹">[Z]+10弹 50</button>
      <button type="button" class="tac-buy-btn" data-buy="lethal" title="按 X 兑换当前伤害道具">[X]伤害 50</button>
      <button type="button" class="tac-buy-btn" data-buy="tactical" title="按 C 兑换当前战术道具">[C]战术 50</button>
      <button type="button" class="tac-buy-btn" data-buy="cancel" title="按 V 取消投掷（非生化模式不售卖烟雾弹）">[V]取消</button>
    </div>
  </div>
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

<div id="pause" class="ov hide"><div class="card">
  <h2>已暂停</h2><div class="sub">单机模式 · 夜里的倒计时和 AI 都已冻结</div>
  <div class="row"><span>继续游戏</span><b>ESC / P</b></div>
  <div class="row"><span>当前进度</span><b id="p-info">—</b></div>
  <div class="row"><span>AI 难度</span><b id="p-aidiff">敌中 / 友中</b></div>
  <div class="row"><span>版本</span><b data-version>返航录V1.0</b></div>
  <div class="btns">
    <button class="p" id="p-resume">继续</button>
    <button id="p-set">设置</button>
    <button id="p-feedback">提交反馈</button>
    <button id="p-restart">重开本局</button>
    <button id="p-exit">退出到开始页</button>
  </div>
</div></div>`;

  global.SKUITemplates = Object.freeze({ CSS: CSS, HTML: HTML });
})(typeof window !== 'undefined' ? window : globalThis);
