// 界面部件清单（ui/skin、ui/kit）：名字和 ui/kit.ts 用的一致，全部按主题表程序画（docs/theme.md）。
// 三宫格（plate）按高度缩放、中间横向拉伸；九宫格（nine）四角固定；image 整张缩放。
// 每张图外圈留出软影子的边（margin）：ui/kit.ts 按 config/skin.json 里记的边把皮放大、错开，布局尺寸不受影子影响。
import { buttonSide, luma, mix, shade, tone, type ButtonColor, type Theme } from '../../../assets/scripts/core/theme';
import { blurFilter, f, face, material, nextId, rrect, shadowMargins, sunken, svgDoc, themed, type Box, type MaterialOpts } from './material';

export interface Margins {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Piece {
  /** resources/ui 下的目录（skin、kit、icon、game、bg、card）或 boot（加载页包） */
  dir: string;
  name: string;
  w: number;
  h: number;
  /** 九宫格/三宫格的边距（像素，上 下 左 右，Cocos .meta 的 border） */
  slice?: [number, number, number, number];
  /** 布局框外留的影子边（ui/kit.ts 用） */
  margin?: Margins;
  kind: 'plate' | 'nine' | 'image';
  svg: string;
  format?: 'png' | 'jpg';
}

const NONE: Margins = { l: 0, t: 0, r: 0, b: 0 };

/** 三宫格部件的布局框高、两头各留多宽、中间拉伸段 */
const PLATE_H = 240;
const MID = 8;

function plateCap(h: number, r: number): number {
  return Math.ceil(Math.max(r + h * 0.12, h * 0.42));
}

/** 一个三宫格部件（凸起的按钮、标题牌、胶囊）。withFace = 另出一张只有顶面的图（按钮按下时顶面单独往下沉） */
function plate(t: Theme, name: string, m: MaterialOpts, opts: { r?: number; withFace?: boolean; flatFace?: boolean } = {}): Piece[] {
  const h = PLATE_H;
  const r = opts.r ?? Math.min(h / 2, h * t.shape.radius * 1.15);
  const cap = plateCap(h, r);
  const mg = shadowMargins(m);
  const W = mg.l + cap * 2 + MID + mg.r;
  const H = mg.t + h + mg.b;
  const b: Box = { x: mg.l, y: mg.t, w: cap * 2 + MID, h, r };
  const out: Piece[] = [];
  const slice: [number, number, number, number] = [0, 0, mg.l + cap, mg.r + cap];
  if (opts.withFace) {
    // 底图：影子 + 侧面（顶面那块空着，由 _face 盖上）
    const base = { ...m, gloss: 0, soft: 0, dot: 0, bevel: 0 };
    let defs = '';
    let body = '';
    if (base.shadow) {
      const id = nextId('sh');
      defs += blurFilter(id, base.shadow.blur);
      body += rrect(b.x + base.shadow.dx, b.y + base.shadow.dy, b.w, b.h, b.r, `fill="${base.shadow.color}" opacity="${f(base.shadow.alpha)}" filter="url(#${id})"`);
    }
    const side = m.side ?? tone(m.face, -0.36);
    const gid = nextId('sd');
    defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(side, 0.08)}"/><stop offset="1" stop-color="${tone(side, -0.25)}"/></linearGradient>`;
    body += rrect(b.x, b.y + m.thick, b.w, h - m.thick, b.r, `fill="url(#${gid})"`);
    out.push({ dir: 'skin', name, w: W, h: H, slice, margin: mg, kind: 'plate', svg: svgDoc(W, H, body, defs) });
    let fd = '';
    const fb = face(b, h - m.thick, m, undefined, (d) => (fd += d));
    out.push({ dir: 'skin', name: `${name}_face`, w: W, h: H, slice, margin: mg, kind: 'plate', svg: svgDoc(W, H, fb, fd) });
    return out;
  }
  const [defs, body] = material(b, m);
  out.push({ dir: 'skin', name, w: W, h: H, slice, margin: mg, kind: 'plate', svg: svgDoc(W, H, body, defs) });
  return out;
}

