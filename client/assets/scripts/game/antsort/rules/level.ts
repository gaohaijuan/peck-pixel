// 关卡 → 运行时形态（颜色换成编号、画换成一维数组），和关卡自检。纯逻辑。
import { rc } from './config';
import { CHARS, N_COLORS, type AntLevel, type CrateDef } from './types';

export interface Compiled {
  def: AntLevel;
  w: number;
  h: number;
  /** keys[编号] = 颜色字符；keys[0] = '.' */
  keys: string[];
  /** 颜色编号的个数 + 1（数组长度用） */
  colors: { length: number };
  cells: Uint8Array;
  ice: Uint8Array;
  /** 每种颜色一共要搬几口 */
  bites: number[];
}

const KEYS = ['.'].concat(CHARS.split(''));

export function colorOf(ch: string): number {
  return KEYS.indexOf(ch);
}

export function compileLevel(def: AntLevel): Compiled {
  const h = def.art.length;
  const w = h ? def.art[0].length : 0;
  const cells = new Uint8Array(w * h);
  const ice = new Uint8Array(w * h);
  const bites = new Array<number>(N_COLORS + 1).fill(0);
  for (let y = 0; y < h; y++) {
    const row = def.art[y];
    if (row.length !== w) throw new Error(`第 ${def.id} 关：art 第 ${y + 1} 行长 ${row.length}，应为 ${w}`);
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const c = KEYS.indexOf(ch);
      if (c < 1) throw new Error(`第 ${def.id} 关：art 第 ${y + 1} 行有不认识的颜色字符 "${ch}"（只能用 ${CHARS} 和 .）`);
      cells[y * w + x] = c;
      const frozen = def.ice?.[y]?.[x] === '#';
      if (frozen) ice[y * w + x] = 1;
      bites[c] += frozen ? 2 : 1;
    }
  }
  return { def, w, h, keys: KEYS, colors: { length: N_COLORS + 1 }, cells, ice, bites };
}

/** 托盘和画对不对得上；空数组 = 没问题 */
export function validateLevel(def: AntLevel): string[] {
  const errs: string[] = [];
  let lv: Compiled;
  try {
    lv = compileLevel(def);
  } catch (e) {
    return [(e as Error).message];
  }
  if (!lv.w || !lv.h) errs.push('画是空的');
  const tray = def.tray;
  if (!Array.isArray(tray)) return errs.concat('缺托盘 tray');
  if (tray.length !== rc().trayCols) errs.push(`托盘应有 ${rc().trayCols} 列，实际 ${tray.length} 列`);
  const sum = new Array<number>(N_COLORS + 1).fill(0);
  const chains = new Map<number, { col: number; row: number }[]>();
  tray.forEach((col, ci) =>
    col.forEach((cr: CrateDef, ri) => {
      const c = KEYS.indexOf(cr.c);
      if (c < 1) errs.push(`第 ${ci + 1} 列第 ${ri + 1} 排：颜色 "${cr.c}" 不认识`);
      else sum[c] += cr.n;
      if (!(cr.n > 0) || Math.floor(cr.n) !== cr.n) errs.push(`第 ${ci + 1} 列第 ${ri + 1} 排：数字必须是正整数`);
      if (cr.chain) {
        const list = chains.get(cr.chain) ?? [];
        list.push({ col: ci, row: ri });
        chains.set(cr.chain, list);
      }
    }),
  );
  for (let c = 1; c <= N_COLORS; c++) {
    if (sum[c] !== lv.bites[c]) errs.push(`颜色 "${KEYS[c]}"：画上要搬 ${lv.bites[c]} 口，托盘里一共 ${sum[c]} 只`);
  }
  chains.forEach((ps, id) => {
    if (ps.length !== 2) errs.push(`连体盒 ${id}：必须正好两个盒子`);
    else if (Math.abs(ps[0].col - ps[1].col) !== 1 || ps[0].row !== ps[1].row) errs.push(`连体盒 ${id}：两个盒子必须在相邻两列的同一排`);
  });
  return errs;
}

/** 这一关用了几种颜色 */
export function colorsUsed(def: AntLevel): number {
  const set = new Set<string>();
  for (const row of def.art) for (const ch of row) if (ch !== '.') set.add(ch);
  return set.size;
}
