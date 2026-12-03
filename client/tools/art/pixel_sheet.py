#!/usr/bin/env python3
"""关卡画：Codex 画的 4×4 造型总图 → 每个造型一张 N 格宽的像素图（docs/level-art.md）。

从喷喷小龙（Dragon Loot）的 pixel_import.py 搬来（2026-12-03），把方块色、输出目录、几行几列改成参数，2D、3D 玩法都能用。

输入：一张总图（纯品红底 #FF00FF，默认 4×4 = 16 格，造型只用游戏的方块色）+ 同名 .json（{"figures": [名字…]}，顺序同图）。
输出：<out>/<名字>_<N>.txt（一行一排，一个字符一格，. = 空），和预览 <总图>_pixels.png（每个造型各个格数并排，看认不认得出）。

做法：
- 每格先找造型的外框；按长边 N 格定格子大小，格子起点试 0、1/4、1/2、3/4 四种偏移，取「每格最纯」的那一种。
- 每个格子里按像素投票：品红算空；其余取最近的方块色（加权 RGB 距离）。造型像素不到一半算空。
  「墨色」（五官、轮廓用的深色）占到格子里造型像素的四成就算墨色，免得小眼睛被投没了。
- 左右大体对称就把左右两格的票合起来再投，结果完全对称。对称要两样都满足：原图像素左右一样的 ≥ 88%（茶壶 0.67、蜜罐带滴 0.81 不算；
  城堡、宫殿、钟楼 0.9 以上），转出的格子左右一样的 ≥ 80%。只看格子会把茶壶在某些格数掰成两边都是壶嘴（Ant Parade 2026-12-03 踩到）。
  个别造型想强制不对称：--asym 名字,名字。
- 不到 3 格的颜色并进它四周最多的颜色；和主体不连着、不到 3 格的碎块去掉。

用法：
  python3 client/tools/art/pixel_sheet.py art/raw/levels/figures_01.png [--sizes 16,20,26] [--out levels/pixel/figures_01]
         [--palette "#E62739,#2E86F5,…"] [--chars "0123456789ab"] [--ink 9] [--grid 4x4] [--asym teapot,train]
  --palette 不给 = config/theme.json 的 pieces；--chars 不给 = 0-9 a-z 依次；--ink 不给 = 最暗的那个颜色
  （Python 依赖：uv run -q --with pillow --with numpy python3 …）
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parent.parent
REPO = CLIENT.parent
CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'
INK = -1


def arg(args: list[str], key: str, default: str | None = None) -> str | None:
    return args[args.index(key) + 1] if key in args else default


def palette(spec: str | None) -> np.ndarray:
    if spec:
        hexes = [h.strip() for h in spec.split(',') if h.strip()]
    else:
        hexes = json.loads((CLIENT / 'assets/resources/config/theme.json').read_text(encoding='utf-8'))['pieces']
    return np.array([[int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)] for h in hexes], dtype=np.float32)


def classify(rgb: np.ndarray, pal: np.ndarray) -> np.ndarray:
    """每个像素 → 方块色编号；品红（底色和它跟造型混出来的边）→ -1"""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    bg = (np.minimum(r, b) - g) > 90
    d = ((rgb[..., None, :] - pal[None, None, :, :]) ** 2 * np.array([2, 4, 3], dtype=np.float32)).sum(-1)
    idx = d.argmin(-1)
    idx[bg] = -1
    return idx


def votes(idx: np.ndarray, x0: float, y0: float, s: float, gw: int, gh: int) -> np.ndarray:
    """格子 (gx, gy) 里各颜色的像素数，最后一维 = 12 色 + 空"""
    out = np.zeros((gh, gw, len(CHARS) + 1), dtype=np.int32)
    H, W = idx.shape
    for gy in range(gh):
        ya, yb = int(round(y0 + gy * s)), int(round(y0 + (gy + 1) * s))
        for gx in range(gw):
            xa, xb = int(round(x0 + gx * s)), int(round(x0 + (gx + 1) * s))
            ya_, yb_, xa_, xb_ = max(0, ya), min(H, yb), max(0, xa), min(W, xb)
            if yb_ <= ya_ or xb_ <= xa_:
                out[gy, gx, -1] = 1
                continue
            cell = idx[ya_:yb_, xa_:xb_].ravel()
            cnt = np.bincount(cell + 1, minlength=len(CHARS) + 1)
            out[gy, gx, :-1] = cnt[1:]
            out[gy, gx, -1] = cnt[0] + (yb - ya) * (xb - xa) - cell.size
    return out


def pick(v: np.ndarray) -> int:
    """一格投票的结果：-1 空，否则颜色编号"""
    solid = v[:-1].sum()
    if solid * 2 < v.sum():
        return -1
    if v[INK] >= 0.4 * solid:
        return INK
    return int(v[:-1].argmax())


def purity(v: np.ndarray) -> float:
    tot = v.sum(-1).astype(np.float32)
    return float((v.max(-1) / np.maximum(1, tot)).mean())


def mirror_share(idx: np.ndarray) -> float:
    """原图里造型像素左右一样的比例（按外框裁）。"""
    ys, xs = np.nonzero(idx >= 0)
    if len(xs) == 0:
        return 0.0
    crop = idx[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    m = crop[:, ::-1]
    both = (crop >= 0) | (m >= 0)
    return float(((crop == m) & both).sum() / max(1, both.sum()))


def grid_of(idx: np.ndarray, n: int, sym: bool = True) -> list[str]:
    ys, xs = np.nonzero(idx >= 0)
    if len(xs) == 0:
        return []
    bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    s = max(bx1 - bx0, by1 - by0) / n
    best = None
    for ox in (0, 0.25, 0.5, 0.75):
        for oy in (0, 0.25, 0.5, 0.75):
            gw = int(np.ceil((bx1 - bx0) / s + ox))
            gh = int(np.ceil((by1 - by0) / s + oy))
            v = votes(idx, bx0 - ox * s, by0 - oy * s, s, gw, gh)
            p = purity(v)
            if best is None or p > best[0]:
                best = (p, v)
    v = best[1]
    gh, gw, _ = v.shape
    raw = np.array([[pick(v[y, x]) for x in range(gw)] for y in range(gh)])
    # 左右大体对称：合并左右两格的票
    mirror = (raw == raw[:, ::-1]).mean()
    if sym and mirror >= 0.8:
        vs = v + v[:, ::-1]
        raw = np.array([[pick(vs[y, x]) for x in range(gw)] for y in range(gh)])
    raw = merge_small(raw)
    raw = drop_islands(raw)
    rows = [''.join('.' if c < 0 else CHARS[c] for c in row) for row in raw]
    return trim(rows)


def neighbours(g: np.ndarray, y: int, x: int):
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < g.shape[0] and 0 <= nx < g.shape[1]:
            yield ny, nx


def merge_small(g: np.ndarray) -> np.ndarray:
    g = g.copy()
    for _ in range(4):
        counts = {c: int((g == c).sum()) for c in set(g.ravel().tolist()) if c >= 0}
        small = [c for c, k in counts.items() if k < 3 and c != INK]
        if not small:
            break
        for c in small:
            for y, x in zip(*np.nonzero(g == c)):
                around = [g[ny, nx] for ny, nx in neighbours(g, y, x) if g[ny, nx] >= 0 and g[ny, nx] != c]
                if around:
                    g[y, x] = max(set(around), key=around.count)
    return g


def drop_islands(g: np.ndarray) -> np.ndarray:
    """和最大一块不连着、不到 3 格的碎块去掉"""
    g = g.copy()
    seen = np.zeros(g.shape, dtype=bool)
    comps = []
    for y in range(g.shape[0]):
        for x in range(g.shape[1]):
            if g[y, x] < 0 or seen[y, x]:
                continue
            stack, cells = [(y, x)], []
            seen[y, x] = True
            while stack:
                cy, cx = stack.pop()
                cells.append((cy, cx))
                for ny, nx in neighbours(g, cy, cx):
                    if g[ny, nx] >= 0 and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            comps.append(cells)
    if not comps:
        return g
    big = max(len(c) for c in comps)
    for c in comps:
        if len(c) < 3 and len(c) < big:
            for y, x in c:
                g[y, x] = -1
    return g


def audit(rows: list[str]) -> tuple[int, int, int]:
    """验收用的三个数（docs/level-art.md 第 2 节）：最大一种颜色占几成（%）、藏色几种（外沿一格都没有的颜色）、不到 4 格的同色小块几个。"""
    g = [r.ljust(max(len(x) for x in rows), '.') for r in rows]
    h, w = len(g), len(g[0])
    cells = [(y, x) for y in range(h) for x in range(w) if g[y][x] != '.']
    if not cells:
        return 0, 0, 0
    count: dict[str, int] = {}
    for y, x in cells:
        count[g[y][x]] = count.get(g[y][x], 0) + 1
    rim = set()
    for y, x in cells:
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if not (0 <= ny < h and 0 <= nx < w) or g[ny][nx] == '.':
                rim.add(g[y][x])
    seen: set = set()
    bits = 0
    for y, x in cells:
        if (y, x) in seen:
            continue
        stack, size = [(y, x)], 0
        seen.add((y, x))
        while stack:
            a, b = stack.pop()
            size += 1
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (a + dy, b + dx)
                if 0 <= q[0] < h and 0 <= q[1] < w and q not in seen and g[q[0]][q[1]] == g[y][x]:
                    seen.add(q)
                    stack.append(q)
        bits += size < 4
    return max(count.values()) * 100 // len(cells), len(set(count) - rim), bits


def trim(rows: list[str]) -> list[str]:
    rows = [r for r in rows]
    while rows and set(rows[0]) == {'.'}:
        rows.pop(0)
    while rows and set(rows[-1]) == {'.'}:
        rows.pop()
    if not rows:
        return rows
    w = len(rows[0])
    l = next(x for x in range(w) if any(r[x] != '.' for r in rows))
    r = max(x for x in range(w) if any(rr[x] != '.' for rr in rows))
    return [row[l:r + 1] for row in rows]


def preview(grids: dict[str, dict[int, list[str]]], pal: np.ndarray, path: Path) -> None:
    sizes = sorted({n for g in grids.values() for n in g})
    cell = 180
    img = Image.new('RGB', (cell * len(sizes) + 10, cell * len(grids) + 10), (60, 44, 120))
    for row, (name, g) in enumerate(grids.items()):
        for col, n in enumerate(sizes):
            rows = g.get(n)
            if not rows:
                continue
            k = max(1, int((cell - 20) / max(len(rows), len(rows[0]))))
            for y, r in enumerate(rows):
                for x, ch in enumerate(r):
                    if ch == '.':
                        continue
                    c = tuple(int(v) for v in pal[CHARS.index(ch)])
                    x0 = 10 + col * cell + x * k
                    y0 = 10 + row * cell + y * k
                    img.paste(c, (x0, y0, x0 + k - (1 if k > 4 else 0), y0 + k - (1 if k > 4 else 0)))
    img.save(path)


def main() -> None:
    global CHARS, INK
    args = sys.argv[1:]
    if not args or args[0].startswith('-'):
        raise SystemExit(__doc__)
    sheet = Path(args[0])
    sizes = [int(s) for s in (arg(args, '--sizes', '16,20,26') or '').split(',')]
    pal = palette(arg(args, '--palette'))
    CHARS = (arg(args, '--chars') or CHARS)[: len(pal)]
    if len(CHARS) < len(pal):
        raise SystemExit('--chars 比颜色少')
    ink = arg(args, '--ink')
    INK = CHARS.index(ink) if ink else int(pal.sum(-1).argmin())
    cols, rows_n = (int(v) for v in (arg(args, '--grid', '4x4') or '4x4').split('x'))
    out = Path(arg(args, '--out') or (REPO / 'levels/pixel' / sheet.stem))
    asym = set((arg(args, '--asym') or '').split(',')) - {''}
    names = json.loads(sheet.with_suffix('.json').read_text(encoding='utf-8'))['figures']
    im = np.asarray(Image.open(sheet).convert('RGB'), dtype=np.float32)
    H, W, _ = im.shape
    out.mkdir(parents=True, exist_ok=True)
    grids: dict[str, dict[int, list[str]]] = {}
    for i, name in enumerate(names[: cols * rows_n]):
        r, c = divmod(i, cols)
        cell = im[r * H // rows_n:(r + 1) * H // rows_n, c * W // cols:(c + 1) * W // cols]
        idx = classify(cell, pal)
        ms = mirror_share(idx)
        sym = ms >= 0.88 and name not in asym
        grids[name] = {}
        for n in sizes:
            rows = grid_of(idx, n, sym)
            grids[name][n] = rows
            (out / f'{name}_{n}.txt').write_text('\n'.join(rows) + '\n', encoding='utf-8')
        big = grids[name][sizes[-1]]
        if not big:
            print(f'  {name:20s} 这一格是空的')
            continue
        used = sorted({ch for ch in ''.join(big) if ch != '.'})
        cells = sum(1 for ch in ''.join(big) if ch != '.')
        top, hid, bits = audit(big)
        print(f'  {name:20s} {len(big[0])}×{len(big)}（{sizes[-1]} 格）{cells} 块 · 颜色 {"".join(used)} · 最大色 {top}% · 藏色 {hid} · 小碎块 {bits}'
              f' · 原图左右一样 {ms:.2f}{"（按对称转）" if sym else ""}')
    pv = sheet.resolve().with_name(sheet.stem + '_pixels.png')
    preview(grids, pal, pv)
    print(f'✓ {len(grids)} 个造型 × {len(sizes)} 种格数 → {out}；预览 {pv}')


if __name__ == '__main__':
    main()
