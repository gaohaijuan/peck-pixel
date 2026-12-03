// 布置小空间的占位图（ui/decor/<空间>/*，docs/01 4.21）：出 Codex 图之前程序画。一个物件一张透明 PNG，尺寸 = 槽的 w×h × SCALE；
// 背景 <空间>_bg = 空间的 w×h × BG_SCALE。键名按 config/decor.json（样式 id），换成 Codex 的图时照键名、照比例放 PNG，代码不用动。
// 画法认槽 id 的前缀（painting、lamp、sofa、plant、rug、table），每槽三种样式按 a / b / c 换造型和配色；认不出的槽画一个礼盒。
// 光从上方来：上亮下暗、顶部光泽、下沿深一档；落地的物件脚下一团软影子。
import type { DecorConfig, DecorSlot, DecorSpace } from '../../../assets/scripts/core/config';
import type { Theme } from '../../../assets/scripts/core/theme';
import { tone } from '../../../assets/scripts/core/theme';
import { blurFilter, f, nextId, rrect, svgDoc } from './material';
import type { Piece } from './pieces';

const SCALE = 2;
const BG_SCALE = 1.5;

type Defs = string[];

function lin(defs: Defs, stops: [number, string][], vertical = true): string {
  const id = nextId('dl');
  defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`);
  return `url(#${id})`;
}

function rad(defs: Defs, stops: [number, string, number?][], cx = 0.4, cy = 0.35): string {
  const id = nextId('dr');
  defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="0.75">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a ?? 1}"/>`).join('')}</radialGradient>`);
  return `url(#${id})`;
}

/** 顶面：竖向渐变（上亮下暗）+ 下沿深一档 */
function body(defs: Defs, c: string): string {
  return lin(defs, [
    [0, tone(c, 0.28)],
    [0.55, c],
    [1, tone(c, -0.22)],
  ]);
}

