// 金币的账（./run.sh eco-sim）：用游戏里真实的发奖代码，按「一个活跃玩家每天打几关」跑若干天，
// 看一天挣多少金币、道具要花多少、金币不够时要看几次广告。动 economy.json 的金币、价格、奖励前后都要跑（docs/01）。
// 用法：./run.sh eco-sim [--days=30] [--levels=10] [--win=0.7] [--items=1] [--runs=20] [--no-ads] [--eco=<另一份 economy.json>]
//   --win    不用道具一关能过的概率（示例：难度没有尺子量，先给一个数；有了机器人量具就换成量出来的）
//   --items  输了以后每局最多花几样道具再打（每样把输的概率乘 0.5）
//   --no-ads 没有广告：金币不够就买不了，只能白打
//   布置小空间（docs/01 4.21，config/decor.json）：功能开放后，每过一关和每天结束时，身上的钱扣掉留底（--decor-reserve，默认一件最贵道具的价）
//   还够就买当前空间最便宜的下一件（先补空槽）。表里只有示例的 1 个空间：按 --decor-spaces（默认 6）个空间外推，
//   后面的空间照最后一个的槽和样式、价格和奖励每个乘 --decor-growth（默认 1.3）；--no-decor 不买（对比用）
// 关卡表按玩法块读 config/game/<玩法>/（环境变量 GAME，不给 = sort）
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { CardDef, DecorConfig, DecorSpace, EconomyConfig } from '../../assets/scripts/core/config';
import { levelFileName, type LevelKind } from '../../assets/scripts/core/gameplay';
import type { LevelIndex } from '../../assets/scripts/core/levels/table';
import * as DailyChallenge from '../../assets/scripts/core/meta/dailyChallenge';
import * as Decor from '../../assets/scripts/core/meta/decor';
import * as Features from '../../assets/scripts/core/meta/features';
import * as LevelChest from '../../assets/scripts/core/meta/levelChest';
import * as Meta from '../../assets/scripts/core/meta/meta';
import * as PlayerData from '../../assets/scripts/core/meta/playerData';
import * as Settle from '../../assets/scripts/core/meta/settle';
import * as SignIn from '../../assets/scripts/core/meta/signIn';
import * as Skills from '../../assets/scripts/core/meta/skills';
import * as Tasks from '../../assets/scripts/core/meta/tasks';
import * as Wheel from '../../assets/scripts/core/meta/wheel';
import { Rng } from '../../assets/scripts/core/rng/rng';

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '../../assets/resources/config');
const arg = (k: string, d: string): string => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const flag = (k: string): boolean => process.argv.includes(`--${k}`);
const ecoPath = arg('eco', join(CONFIG, 'economy.json'));
const eco = JSON.parse(readFileSync(resolve(ecoPath), 'utf8')) as EconomyConfig;
const GAME_DIR = join(CONFIG, 'game', process.env.GAME || 'sort');
const levels = JSON.parse(readFileSync(join(GAME_DIR, 'levels.json'), 'utf8')) as LevelIndex;
const cards = (JSON.parse(readFileSync(join(CONFIG, 'cards.json'), 'utf8')) as { cards: CardDef[] }).cards;
const kindOf = (file: number): LevelKind => levels.levels[file - 1]?.kind ?? 'normal';
/** 每关的发奖依据：基础金币（玩法数值表的发奖列，关卡文件的 reward.coins）和目标数 target（排序玩法 = 要收几盆，配了 coinsPerPot 按盆发） */
const fileCache = new Map<number, { coins?: number; pots: number }>();
function rewardOf(file: number): { coins?: number; pots: number } {
  let r = fileCache.get(file);
  if (!r) {
    const lv = JSON.parse(readFileSync(join(GAME_DIR, 'levels', `${levelFileName(file)}.json`), 'utf8')) as { reward?: { coins?: number }; target?: unknown };
    r = { coins: lv.reward?.coins, pots: typeof lv.target === 'number' ? lv.target : 0 };
    fileCache.set(file, r);
  }
  return r;
}
const PER_DAY = Number(arg('levels', '10'));
// 默认模拟到打完全部关卡为止（关卡不循环，docs/01 4.12）
const DAYS = Number(arg('days', String(Math.ceil(levels.total / PER_DAY))));
const WIN = Number(arg('win', '0.7'));
const ITEMS = Number(arg('items', '1'));
const RUNS = Number(arg('runs', '20'));
const ADS = !flag('no-ads');
const DECOR = !flag('no-decor') && eco.features.decor !== undefined;
const RESERVE = Number(arg('decor-reserve', String(Math.max(...eco.skills.order.map((id) => Skills.price(eco, id))))));

