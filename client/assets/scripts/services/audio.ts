// 音效、背景音乐与震动。音效短，启动后在后台分两批读（先读第一局就会响的，再读其余的），同时只读几个，不和图片抢网速；
// 读不下来的在第一次要播时再读（这一次不响）。背景音乐用到时再读。开关在存档 settings 里（docs/01）。
import { AudioClip, AudioSource, Input, Node, input, resources } from 'cc';
import { App } from './app';

const clips = new Map<string, AudioClip>();
let fx: AudioSource | null = null;
let music: AudioSource | null = null;

/** 名字 → 文件（assets/resources/audio） */
const MAP: Record<string, string> = {
  tap: 'tap',
  tab: 'tab',
  toggleOn: 'toggle_on',
  toggleOff: 'toggle_off',
  blocked: 'error',
  error: 'error',
  buffer: 'buffer',
  bowlDone: 'bowl_done',
  blow: 'blow',
  shuffle: 'shuffle',
  rope: 'shuffle',
  net: 'net',
  tier: 'tier_1',
  charge: 'wheel_charge',
  win: 'win',
  lose: 'lose',
  star: 'star',
  coin: 'coin',
  coins: 'coins',
  chest: 'chest',
  card: 'card',
  unlock: 'unlock',
  warn: 'warn',
  firework: 'firework',
  land: 'land',
  tick: 'tick',
  swell: 'swell',
  undo: 'undo',
  hint: 'hint',
  // 反馈链（ui/feedback.ts）用到的音名
  blast: 'blow',
  pop1: 'pop_0',
  fly: 'swell',
  hammer: 'blow',
  moves: 'unlock',
  revive: 'unlock',
};

/**
 * 有几个音高略不同的版本、播放时随机挑一个的音效（文件名 名字_0 … 名字_N-1；client/tools/audio/prepare.py）：
 * 点中、落位、消除这类高频音。连着响的时候不单调
 */
const VARIANTS: Record<string, number> = { bo: 3, bowl: 3, splash: 3, pop: 3 };
/** 连击命中音的个数：hit_0 … hit_10，沿五声音阶逐级升调，到顶后停在最高的一个 */
const HITS = 11;

/** 第一局、主页上马上会响的：先读 */
const FIRST = ['tap', 'tab', 'error', 'bowl_done', 'land', 'coin', 'win', 'star', ...['bo', 'bowl', 'pop'].flatMap((k) => Array.from({ length: VARIANTS[k] }, (_, i) => `${k}_${i}`))];
/** 同时读几个音效文件 */
const PARALLEL = 3;
/** 读失败的音效，过多久再要播时再试 */
const RETRY_MS = 10_000;
const loading = new Set<string>();
const failedAt = new Map<string, number>();

/** 读一个音效（读过的、正在读的、刚失败过的跳过） */
function loadClip(n: string): Promise<void> {
  if (clips.has(n) || loading.has(n)) return Promise.resolve();
  const last = failedAt.get(n);
  if (last !== undefined && Date.now() - last < RETRY_MS) return Promise.resolve();
  loading.add(n);
  return new Promise<void>((resolve) =>
    resources.load(`audio/${n}`, AudioClip, (err: Error | null, c: AudioClip) => {
      loading.delete(n);
      if (err) failedAt.set(n, Date.now());
      else {
        clips.set(n, c);
        failedAt.delete(n);
      }
      resolve();
    }),
  );
}

/** 按顺序读一串，同时最多 parallel 个 */
async function loadAll(names: string[], parallel: number): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < names.length) await loadClip(names[next++]);
  };
  await Promise.all(Array.from({ length: parallel }, worker));
}

export async function initAudio(root: Node): Promise<void> {
  fx = root.addComponent(AudioSource);
  const musicNode = new Node('music');
  root.addChild(musicNode);
  music = musicNode.addComponent(AudioSource);
  music.loop = true;
  music.volume = 0.45;
  const names = Array.from(new Set(Object.values(MAP))).concat(
    Array.from({ length: HITS }, (_, i) => `hit_${i}`),
    Array.from({ length: 4 }, (_, i) => `tier_${i + 1}`),
    Object.entries(VARIANTS).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}_${i}`)),
  );
  await loadAll(FIRST, PARALLEL);
  await loadAll(names.filter((n) => !FIRST.includes(n)), PARALLEL);
}

/**
 * 播一个音效。
 * - hit 带「连击起算后的第几击」（0 起）：沿五声音阶逐级上行
 * - tier 带档位（1–4）：档位越高越长、越亮
 * - bo / bowl / splash / pop：随机挑一个音高版本
 */
export function sfx(name: string, n = 0, volume = 1): void {
  if (!fx || !App.save?.data.settings.sound) return;
  let file = MAP[name] ?? name;
  if (name === 'hit') file = `hit_${Math.min(HITS - 1, Math.max(0, n))}`;
  else if (name === 'tier' && n > 0) file = `tier_${Math.min(4, n)}`;
  else if (VARIANTS[name]) file = `${name}_${Math.floor(Math.random() * VARIANTS[name])}`;
  const c = clips.get(file);
  if (c) fx.playOneShot(c, volume);
  // 还没读到（弱网、上次读失败）：这次不响，接着读，下次就有了
  else void loadClip(file);
}

/** 震动（设置里能关）。轻：点一下、连击命中；中：升档、满缸；重：高档升档、过关、开箱 */
export function buzz(kind: 'light' | 'medium' | 'heavy'): void {
  if (!App.save?.data.settings.vibrate) return;
  App.platform.vibrate(kind);
}

export function playMusic(): void {
  if (!music || !App.save.data.settings.music) return;
  if (music.clip) {
    if (!music.playing) music.play();
    return;
  }
  resources.load('audio/bgm', AudioClip, (err: Error | null, c: AudioClip) => {
    if (err || !music) return;
    music.clip = c;
    if (App.save.data.settings.music) music.play();
  });
}

/**
 * 启动就放背景音乐（设置里开着的话）。浏览器和小游戏都要等玩家第一次碰屏幕才让出声，
 * 所以启动时先放一次，第一次触摸时没在响就再放一次
 */
export function startMusic(): void {
  playMusic();
  const kick = (): void => {
    if (!music || !App.save.data.settings.music) return;
    if (!music.clip) playMusic();
    else if (!music.playing) music.play();
  };
  input.once(Input.EventType.TOUCH_START, kick);
  input.once(Input.EventType.TOUCH_END, kick);
}

export function stopMusic(): void {
  music?.stop();
}

export function applySettings(): void {
  if (App.save.data.settings.music) playMusic();
  else stopMusic();
}
