// 占位图（ui/icon、card、bg、game 和 boot）：新游戏要换成 Codex 按出图配方画的位图（基准 03；docs/new-game.md 第 4 步）。
// 这里程序画一套和主题同一光源、同一材质的占位，保证底座本身看起来是“成品”，换图时尺寸、键名照这里来。
import { mix, shade, tone, type Theme } from '../../../assets/scripts/core/theme';
import { blurFilter, f, face, material, nextId, rrect, svgDoc, themed, type Box } from './material';
import type { Piece } from './pieces';

const icon = (name: string, size: number, body: string, defs: string, dir = 'icon'): Piece => ({ dir, name, w: size, h: size, kind: 'image', svg: svgDoc(size, size, body, defs) });

/** 竖向渐变（亮面偏暖、暗面偏冷） */
function grad(c: string, top = 0.32, bottom = 0.3): [string, string] {
  const id = nextId('g');
  return [id, `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone(c, top)}"/><stop offset="0.55" stop-color="${c}"/><stop offset="1" stop-color="${tone(c, -bottom)}"/></linearGradient>`];
}

/** 地上的软影子（椭圆） */
function groundShadow(t: Theme, cx: number, cy: number, rx: number, ry: number, alpha = 0.3): [string, string] {
  const id = nextId('gs');
  return [blurFilter(id, ry * 1.2), `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${t.palette.shadow}" opacity="${f(alpha)}" filter="url(#${id})"/>`];
}

/** 左上一小块高光 + 亮点 */
function shine(cx: number, cy: number, r: number, k = 1): string {
  return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(r * 0.5)}" ry="${f(r * 0.28)}" transform="rotate(-30 ${f(cx)} ${f(cy)})" fill="#fff" fill-opacity="${f(0.45 * k)}"/><circle cx="${f(cx - r * 0.18)}" cy="${f(cy - r * 0.08)}" r="${f(r * 0.1)}" fill="#fff" fill-opacity="${f(0.85 * k)}"/>`;
}

export function starPath(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? r : R;
    pts.push(`${f(cx + Math.cos(a) * k)},${f(cy + Math.sin(a) * k)}`);
  }
  return `M${pts.join(' L')} Z`;
}

function heartPath(cx: number, cy: number, s: number): string {
  return `M${f(cx)} ${f(cy + s * 0.42)} C${f(cx - s * 0.62)} ${f(cy)} ${f(cx - s * 0.52)} ${f(cy - s * 0.5)} ${f(cx - s * 0.24)} ${f(cy - s * 0.5)} C${f(cx - s * 0.08)} ${f(cy - s * 0.5)} ${f(cx)} ${f(cy - s * 0.38)} ${f(cx)} ${f(cy - s * 0.3)} C${f(cx)} ${f(cy - s * 0.38)} ${f(cx + s * 0.08)} ${f(cy - s * 0.5)} ${f(cx + s * 0.24)} ${f(cy - s * 0.5)} C${f(cx + s * 0.52)} ${f(cy - s * 0.5)} ${f(cx + s * 0.62)} ${f(cy)} ${f(cx)} ${f(cy + s * 0.42)} Z`;
}

function coin(t: Theme, size: number): [string, string] {
  const c = t.palette.gold;
  const cx = size / 2;
  const R = size * 0.4;
  const [sd, sb] = groundShadow(t, cx + size * 0.03, size * 0.86, R * 0.8, size * 0.06, 0.35);
  const [g1, d1] = grad(c, 0.4, 0.35);
  const [g2, d2] = grad(tone(c, -0.15), -0.1, 0.1);
  const body = `${sb}<circle cx="${f(cx)}" cy="${f(size * 0.47 + size * 0.04)}" r="${f(R)}" fill="${tone(c, -0.45)}"/><circle cx="${f(cx)}" cy="${f(size * 0.47)}" r="${f(R)}" fill="url(#${g1})"/><circle cx="${f(cx)}" cy="${f(size * 0.47)}" r="${f(R * 0.72)}" fill="url(#${g2})" stroke="${tone(c, -0.3)}" stroke-width="${f(size * 0.02)}"/><path d="${starPath(cx, size * 0.475, R * 0.42, R * 0.18)}" fill="${tone(c, 0.45)}" stroke="${tone(c, -0.25)}" stroke-width="${f(size * 0.012)}"/>${shine(cx - R * 0.45, size * 0.47 - R * 0.5, R * 0.55)}`;
  return [sd + d1 + d2, body];
}

