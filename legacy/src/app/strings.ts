// 游戏里出现的所有文字。界面代码里不要直接写字,一律从这里取(以后加语言就是再加一张同样 key 的表)。
// 首版只上 Google Play,界面只有英文(2026-12-01 大总管定);旧的简体中文表在 strings.zh.ts,没接进游戏。
// 游戏名(品牌名)只在这里出现一次。改了文字要跑 npm run font(只留用到的字)。

import type { Tier } from '../core/config.ts';

export const S = {
  gameName: 'Ant Parade',

  level: (id: number, tier: string) => `Level ${id} · ${tier}`,
  levelNo: (id: number) => `Level ${id}`,
  /** 档位(关卡数据里是中文代号,显示时换成这里的词) */
  tier: { 入门: 'Easy', 普通: 'Normal', 进阶: 'Tricky', 困难: 'Hard', 超难: 'Super Hard' } as Record<Tier, string>,
  speedBadge: '2x',
  remaining: 'Left',
  hint: 'Hint',
  speed: (x: number) => `${x}x Speed`,
  speedUp: 'Speed Up',

  // 托盘
  more: (n: number) => `+${n} more`,

  // 门洞两边锁着的窝
  unlockSlot: 'Unlock',
  toastSlotOpen: 'Extra nest added!',

  // 道具
  booster: {
    slot: { name: 'Extra Nest', tip: 'One more nest for this level' },
    grab: { name: 'Reach', tip: 'Tap a box in row 2 or 3' },
    barrage: { name: 'Slingshot', tip: 'Knocks out 12 random blocks' },
    vacuum: { name: 'Big Eater', tip: 'Tap a nest to gobble up that color' },
  },
  unlockAt: (id: number) => `Lv ${id}`,
  cancel: 'Cancel',

  // 新手引导(第 1 关)
  tutor1: 'Tap a front box to send out ants of that color',
  tutor2: 'Ants carry the sugar home, block by block, from the edge in',
  tutor3: 'Inner colors open up once the outer ones are gone',

  // 新玩法说明卡
  newMechanic: 'New!',
  intro: {
    mystery: { title: 'Mystery Box', body: 'A mystery box shows its color\nonly when it reaches the front row.\nKeep a nest free for it.' },
    chain: { title: 'Linked Boxes', body: 'Boxes tied with a rope go together:\nboth must be in the front row,\nand you need two free nests.\nThey leave the nests together, too.' },
    ice: { title: 'Ice', body: 'Frozen sugar takes two trips:\nthe first cracks the ice,\nthe second carries it home.\nBox numbers already count both.' },
  },
  gotIt: 'Got it',

  // 暂停
  paused: 'Paused',
  version: (v: string) => `Version ${v}`,
  resume: 'Resume',
  restart: 'Restart',
  prevLevel: 'Previous',
  nextLevel: 'Next Level',
  soundOn: 'Sound: On',
  soundOff: 'Sound: Off',

  // 年龄题(中性:不暗示选大有好处)
  ageTitle: 'Your Age',
  ageBody: 'Please tell us how old you are.',
  ageChild: '12 or under',
  ageTeen: '13 to 17',
  ageAdult: '18 or over',

  // 设置
  settings: 'Settings',
  vibrateOn: 'Vibration: On',
  vibrateOff: 'Vibration: Off',
  privacyOptions: 'Privacy Options',
  privacyPolicy: 'Privacy Policy',
  terms: 'Terms of Use',
  contact: 'Contact Us',
  back: 'Back',

  // 通关:完成的画做成一张收藏卡,下面配一句俏皮话(按关卡号轮着用)
  winTitle: 'All Cleared!',
  winLines: ['Sweet as can be!', 'Not a crumb left!', 'Sugar feast tonight!', 'Another one for the album!', 'Quick and tidy!', 'Every block made it home!'],
  winSaved: 'Saved to your album',

  // 收藏册
  album: 'Album',
  albumTitle: 'Sugar Album',
  albumCount: (n: number, total: number) => `Collected ${n}/${total}`,
  albumLocked: (id: number) => `Lv ${id}`,
  prevPage: 'Prev',
  nextPage: 'Next',
  close: 'Close',

  // 每日礼包
  giftTitle: 'Daily Gift',
  giftNote: '(once a day)',
  giftClaim: 'Watch to Claim',
  giftItem: (name: string) => `${name} ×1`,
  giftGot: 'Gift added to your boosters',

  // 图案署名(CC-BY 4.0 要求在游戏里写明出处)
  credits: 'Some pictures adapted from Twemoji (CC BY 4.0)',
  winPicks: (n: number) => `${n} moves`,
  winNoBooster: 'No boosters: 3 stars!',
  winBooster: (n: number) => (n === 1 ? '1 booster used' : `${n} boosters used`),
  again: 'Replay',
  allDone: 'You finished every picture!',

  // 堵住
  stuckKicker: 'Stuck!',
  stuckTitle: 'The nests are full',
  stuckBody: "The ants can't reach any of the waiting colors yet.",
  stuckUndo: 'Undo',
  /** 多一个窝:先用门洞边上看广告解锁的窝(不算道具、不扣星),那两个用完了再用“加个窝”道具 */
  stuckSlot: 'Extra Nest',
  stuckVacuum: 'Call Big Eater',
  stuckBarrage: 'Use Slingshot',

  toastFull: 'The nests are full',
  toastChain: 'Both linked boxes must be in front',
  toastChainFull: 'Linked boxes need two free nests',
  toastNoAd: 'Ad not finished, no reward',
  toastAdNone: 'No video right now. Try again later.',
  toastHintNone: 'No box to take right now',
  toastPickSlot: 'Tap a box in a nest',
  toastPickBack: 'Tap a box in row 2 or 3',

  /** 关卡画的名字(关卡源文件里是中文名,按它查;tests/strings.test.ts 检查每关都有) */
  levelNames: {
    草莓: 'Strawberry',
    甜甜圈: 'Donut',
    青蛙: 'Frog',
    小房子: 'Little House',
    棒棒糖: 'Lollipop',
    企鹅: 'Penguin',
    猫头鹰: 'Owl',
    披萨: 'Pizza',
    煎蛋: 'Fried Egg',
    向日葵: 'Sunflower',
    蜗牛: 'Snail',
    小汽车: 'Little Car',
    长颈鹿: 'Giraffe',
    汉堡: 'Burger',
    生日蛋糕: 'Birthday Cake',
    小熊: 'Teddy Bear',
    飞碟: 'UFO',
    巴士: 'Bus',
    爆米花: 'Popcorn',
    皇冠: 'Crown',
    雪人: 'Snowman',
    冰淇淋: 'Ice Cream',
    纸杯蛋糕: 'Cupcake',
    圣诞树: 'Christmas Tree',
    旋转木马: 'Carousel',
    小猫: 'Kitty',
    狐狸: 'Fox',
    孔雀: 'Peacock',
    小老虎: 'Tiger Cub',
    草莓蛋糕: 'Strawberry Cake',
  } as Record<string, string>,
};

export type Strings = typeof S;

/** 关卡画的显示名 */
export const levelName = (zhName: string): string => S.levelNames[zhName] ?? zhName;
/** 档位的显示名 */
export const tierName = (tier: string): string => S.tier[tier as Tier] ?? tier;
