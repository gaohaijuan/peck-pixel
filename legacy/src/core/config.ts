// 核心数值。改手感只改这里;bots 与真实游戏共用同一份,保证“机器人测出来的就是玩家玩到的”。

export const TICK_HZ = 60; // 逻辑帧率(固定步长,和渲染帧率无关)

export const SLOT_COUNT = 5; // 窝(槽位)数
export const AD_SLOTS = 2; // 另外还有几个窝锁着,看一次广告解锁一个(每关重新锁上;出题和测难度都不算它们)
export const TRAY_COLS = 4; // 托盘列数
export const TRAY_VISIBLE_ROWS = 3; // 托盘可见排数(第 4 排起只显示“+N”)

export const DISPATCH_TICKS = 9; // 同一个盒子相邻两只蚂蚁的出发间隔(0.15 秒)
export const PICK_DELAY_TICKS = 14; // 盒子进槽位后,第一只蚂蚁出发前的停顿
export const SPEED = 13 / TICK_HZ; // 蚂蚁每 tick 走多少格(13 格/秒,和竞品实测接近)
export const GATE_WALK = 3; // 槽位 ↔ 门口 这一段折算成几格路程
export const BITE_TICKS = 5; // 到位后搬一次的停顿

/**
 * 过关庆祝(画面层用,规则不读):闪光 → 光芒 → 光环 + 震屏 → 两侧彩纸炮 → 4 朵烟花,庆祝完再弹通关窗。
 * 长度单位是“设计像素”(按 720 宽的竖屏),画的时候乘 屏宽/720。时间单位是秒。
 */
export const WIN_FX = {
  popupDelay: 1.2, // 庆祝开始后多久弹通关窗
  flash: { alpha: 0.65, dur: 0.35 },
  rays: { alpha: 0.5, dur: 0.8, turn: 50 }, // turn:转多少度
  ring: { from: 140, dur: 0.6 }, // 到全屏 1.2 倍高
  trauma: { start: 0.6, boom: 0.3, max: 20, decay: 1.8 }, // 震屏:强度² × max 像素,每秒衰减 decay
  cannon: { pieces: 60, power: 1250, angle: 68, fan: 50, drag: 4, grav: 900, life: [1.6, 2.3] },
  booms: [[-160, 200], [180, 90], [-40, -60], [150, -220]] as [number, number][], // 相对屏幕中心,y 朝上
  boomColors: ['#ffd640', '#6ed7ff', '#ff78c8', '#8cff78'],
  confetti: ['#ff5a8a', '#ffc83d', '#3fcb6b', '#4c9bf0', '#ff8a3d', '#b07cff', '#ffffff'], // 彩纸用固定的鲜艳色,不用画里的黑和棕
  boomFirst: 0.1,
  boomGap: 0.2,
  boom: { glow: 190, glowDur: 0.3, ring: [30, 210], ringWhite: [15, 120], ringDur: 0.5, sparks: 26, sparkR: 280, sparkSize: 26, whites: 12, whiteR: 140, whiteSize: 15, drag: 6 },
} as const;

export const BARRAGE_SHOTS = 12; // “弹弓连发”一次打几发
export const UNDO_DEPTH = 6; // 最多记住几手用于“时光倒流”

/** 画板的底色(格子被搬走后露出来的颜色)。关卡调色板里的颜色都要和它分得清。 */
export const BED_COLOR = '#eadfca';

export type Tier = '入门' | '普通' | '进阶' | '困难' | '超难';
export const TIERS: Tier[] = ['入门', '普通', '进阶', '困难', '超难'];