function chest(t: Theme, size: number, kind: 'normal' | 'daily' | 'wheel', open: boolean): [string, string] {
  const wood = kind === 'daily' ? t.buttons.purple : kind === 'wheel' ? t.buttons.blue : '#C9752E';
  const metal = t.palette.gold;
  const W = size * 0.72;
  const x = (size - W) / 2;
  const y = size * 0.42;
  const H = size * 0.36;
  const [sd, sb] = groundShadow(t, size / 2 + size * 0.02, y + H + size * 0.04, W * 0.55, size * 0.05, 0.35);
  const [gw, dw] = grad(wood, 0.25, 0.3);
  const [gm, dm] = grad(metal, 0.4, 0.3);
  let body = sb;
  // 箱体
  body += rrect(x, y + size * 0.03, W, H, size * 0.06, `fill="${tone(wood, -0.45)}"`);
  body += rrect(x, y, W, H, size * 0.06, `fill="url(#${gw})"`);
  body += rrect(x + W * 0.12, y, W * 0.1, H, 2, `fill="url(#${gm})"`) + rrect(x + W * 0.78, y, W * 0.1, H, 2, `fill="url(#${gm})"`);
  if (open) {
    // 开着：里面透出金光，盖子往后翻
    const glowId = nextId('gl');
    body += `<ellipse cx="${f(size / 2)}" cy="${f(y)}" rx="${f(W * 0.62)}" ry="${f(size * 0.16)}" fill="url(#${glowId})"/>`;
    body += rrect(x + W * 0.04, y - size * 0.05, W * 0.92, size * 0.08, size * 0.03, `fill="${tone(metal, 0.3)}"`);
    body += rrect(x - W * 0.02, y - size * 0.3, W * 1.04, size * 0.2, size * 0.07, `fill="url(#${gw})" transform="rotate(-8 ${f(size / 2)} ${f(y - size * 0.2)})"`);
    return [sd + dw + dm + `<radialGradient id="${glowId}"><stop offset="0" stop-color="#fffbe0"/><stop offset="1" stop-color="#ffd84a" stop-opacity="0"/></radialGradient>`, body];
  }
  // 盖子（拱顶）
  const ly = y - size * 0.2;
  body += `<path d="M${f(x)} ${f(y + 2)} V${f(ly + size * 0.1)} Q${f(size / 2)} ${f(ly - size * 0.08)} ${f(x + W)} ${f(ly + size * 0.1)} V${f(y + 2)} Z" fill="url(#${gw})" stroke="${tone(wood, -0.4)}" stroke-width="${f(size * 0.012)}"/>`;
  body += rrect(x - size * 0.01, y - size * 0.025, W + size * 0.02, size * 0.05, size * 0.02, `fill="url(#${gm})"`);
  body += rrect(size / 2 - size * 0.06, y - size * 0.05, size * 0.12, size * 0.13, size * 0.03, `fill="url(#${gm})" stroke="${tone(metal, -0.35)}" stroke-width="${f(size * 0.01)}"`);
  body += shine(x + W * 0.25, ly + size * 0.12, size * 0.16);
  return [sd + dw + dm, body];
}

function gift(t: Theme, size: number): [string, string] {
  const c = t.buttons.red;
  const rib = t.palette.gold;
  const [g, d] = grad(c, 0.3, 0.3);
  const [gr, dr] = grad(rib, 0.4, 0.3);
  const [sd, sb] = groundShadow(t, size / 2, size * 0.88, size * 0.3, size * 0.05);
  const x = size * 0.18;
  const W = size * 0.64;
  let body = sb + rrect(x, size * 0.42, W, size * 0.42, size * 0.05, `fill="url(#${g})"`);
  body += rrect(x - size * 0.03, size * 0.32, W + size * 0.06, size * 0.14, size * 0.04, `fill="${tone(c, 0.15)}"`);
  body += rrect(size * 0.45, size * 0.32, size * 0.1, size * 0.52, 3, `fill="url(#${gr})"`);
  body += `<path d="M${f(size / 2)} ${f(size * 0.32)} C${f(size * 0.3)} ${f(size * 0.1)} ${f(size * 0.16)} ${f(size * 0.3)} ${f(size / 2)} ${f(size * 0.32)} C${f(size * 0.84)} ${f(size * 0.3)} ${f(size * 0.7)} ${f(size * 0.1)} ${f(size / 2)} ${f(size * 0.32)} Z" fill="url(#${gr})" stroke="${tone(rib, -0.3)}" stroke-width="${f(size * 0.015)}"/>`;
  body += shine(x + W * 0.22, size * 0.52, size * 0.18);
  return [sd + d + dr, body];
}

/** 圆底徽章（入口图标）：彩色圆片 + 白色图形 */
function badge(t: Theme, size: number, color: string, glyph: string): [string, string] {
  const b: Box = { x: size * 0.1, y: size * 0.08, w: size * 0.8, h: size * 0.8, r: size * 0.4 };
  const m = themed(t, color, size * 0.6, { gloss: 0.45 });
  m.shadow = { blur: size * 0.06, dx: size * 0.015, dy: size * 0.035, alpha: 0.32, color: t.palette.shadow };
  const [d, body] = material(b, m);
  return [d, body + `<g transform="translate(${f(size / 2)} ${f(size * 0.46)}) scale(${f(size / 390)})">${glyph}</g>`];
}

