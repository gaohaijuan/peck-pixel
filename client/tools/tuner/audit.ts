// game-tuner 接入命令（/home/dev/game-tuner/docs/PROTOCOL.md）：每关打一行 JSON 到标准输出。
// 由 client/tools/tuner.json 配置；./run.sh tuner [audit|check|report] 调 game-tuner 的主干（项目参数只放这里和 tuner.json）。
// 参数：part=i/n（第 i 关归 i % n == part 的那片）、trials=随手玩局数、batch=种子族、only=逗号分隔的关号。
// 和 level-pick 用同一个机器人（rules.bot），数字对得上；种子族和出关用的种子（50000、90000 起）不重叠。
import { defaultTarget } from '../../assets/scripts/core/levels/table';
import { measure, parseArgs, readIndex, readLevel, rules } from '../level/common';

const { opt } = parseArgs(process.argv.slice(2));
const [part, parts] = String(opt.part ?? '0/1').split('/').map(Number);
const trials = Number(opt.trials ?? 100);
const expertTrials = Number(opt.expert ?? Math.max(10, Math.round(trials / 4)));
const batch = Number(opt.batch ?? 0);
const only = typeof opt.only === 'string' && opt.only !== '' ? new Set(opt.only.split(',').map(Number)) : null;
const ix = readIndex();
const from = 200_000 + batch * 10_000;

ix.levels.forEach((entry, i) => {
  if (i % parts !== part) return;
  if (only && !only.has(entry.id)) return;
  const lv = readLevel(entry.id);
  const casual = measure(lv, 'casual', trials, from);
  const expert = measure(lv, 'expert', expertTrials, from);
  const random = measure(lv, 'random', Math.max(10, Math.round(trials / 4)), from);
  const target = lv.pass ?? defaultTarget(lv.id, lv.kind);
  // 角色：前 5 关和新机制首发是 learn；其余按关卡类型
  const prev = i > 0 ? ix.levels[i - 1].mechanics ?? [] : [];
  const fresh = (entry.mechanics ?? []).some((m) => !prev.includes(m) && !ix.levels.slice(0, i).some((l) => (l.mechanics ?? []).includes(m)));
  const role = lv.id <= 5 || fresh ? 'learn' : lv.kind;
  const row = {
    id: lv.id,
    n: lv.id,
    role,
    casual: casual.rate,
    expert: expert.rate,
    random: random.rate,
    moves: casual.moves,
    lostAt: casual.lostAt,
    seconds: Math.round(rules.paceSeconds(lv, { won: true, moves: new Array(Math.round(casual.moves)).fill(0), progress: 1 })),
    target: { casual: target, expert: Math.min(1, target + 0.25) },
    games: { casual: trials, expert: expertTrials, random: Math.max(10, Math.round(trials / 4)) },
    mechanics: lv.mechanics ?? [],
    group: lv.kind,
  };
  process.stdout.write(JSON.stringify(row) + '\n');
});
