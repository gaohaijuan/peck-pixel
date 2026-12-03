// 程序画界面部件的“材质”（docs/theme.md、docs/polish.md 第 1 节）：一个光源从左上来，每个部件从下往上五层——
//   1 软影子（模糊、往右下错开，颜色取主题的 shadow，不用纯黑）
//   2 侧面/厚度（只在下沿露出，比顶面暗、偏冷，越往下越暗）
//   3 顶面（竖向渐变：上亮下暗，亮的偏暖）
//   4 倒角（内描边：左上白、右下黑，对角线渐变）
//   5 高光（顶部光泽带 + 左上柔光 + 一个小亮点）
// 只生成 SVG 字符串（纯函数，可测）；tools/art/skin.ts 用 resvg 渲染成 PNG。
import { materialBias, shade, tone, type Theme } from '../../../assets/scripts/core/theme';

let uid = 0;
/** 每张图里的 id 要唯一（同一张 SVG 里多个部件） */
export function nextId(p: string): string {
  uid += 1;
  return `${p}${uid}`;
}
export function resetIds(): void {
  uid = 0;
}

export function svgDoc(w: number, h: number, body: string, defs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
}

export const f = (n: number): string => (Math.round(n * 100) / 100).toString();

export function rrect(x: number, y: number, w: number, h: number, r: number, attrs: string): string {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(k)}" ry="${f(k)}" ${attrs}/>`;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 圆角 */
  r: number;
}

export interface MaterialOpts {
  /** 顶面颜色 */
  face: string;
  /** 侧面颜色（不给 = 顶面往冷暗走 36%） */
  side?: string;
  /** 厚度（像素）；0 = 平的（凹槽、胶囊） */
  thick: number;
  /** 画不画软影子、影子模糊/偏移（像素）、不透明度 */
  shadow?: { blur: number; dx: number; dy: number; alpha: number; color: string } | null;
  /** 倒角宽（像素） */
  bevel: number;
  /** 渐变：顶部提亮、底部压暗 */
  gradTop: number;
  gradBottom: number;
  /** 高光强度（0 = 不要）；gloss 顶部光泽带 */
  soft: number;
  dot: number;
  gloss: number;
  /** 顶面内圈亮边（果冻感，像素宽；0 = 不要） */
  rim?: number;
  /** 顶面整体不透明度（半透明的胶囊、格子） */
  opacity?: number;
}

/** 软影子的滤镜定义：stdDeviation = blur / 2（模糊半径大约是 2σ） */
export function blurFilter(id: string, blur: number): string {
  return `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f(Math.max(0.01, blur / 2))}"/></filter>`;
}

/** 一块立体部件：返回 [defs, body]。b 是整个部件（含厚度）占的区域，影子画在它外面 */
export function material(b: Box, o: MaterialOpts): [string, string] {
  const bias = materialBias(o.face);
  let defs = '';
  let body = '';
  const faceH = b.h - o.thick;
  const op = o.opacity ?? 1;
  // 1 软影子
  if (o.shadow && o.shadow.alpha > 0) {
    const id = nextId('sh');
    defs += blurFilter(id, o.shadow.blur);
    body += rrect(b.x + o.shadow.dx, b.y + o.shadow.dy, b.w, b.h, b.r, `fill="${o.shadow.color}" opacity="${f(o.shadow.alpha)}" filter="url(#${id})"`);
  }
  // 2 侧面（厚度）
  if (o.thick > 0) {
    const side = o.side ?? tone(o.face, -0.36);
    const gid = nextId('sd');
    defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(side, 0.08)}"/><stop offset="1" stop-color="${tone(side, -0.25)}"/></linearGradient>`;
    body += rrect(b.x, b.y + o.thick, b.w, faceH, b.r, `fill="url(#${gid})" opacity="${f(op)}"`);
  }
  // 3 顶面
  body += face(b, faceH, o, bias, (d) => (defs += d));
  return [defs, body];
}

