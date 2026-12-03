// 排序玩法（game/sort）的占位图（ui/game/s_*）：出 Codex 图之前程序画，键名和比例照果园的位图（game/sort/draw.ts、props.ts 的常数），
// 换图时照键名、照尺寸放 PNG 即可，代码不用动。颜色：元素按 config/game/sort/tuning.json 的 flowers.kinds[].petal，花廊、页签按主题表。
//   s_item_<n>      第 n 种元素（256²，元素占 94%）：糖块 + 每色一种形状记号（色盲也分得清）
//   s_item_hidden   问号块（灰色盒子，正面在右下：代码在 (0.097, −0.09)×直径 写「?」）
//   s_item_coin     金币（存钱罐关）
//   s_cup_<n> / s_cup_park / s_cup_coin   篮子（200×162，POT_ASPECT）：代码在肚子上画白圆 + 小元素
//   s_full_<n> / s_full_coin              装满的篮子（256²：盆沿宽 159、盆底在 0.975 高处，上面堆三个）
//   s_rail          横杆（九宫格，上 47% 是看得见的上表面）
//   s_rope / s_rope_end                   白色绳子（竖向平铺，代码按盆色染）和绳尾的结
//   s_vine / s_plaque                     锁：叶丛（192×306）和木牌（192×197）
//   s_shelf / s_tab                       收成花廊的底板（九宫格）和上方的页签（600×179）
import type { Theme } from '../../../assets/scripts/core/theme';
import { shade, tone } from '../../../assets/scripts/core/theme';
import { blurFilter, f, nextId, rrect, svgDoc } from './material';
import type { Piece } from './pieces';

/** 每种颜色的形状记号（中心在原点，半径约 1） */
const MARKS = [
  'M0 -1 A1 1 0 1 1 0 1 A1 1 0 1 1 0 -1 Z',
  'M0 -1.1 L1.05 0 L0 1.1 L-1.05 0 Z',
  'M0 -1.15 L0.33 -0.36 L1.1 -0.36 L0.48 0.12 L0.7 0.95 L0 0.45 L-0.7 0.95 L-0.48 0.12 L-1.1 -0.36 L-0.33 -0.36 Z',
  'M0 -1.05 L1.05 0.85 L-1.05 0.85 Z',
  'M-0.85 -0.85 H0.85 V0.85 H-0.85 Z',
  'M0 1 C-1.4 0 -1 -1.1 0 -0.45 C1 -1.1 1.4 0 0 1 Z',
  'M0 -1 L0.87 -0.5 L0.87 0.5 L0 1 L-0.87 0.5 L-0.87 -0.5 Z',
  'M0 -1.1 C0.7 -0.2 0.85 0.25 0.85 0.45 A0.85 0.85 0 0 1 -0.85 0.45 C-0.85 0.25 -0.7 -0.2 0 -1.1 Z',
  'M-0.3 -1 H0.3 V-0.3 H1 V0.3 H0.3 V1 H-0.3 V0.3 H-1 V-0.3 H-0.3 Z',
  'M0 -1 A0.5 0.5 0 0 1 0.5 -0.5 A0.5 0.5 0 0 1 1 0 A0.5 0.5 0 0 1 0.5 0.5 A0.5 0.5 0 0 1 0 1 A0.5 0.5 0 0 1 -0.5 0.5 A0.5 0.5 0 0 1 -1 0 A0.5 0.5 0 0 1 -0.5 -0.5 A0.5 0.5 0 0 1 0 -1 Z',
];

function lin(id: string, stops: [number, string][], vertical = true): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
}

