// 游戏里出现的所有文字。界面代码里不要直接写字,一律从这里取。
// 微信审核要求:界面不能出现英文,游戏名必须和注册名一字不差 —— 所以名字只在这里出现一次。

export const S = {
  gameName: '糖画小蚂蚁', // 暂定名,注册前先查重,定了以后只改这一处

  level: (id: number, tier: string) => `第${id}关 · ${tier}`,
  remaining: '还剩',
  hint: '提示',
  speed: (x: number) => `${x}倍速`,

  // 托盘
  more: (n: number) => `还有${n}个`,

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

  // 通关
  winTitle: '搬完啦',
  winPicks: (n: number) => `用了 ${n} 手`,
  winNoBooster: '没用道具，三颗星',
  winBooster: (n: number) => `用了 ${n} 次道具`,
  again: '再玩一次',
  allDone: '后面的关卡还在画',

  // 堵住
  stuckKicker: '卡住啦',
  stuckTitle: '蚁窝挤满了',
  stuckBody: '窝里的颜色都还没露出来，蚂蚁没处下手。',
  stuckUndo: '时光倒流',
  stuckSlot: '加一个窝继续',
  stuckVacuum: '叫大胃王帮忙',
  stuckBarrage: '用弹弓开路',

  toastFull: '窝满了',
  toastChain: '连体盒要两个都在最前排',
  toastChainFull: '连体盒要两个空窝',
  toastNoAd: '广告没看完，没有拿到奖励',
  toastHintNone: '现在没有能拿的盒子',
  toastPickSlot: '点一个窝里的盒子',
  toastPickBack: '点第二、三排的盒子',
};