/** 脚下的软影子 */
function contact(defs: Defs, cx: number, cy: number, rx: number, ry: number, ink: string): string {
  const id = nextId('ds');
  defs.push(blurFilter(id, ry * 0.5));
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${ink}" opacity="0.32" filter="url(#${id})"/>`;
}

/** 顶部一条光泽带 */
function gloss(x: number, y: number, w: number, h: number, r: number): string {
  return rrect(x + w * 0.08, y + h * 0.08, w * 0.84, h * 0.22, r * 0.6, `fill="#fff" opacity="0.35"`);
}

const STYLE = (id: string): number => {
  const m = /_([abc])(_\d+)?$/.exec(id);
  return m ? 'abc'.indexOf(m[1]) : 0;
};

// ---------------------------------------------------------------- 各种物件（画在 W×H 的框里）

function painting(defs: Defs, W: number, H: number, k: number, ink: string): string {
  const frame = ['#E9B44C', '#B9744A', '#F06292'][k];
  const fw = W * 0.09;
  let out = rrect(W * 0.04, H * 0.06, W * 0.92, H * 0.9, W * 0.06, `fill="${tone(frame, -0.35)}"`);
  out += rrect(W * 0.04, H * 0.04, W * 0.92, H * 0.88, W * 0.06, `fill="${body(defs, frame)}"`);
  const ix = W * 0.04 + fw;
  const iy = H * 0.04 + fw;
  const iw = W * 0.92 - 2 * fw;
  const ih = H * 0.88 - 2 * fw;
  out += rrect(ix, iy, iw, ih, W * 0.03, `fill="${lin(defs, [[0, ['#BFE6FF', '#FFE3EC', '#FFF3C4'][k]], [1, ['#E8F7FF', '#FFF6F8', '#FFE0EC'][k]]])}"`);
  if (k === 0) {
    // 小山和太阳
    out += `<circle cx="${f(ix + iw * 0.72)}" cy="${f(iy + ih * 0.3)}" r="${f(ih * 0.14)}" fill="#FFD54A"/>`;
    out += `<path d="M${f(ix)} ${f(iy + ih)} L${f(ix + iw * 0.35)} ${f(iy + ih * 0.45)} L${f(ix + iw * 0.62)} ${f(iy + ih)} Z" fill="#7CC84A"/>`;
    out += `<path d="M${f(ix + iw * 0.4)} ${f(iy + ih)} L${f(ix + iw * 0.72)} ${f(iy + ih * 0.58)} L${f(ix + iw)} ${f(iy + ih)} Z" fill="#5BB043"/>`;
  } else if (k === 1) {
    // 一块草莓蛋糕
    const cx = ix + iw / 2;
    const cy = iy + ih * 0.62;
    out += rrect(cx - iw * 0.26, cy - ih * 0.1, iw * 0.52, ih * 0.3, ih * 0.06, `fill="#FFF1DC"`);
    out += rrect(cx - iw * 0.26, cy - ih * 0.16, iw * 0.52, ih * 0.1, ih * 0.05, `fill="#F48FB1"`);
    out += `<circle cx="${f(cx)}" cy="${f(cy - ih * 0.25)}" r="${f(ih * 0.1)}" fill="#E8344E"/>`;
    out += `<path d="M${f(cx)} ${f(cy - ih * 0.35)} l${f(ih * 0.05)} ${f(-ih * 0.06)}" stroke="#4E9A35" stroke-width="${f(ih * 0.04)}" stroke-linecap="round"/>`;
  } else {
    // 一颗大爱心糖
    const cx = ix + iw / 2;
    const cy = iy + ih * 0.52;
    const s = ih * 0.33;
    out += `<path d="M${f(cx)} ${f(cy + s)} C${f(cx - s * 1.6)} ${f(cy)} ${f(cx - s)} ${f(cy - s * 1.1)} ${f(cx)} ${f(cy - s * 0.45)} C${f(cx + s)} ${f(cy - s * 1.1)} ${f(cx + s * 1.6)} ${f(cy)} ${f(cx)} ${f(cy + s)} Z" fill="${body(defs, '#F0508A')}"/>`;
    out += `<circle cx="${f(cx - s * 0.45)}" cy="${f(cy - s * 0.4)}" r="${f(s * 0.16)}" fill="#fff" opacity="0.7"/>`;
  }
  out += gloss(W * 0.04, H * 0.04, W * 0.92, H * 0.88, W * 0.06);
  return out + `<rect x="${f(W * 0.46)}" y="0" width="${f(W * 0.08)}" height="${f(H * 0.05)}" rx="${f(W * 0.02)}" fill="${ink}" opacity="0.5"/>`;
}

function lamp(defs: Defs, W: number, H: number, k: number, ink: string): string {
  const shadeC = ['#F48FB1', '#8FD1B0', '#FFD54A'][k];
  const metal = ['#C9A27A', '#E9B44C', '#B07BEF'][k];
  const cx = W / 2;
  let out = contact(defs, cx, H * 0.95, W * 0.36, H * 0.03, ink);
  out += `<ellipse cx="${f(cx)}" cy="${f(H * 0.93)}" rx="${f(W * 0.28)}" ry="${f(H * 0.035)}" fill="${body(defs, metal)}"/>`;
  out += rrect(cx - W * 0.035, H * 0.36, W * 0.07, H * 0.58, W * 0.03, `fill="${lin(defs, [[0, tone(metal, 0.3)], [1, tone(metal, -0.25)]], false)}"`);
  if (k === 2) out += `<circle cx="${f(cx)}" cy="${f(H * 0.26)}" r="${f(W * 0.62)}" fill="${rad(defs, [[0, '#FFF6B0', 0.65], [1, '#FFF6B0', 0]], 0.5, 0.5)}"/>`;
  if (k === 0) {
    out += `<path d="M${f(cx - W * 0.22)} ${f(H * 0.08)} L${f(cx + W * 0.22)} ${f(H * 0.08)} L${f(cx + W * 0.42)} ${f(H * 0.38)} L${f(cx - W * 0.42)} ${f(H * 0.38)} Z" fill="${body(defs, shadeC)}"/>`;
    out += `<path d="M${f(cx - W * 0.42)} ${f(H * 0.38)} Q${f(cx)} ${f(H * 0.43)} ${f(cx + W * 0.42)} ${f(H * 0.38)}" stroke="#fff" stroke-width="${f(W * 0.05)}" fill="none" opacity="0.8" stroke-dasharray="${f(W * 0.06)} ${f(W * 0.05)}"/>`;
  } else if (k === 1) {
    out += `<circle cx="${f(cx)}" cy="${f(H * 0.24)}" r="${f(W * 0.38)}" fill="${body(defs, shadeC)}"/>`;
    out += `<ellipse cx="${f(cx - W * 0.12)}" cy="${f(H * 0.17)}" rx="${f(W * 0.12)}" ry="${f(W * 0.08)}" fill="#fff" opacity="0.45"/>`;
  } else {
    // 郁金香形的灯罩，带光晕
    out += `<path d="M${f(cx)} ${f(H * 0.4)} C${f(cx - W * 0.5)} ${f(H * 0.38)} ${f(cx - W * 0.45)} ${f(H * 0.1)} ${f(cx - W * 0.28)} ${f(H * 0.06)} L${f(cx - W * 0.12)} ${f(H * 0.16)} L${f(cx)} ${f(H * 0.04)} L${f(cx + W * 0.12)} ${f(H * 0.16)} L${f(cx + W * 0.28)} ${f(H * 0.06)} C${f(cx + W * 0.45)} ${f(H * 0.1)} ${f(cx + W * 0.5)} ${f(H * 0.38)} ${f(cx)} ${f(H * 0.4)} Z" fill="${body(defs, shadeC)}"/>`;
    out += `<ellipse cx="${f(cx - W * 0.14)}" cy="${f(H * 0.2)}" rx="${f(W * 0.08)}" ry="${f(H * 0.05)}" fill="#fff" opacity="0.5"/>`;
  }
  return out;
}

function sofa(defs: Defs, W: number, H: number, k: number, ink: string): string {
  const c = ['#F48FB1', '#7FD3C0', '#B48BEA'][k];
  const dark = tone(c, -0.3);
  let out = contact(defs, W / 2, H * 0.94, W * 0.46, H * 0.05, ink);
  // 脚
  for (const x of [0.16, 0.84]) out += rrect(W * x - W * 0.025, H * 0.82, W * 0.05, H * 0.12, W * 0.015, `fill="${tone('#8E5B45', -0.1)}"`);
  // 靠背
  if (k === 2) {
    const cx = W / 2;
    const top = H * 0.04;
    out += `<path d="M${f(cx)} ${f(H * 0.62)} C${f(W * 0.02)} ${f(H * 0.5)} ${f(W * 0.05)} ${f(top)} ${f(cx - W * 0.22)} ${f(top)} C${f(cx - W * 0.08)} ${f(top)} ${f(cx)} ${f(H * 0.12)} ${f(cx)} ${f(H * 0.16)} C${f(cx)} ${f(H * 0.12)} ${f(cx + W * 0.08)} ${f(top)} ${f(cx + W * 0.22)} ${f(top)} C${f(W * 0.95)} ${f(top)} ${f(W * 0.98)} ${f(H * 0.5)} ${f(cx)} ${f(H * 0.62)} Z" fill="${body(defs, c)}"/>`;
  } else {
    out += rrect(W * 0.1, H * 0.08, W * 0.8, H * 0.5, H * 0.16, `fill="${body(defs, c)}"`);
  }
  if (k === 1) for (const x of [0.3, 0.5, 0.7]) for (const y of [0.24, 0.4]) out += `<circle cx="${f(W * x)}" cy="${f(H * y)}" r="${f(W * 0.014)}" fill="${dark}"/>`;
  // 坐垫
  out += rrect(W * 0.12, H * 0.5, W * 0.76, H * 0.3, H * 0.1, `fill="${body(defs, tone(c, 0.08))}"`);
  out += `<line x1="${f(W / 2)}" y1="${f(H * 0.53)}" x2="${f(W / 2)}" y2="${f(H * 0.78)}" stroke="${dark}" stroke-width="${f(W * 0.008)}" opacity="0.6"/>`;
  // 扶手
  for (const x of [0.02, 0.84]) out += rrect(W * x, H * 0.34, W * 0.14, H * 0.5, W * 0.07, `fill="${body(defs, tone(c, -0.06))}"`);
  out += gloss(W * 0.1, H * 0.08, W * 0.8, H * 0.5, H * 0.16);
  if (k === 0) out += rrect(W * 0.6, H * 0.36, W * 0.18, H * 0.18, W * 0.05, `fill="${body(defs, '#FFF1DC')}" transform="rotate(-8 ${f(W * 0.69)} ${f(H * 0.45)})"`);
  return out;
}

function plant(defs: Defs, W: number, H: number, k: number, ink: string): string {
  const potC = ['#E8835A', '#FFF1DC', '#F06292'][k];
  const cx = W / 2;
  let out = contact(defs, cx, H * 0.95, W * 0.36, H * 0.03, ink);
  out += `<path d="M${f(cx - W * 0.28)} ${f(H * 0.66)} L${f(cx + W * 0.28)} ${f(H * 0.66)} L${f(cx + W * 0.2)} ${f(H * 0.94)} L${f(cx - W * 0.2)} ${f(H * 0.94)} Z" fill="${body(defs, potC)}"/>`;
  out += rrect(cx - W * 0.32, H * 0.62, W * 0.64, H * 0.07, H * 0.03, `fill="${body(defs, tone(potC, 0.1))}"`);
  const leaf = lin(defs, [[0, '#8FE07A'], [1, '#3E9A3A']]);
  if (k === 0) {
    for (const [x, y, r] of [[0, 0.36, 0.34], [-0.2, 0.46, 0.24], [0.2, 0.46, 0.24]] as const) out += `<circle cx="${f(cx + W * x)}" cy="${f(H * y)}" r="${f(W * r)}" fill="${leaf}"/>`;
    out += `<circle cx="${f(cx - W * 0.1)}" cy="${f(H * 0.26)}" r="${f(W * 0.08)}" fill="#fff" opacity="0.35"/>`;
  } else if (k === 1) {
    for (const [a, l] of [[-18, 0.6], [-6, 0.66], [8, 0.62], [20, 0.52], [-28, 0.46]] as const)
      out += `<path d="M${f(cx)} ${f(H * 0.64)} q${f(-W * 0.12)} ${f(-H * l * 0.5)} 0 ${f(-H * l)} q${f(W * 0.12)} ${f(H * l * 0.5)} 0 ${f(H * l)} Z" fill="${leaf}" transform="rotate(${a} ${f(cx)} ${f(H * 0.64)})"/>`;
  } else {
    out += rrect(cx - W * 0.025, H * 0.3, W * 0.05, H * 0.34, W * 0.02, `fill="#8E5B45"`);
    for (const [x, y, r] of [[0, 0.22, 0.3], [-0.22, 0.3, 0.2], [0.22, 0.3, 0.2]] as const) out += `<circle cx="${f(cx + W * x)}" cy="${f(H * y)}" r="${f(W * r)}" fill="${leaf}"/>`;
    for (const [x, y] of [[-0.18, 0.18], [0.1, 0.12], [0.24, 0.28], [-0.05, 0.3], [-0.28, 0.34]] as const) out += `<circle cx="${f(cx + W * x)}" cy="${f(H * y)}" r="${f(W * 0.05)}" fill="#FFB3D1"/><circle cx="${f(cx + W * x)}" cy="${f(H * y)}" r="${f(W * 0.02)}" fill="#FFE45C"/>`;
  }
  return out;
}

function rug(defs: Defs, W: number, H: number, k: number): string {
  const c = ['#FFE3B8', '#BFE6FF', '#FFC6DA'][k];
  const edge = ['#E9B44C', '#4DA8F2', '#F06292'][k];
  let out = `<ellipse cx="${f(W / 2)}" cy="${f(H * 0.54)}" rx="${f(W * 0.48)}" ry="${f(H * 0.42)}" fill="${tone(edge, -0.2)}" opacity="0.6"/>`;
  out += `<ellipse cx="${f(W / 2)}" cy="${f(H * 0.5)}" rx="${f(W * 0.48)}" ry="${f(H * 0.42)}" fill="${edge}"/>`;
  out += `<ellipse cx="${f(W / 2)}" cy="${f(H * 0.5)}" rx="${f(W * 0.43)}" ry="${f(H * 0.35)}" fill="${lin(defs, [[0, tone(c, 0.15)], [1, tone(c, -0.08)]])}"/>`;
  if (k === 1) for (let i = 1; i <= 3; i++) out += `<ellipse cx="${f(W / 2)}" cy="${f(H * 0.5)}" rx="${f(W * 0.43 * (1 - i * 0.22))}" ry="${f(H * 0.35 * (1 - i * 0.22))}" fill="none" stroke="${edge}" stroke-width="${f(H * 0.04)}" opacity="0.7"/>`;
  if (k === 2)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      out += `<path d="M${f(W / 2)} ${f(H * 0.5)} L${f(W / 2 + Math.cos(a) * W * 0.43)} ${f(H * 0.5 + Math.sin(a) * H * 0.35)} A${f(W * 0.43)} ${f(H * 0.35)} 0 0 1 ${f(W / 2 + Math.cos(a + 0.39) * W * 0.43)} ${f(H * 0.5 + Math.sin(a + 0.39) * H * 0.35)} Z" fill="#fff" opacity="0.45"/>`;
    }
  if (k === 0) out += `<ellipse cx="${f(W / 2)}" cy="${f(H * 0.5)}" rx="${f(W * 0.36)}" ry="${f(H * 0.27)}" fill="none" stroke="${edge}" stroke-width="${f(H * 0.025)}" stroke-dasharray="${f(H * 0.06)} ${f(H * 0.05)}"/>`;
  return out;
}

