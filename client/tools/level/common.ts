// 关卡工具的公共部分（导入、校验、挑候选、体检接入共用）：读写关卡文件和索引、找参考解、量通过率。
// 和玩法无关：玩法的规则从玩法块的规则入口取（docs/gameplay-block.md）。仓库里有两个玩法块：
//   sort      排序玩法（默认，果园 Flower Sort 的规则和关卡，config/game/sort/）
//   tapclear  点消示例（接新玩法的最小模板，config/game/tapclear/）
//   antsort   蚂蚁搬糖（本作，config/game/antsort/）
// 用哪个：环境变量 GAME（./run.sh 的 --game 参数会设它），不给 = sort。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { levelFileName, type BotSkill, type GameRules, type LevelBase } from '../../assets/scripts/core/gameplay';
import { validateIndex, type LevelIndex } from '../../assets/scripts/core/levels/table';
import type { LevelsConfig } from '../../assets/scripts/core/sort/config';
import { rules as sortRules, setGen } from '../../assets/scripts/game/sort/rules';
import { rules as tapRules } from '../../assets/scripts/game/tapclear/rules/index';
import { rules as antRules } from '../../assets/scripts/game/antsort/rules/index';
import { setRuleConfig, type RuleConfig } from '../../assets/scripts/game/antsort/rules/config';

export const CLIENT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const REPO = join(CLIENT, '..');