const G = {
  levels: '<g fill="#fff" stroke="#fff" stroke-linejoin="round"><path d="M-70 60 L-20 -70 L30 20 L50 -10 L90 60 Z" stroke-width="18"/></g>',
  daily: '<g><rect x="-80" y="-70" width="160" height="150" rx="24" fill="#fff"/><rect x="-80" y="-70" width="160" height="44" rx="20" fill="#ffd34d"/><text x="0" y="62" font-size="96" font-weight="900" text-anchor="middle" fill="#3a4a7a" font-family="Inter, DejaVu Sans, sans-serif">7</text></g>',
  // 布置：小房子（屋顶 + 门 + 窗里一张沙发）
  decor: '<g><path d="M-86 -6 L0 -84 L86 -6 Z" fill="#fff"/><rect x="-66" y="-14" width="132" height="98" rx="10" fill="#fff"/><rect x="-18" y="30" width="36" height="54" rx="8" fill="#ffd34d"/><rect x="-52" y="4" width="26" height="24" rx="5" fill="#ff8fb5"/><rect x="26" y="4" width="26" height="24" rx="5" fill="#ff8fb5"/></g>',
  signin: '<g fill="#fff"><path d="M-60 -10 H60 V80 H-60 Z"/><path d="M-76 -40 H76 V-6 H-76 Z"/><path d="M-12 -40 H12 V80 H-12 Z" fill="#ffd34d"/></g>',
  wheel: '<g><circle r="88" fill="#fff"/>' + Array.from({ length: 8 }, (_, i) => `<path d="M0 0 L${f(Math.cos((i * Math.PI) / 4) * 80)} ${f(Math.sin((i * Math.PI) / 4) * 80)} A80 80 0 0 1 ${f(Math.cos(((i + 1) * Math.PI) / 4) * 80)} ${f(Math.sin(((i + 1) * Math.PI) / 4) * 80)} Z" fill="${['#ff5a4e', '#ffc21f', '#3dc21a', '#2f8bf5'][i % 4]}"/>`).join('') + '<circle r="18" fill="#fff"/></g>',
  challenge: '<g fill="#fff"><path d="M0 -84 L22 -26 L84 -26 L34 10 L52 70 L0 34 L-52 70 L-34 10 L-84 -26 L-22 -26 Z" stroke="#fff" stroke-width="12" stroke-linejoin="round"/></g>',
  endless: '<g fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round"><path d="M-30 0 C-30 -40 -90 -40 -90 0 C-90 40 -30 40 0 0 C30 -40 90 -40 90 0 C90 40 30 40 -30 0"/></g>',
  collect: '<g><rect x="-74" y="-80" width="120" height="160" rx="18" fill="#fff" transform="rotate(-10)"/><rect x="-40" y="-76" width="120" height="160" rx="18" fill="#ffe28a" stroke="#fff" stroke-width="10" transform="rotate(8)"/></g>',
  shop: '<g fill="#fff"><path d="M-80 -30 H80 L66 80 H-66 Z"/><path d="M-44 -30 V-50 A44 44 0 0 1 44 -50 V-30" fill="none" stroke="#fff" stroke-width="18"/></g>',
  tasks: '<g><rect x="-70" y="-84" width="140" height="170" rx="20" fill="#fff"/><path d="M-40 -30 L-24 -14 L6 -46 M-40 30 L-24 46 L6 14" fill="none" stroke="#3dc21a" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 -30 H46 M20 30 H46" stroke="#9aa4b8" stroke-width="12" stroke-linecap="round"/></g>',
  ad: '<g fill="#fff"><rect x="-84" y="-54" width="124" height="108" rx="22"/><path d="M46 -14 L90 -42 V42 L46 14 Z"/></g>',
  combo: '<g><text x="0" y="40" font-size="130" font-weight="900" text-anchor="middle" fill="#fff" font-family="Inter, DejaVu Sans, sans-serif">x3</text></g>',
  win: '<g fill="#fff"><path d="M-60 -70 H60 V-20 A60 60 0 0 1 -60 -20 Z"/><rect x="-14" y="30" width="28" height="40"/><rect x="-50" y="66" width="100" height="22" rx="8"/></g>',
  hammer: '<g transform="rotate(-35)"><rect x="-12" y="-20" width="24" height="120" rx="10" fill="#c98a4b" stroke="#8a5527" stroke-width="6"/><rect x="-70" y="-80" width="140" height="64" rx="16" fill="#cfd8e6" stroke="#7d8aa3" stroke-width="8"/></g>',
  shuffle: '<g fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"><path d="M-80 -40 H-30 L30 40 H80 M-80 40 H-30 L30 -40 H80"/><path d="M60 -62 L84 -40 L60 -18 M60 18 L84 40 L60 62"/></g>',
  moves: '<g><text x="0" y="44" font-size="120" font-weight="900" text-anchor="middle" fill="#fff" font-family="Inter, DejaVu Sans, sans-serif">+5</text></g>',
  // 排序玩法的四个道具：撤销（回头箭头）、提示（灯泡）、加一根空绳（绳 + 加号）、直接收一篮（篮子 + 向上箭头）
  undo: '<g fill="none" stroke="#fff" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"><path d="M-40 -46 L-80 -10 L-40 26"/><path d="M-76 -10 H24 A52 52 0 0 1 24 94 H-30"/></g>',
  hint: '<g><path d="M0 -92 A62 62 0 0 1 36 22 V46 H-36 V22 A62 62 0 0 1 0 -92 Z" fill="#fff"/><rect x="-32" y="56" width="64" height="16" rx="8" fill="#fff"/><rect x="-22" y="80" width="44" height="14" rx="7" fill="#fff"/><path d="M-18 -40 A26 26 0 0 1 10 -62" stroke="#ffd34d" stroke-width="12" fill="none" stroke-linecap="round"/></g>',
  rope: '<g><rect x="-90" y="-86" width="120" height="20" rx="10" fill="#fff"/><path d="M-30 -66 V70" stroke="#fff" stroke-width="18" stroke-linecap="round"/><circle cx="-30" cy="82" r="16" fill="#fff"/><path d="M58 -26 V54 M18 14 H98" stroke="#ffd34d" stroke-width="22" stroke-linecap="round"/></g>',
  fill: '<g><path d="M-80 0 H80 L62 86 H-62 Z" fill="#fff"/><rect x="-90" y="-14" width="180" height="26" rx="13" fill="#fff"/><path d="M0 -36 V-96 M-30 -66 L0 -98 L30 -66" fill="none" stroke="#ffd34d" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/></g>',
};