/** 九宫格的凸起部件（面板、弹窗、卡片、方块） */
function nine(t: Theme, name: string, size: number, r: number, m: MaterialOpts): Piece {
  const mg = shadowMargins(m);
  const W = mg.l + size + mg.r;
  const H = mg.t + size + mg.b;
  const b: Box = { x: mg.l, y: mg.t, w: size, h: size, r };
  const [defs, body] = material(b, m);
  const edge = Math.ceil(r + Math.max(m.bevel, 4) + 4);
  return { dir: 'skin', name, w: W, h: H, slice: [mg.t + edge, mg.b + edge + m.thick, mg.l + edge, mg.r + edge], margin: mg, kind: 'nine', svg: svgDoc(W, H, body, defs) };
  void t;
}

/** 九宫格的凹槽 */
function nineSunken(name: string, size: number, r: number, fill: string, opacity = 1, edge = 0.18): Piece {
  const [defs, body] = sunken({ x: 0, y: 0, w: size, h: size, r }, fill, opacity, edge);
  const e = Math.ceil(r + 6);
  return { dir: 'skin', name, w: size, h: size, slice: [e, e, e, e], margin: NONE, kind: 'nine', svg: svgDoc(size, size, body, defs) };
}

/** 三宫格的凹槽（进度条槽、胶囊） */
function plateSunken(name: string, fill: string, opacity = 1, edge = 0.2, rim?: string): Piece {
  const h = PLATE_H;
  const r = h / 2;
  const cap = plateCap(h, r);
  const W = cap * 2 + MID;
  let [defs, body] = sunken({ x: 0, y: 0, w: W, h, r }, fill, opacity, edge);
  if (rim) body += rrect(3, 3, W - 6, h - 6, r - 3, `fill="none" stroke="${rim}" stroke-opacity="0.5" stroke-width="5"`);
  return { dir: 'skin', name, w: W, h, slice: [0, 0, cap, cap], margin: NONE, kind: 'plate', svg: svgDoc(W, h, body, defs) };
  void defs;
}

/** 整张图的凸起圆形（图标键、关卡圆牌） */
function roundKey(t: Theme, name: string, size: number, color: string, thickK = 1): Piece {
  const m = themed(t, color, size * 0.7, { gloss: t.shape.highlight.gloss * 0.9, rim: 0 });
  m.thick = Math.round(m.thick * thickK);
  const pad = Math.ceil(size * 0.06);
  const d = size - pad * 2;
  const b: Box = { x: pad, y: pad * 0.6, w: d, h: d, r: d / 2 };
  const s = m.shadow ? { ...m.shadow, blur: size * 0.05, dx: size * 0.012, dy: size * 0.03 } : null;
  const [defs, body] = material(b, { ...m, shadow: s });
  return { dir: 'skin', name, w: size, h: size, kind: 'image', svg: svgDoc(size, size, body, defs) };
}

function glyph(name: string, inner: string, size = 192): Piece {
  return { dir: 'skin', name, w: size, h: size, kind: 'image', svg: svgDoc(size, size, `<g fill="#fff" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`) };
}

