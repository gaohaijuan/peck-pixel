// 玩法/关卡数据导入的通用部分（docs/levels-format.md）：读 CSV 数值表、像素图量化成格子、关卡索引。纯逻辑，和具体玩法无关；
// 玩法相关的校验在 GameRules（core/gameplay.ts）里。

import { defaultKind, type LevelKind, type PixelGrid } from '../gameplay';

// ---------------------------------------------------------------- CSV

/**
 * 读 CSV：第一行是列名；# 开头的行是注释；支持双引号括起来的字段（里面可以有逗号、换行，"" 是一个引号）；
 * 空行跳过；数字列保持字符串，由玩法自己转（GameRules.fromParams）。也认制表符分隔（从表格软件直接复制）
 */
export function parseCsv(text: string): { rows: Record<string, string>[]; errors: string[] } {
  const errors: string[] = [];
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const firstLine = src.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('#')) ?? '';
  const sep = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const records: string[][] = [];
  let cur: string[] = [];
  let field = '';
  let quoted = false;
  let lineStart = true;
  let comment = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (lineStart && !quoted) {
      comment = ch === '#';
      lineStart = false;
    }
    if (comment) {
      if (ch === '\n') {
        comment = false;
        lineStart = true;
      }
      continue;
    }
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === sep) {
      cur.push(field);
      field = '';
    } else if (ch === '\n') {
      cur.push(field);
      if (cur.some((c) => c.trim() !== '')) records.push(cur);
      cur = [];
      field = '';
      lineStart = true;
    } else field += ch;
  }
  if (quoted) errors.push('引号没有配对（某个字段开了 " 没关）');
  cur.push(field);
  if (cur.some((c) => c.trim() !== '')) records.push(cur);
  if (records.length === 0) return { rows: [], errors: errors.concat('表是空的') };
  const head = records[0].map((h) => h.trim());
  const dup = head.filter((h, i) => h !== '' && head.indexOf(h) !== i);
  if (dup.length) errors.push(`列名重复：${dup.join(', ')}`);
  const rows: Record<string, string>[] = [];
  records.slice(1).forEach((r, n) => {
    if (r.length > head.length && r.slice(head.length).some((c) => c.trim() !== '')) errors.push(`第 ${n + 2} 行比列名多了 ${r.length - head.length} 格`);
    const o: Record<string, string> = {};
    head.forEach((h, i) => {
      if (h) o[h] = (r[i] ?? '').trim();
    });
    rows.push(o);
  });
  return { rows, errors };
}

/** CSV 的一行转成带类型的值（玩法拿到的是对象）：前后空格去掉、空格子不给，数字列给数字，true/false 给布尔，其余照原样 */
export function typedRow(row: Record<string, string>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, raw] of Object.entries(row)) {
    const v = raw.trim();
    if (v === '') continue;
    if (/^-?\d+(\.\d+)?$/.test(v)) o[k] = Number(v);
    else if (/^(true|false)$/i.test(v)) o[k] = v.toLowerCase() === 'true';
    else o[k] = v;
  }
  return o;
}

// ---------------------------------------------------------------- 像素图

/**
 * RGBA 像素 → 格子：先按 cols × rows 分块，每块取出现最多的颜色（透明 alpha < 128 记为透明）；
 * 再把相近的颜色并成一种（RGB 距离 < merge），调色板按格子数从多到少排。
 * 一个像素一格的像素画直接给原尺寸。
 */
