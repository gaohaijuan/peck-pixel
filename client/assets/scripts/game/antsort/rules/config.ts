// 规则数值（config/game/antsort/rules.json）：局内由玩法块 onConfig 交进来，工具和测试直接读文件交进来。
// 数值不进代码（CLAUDE.md 第 5 条）：没交之前用规则会直接报错，免得悄悄用了一套假数。

export interface RuleConfig {
  /** 逻辑帧率（固定步长，和渲染帧率无关） */
  tickHz: number;
  /** 常驻的窝（槽位）数 */
  slots: number;
  /** 门洞两边锁着的窝：看一次广告解锁一个（每关重新锁上；出题和测难度不算它们） */
  adSlots: number;
  /** 托盘列数 */
  trayCols: number;
  /** 托盘看得见几排（再往后只显示“还有 N 个”） */
  trayVisibleRows: number;
  /** 同一个盒子相邻两只蚂蚁的出发间隔（tick） */
  dispatchTicks: number;
  /** 盒子进窝后，第一只蚂蚁出发前的停顿（tick） */
  pickDelayTicks: number;
  /** 蚂蚁每秒走几格 */
  speed: number;
  /** 窝 ↔ 门口这一段折算成几格路程 */
  gateWalk: number;
  /** 到位后搬一口的停顿（tick） */
  biteTicks: number;
  /** 时光倒流最多记几手 */
  undoDepth: number;
  /** 弹弓一次打几发 */
  barrageShots: number;
}

let cfg: RuleConfig | null = null;

export function setRuleConfig(c: RuleConfig): void {
  cfg = c;
}

export function rc(): RuleConfig {
  if (!cfg) throw new Error('蚂蚁搬糖的规则数值还没交进来（setRuleConfig(config/game/antsort/rules.json)）');
  return cfg;
}
