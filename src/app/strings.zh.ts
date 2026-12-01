// 简体中文文字表(0.2.2 以前的界面文字)。
// 首版只上 Google Play 英文(2026-12-01 大总管定),这份没有接进游戏、也不再跟着维护;
// 以后加中文时:对照 strings.ts 的 Strings 补齐缺的 key,在 strings.ts 里按系统语言挑表,再跑 npm run font。

export const zh = {
  gameName: '糖画小蚂蚁', // 暂定名,注册前先查重,定了以后只改这一处

  level: (id: number, tier: string) => `第${id}关 · ${tier}`,
  levelNo: (id: number) => `第 ${id} 关`,
  speedBadge: '2倍',
  remaining: '还剩',
  hint: '提示',
  speed: (x: number) => `${x}倍速`,
  speedUp: '加速',

  // 托盘
  more: (n: number) => `还有${n}个`,

  // 门洞两边锁着的窝
  unlockSlot: '解锁',
  toastSlotOpen: '多了一个窝',

  // 道具
  booster: {
    slot: { name: '加个窝', tip: '多一个窝，用到这关结束' },
    grab: { name: '随手拿', tip: '点一个第二、三排的盒子' },
    barrage: { name: '弹弓', tip: '随机打掉十二格' },
    vacuum: { name: '大胃王', tip: '点一个窝，把这种颜色直接吞掉' },
  },
  unlockAt: (id: number) => `第${id}关`,
  cancel: '取消',

  // 新手引导(第 1 关)
  tutor1: '点最前排的盒子，放出同色的蚂蚁',
  tutor2: '蚂蚁从画的边上往里，一块一块把糖搬回家',
  tutor3: '里面的颜色要等外面搬走才够得着',

  // 新玩法说明卡
  newMechanic: '新玩法',
  intro: {
    mystery: { title: '问号盒', body: '问号盒排到最前面才会显出颜色。\n它快到前排时，先空出一个窝等它。' },
    chain: { title: '连体盒', body: '绳子拴着的两个盒子要一起拿：\n两个都在最前排、还有两个空窝才行。\n进了窝也要两盒都派完才一起走。' },
    ice: { title: '冰块', body: '结冰的糖块要搬两趟：\n第一趟敲碎冰壳，第二趟才搬走。\n盒子上的数字已经把这一趟算进去了。' },
  },
  gotIt: '知道了',

  // 暂停
  paused: '休息一下',
  version: (v: string) => `版本 ${v}`,
  resume: '继续',
  restart: '重新开始',
  prevLevel: '上一关',
  nextLevel: '下一关',
  soundOn: '声音：开',
  soundOff: '声音：关',

  // 通关:完成的画做成一张收藏卡,下面配一句俏皮话(按关卡号轮着用)
  winTitle: '搬完啦',
  winLines: ['甜到心里去啦！', '一块不剩，干干净净！', '蚂蚁们今晚有糖吃啦！', '又一幅糖画收进册子里！', '搬得又快又好！', '整整齐齐，全搬回家！'],
  winSaved: '已收进收藏册',

  // 收藏册
  album: '收藏册',
  albumTitle: '糖画收藏册',
  albumCount: (n: number, total: number) => `已收集 ${n}/${total}`,
  albumLocked: (id: number) => `第${id}关`,
  prevPage: '上一页',
  nextPage: '下一页',
  close: '关闭',

  // 每日礼包
  giftTitle: '每日礼包',
  giftNote: '（每天一次）',
  giftClaim: '看视频领取',
  giftItem: (name: string) => `${name}×1`,
  giftGot: '礼包已放进道具栏',

  // 图案署名(CC-BY 4.0 要求在游戏里写明出处)
  credits: '部分图案改编自 Twemoji 开源表情（知识共享署名 4.0）',
  winPicks: (n: number) => `用了 ${n} 手`,
  winNoBooster: '没用道具，三颗星',
  winBooster: (n: number) => `用了 ${n} 次道具`,
  again: '再玩一次',
  allDone: '全部画完啦！',

  // 堵住
  stuckKicker: '卡住啦',
  stuckTitle: '蚁窝挤满了',
  stuckBody: '窝里的颜色都还没露出来，蚂蚁没处下手。',
  stuckUndo: '时光倒流',
  /** 多一个窝:先用门洞边上看广告解锁的窝(不算道具、不扣星),那两个用完了再用“加个窝”道具 */
  stuckSlot: '多一个窝继续',
  stuckVacuum: '叫大胃王帮忙',
  stuckBarrage: '用弹弓开路',

  toastFull: '窝满了',
  toastChain: '连体盒要两个都在最前排',
  toastChainFull: '连体盒要两个空窝',
  toastNoAd: '广告没看完，没有拿到奖励',
  toastAdNone: '现在没有视频，过一会儿再试',
  toastHintNone: '现在没有能拿的盒子',
  toastPickSlot: '点一个窝里的盒子',
  toastPickBack: '点第二、三排的盒子',
};