/** 玩法块登记表：新玩法在这里加一行（规则入口 + 题面文件写成一行还是缩进） */
const GAMES: Record<string, { rules: () => GameRules<LevelBase, unknown, unknown>; compact: boolean; format?: (o: Record<string, unknown>) => string }> = {
  sort: {
    rules: () => {
      setGen(JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/game/sort/gen.json'), 'utf8')) as LevelsConfig);
      return sortRules as unknown as GameRules<LevelBase, unknown, unknown>;
    },
    compact: true,
  },
  tapclear: { rules: () => tapRules as unknown as GameRules<LevelBase, unknown, unknown>, compact: false },
  // 蚂蚁搬糖（本作）：规则数值 rules.json 交给规则层；题面一行一排画、托盘一列一行（writeLevel 的 antsort 分支）
  antsort: {
    rules: () => {
      setRuleConfig(JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/game/antsort/rules.json'), 'utf8')) as RuleConfig);
      return antRules as unknown as GameRules<LevelBase, unknown, unknown>;
    },
    compact: false,
    format: antFormat,
  },
};

/** 蚂蚁搬糖的题面：画一行一排、托盘一列一行、参考解一行，其余字段一行一个（人看得出画的样子，diff 也好看） */
function antFormat(o: Record<string, unknown>): string {
  const lines = Object.entries(o).map(([k, v]) => {
    if ((k === 'art' || k === 'ice' || k === 'tray') && Array.isArray(v)) return `  "${k}": [\n${v.map((x) => '    ' + JSON.stringify(x)).join(',\n')}\n  ]`;
    return `  "${k}": ${JSON.stringify(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

export let GAME = '';
export let GAME_CONFIG = '';
export let INDEX = '';
export let LEVEL_DIR = '';
export let rules: GameRules<LevelBase, unknown, unknown>;

/** 换玩法块（测试里切到点消示例用；命令行按环境变量 GAME） */
export function selectGame(id: string): void {
  if (!GAMES[id]) throw new Error(`不认识的玩法：${id}（有 ${Object.keys(GAMES).join('、')}）`);
  GAME = id;
  GAME_CONFIG = join(CLIENT, 'assets/resources/config/game', id);
  INDEX = join(GAME_CONFIG, 'levels.json');
  LEVEL_DIR = join(GAME_CONFIG, 'levels');
  rules = GAMES[id].rules();
}
selectGame(process.env.GAME || 'antsort');

export function readIndex(): LevelIndex {
  if (!existsSync(INDEX)) return { game: rules.id, total: 0, hardEvery: 4, bossEvery: 20, pace: { normal: 120, hard: 150, boss: 180 }, levels: [] };
  return JSON.parse(readFileSync(INDEX, 'utf8')) as LevelIndex;
}

export function writeIndex(ix: LevelIndex): void {
  const errs = validateIndex(ix);
  if (errs.length) throw new Error(`关卡索引有问题：\n  ${errs.join('\n  ')}`);
  mkdirSync(dirname(INDEX), { recursive: true });
  // 每关一行，diff 好看
  const head = { game: ix.game, total: ix.total, hardEvery: ix.hardEvery, bossEvery: ix.bossEvery, pace: ix.pace };
  const lines = ix.levels.map((l) => '    ' + JSON.stringify(l));
  const text = JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "levels": [\n${lines.join(',\n')}\n  ]\n}\n`);
  writeFileSync(INDEX, text);
}

export function levelPath(id: number): string {
  return join(LEVEL_DIR, `${levelFileName(id)}.json`);
}

export function readLevel(id: number): LevelBase {
  const raw = JSON.parse(readFileSync(levelPath(id), 'utf8')) as unknown;
  const { level, issues } = rules.parseLevel(raw);
  if (!level) throw new Error(`第 ${id} 关读不出来：${issues.map((i) => i.msg).join('；')}`);
  // 目标过关率、机制可以只写在索引里（排序玩法的出题器写索引，题面文件照果园的格式不带它们）
  const e = readIndex().levels[id - 1];
  if (e && level.pass === undefined && e.pass !== undefined) level.pass = e.pass;
  if (e && !level.mechanics && e.mechanics) level.mechanics = e.mechanics;
  return level;
}

export function writeLevel(lv: LevelBase): void {
  mkdirSync(LEVEL_DIR, { recursive: true });
  const o = rules.serialize(lv);
  const fmt = GAMES[GAME].format;
  if (fmt) {
    writeFileSync(levelPath(lv.id), fmt(o));
    return;
  }
  // 排序玩法的题面照果园的写法一行写完（参考解就是 ref）
  if (GAMES[GAME].compact) {
    writeFileSync(levelPath(lv.id), JSON.stringify(o) + '\n');
    return;
  }
  // solution 一行写完（几十个数字），其余照常缩进
  const sol = o.solution;
  delete o.solution;
  let text = JSON.stringify(o, null, 2);
  if (Array.isArray(sol)) text = text.replace(/\n}$/, `,\n  "solution": ${JSON.stringify(sol)}\n}`);
  writeFileSync(levelPath(lv.id), text + '\n');
}

/** 找一条参考解：高手机器人换几个种子打，第一个赢的就是（按解重放一定能过）。找不到返回 null */
export function findSolution(lv: LevelBase, tries = 48): unknown[] | null {
  for (let s = 0; s < tries; s++) {
    const r = rules.bot(lv, 'expert', s);
    if (r.won) return r.moves;
  }
  for (let s = 0; s < tries; s++) {
    const r = rules.bot(lv, 'casual', 1000 + s);
    if (r.won) return r.moves;
  }
  return null;
}

/** 量通过率：skill 打法打 trials 局（种子 from.. from+trials−1）。返回胜率、平均步数、输时平均进度 */
export function measure(lv: LevelBase, skill: BotSkill, trials: number, from = 0): { rate: number; moves: number; lostAt: number } {
  let won = 0;
  let moves = 0;
  let lost = 0;
  let lostAt = 0;
  for (let i = 0; i < trials; i++) {
    const r = rules.bot(lv, skill, from + i);
    moves += r.moves.length;
    if (r.won) won++;
    else {
      lost++;
      lostAt += r.progress;
    }
  }
  return { rate: trials ? won / trials : 0, moves: trials ? moves / trials : 0, lostAt: lost ? lostAt / lost : 1 };
}

/** 命令行参数：--key value / --flag / 位置参数 */
export function parseArgs(argv: string[]): { pos: string[]; opt: Record<string, string | true> } {
  const pos: string[] = [];
  const opt: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v !== undefined && !v.startsWith('--')) {
        opt[k] = v;
        i++;
      } else opt[k] = true;
    } else if (a.includes('=') && !a.startsWith('/')) {
      const [k, v] = a.split('=');
      opt[k] = v;
    } else pos.push(a);
  }
  return { pos, opt };
}
