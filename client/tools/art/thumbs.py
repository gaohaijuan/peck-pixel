#!/usr/bin/env python3
"""章节背景的缩略图：地图上的章节卡只有 330×470，用整张 1024×1536 的背景太占内存（6 张解开约 36 MB）。
从 resources/ui/bg/chapter_*.jpg 缩到 512×768（Lanczos、线性空间），存 resources/ui/bg/thumb/chapter_*.jpg。
换了章节背景要重跑：python3 client/tools/art/thumbs.py，再 ./run.sh meta
"""
from pathlib import Path

import numpy as np
from PIL import Image

BG = Path(__file__).resolve().parents[2] / 'assets/resources/ui/bg'
W, H = 512, 768


def lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def main() -> None:
    out = BG / 'thumb'
    out.mkdir(exist_ok=True)
    for src in sorted(BG.glob('chapter_*.jpg')):
        a = lin(np.asarray(Image.open(src).convert('RGB'), dtype=np.float64) / 255.0)
        ch = [np.asarray(Image.fromarray(a[..., i].astype(np.float32), 'F').resize((W, H), Image.LANCZOS)) for i in range(3)]
        img = Image.fromarray((srgb(np.stack(ch, -1)) * 255 + 0.5).astype(np.uint8), 'RGB')
        img.save(out / src.name, quality=85, optimize=True, progressive=True)
        print('  ', out / src.name)


if __name__ == '__main__':
    main()
