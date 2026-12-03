// UI 动效（Cocos 这一层，docs/polish.md 第 2 节）：只放果园特效主线（ui/fx.ts）没有的那部分——
//   弹簧（按下压扁、松开回弹、着陆、果冻抖）、页面和列表的入场（滑入、错峰）、淡入淡出、每帧驱动、坐标换算。
// 弹出、呼吸、上下浮、弧线飞、数字滚动、震屏、延时这些和 fx.ts 重复的都删了，统一调 fx.ts（不两套并存）。
// 数学在 core/fx（纯函数、有单测）；所有弹簧按真实时间推进（dt），掉帧也不会变慢。
import { _decorator, Component, Node, Tween, UIOpacity, UITransform, Vec3, tween } from 'cc';
import * as E from '../core/fx/easing';
import { staggerDelay, type Pt } from '../core/fx/path';
import { Spring, pivotOffset, squash } from '../core/fx/spring';
import * as fx from './fx';

const { ccclass } = _decorator;

// ---------------------------------------------------------------- 每帧回调（弹簧、局内页每帧共用一个驱动）

type TickFn = (dt: number) => boolean;
const ticks: TickFn[] = [];

/** 每帧调 fn(dt)，返回 false 就摘掉 */
export function onTick(fn: TickFn): void {
  ticks.push(fn);
}

/** 挂在 Boot 节点上：驱动 onTick 的回调 */
@ccclass('MotionTicker')
export class MotionTicker extends Component {
  protected override update(dt: number): void {
    const d = Math.min(dt, 0.1);
    for (let i = ticks.length - 1; i >= 0; i--) {
      let keep = false;
      try {
        keep = ticks[i](d);
      } catch (e) {
        console.error(e);
      }
      if (!keep) ticks.splice(i, 1);
    }
  }
}

const V = (x: number, y: number, z = 1): Vec3 => new Vec3(x, y, z);

export function opacityOf(n: Node): UIOpacity {
  return n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
}

// tag：同一个节点上不同用途的动画互不打断
const TAG_POS = 7102;
const TAG_FADE = 7103;

// ---------------------------------------------------------------- 淡入淡出、入场

export function fadeTo(n: Node, to: number, dur: number, delay = 0, done?: () => void): void {
  const op = opacityOf(n);
  Tween.stopAllByTag(TAG_FADE, op);
  tween(op)
    .tag(TAG_FADE)
    .delay(delay)
    .to(dur, { opacity: to }, { easing: E.outQuad })
    .call(() => done?.())
    .start();
}

/** 从下面滑上来 + 淡入（列表、按钮入场） */
export function slideIn(n: Node, dy = 40, delay = 0, dur = 0.3): void {
  const p = n.position.clone();
  n.setPosition(p.x, p.y - dy, p.z);
  const op = opacityOf(n);
  op.opacity = 0;
  tween(n).tag(TAG_POS).delay(delay).to(dur, { position: p }, { easing: E.outCubic }).start();
  tween(op).delay(delay).to(dur * 0.6, { opacity: 255 }).start();
}

/** 错峰入场：一组东西每个晚 step 秒（一组 30–80 毫秒；“一个一个数”的 150–200 毫秒） */
export function staggerIn(nodes: Node[], step = 0.05, kind: 'pop' | 'slide' = 'pop', base = 0): void {
  nodes.forEach((n, i) => (kind === 'pop' ? fx.popIn(n, staggerDelay(i, step, base)) : slideIn(n, 40, staggerDelay(i, step, base))));
}

// ---------------------------------------------------------------- 弹簧：按下、回弹、着陆

interface SpringState {
  s: Spring;
  base: Vec3;
  h: number;
  pivot: boolean;
}
const springs = new WeakMap<Node, SpringState>();

function driveSpring(n: Node, st: SpringState): void {
  if ((st as SpringState & { on?: boolean }).on) return;
  (st as SpringState & { on?: boolean }).on = true;
  onTick((dt) => {
    if (!n.isValid) return false;
    st.s.update(dt);
    const { sx, sy } = squash(st.s.value);
    n.setScale(st.base.x * sx, st.base.y * sy, 1);
    if (st.pivot) n.setPosition(n.position.x, st.base.z + pivotOffset(st.h, sy), 0);
    if (st.s.settled && st.s.target === 0) {
      n.setScale(st.base.x, st.base.y, 1);
      if (st.pivot) n.setPosition(n.position.x, st.base.z, 0);
      (st as SpringState & { on?: boolean }).on = false;
      return false;
    }
    return true;
  });
}

function springOf(n: Node, k: number, c: number, pivot: boolean): SpringState {
  let st = springs.get(n);
  if (!st) {
    const h = n.getComponent(UITransform)?.height ?? 0;
    st = { s: new Spring(0, { stiffness: k, damping: c }), base: V(n.scale.x || 1, n.scale.y || 1, n.position.y), h, pivot };
    springs.set(n, st);
  }
  st.s.stiffness = k;
  st.s.damping = c;
  st.pivot = pivot;
  return st;
}

/** 马上停掉这个节点上的弹簧（接下来要用补间动它的缩放或位置：比如刚落地又要接着往下落）。缩放回到基准，位置不动 */
export function stopSpring(n: Node): void {
  const st = springs.get(n);
  if (!st) return;
  st.s.value = 0;
  st.s.vel = 0;
  st.s.target = 0;
  st.pivot = false;
  n.setScale(st.base.x, st.base.y, 1);
}

/** 按下：立刻压扁（0.05 秒内给反馈），保体积 */
export function press(n: Node, q = 0.1): void {
  const st = springOf(n, 600, 28, false);
  st.s.target = q;
  st.s.vel = 0;
  st.s.value = q * 0.6;
  driveSpring(n, st);
}

/** 松开：弹簧回到 0，带一点过冲（按钮 600/28 干脆） */
export function release(n: Node, kick = -4): void {
  const st = springOf(n, 600, 28, false);
  st.s.target = 0;
  st.s.kick(kick);
  driveSpring(n, st);
}

/**
 * 着陆：以底边为轴压扁 q（0.2–0.25）再用弹簧回弹（400/13，晃两三下）。y 是这个节点停稳时的 y。
 * 小东西形变量减半
 */
export function land(n: Node, y: number, q = 0.22, k = 400, c = 13): void {
  const st = springOf(n, k, c, true);
  st.base.z = y;
  st.s.value = q;
  st.s.vel = 0;
  st.s.target = 0;
  driveSpring(n, st);
}

/** 果冻抖（被碰到的东西轻轻一颤）：给一个速度冲量 */
export function jiggle(n: Node, kick = 6): void {
  const st = springOf(n, 420, 12, false);
  st.s.target = 0;
  st.s.kick(kick);
  driveSpring(n, st);
}

/** 节点停稳的基准缩放、位置变了（重新排版后）：告诉弹簧 */
export function resetSpring(n: Node): void {
  springs.delete(n);
}

/** 世界坐标 → 某个节点下的本地坐标 */
export function toLocal(parent: Node, world: Vec3): Pt {
  const t = parent.getComponent(UITransform);
  if (!t) return { x: world.x, y: world.y };
  const v = t.convertToNodeSpaceAR(world);
  return { x: v.x, y: v.y };
}

export function worldOf(n: Node): Vec3 {
  const t = n.getComponent(UITransform);
  return t ? t.convertToWorldSpaceAR(V(0, 0, 0)) : n.worldPosition.clone();
}
