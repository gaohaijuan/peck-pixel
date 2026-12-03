// 弹窗（docs/09）：暖色压暗 + 缩放回弹出现（主题表 motion：默认照糖果屋 0.22 秒从 0.7 倍弹到 1、0.15 秒淡入）。奶油底板 + 主题色粗框，上面写深色字。
// 有标题时底板往上长 HEAD，丝带标题骑在上沿正中（奶油字、深色描边）；右上角关闭键压在板角上。标题区加在 h 之外，内容坐标不受影响。
import { Node, Vec3, tween } from 'cc';
import { popOut } from './fx';
import { COLOR, blockInput, box, CREAM_INK, fit, keyButton, MOTION, onTap, opacity, plate, resizePlate, setInk, size, slice, text, textWidth, tint } from './kit';

/** 标题区高度 */
export const HEAD = 64;
import { Screen } from './screen';

export interface PopupOpts {
  w: number;
  h: number;
  title?: string;
  /** 旧参数（整块宝蓝底），现在所有弹窗同一种浅色卡片 */
  blue?: boolean;
  /** 不给关闭键（必须点按钮离开） */
  noClose?: boolean;
  /** 点压暗处也关 */
  tapOutside?: boolean;
  /** 旧参数（角落吉祥物），不再显示 */
  mascot?: string | null;
  onClose?: () => void;
  /** 整个窗往上挪多少（设计单位；默认居中） */
  dy?: number;
}

export interface Popup {
  root: Node;
  /** 面板，内容往这里加；原点在面板中心 */
  body: Node;
  close(): void;
}

let layer: Node | null = null;
const stack: Popup[] = [];
/** 没有关闭键的弹窗（复活、年龄题这类必须点按钮离开的）：返回键不关它们 */
const sticky = new WeakSet<Popup>();

export function initPopups(l: Node): void {
  layer = l;
}

export function popupCount(): number {
  return stack.length;
}

/**
 * 安卓返回键：有弹窗就关最上面那个（和点右上角关闭键一样）；最上面的没有关闭键就不动。
 * 返回 true = 弹窗把这次返回键吃掉了，页面不再处理
 */
export function backPopup(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  if (!sticky.has(top)) top.close();
  return true;
}

export function closeAllPopups(): void {
  while (stack.length) stack[stack.length - 1].close();
}

/** 屏幕尺寸变了（Shell.relayout）：开着的弹窗不关（复活、暂停关了会卡住），挡点击的整屏和压暗遮罩改成新尺寸，框本身居中不动 */
export function relayoutPopups(): void {
  for (const p of stack) {
    if (!p.root.isValid) continue;
    size(p.root, Screen.W, Screen.H);
    const dim = p.root.getChildByName('dim');
    if (dim) size(dim, Screen.W, Screen.H);
  }
}

export function openPopup(o: PopupOpts): Popup {
  const root = box('popup', layer, Screen.W, Screen.H);
  blockInput(root);
  const dim = tint(root, Screen.W, Screen.H, COLOR.dim, 'dim');
  const op = opacity(dim);
  op.opacity = 0;
  tween(op).to(MOTION.popupFade, { opacity: 255 }).start();
  const head = o.title !== undefined ? HEAD : 0;
  const body = box('body', root, o.w, o.h);
  if (o.dy) body.setPosition(0, o.dy, 0);
  // 内容直接放在 body 上：按白色底板取字色（深蓝、不描边）
  setInk(body, CREAM_INK);
  // 框的皮往上长出标题区；内容仍以 body 中心为原点
  const frame = slice(body, 'skin/f_popup', o.w, o.h + head, 'frame');
  frame.setPosition(0, head / 2, 0);
  frame.setSiblingIndex(0);
  blockInput(body);
  let closed = false;
  const p: Popup = {
    root,
    body,
    close() {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(p);
      if (i >= 0) stack.splice(i, 1);
      tween(op).to(0.14, { opacity: 0 }).start();
      popOut(body, 0.14, () => root.destroy());
      o.onClose?.();
    },
  };
  if (o.title !== undefined) {
    // 丝带标题按字宽撑开，骑在框的上沿（糖果屋：奶油字 + 深色描边）
    const bar = plate(body, 'skin/f_ribbon', 300, 96, 'title');
    bar.setPosition(0, o.h / 2 + head - 4, 0);
    const l = text(bar, o.title, 44, { color: COLOR.cream, outline: COLOR.navy, outlineWidth: 5 });
    l.node.setPosition(0, 8, 0);
    fit(l, o.w - 150 - 120, 44, 28);
    resizePlate(bar, Math.min(o.w - 110, Math.max(300, textWidth(l) + 150)), 96);
  }
  if (!o.noClose) {
    // 关闭键：红色图标键 + 白叉，压在底板的右上角
    const x = keyButton(body, 'red', 'kit/ic_x', 72, () => p.close(), 0.5);
    x.setPosition(o.w / 2 - 18, o.h / 2 + head - 18, 0);
    x.name = 'close';
  } else sticky.add(p);
  if (o.tapOutside) onTap(dim, () => p.close(), { press: 0, sound: null });
  // 出现：从 popupFrom 倍弹到 1（outBack），同时淡入
  body.setScale(MOTION.popupFrom, MOTION.popupFrom, 1);
  tween(body).to(MOTION.popupIn, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
  const bop = opacity(body);
  bop.opacity = 0;
  tween(bop).to(MOTION.popupFade, { opacity: 255 }).start();
  stack.push(p);
  return p;
}