/** 全部占位图标 */
export function iconPieces(t: Theme): Piece[] {
  const out: Piece[] = [];
  const P = t.palette;
  {
    const [d, b] = coin(t, 192);
    out.push(icon('coin', 192, b, d));
  }
  for (const inf of [false, true]) {
    const [g, d] = grad(P.bad, 0.35, 0.3);
    const [sd, sb] = groundShadow(t, 98, 170, 56, 10);
    let b = `${sb}<path d="${heartPath(96, 104, 150)}" fill="${tone(P.bad, -0.45)}" transform="translate(0 6)"/><path d="${heartPath(96, 104, 150)}" fill="url(#${g})"/>${shine(66, 66, 46)}`;
    if (inf) b += '<path d="M66 104 C66 84 90 84 96 104 C102 124 126 124 126 104 C126 84 102 84 96 104 C90 124 66 124 66 104 Z" fill="none" stroke="#fff" stroke-width="12"/>';
    out.push(icon(inf ? 'heart_inf' : 'heart', 192, b, d + sd));
  }
  {
    const [g, d] = grad(P.gold, 0.45, 0.3);
    const [sd, sb] = groundShadow(t, 122, 214, 70, 12);
    out.push(icon('star', 240, `${sb}<path d="${starPath(120, 128, 104, 46)}" fill="${tone(P.gold, -0.45)}" transform="translate(0 8)"/><path d="${starPath(120, 124, 104, 46)}" fill="url(#${g})" stroke="${tone(P.gold, -0.2)}" stroke-width="5" stroke-linejoin="round"/>${shine(92, 92, 40)}`, d + sd));
  }
  {
    const [d, b] = gift(t, 360);
    out.push(icon('gift', 360, b, d));
  }
  for (const kind of ['normal', 'daily', 'wheel'] as const)
    for (const open of [false, true]) {
      const [d, b] = chest(t, 660, kind, open);
      const name = `chest${kind === 'normal' ? '' : `_${kind}`}${open ? '_open' : ''}`;
      out.push(icon(name, 660, b, d));
    }
  // 入口和页签
  const entries: [string, number, string, string][] = [
    ['entry_levels', 390, t.buttons.green, G.levels],
    ['entry_daily', 390, t.buttons.purple, G.daily],
    ['entry_signin', 390, t.buttons.red, G.signin],
    ['entry_wheel', 390, t.buttons.blue, G.wheel],
    ['entry_challenge', 390, t.buttons.yellow, G.challenge],
    ['entry_endless', 390, t.buttons.blue, G.endless],
    ['entry_decor', 390, t.buttons.yellow, G.decor],
    ['tab_collect', 276, t.buttons.purple, G.collect],
    ['tab_shop', 276, t.buttons.yellow, G.shop],
    ['tab_tasks', 276, t.buttons.green, G.tasks],
    ['task_ad', 240, t.buttons.blue, G.ad],
    ['task_combo', 240, t.buttons.red, G.combo],
    ['task_win', 240, t.buttons.yellow, G.win],
    ['kind_hard', 192, t.buttons.red, G.challenge],
    ['kind_boss', 192, t.buttons.purple, G.challenge],
    ['first3', 240, P.gold, G.challenge],
    ['skill_hammer', 384, t.buttons.blue, G.hammer],
    ['skill_shuffle', 384, t.buttons.purple, G.shuffle],
    ['skill_moves', 384, t.buttons.green, G.moves],
    ['skill_undo', 384, t.buttons.blue, G.undo],
    ['skill_hint', 384, t.buttons.yellow, G.hint],
    ['skill_rope', 384, t.buttons.green, G.rope],
    ['skill_fill', 384, t.buttons.purple, G.fill],
  ];
  for (const [name, size, color, glyph] of entries) {
    const [d, b] = badge(t, size, color, glyph);
    out.push(icon(name, size, b, d));
  }
  {
    const [d, b] = badge(t, 240, t.buttons.gray, '<g><path d="M-36 -6 V-30 A36 36 0 0 1 36 -30 V-6" fill="none" stroke="#fff" stroke-width="22"/><rect x="-56" y="-10" width="112" height="90" rx="20" fill="#fff"/></g>');
    out.push(icon('lock', 240, b, d));
  }
  // 头像占位：圆脸
  {
    const [g, d] = grad(t.buttons.blue, 0.3, 0.3);
    out.push(icon('avatar', 288, `<circle cx="144" cy="144" r="138" fill="url(#${g})"/><circle cx="144" cy="118" r="50" fill="#fff" fill-opacity="0.92"/><path d="M58 236 C70 176 218 176 230 236 C200 270 88 270 58 236 Z" fill="#fff" fill-opacity="0.92"/>`, d));
  }
  // 卡背
  {
    const [g, d] = grad(t.buttons.purple, 0.25, 0.3);
    const back = `${rrect(10, 14, 580, 780, 60, `fill="${tone(t.buttons.purple, -0.4)}"`)}${rrect(10, 0, 580, 780, 60, `fill="url(#${g})"`)}${rrect(50, 40, 500, 700, 40, 'fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="10"')}<path d="${starPath(300, 390, 120, 52)}" fill="#fff" fill-opacity="0.85"/>`;
    out.push({ dir: 'icon', name: 'card_back', w: 600, h: 800, kind: 'image', svg: svgDoc(600, 800, back, d) });
  }
  out.push(...checkDisc(t));
  out.push(wreath(t));
  return out;
}

/**
 * 结算页的花环（icon/wreath，720 见方）：叶带圆心在图高 0.46、半径 0.383 × 图宽（pages/result.ts 的 WREATH，照果园的花环图量的），
 * 底下留口挂一个主题色的蝴蝶结；叶子之间点缀小白花
 */
