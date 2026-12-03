// 蚂蚁搬糖（game/antsort）的场地图（ui/game/a_*）：全部程序画（界面部件不找 Codex，CLAUDE.md 分工）。
// 风格照 0.2.x 定下的：像素格是一颗颗凸起的方糖（左上光、右下暗边），外轮廓纯黑；上漆彩绘木头的画框和盒子（legacy/docs/art/style.md）。
//   a_cube_<k>    第 k 种方糖（主题表 pieces[k]，64²）
//   a_ant         蚂蚁（俯视、头朝上，96²），a_hat 帽子（白色，代码按颜色染），a_crumb 背着的小方糖（白色，染色）
//   a_box_<k>     颜色盒（128×112，盒面中间留一块浅色牌子写数字），a_box_hidden 问号盒
//   a_nest        窝（112²，土坑），a_nest_lock 锁着的窝（看广告解锁）
//   a_frame       画框（九宫格：上漆木框 + 奶油色底，蚂蚁在底上走）
//   a_gate        门洞（144×112，画框正下方，蚂蚁从这里回家）
import type { Theme } from '../../../assets/scripts/core/theme';
import { shade, tone } from '../../../assets/scripts/core/theme';
import { blurFilter, f, nextId, rrect, svgDoc } from './material';
import type { Piece } from './pieces';

const WOOD = '#B9733A';
const WOOD_DARK = '#7A4520';
const WOOD_LIGHT = '#E3A764';
/** 画框里的底色（蚂蚁走的地方）：和每种方糖色 RGB 距离 ≥ 60，搬空以后奶白、黄的糖也分得清（tests/antsort.test.ts 查） */
export const BED = '#C9A57A';
const ANT = '#4A2614';

function lin(id: string, stops: [number, string][], x2 = 0, y2 = 1): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
}

/** 一颗方糖：圆角方块，右下厚边，顶面左上亮右下暗，左上一道高光 + 小亮点。纯黑的糖只留很淡的光，看着还是纯黑 */
function cube(c: string, S: number): string {
  const black = c.toLowerCase() === '#000000';
  const g = nextId('cb');
  const pad = S * 0.04;
  const w = S - pad * 2;
  const r = S * 0.18;
  const thick = S * 0.1;
  const top = black ? '#2A2A2A' : shade(c, 0.32);
  const bottom = black ? '#000000' : tone(c, -0.12);
  const edge = black ? '#000000' : tone(c, -0.4);
  let defs = lin(g, [
    [0, top],
    [0.5, black ? '#0C0C0C' : c],
    [1, bottom],
  ], 1, 1);
  let body = rrect(pad, pad, w, w, r, `fill="${edge}"`);
  body += rrect(pad, pad, w - thick * 0.5, w - thick, r * 0.9, `fill="url(#${g})"`);
  body += rrect(pad + S * 0.12, pad + S * 0.08, w * 0.5, S * 0.1, S * 0.05, `fill="#fff" opacity="${black ? 0.14 : 0.5}"`);
  body += `<circle cx="${f(pad + S * 0.16)}" cy="${f(pad + S * 0.3)}" r="${f(S * 0.05)}" fill="#fff" opacity="${black ? 0.12 : 0.65}"/>`;
  defs += '';
  return svgDoc(S, S, body, defs);
}