/** 布置表：示例只有 1 个空间，按 --decor-spaces 外推（后面的空间照最后一个，价格和奖励逐个乘 --decor-growth） */
function decorTable(): DecorConfig {
  const base = JSON.parse(readFileSync(join(CONFIG, 'decor.json'), 'utf8')) as DecorConfig;
  const errs = Decor.validate(base, eco);
  if (errs.length) throw new Error(`config/decor.json 有问题：\n  ${errs.join('\n  ')}`);
  const n = Number(arg('decor-spaces', '6'));
  const growth = Number(arg('decor-growth', '1.3'));
  const spaces: DecorSpace[] = base.spaces.slice();
  const last = base.spaces[base.spaces.length - 1];
  const r10 = (v: number): number => Math.round(v / 10) * 10;
  for (let k = 1; spaces.length < n; k++) {
    const g = Math.pow(growth, k);
    const prev = spaces[spaces.length - 1];
    spaces.push({
      ...last,
      id: `${last.id}_${k}`,
      unlock: { after: prev.id },
      reward: { coins: r10((last.reward.coins ?? 0) * g), skills: last.reward.skills },
      slots: last.slots.map((sl) => ({ ...sl, styles: sl.styles.map((st) => ({ ...st, id: `${st.id}_${k}`, price: r10(st.price * g) })) })),
    });
  }
  return { spaces };
}
const decor = decorTable();

interface Tally {
  /** 各来源挣的金币 */
  by: Record<string, number>;
  earned: number;
  spent: number;
  ads: number;
  levels: number;
  /** 布置：买了几件、花了多少、过关期间买了几件、完成几个空间、第一个空间第几天完成（0 = 没完成） */
  decorItems: number;
  decorSpent: number;
  decorItemsInLevels: number;
  decorDone: number;
  firstDoneDay: number;
  /** 想用道具时金币不够（要看广告或买不了）的次数：布置花太狠会让它变多 */
  short: number;
  /** 每天结束时身上的金币 */
  balance: number[];
}

function run(seed: number): Tally {
  const rng = new Rng(seed);
  const save = PlayerData.create(eco);
  const t: Tally = { by: {}, earned: 0, spent: 0, ads: 0, levels: 0, decorItems: 0, decorSpent: 0, decorItemsInLevels: 0, decorDone: 0, firstDoneDay: 0, short: 0, balance: [] };
  /** 逛一次布置：留底以外的钱够就一直买最便宜的下一件 */
  const shop = (d: number, inLevels: boolean): void => {
    if (!DECOR || !Features.isUnlocked(eco, 'decor', save.level)) return;
    for (let guard = 0; guard < 50; guard++) {
      const space = Decor.currentSpace(decor, save, save.level);
      if (!space) return;
      const next = Decor.cheapestNext(save, space);
      if (!next || save.coins - next.style.price < RESERVE) return;
      const r = Decor.buy(decor, save, space.id, next.slot.id, next.style.id, save.level);
      if (!r.ok) return;
      t.decorItems++;
      if (inLevels) t.decorItemsInLevels++;
      t.decorSpent += next.style.price;
      if (r.completed) {
        t.decorDone++;
        if (!t.firstDoneDay) t.firstDoneDay = d + 1;
        t.earned += r.completed.coins;
        t.by['布置完成'] = (t.by['布置完成'] ?? 0) + r.completed.coins;
      }
    }
  };
  const earn = (src: string, f: () => unknown): void => {
    const before = save.coins;
    f();
    const got = Math.max(0, save.coins - before);
    t.earned += got;
    t.by[src] = (t.by[src] ?? 0) + got;
  };
  for (let d = 0; d < DAYS; d++) {
    const day = 1000 + d;
    const now = day * 86400;
    if (SignIn.canClaim(save, day)) earn('签到', () => SignIn.claim(save, eco, cards, rng, day, now));
    if (ADS) for (let i = 0; i < eco.freeCoin.daily; i++) earn('商店看广告', () => Meta.takeFreeCoin(save, eco, day) && t.ads++);
    let played = 0;
    let won = 0;
    while (won < PER_DAY && played < PER_DAY * 3 && !Meta.allCleared(save.level, levels.total)) {
      played++;
      const level = save.level;
      const file = Meta.levelFile(level, levels.total);
      const kind = kindOf(file);
      let lose = 1 - WIN * (kind === 'boss' ? 0.6 : kind === 'hard' ? 0.8 : 1);
      // 输了想用道具：先免费次、再库存、再金币，金币不够看广告拿一个
      for (let k = 0; k < ITEMS && rng.randf() < lose; k++) {
        const id = Skills.unlockedIds(eco, save.level)[0];
        if (!id) break;
        const r = Skills.tryUse(save, eco, id, 0, day, level, k);
        if (!r.ok) {
          const price = Skills.price(eco, id);
          if (save.coins < price) t.short++;
          if (save.coins >= price) {
            save.coins -= price;
            t.spent += price;
          } else if (ADS) {
            // 看一次广告给 toolAdGrant 个库存，这次用掉一个
            t.ads++;
            Skills.add(save, id, Skills.adGrant(eco, id) - 1);
          } else break;
        }
        lose *= 0.5;
      }
      Tasks.add(save, eco, day, 'play');
      if (rng.randf() < lose) {
        Meta.failLevel(save, eco, level);
        continue;
      }
      won++;
      t.levels++;
      let res!: Settle.WinResult;
      earn('过关', () => {
        const rw = rewardOf(file);
        res = Settle.win(save, eco, { level, challenge: kind !== 'normal', boss: kind === 'boss', day, now, coins: rw.coins, pots: rw.pots });
      });
      earn('过关宝箱', () => res.chest_ok && LevelChest.open(save, eco, cards, level, kind !== 'normal', rng));
      earn('结算广告', () => {
        // 结算广告：配了 finishAd 只在难关、超难关有（抽一项）；没配就是每关领双倍
        if (ADS && res.rewarded) {
          if (eco.finishAd) {
            const prize = Settle.drawFinishAd(eco, kind, Skills.unlockedIds(eco, save.level), rng);
            if (prize) {
              Settle.grantFinishAd(save, prize);
              t.ads++;
            }
          } else {
            Settle.doubleCoins(save, eco, res);
            t.ads++;
          }
        }
      });
      Tasks.add(save, eco, day, 'clear', 10);
      shop(d, true);
    }
    if (DailyChallenge.canStartFree(save, day) && DailyChallenge.enter(save, eco, day, 'free') && rng.randf() < WIN)
      earn('每日挑战', () => DailyChallenge.win(save, eco, cards, day, now, rng, 4, day));
    let guard = 0;
    while (Wheel.spinsLeft(save, eco, day) > 0 && guard++ < 20) earn('转盘', () => Wheel.spin(save, eco, cards, rng, day, now, 'spin'));
    for (const scope of ['day', 'week'] as const)
      for (let i = 0; i < Tasks.tiers(eco, scope).length; i++) if (Tasks.canClaim(save, eco, scope, i, day)) earn('任务', () => Tasks.claim(save, eco, cards, scope, i, day, now, rng));
    shop(d, false);
    t.balance.push(save.coins);
  }
  return t;
}