function wreath(t: Theme): Piece {
  const S = 720;
  const cx = S / 2;
  const cy = S * 0.46;
  const R = S * 0.383;
  const greens = ['#5FB33A', '#7CC84A', '#4E9E2F'];
  let b = '';
  const leaf = (x: number, y: number, r: number, rot: number, c: string): string =>
    `<path d="M0 -1 C0.62 -0.55 0.62 0.55 0 1 C-0.62 0.55 -0.62 -0.55 0 -1 Z" transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(r)})" fill="${c}" stroke="${tone(c, -0.4)}" stroke-width="0.07"/>`;
  b += `<circle cx="${f(cx)}" cy="${f(cy + 8)}" r="${f(R)}" fill="none" stroke="${t.palette.shadow}" stroke-opacity="0.25" stroke-width="64"/>`;
  b += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R)}" fill="none" stroke="${tone('#5FB33A', -0.25)}" stroke-width="26"/>`;
  // 叶子：从蝴蝶结左边顺着圈到右边（SVG 的角度，y 朝下；底下 120° 附近留给蝴蝶结）
  const n = 30;
  for (let i = 0; i < n; i++) {
    const th = ((118 + (i * 304) / (n - 1)) * Math.PI) / 180;
    const tan = (th * 180) / Math.PI + 90;
    for (const side of [-1, 1]) {
      const rr = R + side * 22;
      b += leaf(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr, 34, tan + side * 35, greens[(i + (side > 0 ? 1 : 0)) % 3]);
    }
    if (i % 3 === 1) {
      const x = cx + Math.cos(th) * R;
      const y = cy + Math.sin(th) * R;
      b += `<g transform="translate(${f(x)} ${f(y)})">${[0, 72, 144, 216, 288].map((d) => `<circle cx="${f(Math.cos((d * Math.PI) / 180) * 11)}" cy="${f(Math.sin((d * Math.PI) / 180) * 11)}" r="10" fill="#fff"/>`).join('')}<circle r="8" fill="${t.palette.accent}"/></g>`;
    }
  }
  // 蝴蝶结（主题的强调按钮色）
  const bow = t.buttons.red;
  const by = cy + R + 4;
  b += `<g transform="translate(${f(cx)} ${f(by)})"><path d="M-14 0 L-70 -44 Q-96 0 -70 44 Z M14 0 L70 -44 Q96 0 70 44 Z" fill="${bow}" stroke="${tone(bow, -0.4)}" stroke-width="6" stroke-linejoin="round"/><path d="M-12 10 L-44 96 L-22 86 L-8 104 Z M12 10 L44 96 L22 86 L8 104 Z" fill="${tone(bow, -0.1)}" stroke="${tone(bow, -0.4)}" stroke-width="5" stroke-linejoin="round"/><circle r="22" fill="${shade(bow, 0.15)}" stroke="${tone(bow, -0.4)}" stroke-width="6"/><path d="M-60 -26 Q-70 0 -58 20" stroke="#fff" stroke-opacity="0.5" stroke-width="8" fill="none" stroke-linecap="round"/></g>`;
  return { dir: 'icon', name: 'wreath', w: S, h: S, kind: 'image', svg: svgDoc(S, S, b) };
}

function checkDisc(t: Theme): Piece[] {
  const size = 192;
  const b: Box = { x: 14, y: 10, w: 164, h: 164, r: 82 };
  const m = themed(t, t.palette.good, 120, { gloss: 0.4 });
  m.shadow = { blur: 10, dx: 2, dy: 6, alpha: 0.3, color: t.palette.shadow };
  const [d, body] = material(b, m);
  return [{ dir: 'skin', name: 'f_check', w: size, h: size, kind: 'image', svg: svgDoc(size, size, body + '<path d="M58 96 L84 122 L136 66" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>', d) }];
}

