// 布置小空间（docs/01 4.21）：中后期的金币去处。纯逻辑：配置是 config/decor.json（DecorConfig），存档是 save.decor。
// 一个空间有几个物件槽，每槽 2–3 种样式；买下一种样式就填上这个槽（摆上它），买过的样式之间随时免费换；
// 槽全填满 = 空间完成，发一次完成奖励（金币、道具）。开不开由两层管：game.json 的 decor 总开关（外壳读，不进这里）、
// economy.json 的 features.decor（第几关开放）；每个空间还有自己的开放条件（第几关、前一个空间完成）。
import type { DecorConfig, DecorSpace, DecorSlot, DecorStyle, EconomyConfig } from '../config';
import type { SaveData } from './save';
import * as Skills from './skills';

/** 槽在存档里的键 */
export function slotKey(space: string, slot: string): string {
  return `${space}.${slot}`;
}

export function spaceOf(cfg: DecorConfig, id: string): DecorSpace | null {
  return cfg.spaces.find((s) => s.id === id) ?? null;
}

export function slotOf(space: DecorSpace, id: string): DecorSlot | null {
  return space.slots.find((s) => s.id === id) ?? null;
}

export function styleOf(slot: DecorSlot, id: string): DecorStyle | null {
  return slot.styles.find((s) => s.id === id) ?? null;
}

/** 物件图的键（一个物件一张透明 PNG） */
export function styleImage(space: DecorSpace, style: DecorStyle): string {
  return style.img ?? `decor/${space.id}/${style.id}`;
}

export function spaceImage(space: DecorSpace): string {
  return space.bg ?? `decor/${space.id}/${space.id}_bg`;
}

/** 这个槽买过的样式 */
export function owned(save: SaveData, space: string, slot: string): string[] {
  return save.decor.owned[slotKey(space, slot)] ?? [];
}

/** 这个槽现在摆的样式（空 = 还空着） */
export function chosen(save: SaveData, space: string, slot: string): string {
  return save.decor.chosen[slotKey(space, slot)] ?? '';
}

export function isDone(save: SaveData, space: string): boolean {
  return save.decor.done.includes(space);
}

/** 填了几个槽 / 一共几个 */
export function progress(save: SaveData, space: DecorSpace): { filled: number; total: number } {
  const filled = space.slots.filter((s) => chosen(save, space.id, s.id) !== '').length;
  return { filled, total: space.slots.length };
}

/** 空间开了没有：主线到了 unlock.level 关（level = 玩家当前所在关），前一个空间（unlock.after）已完成 */
export function spaceOpen(cfg: DecorConfig, save: SaveData, space: DecorSpace, level: number): boolean {
  const u = space.unlock;
  if (!u) return true;
  if (u.level !== undefined && level < u.level) return false;
  if (u.after && (!spaceOf(cfg, u.after) || !isDone(save, u.after))) return false;
  return true;
}

/** 当前该布置的空间：开了的里面第一个没完成的；都完成了给最后一个开着的（欣赏用）；一个都没开给 null */
export function currentSpace(cfg: DecorConfig, save: SaveData, level: number): DecorSpace | null {
  const open = cfg.spaces.filter((s) => spaceOpen(cfg, save, s, level));
  return open.find((s) => !isDone(save, s.id)) ?? open[open.length - 1] ?? null;
}

export type BuyBlock = 'locked' | 'owned' | 'coins' | 'missing';

/** 能不能买：null = 能；否则是原因（没开、已经有了、金币不够、配置里没有） */
export function canBuy(cfg: DecorConfig, save: SaveData, spaceId: string, slotId: string, styleId: string, level: number): BuyBlock | null {
  const space = spaceOf(cfg, spaceId);
  const slot = space && slotOf(space, slotId);
  const style = slot && styleOf(slot, styleId);
  if (!space || !slot || !style) return 'missing';
  if (!spaceOpen(cfg, save, space, level)) return 'locked';
  if (owned(save, spaceId, slotId).includes(styleId)) return 'owned';
  if (save.coins < style.price) return 'coins';
  return null;
}

export interface BuyResult {
  ok: boolean;
  block?: BuyBlock;
  /** 这次买完把空间填满了：发了的奖励（已经入账） */
  completed?: { space: string; coins: number; skills: Record<string, number> };
}

