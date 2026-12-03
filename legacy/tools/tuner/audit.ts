// game-tuner 接入命令(/home/dev/game-tuner,协议见那边的 docs/PROTOCOL.md)。从 ts/adapter/audit-template.ts 改来。
//   node tools/tuner/audit.ts part=0/1 trials=100 batch=0 only=3,7
// 每关往标准输出打一行 JSON;tuner.py 并行起多个这个命令、合并、判定、出报告(配置在 tools/tuner.json)。
// 两台机器人和出题工具(tools/build-levels.ts)、游戏里的提示共用 src/core/bots.ts,都不用道具:
//   casual 随手玩 = 谨慎型(只看一步:有马上能搬的颜色就放,没有就随便拿,带随机),对应公式里的目标通关率;
//   expert 高手   = 推演型(每手往后试两步挑最好的),要求 ≥ MIN_LOOKAHEAD。

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { playOut, type BotKind } from '../../src/core/bots.ts';
import { Game } from '../../src/core/game.ts';
import { compileLevel } from '../../src/core/level.ts';
import { TICK_HZ } from '../../src/core/config.ts';
import type { LevelDef } from '../../src/core/types.ts';
import { isHardLevel, targetWinRate } from '../../src/gen/formula.ts';
import { MIN_LOOKAHEAD } from '../../src/gen/standard.ts';

type Bot = 'casual' | 'expert';
const KIND: Record<Bot, BotKind> = { casual: 'cautious', expert: 'lookahead' };
/** 玩家每手大概想多久(秒);机器人是放一个盒子等蚂蚁忙完再放,真人会边搬边点,两者大致抵消 */
const THINK_SECONDS = 1.0;

// 高手(推演型)慢得多:局数不对称
const EXPERT_SHARE = 0.2;
// 体检种子从 1_000_000 起;出题用 1000 起、验收用 500000 起(src/gen/standard.ts),互不重叠
const SEED_BASE = 1_000_000;
const SEED_STRIDE = 10_000;

const root = join(import.meta.dirname, '../..');
const levels = (JSON.parse(readFileSync(join(root, 'src/levels/levels.json'), 'utf8')) as { levels?: LevelDef[] } | LevelDef[]);
const list: LevelDef[] = Array.isArray(levels) ? levels : levels.levels ?? [];

function playOnce(def: LevelDef, bot: Bot, seed: number): { won: boolean; moves: number; progress: number; secs: number } {
  const lv = compileLevel(def);
  const g = new Game(lv);
  const total = lv.bites.reduce((s, n) => s + n, 0);
  const r = playOut(g, KIND[bot], seed);
  return { won: r.won, moves: r.picks.length, progress: total ? 1 - g.board.remaining / total : 1, secs: g.tick / TICK_HZ + r.picks.length * THINK_SECONDS };
}

function describe(def: LevelDef, n: number) {
  const mech = def.mechanics ?? [];
  const d = def.difficulty ?? 0;
  const role = def.intro || n === 1 ? 'learn' : isHardLevel(n) ? (d >= 70 ? 'boss' : 'hard') : d < 25 ? 'easy' : 'normal';
  return {
    role,
    group: mech.length ? [...mech].sort().join('+') : 'basic',
    mechanics: mech,
    difficulty: d,
    tier: def.tier,
    target: { casual: d < 10 ? 0.9 : targetWinRate(d), expert: MIN_LOOKAHEAD },
  };
}

function args() {
  const a: Record<string, string> = {};
  for (const s of process.argv.slice(2)) {
    const i = s.indexOf('=');
    if (i > 0) a[s.slice(0, i)] = s.slice(i + 1);
  }
  const [part, parts] = (a.part ?? '0/1').split('/').map(Number);
  return { part, parts, trials: Number(a.trials ?? 100), batch: Number(a.batch ?? 0), only: new Set((a.only ?? '').split(',').filter(Boolean)) };
}

function measure(def: LevelDef, bot: Bot, games: number, batch: number) {
  let wins = 0, moves = 0, secs = 0, early = 0;
  for (let k = 0; k < games; k++) {
    const r = playOnce(def, bot, SEED_BASE + batch * SEED_STRIDE + k * 2 + (bot === 'expert' ? 1 : 0));
    if (r.won) wins++;
    else if (r.progress < 0.35) early++;
    moves += r.moves;
    secs += r.secs;
  }
  return { rate: wins / games, moves: moves / games, secs: secs / games, earlyLoss: early / games };
}

const { part, parts, trials, batch, only } = args();
const expertGames = Math.max(8, Math.round(trials * EXPERT_SHARE));
list.forEach((def, i) => {
  const n = i + 1;
  if (only.size && !only.has(String(def.id)) && !only.has(String(n))) return;
  if (i % parts !== part) return;
  const casual = measure(def, 'casual', trials, batch);
  const expert = measure(def, 'expert', expertGames, batch);
  process.stdout.write(JSON.stringify({
    id: def.id, n, name: def.name, ...describe(def, n),
    casual: casual.rate, expert: expert.rate,
    casualMoves: casual.moves, casualSecs: casual.secs, moves: expert.moves, earlyLoss: casual.earlyLoss,
    games: { casual: trials, expert: expertGames, casualMoves: trials, casualSecs: trials, moves: expertGames, earlyLoss: trials },
    batch,
  }) + '\n');
});