/** 收藏卡占位（card/cNN）和吉祥物（card/m_cheer）：彩色徽章 + 编号；收藏卡框 j_card_<稀有度> */
export function cardPieces(t: Theme, ids: string[], rarityOf: (id: string) => string): Piece[] {
  const out: Piece[] = [];
  ids.forEach((id, i) => {
    const r = rarityOf(id);
    const c = t.pieces[i % t.pieces.length];
    const [g, d] = grad(c, 0.35, 0.3);
    const shapes = [
      `<circle cx="160" cy="150" r="96" fill="url(#${g})"/>`,
      `<path d="${starPath(160, 156, 110, 50)}" fill="url(#${g})"/>`,
      `<path d="${heartPath(160, 160, 220)}" fill="url(#${g})"/>`,
      `<rect x="70" y="60" width="180" height="180" rx="50" fill="url(#${g})" transform="rotate(45 160 150)"/>`,
    ];
    const face = `<circle cx="132" cy="140" r="14" fill="#2b2b3a"/><circle cx="188" cy="140" r="14" fill="#2b2b3a"/><circle cx="127" cy="134" r="5" fill="#fff"/><circle cx="183" cy="134" r="5" fill="#fff"/><path d="M136 178 Q160 198 184 178" fill="none" stroke="#2b2b3a" stroke-width="9" stroke-linecap="round"/>`;
    out.push({ dir: 'card', name: id, w: 320, h: 320, kind: 'image', svg: svgDoc(320, 320, `<ellipse cx="164" cy="292" rx="96" ry="14" fill="${t.palette.shadow}" opacity="0.25"/>${shapes[i % shapes.length]}${face}${shine(116, 96, 70)}<text x="160" y="312" font-size="0">${r}</text>`, d) });
  });
  // 吉祥物（结算页、加载页）：圆滚滚的小团子
  {
    const c = t.buttons.yellow;
    const [g, d] = grad(c, 0.4, 0.3);
    out.push({
      dir: 'card',
      name: 'm_cheer',
      w: 400,
      h: 400,
      kind: 'image',
      svg: svgDoc(
        400,
        400,
        `<ellipse cx="206" cy="372" rx="120" ry="18" fill="${t.palette.shadow}" opacity="0.3"/><path d="M60 120 L30 60 M340 120 L370 60" stroke="${tone(c, -0.3)}" stroke-width="22" stroke-linecap="round"/><ellipse cx="200" cy="230" rx="150" ry="140" fill="${tone(c, -0.4)}"/><ellipse cx="200" cy="222" rx="150" ry="140" fill="url(#${g})"/><ellipse cx="148" cy="210" rx="20" ry="26" fill="#2b2b3a"/><ellipse cx="252" cy="210" rx="20" ry="26" fill="#2b2b3a"/><circle cx="142" cy="200" r="8" fill="#fff"/><circle cx="246" cy="200" r="8" fill="#fff"/><path d="M160 262 Q200 300 240 262" fill="${tone(t.palette.bad, -0.2)}" stroke="#2b2b3a" stroke-width="10" stroke-linejoin="round"/><ellipse cx="112" cy="252" rx="22" ry="12" fill="#ff8a8a" opacity="0.6"/><ellipse cx="288" cy="252" rx="22" ry="12" fill="#ff8a8a" opacity="0.6"/>${shine(130, 130, 90)}`,
        d,
      ),
    });
  }
  // 小卡框：同一个比例 495/360，窗口一样；越稀有框颜色越亮
  for (const r of ['common', 'uncommon', 'rare', 'epic', 'legend'] as const) {
    const c = t.rarity[r];
    const [g, d] = grad(c, 0.35, 0.35);
    const id = nextId('w');
    out.push({
      dir: 'skin',
      name: `j_card_${r}`,
      w: 360,
      h: 495,
      kind: 'image',
      svg: svgDoc(
        360,
        495,
        `${rrect(8, 16, 344, 471, 44, `fill="${tone(c, -0.45)}"`)}${rrect(8, 6, 344, 471, 44, `fill="url(#${g})"`)}${rrect(26, 40, 308, 410, 30, `fill="url(#${id})"`)}${rrect(26, 40, 308, 410, 30, 'fill="none" stroke="#fff" stroke-opacity="0.65" stroke-width="5"')}${shine(70, 40, 60)}`,
        d + `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(t.palette.panel, '#ffffff', 0.4)}"/><stop offset="1" stop-color="${mix(t.palette.inset, c, 0.18)}"/></linearGradient>`,
      ),
    });
  }
  return out;
}

/** 艺术数字（连击数、结算大数字）：白字 + 深描边 + 往下的厚度，字体用游戏字体 */
export function digitPieces(t: Theme, fontFamily: string): Piece[] {
  const out: Piece[] = [];
  for (const ch of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'x']) {
    const s = ch === 'x' ? '×' : ch;
    const w = ch === 'x' ? 120 : ch === '1' ? 112 : 136;
    const g = nextId('dg');
    const txt = (dy: number, attrs: string): string => `<text x="${w / 2}" y="${148 + dy}" font-size="172" font-weight="900" text-anchor="middle" font-family="${fontFamily}" ${attrs}>${s}</text>`;
    out.push({
      dir: 'skin',
      name: `j_dg_${ch}`,
      w,
      h: 180,
      kind: 'image',
      svg: svgDoc(
        w,
        180,
        txt(12, `fill="${t.palette.outline}" stroke="${t.palette.outline}" stroke-width="30" stroke-linejoin="round"`) + txt(0, `fill="${t.palette.outline}" stroke="${t.palette.outline}" stroke-width="30" stroke-linejoin="round"`) + txt(0, `fill="url(#${g})"`),
        `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="${tone(t.palette.gold, 0.55)}"/><stop offset="1" stop-color="${t.palette.gold}"/></linearGradient>`,
      ),
    });
  }
  return out;
}