/** 白色平面图标（放在白色容器里时界面会染色）：192×192，线宽 22 */
function glyphs(): Piece[] {
  const s = 'fill="none"';
  return [
    glyph('f_g_back', `<path d="M118 42 L62 96 L118 150" ${s} stroke-width="26"/>`),
    glyph('f_g_x', `<path d="M54 54 L138 138 M138 54 L54 138" ${s} stroke-width="28"/>`),
    glyph('f_g_plus', `<path d="M96 40 V152 M40 96 H152" ${s} stroke-width="30"/>`),
    glyph(
      'f_g_gear',
      `${Array.from({ length: 8 }, (_, i) => `<rect x="84" y="18" width="24" height="40" rx="6" transform="rotate(${i * 45} 96 96)" stroke="none"/>`).join('')}<circle cx="96" cy="96" r="52" stroke="none"/><circle cx="96" cy="96" r="20" fill="#000" fill-opacity="0" stroke="none"/><circle cx="96" cy="96" r="22" fill="none" stroke="#000" stroke-opacity="0.0"/>`,
    ),
    glyph('f_g_video', `<rect x="26" y="56" width="104" height="80" rx="18" stroke="none"/><path d="M134 88 L170 64 V128 L134 104 Z" stroke-width="8"/>`),
    glyph('f_g_music', `<path d="M78 136 V48 L150 34 V118" ${s} stroke-width="18"/><ellipse cx="62" cy="140" rx="26" ry="20" stroke="none"/><ellipse cx="134" cy="124" rx="26" ry="20" stroke="none"/>`),
    glyph('f_g_sound', `<path d="M34 74 H66 L104 42 V150 L66 118 H34 Z" stroke-width="10"/><path d="M124 70 Q144 96 124 122 M140 52 Q172 96 140 140" ${s} stroke-width="16"/>`),
    glyph('f_g_vibrate', `<rect x="64" y="34" width="64" height="124" rx="14" stroke="none"/><path d="M40 62 L28 80 L40 98 L28 116 L40 134 M152 62 L164 80 L152 98 L164 116 L152 134" ${s} stroke-width="12"/>`),
    glyph('f_g_globe', `<circle cx="96" cy="96" r="62" ${s} stroke-width="16"/><ellipse cx="96" cy="96" rx="26" ry="62" ${s} stroke-width="12"/><path d="M38 76 H154 M38 116 H154" ${s} stroke-width="12"/>`),
    glyph('f_g_timer', `<circle cx="96" cy="104" r="58" ${s} stroke-width="18"/><path d="M96 104 V70 M80 30 H112" ${s} stroke-width="18"/>`),
    // 相机（布置的欣赏模式）、眼睛
    glyph('f_g_camera', `<rect x="26" y="58" width="140" height="96" rx="20" stroke="none"/><rect x="66" y="40" width="60" height="28" rx="10" stroke="none"/><circle cx="96" cy="106" r="30" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="12"/>`),
    glyph('f_g_share', `<path d="M96 116 V34 M62 66 L96 32 L130 66" ${s} stroke-width="20"/><path d="M58 92 H44 V160 H148 V92 H134" ${s} stroke-width="18"/>`),
    glyph('f_check_white', `<path d="M48 100 L82 132 L146 62" ${s} stroke-width="28"/>`),
  ];
}

