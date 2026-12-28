/* =============================================================
 * SKLobbyStory · 实景大厅 NPC 剧情对话与全船 6 站导览台词真源
 * -------------------------------------------------------------
 * 约束：纯静态数据，不碰 DOM、不读写对局状态；file:// 直接可用。
 * ============================================================= */
(function (global) {
  'use strict';

  var NPCS = {
    social: {
      name: '林默',
      title: '舰桥大副 · 经典推理',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      lines: [
        '醒了？别声张。返航航线在两小时前被人手动改过一次，日志里找不到操作人。',
        '这艘船上现在有十五个活人——或者说，至少有三个东西，只是长得像我们。',
        '你可以先在船上到处走走，熟悉各舱室的门禁和管道口；准备好了，随时拉响召集令开局。'
      ],
      choices: [
        { label: '聊聊飞船近况', action: 'next' },
        { label: '带我逛逛飞船（游览模式）', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    tactical_pvp: {
      name: '陈骁',
      title: '战术教官 · 竞技对抗',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      lines: [
        '推理救不了手慢的人。真撞上硬茬，手里有枪、卡住掩体才是硬道理。',
        '军械库已经开放实弹演习：蓝红两队 5v5 / 6v6 / 7v7 热点轮换，或者护送 4000 血博士走全船环线、对抗手雷破盾的 4 人伏击小队。',
        '战术对抗里都没有刀、没有搜尸：热点争夺和爆破模式还能按 Z/X/C/V 花积分补给，只有护送 VIP 不开积分商店；全靠步枪/手枪点射与手雷博弈，想练枪法直接在我这儿挑。'
      ],
      choices: [
        { label: '听听演习规则', action: 'next' },
        { label: '开启全船游览模式', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    expedition: {
      name: '苏岚',
      title: '远征队长 · 三合一探险',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      lines: [
        '看见西南拐角新接上的那间气闸了吗？外面漂着一截失联十年的探测舰残骸。',
        '我们把搜打撤、断电逃生、缩圈突围和虚空议长终战拧成了一条四幕爬塔路线，每清一幕都能挑一件战术遗物。',
        '要不要先去气闸和生态舱转一圈？或者你直接整装出发也行。'
      ],
      choices: [
        { label: '聊聊气闸与遗物', action: 'next' },
        { label: '带我走一遍飞船（游览模式）', action: 'tour' },
        { label: '跳过 · 直接选模式', action: 'config', primary: true }
      ]
    },
    core_bio: {
      name: '老周',
      title: '动力轮机长 · 守卫 / 生化',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      lines: [
        '配电室的警报从昨晚就没停过，生态舱那边也有培养罐在渗绿液，搞不好随时会出大乱子。',
        '守卫核心的时候别光顾着撤，把物资箱抢到手、把火力叠起来，才能扛住一波接一波的扑杀。',
        '如果只是想熟悉地形，跟大副开启游览模式走一圈；手痒了就直接进舱开打。'
      ],
      choices: [
        { label: '聊聊核心与样本', action: 'next' },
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
      text: '第一站：中央会议室。拉铃开会、投票放逐、查看中央全息沙盘都在这里——平时尽量别一个人最后离开圆桌。'
    },
    {
      room: 'ecosys',
      speaker: '老周 · 动力轮机长',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      text: '第二站：生态舱。全船氧气循环和营养液培养罐都在这儿，通风拉杆阻力很大，做任务时多留意身后通道。'
    },
    {
      room: 'airlock',
      speaker: '苏岚 · 远征队长',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      text: '第三站：西南气闸。新扩建的外舱中转站，上通生态舱、右接医疗走廊，也是远征模式最后的撤离出口。'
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
      speaker: '陈骁 · 战术教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '最后一站：军械库。弹药补给与靶道校准都在这儿。全船已经带你认完一圈了，随时按 H 回会议室或直接登船开局！'
    }
  ];

  global.SKLobbyStory = Object.freeze({
    npcs: NPCS,
    tour: TOUR_STOPS
  });
})(window);