/** 色相转 deg 度（HSL），饱和度、亮度不变 */
function hue(hex: string, deg: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const dd = mx - mn;
  if (dd === 0) return hex;
  const s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
  let h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
  h = (((h * 60 + deg) % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (tt: number): number => {
    const x = tt < 0 ? tt + 1 : tt > 1 ? tt - 1 : tt;
    const v = x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
    return Math.round(v * 255);
  };
  return `#${[ch(h + 1 / 3), ch(h), ch(h - 1 / 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** 首页/加载页背景、章节背景、Logo 占位、发光球（j_orb） */
export function scenePieces(t: Theme, title: string, fontFamily: string, chapters: string[] = []): Piece[] {
  const out: Piece[] = [];
  const mk = (P: Theme['palette']) => (W: number, H: number): string => {
    const g = nextId('bg');
    const b = nextId('bb');
    let deco = '';
    // 低对比的大圆点和云（背景不能抢主体）
    const dots: [number, number, number, number][] = [
      [0.15, 0.12, 0.16, 0.1],
      [0.85, 0.2, 0.22, 0.08],
      [0.3, 0.55, 0.3, 0.06],
      [0.9, 0.7, 0.18, 0.08],
      [0.1, 0.86, 0.24, 0.07],
    ];
    for (const [x, y, r, a] of dots) deco += `<circle cx="${f(W * x)}" cy="${f(H * y)}" r="${f(W * r)}" fill="${P.bgDeco}" fill-opacity="${a}"/>`;
    const cloud = (cx: number, cy: number, s: number, a: number): string => `<g fill="${P.bgDeco}" fill-opacity="${a}" filter="url(#${b})"><ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(s)}" ry="${f(s * 0.42)}"/><circle cx="${f(cx - s * 0.35)}" cy="${f(cy - s * 0.18)}" r="${f(s * 0.36)}"/><circle cx="${f(cx + s * 0.2)}" cy="${f(cy - s * 0.3)}" r="${f(s * 0.44)}"/></g>`;
    deco += cloud(W * 0.22, H * 0.3, W * 0.26, 0.5) + cloud(W * 0.8, H * 0.46, W * 0.2, 0.4) + cloud(W * 0.5, H * 0.95, W * 0.5, 0.35);
    return svgDoc(W, H, `<rect width="${W}" height="${H}" fill="url(#${g})"/>${deco}`, `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.bgTop}"/><stop offset="1" stop-color="${P.bgBottom}"/></linearGradient>${blurFilter(b, 6)}`);
  };
  const P = t.palette;
  const bg = mk(P);
  out.push({ dir: 'bg', name: 'home', w: 1125, h: 2001, kind: 'image', svg: bg(1125, 2001), format: 'jpg' });
  out.push({ dir: 'boot', name: 'bg', w: 750, h: 1334, kind: 'image', svg: bg(750, 1334), format: 'jpg' });
  // 章节背景（选关页、地图缩略图、转盘、每日挑战）：主题背景按章转个色相，一章一个色调；Codex 出了正式场景图就换掉同名文件
  const HUE = [0, 38, -42, 80, -95, 150];
  chapters.forEach((id, i) => {
    const d = HUE[i % HUE.length];
    const Pc = { ...P, bgTop: hue(P.bgTop, d), bgBottom: hue(P.bgBottom, d), bgDeco: hue(P.bgDeco, d) };
    out.push({ dir: 'bg', name: `chapter_${id}`, w: 1125, h: 2001, kind: 'image', svg: mk(Pc)(1125, 2001), format: 'jpg' });
    out.push({ dir: 'bg/thumb', name: `thumb_chapter_${id}`, w: 300, h: 450, kind: 'image', svg: mk(Pc)(300, 450), format: 'jpg' });
  });
  // Logo：贴纸字（白字 + 深描边 + 往下厚度 + 两次描边的彩色），下面一条丝带
  {
    const W = 900;
    const H = 520;
    const g = nextId('lg');
    const words = title.toUpperCase().split(/\s+/).slice(0, 2);
    let body = '';
    words.forEach((w, i) => {
      const y = i === 0 ? 210 : 390;
      const fs = Math.min(200, Math.floor(1500 / Math.max(4, w.length)));
      const tx = (dy: number, a: string): string => `<text x="${W / 2}" y="${y + dy}" font-size="${fs}" font-weight="900" text-anchor="middle" font-family="${fontFamily}" ${a}>${w}</text>`;
      body += tx(18, `fill="${P.outline}" stroke="${P.outline}" stroke-width="44" stroke-linejoin="round"`);
      body += tx(0, `fill="${P.outline}" stroke="${P.outline}" stroke-width="44" stroke-linejoin="round"`);
      body += tx(0, `fill="#fff" stroke="#fff" stroke-width="16" stroke-linejoin="round"`);
      body += tx(0, `fill="url(#${g}${i})"`);
    });
    const defs = [0, 1].map((i) => `<linearGradient id="${g}${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone(i ? t.buttons.blue : t.buttons.yellow, 0.4)}"/><stop offset="1" stop-color="${i ? t.buttons.blue : t.buttons.red}"/></linearGradient>`).join('');
    // 加载页（boot 包）和首页（resources）各一份：首页的那份和别的界面图一起读，加载页的打在安装包里
    out.push({ dir: 'boot', name: 'logo', w: W, h: H, kind: 'image', svg: svgDoc(W, H, body, defs) });
    out.push({ dir: 'bg', name: 'title', w: W, h: H, kind: 'image', svg: svgDoc(W, H, body, defs) });
  }
  // 发光的球（转盘奖品、首页装饰）
  {
    const g = nextId('orb');
    out.push({
      dir: 'skin',
      name: 'j_orb',
      w: 480,
      h: 480,
      kind: 'image',
      svg: svgDoc(480, 480, `<circle cx="240" cy="240" r="220" fill="url(#${g})"/><ellipse cx="180" cy="150" rx="90" ry="50" transform="rotate(-30 180 150)" fill="#fff" fill-opacity="0.6"/>`, `<radialGradient id="${g}" cx="0.4" cy="0.35"><stop offset="0" stop-color="#ffffff"/><stop offset="0.6" stop-color="${mix(P.bgTop, '#ffffff', 0.5)}"/><stop offset="1" stop-color="${P.bgBottom}" stop-opacity="0.85"/></radialGradient>`),
    });
  }
  // 教学小手（j_finger）：圆头指示 + 光圈
  {
    const g = nextId('fg');
    out.push({
      dir: 'skin',
      name: 'j_finger',
      w: 231,
      h: 330,
      kind: 'image',
      svg: svgDoc(
        231,
        330,
        `<g transform="translate(20 10)"><path d="M70 30 C70 10 104 10 104 30 V150 L120 110 C126 92 156 98 150 120 L150 132 C158 116 186 122 182 144 L182 156 C190 142 214 150 210 172 L196 250 C188 290 150 310 110 306 C70 302 46 280 36 250 L10 170 C4 150 30 138 44 156 L70 196 Z" fill="${P.outline}" transform="translate(6 10)" opacity="0.35"/><path d="M70 30 C70 10 104 10 104 30 V150 L120 110 C126 92 156 98 150 120 L150 132 C158 116 186 122 182 144 L182 156 C190 142 214 150 210 172 L196 250 C188 290 150 310 110 306 C70 302 46 280 36 250 L10 170 C4 150 30 138 44 156 L70 196 Z" fill="url(#${g})" stroke="${P.outline}" stroke-width="10" stroke-linejoin="round"/></g>`,
        `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9eef7"/></linearGradient>`,
      ),
    });
  }
  return out;
}