/** 粒子和特效用的白图（运行时染色）：全部白色，靠透明度出形状 */
function fxTextures(): Piece[] {
  const out: Piece[] = [];
  const img = (name: string, w: number, h: number, body: string, defs = ''): Piece => ({ dir: 'kit', name, w, h, kind: 'image', svg: svgDoc(w, h, body, defs) });
  out.push(img('white', 24, 24, '<rect width="24" height="24" fill="#fff"/>'));
  out.push(img('circle_white', 192, 192, '<circle cx="96" cy="96" r="92" fill="#fff"/>'));
  out.push(img('round_white', 192, 192, rrect(4, 4, 184, 184, 48, 'fill="#fff"')));
  out.push(img('confetti', 48, 72, rrect(2, 2, 44, 68, 6, 'fill="#fff"')));
  out.push(
    img('fx_glow', 256, 256, '<circle cx="128" cy="128" r="128" fill="url(#g)"/>', '<radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'),
  );
  out.push(img('fx_ring', 256, 256, '<circle cx="128" cy="128" r="112" fill="none" stroke="#fff" stroke-width="18"/><circle cx="128" cy="128" r="112" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="34" filter="url(#b)"/>', blurFilter('b', 10)));
  out.push(
    img(
      'fx_spark',
      128,
      128,
      '<circle cx="64" cy="64" r="34" fill="url(#g)"/><path d="M64 4 Q68 60 124 64 Q68 68 64 124 Q60 68 4 64 Q60 60 64 4 Z" fill="#fff"/>',
      '<radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>',
    ),
  );
  // 五角星（星级落定、奖励到账的小星星）
  const star = (cx: number, cy: number, R: number, r: number): string => {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 ? r : R;
      pts.push(`${f(cx + Math.cos(a) * k)},${f(cy + Math.sin(a) * k)}`);
    }
    return `M${pts.join(' L')} Z`;
  };
  out.push(img('fx_star', 128, 128, `<path d="${star(64, 68, 60, 26)}" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>`));
  // 碎屑：灰度小方块（顶面亮、下沿暗），染色后仍有立体感
  out.push(
    img(
      'fx_debris',
      64,
      64,
      `${rrect(4, 12, 56, 48, 12, 'fill="#9a9a9a"')}${rrect(4, 4, 56, 48, 12, 'fill="url(#g)"')}${rrect(10, 9, 22, 9, 4, 'fill="#fff" fill-opacity="0.7"')}`,
      '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d8d8d8"/></linearGradient>',
    ),
  );
  out.push(img('fx_dust', 128, 128, '<circle cx="64" cy="64" r="56" fill="#fff" filter="url(#b)"/>', blurFilter('b', 18)));
  // 放射光（开奖、宝箱后面慢转）
  const rays = Array.from({ length: 12 }, (_, i) => `<path d="M256 256 L${f(256 + Math.cos(((i * 30 - 6) * Math.PI) / 180) * 256)} ${f(256 + Math.sin(((i * 30 - 6) * Math.PI) / 180) * 256)} L${f(256 + Math.cos(((i * 30 + 6) * Math.PI) / 180) * 256)} ${f(256 + Math.sin(((i * 30 + 6) * Math.PI) / 180) * 256)} Z"/>`).join('');
  out.push(img('fx_rays', 512, 512, `<g fill="url(#g)">${rays}</g>`, '<radialGradient id="g" cx="256" cy="256" r="256" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'));
  out.push(img('fx_beam', 192, 512, '<rect width="192" height="512" fill="url(#g)"/>', '<linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'));
  // 扫光：一条斜的亮带（结算卡片每 2 秒扫一次）
  out.push(img('fx_sweep', 128, 256, '<path d="M48 0 H96 L80 256 H32 Z" fill="url(#g)"/>', '<linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'));
  out.push(img('tab_divider', 12, 240, '<rect x="4" y="10" width="4" height="220" rx="2" fill="#fff" fill-opacity="0.6"/>'));
  out.push(
    img(
      'ic_lock',
      192,
      192,
      `<path d="M64 88 V64 A32 32 0 0 1 128 64 V88" fill="none" stroke="#7a8597" stroke-width="20"/>${rrect(40, 84, 112, 88, 22, 'fill="url(#g)"')}<circle cx="96" cy="122" r="12" fill="#4d5668"/><rect x="90" y="124" width="12" height="26" rx="5" fill="#4d5668"/>`,
      '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd76a"/><stop offset="1" stop-color="#e09b16"/></linearGradient>',
    ),
  );
  return out;
}

