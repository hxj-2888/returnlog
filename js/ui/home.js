/* ==== ARCH NODE · 架构节点标注（根 ARCHITECTURE.md） ====
 * layer     : T2
 * domain    : 玩家决策
 * definedBy : 主页
 * truth     : js/ui/home.js#SKMapData SVG
 * verify    : 冒烟
 * flag      : F  (F=现行事实 / N=规范裁定)
 * 说明      : 本注释只作架构标注，不改变任何运行逻辑；多父只引用不复制。
 * ============================================================== */
/* =============================================================
 * SKHome · 进入游戏前的主页（返航录V3 · 2026-10-30）
 * -------------------------------------------------------------
 * 职责：   把开始页做成"船体即主视觉"：用 SKMapData 生成整船 SVG，
 *          手电遮罩跟随指针，身份卡选中时锚亮对应舱室，并填真实统计。
 * 不变量： · 只读 SKMapData，不读写对局状态、不定义游戏状态；
 *          · 不含任何业务动作：选身份与开局由 js/main.js 通过
 *            [data-role] / #home-go 驱动（本文件只发 sk:role 事件）；
 *          · 不新增资源请求（无 fetch / 无外链），file:// 直接可用；
 *          · 必须在 js/data/map.js 之后加载。
 * 对外：   window.SKHome = { refresh() }
 * ============================================================= */
