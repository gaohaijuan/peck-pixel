"""Play 商店竖图（开发基准 03 第 9 节，2026-12-01 新规则）：游戏里截的真实画面（约 78% 面积）+ 上方一条大标题
+ 少量游戏自带的金币/闪光。输出 1080x1920 RGB PNG。
真实画面用 tools/store/capture/ 的脚本在 win-orca 无界面 Edge 里按 540x960 @2x（9:16 手机）截，放 art/raw/store-v4/src/。
标题字体：英文 Lilita One（OFL，许可放在同目录），中日韩用游戏原字体。
用法：uv run --with pillow python tools/store/compose_posters.py tools/store/posters_en.json art/raw/store-v4/en
"""
import json, sys, math, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ROOT = os.path.join(REPO, 'client/assets/resources/ui') + '/'
HERE = os.path.join(REPO, 'art/raw/store-v4')
W, H = 1080, 1920
CARD_X, CARD_W = 14, 1052
CARD_TOP, CARD_BOTTOM = 306, 1836
BROWN = (92, 46, 14)


def load(p):
    return Image.open(p).convert('RGBA')


def background():
    bg = load(ROOT + 'bg/home.jpg')
    s = max(W / bg.width, H / bg.height)
    bg = bg.resize((math.ceil(bg.width * s), math.ceil(bg.height * s)), Image.LANCZOS)
    bg = bg.crop(((bg.width - W) // 2, 0, (bg.width - W) // 2 + W, H))
    bg = bg.filter(ImageFilter.GaussianBlur(14))
    tint = Image.new('RGBA', (W, H), (255, 236, 196, 70))
    bg.alpha_composite(tint)
    # 上方稍亮，衬标题
    grad = Image.new('L', (1, H))
    for y in range(H):
        grad.putpixel((0, y), int(max(0, 120 - y * 0.25)))
    glow = Image.new('RGBA', (W, H), (255, 250, 230, 255))
    glow.putalpha(grad.resize((W, H)))
    bg.alpha_composite(glow)
    return bg


def rounded_mask(size, r):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=255)
    return m


def card(canvas, shot_path, crop):
    sh = load(shot_path)
    x0, y0, x1, y1 = crop
    sh = sh.crop((x0, y0, x1, y1))
    cw, chh = CARD_W, CARD_BOTTOM - CARD_TOP
    s = min(cw / sh.width, chh / sh.height)
    sh = sh.resize((round(sh.width * s), round(sh.height * s)), Image.LANCZOS)
    cw, chh = sh.size
    cx = (W - cw) // 2
    border = 10
    r = 46
    # 投影
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((cx - border, CARD_TOP - border + 14, cx + cw + border, CARD_TOP + chh + border + 14), r + border, fill=(70, 35, 5, 110))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(16)))
    frame = Image.new('RGBA', (cw + 2 * border, chh + 2 * border), (255, 248, 232, 255))
    canvas.paste(frame, (cx - border, CARD_TOP - border), rounded_mask(frame.size, r + border))
    canvas.paste(sh, (cx, CARD_TOP), rounded_mask(sh.size, r))
    return (cx, CARD_TOP, cx + cw, CARD_TOP + chh)


def fit_font(lines, path, max_w, size):
    while size > 60:
        f = ImageFont.truetype(path, size)
        if all(f.getlength(l) <= max_w for l in lines):
            return f
        size -= 4
    return ImageFont.truetype(path, size)


_CMAPS = {}


def check_glyphs(lines, font_path):
    """标题里每个字都要在字体里（缺字会画成方框）；不换行空格按普通空格画"""
    from fontTools.ttLib import TTFont
    if font_path not in _CMAPS:
        _CMAPS[font_path] = TTFont(font_path).getBestCmap()
    cmap = _CMAPS[font_path]
    lines = [l.replace('\u00a0', ' ') for l in lines]
    miss = sorted({ch for l in lines for ch in l if ord(ch) not in cmap and ch != ' '})
    if miss:
        raise SystemExit(f'{os.path.basename(font_path)} 缺字: {"".join(miss)}')
    return lines


def headline(canvas, lines, font_path, size):
    lines = check_glyphs(lines, font_path)
    f = fit_font(lines, font_path, 830, size)
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * 0.98)
    total = lh * len(lines)
    top = 50 + (CARD_TOP - 50 - 30 - total) // 2
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    stroke = max(10, f.size // 9)
    for i, l in enumerate(lines):
        y = top + i * lh
        d.text((W / 2, y), l, font=f, anchor='mt', fill=BROWN, stroke_width=stroke, stroke_fill=BROWN)
    # 柔和投影
    sh = layer.copy()
    sh = Image.new('RGBA', (W, H), (60, 25, 0, 0))
    sh.putalpha(layer.getchannel('A').point(lambda a: a * 0.45))
    sh = ImageChops.offset(sh, 0, 10).filter(ImageFilter.GaussianBlur(8))
    canvas.alpha_composite(sh)
    canvas.alpha_composite(layer)
    # 字面：白到奶油色的竖向渐变
    face = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(face)
    for i, l in enumerate(lines):
        fd.text((W / 2, top + i * lh), l, font=f, anchor='mt', fill=(255, 255, 255, 255))
    grad = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for i in range(len(lines)):
        y0 = top + i * lh
        for y in range(y0, y0 + lh):
            t = (y - y0) / lh
            c = (255, int(255 - 30 * t), int(250 - 120 * t), 255)
            gd.line((0, y, W, y), fill=c)
    face_col = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    face_col.paste(grad, (0, 0), face.getchannel('A'))
    canvas.alpha_composite(face_col)
    return top, top + total, f.size


def sprite(canvas, name, cx, cy, size, angle=0, alpha=1.0, tint=None):
    im = load(ROOT + name)
    im.thumbnail((size, size), Image.LANCZOS)
    if tint:
        r, g, b = tint
        a = im.getchannel('A')
        im = Image.new('RGBA', im.size, (r, g, b, 255))
        im.putalpha(a)
    if angle:
        im = im.rotate(angle, resample=Image.BICUBIC, expand=True)
    if alpha < 1:
        im.putalpha(im.getchannel('A').point(lambda a: int(a * alpha)))
    canvas.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))


def build(cfg, out_dir):
    c = background()
    font = os.path.join(HERE, 'src', cfg.get('font', 'LilitaOne-Regular.ttf'))
    # 标题后面一团暖光
    sprite(c, 'kit/fx_glow.png', W / 2, 165, 900, alpha=0.55)
    box = card(c, os.path.join(HERE, 'src', cfg['shot']), cfg['crop'])
    _, _, fsize = headline(c, cfg['title'], font, cfg.get("size", 112))
    for d in cfg.get('deco', []):
        sprite(c, d['img'], d['x'], d['y'], d['size'], d.get('angle', 0), d.get('alpha', 1.0), tuple(d['tint']) if 'tint' in d else None)
    c = c.convert('RGB')
    assert c.size == (W, H)
    path = os.path.join(out_dir, cfg['out'])
    c.save(path, optimize=True)
    return path, box, fsize


if __name__ == '__main__':
    cfgs = json.load(open(sys.argv[1]))
    os.makedirs(sys.argv[2], exist_ok=True)
    for cfg in cfgs:
        p, box, fsize = build(cfg, sys.argv[2])
        area = (box[2] - box[0]) * (box[3] - box[1]) / (W * H)
        print(p, 'card', box, f'area {area:.0%}', 'title', cfg['title'], 'font', fsize)