function table(defs: Defs, W: number, H: number, k: number, ink: string): string {
  const wood = ['#C98A5B', '#FFF1DC', '#F48FB1'][k];
  const cx = W / 2;
  let out = contact(defs, cx, H * 0.94, W * 0.4, H * 0.05, ink);
  for (const x of [-0.3, 0.3]) out += rrect(cx + W * x - W * 0.03, H * 0.5, W * 0.06, H * 0.42, W * 0.02, `fill="${tone(wood, -0.25)}"`);
  out += `<ellipse cx="${f(cx)}" cy="${f(H * 0.52)}" rx="${f(W * 0.46)}" ry="${f(H * 0.13)}" fill="${tone(wood, -0.3)}"/>`;
  out += `<ellipse cx="${f(cx)}" cy="${f(H * 0.47)}" rx="${f(W * 0.46)}" ry="${f(H * 0.13)}" fill="${body(defs, wood)}"/>`;
  out += `<ellipse cx="${f(cx - W * 0.15)}" cy="${f(H * 0.43)}" rx="${f(W * 0.12)}" ry="${f(H * 0.03)}" fill="#fff" opacity="0.4"/>`;
  if (k === 0) {
    // 一杯热可可
    out += rrect(cx - W * 0.08, H * 0.26, W * 0.16, H * 0.18, W * 0.03, `fill="${body(defs, '#FFF6EA')}"`);
    out += `<path d="M${f(cx + W * 0.08)} ${f(H * 0.3)} q${f(W * 0.06)} ${f(H * 0.04)} 0 ${f(H * 0.09)}" stroke="#FFF6EA" stroke-width="${f(W * 0.025)}" fill="none"/>`;
    out += `<path d="M${f(cx - W * 0.03)} ${f(H * 0.22)} q${f(W * 0.02)} ${f(-H * 0.06)} 0 ${f(-H * 0.12)}" stroke="#fff" stroke-width="${f(W * 0.015)}" fill="none" opacity="0.7"/>`;
  } else if (k === 1) {
    // 一个蛋糕
    out += rrect(cx - W * 0.18, H * 0.22, W * 0.36, H * 0.2, H * 0.05, `fill="${body(defs, '#F48FB1')}"`);
    out += rrect(cx - W * 0.18, H * 0.2, W * 0.36, H * 0.07, H * 0.04, `fill="#FFF6EA"`);
    for (const x of [-0.1, 0, 0.1]) out += `<circle cx="${f(cx + W * x)}" cy="${f(H * 0.18)}" r="${f(W * 0.028)}" fill="#E8344E"/>`;
  } else {
    // 三层甜点架
    for (const [y, r] of [[0.4, 0.3], [0.27, 0.22], [0.14, 0.14]] as const) {
      out += `<ellipse cx="${f(cx)}" cy="${f(H * y)}" rx="${f(W * r)}" ry="${f(H * 0.04)}" fill="#FFF6EA"/>`;
      for (let i = -1; i <= 1; i++) out += `<circle cx="${f(cx + i * W * r * 0.55)}" cy="${f(H * y - H * 0.04)}" r="${f(W * 0.04)}" fill="${['#FFD54A', '#8FD1B0', '#F0508A'][(i + 1) % 3]}"/>`;
    }
    out += rrect(cx - W * 0.01, H * 0.1, W * 0.02, H * 0.32, W * 0.01, `fill="#E9B44C"`);
  }
  return out;
}

