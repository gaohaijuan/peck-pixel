// 运行时的主题（config/theme.json，docs/theme.md）：文字颜色、背景、棋盘、粒子颜色从这里取。部件的图由 ./run.sh theme 按同一张表画好。
import { Color } from 'cc';
import { buttonSide, hexToInt, parseHex, shade, type ButtonColor, type Theme, type ThemePalette } from '../core/theme';

let theme: Theme | null = null;

export function setTheme(t: Theme): void {
  theme = t;
}

export function getTheme(): Theme {
  if (!theme) throw new Error('主题还没读（Boot 里 App.start 之后才有）');
  return theme;
}

export function hasTheme(): boolean {
  return theme !== null;
}

export function col(hex: string, a = 255): Color {
  const [r, g, b] = parseHex(hex);
  return new Color(r, g, b, a);
}

/** 调色板里的一个颜色 */
export function pal(k: keyof ThemePalette, a = 255): Color {
  return col(getTheme().palette[k], a);
}

export function btnColor(c: ButtonColor): Color {
  return col(getTheme().buttons[c]);
}

/** 按钮字下面那道实色（= 按钮侧面颜色） */
export function btnDepth(c: ButtonColor): Color {
  return col(buttonSide(getTheme().buttons[c]));
}

/** 玩法元素颜色（示例玩法方块、目标图标、碎屑） */
export function pieceColor(i: number): Color {
  const p = getTheme().pieces;
  return col(p[((i % p.length) + p.length) % p.length]);
}

export function pieceInt(i: number): number {
  const p = getTheme().pieces;
  return hexToInt(p[((i % p.length) + p.length) % p.length]);
}

export function confettiInts(): number[] {
  return getTheme().confetti.map(hexToInt);
}

export function lighter(hex: string, k: number): Color {
  return col(shade(hex, k));
}

/** 0xRRGGBB → Color */
export function intCol(n: number, a = 255): Color {
  return new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, a);
}