/** 示例玩法的棋子（ui/game/p_<颜色号>）：立体糖块 + 浅浅的形状记号（色盲也分得清）+ 单独一张软影子 */
export function piecePieces(t: Theme): Piece[] {
  const out: Piece[] = [];
  const S = 168;
  const marks = [
    '<circle cx="0" cy="0" r="22"/>',
    '<path d="M0 -28 L26 0 L0 28 L-26 0 Z"/>',
    `<path d="${starPath(0, 2, 30, 13)}"/>`,
    '<path d="M-24 18 L0 -26 L24 18 Z"/>',
    '<rect x="-20" y="-20" width="40" height="40" rx="6"/>',
    `<path d="${heartPath(0, 2, 56)}"/>`,
  ];
  t.pieces.forEach((c, i) => {
    const b: Box = { x: 6, y: 6, w: S - 12, h: S - 12, r: (S - 12) * Math.min(0.32, t.shape.radius + 0.04) };
    const m = themed(t, c, S, { shadow: null, gloss: t.shape.highlight.gloss * 0.9, rim: 3 });
    m.thick = Math.round(S * 0.12);
    const [d, body] = material(b, m);
    const faceH = b.h - m.thick;
    const mark = `<g transform="translate(${f(b.x + b.w / 2)} ${f(b.y + faceH * 0.52)})" fill="${tone(c, -0.38)}" fill-opacity="0.38">${marks[i % marks.length]}</g><g transform="translate(${f(b.x + b.w / 2)} ${f(b.y + faceH * 0.52 - 3)})" fill="#fff" fill-opacity="0.32">${marks[i % marks.length]}</g>`;
    out.push({ dir: 'game', name: `p_${i}`, w: S, h: S, kind: 'image', svg: svgDoc(S, S, body + mark, d) });
  });
  // 软影子：实心芯（整层再统一乘透明度，重叠处不会越叠越黑）
  {
    const id = nextId('ps');
    out.push({ dir: 'game', name: 'p_shadow', w: 200, h: 200, kind: 'image', svg: svgDoc(200, 200, rrect(34, 34, 132, 132, 40, `fill="${t.palette.shadow}" filter="url(#${id})"`), blurFilter(id, 26)) });
  }
  // 箱子（障碍）：木箱，被旁边的消除砸开
  {
    const c = '#C98A4B';
    const b: Box = { x: 6, y: 6, w: S - 12, h: S - 12, r: 22 };
    const m = themed(t, c, S, { shadow: null, gloss: 0.15 });
    m.thick = Math.round(S * 0.12);
    const [d, body] = material(b, m);
    const fh = b.h - m.thick;
    const plank = `<g stroke="${tone(c, -0.35)}" stroke-width="7" fill="none"><rect x="${f(b.x + 16)}" y="${f(b.y + 16)}" width="${f(b.w - 32)}" height="${f(fh - 32)}" rx="10"/><path d="M${f(b.x + 18)} ${f(b.y + fh - 18)} L${f(b.x + b.w - 18)} ${f(b.y + 18)}"/></g>`;
    out.push({ dir: 'game', name: 'p_crate', w: S, h: S, kind: 'image', svg: svgDoc(S, S, body + plank, d) });
  }
  // 特殊块（大组合成的炸弹）：发光的圆球 + 星
  {
    const g = nextId('bm');
    out.push({
      dir: 'game',
      name: 'p_bomb',
      w: S,
      h: S,
      kind: 'image',
      svg: svgDoc(S, S, `<circle cx="84" cy="92" r="66" fill="${tone(t.palette.outline, -0.2)}"/><circle cx="84" cy="86" r="66" fill="url(#${g})"/><path d="${starPath(84, 88, 36, 15)}" fill="#fff" fill-opacity="0.9"/>${shine(58, 58, 40)}`, `<radialGradient id="${g}" cx="0.4" cy="0.35"><stop offset="0" stop-color="${tone(t.buttons.purple, 0.5)}"/><stop offset="1" stop-color="${tone(t.buttons.purple, -0.25)}"/></radialGradient>`),
    });
  }
  // 棋盘格（深色盘面上的浅一点的凹格）
  {
    const P = t.palette;
    out.push({ dir: 'game', name: 'cell', w: 96, h: 96, kind: 'nine', slice: [24, 24, 24, 24], svg: svgDoc(96, 96, rrect(3, 3, 90, 90, 20, `fill="${P.cell}"`) + rrect(3, 3, 90, 90, 20, 'fill="none" stroke="#000" stroke-opacity="0.18" stroke-width="4"')) });
    const bm = themed(t, P.board, 200, { side: P.boardEdge, gloss: 0, soft: 0, dot: 0, rim: 3 });
    bm.thick = 22;
    bm.shadow = { blur: 34, dx: 4, dy: 16, alpha: 0.4, color: P.shadow };
    const mg = { l: 44, t: 30, r: 52, b: 66 };
    const [d, body] = material({ x: mg.l, y: mg.t, w: 240, h: 240, r: 44 }, bm);
    out.push({ dir: 'game', name: 'board', w: 240 + mg.l + mg.r, h: 240 + mg.t + mg.b, kind: 'nine', slice: [mg.t + 60, mg.b + 60, mg.l + 60, mg.r + 60], margin: mg, svg: svgDoc(240 + mg.l + mg.r, 240 + mg.t + mg.b, body, d) });
  }
  void face;
  void shade;
  return out;
}
