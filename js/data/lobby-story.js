/* =============================================================
 * SKLobbyStory · 实景大厅 NPC 演习台词与全船 6 站导览台词真源（V5.0 演习口径）
 * -------------------------------------------------------------
 * 叙事边界：
 *   · 本体大厅内所有可进入模式均为战备演习 / 战术推演，严禁打破第四面墙；
 *   · 分甲板站位：map1（上层甲板）伊泽 / 老周 / Astra；map2（下层战区）Kesa / Astra。
 * 约束：纯静态数据，不碰 DOM、不读写对局状态；file:// 直接可用。
 * ============================================================= */
(function (global) {
  'use strict';

  var NPCS = {
    social: {
      name: '伊泽',
      title: '舰桥大副 · 上层推演',
      deck: 'map1',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      barks: [
        '门禁日志又多了两条对不上的记录。',
        '这批推演不是走过场，留心每个人的动线。',
        '外来者最好用的一点，就是还没被上层的关系网染过。'
      ],
      lines: [
        '接驳手续我签过字了。先别急着找差事，上层甲板表面看着一切照常，但近两周的门禁日志和值班表对不上账。',
        '现在的推理演习用的是上层舱室的实景模型。谁在修设备、谁总绕开监控、谁说话漏了半拍——先在模拟盘里把这套直觉练出来。',
        '船上熟人太多，很多话不便由我先开口。你没有旧账，也没有站队包袱，先去各舱走走记熟通道，准备好了就开一轮推演。'
      ],
      modePrompt: '上层推理推演备了两套想定：一套是潜伏者彼此通气的常规盘，一套是全员互不摸底的盲盘。先跑哪套？',
      choices: [
        { label: '聊聊上层近况', action: 'next' },
        { label: '带我熟悉上层舱室', action: 'tour' },
        { label: '直接进入演习配置', action: 'config', primary: true }
      ]
    },
    core_bio: {
      name: '老周',
      title: '动力轮机长 · 生态舱与防化演习',
      deck: 'map1',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      barks: [
        '生态舱三号封锁阀的压力读数又飘了，上面还是压着不批停机。',
        '真出泄露的时候，光靠两条腿跑是跑不出舱段的。',
        '推演里别省弹药，先把换弹和撤防节奏练顺。'
      ],
      lines: [
        '你是新接驳上来的外援吧？上层那帮人整天盯着监控抓内鬼，我只盯着生态舱里的培养罐和封锁阀——压力曲线已经连续三天不对劲了。',
        '我把生态舱泄露的应急预案做成生化演习了。真到异体破封那天，没人能靠躲活下来，补给点抢不到、火力接不上，整段甲板十分钟就得丢。',
        '趁现在封锁阀还扛着，多进模拟场把走位和防线练熟。真拉响实警的时候，我可没工夫在走廊里教你换弹。'
      ],
      modePrompt: '生态舱应急推演已经挂上去了，想先练防线拉扯还是直接进实战强度？',
      choices: [
        { label: '问问生态舱的异常', action: 'next' },
        { label: '跟着认认舱室通道', action: 'tour' },
        { label: '直接进入演习配置', action: 'config', primary: true }
      ]
    },
    expedition: {
      name: 'Astra',
      title: '远征队长 · 跨层气闸值守',
      deck: 'both',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      barks: [
        '实操航段的封锁令还没撤，气闸目前只批推演权限。',
        '上层的账没算清之前，谁也别想从我这儿借道下潜。',
        '先把演习成绩打出来，真开门的时候不需要生手。'
      ],
      lines: [
        '西南气闸现在处于二级封锁状态。上面压着实操航段的通行令没松口，我这边不放人进真实任务区。',
        '跨层行动不是演习场里能重来的模拟盘——从上层暗舱清理一路打到下层冲突带，每一步都得靠手里那点补给和判断硬扛。',
        '既然封锁令还没解，你就先在当前甲板的演习里把枪和节奏磨顺。等上层那点事真盖不住了，自然会有人拿着调令来找我开门。'
      ],
      modePrompt: '实操气闸还没解封，当前只能从演习终端里挑课题。要直接切过去吗？',
      choices: [
        { label: '问问气闸封锁情况', action: 'next' },
        { label: '先看一圈甲板动线', action: 'tour' },
        { label: '进入演习配置', action: 'config', primary: true }
      ]
    },
    tactical_pvp: {
      name: 'Kesa',
      title: '下层战区教官 · 实弹战例推演',
      deck: 'map2',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      barks: [
        '卡住掩体再探头，下层走廊里站桩对枪活不过三秒。',
        '建制军守要道，反抗军抢节点，这片甲板从来就没停过火。',
        '别跟我表忠心，打完一轮推演我自然看得出你能不能活。'
      ],
      lines: [
        '刚从上面下来的？先忘掉上层舰岛那套客气规矩。这片相对下层结构早就不是什么安稳舱段，建制军和反抗军天天在主控厅和仓库之间拉锯。',
        '我把下面最常打的几种交火都录进了战术推演——据点争夺、目标爆破、要员护送、核心死守。不是为了好看，是因为你真踏进下层时碰上的就是这些场面。',
        '我不管你站建制军还是反抗军，也不听外来者的漂亮话。挑一项课题进去打，站位、投掷物和换弹节奏过关了再谈别的。'
      ],
      modePrompt: '下层战例推演全开着：据点争夺、爆破攻防、要员护送、核心守卫，还有下层防线失守想定。选哪一项？',
      choices: [
        { label: '听听下层局势', action: 'next' },
        { label: '先熟悉下层结构', action: 'tour' },
        { label: '直接进入演习配置', action: 'config', primary: true }
      ]
    }
  };

  /* 分甲板首进大厅迎宾台词 */
  var GREETINGS = {
    map1: {
      npcId: 'social',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '刚接驳上来的？上层甲板看着平静，但最近有几笔门禁和值班账对不上。先通过中央全息沙盘熟悉各舱动线，或者直接进推演盘练手——真要动真格的时候，我们需要一个没有旧账的外人。'
    },
    map2: {
      npcId: 'tactical_pvp',
      speaker: 'Kesa · 下层战区教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '欢迎来到相对下层结构。这里不像上层还讲究体面，建制军和反抗军的交火早就成了常态。中央沙盘能看清整片战区的连通口，挑一项实弹战例演习进去热身吧。'
    }
  };

  /* 全船 6 站导览路线 */
  var TOUR_STOPS = [
    {
      room: 'bridge',
      deck: 'map1',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第一站：中央会议室。日常简报、紧急召集和全息沙盘都在这里。上层推演里最忌讳独自落单，散会后尽量留意最后一个离开圆桌的人。'
    },
    {
      room: 'ecosys',
      deck: 'map1',
      speaker: '老周 · 动力轮机长',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      text: '第二站：生态舱。氧气循环和生物培养罐都集中在这片舱段，封锁阀最近不太安分。进出这里干活时，眼睛多瞟一眼身后拐角和通风口。'
    },
    {
      room: 'airlock',
      deck: 'both',
      speaker: 'Astra · 远征队长',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      text: '第三站：西南气闸。通往实操航段与下层结构的中转口，目前按二级封锁令锁闭。等上面把该清的隐患清完、通行令批下来，出击就从这道门走。'
    },
    {
      room: 'med',
      deck: 'map1',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第四站：医疗间。基础操作适应训练和伤员急救单元都在这儿；战时要员撤离或拉锯战中，医疗区的通道往往是双方最容易撞车的地方。'
    },
    {
      room: 'cam',
      deck: 'map1',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '第五站：监控室。主干道动向基本尽收眼底，但也最容易成为潜伏者优先拔掉的盲点。演习结束后的复盘录像也能在这里调阅。'
    },
    {
      room: 'armory',
      deck: 'map2',
      speaker: 'Kesa · 下层战区教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '最后一站：军械库。配装校准和弹药补给都在这儿解决。下层的冲突不讲虚的，熟悉完地形就直接进演习场把手里那把枪打顺。'
    }
  ];

  var NPC_ORDER = ['social', 'core_bio', 'expedition', 'tactical_pvp'];

  function npcsForDeck(mapId) {
    var deck = (mapId === 'map2') ? 'map2' : 'map1';
    var res = [];
    for (var i = 0; i < NPC_ORDER.length; i++) {
      var id = NPC_ORDER[i];
      var npc = NPCS[id];
      if (npc && (npc.deck === deck || npc.deck === 'both')) {
        res.push(id);
      }
    }
    return res;
  }

  global.SKLobbyStory = Object.freeze({
    npcs: NPCS,
    greetings: GREETINGS,
    tour: TOUR_STOPS,
    npcsForDeck: npcsForDeck
  });
})(typeof window !== 'undefined' ? window : globalThis);
