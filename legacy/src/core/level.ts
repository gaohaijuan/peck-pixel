import { TRAY_COLS } from './config.ts';
import type { CrateDef, LevelDef } from './types.ts';

/** LevelDef 解析后的形态:颜色换成编号(1 起),画换成一维数组。 */
export type Compiled = {
  def: LevelDef;
  w: number;
  h: number;
  /** colors[编号] = '#rrggbb';colors[0] 不用 */
  colors: string[];
  /** keys[编号] = 调色板里的字符 */
  keys: string[];
  cells: Uint8Array;
  ice: Uint8Array;
  /** 每种颜色一共要搬几次 */
  bites: number[];
};

export function compileLevel(def: LevelDef): Compiled {
  const keys = ['.', ...Object.keys(def.palette)];
  const colors = ['', ...Object.values(def.palette)];
  const h = def.art.length;
  const w = def.art[0].length;
  const cells = new Uint8Array(w * h);
  const ice = new Uint8Array(w * h);
  const bites = new Array<number>(keys.length).fill(0);
  for (let y = 0; y < h; y++) {
    const row = def.art[y];
    if (row.length !== w) throw new Error(`第 ${def.id} 关:art 第 ${y + 1} 行长度是 ${row.length},应为 ${w}`);
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const c = keys.indexOf(ch);
      if (c < 1) throw new Error(`第 ${def.id} 关:art 第 ${y + 1} 行出现了调色板里没有的字符 "${ch}"`);
      cells[y * w + x] = c;
      const frozen = def.ice?.[y]?.[x] === '#';
      if (frozen) ice[y * w + x] = 1;
      bites[c] += frozen ? 2 : 1;
    }
  }
  return { def, w, h, colors, keys, cells, ice, bites };
}

/** 检查托盘和画对不对得上。返回问题列表,空数组表示没问题。 */
export function validateLevel(def: LevelDef): string[] {
  const errs: string[] = [];
  let lv: Compiled;
  try {
    lv = compileLevel(def);
  } catch (e) {
    return [(e as Error).message];
  }
  if (!def.aha?.trim()) errs.push('缺少顿悟点 aha');
  const tray = def.tray;
  if (!tray) return [...errs, '缺少托盘 tray(先运行 npm run levels 生成)'];
  if (tray.length !== TRAY_COLS) errs.push(`托盘应有 ${TRAY_COLS} 列,实际 ${tray.length} 列`);

  const sum = new Array<number>(lv.keys.length).fill(0);
  const chains = new Map<number, { col: number; row: number }[]>();
  tray.forEach((col, ci) =>
    col.forEach((cr: CrateDef, ri) => {
      const c = lv.keys.indexOf(cr.c);
      if (c < 1) errs.push(`第 ${ci + 1} 列第 ${ri + 1} 排:颜色 "${cr.c}" 不在调色板里`);
      else sum[c] += cr.n;
      if (!(cr.n > 0)) errs.push(`第 ${ci + 1} 列第 ${ri + 1} 排:数字必须大于 0`);
      if (cr.chain) {
        if (!chains.has(cr.chain)) chains.set(cr.chain, []);
        chains.get(cr.chain)!.push({ col: ci, row: ri });
      }
    }),
  );
  for (let c = 1; c < lv.keys.length; c++) {
    if (sum[c] !== lv.bites[c]) errs.push(`颜色 "${lv.keys[c]}":画上要搬 ${lv.bites[c]} 块,托盘里一共 ${sum[c]} 只`);
  }
  for (const [id, ps] of chains) {
    if (ps.length !== 2) errs.push(`连体盒 ${id}:必须正好两个盒子`);
    else if (Math.abs(ps[0].col - ps[1].col) !== 1 || ps[0].row !== ps[1].row) errs.push(`连体盒 ${id}:两个盒子必须在相邻两列的同一排`);
  }
  return errs;
}