/** 蚂蚁：俯视，头朝上（y 负方向），六条腿，三节身子 */
function ant(S: number): string {
  const cx = S / 2;
  const legs = [
    [-0.12, -0.05, -0.36, -0.22],
    [-0.12, 0.04, -0.4, 0.04],
    [-0.12, 0.12, -0.34, 0.32],
  ];
  let body = '';
  for (const [x1, y1, x2, y2] of legs) {
    for (const sgn of [-1, 1]) {
      body += `<path d="M${f(cx + sgn * -x1 * S)} ${f(S / 2 + y1 * S)} L${f(cx + sgn * -x2 * S)} ${f(S / 2 + y2 * S)}" stroke="${ANT}" stroke-width="${f(S * 0.055)}" stroke-linecap="round"/>`;
    }
  }
  const g = nextId('ag');
  const defs = lin(g, [
    [0, shade(ANT, 0.35)],
    [1, ANT],
  ], 1, 1);
  body += `<ellipse cx="${f(cx)}" cy="${f(S * 0.72)}" rx="${f(S * 0.17)}" ry="${f(S * 0.2)}" fill="url(#${g})"/>`;
  body += `<ellipse cx="${f(cx)}" cy="${f(S * 0.48)}" rx="${f(S * 0.11)}" ry="${f(S * 0.1)}" fill="url(#${g})"/>`;
  body += `<circle cx="${f(cx)}" cy="${f(S * 0.27)}" r="${f(S * 0.14)}" fill="url(#${g})"/>`;
  body += `<path d="M${f(cx - S * 0.06)} ${f(S * 0.16)} Q${f(cx - S * 0.12)} ${f(S * 0.04)} ${f(cx - S * 0.2)} ${f(S * 0.05)} M${f(cx + S * 0.06)} ${f(S * 0.16)} Q${f(cx + S * 0.12)} ${f(S * 0.04)} ${f(cx + S * 0.2)} ${f(S * 0.05)}" stroke="${ANT}" stroke-width="${f(S * 0.04)}" fill="none" stroke-linecap="round"/>`;
  body += `<ellipse cx="${f(cx - S * 0.05)}" cy="${f(S * 0.66)}" rx="${f(S * 0.05)}" ry="${f(S * 0.07)}" fill="#fff" opacity="0.25"/>`;
  return svgDoc(S, S, body, defs);
}

/** 帽子：白色小圆帽（代码按颜色染），盖在蚂蚁头上 */
function hat(S: number): string {
  const g = nextId('hg');
  const defs = lin(g, [
    [0, '#FFFFFF'],
    [1, '#CFCFCF'],
  ], 1, 1);
  let body = `<circle cx="${f(S / 2)}" cy="${f(S / 2)}" r="${f(S * 0.42)}" fill="#9A9A9A"/>`;
  body += `<circle cx="${f(S / 2)}" cy="${f(S / 2 - S * 0.04)}" r="${f(S * 0.38)}" fill="url(#${g})"/>`;
  body += `<circle cx="${f(S * 0.38)}" cy="${f(S * 0.36)}" r="${f(S * 0.09)}" fill="#fff"/>`;
  return svgDoc(S, S, body, defs);
}

/** 颜色盒：上漆木盒，盒身是颜色，顶上一圈亮边，正面中间一块奶油色牌子（数字写在上面） */
function crate(c: string | null, W: number, H: number): string {
  const face = c ?? '#9AA3B5';
  const black = face.toLowerCase() === '#000000';
  const g = nextId('xg');
  const sh = nextId('xs');
  let defs = lin(g, [
    [0, black ? '#3A3A3A' : shade(face, 0.25)],
    [1, black ? '#111111' : tone(face, -0.1)],
  ]);
  defs += blurFilter(sh, 10);
  const x = 8;
  const y = 6;
  const w = W - 16;
  const h = H - 18;
  let body = rrect(x + 3, y + 10, w, h, 18, `fill="#3B2410" opacity="0.35" filter="url(#${sh})"`);
  body += rrect(x, y, w, h, 18, `fill="${black ? '#000' : tone(face, -0.42)}"`);
  body += rrect(x, y, w, h - 10, 18, `fill="url(#${g})"`);
  body += rrect(x + 6, y + 6, w - 12, 10, 5, 'fill="#fff" opacity="0.35"');
  body += rrect(x + w * 0.2, y + h * 0.26, w * 0.6, h * 0.5, 12, `fill="#FFF6E2" stroke="${black ? '#444' : tone(face, -0.3)}" stroke-width="3"`);
  return svgDoc(W, H, body, defs);
}