/** 一颗糖块：圆角方的果冻块，竖向渐变 + 下缘厚边 + 顶部光泽带 + 左上亮点 + 形状记号 */
function candy(cx: number, cy: number, s: number, color: string, mark: string | null, outline: string): [string, string] {
  const g = nextId('cg');
  const sh = nextId('cs');
  const r = s * 0.3;
  const x = cx - s / 2;
  const y = cy - s / 2;
  const thick = s * 0.09;
  let defs = lin(g, [
    [0, shade(color, 0.28)],
    [0.55, color],
    [1, tone(color, -0.18)],
  ]);
  defs += blurFilter(sh, s * 0.08);
  let body = '';
  body += rrect(x + s * 0.03, y + s * 0.08, s, s, r, `fill="${outline}" opacity="0.28" filter="url(#${sh})"`);
  body += rrect(x, y, s, s, r, `fill="${tone(color, -0.38)}"`);
  body += rrect(x, y, s, s - thick, r, `fill="url(#${g})"`);
  body += rrect(x + 2, y + 2, s - 4, s - thick - 4, r - 2, `fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="${f(s * 0.025)}"`);
  body += rrect(x + s * 0.14, y + s * 0.06, s * 0.72, s * 0.2, s * 0.1, 'fill="#fff" opacity="0.38"');
  body += `<circle cx="${f(x + s * 0.22)}" cy="${f(y + s * 0.2)}" r="${f(s * 0.05)}" fill="#fff" opacity="0.9"/>`;
  if (mark) {
    const k = s * 0.22;
    const my = cy - thick / 2 + s * 0.03;
    body += `<path d="${mark}" transform="translate(${f(cx)} ${f(my + 3)}) scale(${f(k)})" fill="${tone(color, -0.45)}" opacity="0.45"/>`;
    body += `<path d="${mark}" transform="translate(${f(cx)} ${f(my)}) scale(${f(k)})" fill="#fff" opacity="0.85"/>`;
  }
  return [defs, body];
}

/** 篮子（宽 w 高 w×0.81，左上角 x,y）：上宽下窄的圆角桶，桶沿一圈亮边，桶身一条深色腰带 */
function cup(x: number, y: number, w: number, color: string, outline: string): [string, string] {
  const h = w * 0.81;
  const g = nextId('pg');
  const defs = lin(g, [
    [0, shade(color, 0.22)],
    [1, tone(color, -0.22)],
  ]);
  const rimH = h * 0.2;
  const top = y + rimH * 0.5;
  const inset = w * 0.1;
  const body = `<path d="M${f(x + w * 0.04)} ${f(top)} L${f(x + w * 0.96)} ${f(top)} L${f(x + w - inset)} ${f(y + h - h * 0.08)} Q${f(x + w - inset)} ${f(y + h)} ${f(x + w - inset - h * 0.08)} ${f(y + h)} L${f(x + inset + h * 0.08)} ${f(y + h)} Q${f(x + inset)} ${f(y + h)} ${f(x + inset)} ${f(y + h - h * 0.08)} Z" fill="url(#${g})" stroke="${outline}" stroke-opacity="0.55" stroke-width="${f(w * 0.025)}" stroke-linejoin="round"/>`
    + `<path d="M${f(x + w * 0.12)} ${f(y + h * 0.62)} L${f(x + w * 0.88)} ${f(y + h * 0.62)}" stroke="${tone(color, -0.3)}" stroke-width="${f(h * 0.07)}" stroke-linecap="round" opacity="0.6"/>`
    + rrect(x, y, w, rimH, rimH / 2, `fill="${shade(color, 0.12)}" stroke="${outline}" stroke-opacity="0.55" stroke-width="${f(w * 0.025)}"`)
    + rrect(x + w * 0.06, y + rimH * 0.18, w * 0.6, rimH * 0.32, rimH * 0.16, 'fill="#fff" opacity="0.5"');
  return [defs, body];
}