const sum: Tally = { by: {}, earned: 0, spent: 0, ads: 0, levels: 0, decorItems: 0, decorSpent: 0, decorItemsInLevels: 0, decorDone: 0, firstDoneDay: 0, short: 0, balance: new Array<number>(DAYS).fill(0) };
let doneRuns = 0;
for (let r = 0; r < RUNS; r++) {
  const t = run(r + 1);
  for (const [k, v] of Object.entries(t.by)) sum.by[k] = (sum.by[k] ?? 0) + v;
  sum.earned += t.earned;
  sum.spent += t.spent;
  sum.ads += t.ads;
  sum.levels += t.levels;
  sum.decorItems += t.decorItems;
  sum.decorSpent += t.decorSpent;
  sum.decorItemsInLevels += t.decorItemsInLevels;
  sum.decorDone += t.decorDone;
  sum.short += t.short;
  if (t.firstDoneDay) {
    sum.firstDoneDay += t.firstDoneDay;
    doneRuns++;
  }
  t.balance.forEach((b, i) => (sum.balance[i] += b));
}
const per = (v: number): string => (v / RUNS / DAYS).toFixed(1);
console.log(`${DAYS} 天 × ${RUNS} 遍，每天目标 ${PER_DAY} 关，不用道具过关率 ${WIN}${ADS ? '' : '，没有广告'}${DECOR ? `，布置 ${decor.spaces.length} 个空间（留底 ${RESERVE}）` : '，不买布置'}`);
console.log(`一天：过 ${per(sum.levels)} 关 · 挣 ${per(sum.earned)} 金币 · 花 ${per(sum.spent)} 金币（道具） · 看 ${per(sum.ads)} 次广告 · 用道具缺钱 ${per(sum.short)} 次`);
console.log(`  其中：${Object.entries(sum.by).map(([k, v]) => `${k} ${per(v)}`).join(' · ')}`);
if (DECOR) {
  const perLevel = sum.levels ? (sum.decorItemsInLevels / sum.levels).toFixed(2) : '0';
  console.log(
    `布置：一天买 ${per(sum.decorItems)} 件 · 花 ${per(sum.decorSpent)} 金币；过关期间每过一关买 ${perLevel} 件；${DAYS} 天完成 ${(sum.decorDone / RUNS).toFixed(1)} 个空间` +
      (doneRuns ? `（第一个在第 ${(sum.firstDoneDay / doneRuns).toFixed(1)} 天）` : ''),
  );
}
const at = [1, 3, 7, 14, 21, 30].filter((d) => d <= DAYS);
const bal = sum.balance.map((b) => Math.round(b / RUNS));
console.log(`每天结束时身上的金币：${at.map((d) => `第 ${d} 天 ${bal[d - 1]}`).join(' · ')}；最多 ${Math.max(...bal)}`);