export function antPieces(t: Theme): Piece[] {
  const out: Piece[] = [];
  t.pieces.forEach((c, k) => {
    out.push({ dir: 'game', name: `a_cube_${k}`, w: 64, h: 64, kind: 'image', svg: cube(c, 64) });
    out.push({ dir: 'game', name: `a_box_${k}`, w: 128, h: 112, kind: 'image', svg: crate(c, 128, 112) });
  });
  out.push({ dir: 'game', name: 'a_box_hidden', w: 128, h: 112, kind: 'image', svg: crate(null, 128, 112) });
  out.push({ dir: 'game', name: 'a_ant', w: 96, h: 96, kind: 'image', svg: ant(96) });
  out.push({ dir: 'game', name: 'a_hat', w: 48, h: 48, kind: 'image', svg: hat(48) });
  out.push({ dir: 'game', name: 'a_crumb', w: 32, h: 32, kind: 'image', svg: cube('#FFFFFF', 32) });
  // 窝：土坑（椭圆，里深外浅）
  {
    const g = nextId('ng');
    const defs = `<radialGradient id="${g}" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="#3A2112"/><stop offset="0.7" stop-color="#6B4024"/><stop offset="1" stop-color="#9C6A3E"/></radialGradient>`;
    const S = 112;
    const body = `<ellipse cx="56" cy="60" rx="52" ry="44" fill="#C8955C"/><ellipse cx="56" cy="56" rx="46" ry="38" fill="url(#${g})"/>`;
    out.push({ dir: 'game', name: 'a_nest', w: S, h: S, kind: 'image', svg: svgDoc(S, S, body, defs) });
    const lock = `<ellipse cx="56" cy="60" rx="52" ry="44" fill="#B89C7C"/><ellipse cx="56" cy="56" rx="46" ry="38" fill="#8E7A66"/>` + rrect(36, 50, 40, 30, 6, 'fill="#F2D27A" stroke="#7A5A1E" stroke-width="3"') + `<path d="M44 50 V42 A12 12 0 0 1 68 42 V50" fill="none" stroke="#7A5A1E" stroke-width="6"/>`;
    out.push({ dir: 'game', name: 'a_nest_lock', w: S, h: S, kind: 'image', svg: svgDoc(S, S, lock) });
  }
  // 画框：上漆木框（外深内亮两道），里面奶油色底（九宫格）
  {
    const S = 192;
    const b = 40;
    const g = nextId('fg');
    const sh = nextId('fs');
    let defs = lin(g, [
      [0, WOOD_LIGHT],
      [0.5, WOOD],
      [1, WOOD_DARK],
    ], 1, 1);
    defs += blurFilter(sh, 14);
    let body = rrect(10, 16, S - 20, S - 20, 30, `fill="#3B2410" opacity="0.35" filter="url(#${sh})"`);
    body += rrect(6, 6, S - 12, S - 12, 30, `fill="${WOOD_DARK}"`);
    body += rrect(8, 8, S - 16, S - 20, 28, `fill="url(#${g})"`);
    body += rrect(14, 12, S - 28, 8, 4, 'fill="#fff" opacity="0.3"');
    body += rrect(b - 6, b - 6, S - (b - 6) * 2, S - (b - 6) * 2, 16, `fill="${WOOD_DARK}"`);
    body += rrect(b, b, S - b * 2, S - b * 2, 12, `fill="${BED}"`);
    out.push({ dir: 'game', name: 'a_frame', w: S, h: S, kind: 'nine', slice: [b + 14, b + 14, b + 14, b + 14], svg: svgDoc(S, S, body, defs) });
  }
  // 门洞：木拱门里一个黑洞
  {
    const W = 144;
    const H = 112;
    const g = nextId('gg');
    const defs = lin(g, [
      [0, WOOD_LIGHT],
      [1, WOOD_DARK],
    ], 1, 1);
    let body = `<path d="M10 108 V56 A62 52 0 0 1 134 56 V108 Z" fill="url(#${g})"/>`;
    body += `<path d="M30 108 V62 A42 38 0 0 1 114 62 V108 Z" fill="#24130A"/>`;
    body += `<path d="M18 60 A54 44 0 0 1 126 60" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="5"/>`;
    out.push({ dir: 'game', name: 'a_gate', w: W, h: H, kind: 'image', svg: svgDoc(W, H, body, defs) });
  }
  return out;
}