function giftBox(defs: Defs, W: number, H: number, k: number): string {
  const c = ['#F0508A', '#4DA8F2', '#7CC84A'][k];
  const s = Math.min(W, H) * 0.8;
  const x = (W - s) / 2;
  const y = (H - s) / 2;
  return rrect(x, y + s * 0.25, s, s * 0.75, s * 0.08, `fill="${body(defs, c)}"`) + rrect(x - s * 0.04, y + s * 0.12, s * 1.08, s * 0.2, s * 0.06, `fill="${body(defs, tone(c, 0.1))}"`) + rrect(x + s * 0.43, y + s * 0.12, s * 0.14, s * 0.88, 2, `fill="#FFE45C"`);
}

function item(slot: DecorSlot, styleId: string, ink: string): { svg: string; w: number; h: number } {
  const W = slot.w * SCALE;
  const H = slot.h * SCALE;
  const defs: Defs = [];
  const k = STYLE(styleId);
  const kind = slot.id.replace(/[_\d]+$/, '');
  const b =
    kind === 'painting'
      ? painting(defs, W, H, k, ink)
      : kind === 'lamp'
        ? lamp(defs, W, H, k, ink)
        : kind === 'sofa'
          ? sofa(defs, W, H, k, ink)
          : kind === 'plant'
            ? plant(defs, W, H, k, ink)
            : kind === 'rug'
              ? rug(defs, W, H, k)
              : kind === 'table'
                ? table(defs, W, H, k, ink)
                : giftBox(defs, W, H, k);
  return { svg: svgDoc(W, H, b, defs.join('')), w: W, h: H };
}