/** 买下一种样式并摆上；填满空间时发完成奖励（只发一次） */
export function buy(cfg: DecorConfig, save: SaveData, spaceId: string, slotId: string, styleId: string, level: number): BuyResult {
  const block = canBuy(cfg, save, spaceId, slotId, styleId, level);
  if (block) return { ok: false, block };
  const space = spaceOf(cfg, spaceId) as DecorSpace;
  const slot = slotOf(space, slotId) as DecorSlot;
  const style = styleOf(slot, styleId) as DecorStyle;
  const k = slotKey(spaceId, slotId);
  save.coins -= style.price;
  save.decor.owned[k] = owned(save, spaceId, slotId).concat(styleId);
  save.decor.chosen[k] = styleId;
  const res: BuyResult = { ok: true };
  const p = progress(save, space);
  if (p.filled === p.total && !isDone(save, spaceId)) {
    save.decor.done.push(spaceId);
    const coins = Math.max(0, Math.trunc(space.reward.coins ?? 0));
    save.coins += coins;
    const skills: Record<string, number> = {};
    for (const [id, n] of Object.entries(space.reward.skills ?? {})) {
      if (n > 0) {
        Skills.add(save, id, n);
        skills[id] = n;
      }
    }
    res.completed = { space: spaceId, coins, skills };
  }
  return res;
}

/** 换成买过的另一种样式（免费）；没买过返回 false */
export function choose(save: SaveData, spaceId: string, slotId: string, styleId: string): boolean {
  if (!owned(save, spaceId, slotId).includes(styleId)) return false;
  save.decor.chosen[slotKey(spaceId, slotId)] = styleId;
  return true;
}

/** 这个空间最便宜的一件还没买的（先空槽、再换样式）；主页红点、eco-sim 的“想买”用。都买齐了给 null */
export function cheapestNext(save: SaveData, space: DecorSpace): { slot: DecorSlot; style: DecorStyle } | null {
  let best: { slot: DecorSlot; style: DecorStyle; empty: boolean } | null = null;
  for (const slot of space.slots) {
    const has = owned(save, space.id, slot.id);
    const empty = chosen(save, space.id, slot.id) === '';
    for (const style of slot.styles) {
      if (has.includes(style.id)) continue;
      const better = !best || (empty && !best.empty) || (empty === best.empty && style.price < best.style.price);
      if (better) best = { slot, style, empty };
    }
  }
  return best ? { slot: best.slot, style: best.style } : null;
}

/** 主页入口要不要亮红点：当前空间有空槽、并且身上的钱买得起其中最便宜的一件 */
export function hasAffordable(cfg: DecorConfig, save: SaveData, level: number): boolean {
  const space = currentSpace(cfg, save, level);
  if (!space || isDone(save, space.id)) return false;
  const next = cheapestNext(save, space);
  return !!next && chosen(save, space.id, next.slot.id) === '' && save.coins >= next.style.price;
}

/** 整张表一共要花多少（每槽每种样式都买）、只填满（每槽最便宜的一种）要多少：eco-sim 和文档用 */
export function totals(space: DecorSpace): { fill: number; all: number } {
  let fill = 0;
  let all = 0;
  for (const slot of space.slots) {
    fill += slot.styles.reduce((m, s) => Math.min(m, s.price), Infinity);
    for (const s of slot.styles) all += s.price;
  }
  return { fill, all };
}

/** 配置表自查（单测和 eco-sim 用）：id 不重、每槽 2–3 种样式、价格是正整数、after 指向已有的空间、奖励的道具在 economy 里 */
export function validate(cfg: DecorConfig, eco?: EconomyConfig): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const sp of cfg.spaces) {
    if (ids.has(sp.id)) errs.push(`空间 ${sp.id} 重复`);
    ids.add(sp.id);
    if (sp.unlock?.after && !cfg.spaces.some((s) => s.id === sp.unlock?.after)) errs.push(`空间 ${sp.id} 的 after 指向不存在的 ${sp.unlock.after}`);
    if (!(sp.w > 0 && sp.h > 0)) errs.push(`空间 ${sp.id} 没有画面大小`);
    if (sp.slots.length === 0) errs.push(`空间 ${sp.id} 没有物件槽`);
    const slotIds = new Set<string>();
    const styleIds = new Set<string>();
    for (const sl of sp.slots) {
      if (slotIds.has(sl.id)) errs.push(`${sp.id}.${sl.id} 槽重复`);
      slotIds.add(sl.id);
      if (sl.styles.length < 2 || sl.styles.length > 3) errs.push(`${sp.id}.${sl.id} 要 2–3 种样式，现在 ${sl.styles.length} 种`);
      for (const st of sl.styles) {
        if (styleIds.has(st.id)) errs.push(`${sp.id} 的样式 ${st.id} 重复`);
        styleIds.add(st.id);
        if (!Number.isInteger(st.price) || st.price <= 0) errs.push(`${sp.id}.${sl.id}.${st.id} 价格要是正整数`);
      }
    }
    if (eco) for (const id of Object.keys(sp.reward.skills ?? {})) if (!eco.skills.order.includes(id)) errs.push(`空间 ${sp.id} 的奖励道具 ${id} 不在 economy.json 的 skills.order 里`);
  }
  return errs;
}
