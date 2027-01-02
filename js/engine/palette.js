/* =============================================================
 * Returnlog Scene Palette · 《新返航录》地图 / 画布场景鲜亮色板（V4.10 大幅回调）
 * -------------------------------------------------------------
 * 用途：Canvas 2D 场景绘制（地图、小地图、角色标记、状态条、任务图标、特效）、
 *       SVG 船体图与 JS 内联样式。CSS 界面仍走 css/tokens.css（低饱和弱白炭黑）。
 * 口径：V4.9 令牌收口时本文件被压到低饱和灰阶，导致地图发灰发暗、信息色难区分；
 *      V4.10 按用户裁定「地图整体色调大幅回调」恢复为偏冷亮钢白灰阶 + 鲜明语义色
 *      （仍禁用荧光/紫蓝霓虹，但不再去色）。
 * 注意：本文件是 JS 侧唯一裸色值豁免文件（ui:lint 放行）；改色只需改这里。
 * ============================================================= */
(function (g) {
  var P = {
    /* 冷亮钢白灰阶（炭黑 → 亮钢白，供场景底/描边/文字） */
    n000: '#FFFFFF', n050: '#F8FAFC', n100: '#EEF3F8', n150: '#DCE6F0', n200: '#C4D2E0',
    n250: '#A9BACB', n300: '#8FA3B6', n350: '#7B8FA3', n400: '#697D91', n450: '#596C7F',
    n500: '#4C5F72', n550: '#405264', n600: '#354656', n650: '#2C3B4A', n700: '#25323F',
    n750: '#1E2935', n800: '#18222C', n850: '#131B23', n900: '#0E151B', n950: '#0A0F14',
    n1000: '#06080C',
    /* 行动/任务金（琥珀） */
    sandBright: '#FFD98A', sand: '#EDBB63', sandDim: '#C08F43', sandDeep: '#7A5A2A',
    sand900: '#3D2E16', sand950: '#2A2010',
    /* 敌方/警示红 */
    redBright: '#FF9C93', red: '#F0645A', redDim: '#B04F49', redDeep: '#4C2523', red950: '#301817',
    /* 治疗/友方绿 */
    greenBright: '#8FF0BE', green: '#52D08B', greenDim: '#2E8F5F', greenDeep: '#1B4A33', green950: '#112B20',
    /* 护盾/信息蓝 */
    armor: '#62B8EE', armorDim: '#3F7098', armor950: '#18293A',
    /* 建制军/蓝队语义色（V4.10：此前压灰误用 n250/n300 灰阶，导致「建制军占点」与「无人占领」同灰） */
    teamBlue: '#5AA9FF', teamBlueBright: '#A8D2FF', teamBlueDim: '#3E7BB8',
    /* 结算战绩页鲜亮战报色（V4.9 压灰完全回调：仅 #end 阵营列 / 生死列 / MVP 底色使用，还原压灰前色值） */
    endRebel: '#E0574F', endBlueTeam: '#5AA9FF', endRedTeam: '#FF6B61', endHunt: '#FF8A7A',
    endSurvivor: '#9AA6B4', endVip: '#F0C674', endGoldDim: '#E0B66E', endGold: '#D4A862',
    endTeal: '#6FE3F2', endExtract: '#8FA86B', endAlive: '#86EFAC', endDead: '#94A3B8',
    endBioMother: '#FF5E57',
    /* 半透明叠层常用色（与上方 rgb 主色一致） */
    sandA: function (a) { return 'rgba(237,187,99,' + a + ')'; },
    redA: function (a) { return 'rgba(240,100,90,' + a + ')'; },
    greenA: function (a) { return 'rgba(82,208,139,' + a + ')'; },
    armorA: function (a) { return 'rgba(98,184,238,' + a + ')'; },
    teamBlueA: function (a) { return 'rgba(90,169,255,' + a + ')'; },
    inkA: function (a) { return 'rgba(8,12,16,' + a + ')'; },
    whiteA: function (a) { return 'rgba(255,255,255,' + a + ')'; }
  };
  g.SKPal = P;
  if (typeof globalThis !== 'undefined' && globalThis !== g) globalThis.SKPal = P;
})(typeof window !== 'undefined' ? window : globalThis);
