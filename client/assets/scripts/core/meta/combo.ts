// 一关内的连击计数与奖励，见 docs/01。时间由调用方传入，随机数用传入的 Rng。
import type { ComboConfig } from '../config';
import type { Rng } from '../rng/rng';

export interface HitResult {
  count: number;
  /** -1 表示还没到起算数 */
  tier: number;
  tier_up: boolean;
  coins: number;
  card: boolean;
}

/** 存进续局现场的连击（App 被关掉后接着打，连击、连击金币、送没送过卡照旧；last 按局内时钟记） */
export interface ComboSave {
  count: number;
  best: number;
  coins: number;
  cardWon: boolean;
  last: number;
  lastStep: number;
}

export class Combo {
  count = 0;
  best = 0;
  coins = 0;
  cardWon = false;
  private last = -1000.0;
  private lastStep = -1000;

  /** 上一次命中的时间（界面判断连击窗口过了没有） */
  get lastAt(): number {
    return this.last;
  }

  /** 断连（撤销、超时）*/
  miss(): void {
    this.count = 0;
  }

  /** 上一次命中时走到第几步 */
  get lastStepAt(): number {
    return this.lastStep;
  }

  /**
   * 离上一次命中已经断了吗：秒数和步数都超了才算断（stepWindow 不给 = 只看秒数）。
   * 实验 trigger = 'steps'：只看步数，停着想多久都不断（docs/01 4.10）
   */
  broken(now: number, cfg: ComboConfig, step = 0, stepWindow = -1): boolean {
    if (cfg.trigger === 'steps' && stepWindow >= 0) return step - this.lastStep > stepWindow;
    if (now - this.last <= cfg.windowSeconds) return false;
    return stepWindow < 0 || step - this.lastStep > stepWindow;
  }

  /** 命中一次。cardsOpen 为 false（收藏还没开放）时不送卡；step 是这一关走到第几步，stepWindow 见 stepWindowFor */
  hit(now: number, cfg: ComboConfig, rng: Rng, cardsOpen = true, step = 0, stepWindow = -1): HitResult {
    if (this.broken(now, cfg, step, stepWindow)) this.count = 0;
    this.count += 1;
    this.last = now;
    this.lastStep = step;
    this.best = Math.max(this.best, this.count);
    const res: HitResult = { count: this.count, tier: -1, tier_up: false, coins: 0, card: false };
    if (this.count < cfg.startAt) return res;
    const tiers = cfg.tiers;
    for (let i = 0; i < tiers.length; i++) if (this.count >= tiers[i].at) res.tier = i;
    const tier = tiers[res.tier];
    res.tier_up = tier.at === this.count;
    const gain = Math.min(tier.coins, cfg.maxCoinsPerLevel - this.coins);
    this.coins += gain;
    res.coins = gain;
    const chance = Math.trunc(cfg.cardChance[String(this.count)] ?? 0);
    if (cardsOpen && !this.cardWon && chance > 0 && rng.rangeI(1, 100) <= chance) {
      this.cardWon = true;
      res.card = true;
    }
    return res;
  }

  save(): ComboSave {
    return { count: this.count, best: this.best, coins: this.coins, cardWon: this.cardWon, last: this.last, lastStep: this.lastStep };
  }

  /** 按续局现场还原；缺项、坏数据用新开局的值 */
  static load(d: Partial<ComboSave> | null | undefined): Combo {
    const c = new Combo();
    if (!d) return c;
    const num = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : def);
    c.count = Math.max(0, num(d.count, 0));
    c.best = Math.max(c.count, num(d.best, 0));
    c.coins = Math.max(0, num(d.coins, 0));
    c.cardWon = d.cardWon === true;
    c.last = num(d.last, -1000);
    c.lastStep = num(d.lastStep, -1000);
    return c;
  }

  /** 结算时的最高连击奖 */
  bestBonus(cfg: ComboConfig): number {
    return bestBonusFor(this.best, cfg);
  }
}

export function bestBonusFor(bestCombo: number, cfg: ComboConfig): number {
  const b = cfg.bestBonus;
  if (bestCombo < b.minCombo) return 0;
  return Math.min(bestCombo * b.coinsPerCombo, b.max);
}

/** 按步数算的连击窗口：容量 + base + 关卡难度（docs/01 4.10）；没配返回 -1（只看秒数） */
export function stepWindowFor(cfg: ComboConfig, cap: number, kind: 'normal' | 'hard' | 'boss'): number {
  const w = cfg.stepWindow;
  return w ? cap + w.base + w[kind] : -1;
}