export function sortPieces(t: Theme, kinds: string[]): Piece[] {
  const out: Piece[] = [];
  const P = t.palette;
  const ol = P.outline;
  // ---- 元素
  const S = 256;
  const s = S * 0.94 * 0.86;
  kinds.forEach((c, i) => {
    const [d, b] = candy(S / 2, S / 2, s, c, MARKS[i % MARKS.length], P.shadow);
    out.push({ dir: 'game', name: `s_item_${i}`, w: S, h: S, kind: 'image', svg: svgDoc(S, S, b, d) });
  });
  {
    // 问号块：灰色纸盒，正面偏右下（代码把「?」写在正面中间）
    const [d, b] = candy(S / 2 + S * 0.03, S / 2 + S * 0.03, s * 0.94, '#A9B4C4', null, P.shadow);
    out.push({ dir: 'game', name: 's_item_hidden', w: S, h: S, kind: 'image', svg: svgDoc(S, S, b, d) });
  }
  {
    const g = nextId('gc');
    const r = s * 0.5;
    const d = `<radialGradient id="${g}" cx="0.38" cy="0.32"><stop offset="0" stop-color="#FFF3A6"/><stop offset="0.55" stop-color="${P.gold}"/><stop offset="1" stop-color="${tone(P.gold, -0.3)}"/></radialGradient>`;
    const b = `<circle cx="128" cy="134" r="${f(r)}" fill="${tone(P.gold, -0.45)}"/><circle cx="128" cy="126" r="${f(r)}" fill="url(#${g})"/><circle cx="128" cy="126" r="${f(r * 0.72)}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="8"/><path d="${MARKS[2]}" transform="translate(128 128) scale(${f(r * 0.45)})" fill="#fff" opacity="0.85"/>`;
    out.push({ dir: 'game', name: 's_item_coin', w: S, h: S, kind: 'image', svg: svgDoc(S, S, b, d) });
  }
  // ---- 篮子（200×162）
  const cupOf = (name: string, color: string): void => {
    const [d, b] = cup(4, 4, 192, color, ol);
    out.push({ dir: 'game', name, w: 200, h: 162, kind: 'image', svg: svgDoc(200, 162, b, d) });
  };
  kinds.forEach((c, i) => cupOf(`s_cup_${i}`, c));
  cupOf('s_cup_park', '#F4EFE6');
  cupOf('s_cup_coin', P.gold);
  // ---- 装满的篮子（256²：盆沿宽 159，盆底在 0.975 高处）
  const fullOf = (name: string, color: string, item: [string, string] | null, itemColor: string, mark: string | null): void => {
    const w = 159;
    const h = w * 0.81;
    const x = (S - w) / 2;
    const y = S * 0.975 - h;
    const [cd, cb] = cup(x, y, w, color, ol);
    let defs = cd;
    let body = '';
    const k = w * 0.5;
    const spots: [number, number][] = [
      [-0.52, 0.22],
      [0.52, 0.22],
      [0, 0.62],
    ];
    for (const [dx, dy] of spots) {
      const [d2, b2] = item ?? candy(S / 2 + dx * k, y - dy * k + k * 0.15, k, itemColor, mark, P.shadow);
      defs += d2;
      body += b2;
    }
    out.push({ dir: 'game', name, w: S, h: S, kind: 'image', svg: svgDoc(S, S, body + cb, defs) });
  };
  kinds.forEach((c, i) => fullOf(`s_full_${i}`, c, null, c, MARKS[i % MARKS.length]));
  fullOf('s_full_coin', P.gold, null, P.gold, MARKS[2]);
  // ---- 横杆（九宫格 240×64：上 47% 上表面、下面前沿厚边）
  {
    const g = nextId('rg');
    const W = 240;
    const H = 64;
    const top = shade(P.panelEdge, 0.2);
    const d = lin(g, [
      [0, shade(top, 0.25)],
      [0.47, top],
      [0.5, tone(P.panelEdge, -0.12)],
      [1, tone(P.panelEdge, -0.35)],
    ]);
    const b = rrect(2, 2, W - 4, H - 4, (H - 4) / 2, `fill="url(#${g})" stroke="${ol}" stroke-opacity="0.45" stroke-width="3"`) + rrect(16, 7, W - 60, 8, 4, 'fill="#fff" opacity="0.5"');
    out.push({ dir: 'game', name: 's_rail', w: W, h: H, kind: 'nine', slice: [24, 24, 34, 34], svg: svgDoc(W, H, b, d) });
  }
  // ---- 绳子（48×96 竖向无缝平铺，白色扭股，代码按盆色染）和绳尾的结
  {
    const W = 48;
    const H = 96;
    let b = rrect(14, -2, 20, H + 4, 10, 'fill="#FFFFFF"');
    for (let yy = -24; yy < H + 24; yy += 24) b += `<path d="M14 ${yy + 18} L34 ${yy}" stroke="#C9C9C9" stroke-width="5" stroke-linecap="round"/>`;
    b += `<rect x="14" y="0" width="4" height="${H}" fill="#000" opacity="0.08"/><rect x="28" y="0" width="3" height="${H}" fill="#fff" opacity="0.6"/>`;
    out.push({ dir: 'game', name: 's_rope', w: W, h: H, kind: 'image', svg: svgDoc(W, H, b) });
    const e = `<rect x="22" y="0" width="20" height="26" rx="8" fill="#fff"/><circle cx="32" cy="34" r="17" fill="#fff" stroke="#C9C9C9" stroke-width="4"/>`
      + [18, 26, 32, 38, 46].map((x2) => `<path d="M32 44 Q${x2} 70 ${x2} 92" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none"/>`).join('');
    out.push({ dir: 'game', name: 's_rope_end', w: 64, h: 96, kind: 'image', svg: svgDoc(64, 96, e) });
  }
  // ---- 锁：叶丛 192×306、木牌 192×197
  {
    const leaf = (cx: number, cy: number, r: number, rot: number, c: string): string =>
      `<path d="M0 -1 C0.7 -0.6 0.7 0.6 0 1 C-0.7 0.6 -0.7 -0.6 0 -1 Z" transform="translate(${f(cx)} ${f(cy)}) rotate(${rot}) scale(${f(r)})" fill="${c}" stroke="${tone(c, -0.35)}" stroke-width="${f(0.06)}"/>`;
    const greens = ['#6FBF3B', '#86D44A', '#5AA830'];
    let b = '';
    const spots = [
      [96, 60, 70, -20], [50, 110, 62, -60], [142, 112, 62, 50], [96, 160, 72, 10], [52, 210, 60, -40], [140, 212, 60, 40], [96, 254, 62, -10],
    ];
    spots.forEach(([x2, y2, r, a], i) => (b += leaf(x2, y2, r, a, greens[i % 3])));
    out.push({ dir: 'game', name: 's_vine', w: 192, h: 306, kind: 'image', svg: svgDoc(192, 306, b) });
    const g = nextId('pq');
    const d = lin(g, [
      [0, '#E2A762'],
      [1, '#B9773A'],
    ]);
    const p = `<path d="M70 18 L96 4 L122 18" stroke="#7A4A1E" stroke-width="6" fill="none" stroke-linecap="round"/>` + rrect(12, 22, 168, 160, 34, `fill="#7A4A1E"`) + rrect(12, 16, 168, 156, 34, `fill="url(#${g})" stroke="#7A4A1E" stroke-width="6"`) + rrect(30, 28, 110, 16, 8, 'fill="#fff" opacity="0.35"');
    out.push({ dir: 'game', name: 's_plaque', w: 192, h: 197, kind: 'image', svg: svgDoc(192, 197, p, d) });
  }
  // ---- 收成花廊：底板（奶油面 + 主题强调色的粗框，九宫格）和页签
  {
    const W = 240;
    const H = 160;
    const fr = t.buttons.red;
    const b = rrect(4, 10, W - 8, H - 14, 46, `fill="${tone(fr, -0.3)}"`) + rrect(4, 4, W - 8, H - 14, 46, `fill="${fr}"`) + rrect(18, 16, W - 36, H - 38, 32, `fill="${P.panel}"`) + rrect(18, 16, W - 36, 14, 7, 'fill="#fff" opacity="0.5"') + rrect(10, 8, 90, 8, 4, 'fill="#fff" opacity="0.45"');
    out.push({ dir: 'game', name: 's_shelf', w: W, h: H, kind: 'nine', slice: [56, 56, 60, 60], svg: svgDoc(W, H, b) });
    const g = nextId('tb');
    const d = lin(g, [
      [0, shade(fr, 0.2)],
      [1, tone(fr, -0.15)],
    ]);
    const tab = rrect(40, 14, 520, 165, 60, `fill="${tone(fr, -0.35)}"`) + rrect(40, 4, 520, 160, 60, `fill="url(#${g})"`) + rrect(70, 16, 300, 26, 13, 'fill="#fff" opacity="0.4"') + rrect(66, 34, 468, 104, 40, `fill="${P.panel}" opacity="0.92"`);
    out.push({ dir: 'game', name: 's_tab', w: 600, h: 179, kind: 'image', svg: svgDoc(600, 179, tab, d) });
  }
  return out;
}