/** 空房间：上面墙纸（竖条纹 + 腰线），下面木地板（透视的地板缝），墙角一道软影子，窗户透光 */
function room(t: Theme, sp: DecorSpace): { svg: string; w: number; h: number } {
  const W = Math.round(sp.w * BG_SCALE);
  const H = Math.round(sp.h * BG_SCALE);
  const defs: Defs = [];
  const wallH = H * 0.6;
  const wall = t.palette.bgTop;
  const r = W * 0.06;
  const clip = nextId('rc');
  defs.push(`<clipPath id="${clip}">${rrect(0, 0, W, H, r, '')}</clipPath>`);
  let b = `<g clip-path="url(#${clip})">`;
  b += `<rect x="0" y="0" width="${W}" height="${f(wallH)}" fill="${lin(defs, [[0, tone(wall, 0.25)], [1, tone(wall, -0.02)]])}"/>`;
  for (let x = 0; x < W; x += W / 14) b += `<rect x="${f(x)}" y="0" width="${f(W / 28)}" height="${f(wallH)}" fill="#fff" opacity="0.22"/>`;
  // 窗
  const wx = W * 0.62;
  const wy = H * 0.08;
  const ww = W * 0.26;
  const wh = H * 0.22;
  b += rrect(wx - 8, wy - 8, ww + 16, wh + 16, 18, `fill="#FFF6EA"`);
  b += rrect(wx, wy, ww, wh, 12, `fill="${lin(defs, [[0, '#BFE6FF'], [1, '#E8F7FF']])}"`);
  b += `<rect x="${f(wx + ww / 2 - 4)}" y="${f(wy)}" width="8" height="${f(wh)}" fill="#FFF6EA"/><rect x="${f(wx)}" y="${f(wy + wh / 2 - 4)}" width="${f(ww)}" height="8" fill="#FFF6EA"/>`;
  b += `<path d="M${f(wx)} ${f(wy + wh)} L${f(wx - ww * 0.6)} ${f(H)} L${f(wx + ww * 0.9)} ${f(H)} L${f(wx + ww)} ${f(wy + wh)} Z" fill="#FFFBE6" opacity="0.18"/>`;
  // 腰线
  b += `<rect x="0" y="${f(wallH - H * 0.09)}" width="${W}" height="${f(H * 0.09)}" fill="${tone(wall, -0.12)}"/>`;
  b += `<rect x="0" y="${f(wallH - H * 0.095)}" width="${W}" height="${f(H * 0.012)}" fill="#FFF6EA"/>`;
  // 地板：木色、透视缝
  const floor = '#E8B98A';
  b += `<rect x="0" y="${f(wallH)}" width="${W}" height="${f(H - wallH)}" fill="${lin(defs, [[0, tone(floor, -0.08)], [1, tone(floor, 0.12)]])}"/>`;
  for (let i = -6; i <= 6; i++) b += `<line x1="${f(W / 2 + i * W * 0.05)}" y1="${f(wallH)}" x2="${f(W / 2 + i * W * 0.16)}" y2="${f(H)}" stroke="${tone(floor, -0.22)}" stroke-width="3" opacity="0.5"/>`;
  for (const y of [0.68, 0.78, 0.9]) b += `<line x1="0" y1="${f(H * y)}" x2="${W}" y2="${f(H * y)}" stroke="${tone(floor, -0.18)}" stroke-width="2" opacity="0.35"/>`;
  // 墙角的影子
  const sh = nextId('rs');
  defs.push(blurFilter(sh, H * 0.012));
  b += `<rect x="0" y="${f(wallH - 4)}" width="${W}" height="${f(H * 0.03)}" fill="${t.palette.shadow}" opacity="0.28" filter="url(#${sh})"/>`;
  b += `</g>`;
  b += rrect(3, 3, W - 6, H - 6, r, `fill="none" stroke="${t.palette.panelEdge}" stroke-width="6"`);
  return { svg: svgDoc(W, H, b, defs.join('')), w: W, h: H };
}

export function decorPieces(t: Theme, cfg: DecorConfig): Piece[] {
  const out: Piece[] = [];
  const ink = t.palette.shadow;
  for (const sp of cfg.spaces) {
    const dir = `decor/${sp.id}`;
    const bg = room(t, sp);
    out.push({ dir, name: sp.bg ? sp.bg.split('/').pop() ?? `${sp.id}_bg` : `${sp.id}_bg`, w: bg.w, h: bg.h, kind: 'image', svg: bg.svg });
    for (const sl of sp.slots)
      for (const st of sl.styles) {
        if (st.img) continue;
        const it = item(sl, st.id, ink);
        out.push({ dir, name: st.id, w: it.w, h: it.h, kind: 'image', svg: it.svg });
      }
  }
  return out;
}
