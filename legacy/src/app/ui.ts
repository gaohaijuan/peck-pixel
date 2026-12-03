// 极简的“即时模式”界面:每一帧一边画一边登记“这块地方点了会怎样”。
// 没有控件树、没有 DOM,所以网页和微信小游戏用的是同一套代码。

import type { PointerKind } from '../platform/types.ts';
import type { Rect } from './draw.ts';

type Region = { id: string; r: Rect; onTap: () => void; layer: number };

export class Ui {
  private regions: Region[] = [];
  private nextRegions: Region[] = [];
  private layer = 0;
  private down: string | null = null;
  /** 最近一次按下的位置,给调试和引导用 */
  px = 0;
  py = 0;

  /** 一帧开始 */
  begin(): void {
    this.nextRegions = [];
    this.layer = 0;
  }

  /** 一帧结束:这一帧登记的区域生效 */
  end(): void {
    this.regions = this.nextRegions;
  }

  /** 之后登记的区域盖在之前的上面,并且挡住下面所有区域(弹窗用) */
  pushModal(): void {
    this.layer++;
  }

  hit(id: string, r: Rect, onTap: () => void): void {
    this.nextRegions.push({ id, r, onTap, layer: this.layer });
  }

  isDown(id: string): boolean {
    return this.down === id;
  }

  private find(x: number, y: number): Region | null {
    let top = 0;
    for (const g of this.regions) top = Math.max(top, g.layer);
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const g = this.regions[i];
      if (g.layer === top && x >= g.r.x && x <= g.r.x + g.r.w && y >= g.r.y && y <= g.r.y + g.r.h) return g;
    }
    return null;
  }

  pointer(kind: PointerKind, x: number, y: number): void {
    this.px = x;
    this.py = y;
    const g = this.find(x, y);
    if (kind === 'down') this.down = g?.id ?? null;
    else if (kind === 'up') {
      const id = this.down;
      this.down = null;
      if (g && g.id === id) g.onTap();
    } else if (this.down && g?.id !== this.down) this.down = null; // 手指滑出去了,不算点击
  }
}
