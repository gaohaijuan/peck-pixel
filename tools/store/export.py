"""上架图导出：Codex 整张画好的宣传图（store/posters/*.jpg，store/gen.sh 出图时存的定稿）→ 各商店要的尺寸（docs/10 第 6 节）。

用法：python3 tools/store/export.py（Linux 上用 Pillow；Mac 没装 Pillow 时自动改用系统自带的 sips）
导出的 store/images/<商店>/ 不进仓库（一套近百兆），要传商店时在本机跑一遍。
只做等比缩放和居中裁切，不往图上加任何东西（每张图都直接用 AI 生成，不要自己拼）。
出图时要求文字和主体都在中间 64% 宽里，所以裁掉两边不会切到字；Codex 画出来的图常比商店的比例更瘦长，这时主要从下面裁（标题在最上面）。
输出 store/images/<商店>/<语言>/<序号>.jpg（JPEG 质量 92）：
  app_store_6.9  1320×2868、app_store_6.5  1284×2778、google_play  1080×1920、wechat  1080×1920（只有中文）；
  google_play/<语言>/feature.jpg  1024×500（没有这种语言的置顶大图就用英文那张）。
"""
import subprocess
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # Mac 自带的 python3 没有 Pillow：用 sips
    Image = None

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / 'store/posters'
OUT = REPO / 'store/images'
# 上边最多裁画面高的这么多（标题在最上面），其余从下面裁
TOP_CUT = 0.015
SIZES = {
    'app_store_6.9': (1320, 2868),
    'app_store_6.5': (1284, 2778),
    'google_play': (1080, 1920),
    'wechat': (1080, 1920),
}
# App 的语言（docs/10 第 8 节）；置顶大图只有标题不同，标题和英文一样的语言（比如欧洲语言都用英文名）用英文那张
LANGS = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'it', 'ru', 'tr']


def export(src: Path, dst: Path, w: int, h: int) -> None:
    """等比放大到盖满 w×h，裁掉多出来的，存 JPEG（质量 92）。
    宽了裁两边（居中）；高了主要裁下面：标题在最上面，上边最多裁 TOP_CUT（画面高的 1.5%），其余都从下面裁"""
    if Image is not None:
        im = Image.open(src).convert('RGB')
        k = max(w / im.width, h / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        x = (im.width - w) // 2
        y = min(im.height - h, round(im.height * TOP_CUT))
        im.crop((x, y, x + w, y + h)).save(dst, quality=92, optimize=True)
        return
    out = subprocess.run(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', str(src)], capture_output=True, text=True, check=True).stdout
    sw = int(out.split('pixelWidth:')[1].split()[0])
    sh = int(out.split('pixelHeight:')[1].split()[0])
    k = max(w / sw, h / sh)
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp) / 'x.png'
        subprocess.run(['sips', '--resampleHeightWidth', str(round(sh * k)), str(round(sw * k)), str(src), '--out', str(t)], capture_output=True, check=True)
        # sips 只会居中裁：先裁掉上面 y 行、下面多出来的（--cropOffset 从左上角量），再居中裁两边
        nh, nw = round(sh * k), round(sw * k)
        y = min(nh - h, round(nh * TOP_CUT))
        subprocess.run(['sips', '--cropToHeightWidth', str(h), str(nw), '--cropOffset', str(y), '0', str(t)], capture_output=True, check=True)
        subprocess.run(['sips', '--cropToHeightWidth', str(h), str(w), str(t)], capture_output=True, check=True)
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '92', str(t), '--out', str(dst)], capture_output=True, check=True)


def main() -> None:
    for store, (w, h) in SIZES.items():
        for lang in LANGS:
            if store == 'wechat' and lang != 'zh_CN':
                continue
            folder = OUT / store / lang
            folder.mkdir(parents=True, exist_ok=True)
            n = 0
            for i in range(1, 6):
                src = SRC / f'shot_{i}_{lang}.jpg'
                if not src.exists():
                    print('缺', src)
                    continue
                export(src, folder / f'{i}.jpg', w, h)
                n += 1
            print(store, lang, n)
    for lang in LANGS:
        src = SRC / f'feature_{lang}.jpg'
        if not src.exists():
            src = SRC / 'feature_en.jpg'
        if src.exists():
            folder = OUT / 'google_play' / lang
            folder.mkdir(parents=True, exist_ok=True)
            export(src, folder / 'feature.jpg', 1024, 500)
            print('feature', lang)


if __name__ == '__main__':
    main()
