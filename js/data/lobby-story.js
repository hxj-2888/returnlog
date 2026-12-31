/* =============================================================
 * SKLobbyStory · 实景大厅 NPC 剧情对话与全船 6 站导览台词真源
 * -------------------------------------------------------------
 * 世界观口径（V4.2 双危机）：
 *   · 主角是刚接驳进场的外部来客（外援 / 不速之客），立场留白，兼容人类/内鬼、建制军/反叛军四重身份；
 *   · 外部危机：巨构遭到入侵，上层舰岛（DECK 01）混入吸收了身体改造、潜伏在人群中的内鬼；
 *   · 内部危机：下层战区（DECK 02）建制军 vs 反叛军正面拉锯，下层生化前线改造体全面失控。
 * 约束：纯静态数据，不碰 DOM、不读写对局状态；file:// 直接可用。
 * ============================================================= */
(function (global) {
  'use strict';

  var NPCS = {
    social: {
      name: '林默',
      title: '舰桥大副 · 上层推理',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      lines: [
        '刚接驳进场的外部来客？先别急着表明立场。这艘巨构已经被入侵了——上层舰岛看着照常运转，可人群里混进了吸收了身体改造的内鬼，连面孔都和我们一样。',
        '上层舰岛现在有十五个活人，或者说，至少有几个只是长得像我们。经典局里三名内鬼互相认脸，盲鬼局里四名内鬼互不相识；推进维修进度、搜证、开会投票，这是上层仅剩的秩序。',
        '你是外人，没人会把你的立场写死。先在各舱室走走熟悉门禁与管道口，准备好了随时召集开会开局。'
      ],
      choices: [
        { label: '聊聊上层近况', action: 'next' },
        { label: '带我逛逛飞船（游览模式）', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    tactical_pvp: {
      name: '陈骁',
      title: '下层战区教官 · 建制军 / 反叛军对抗',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      lines: [
        '外部来客？下层战区正打成一片。建制军守备控点、反叛军突击夺点，两边已经从主控大厅一路拉锯到仓库和军械库，外面的威胁还在逼近。',
        '热点争夺按 5v5 / 6v6 / 7v7 轮换抢点，爆破模式单命 BO7 攻防下包，护送 VIP 要护着 4000 血博士走完环线、顶住 4 名伏击手的破盾截杀。',
        '这里只有步枪、手枪与投掷物，没有刀也没有搜尸后勤；要练枪法、挑阵营，直接在我这儿选。'
      ],
      choices: [
        { label: '听听下层战况', action: 'next' },
        { label: '开启全船游览模式', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    expedition: {
      name: '苏岚',
      title: '远征队长 · 跨层战役筹备',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      lines: [
        '你是刚接驳进场的外部人员吧？先别找我要远征路线了——跨层探险战役将以独立 DLC 扩展包形式推出，当前版本的大厅里还不能出击。',
        '我们在筹备的是一整套多幕跨层战役：暗舱搜刮、断电拉闸突围、高危舱段清剿、最终首领战，每一幕都会三选一装配战术遗物。',
        '现在能打的是上层推理与生化、下层建制军对反叛军的战术对抗。要不要让我带你从当前甲板的战区面板开始？'
      ],
      choices: [
        { label: '了解跨层战役', action: 'next' },
        { label: '开启全船导览', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    core_bio: {
      name: '老周',
      title: '动力轮机长 · 生化与核心守卫',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      lines: [
        '外来的人？不管你是哪边的人，先听我把情况说清楚：上层舰岛的改造体样本已经失控扩散，下层前线的改造体更是全面失控，多路封锁线都在告急。',
        '上层生化是样本在舰岛内扩散，下层生化是前线整条封锁线崩了；守核心的时候别光顾着撤，抢物资箱叠火力才扛得住一波接一波的扑杀。',
        '你是外援，哪一层缺人你就去哪一层。跟着大副能开启游览模式认路，手痒了就直接进位开打。'
      ],
      choices: [
        { label: '聊聊样本与封锁线', action: 'next' },
        { label: '开启全船游览模式', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    }
  };

  /* 全船 6 站游览路线（按顺时针/逆时针动线串联核心功能舱室与新气闸） */
  var TOUR_STOPS = [
    {
      room: 'bridge',
      speaker: '林默 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第一站：中央会议室。拉铃开会、投票放逐、查看中央全息沙盘都在这里——上层舰岛已经混入了改造潜伏者，尽量别一个人最后离开圆桌。'
    },
    {
      room: 'ecosys',
      speaker: '老周 · 动力轮机长',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      text: '第二站：生态舱。全船氧气循环和培养罐都在这儿，改造体样本正是从这类设施里失控扩散的；通风拉杆阻力很大，做任务时多留意身后通道。'
    },
    {
      room: 'airlock',
      speaker: '苏岚 · 远征队长',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      text: '第三站：西南气闸。新扩建的外舱中转站，上通生态舱、右接医疗走廊；跨层探险战役将以独立 DLC 扩展包形式推出，这里就是它未来的出击口。'
    },
    {
      room: 'med',
      speaker: '林默 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第四站：医疗间。大厅里走近医疗终端按 E 可随时打开 1 分钟新手训练关；局内护送博士时这里会进行治疗（10 秒共回 1500 血）并挂上 200 治疗护盾。'
    },
    {
      room: 'cam',
      speaker: '林默 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第五站：监控室。全船要道尽收眼底，但也最容易被从管道摸进来的内鬼盯上；大厅里按 E 可载入历史回放。'
    },
    {
      room: 'armory',
      speaker: '陈骁 · 下层战区教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '最后一站：军械库。弹药补给与靶道校准都在这儿；下层战区正陷入建制军与反叛军的正面拉锯，全船已经带你认完一圈，随时按 H 回会议室或直接登船开局！'
    }
  ];

  global.SKLobbyStory = Object.freeze({
    npcs: NPCS,
    tour: TOUR_STOPS
  });
})(window);
