// 量难度的机器人（基准 02 第 4b 节）：只看屏幕上的信息，每一步给每个能点的位置打分挑最高，不往后搜（一局几毫秒）。
//   casual（随手玩，定难度的尺子）：打分加噪声，15% 的步随手点；expert（高手）：多看一步；random（乱点）：防“无脑过关”。
// 出关、level-verify、level-pick、game-tuner、录屏、局内提示都调这一份。不用道具。纯逻辑。
import type { BotRun, BotSkill } from '../../../core/gameplay';
import { clone, hintScore, legalMoves, newState, rngStep, tap } from './rules';
import type { DemoLevel, DemoState } from './types';

class BotRng {
  constructor(private a: number) {}
  next(): number {
    const [a, r] = rngStep(this.a);
    this.a = a;
    return r;
  }
}

/** 进度：目标完成了几成 */
export function progressOf(s: DemoState): number {
  let need = 0;
  let got = 0;
  for (const g of s.goals) {
    need += g.need;
    got += Math.min(g.got, g.need);
  }
  return need > 0 ? got / need : 1;
}

/** 这一步怎么选 */
export function chooseMove(s: DemoState, skill: BotSkill, r: () => number): number {
  const moves = legalMoves(s);
  if (moves.length === 0) return -1;
  if (skill === 'random') return moves[Math.floor(r() * moves.length) % moves.length];
  if (skill === 'casual' && r() < 0.15) return moves[Math.floor(r() * moves.length) % moves.length];
  let best = moves[0];
  let bestV = -Infinity;
  for (const m of moves) {
    let v = hintScore(s, m);
    if (skill === 'casual') v += r() * 4;
    else if (skill === 'expert') {
      // 多看一步：走完后下一步最好能拿多少；加一点点噪声打破平局（不然每局一模一样，量几十局等于量一局）
      v += r() * 0.8;
      const c = clone(s);
      tap(c, m);
      if (c.status === 'won') v += 1000;
      else if (c.status === 'playing') {
        let nb = 0;
        for (const n of legalMoves(c)) nb = Math.max(nb, hintScore(c, n));
        v += nb * 0.7;
      }
    }
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
}

export function play(level: DemoLevel, skill: BotSkill, seed: number, maxSteps = 400): BotRun<number> {
  const s = newState(level);
  const rng = new BotRng((seed >>> 0) ^ 0x2545f491);
  const r = (): number => rng.next();
  const moves: number[] = [];
  let peak = 0;
  for (let i = 0; i < maxSteps && s.status === 'playing'; i++) {
    const m = chooseMove(s, skill, r);
    if (m < 0) break;
    if (tap(s, m).length === 0) break;
    moves.push(m);
    peak = Math.max(peak, progressOf(s));
  }
  return { won: s.status === 'won', moves, progress: s.status === 'won' ? 1 : peak };
}

/** 按参考解重放：每步都要合法，最后赢 */
export function replay(level: DemoLevel, solution: readonly number[]): { ok: boolean; why: string } {
  const s = newState(level);
  for (let i = 0; i < solution.length; i++) {
    if (s.status !== 'playing') return { ok: false, why: `第 ${i + 1} 步之前局已结束（${s.status}）` };
    if (tap(s, solution[i]).length === 0) return { ok: false, why: `第 ${i + 1} 步点 ${solution[i]} 不合法` };
  }
  return s.status === 'won' ? { ok: true, why: '' } : { ok: false, why: `走完 ${solution.length} 步没过关（剩 ${s.movesLeft} 步）` };
}
