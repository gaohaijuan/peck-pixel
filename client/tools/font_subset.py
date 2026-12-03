#!/usr/bin/env python3
"""裁剪游戏字体：只保留实际用到的字。

字符来源：i18n/strings.csv、client/assets/resources/config/*.json（不含 levels，关卡里没有文字），
client/assets/scripts 里字符串字面量中的汉字（core/ 除外；少数界面字如语言名「中文」写在代码里），
再加 ASCII 可打印字符、常用中英文标点。只扫字面量、不扫注释：注释里的汉字会让字体大一倍。
不再带 GB2312 一级汉字（原来为玩家昵称留的 3755 个字，字体 1.5 MB）：字体要打进微信安装包（boot 包，主包限 4 MB），
裁完约 0.3 MB；昵称里字体没有的字由系统字体逐字补上。
字体放在本地 boot 包（client/assets/boot/game.ttf）而不是 resources：微信版的 resources 在网上，
引擎适配层对下载来的 TTF 调 wx.loadFont 失败时会静默退回 Arial，界面就全成了系统字体。

用法: ./run.sh font-subset [--src 原字体.ttf] [--out 输出.ttf]
字体按工作室基线（「一款圆润的粗体显示字体 + 同款数字，全游戏只用这一套」，质感标杆 Candy House 同款；2026-11-30 用户要求换）：
- 游戏字体 = 霞鹜 975 圆体 SC 700W（LXGW 975 Yuan，OFL，https://github.com/lxgw/975Yuan）：拉丁、西里尔、土耳其文、简繁中文、数字全有；
- 日文 = M PLUS Rounded 1c Bold（OFL）：日文汉字用日本字形（ui/res.ts 的 LANG_FONT）；
- 韩文 = Jua（OFL）：圆润的显示字体；它缺的几个符号（· × – → −）从游戏字体借字形补上。
原字体放 art/raw/fonts/（不进仓库，Candy House 仓库 assets/fonts/ 有同样的文件）。原来是荆南麦圆体（只有常规粗细、英文偏手写）。
裁完按比例缩放到汉字（日文取汉字和假名、韩文取谚文）高 0.93 个字号，再整体上下挪到字形中心对准 Cocos 的节点中心（见 normalize()）。
字体内部名字换成 GameFont 等（rename()），不沿用原字体的保留名。
需要 fonttools 与 brotli：pip install fonttools brotli（Linux 上建议装进虚拟环境）。
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "client"
FONT = CLIENT / "assets/boot/game.ttf"
# 未裁剪的完整原字体（15 MB，不进仓库）
FULL_FONT = ROOT / "art/raw/fonts/LXGW975YuanSC-700W.ttf"
FULL_FONT_URL = "https://github.com/lxgw/975Yuan/releases"
# 游戏字体要的字：ASCII 以外的全部字符（中文、拉丁字母的附加符号、西里尔字母），韩文、日文那两列除外（各有字体，见 KO_*、JA_*）。
# 语言清单见 docs/10 第 8 节
NON_ASCII = re.compile(r"[^\x00-\x7e]")
HANGUL = re.compile(r"[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]")
# 字符串字面量；行尾 // 注释（前面不是 : 免得切掉 https://）和整行 * 注释先去掉
LITERAL = re.compile(r"'[^']*'|\"[^\"]*\"|`[^`]*`")
COMMENT = re.compile(r"(?<!:)//.*$|^\s*/?\*.*$")
PUNCT = "，。！？、；：“”‘’《》〈〉【】「」『』—…·～￥％＋－＝×÷℃°•★☆♥♡→←↑↓✓✕−∞«»„‚–’¡¿"
# 字体缺土耳其语的 ğ ş İ Ş Ğ 时用字体里有的字母和附加符号拼成组合字形（add_composites；霞鹜 975 圆体自带，不会触发）。拼用的符号也要留下
COMPOSITES = {
    "ğ": ("g", "\u0306", "above"),
    "Ğ": ("G", "\u0306", "above"),
    "ş": ("s", "\u0327", "below"),
    "Ş": ("S", "\u0327", "below"),
    "İ": ("I", "\u0307", "above"),
}
KO_FONT = CLIENT / "assets/resources/font/game_ko.ttf"
KO_FULL_FONT = ROOT / "art/raw/fonts/Jua-Regular.ttf"
KO_FAMILY = "GameFontKO"
KO_SAMPLE = "레벨코인설정상점도감출석시작"
JA_FONT = CLIENT / "assets/resources/font/game_ja.ttf"
JA_FULL_FONT = ROOT / "art/raw/fonts/MPLUSRounded1c-Bold.ttf"
JA_FAMILY = "GameFontJA"
JA_SAMPLE = "設定開始収集商店図鑑生命"


def csv_columns() -> dict[str, str]:
    """strings.csv 每一列（语言）的全部文字"""
    import csv

    cols: dict[str, list[str]] = {}
    with open(ROOT / "i18n/strings.csv", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            for k, v in row.items():
                if k != "keys":
                    cols.setdefault(k, []).append(v or "")
    return {k: "".join(v) for k, v in cols.items()}


def used_chars() -> str:
    """游戏字体：除韩文、日文那两列以外的文案、配置、代码字面量里的非 ASCII 字符（韩文字母不要）"""
    chars: set[str] = set()
    for lang, text in csv_columns().items():
        if lang not in ("ko", "ja"):
            chars.update(NON_ASCII.findall(text))
    for f in sorted((CLIENT / "assets/resources/config").glob("*.json")):
        chars.update(NON_ASCII.findall(f.read_text(encoding="utf-8")))
    scripts = CLIENT / "assets/scripts"
    for f in sorted(scripts.rglob("*.ts")):
        if f.relative_to(scripts).parts[0] == "core":
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            line = COMMENT.sub("", line)
            for lit in LITERAL.findall(line):
                chars.update(NON_ASCII.findall(lit))
    for base, mark, _ in COMPOSITES.values():
        chars.update(base + mark)
    return "".join(sorted(c for c in chars if not HANGUL.match(c)))


def add_composites(path: Path) -> None:
    """原字体缺的字母用「字母 + 附加符号」拼成组合字形（不画新轮廓）：符号横向居中对准字母，上方的放在字母顶上，下方的贴着基线"""
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent

    f = TTFont(str(path))
    cmap = f.getBestCmap()
    glyf = f["glyf"]
    hmtx = f["hmtx"]
    upm = f["head"].unitsPerEm
    order = f.getGlyphOrder()
    added = []
    for ch, (base, mark, where) in COMPOSITES.items():
        if ord(ch) in cmap or ord(base) not in cmap or ord(mark) not in cmap:
            continue
        bn, mn = cmap[ord(base)], cmap[ord(mark)]
        b, m = glyf[bn], glyf[mn]
        b.recalcBounds(glyf)
        m.recalcBounds(glyf)
        dx = round((b.xMin + b.xMax) / 2 - (m.xMin + m.xMax) / 2)
        if where == "above":
            dy = round(b.yMax + upm * 0.04 - m.yMin)
        else:
            dy = round(min(0, b.yMin) - m.yMax + upm * 0.06)
        g = Glyph()
        g.numberOfContours = -1
        comps = []
        for name, x, y, flags in ((bn, 0, 0, 0x200 | 0x4), (mn, dx, dy, 0x4)):
            c = GlyphComponent()
            c.glyphName, c.x, c.y, c.flags = name, x, y, flags
            comps.append(c)
        g.components = comps
        gname = f"uni{ord(ch):04X}"
        glyf.glyphs[gname] = g
        order.append(gname)
        hmtx[gname] = hmtx[bn]
        for t in f["cmap"].tables:
            if t.isUnicode():
                t.cmap[ord(ch)] = gname
        added.append(ch)
    if added:
        f.setGlyphOrder(order)
        glyf.glyphOrder = order
        for gname in order[-len(added):]:
            glyf[gname].recalcBounds(glyf)
        print(f"拼出组合字形：{''.join(added)}")
        f.save(str(path))


def borrow(path: Path, donor: Path, text: str) -> None:
    """path 缺的字从 donor 借字形（只借简单轮廓，两款字的 unitsPerEm 要一样）：韩文 Jua 缺 · × – → − 这几个符号"""
    from fontTools.ttLib import TTFont

    f, d = TTFont(str(path)), TTFont(str(donor))
    if f["head"].unitsPerEm != d["head"].unitsPerEm:
        raise SystemExit(f"借字形要两款字 unitsPerEm 一样：{path.name} / {donor.name}")
    cmap, dcmap = f.getBestCmap(), d.getBestCmap()
    order = f.getGlyphOrder()
    got = []
    for ch in sorted(set(text)):
        cp = ord(ch)
        if cp in cmap or cp not in dcmap or not ch.strip():
            continue
        g = d["glyf"][dcmap[cp]]
        if g.isComposite():
            continue
        name = f"uni{cp:04X}"
        f["glyf"].glyphs[name] = g
        order.append(name)
        f["hmtx"][name] = d["hmtx"][dcmap[cp]]
        for t in f["cmap"].tables:
            if t.isUnicode():
                t.cmap[cp] = name
        got.append(ch)
    if got:
        f.setGlyphOrder(order)
        f["glyf"].glyphOrder = order
        f.save(str(path))
        print(f"{path.name} 借字形：{''.join(got)}")


# 字体内部的名字换成不带空格的：原名（「Resource Han Rounded CN」「KN Maiyuan」）带空格，微信的 wx.loadFont 读出的 family
# 拼进 canvas 的 font 串里认不出来，界面退回系统字体（Cocos 论坛 topic/145453 同样的问题，去掉空格解决）
FAMILY = "GameFont"


# Cocos 把基线放在节点中心往下 0.37 个字号处（docs/09 第 1 节量过）；汉字的字形中心要落在节点中心
CENTER = 0.37
# 汉字（取样平均）的字形高占几个字号：原来的资源圆体是 0.93，界面的字号、留白都是按它定的
CJK_HEIGHT = 0.93
SAMPLE = "签到商店收藏等级开始关生命设置选关第"


def normalize(path: Path, sample: str = SAMPLE) -> None:
    """
    字形大小、上下位置对齐到原来的资源圆体，界面代码里的字号和居中都不用改：
    1. 改 unitsPerEm 让字整体按比例放大缩小（字宽、字距跟着一起变）；
    2. 全部字形整体上下挪，让汉字的字形中心对准节点中心。
    """
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    cmap = f.getBestCmap()
    glyf = f["glyf"]
    boxes = [glyf[cmap[ord(c)]] for c in sample if ord(c) in cmap]
    boxes = [g for g in boxes if g.numberOfContours]
    h = sum(g.yMax - g.yMin for g in boxes) / len(boxes)
    upm = round(h / CJK_HEIGHT)
    if abs(upm - f["head"].unitsPerEm) > 2:
        print(f"字号单位 {f['head'].unitsPerEm} → {upm}（字放大 {f['head'].unitsPerEm / upm:.3f} 倍）")
        f["head"].unitsPerEm = upm
    dy = round(CENTER * upm - sum((g.yMin + g.yMax) / 2 for g in boxes) / len(boxes))
    if abs(dy) < upm * 0.01:
        f.save(str(path))
        return
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.isComposite() or not g.numberOfContours:
            continue
        g.coordinates.translate((0, dy))
        g.recalcBounds(glyf)
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.isComposite():
            g.recalcBounds(glyf)
    print(f"字形整体上移 {dy}/{upm} 个字号")
    f.save(str(path))


def verify(path: Path) -> None:
    """每张表都完整读一遍：表坏了浏览器会拒绝整个字体（不报错，只是界面变成系统字体）"""
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    for tag in f.keys():
        f[tag]
    n = f["maxp"].numGlyphs
    if n != len(f.getGlyphOrder()) or len(f["hmtx"].metrics) != n:
        raise SystemExit(f"{path.name}：字形数对不上（maxp {n}，hmtx {len(f['hmtx'].metrics)}）")


def rename(path: Path, family: str = FAMILY) -> None:
    from fontTools.ttLib import TTFont

    f = TTFont(str(path))
    for rec in f["name"].names:
        if rec.nameID in (1, 4, 16):
            rec.string = family
        elif rec.nameID in (3, 6):
            rec.string = f"{family}-Regular"
        elif rec.nameID in (2, 17):
            rec.string = "Regular"
    f.save(str(path))


def subset(src: str, out: str, text: str) -> None:
    ascii_chars = "".join(chr(c) for c in range(0x20, 0x7F))
    tmp = ROOT / ".font_subset_chars.txt"
    tmp.write_text(ascii_chars + PUNCT + text, encoding="utf-8")
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(
            [
                sys.executable, "-m", "fontTools.subset", src,
                f"--text-file={tmp}", f"--output-file={out}",
                "--layout-features=*", "--no-hinting", "--desubroutinize",
                "--notdef-outline", "--name-IDs=*", "--glyph-names",
                # 竖排度量表游戏用不到；留着的话后面补字形（add_composites、borrow）时字形数对不上，浏览器判字体损坏、退回系统字体（0.4.0 踩过）
                "--drop-tables+=vhea,vmtx,VORG",
            ],
            check=True,
        )
    finally:
        tmp.unlink(missing_ok=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="")
    ap.add_argument("--out", default=str(FONT))
    args = ap.parse_args()
    if not args.src:
        if not FULL_FONT.exists():
            print(f"缺原字体 {FULL_FONT}：从 {FULL_FONT_URL} 下载 {FULL_FONT.name} 放到这个位置", file=sys.stderr)
            return 1
        args.src = str(FULL_FONT)
    text = used_chars()
    subset(args.src, args.out, text)
    add_composites(Path(args.out))
    normalize(Path(args.out))
    rename(Path(args.out))
    verify(Path(args.out))
    print(f"游戏用字 {len(text)}，输出 {Path(args.out).stat().st_size} 字节")
    # 韩文：只给 App 用，放 resources（ui/res.ts 的 LANG_FONT）
    ko = csv_columns().get("ko", "")
    if ko:
        if not KO_FULL_FONT.exists():
            print(f"缺韩文原字体 {KO_FULL_FONT}（Jua，OFL）", file=sys.stderr)
            return 1
        ko_text = "".join(sorted(set(NON_ASCII.findall(ko))))
        subset(str(KO_FULL_FONT), str(KO_FONT), ko_text)
        borrow(KO_FONT, Path(args.src), PUNCT + ko_text)
        normalize(KO_FONT, KO_SAMPLE)
        rename(KO_FONT, KO_FAMILY)
        verify(KO_FONT)
        print(f"韩文用字 {len(ko_text)}，输出 {KO_FONT.stat().st_size} 字节")
    # 日文：同样只给 App 用（日文汉字要日本字形）
    ja = csv_columns().get("ja", "")
    if ja:
        if not JA_FULL_FONT.exists():
            print(f"缺日文原字体 {JA_FULL_FONT}（M PLUS Rounded 1c Bold，OFL）", file=sys.stderr)
            return 1
        ja_text = "".join(sorted(set(NON_ASCII.findall(ja))))
        subset(str(JA_FULL_FONT), str(JA_FONT), ja_text)
        borrow(JA_FONT, Path(args.src), PUNCT + ja_text)
        normalize(JA_FONT, JA_SAMPLE)
        rename(JA_FONT, JA_FAMILY)
        verify(JA_FONT)
        print(f"日文用字 {len(ja_text)}，输出 {JA_FONT.stat().st_size} 字节")
    return 0


if __name__ == "__main__":
    sys.exit(main())