export function quantizePixels(rgba: Uint8Array | number[], width: number, height: number, cols = width, rows = height, merge = 48): PixelGrid {
  const cells: number[] = [];
  const keys: string[] = [];
  const raw: [number, number, number][] = [];
  const keyOf = (r: number, g: number, b: number): string => `${r >> 3},${g >> 3},${b >> 3}`;
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      const x0 = Math.floor((cx * width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / cols));
      const y0 = Math.floor((cy * height) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / rows));
      const votes = new Map<string, { n: number; r: number; g: number; b: number }>();
      let clear = 0;
      let total = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          total++;
          if (rgba[i + 3] < 128) {
            clear++;
            continue;
          }
          const k = keyOf(rgba[i], rgba[i + 1], rgba[i + 2]);
          const v = votes.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
          v.n++;
          v.r += rgba[i];
          v.g += rgba[i + 1];
          v.b += rgba[i + 2];
          votes.set(k, v);
        }
      if (clear * 2 >= total || votes.size === 0) {
        cells.push(-1);
        continue;
      }
      let best: { n: number; r: number; g: number; b: number } | null = null;
      for (const v of Array.from(votes.values())) if (!best || v.n > best.n) best = v;
      const b = best as { n: number; r: number; g: number; b: number };
      const rgb: [number, number, number] = [Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)];
      // 和已有的颜色合并
      let idx = raw.findIndex((c) => Math.hypot(c[0] - rgb[0], c[1] - rgb[1], c[2] - rgb[2]) < merge);
      if (idx < 0) {
        idx = raw.length;
        raw.push(rgb);
        keys.push(keyOf(...rgb));
      }
      cells.push(idx);
    }
  // 按出现次数排序、重新编号
  const counts = raw.map(() => 0);
  for (const c of cells) if (c >= 0) counts[c]++;
  const order = raw.map((_, i) => i).sort((a, b) => counts[b] - counts[a] || a - b);
  const remap = new Map<number, number>();
  order.forEach((old, i) => remap.set(old, i));
  const hex = (c: [number, number, number]): string => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return {
    w: cols,
    h: rows,
    cells: cells.map((c) => (c < 0 ? -1 : (remap.get(c) as number))),
    palette: order.map((old) => ({ hex: hex(raw[old]), count: counts[old] })),
  };
}

// ---------------------------------------------------------------- 关卡索引

export interface LevelIndexEntry {
  id: number;
  kind: LevelKind;
  /** 目标过关率（随手玩） */
  pass?: number;
  mechanics?: string[];
}

/** config/game/levels.json：关卡总数和每关的类型（外壳的选关页、地图、结算按它，不用读每关的文件） */
export interface LevelIndex {
  /** 玩法 id（换了玩法，索引和关卡文件一起换） */
  game: string;
  total: number;
  /** 每几关一个难关、超难关（导入时没写 kind 的关按它排） */
  hardEvery: number;
  bossEvery: number;
  /** 单局时长上限（秒，按机器人步数估）：level-verify 报超标的关 */
  pace: { normal: number; hard: number; boss: number };
  levels: LevelIndexEntry[];
}

/** 索引查一遍：id 从 1 连续、不重复、类型合法 */
export function validateIndex(ix: LevelIndex): string[] {
  const errs: string[] = [];
  if (ix.total !== ix.levels.length) errs.push(`total 是 ${ix.total}，列了 ${ix.levels.length} 关`);
  ix.levels.forEach((l, i) => {
    if (l.id !== i + 1) errs.push(`第 ${i + 1} 项的 id 是 ${l.id}：关卡要从 1 起连续编号`);
    if (!['normal', 'hard', 'boss'].includes(l.kind)) errs.push(`第 ${l.id} 关的 kind 不对：${l.kind}`);
  });
  return errs;
}

/** 把一批新关并进索引（同 id 覆盖）；没写类型的按 hardEvery/bossEvery 排 */
export function mergeIndex(ix: LevelIndex, add: { id: number; kind?: LevelKind; pass?: number; mechanics?: string[] }[]): LevelIndex {
  const byId = new Map<number, LevelIndexEntry>();
  for (const l of ix.levels) byId.set(l.id, l);
  for (const a of add) {
    const e: LevelIndexEntry = { id: a.id, kind: a.kind ?? defaultKind(a.id, ix.hardEvery, ix.bossEvery) };
    if (a.pass !== undefined) e.pass = a.pass;
    if (a.mechanics?.length) e.mechanics = a.mechanics;
    byId.set(a.id, e);
  }
  const levels = Array.from(byId.values()).sort((a, b) => a.id - b.id);
  return { ...ix, total: levels.length, levels };
}

/**
 * 默认的过关率目标（5 档难度，基准 02 第 3b 节）：前 5 关教学（95%）、之后普通 60%→40%、难关 45%→25%、超难 15%
 */
export function defaultTarget(id: number, kind: LevelKind): number {
  if (id <= 5) return 0.95;
  if (kind === 'boss') return 0.15;
  if (kind === 'hard') return id < 10 ? 0.45 : 0.25;
  return id < 10 ? 0.6 : 0.4;
}
