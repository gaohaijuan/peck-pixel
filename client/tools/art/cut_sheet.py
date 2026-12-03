#!/usr/bin/env python3
"""把 Codex 出的整张图（几行几列、纯色底）切成一张张透明底的小图（docs/03 第 5 节）。

用法:
  python3 client/tools/art/cut_sheet.py 图 行 列 底色 输出目录 名字1,名字2,... [--size 192] [--fill 0.92] [--width]

- 底色：white 或 magenta（或 #RRGGBB）。从每格的边上往里找和底色接近的像素当背景（只认和边连着的，
  花里面的白色高光不会被挖掉），边缘一圈按底色把颜色还原出来、做半透明，不用硬阈值抠图。
- --size 输出的正方形边长；--fill 东西占多大（最长边 / 边长）。默认同一张图按同一个比例缩放；--each 每个单独缩放（花：外径完全一样）。
- --width：不做成正方形，按宽 size 等比缩放（花盆用）。
- --bottom：贴底摆（脚落在同一条线上，离底边留 (1 − fill) / 2）；正面、背面两张图换着用的角色用，转身时脚不跳。
- --holes：被东西包住的底色也挖掉（梯子格、绳圈中间）；--keep 0.02：去掉格子边上邻格的碎片。
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def parse_color(s: str) -> np.ndarray:
    named = {"white": "#FFFFFF", "magenta": "#FF00FF"}
    s = named.get(s, s).lstrip("#")
    return np.array([int(s[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def background(cell: np.ndarray, bg: np.ndarray, tol: float) -> np.ndarray:
    """和格子边连着、颜色接近底色的像素（漫水填充，用反复膨胀实现）"""
    near = np.linalg.norm(cell - bg, axis=2) < tol
    seed = np.zeros_like(near)
    seed[0, :] = near[0, :]
    seed[-1, :] = near[-1, :]
    seed[:, 0] = near[:, 0]
    seed[:, -1] = near[:, -1]
    while True:
        grown = seed.copy()
        grown[1:, :] |= seed[:-1, :]
        grown[:-1, :] |= seed[1:, :]
        grown[:, 1:] |= seed[:, :-1]
        grown[:, :-1] |= seed[:, 1:]
        grown &= near
        if (grown == seed).all():
            return seed
        seed = grown


def islands(mask: np.ndarray, keep: float) -> np.ndarray:
    """只留面积不小于最大一块 keep 倍的连通块（去掉格子边上邻格的碎片）"""
    h, w = mask.shape
    label = np.zeros((h, w), dtype=np.int32)
    sizes = [0]
    for y0, x0 in zip(*np.nonzero(mask)):
        if label[y0, x0]:
            continue
        n = len(sizes)
        stack = [(y0, x0)]
        label[y0, x0] = n
        cnt = 0
        while stack:
            y, x = stack.pop()
            cnt += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not label[yy, xx]:
                    label[yy, xx] = n
                    stack.append((yy, xx))
        sizes.append(cnt)
    big = max(sizes)
    ok = np.array([s >= big * keep for s in sizes])
    ok[0] = False
    return ok[label]


def cut(cell: np.ndarray, bg: np.ndarray, tol: float, holes: bool = False, keep: float = 0) -> Image.Image:
    # holes：被东西包住的底色也挖掉（底色是品红、东西里没有这个颜色时用）
    bgmask = np.linalg.norm(cell - bg, axis=2) < tol if holes else background(cell, bg, tol)
    if keep > 0:
        bgmask = ~islands(~bgmask, keep)
    fg = Image.fromarray(((~bgmask) * 255).astype(np.uint8))
    # 边缘柔化：前景往外糊一像素当 alpha；里面两像素以内保持不透明
    soft = np.asarray(fg.filter(ImageFilter.GaussianBlur(1.0)), dtype=np.float32) / 255
    core = np.asarray(fg.filter(ImageFilter.MinFilter(5)), dtype=np.float32) / 255
    a = np.maximum(soft, core)
    a = np.where(bgmask & (soft < 0.5), soft * 0.6, a)
    # 半透明的边：按底色把颜色还原（c = a·fg + (1 − a)·bg）
    safe = np.maximum(a, 0.05)[..., None]
    rgb = np.clip((cell - (1 - a[..., None]) * bg) / safe, 0, 255)
    rgb = np.where(a[..., None] >= 0.999, cell, rgb)
    out = np.dstack([rgb, a * 255]).astype(np.uint8)
    img = Image.fromarray(out, "RGBA")
    box = img.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    return img.crop(box) if box else img


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("rows", type=int)
    ap.add_argument("cols", type=int)
    ap.add_argument("bg")
    ap.add_argument("out")
    ap.add_argument("names")
    ap.add_argument("--size", type=int, default=192)
    ap.add_argument("--fill", type=float, default=0.92)
    ap.add_argument("--tol", type=float, default=60)
    ap.add_argument("--width", action="store_true")
    ap.add_argument("--each", action="store_true", help="每个单独缩放到占满 fill（花：外径完全一样）")
    ap.add_argument("--holes", action="store_true", help="被包住的底色也挖掉")
    ap.add_argument("--bottom", action="store_true", help="贴底摆：脚在同一条线上")
    ap.add_argument("--keep", type=float, default=0, help="去掉面积小于最大一块这么多倍的碎片，如 0.02")
    a = ap.parse_args()
    src = np.asarray(Image.open(a.sheet).convert("RGB"), dtype=np.float32)
    bg = parse_color(a.bg)
    names = a.names.split(",")
    h, w = src.shape[:2]
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    pieces = []
    for r in range(a.rows):
        for c in range(a.cols):
            i = r * a.cols + c
            if i >= len(names) or not names[i]:
                continue
            y0, y1 = round(r * h / a.rows), round((r + 1) * h / a.rows)
            x0, x1 = round(c * w / a.cols), round((c + 1) * w / a.cols)
            pieces.append((names[i], cut(src[y0:y1, x0:x1], bg, a.tol, a.holes, a.keep)))
    # 同一张图里的东西按同一个比例缩放：最大的那个占满 fill，其余按原来的大小比例（花的外径本来就一样大）
    big = max(max(p.size) for _, p in pieces) if not a.width else max(p.size[0] for _, p in pieces)
    k = a.size * a.fill / big
    for name, p in pieces:
        kk = a.size * a.fill / max(p.size) if a.each else k
        pw, ph = max(1, round(p.size[0] * kk)), max(1, round(p.size[1] * kk))
        p = p.resize((pw, ph), Image.LANCZOS)
        if a.width:
            canvas = Image.new("RGBA", (a.size, ph + 4), (0, 0, 0, 0))
            canvas.alpha_composite(p, ((a.size - pw) // 2, 2))
        else:
            canvas = Image.new("RGBA", (a.size, a.size), (0, 0, 0, 0))
            y = a.size - ph - round(a.size * (1 - a.fill) / 2) if a.bottom else (a.size - ph) // 2
            canvas.alpha_composite(p, ((a.size - pw) // 2, y))
        canvas.save(out / f"{name}.png")
        print(f"{name}.png {canvas.size}")


if __name__ == "__main__":
    main()