(function (global) {
  'use strict';

  var M = global.SKMapData;
  if (!M) return;
  /* 胜利目标分的唯一真源是 js/ai/sanity.js#SKSanity.WIN.pts（game.js 的 WIN_PTS 同源）。 */
  var WIN = (global.SKSanity && global.SKSanity.WIN) ? global.SKSanity.WIN.pts : '—';
  var KNIFE_CD = (global.SKSanity && global.SKSanity.KNIFE && global.SKSanity.KNIFE.cooldown != null) ? global.SKSanity.KNIFE.cooldown : 55;
  var PIPE_CD = (global.SKSanity && global.SKSanity.PIPE && global.SKSanity.PIPE.cooldown != null) ? global.SKSanity.PIPE.cooldown : 10;
  var FAULT_SEC = (global.SKSanity && global.SKSanity.STAND && global.SKSanity.STAND.fault != null) ? global.SKSanity.STAND.fault : 40;
  var FAULT_PEN = (global.SKSanity && global.SKSanity.WIN && global.SKSanity.WIN.faultPenalty != null) ? global.SKSanity.WIN.faultPenalty : 3;
  var REVIVE_STUN = (global.SKSanity && global.SKSanity.STAND && global.SKSanity.STAND.reviveStun != null) ? global.SKSanity.STAND.reviveStun : 6;
  var SELF_REV = (global.SKSanity && global.SKSanity.STAND && global.SKSanity.STAND.selfRevive != null) ? global.SKSanity.STAND.selfRevive : 12;
  var SG = (global.SKSanity && global.SKSanity.SIGHT) || {};
  var HL_R = SG.humanLightR != null ? SG.humanLightR : 5.5;
  var HD_R = SG.humanDarkR != null ? SG.humanDarkR.toFixed(1) : '2.0';
  var AD_R = SG.alienDarkR != null ? SG.alienDarkR.toFixed(1) : '4.0';

  /* 身份 → 船上的锚点舱室与说明。人类看任务舱；异形看管道口；旁观看会议室。 */
  var ANCHOR = {
    human: {
      rooms: ['ecosys', 'engine', 'power', 'med', 'armory', 'cam', 'warehouse', 'transit', 'fun', 'airlock'],
      what: 'point', acc: SKPal.n250,
      note: '<h4>人类 · 你在这艘船上要做什么</h4>每人派发 <b>1 高难 + 3 普通</b>共 4 个任务点，' +
        '站桩维修（普通 5~8 秒 / 高难 9~12 秒 / 电路维修 13 秒）。' +
        '亮舱整间可见，暗舱只有 ' + HL_R + ' 米手电锥 + <b>' + HD_R + ' 米</b>近身视野。' +
        '发现尸体可拉铃开会，凭证据投票把人驱逐出舱。'
    },
    alien: (function () {
      var pipeRooms = M.pipes.map(function (p) { return p.room; });
      var pipeNames = M.pipes.map(function (p) {
        var r = M.rooms.find(function (rm) { return rm.id === p.room; });
        return r ? r.name : p.room;
      }).join(' / ');
      return {
        rooms: pipeRooms,
        what: 'pipe', acc: SKPal.red,
        note: '<h4>内鬼 · 猎杀与破坏</h4>入夜解锁 1 把刀（随后每 ' + KNIFE_CD + ' 秒回复 1 把，上限 1）、每夜一次破坏技，可以钻这 ' + M.pipes.length + ' 个管道口' +
          '（<b>' + pipeNames + '</b>，冷却 ' + PIPE_CD + ' 秒）瞬移。' +
          '__MATE_RULE__' +
          '近身视野 <b>' + AD_R + ' 米</b>。'
      };
    })(),
    spect: {
      rooms: ['bridge'], what: 'none', acc: SKPal.n250,
      note: '<h4>旁观者 · 第 16 人</h4>不占 15 席，全知无迷雾，9 米/秒的相机幽灵。' +
        '能看不能动：不发言、不投票、不做任何局内动作，只能快进讨论。'
    },
    design: {
      rooms: ['bridge', 'cam', 'ecosys', 'power', 'transit', 'fun', 'engine',
        'med', 'armory', 'warehouse', 'airlock'],
      what: 'all', acc: SKPal.sand,
      note: '<h4>设计者 · 纯净视图</h4>给做地图和任务点的人用的静态沙盒：' +
        '<b>15 个席位不绘制</b>，画面只剩船体、掩体、门、管道口与 <b>26 个任务点</b>。' +
        '本人是幽灵，<b>直线穿墙</b>、全船无迷雾；夜钟不走、AI 不动、不开会、不结算。' +
        '交互全部开放：任意任务点可开工（不占维修进度）、任意管道口可钻、' +
        '电闸 / 监控 / 圆桌领单 / 补给点 / 破坏故障都能试。'
    }
  };

  /* 娱乐模式 / 写实战术新模式 → 关键舱室锚点与说明（仅在选中该模式时高亮，切回角色悬停/点击恢复角色高亮） */
  var MODE_ANCHOR = {
    expedition: {
      rooms: ['warehouse', 'armory', 'power', 'engine', 'ecosys', 'airlock', 'bridge'],
      what: 'all', acc: SKPal.sandBright,
      note: '<h4>探险模式 · 多幕飞船探索</h4>' +
        '单人深入失联飞船，按多幕舱段逐层推进：<b>暗舱搜刮物资 → 断电应急拉闸突围 → 高危舱段清剿 → 中央会议室首领终战</b>，每推进一幕可三选一装配<b>战术遗物</b>强化战力，最终由气闸撤离。'
    },
    brawl: {
      rooms: ['bridge', 'fun', 'med'], what: 'none', acc: SKPal.red,
      note: '<h4>人类守卫核心 · 硬核战术防御</h4>' +
        '<b>人类守卫小队</b>死守飞船中央核心，抵御<b>无限复活波次内鬼</b>的围攻；击倒内鬼可进化强化火力与回血，撑过倒计时或守住核心即胜。'
    },
    bio: {
      rooms: ['bridge', 'fun', 'med'], what: 'none', acc: SKPal.sandDim,
      note: '<h4>生化模式 · 感染失控</h4>' +
        '<b>上层舰岛</b>为改造体样本失控扩散，<b>下层战区</b>为前线改造体全面失控、多路封锁线告急。' +
        '开局 15 人全是人类，<b>10 秒后随机 3 人爆发为僵尸</b>；僵尸感染船员扩军，' +
        '最后幸存的人类将变身为<b>人类英雄</b>（装备 30 发无限备弹超级步枪与 3 秒冷却手雷）。' +
        '人类撑到结束或清空僵尸获胜。'
    },
    extract: {
      rooms: ['warehouse', 'armory', 'engine', 'transit', 'airlock'],
      what: 'point', acc: SKPal.sandBright,
      note: '<h4>暗舱搜打撤 · 搜刮与撤离</h4>' +
        '<b>15 人各自为战</b>：高价值物资集中于<b>货仓 / 军火库 / 引擎室</b>，搜刮装包后护送至<b>交通站</b>撤离点，' +
        '守满倒计时即可携宝撤离。阵亡会掉落背包战利品，注意交火与声纹动向。'
    },
    escape: {
      rooms: ['power', 'cam', 'engine', 'transit'],
      what: 'none', acc: SKPal.n200,
      note: '<h4>黑夜逃生 · 极暗断电突围</h4>' +
        '全船锁定<b>迷雾断电</b>！幸存者需在<b>配电室 / 监控室 / 引擎室</b>拉响 2 座应急电闸解锁逃生门，' +
        '随后全速冲向<b>交通站</b>撤离；2 名<b>猎手</b>移速更快且持续追猎。'
    },
    control: {
      rooms: ['bridge', 'armory', 'med', 'fun', 'ecosys', 'warehouse', 'airlock'],
      what: 'none', acc: SKPal.n250,
      note: '<h4>热点争夺 · 下层战区（5v5 / 6v6 / 7v7 可选）</h4>' +
        '<b>建制军（守备与控点）vs 反叛军（突击与夺点）</b>纯枪战：下层战区已陷入建制军与反叛军的正面拉锯，外部威胁同时逼近。' +
        '开局从下层主控大厅 / 仓库 / 食堂 / 军械库 / 医疗间 / 引擎室等舱室抽取 4 个热点并排成固定路线，' +
        '同一时刻只有 1 个激活；<b>热点是舱内一片带掩体的区域</b>，区域内只剩一方存活成员时每秒 +1 队伍分，争夺中双方停分，先到 150 分获胜（8 分钟保底，平分骤死）。' +
        '全员 <b>100 HP 连续血量</b>（3 枪倒）、<b>4 发弹匣</b>（走过自动拾取子弹包补弹）、连续 5 秒未受伤后呼吸回血、单槽投掷物（手雷 / 燃烧瓶 / 烟雾弹三选一，按 3/4/5 切换或 G 快捷抛投）、可钻管道（无尸体交互）。'
    },
    escort: {
      rooms: ['bridge', 'warehouse', 'cam', 'transit', 'fun', 'armory', 'med', 'airlock', 'engine', 'ecosys', 'power'],
      what: 'none', acc: SKPal.sand,
      note: '<h4>护送 VIP · 全船环线护航与破盾截杀</h4>' +
        '<b>10 名护卫 + 3000 HP 博士（11 人）vs 4 名伏击手（4v11）</b>：博士自<b>中央会议室</b>出发，沿全 11 舱单圈环线经仓库→监控室→食堂→娱乐室→军械库→医疗间→气闸→引擎→生态舱→配电室后<b>返回中央会议室</b>（共 11 段航程）。' +
        '双方使用<b>主武器/副武器（右键开镜 ADS）</b>，无出刀、无积分商店、无尸体交互；伏击方自带手雷破阵与破盾，博士以 <b>ADS 主动防御</b>拦截近身手雷。位于博士光环内的护卫持续获得护航积分。'
    },
    boss: {
      rooms: ['bridge', 'warehouse', 'ecosys', 'fun', 'engine', 'med', 'armory', 'power', 'cam', 'transit', 'airlock'],
      what: 'all', acc: SKPal.red,
      note: '<h4>头目模式 · 全船样本怪围剿（原型）</h4>' +
        '15 名船员全部编入<b>围剿小队</b>：<b>中央会议室</b>驻守唯一 <b>大头目「虚空议长」</b>，' +
        '其余 9 个房间各驻守 1 只 <b>小头目</b>。躲避弹幕与近战、集火清除全部目标；阵亡可自动复活，超时未清完则失败。'
    },
    demolition: {
      rooms: ['ecosys', 'cam', 'warehouse', 'armory'],
      what: 'point', acc: SKPal.sand,
      note: '<h4>爆破模式 · 下层战区硬核攻防（BO7 · 5v5 / 6v6 / 7v7 可选）</h4>' +
        '<b>建制军防守方（仓库）vs 反叛军进攻方（军械库）</b>单命回合制（先赢 4 回合胜，第 4 回合半场换边）：每回合 6 秒买枪准备期，进攻方携带 C4 突击依托掩体展开的 <b>A 点（生态舱）</b> 或 <b>B 点（监控室）</b> 安放并守满引爆；' +
        '防守方阻止下包、全歼进攻方或在引爆前拆除炸弹即胜该回合。'
    },
    trio: {
      rooms: ['bridge', 'armory', 'med', 'cam', 'warehouse', 'ecosys', 'power', 'transit', 'fun', 'engine', 'airlock'],
      what: 'point', acc: SKPal.n250,
      note: '<h4>经典局 · 上层舰岛社会推理</h4>' +
        '<b>上层舰岛</b>表面维持运转，但巨构遭到入侵，已混入<b>吸收了身体改造、潜伏在人群中的内鬼</b>。' +
        '本局 <b>3 名内鬼互相认脸</b>；人类阵营（含混入其中的外部来客）通过维修任务推进返航进度或搜证投票驱逐内鬼，内鬼通过隐蔽猎杀与破坏瓦解船员。'
    },
    classic: {
      rooms: ['bridge', 'armory', 'med', 'cam', 'warehouse', 'ecosys', 'power', 'transit', 'fun', 'engine', 'airlock'],
      what: 'point', acc: SKPal.n250,
      note: '<h4>盲鬼局 · 上层舰岛社会推理</h4>' +
        '<b>上层舰岛</b>的 15 人中潜伏着 <b>4 名互不相识的改造内鬼</b>——他们吸收了身体改造、藏在人群里，同类之间也只能靠亲眼所见辨认。全员猜疑链极限博弈，人类需维修推进度或搜证投票清出全部内鬼。'
    }
  };

  /* 各模式在首页的角色卡、角色说明、玩法说明（与局内 HUD / 结算同一套叫法；切回经典局自动恢复） */
  var CLASSIC_CARDS = {
    human: { title: '人 类', desc: '做任务推维修进度 · 搜尸取证 · 会议上投票', where: '26 个任务点' },
    alien: { title: '内 鬼', desc: '出刀 · 钻管道 · 破坏舱室 · 伪装成人在开会', where: '10 个管道口' }
  };
  var MODE_ROLE_COPY = {
    expedition: {
      label: '探险模式', hideAlien: true,
      human: { title: '探 险 员', desc: '暗舱搜刮构筑遗物 · 断电拉闸突围 · 击败深空首领并撤离', where: '多幕飞船探索',
        note: '<h4>探险员 · 多幕舱段推进</h4>逐幕深入飞船高危舱段，每完成一幕可三选一装配战术遗物（扩容弹匣 / 强光手电 / 纳米护甲 / 穿甲弹等），击败中央会议室首领「虚空议长」后经气闸安全撤离。' },
      rules: '单人多幕飞船探险：依次推进暗舱搜刮、断电应急拉闸、高危舱段突围与中央会议室「虚空议长」终局决战，每幕可选择战术遗物强化装备，最终由气闸撤离。'
    },
    brawl: {
      label: '人类守卫核心', hideAlien: false,
      human: { title: '人 类', desc: '躲开内鬼追杀 · 开枪反击 · 拾取物资箱进化', where: '3 名人类',
        note: '<h4>人类 · 活到倒计时结束</h4>人类初始 1 血，靠拾取物资箱积累进化：解锁子弹上限、回血与击杀回血，坚持到倒计时归零即胜。按 <code>空格</code> 开枪，<code>E</code> 交互。' },
      alien: { title: '内 鬼', desc: '无限复活 · 冲刺/地道 · 飞刀猎杀人类', where: '12 名内鬼',
        note: '<h4>内鬼 · 持续围猎</h4>无限复活，<code>Q</code> 点按出刀 / 长按蓄力飞刀，<code>E</code> 短按加速 / 长按出管道；击倒全部人类即胜。' },
      rules: '<b>3 名人类</b>对抗<b>12 名无限复活的内鬼</b>。人类撑到倒计时结束（60/90/120 秒或无尽快乐）获胜；击倒内鬼可进化、回血、补弹。内鬼可出刀、飞刀、冲刺、钻地道，并可切换明亮/正常/迷雾视野。'
    },
    bio: {
      label: '生化模式', hideAlien: false,
      human: { title: '人 类', desc: '20+60 步枪 · 三栏投掷 · 积分商城升级', where: '开局 15 人',
        note: '<h4>人类 · 别被感染</h4>开局 10 秒后爆发 1 只三档母体与 2 只一档僵尸。人类开局满配三栏投掷物（<code>3/4/5</code> 选栏、<code>G</code> 投出），弹药箱回满子弹与投掷物；积分按人类减少而倍率提升，按 <code>Z</code> 买补给包、<code>X/C/V</code> 强化伤害/血量/移速（各上限 2 次），每 3 杀回 100 血。存活 ≤2 人变身为<b>人类英雄</b>（1000 血、<b>40 伤</b>超级步枪/1.5s 换弹/<b>爆头×2/命中击退+减速</b>、<b>100~205 伤</b>击退手雷 3s 冷却）。撑到结束或清空僵尸获胜。' },
      alien: { title: '僵 尸', desc: '感染船员 · 飞刀 · 2/5/8 三档进化', where: '10s 后爆发 3 只',
        note: '<h4>僵尸 · 感染扩军</h4><code>Q</code> 点按出刀 / 长按飞刀，<code>E</code> 短按加速 / 长按出管道；复活 4 秒，禁用商城；进化阈值 <b>2/5/8</b>：一档移速+10%且飞刀 20 米/秒，二档 200 血/飞刀 5s/冲刺 10s/蓄力不减速，三档 300 血/免疫减速与击退/命中按人数回血 100/飞刀小幅追踪。' },
      rules: '开局 15 人全是人类，<b>10 秒后爆发 1 只三档母体 + 2 只一档僵尸</b>（12 名人类对 3 只僵尸）。人类靠积分商城（Z/X/C/V）强化与三栏投掷物求生，每 3 杀回 100 血；存活 ≤2 人变身人类英雄。人类撑到结束或清空僵尸获胜。'
    },
    extract: {
      label: '暗舱搜打撤', hideAlien: true,
      human: { title: '搜 刮 者', desc: '搜刮物资装包 · 活着送到交通站撤离', where: '15 人各自为战',
        note: '<h4>搜刮者 · 携宝撤离</h4>15 人各自为战：在<b>货仓 / 军火库 / 引擎室</b>搜刮高价值物资装包，护送至<b>交通站</b>撤离点守满倒计时即成功撤离；阵亡会掉落背包，时间耗尽或只剩最后幸存者时结算。' },
      rules: '15 人各自为战：在<b>货仓 / 军火库 / 引擎室</b>搜刮高价值物资装包，带到<b>交通站</b>撤离点并守满倒计时即可携宝撤离；阵亡会掉落背包物资，注意交火与声纹。时间耗尽或仅剩最后幸存者时按是否带物资/已撤离结算。'
    },
    escape: {
      label: '黑夜逃生', hideAlien: false,
      human: { title: '幸 存 者', desc: '拉响 2 座应急电闸 · 冲向交通站撤离', where: '13 名幸存者',
        note: '<h4>幸存者 · 断电突围</h4>全船固定迷雾断电。在<b>配电室 / 监控室 / 引擎室</b>拉响 2 座应急电闸打开逃生门，随后冲向逃生门撤离；<code>E</code> 交互/拉闸，<code>空格</code> 开枪，小心移速更快的猎手。' },
      alien: { title: '猎 手', desc: '全船断电追猎 · 阻止幸存者拉闸逃生', where: '2 名猎手',
        note: '<h4>猎手 · 追猎幸存者</h4>移速更快且持续追猎，<code>Q</code> 出刀、<code>空格</code> 开枪；优先阻止幸存者拉满电闸并打开逃生门。' },
      rules: '全船固定<b>迷雾断电</b>：幸存者在<b>配电室 / 监控室 / 引擎室</b>拉响 2 座应急电闸解锁逃生门，再冲向交通站撤离；<b>2 名猎手</b>移速更快且持续追猎。有幸存者成功逃生则幸存者方胜，否则猎手胜。'
    },
    control: {
      label: '热点争夺', hideAlien: false,
      human: { title: '建 制 军', desc: '守备与控点 · 抢占热点 · 清掉反叛军 · 守住区域拿分', where: '7 人 · 对称竞技',
        note: '<h4>建制军 · 守备与控点</h4>下层战区已陷入建制军与反叛军的正面拉锯。纯枪战（5v5 / 6v6 / 7v7 可选）：独占热点区域每秒 +1 队伍分，队伍每得 1 分、当时仍在区域内的建制军队员各 +1 站点分（计入个人总分）。<b>100 HP 连续血量</b>（3 枪倒）、<b>4 发弹匣</b>、连续 5 秒未受伤后呼吸回血、单槽投掷物（手雷 / 燃烧瓶 / 烟雾弹）、钻管道、走过自动拾取子弹包补弹（无尸体交互）。' },
      alien: { title: '反 叛 军', desc: '突击与夺点 · 争夺热点 · 击杀建制军 · 阻止对方控点', where: '7 人 · 对称竞技',
        note: '<h4>反叛军 · 突击与夺点</h4>与建制军完全同配置的纯枪战：独占热点区域每秒 +1 队伍分，队伍每得 1 分、当时仍在区域内的反叛军队员各 +1 站点分（计入个人总分）。先到 150 分或 8 分钟分高者胜。' },
      rules: '<b>建制军 vs 反叛军（5v5 / 6v6 / 7v7 可选，默认 7v7）</b>下层战区纯枪战：按住右键开镜精准爆头（2x 伤害）、[3/4/5] 切雷或按 G 快捷蓄力抛投、钻管道、走过自动拾取子弹包补弹（本模式无搜尸交互）。每局从下层甲板舱室抽 4 个热点排成固定路线轮换；独占热点区域每秒 +1 队伍分，先到 150 分或 8 分钟保底分高者胜。队伍每得 1 分，当时仍在区域内的该队存活队员各 +1 站点分并计入个人总分。'
    },
    escort: {
      label: '护送 VIP', hideAlien: false,
      human: { title: '护 卫', desc: '护 3000 血博士走完全船环线 · 护 200 治疗盾不被打破', where: '10 护卫 + 1 博士（11 人）',
        note: '<h4>护卫 · 守住博士与治疗护盾</h4>使用 [1] 主武器 / [2] 副武器（右键 ADS，<code>R</code> 换弹），无刀、无商店、无尸体交互，备弹每 5 秒自动恢复 +5。位于博士 4.5 米光环内的护卫持续获得护航积分（每秒 +1 分，计入个人战局积分与结算榜），贴身待在光环内可推进并持续得分。医疗间非满血治疗 10s（前 5s +100/s、后 5s +200/s，共 +1500）并挂载 <b>200 等效治疗护盾</b>（优先替博士与医疗无人机挡弹挡雷，<b>打穿 200 立即停治</b>，满 10s 剩余护盾自然消散）。' },
      alien: { title: '伏 击 手', desc: '手雷破 200 盾/骗 ADS · 步枪点射 · 残血回血拉扯', where: '伏击方 4 人',
        note: '<h4>伏击手 · 手雷与远程火力截杀</h4>已取消出刀：<code>1</code>/<code>2</code> 切主武器/副武器（右键 ADS），<code>3</code>（或点第 3 槽）切手雷再按开火键，或任意槽位按 <code>G</code> 直接投雷；开局/复活自带 1 颗手雷，<b>每 4 秒恢复 1 颗（上限 2，<b>有 1 颗即可投掷</b>）</b>，爆炸附带 <b>50% 减速 2 秒</b>（击退仅对护卫生效，博士免疫击退）；备弹每 3 秒 +5、换弹 1.5 秒，投完耗尽自动切回主武器。<b>连续 3 秒不扣血开始呼吸回血（每 3s +30）</b>。<code>E</code> 钻管道（25s 冷却）或每人 1 次破坏当前舱室电源（熄灯 20s）。博士 ADS 有 10s 冷却，抓冷却窗口灌雷打穿治疗盾。' },
      rules: '护卫方（10 护卫 + <b>3000 HP</b> 博士，共 11 人）护送博士从<b>中央会议室</b>出发走完全船 11 舱单圈 11 段航程（仓库→监控室→食堂→娱乐室→军械库→医疗间→气闸→引擎→生态舱→配电室→中央会议室）并安全返航即胜；<b>4 名伏击手</b>在 240 秒内击倒博士或拖到超时即胜，非博士阵亡 5.5 秒后重生。<br><br><b>共同规则</b>：全员无出刀、无积分商店（Z/X/C/V 不兑换、得分不乘 3）、无尸体交互；除博士外均配主武器/副武器与 ADS；护卫无备弹商店时备弹每 5 秒自动 +5，<b>伏击手每 3 秒 +5 且换弹 1.5 秒</b>。护送手雷爆炸附带 <b>50% 减速 2 秒</b>（击退仅对护卫生效，博士免疫击退）。位于博士 4.5 米光环内的存活护卫每秒 +1 护航分（计入个人战局积分与结算榜），离开光环或倒地即停止。<br><b>博士机制</b>：护佑光环推进与计分；<b>ADS 主动防御</b>自动销毁进入 <b>4.5 米</b>的敌方手雷（不爆炸，冷却 <b>10 秒</b>）并向投掷者/来袭方向还击 <b>3 发 25 伤</b>点射（射程 20 米）；<b>博士受击同样触发 ADS 受击还击</b>（独立冷却，一档 10s / 二档起 7s；看不到射手时沿来袭方向盲射）；<b>受击减速</b>每次受击刷新 3 秒时长并叠 1 层（每层 -10% 移速，最多 3 层 -30%），连续 3 秒未受击清零恢复；治疗护盾优先于跨档护盾承伤；博士受击低于 2000 / 1000 血进入二/三档并获 1000 点跨档护盾（20 秒均匀衰减，50 点/秒，三档韧性 50%、ADS +3 发、二档移速 +0.5 米/秒）。<br><b>光环与护卫职责</b>：护卫在博士 4.5 米光环内连续停留 3 秒后每秒回 10 血（离开即重置连续计时）；血量 ≤50% 且距博士 ≤10 米的残血护卫会切「回血职责」进入光环回血，满血后回外侧值守（满血护卫常驻阵型外圈）；博士因光环内无护卫而停滞时，9 米内最近一名健康护卫会切「护送职责」进入光环贴身护送，保证博士持续推进（护送优先级高于阵型/防区）。战绩面板（Tab 实时榜与结算表）分别为伏击方统计<b>对博士伤害</b>与<b>对护卫伤害</b>；被护盾吸收的伤害以括号显示，不计入真实有效伤害。'
    },
    boss: {
      label: '头目模式', hideAlien: true,
      human: { title: '围 剿 队 员', desc: '集火清除大小头目 · 躲避弹幕与近战', where: '围剿小队 15 人',
        note: '<h4>围剿队员 · 全船清怪</h4>15 名船员组成围剿小队：<b>中央会议室</b>驻守大头目「虚空议长」，其余 9 舱各 1 只小头目。按 <code>空格</code> 开枪、<code>E</code> 交互，注意躲开弹幕与近战；阵亡可自动复活，超时未清完则失败。' },
      rules: '15 名船员编成<b>围剿小队</b>：清除<b>中央会议室</b>的大头目「虚空议长」与其余 9 个舱室的 9 只小头目。躲避弹幕与近战，阵亡可自动复活；全部清除即胜，超时仍有头目存活则失败。'
    },
    demolition: {
      label: '爆破模式', hideAlien: false,
      human: { title: '建制军 · 防守方', desc: '守住 A/B 包点 · 阻止下包或拆除 C4', where: '7 人防守 · 单命',
        note: '<h4>建制军 · 防守方</h4>下层战区单命回合制（先赢 4 局胜）：防守 <b>A 点（生态舱）</b> 与 <b>B 点（监控室）</b>，阻止反叛军下包或全歼对手；若炸弹已安放，贴近包点按 <code>E</code>（或原地驻停）读条 4.5s 拆除 C4。' },
      alien: { title: '反叛军 · 进攻方', desc: '携带 C4 突击 A/B 点 · 下包并守护引爆', where: '7 人进攻 · 单命',
        note: '<h4>反叛军 · 进攻方</h4>下层战区单命回合制（先赢 4 局胜）：持包队员进入 <b>A 点（生态舱）</b> 或 <b>B 点（监控室）</b> 按 <code>E</code>（或原地驻停）读条 3.5s 安放 C4，并守满 35s 引爆；持包者阵亡后队友可拾回炸弹。' },
      rules: '<b>下层战区硬核单命爆破（BO7 · 先胜 4 局 · 5v5 / 6v6 / 7v7 可选，默认 7v7）</b>：反叛军携带 C4 突击 <b>A 点（生态舱）</b> 或 <b>B 点（监控室）</b> 下包（3.5s）并守护 35s 引爆；建制军阻止下包、全歼进攻方或拆除 C4（4.5s）赢下回合。'
    },
    trio: {
      label: '经典局', hideAlien: false,
      human: { title: '人 类', desc: '修满返航进度 · 搜证开会 · 投票驱逐潜伏内鬼', where: '15 人 · 3 明鬼',
        note: '<h4>人类 · 上层舰岛</h4>巨构遭到入侵，上层舰岛已混入<b>吸收了身体改造、潜伏在人群中的内鬼</b>。本局 3 名内鬼互相认脸；人类（含刚接驳进场的外部来客）做任务推进维修进度、搜证取证、在会上投票驱逐内鬼。' },
      alien: { title: '内 鬼', desc: '吸收身体改造 · 潜伏人群 · 出刀破坏与伪装', where: '3 名明鬼 · 互相认脸',
        note: '<h4>内鬼 · 潜伏者</h4>开局即与同类互相认出（头顶标有 <b>◆同族</b>）。通过隐蔽猎杀、钻管道与破坏舱室瓦解上层舰岛，并在会议上伪装成人类。' },
      rules: '上层舰岛 15 人社会推理：巨构遭入侵，3 名吸收身体改造的内鬼潜伏人群并互相认脸。人类通过维修任务推进返航进度或搜证投票驱逐内鬼；内鬼通过隐蔽猎杀与破坏获胜。'
    },
    classic: {
      label: '盲鬼局', hideAlien: false,
      human: { title: '人 类', desc: '修满返航进度 · 搜证开会 · 找出互不相识的 4 名内鬼', where: '15 人 · 4 盲鬼',
        note: '<h4>人类 · 上层舰岛</h4>巨构遭到入侵，上层舰岛混入了 <b>4 名吸收了身体改造的潜伏内鬼</b>，且同类之间互不相识。人类需推进维修进度或通过搜证与会议投票清出全部内鬼。' },
      alien: { title: '内 鬼', desc: '吸收身体改造 · 互不相识 · 靠亲眼所见认出同类', where: '4 名盲鬼 · 互不相识',
        note: '<h4>内鬼 · 盲鬼局</h4>同类之间没有队友名单——只有亲眼看见对方出刀 / 钻管道 / 破坏，才会认出他是队友。' },
      rules: '上层舰岛 15 人盲鬼高阶局：4 名内鬼互不相识，其中混入了吸收身体改造的潜伏者。全员猜疑链极限博弈，人类靠维修推进度或搜证投票清出全部内鬼。'
    }
  };
  var modeHighlightActive = false;
  var curMode = null;
  var uiBound = false;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ---------------- 整船 SVG（与对局同一份地图数据） ---------------- */
  function shipSVG(id) {
    var out = ['<svg id="' + (id || 'home-ship') + '" viewBox="0 0 ' + M.bounds.w + ' ' + M.bounds.h +
      '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'];
    M.corridors.forEach(function (c) {
      out.push('<polyline class="corr" points="' + c.pts.map(function (p) {
        return p[0].toFixed(1) + ',' + p[1].toFixed(1);
      }).join(' ') + '" stroke-width="' + M.scale.corridor_w + '"/>');
    });
    M.rooms.forEach(function (r) {
      out.push('<polygon class="room ' + (r.light === 'dark' ? 'dark' : 'lit') +
        '" data-room="' + r.id + '" points="' + r.poly.map(function (p) {
          return p[0].toFixed(1) + ',' + p[1].toFixed(1);
        }).join(' ') + '"/>');
    });
    M.cover.forEach(function (c) {
      out.push('<rect class="cover" data-room="' + c.room + '" x="' + c.x + '" y="' + c.y +
        '" width="' + c.w + '" height="' + c.h + '"/>');
    });
    M.points.forEach(function (p) {
      out.push('<circle class="pt ' + (p.kind === 'hard' ? 'hard' : 'norm') +
        '" data-room="' + p.room + '" cx="' + p.x + '" cy="' + p.y + '" r="0.42"/>');
    });
    M.pipes.forEach(function (q) {
      out.push('<circle class="pipe" data-room="' + q.room + '" cx="' + q.x + '" cy="' + q.y +
        '" r="0.85"/>');
    });
    M.rooms.forEach(function (r) {
      /* 与游戏内房名一致：label 再往下 1.2 米，避免名字压在房间顶边上 */
      out.push('<text class="rlabel" x="' + r.label[0] + '" y="' + (r.label[1] + 1.2) + '">' +
        esc(r.name) + '</text>');
    });
    out.push('</svg>');
    return out.join('');
  }

  function anchors() {
    var ship = document.getElementById('home-ship');
    if (!ship) return null;
    if (ship.__idx) return ship.__idx;
    var rooms = [].slice.call(ship.querySelectorAll('.room'));
    ship.__idx = {
      ship: ship,
      rooms: rooms,
      labels: [].slice.call(ship.querySelectorAll('.rlabel')),
      covers: [].slice.call(ship.querySelectorAll('.cover')),
      pts: [].slice.call(ship.querySelectorAll('.pt')),
      pipes: [].slice.call(ship.querySelectorAll('.pipe'))
    };
    return ship.__idx;
  }

  function applyHighlight(a, noteHtml) {
    var idx = anchors();
    if (!idx || !a) return;
    var set = {};
    a.rooms.forEach(function (id) { set[id] = 1; });
    idx.ship.classList.add('hl');
    idx.ship.style.setProperty('--acc', a.acc);
    var on = {};
    idx.rooms.forEach(function (el, i) {
      var hit = !!set[el.getAttribute('data-room')];
      el.classList.toggle('on', hit);
      if (hit) on[el.getAttribute('data-room')] = 1;
      if (idx.labels[i]) idx.labels[i].classList.toggle('on', hit);
    });
    idx.covers.forEach(function (el) {
      el.classList.toggle('on', !!on[el.getAttribute('data-room')]);
    });
    idx.pts.forEach(function (el) {
      el.classList.toggle('on', (a.what === 'point' || a.what === 'all') && !!on[el.getAttribute('data-room')]);
    });
    idx.pipes.forEach(function (el) {
      el.classList.toggle('on', (a.what === 'pipe' || a.what === 'all') && !!on[el.getAttribute('data-room')]);
    });
    var note = document.getElementById('home-note');
    if (note && noteHtml != null) {
      note.innerHTML = noteHtml;
      note.classList.add('show');
    }
  }

  /* 按当前模式改写首页身份卡文字；extract / boss 等无阵营对抗的模式隐藏「内鬼/僵尸」卡 */
  function setRoleCard(role, info) {
    var card = document.querySelector('#home-roles [data-role="' + role + '"]');
    if (!card) return;
    if (!info) { card.style.display = 'none'; return; }
    card.style.display = '';
    var b = card.querySelector('span > b');
    if (b) b.textContent = info.title;
    var d = card.querySelector('span > span');
    if (d) d.textContent = info.desc;
    var w = card.querySelector('.where');
    if (w) w.textContent = info.where;
  }

  /* 竞技对抗（热点 / 爆破）队伍规模动态文案：选 5v5 / 6v6 / 7v7 时角色卡 where 同步刷新 */
  function curTeamSizeFromDom() {
    var sel = document.querySelector('#home-team-size [data-team-size].sel');
    var n = sel ? parseInt(sel.getAttribute('data-team-size'), 10) : 7;
    return (n === 5 || n === 6 || n === 7) ? n : 7;
  }
  function teamSizeWhere(mode, role, n) {
    if (mode === 'control') return n + ' 人 · 阵营对抗';
    if (mode === 'demolition') return n + ' 人' + (role === 'human' ? '防守' : '进攻') + ' · 单命';
    return null;
  }
  function withTeamWhere(mode, role, info, n) {
    if (!info) return info;
    var w = teamSizeWhere(mode, role, n);
    if (!w) return info;
    return { title: info.title, desc: info.desc, where: w, note: info.note };
  }

  /* V4.2：仅下层对抗模式（热点 / 爆破）为阵营卡挂 data-team（建制军 / 反叛军，CSS 沿用 blue/red 语义令牌） */
  function applyRoleTeamAttrs(mode) {
    var blueRed = (mode === 'control' || mode === 'demolition');
    var cards = document.querySelectorAll('#home-roles [data-role]');
    for (var i = 0; i < cards.length; i++) {
      var role = cards[i].getAttribute('data-role');
      if (blueRed && role === 'human') cards[i].setAttribute('data-team', 'blue');
      else if (blueRed && role === 'alien') cards[i].setAttribute('data-team', 'red');
      else cards[i].removeAttribute('data-team');
    }
  }

  /* 右栏阵营区小标题随模式切换（仅对抗模式使用建制军 / 反叛军口径） */
  var ROLES_CAP_BY_MODE = {
    control: '选 择 阵 营（建制军 / 反叛军）',
    demolition: '选 择 阵 营（建制军 / 反叛军）',
    brawl: '选 择 阵 营（人类 / 内鬼）',
    trio: '选 择 阵 营（人类 / 内鬼）',
    classic: '选 择 阵 营（人类 / 内鬼）',
    bio: '选 择 阵 营（人类 / 僵尸）',
    escort: '选 择 阵 营（护卫 / 伏击手）'
  };
  function syncRolesCap(mode) {
    var cap = document.getElementById('home-roles-cap');
    if (!cap) return;
    cap.textContent = ROLES_CAP_BY_MODE[mode] || '选 择 阵 营';
  }

  function applyModeCards(mode) {
    applyRoleTeamAttrs(mode);
    syncRolesCap(mode);
    var mc = mode && MODE_ROLE_COPY[mode];
    if (!mc) {
      setRoleCard('human', CLASSIC_CARDS.human);
      setRoleCard('alien', CLASSIC_CARDS.alien);
      return;
    }
    var ts = curTeamSizeFromDom();
    setRoleCard('human', withTeamWhere(mode, 'human', mc.human || CLASSIC_CARDS.human, ts));
    setRoleCard('alien', mc.hideAlien ? null : withTeamWhere(mode, 'alien', mc.alien || CLASSIC_CARDS.alien, ts));
    if (mc.hideAlien) {
      var alienSel = document.querySelector('#home-roles [data-role="alien"].sel');
      if (alienSel) {
        var h = document.querySelector('#home-roles [data-role="human"]');
        if (h) h.click();
      }
    }
  }

  /* 高级战术参数抽屉：默认折叠，摘要行实时反映当前生效的队伍规模/时长/视野/AI 难度 */
  function syncAdvSummary() {
    var sum = document.getElementById('cfg-adv-summary');
    if (!sum) return;
    var parts = [];
    var tsBox = document.getElementById('home-team-size');
    if (tsBox && !tsBox.hidden) {
      var tsel = tsBox.querySelector('[data-team-size].sel');
      if (tsel) { var n = tsel.getAttribute('data-team-size'); parts.push(n + 'v' + n); }
    }
    var bdur = document.getElementById('home-brawl-dur');
    if (bdur && !bdur.hidden) {
      var bd = bdur.querySelector('[data-brawl-dur].sel b');
      if (bd) parts.push(bd.textContent.trim());
      var bf = bdur.querySelector('[data-brawl-fog].sel b');
      if (bf) parts.push(bf.textContent.trim());
    }
    var cd = document.getElementById('home-core-dur');
    if (cd && !cd.hidden) {
      var cdb = cd.querySelector('[data-core-dur].sel b');
      if (cdb) parts.push(cdb.textContent.trim());
    }
    var tp = document.getElementById('home-tactical-panel');
    var ev = document.getElementById('home-ext-vis');
    if (tp && !tp.hidden && ev && !ev.hidden) {
      var evb = ev.querySelector('[data-ext-vis].sel b');
      if (evb) parts.push(evb.textContent.trim());
    }
    var en = document.querySelector('#home-ai-diff [data-ai-diff-group="enemy"] button.sel');
    var al = document.querySelector('#home-ai-diff [data-ai-diff-group="ally"] button.sel');
    parts.push('AI ' + (en ? en.textContent.trim() : '低') + '/' + (al ? al.textContent.trim() : '低'));
    sum.textContent = parts.join(' · ');
  }

  function bindAdvDrawer() {
    var btn = document.getElementById('cfg-adv-toggle');
    var body = document.getElementById('cfg-adv-body');
    if (!btn || !body || btn.__advBound) return;
    btn.__advBound = true;
    btn.addEventListener('click', function () {
      var open = body.hidden;
      body.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      syncAdvSummary();
    });
    syncAdvSummary();
  }

  function pickedModeFromDom() {
    /* 双战区：只读当前可见战区面板里的选中模式（bio 两张卡各属 deck2/deck1，用面板作用域区分） */
    var secs = document.querySelectorAll('#home-mode [data-cfg-sec]');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].hidden) continue;
      var b = secs[i].querySelector('[data-mode].sel:not(.mode-dev)');
      if (b) return b.getAttribute('data-mode');
    }
    var gsel = document.querySelector('#home-mode-groups [data-mode-group].sel');
    var grp = gsel ? gsel.getAttribute('data-mode-group') : 'deck2';
    return grp === 'deck1' ? 'trio' : 'control';
  }

  /* 双战区硬切割：地图由战区 Tab / 模式卡唯一决定，右栏已无选图模块。
     此处仅做旧页面兼容（若仍存在 #cfg-map-list 则同步置灰态），不再反向切换地图，避免与 main.js 的切图调度冲突。 */
  function supportsMapMode(mapId, mode) {
    if (global.SKMaps && typeof global.SKMaps.supportsMode === 'function') {
      return global.SKMaps.supportsMode(mapId, mode);
    }
    return true;
  }

  function syncMapAvailability(mode) {
    var list = document.getElementById('cfg-map-list');
    if (!list) return;
    var m = mode || curMode || 'control';
    var btns = list.querySelectorAll('[data-map-id]');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var id = btn.getAttribute('data-map-id');
      var ok = supportsMapMode(id, m);
      btn.classList.toggle('is-disabled', !ok);
      btn.setAttribute('aria-disabled', ok ? 'false' : 'true');
      var lock = btn.querySelector('.cfg-map-lock');
      if (!ok) {
        if (!lock) {
          lock = document.createElement('i');
          lock.className = 'cfg-map-lock';
          lock.textContent = '当前模式不可用';
          btn.appendChild(lock);
        }
        lock.hidden = false;
      } else if (lock) {
        lock.hidden = true;
      }
    }
  }

  function highlight(role) {
    /* 娱乐 / 战术模式下点角色卡：显示该模式专属角色说明，不串回经典「做任务/出刀投票」 */
    var mc = curMode && MODE_ROLE_COPY[curMode];
    if (mc && (role === 'human' || role === 'alien') && mc[role]) {
      modeHighlightActive = true;
      applyHighlight(MODE_ANCHOR[curMode] || ANCHOR[role], mc[role].note);
      return;
    }
    modeHighlightActive = false;
    var a = ANCHOR[role] || ANCHOR.human;
    var html = a.note;
    if (role === 'alien') {
      var modeEl = document.querySelector('[data-mode].sel') || document.querySelector('[data-mode].on');
      var isBlind = modeEl && (modeEl.getAttribute('data-mode') === 'classic' || modeEl.getAttribute('data-mode') === 'blind');
      html = html.replace('__MATE_RULE__', isBlind
        ? '同类之间没有队友名单——只有亲眼看见对方出刀 / 钻管道 / 破坏，才会认出他是队友。'
        : '明鬼模式：开局即与同类互相认出（头顶标有 <b>◆同族</b>）。');
    }
    applyHighlight(a, html);
  }

  function syncControlLoadoutUi(mode) {
    var host = document.getElementById('home-tactical-panel');
    if (!host) return;
    var row = document.getElementById('home-ctrl-loadout');
    if (mode !== 'control') {
      if (row) row.style.display = 'none';
      return;
    }
    /* V4.7：局外热点道具选择改为直接读写 SKLoadout 当前出战背包，与局内真源统一（不再使用 SKLoadoutChoice） */
    var cur = 'grenade';
    if (window.SKLoadout && typeof window.SKLoadout.getActiveBag === 'function') {
      var _bag = window.SKLoadout.getActiveBag() || {};
      if (_bag.lethal === 'grenade' || _bag.lethal === 'molotov') cur = _bag.lethal;
      else if (_bag.tactical === 'smoke') cur = 'smoke';
    }
    if (!row) {
      row = document.createElement('div');
      row.id = 'home-ctrl-loadout';
      row.className = 'ctrl-loadout';
      row.innerHTML = '<span class="ctrl-loadout-lbl">热点战术道具：</span>' +
        '<button type="button" class="ctrl-loadout-btn" data-ctrl-pick="grenade">手雷</button>' +
        '<button type="button" class="ctrl-loadout-btn" data-ctrl-pick="molotov">燃烧瓶</button>' +
        '<button type="button" class="ctrl-loadout-btn" data-ctrl-pick="smoke">烟雾弹</button>';
      row.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest('[data-ctrl-pick]') : null;
        if (!b) return;
        var val = b.getAttribute('data-ctrl-pick');
        if (window.SKLoadout && typeof window.SKLoadout.setBagField === 'function') {
          var idx = (typeof window.SKLoadout.getActiveBagIndex === 'function') ? window.SKLoadout.getActiveBagIndex() : 0;
          if (val === 'smoke') window.SKLoadout.setBagField(idx, 'tactical', 'smoke');
          else window.SKLoadout.setBagField(idx, 'lethal', val);
        }
        syncControlLoadoutUi('control');
      });
      host.appendChild(row);
    }
    row.style.display = 'flex';
    var btns = row.querySelectorAll('[data-ctrl-pick]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('sel', btns[i].getAttribute('data-ctrl-pick') === cur);
    }
  }

  function highlightMode(mode) {
    if (mode) {
      curMode = mode;
      applyModeCards(mode);
      syncControlLoadoutUi(mode);
      syncMapAvailability(mode);
    }
    var ma = mode && MODE_ANCHOR[mode];
    if (ma) {
      modeHighlightActive = true;
      applyHighlight(ma, ma.note);
      return;
    }
    if (modeHighlightActive) {
      var onRole = document.querySelector('[data-role].sel') || document.querySelector('[data-role].on');
      highlight(onRole ? onRole.getAttribute('data-role') : 'human');
    }
  }

  /* ---------------- 真实统计 ---------------- */
  function fillStats() {
    var wrap = document.getElementById('home-stats');
    if (!wrap) return;
    var hard = M.points.filter(function (p) { return p.kind === 'hard'; }).length;
    var items = [
      [M.rooms.length, '舱室'],
      [M.cover.length, '硬掩体'],
      [M.points.length, '任务点'],
      [hard, '高难'],
      [M.pipes.length, '管道口'],
      [WIN, '分返航']
    ];
    wrap.innerHTML = items.map(function (it) {
      return '<span class="chip"><b>' + it[0] + '</b>' + it[1] + '</span>';
    }).join('');
  }

  /* ---------------- 手电遮罩 ---------------- */
  function bindTorch() {
    var scene = document.getElementById('home-scene');
    var torch = document.getElementById('home-torch');
    if (!scene || !torch) return;
    scene.addEventListener('mousemove', function (e) {
      var r = scene.getBoundingClientRect();
      torch.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      torch.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  }

  /* ---------------- 身份卡 / 说明浮层 ---------------- */
  function bindUI() {
    if (!uiBound) {
      uiBound = true;
      document.addEventListener('click', function (e) {
        setTimeout(syncAdvSummary, 0);
        var card = e.target.closest ? e.target.closest('[data-role]') : null;
        if (card) {
          highlight(card.getAttribute('data-role'));
          return;
        }
        var modeBtn = e.target.closest ? e.target.closest('[data-mode]') : null;
        if (modeBtn) {
          if (modeBtn.getAttribute('aria-disabled') === 'true' || modeBtn.classList.contains('mode-dev')) return;
          var m = modeBtn.getAttribute('data-mode');
          if (m && MODE_ANCHOR[m]) {
            highlightMode(m);
            return;
          }
          var onRole = document.querySelector('[data-role].sel') || document.querySelector('[data-role].on');
          if (onRole) setTimeout(function () { highlight(onRole.getAttribute('data-role')); }, 0);
          return;
        }
        var link = e.target.closest ? e.target.closest('[data-home-info]') : null;
        if (!link) return;
        var note = document.getElementById('home-note');
        if (!note) return;
        var kind = link.getAttribute('data-home-info');
        if (kind === 'rules') {
          var mcRules = curMode && MODE_ROLE_COPY[curMode];
          if (mcRules && mcRules.rules) {
            note.innerHTML = '<h4>' + mcRules.label + ' · 玩法说明</h4>' + mcRules.rules;
          } else {
            note.innerHTML = '<h4>一局怎么玩</h4>昼夜循环：白天<b>会议</b>（发言 → 投票 → 驱逐）' +
              '→ 夜晚（各自行动）→ 天亮结算维修进度。夜晚<b>点击地面</b>移动，' +
              '<code>E</code> 交互、<code>Q</code> 出刀（内鬼）、<code>C</code> 搜尸、' +
              '<code>X</code> 收尸、<code>F</code> 施救/自救（' + SELF_REV + 's）、<code>左键/空格</code> 开枪、<code>R</code> 报告；亮舱整间可见，暗舱只有手电锥。' +
              '故障 ' + FAULT_SEC + ' 秒没人修好扣 ' + FAULT_PEN + ' 分；医疗包施救/自救与医疗无人机救起均带 ' + REVIVE_STUN + ' 秒复苏瘫痪；人类修满 <code>' + WIN + '</code> 分或清出全部内鬼即胜利。' +
              '死亡后变幽灵：穿墙全视，只能做自己剩下的任务（1.6×，最多 1 分）。' +
              '看不见的动静会以<b>声纹环</b>标出方位（越近越亮，不显示身份）。' +
              '报告有全局额度，会议不限每晚一次，但报告即开会时尸体会清场。';
          }
        } else if (kind === 'ship') {
          note.innerHTML = '<h4>这块船体是真的</h4>舱室轮廓 / 掩体 / 任务点 / 管道口全部取自 ' +
            '<code>js/data/map.js</code> 的 <code>SKMapData</code>，与对局用的是同一份数据；' +
            '蓝图态只是主页的读法，进局后叠上 <code>base-lit.webp</code> 烘焙图与迷雾。';
        }
        note.classList.add('show');
      });
      var rolesWrap = document.getElementById('home-roles');
      if (rolesWrap) {
        rolesWrap.addEventListener('mouseover', function (e) {
          if (!modeHighlightActive) return;
          var card = e.target.closest ? e.target.closest('[data-role]') : null;
          if (card) highlight(card.getAttribute('data-role'));
        });
      }
      global.addEventListener('sk:mode', function (ev) {
        var m = ev && ev.detail && ev.detail.mode;
        if (m) highlightMode(m);
        setTimeout(syncAdvSummary, 0);
      });
      global.addEventListener('sk:teamsize', function () {
        if (curMode === 'control' || curMode === 'demolition') applyModeCards(curMode);
        setTimeout(syncAdvSummary, 0);
      });
      global.addEventListener('sk:mapchange', function () {
        syncMapAvailability(curMode);
      });
      var initMode = pickedModeFromDom();
      if (initMode) {
        curMode = initMode;
        applyModeCards(initMode);
      }
    }
    bindTorch();
  }

  /* ---------------- 本局名单（2026-11-05） ----------------
     玩家名 + 14 个 AI 名；只写 localStorage（sk.roster.v1），不进对局状态。
     对局侧通过 SKHome.roster() 取一份**已去重、已补位**的名单。
     新输入的名字会并入本机名字库，供「随机名字」继续抽到。 */
  var RKEY = 'sk.roster.v1';
  var DN = (global.SKNames && global.SKNames.DEFAULT) || ['星尘'];
  var EX = (global.SKNames && global.SKNames.EXTRA) || [];
  var R = loadRoster();

  function cleanName(s) {
    return String(s == null ? '' : s)
      .replace(/[^\u4e00-\u9fa5A-Za-z0-9·_-]/g, '')
      .slice(0, 6);
  }
  function uniq(list) {
    var out = [];
    list.forEach(function (n) { if (n && out.indexOf(n) < 0) out.push(n); });
    return out;
  }
  function loadRoster() {
    var raw = {};
    try { raw = JSON.parse(localStorage.getItem(RKEY) || '{}') || {}; } catch (e) {}
    var me = cleanName(raw.me) || DN[0];
    var ai = Array.isArray(raw.ai) ? raw.ai.slice(0, 14).map(cleanName) : DN.slice(1, 15);
    while (ai.length < 14) ai.push('');
    var pool = uniq((Array.isArray(raw.pool) ? raw.pool : []).map(cleanName)
      .concat(DN, EX, ai, [me]));
    return { me: me, ai: ai, pool: pool };
  }
  function saveRoster() {
    try { localStorage.setItem(RKEY, JSON.stringify(R)); } catch (e) {}
  }
  function addPool(n) {
    if (!n || R.pool.indexOf(n) >= 0) return;
    R.pool.push(n);
    if (R.pool.length > 60) R.pool = R.pool.slice(-60);
  }
  function nextName(used) {
    var i;
    for (i = 0; i < R.pool.length; i++) if (used.indexOf(R.pool[i]) < 0) return R.pool[i];
    for (i = 0; i < DN.length; i++) if (used.indexOf(DN[i]) < 0) return DN[i];
    for (i = 2; i < 99; i++) if (used.indexOf('席位' + i) < 0) return '席位' + i;
    return '席位';
  }
  function syncRosterSummary() {
    var zoneEl = document.getElementById('roster-sum-zone');
    var modeEl = document.getElementById('roster-sum-mode');
    if (zoneEl) {
      var mapTag = document.getElementById('cfg-cur-map-tag');
      if (mapTag && mapTag.textContent) zoneEl.textContent = mapTag.textContent;
    }
    if (modeEl) {
      var modeTag = document.getElementById('cfg-cur-mode-tag');
      if (modeTag && modeTag.textContent) modeEl.textContent = modeTag.textContent;
    }
  }
  function rollSingleAi(k) {
    if (!(k >= 0) || k >= 14) return;
    var used = [R.me].concat(R.ai);
    var cands = R.pool.filter(function (n) { return n && used.indexOf(n) < 0; });
    var picked = cands.length ? cands[Math.floor(Math.random() * cands.length)] : nextName(used);
    R.ai[k] = picked;
    saveRoster();
    fillRosterInputs();
  }
  function fillRosterInputs() {
    var me = document.getElementById('home-name-me');
    if (me) me.value = R.me;
    var grid = document.getElementById('home-name-ai');
    if (!grid) return;
    var out = [];
    R.ai.forEach(function (n, k) {
      var seatNo = k + 2;
      var numStr = seatNo < 10 ? ('0' + seatNo) : String(seatNo);
      out.push(
        '<div class="roster-card">' +
          '<span class="roster-card-num">' + numStr + '</span>' +
          '<div class="roster-card-ava roster-ava-sprite" role="img" aria-label="席位 ' + numStr + ' 头像" style="background-image:url(\'assets/scene/crew/crew-' + numStr + '.webp\')"></div>' +
          '<input data-ai="' + k + '" maxlength="6" autocomplete="off" spellcheck="false" value="' + esc(n) + '" aria-label="AI ' + (k + 1) + ' 的名字">' +
          '<button type="button" class="roster-roll-btn" data-ai-roll="' + k + '" title="随机此席位代号" aria-label="随机席位 ' + numStr + ' 代号">↻</button>' +
        '</div>'
      );
    });
    grid.innerHTML = out.join('');
    var cnt = document.getElementById('home-names-count');
    if (cnt) cnt.textContent = '1 玩家 + 14 AI';
    syncRosterSummary();
  }
  function collectRoster() {
    var meEl = document.getElementById('home-name-me');
    var me = cleanName(meEl && meEl.value) || R.me || DN[0];
    var inputs = [].slice.call(document.querySelectorAll('#home-name-ai input'));
    var used = [me], ai = [];
    addPool(me);
    inputs.forEach(function (el, k) {
      var n = cleanName(el.value);
      if (n) addPool(n);
      if (!n || used.indexOf(n) >= 0) n = nextName(used);
      used.push(n);
      ai.push(n);
    });
    while (ai.length < 14) { var n2 = nextName(used); used.push(n2); ai.push(n2); }
    R.me = me; R.ai = ai;
    saveRoster();
    fillRosterInputs();
    return { me: me, ai: ai.slice(0, 14) };
  }
  function randomRoster() {
    var pool = R.pool.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    var used = [];
    var me = pool[0] || DN[0];
    used.push(me);
    var ai = [];
    for (var k = 0; k < 14; k++) {
      var n = pool[k + 1];
      if (!n || used.indexOf(n) >= 0) n = nextName(used);
      used.push(n); ai.push(n);
    }
    R.me = me; R.ai = ai;
    saveRoster(); fillRosterInputs();
  }
  function resetRoster() {
    R.me = DN[0];
    R.ai = DN.slice(1, 15);
    saveRoster(); fillRosterInputs();
  }
  function bindRoster() {
    var me = document.getElementById('home-name-me');
    if (me) me.addEventListener('change', function () {
      R.me = cleanName(me.value) || R.me;
      addPool(R.me); saveRoster();
    });
    var grid = document.getElementById('home-name-ai');
    if (grid) {
      grid.addEventListener('change', function (e) {
        var el = e.target;
        if (!el || !el.getAttribute) return;
        var k = +el.getAttribute('data-ai');
        if (!(k >= 0) || k >= 14) return;
        var n = cleanName(el.value);
        if (n) addPool(n);
        R.ai[k] = n;
        saveRoster();
      });
      grid.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-ai-roll]') : null;
        if (!btn) return;
        var k = +btn.getAttribute('data-ai-roll');
        if (k >= 0 && k < 14) rollSingleAi(k);
      });
    }
    global.addEventListener('sk:mode', syncRosterSummary);
    var rb = document.getElementById('home-names-random');
    if (rb) rb.addEventListener('click', randomRoster);
    var rs = document.getElementById('home-names-reset');
    if (rs) rs.addEventListener('click', resetRoster);
    fillRosterInputs();
  }

  function buildShip(host, id) {
    if (!host) return null;
    host.innerHTML = shipSVG(id);
    return host.querySelector('svg');
  }

  function boot() {
    var host = document.getElementById('home-ship-host');
    if (!host) return;
    buildShip(host, 'home-ship');
    fillStats();
    bindUI();
    bindRoster();
    bindAdvDrawer();
    highlight('human');
    if (!curMode) curMode = pickedModeFromDom();
    syncMapAvailability(curMode);
    syncAdvSummary();
  }

  global.SKHome = {
    /* shipSVG / buildShip：给复盘页复用同一份地图绘制，避免复制房间轮廓 */
    shipSVG: shipSVG,
    buildShip: buildShip,
    highlight: highlight,
    highlightMode: highlightMode,
    syncMapAvailability: syncMapAvailability,
    syncAdvSummary: syncAdvSummary,
    /* 对局入口取名单：返回 { me, ai:[14] }，已去重、已补位；不改对局状态 */
    roster: function () { return collectRoster(); },
    refresh: function () {
      var host = document.getElementById('home-ship-host');
      if (host) host.innerHTML = '';
      boot();
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