/** 全部界面部件 */
export function skinPieces(t: Theme): Piece[] {
  const P = t.palette;
  const out: Piece[] = [];
  const BTN: [string, ButtonColor][] = [
    ['green', 'green'],
    ['blue', 'blue'],
    ['amber', 'yellow'],
    ['red', 'red'],
    ['gray', 'gray'],
    ['purple', 'purple'],
  ];
  for (const [n, c] of BTN) out.push(...plate(t, `j_btn_${n}`, themed(t, t.buttons[c], PLATE_H, { side: buttonSide(t.buttons[c]) }), { withFace: true }));
  // 标题牌、彩带、难度小牌子：凸起的三宫格
  out.push(...plate(t, 'f_plate_blue', themed(t, t.buttons.blue, PLATE_H, { side: buttonSide(t.buttons.blue) })));
  out.push(...plate(t, 'f_ribbon', themed(t, t.buttons.red, PLATE_H, { side: buttonSide(t.buttons.red), thick: PLATE_H * 0.16 }), { r: PLATE_H * 0.18 }));
  out.push(...plate(t, 'f_tag_hard', themed(t, t.buttons.red, PLATE_H, { side: buttonSide(t.buttons.red) })));
  out.push(...plate(t, 'f_tag_boss', themed(t, t.buttons.purple, PLATE_H, { side: buttonSide(t.buttons.purple) })));
  // 顶栏胶囊、局内道具托盘：主题 hud 是深色 → 半透明深色、内圈一道亮边；浅色（糖果屋的奶油胶囊）→ 几乎不透明、内圈一道深一档的边
  const hudLight = luma(P.hud) > 160;
  if (hudLight) {
    out.push(plateSunken('f_dock', P.hud, 0.94, 0.05, shade(P.hud, -0.2)));
    out.push(plateSunken('f_hud', P.hud, 0.96, 0.05, shade(P.hud, -0.2)));
  } else {
    out.push(plateSunken('f_dock', P.hud, 0.82, 0.32, shade(P.hud, 0.5)));
    out.push(plateSunken('f_hud', P.hud, 0.7, 0.3, shade(P.hud, 0.45)));
  }
  // 进度条：两种槽 + 填充（填充是凸起有光泽的胶囊）；浅色 hud 的槽取内嵌格子和面板边的中间色，不然和奶油底分不开
  out.push(plateSunken('f_bar_track', hudLight ? mix(P.inset, P.panelEdge, 0.45) : P.hud, 0.85, 0.35));
  out.push(plateSunken('f_bar_track_light', mix(P.inset, P.panelEdge, 0.35), 1, 0.22));
  const bar = (name: string, c: string): Piece => plate(t, name, themed(t, c, PLATE_H, { thick: PLATE_H * 0.08, shadow: null, gloss: t.shape.highlight.gloss * 1.2, rim: 4 }), { r: PLATE_H / 2 })[0];
  out.push(bar('f_bar_green', t.buttons.green), bar('f_bar_yellow', t.buttons.yellow), bar('f_bar_blue', t.buttons.blue), bar('f_bar_purple', t.buttons.purple));
  // 容器：弹窗（大软影子、厚下沿）、卡片、内嵌格子
  const popupM = themed(t, P.panel, 150, { side: P.panelEdge, gloss: 0, soft: 0, dot: 0, rim: 3 });
  popupM.shadow = { blur: 46, dx: 6, dy: 22, alpha: Math.min(0.5, t.shape.shadow.alpha + 0.12), color: P.shadow };
  popupM.thick = 20;
  out.push(nine(t, 'f_popup', 300, 54, popupM));
  const cardM = themed(t, P.panel, 110, { side: P.panelEdge, gloss: 0, soft: 0, dot: 0, rim: 2 });
  cardM.thick = 12;
  out.push(nine(t, 'f_card', 240, 42, cardM));
  out.push(nine(t, 'f_card_s', 180, 28, { ...cardM, thick: 9 }));
  out.push(nineSunken('f_inset', 180, 30, P.inset, 1, 0.14));
  // 凸起的彩色块：列表行、商品卡、技能键；金色 = 今天能领的那一格
  const blockM = themed(t, t.buttons.blue, 120, { side: buttonSide(t.buttons.blue), gloss: t.shape.highlight.gloss * 0.8 });
  out.push(nine(t, 'f_block', 240, 42, blockM));
  out.push(nine(t, 'f_block_s', 180, 28, { ...blockM, thick: Math.round(blockM.thick * 0.75) }));
  const goldM = themed(t, P.gold, 120, { side: buttonSide(P.gold), gloss: t.shape.highlight.gloss });
  out.push(nine(t, 'f_block_gold', 240, 42, goldM));
  out.push(nine(t, 'f_block_gold_s', 180, 28, { ...goldM, thick: Math.round(goldM.thick * 0.75) }));
  // 暂存格、技能格、半透明白格
  out.push(nineSunken('f_slot', 216, 36, '#FFFFFF', 0.35, 0.25));
  out.push(nineSunken('f_slot_warn', 216, 36, P.bad, 0.45, 0.3));
  out.push(nineSunken('f_skill', 256, 56, hudLight ? P.inset : P.hud, hudLight ? 0.95 : 0.55, hudLight ? 0.1 : 0.3));
  out.push(nineSunken('f_card_glass', 256, 56, '#FFFFFF', 0.28, 0.12));
  // 圆形图标键、关卡圆牌
  out.push(roundKey(t, 'f_key_blue', 256, t.buttons.blue), roundKey(t, 'f_key_green', 256, t.buttons.green), roundKey(t, 'f_key_red', 256, t.buttons.red));
  for (const [n, c] of [
    ['green', t.buttons.green],
    ['blue', t.buttons.blue],
    ['purple', t.buttons.purple],
    ['gray', t.buttons.gray],
    ['orange', t.buttons.yellow],
  ] as const)
    out.push({ ...roundKey(t, `f_node_${n}`, 300, c, 1.3), h: 300 });
  // 头像框：圆环
  for (const [n, c] of [
    ['f_avatar', t.buttons.blue],
    ['f_avatar_gold', P.gold],
  ] as const) {
    const id = nextId('av');
    out.push({
      dir: 'skin',
      name: n,
      w: 256,
      h: 256,
      kind: 'image',
      svg: svgDoc(
        256,
        256,
        `<circle cx="132" cy="138" r="112" fill="${P.shadow}" opacity="0.3" filter="url(#${id}b)"/><circle cx="128" cy="128" r="106" fill="none" stroke="url(#${id})" stroke-width="22"/><circle cx="128" cy="128" r="94" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="3"/>`,
        `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tone(c, 0.35)}"/><stop offset="1" stop-color="${tone(c, -0.3)}"/></linearGradient>${blurFilter(`${id}b`, 10)}`,
      ),
    });
  }
  // 红点、完成对勾
  out.push({ dir: 'skin', name: 'f_dot', w: 96, h: 96, kind: 'image', svg: svgDoc(96, 96, `<circle cx="48" cy="50" r="40" fill="${tone(P.bad, -0.3)}"/><circle cx="48" cy="46" r="38" fill="${P.bad}" stroke="#fff" stroke-width="7"/><ellipse cx="38" cy="32" rx="12" ry="7" fill="#fff" fill-opacity="0.55"/>`) });
  out.push(roundKey(t, 'f_check_disc', 192, P.good));
  // 开关：胶囊槽 + 圆钮
  for (const on of [true, false]) {
    const track = on ? P.good : mix(P.inset, P.panelEdge, 0.6);
    const [d1, b1] = sunken({ x: 6, y: 10, w: 318, h: 137, r: 68 }, track, 1, 0.25);
    const kx = on ? 256 : 74;
    const km = themed(t, '#FFFFFF', 120, { gloss: 0.3 });
    const [d2, b2] = material({ x: kx - 58, y: 20, w: 116, h: 120, r: 58 }, { ...km, shadow: { blur: 10, dx: 2, dy: 5, alpha: 0.3, color: P.shadow } });
    out.push({ dir: 'skin', name: on ? 'f_toggle_on' : 'f_toggle_off', w: 330, h: 157, kind: 'image', svg: svgDoc(330, 157, b1 + b2, d1 + d2) });
  }
  out.push(...glyphs());
  out.push(...fxTextures());
  return out;
}
