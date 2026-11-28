// 核心数值。改手感只改这里;bots 与真实游戏共用同一份,保证“机器人测出来的就是玩家玩到的”。

export const TICK_HZ = 60; // 逻辑帧率(固定步长,和渲染帧率无关)

export const SLOT_COUNT = 5; // 窝(槽位)数
export const TRAY_COLS = 4; // 托盘列数
export const TRAY_VISIBLE_ROWS = 3; // 托盘可见排数(第 4 排起只显示“+N”)

export const DISPATCH_TICKS = 9; // 同一个盒子相邻两只蚂蚁的出发间隔(0.15 秒)
export const PICK_DELAY_TICKS = 14; // 盒子进槽位后,第一只蚂蚁出发前的停顿
export const SPEED = 13 / TICK_HZ; // 蚂蚁每 tick 走多少格(13 格/秒,和竞品实测接近)
export const GATE_WALK = 3; // 槽位 ↔ 门口 这一段折算成几格路程
export const BITE_TICKS = 5; // 到位后搬一次的停顿

export const BARRAGE_SHOTS = 12; // “弹弓连发”一次打几发
export const UNDO_DEPTH = 6; // 最多记住几手用于“时光倒流”

/** 画板的底色(格子被搬走后露出来的颜色)。关卡调色板里的颜色都要和它分得清。 */
export const BED_COLOR = '#b8ab96';

export type Tier = '入门' | '普通' | '进阶' | '困难' | '超难';
export const TIERS: Tier[] = ['入门', '普通', '进阶', '困难', '超难'];
