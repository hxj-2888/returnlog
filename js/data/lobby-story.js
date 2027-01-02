/* =============================================================
 * SKLobbyStory · 实景大厅 NPC 台词与全船 6 站导览台词真源（剧情中段口径）
 * -------------------------------------------------------------
 * 叙事基线：
 *   · 剧情已推进到中段：上下两层全员均已信任主角，主角拥有两层自由通行权限；
 *   · 分甲板站位：map1（上层甲板）伊泽 / 老周 / Astra；map2（下层战区）Kesa / 老周 / Astra；
 *   · 老周（core_bio）与 Astra（expedition）为 deck:'both'，按所在甲板切换台词与头顶气泡；
 *   · 不破第四面墙：用具体异常与熟人口吻自然带出各模式入口，不提 DLC/面板/数值。
 * 约束：纯静态数据，不碰 DOM、不读写对局状态；file:// 直接可用。
 * ============================================================= */
(function (global) {
  'use strict';

  var NPCS = {
    social: {
      name: '伊泽',
      title: '舰桥大副',
      deck: 'map1',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      barks: [
        '门禁记录又对不上数了。',
        '老朋友，有空过来搭把手？',
        '上层这几处故障，不像是机器自己坏的。'
      ],
      lines: [
        '老朋友，你又来了。最近上层几个舱室接连出故障，查了一圈，八成是里面混进了内鬼。',
        '熟人之间不好直接翻脸，你过来正好。盯着点各舱动静，该修的设备修好，不对劲的人顺手揪出来。',
        '上层舱室你本来就熟，要是准备好了，直接进盘把这轮排查过一遍。'
      ],
      modePrompt: '上层这边分常规盘和盲盘两种，先跑哪一局？',
      choices: [
        { label: '聊聊上层近况', action: 'next' },
        { label: '绕舱室看一圈', action: 'tour' },
        { label: '直接开局', action: 'config', primary: true }
      ]
    },
    core_bio: {
      name: '老周',
      title: '动力轮机长',
      deck: 'both',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      /* Map 1 上层甲板：生态泄露排查 / Map 2 下层：生态区异变清场 */
      barksByDeck: {
        map1: [
          '三号培养罐的读数又飘了。',
          '生态舱这边人手不够，来得正好。',
          '前阵子筛出的苗头，看着不太妙。'
        ],
        map2: [
          '这层空气里的味道不对劲。',
          '生态舱里的植物全长歪了，快来搭把手。',
          '有几只动物已经畸形了，不能再拖。'
        ]
      },
      linesByDeck: {
        map1: [
          '来得正好。我们最近一直在排查生态泄露，前阵子已经筛出几个异变苗头了，我这儿人手紧，正缺你搭把手。',
          '培养罐和封锁阀的读数这几天都不太稳，真要压不住了，靠舱室里那几个人根本顶不住。',
          '装备趁手的话就跟我进场，把生态舱这摊防线先稳住。'
        ],
        map2: [
          '你也下来了？感觉这层空气里有股异样的气味，生态舱里的植物长得很奇怪，连几只动物都开始畸形了，快来搭把手。',
          '下层这边的环境比上层杂，泄露一旦散开，几条主通道根本封不住。',
          '别空手往里冲，拿好家伙跟我把下层生态区清一遍。'
        ]
      },
      modePromptByDeck: {
        map1: '生态舱这边的防化排查准备好了，直接开一轮？',
        map2: '下层生态区已经快失控了，现在直接进场？'
      },
      choices: [
        { label: '问问生态舱情况', action: 'next' },
        { label: '绕舱室看一圈', action: 'tour' },
        { label: '直接开局', action: 'config', primary: true }
      ]
    },
    expedition: {
      name: 'Astra',
      title: '跨层气闸联络',
      deck: 'both',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      barksByDeck: {
        map1: [
          '上下两层的权限都给你开好了。',
          '想下去的话，气闸电梯随时能用。',
          '更深一层的调查还没排期，先不急。'
        ],
        map2: [
          '想回上层的话，直接去气闸坐电梯。',
          '两层权限都通着，随时能换层。',
          '深层调查的事，等这边稳了再提。'
        ]
      },
      linesByDeck: {
        map1: [
          '往后可能还需要跟你一起做一次更深入的调查，不过那得等上面腾出手来。',
          '现在你已经拿到了上下两层的通行权限，两边都认你，不用再走繁琐的报备。',
          '想下去看看的话，直接去西南气闸坐电梯就行；留在这层也可以先帮伊泽和老周搭把手。'
        ],
        map2: [
          '往后可能还需要跟你做一次更深入的调查，等这边消停点再细说。',
          '现在你已经有了两层的通行权限，上层和下层你都能随便走。',
          '想回上层的话，直接去气闸坐电梯就行；留在下层可以先帮 Kesa 和老周把场子稳住。'
        ]
      },
      modePromptByDeck: {
        map1: '眼下先在这层活动，要直接挑一场开局吗？',
        map2: '眼下先在下层活动，要直接挑一场开局吗？'
      },
      choices: [
        { label: '问问换层和后续', action: 'next' },
        { label: '绕甲板看一圈', action: 'tour' },
        { label: '挑一场开局', action: 'config', primary: true }
      ]
    },
    tactical_pvp: {
      name: 'Kesa',
      title: '下层战区教官',
      deck: 'map2',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      barks: [
        '下层这几天没消停过，手头紧得很。',
        '对面连巡检的博士都敢动，真够狂的。',
        '要打就打，挑一摊事直接上。'
      ],
      lines: [
        '下层最近骚动得很厉害，你来得正好。你在上层干的那些事我们都听说了，眼下下面确实缺个靠得住的帮忙。',
        '对面这回动作不小——有人盯着来巡检的博士想刺杀，有人往舱室里装炸弹，还有一帮人直接冲着夺取舱室和主控核心来的。',
        '规矩你都懂，我就不废话了。挑一项最棘手的，直接进场把场子压住。'
      ],
      modePrompt: '护送博士、拆弹、抢点还是守核心，先接哪一摊？',
      choices: [
        { label: '听听下层动静', action: 'next' },
        { label: '绕战区看一圈', action: 'tour' },
        { label: '直接开局', action: 'config', primary: true }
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
      text: '老朋友，你又来了。最近上层几个舱室老出故障，八成是里面混进了内鬼。方便的话搭把手，把人揪出来，顺便把坏掉的设备修稳。'
    },
    map2: {
      npcId: 'tactical_pvp',
      speaker: 'Kesa · 下层战区教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '下层最近骚动得很厉害，你来得正好。对面盯着来巡检的博士想下手，往舱室里装炸弹，甚至直接强抢舱室——正好缺你这把老手帮忙压场。'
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
      text: '中央会议室，平时开会、对账和看全息沙盘都在这儿。真要拉铃投票，人全往这张圆桌聚。'
    },
    {
      room: 'ecosys',
      deck: 'map1',
      speaker: '老周 · 动力轮机长',
      portrait: 'assets/npc/npc-core.webp',
      fallbackCrew: 'assets/scene/crew/crew-12.webp',
      text: '生态舱，氧气循环和培养罐全在这块。最近味道和植物都不太对劲，进出记得多留个心眼。'
    },
    {
      room: 'airlock',
      deck: 'both',
      speaker: 'Astra · 跨层气闸联络',
      portrait: 'assets/npc/npc-expedition.webp',
      fallbackCrew: 'assets/scene/crew/crew-08.webp',
      text: '西南气闸，电梯直接连通上下两层。你的通行权限已经录进去了，想换层随时从这儿走。'
    },
    {
      room: 'med',
      deck: 'map1',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '医疗间，急救单元和基础适应区都在这儿，走廊拐角窄，平时最容易撞个正着。'
    },
    {
      room: 'cam',
      deck: 'map1',
      speaker: '伊泽 · 舰桥大副',
      portrait: 'assets/npc/npc-social.webp',
      fallbackCrew: 'assets/scene/crew/crew-02.webp',
      text: '监控室，主干道的画面基本能看全，复盘录像也在终端里。不过老出故障的时候，这儿往往最先黑屏。'
    },
    {
      room: 'armory',
      deck: 'map2',
      speaker: 'Kesa · 下层战区教官',
      portrait: 'assets/npc/npc-tactical.webp',
      fallbackCrew: 'assets/scene/crew/crew-04.webp',
      text: '军械库，配装、换弹和补给都在这儿解决。下层交火不等人，挑好趁手的家伙就直接上。'
    }
  ];

  var NPC_ORDER = ['social', 'core_bio', 'expedition', 'tactical_pvp'];

  function deckKey(mapId) {
    return (mapId === 'map2') ? 'map2' : 'map1';
  }

  function npcsForDeck(mapId) {
    var deck = deckKey(mapId);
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

  /* 分甲板台词读取门面：优先 *ByDeck[mapId]，再回退旧扁平字段（单一真源，lobby-walk 只调用不复制） */
  function npcBarks(id, mapId) {
    var npc = NPCS[id];
    if (!npc) return [];
    var dk = deckKey(mapId);
    if (npc.barksByDeck && Array.isArray(npc.barksByDeck[dk])) return npc.barksByDeck[dk];
    if (npc.barksByDeck && Array.isArray(npc.barksByDeck.map1)) return npc.barksByDeck.map1;
    return Array.isArray(npc.barks) ? npc.barks : [];
  }

  function npcLines(id, mapId) {
    var npc = NPCS[id];
    if (!npc) return [];
    var dk = deckKey(mapId);
    if (npc.linesByDeck && Array.isArray(npc.linesByDeck[dk])) return npc.linesByDeck[dk];
    if (npc.linesByDeck && Array.isArray(npc.linesByDeck.map1)) return npc.linesByDeck.map1;
    return Array.isArray(npc.lines) ? npc.lines : [];
  }

  function npcModePrompt(id, mapId) {
    var npc = NPCS[id];
    if (!npc) return '';
    var dk = deckKey(mapId);
    if (npc.modePromptByDeck && npc.modePromptByDeck[dk]) return npc.modePromptByDeck[dk];
    if (npc.modePromptByDeck && npc.modePromptByDeck.map1) return npc.modePromptByDeck.map1;
    return npc.modePrompt || '';
  }

  global.SKLobbyStory = Object.freeze({
    npcs: NPCS,
    greetings: GREETINGS,
    tour: TOUR_STOPS,
    npcsForDeck: npcsForDeck,
    npcBarks: npcBarks,
    npcLines: npcLines,
    npcModePrompt: npcModePrompt
  });
})(typeof window !== 'undefined' ? window : globalThis);