/** 只画顶面那一层（按钮的顶面单独一张图，按下时整块往下沉） */
export function face(b: Box, faceH: number, o: MaterialOpts, bias = materialBias(o.face), addDefs: (d: string) => void = () => undefined): string {
  let body = '';
  const op = o.opacity ?? 1;
  const gid = nextId('fc');
  addDefs(
    `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone(o.face, o.gradTop)}"/><stop offset="0.55" stop-color="${o.face}"/><stop offset="1" stop-color="${tone(o.face, -o.gradBottom * bias.edge)}"/></linearGradient>`,
  );
  body += rrect(b.x, b.y, b.w, faceH, b.r, `fill="url(#${gid})" opacity="${f(op)}"`);
  const clip = nextId('cl');
  addDefs(`<clipPath id="${clip}">${rrect(b.x, b.y, b.w, faceH, b.r, '')}</clipPath>`);
  let inner = '';
  // 5a 顶部光泽带：一块从白到透明的椭圆，被顶面裁剪
  if (o.gloss > 0) {
    const gl = nextId('gl');
    addDefs(`<linearGradient id="${gl}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${f(o.gloss * bias.highlight)}"/><stop offset="1" stop-color="#fff" stop-opacity="0.02"/></linearGradient>`);
    inner += `<ellipse cx="${f(b.x + b.w / 2)}" cy="${f(b.y - faceH * 0.12)}" rx="${f(b.w * 0.62)}" ry="${f(faceH * 0.55)}" fill="url(#${gl})"/>`;
  }
  // 4 倒角：内描边（描 2 倍宽、裁掉外面一半），左上白、右下黑
  if (o.bevel > 0) {
    const bv = nextId('bv');
    const white = Math.min(0.95, 0.5 * bias.highlight);
    const black = Math.min(0.5, 0.22 * bias.edge);
    addDefs(
      `<linearGradient id="${bv}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${f(white)}"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${f(black)}"/></linearGradient>`,
    );
    inner += rrect(b.x, b.y, b.w, faceH, b.r, `fill="none" stroke="url(#${bv})" stroke-width="${f(o.bevel * 2)}"`);
  }
  // 内圈亮边（果冻）
  if (o.rim && o.rim > 0) {
    const k = o.rim;
    inner += rrect(b.x + k * 1.5, b.y + k * 1.5, b.w - k * 3, faceH - k * 3, Math.max(0, b.r - k * 1.5), `fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="${f(k)}"`);
  }
  // 5b 左上柔光 + 小亮点
  if (o.soft > 0) {
    const s = Math.min(b.w, faceH);
    inner += `<ellipse cx="${f(b.x + Math.min(b.w * 0.3, s * 0.5))}" cy="${f(b.y + faceH * 0.3)}" rx="${f(s * 0.24)}" ry="${f(s * 0.13)}" transform="rotate(-20 ${f(b.x + Math.min(b.w * 0.3, s * 0.5))} ${f(b.y + faceH * 0.3)})" fill="#fff" fill-opacity="${f(Math.min(0.9, o.soft * bias.highlight))}"/>`;
  }
  if (o.dot > 0) {
    const s = Math.min(b.w, faceH);
    inner += `<circle cx="${f(b.x + Math.min(b.w * 0.22, s * 0.36))}" cy="${f(b.y + faceH * 0.24)}" r="${f(Math.max(1, s * 0.055))}" fill="#fff" fill-opacity="${f(Math.min(1, o.dot * bias.highlight))}"/>`;
  }
  body += `<g clip-path="url(#${clip})">${inner}</g>`;
  return body;
}

/** 凹进去的槽（设置行、进度条槽、暂存格）：平的、比底色暗一点、上沿一道内阴影、下沿一道亮边 */
export function sunken(b: Box, fill: string, opacity = 1, edge = 0.18): [string, string] {
  let defs = '';
  const clip = nextId('sk');
  defs += `<clipPath id="${clip}">${rrect(b.x, b.y, b.w, b.h, b.r, '')}</clipPath>`;
  const blur = nextId('skb');
  const k = Math.max(2, b.h * 0.08);
  defs += blurFilter(blur, k * 1.4);
  let body = rrect(b.x, b.y, b.w, b.h, b.r, `fill="${fill}" fill-opacity="${f(opacity)}"`);
  // 内阴影：一个比槽大的框的影子从上面落进来
  body += `<g clip-path="url(#${clip})">${rrect(b.x - k * 3, b.y - b.h - k * 3 + k * 1.6, b.w + k * 6, b.h + k * 3, b.r, `fill="#000" fill-opacity="${f(edge)}" filter="url(#${blur})"`)}</g>`;
  // 下沿亮边
  body += `<g clip-path="url(#${clip})">${rrect(b.x, b.y + k * 0.35, b.w, b.h, b.r, `fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="${f(Math.max(1.5, k * 0.5))}"`)}</g>`;
  return [defs, body];
}

/** 按主题的形状参数算一个部件的材质参数：h 是部件高（像素） */
export function themed(t: Theme, faceColor: string, h: number, o: Partial<MaterialOpts> = {}): MaterialOpts {
  const s = t.shape;
  return {
    face: faceColor,
    thick: Math.round(h * s.thick),
    shadow: { blur: h * s.shadow.blur, dx: h * s.shadow.dx, dy: h * s.shadow.dy, alpha: s.shadow.alpha, color: t.palette.shadow },
    bevel: Math.max(1.5, h * s.bevel),
    gradTop: s.gradient.top,
    gradBottom: s.gradient.bottom,
    soft: s.highlight.soft,
    dot: s.highlight.dot,
    gloss: s.highlight.gloss,
    rim: 0,
    ...o,
  };
}

/** 影子要留多大的边（像素）：左、上、右、下 */
export function shadowMargins(m: MaterialOpts): { l: number; t: number; r: number; b: number } {
  if (!m.shadow || m.shadow.alpha <= 0) return { l: 0, t: 0, r: 0, b: 0 };
  const g = Math.ceil(m.shadow.blur * 1.15);
  return { l: Math.max(0, Math.ceil(g - m.shadow.dx)), t: Math.max(0, Math.ceil(g - m.shadow.dy)), r: Math.ceil(g + m.shadow.dx), b: Math.ceil(g + m.shadow.dy) };
}
