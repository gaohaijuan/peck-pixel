"""上架图出图需求：每个画面 × 每种语言写一份 store/briefs/posters/<画面>_<语言>.txt，给 store/gen.sh 交 Codex 整张画（docs/10 第 6 节）。

用法：python3 tools/store/briefs.py
画面和标题在下面 SCENES 里改；改完重跑这个脚本，再删掉 art/raw/store/posters/ 里要重画的图、跑 ./store/gen.sh。
数字跟着配置：关卡数 levels.json 的 total（160）、收藏卡 cards.json（48 张）。
"""
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'store/briefs/posters'

LANG_NAMES = {
    'en': 'English', 'zh_CN': 'Simplified Chinese', 'zh_TW': 'Traditional Chinese', 'ja': 'Japanese', 'ko': 'Korean',
    'de': 'German', 'fr': 'French', 'es': 'Spanish', 'pt': 'Brazilian Portuguese', 'it': 'Italian', 'ru': 'Russian', 'tr': 'Turkish',
}

COMMON = """Generate exactly one image (no drafts, no variations). Draw ONE finished vertical app-store screenshot poster for our own casual mobile puzzle game "Flower Sort", portrait 9:19.5 (about 1290x2796), as a single complete image. The picture MUST be tall and narrow like an iPhone screen (height more than twice the width), never 2:3 or square.
Style: glossy soft-3D candy casual game art exactly like the attached reference images (they are our own game): bright sky-blue background with soft clouds and green hills, a long rounded golden-orange wooden rail (a smooth varnished wooden bar, NOT bamboo, no green pole) with round colored flower pots standing on top of it, and below each pot a thick twisted colored rope (same color as its pot) hanging from the rail and ending in a small knot and tassel, flowers threaded one under another on the ropes. Flower kinds and colors: red poppy, yellow sunflower, blue daisy, pink cherry blossom, green four-leaf clover, purple flower, orange marigold, cyan bell flower. Wherever the board appears it looks exactly like the game screenshot on the left of the first reference image (wooden rail, twisted ropes with tassels); any bamboo pole in an older reference picture is outdated and must not be drawn. Top-left lighting, one small white highlight per object, no black outlines.
For gameplay scenes, retouch the supplied current-build gameplay frame. Use the before and action frames to verify the move, affected pieces, and result. Show one clear action. Tie highlights, fragments or collection trails to their actual source and destination. Keep the board boundaries and essential gameplay UI readable.
Layout: the headline and the main subject must stay inside the central 64% of the width (the left and right edges may be cropped later, put only background there). The main subject is BIG and close-up: it fills the picture from just below the headline down to about 92% of the height, no large empty sky. Leave the bottom 6% calm.
Headline: at the top third, write EXACTLY this text in {lang}, nothing more: “{text}”
Integrate the short headline into the scene, using this game’s colors and materials. Choose line breaks for the locale. At a 210-pixel thumbnail both the lettering and the action must read. Check every letter and accent. When gameplay counters or controls are visible, match their localized wording and resolved values to the verified action. No additional slogans or watermark.
Do not reference or imitate any existing game, brand or known character. Our mascot (optional) is the cute hedgehog gardener with a straw hat and green overalls from the reference.
Scene: {scene}"""

FEATURE = """Generate exactly one image (no drafts, no variations). Draw ONE finished Google Play feature graphic banner for our own casual mobile puzzle game "Flower Sort", landscape 1024x500 (about 2:1), as a single complete image.
Style: glossy soft-3D candy casual game art exactly like the attached reference images (our own game): bright sky-blue sky, soft clouds, green hills, a long rounded golden-orange wooden rail (NOT bamboo) with round colored flower pots on top and thick twisted colored ropes with knotted tassel ends hanging below, colorful flowers threaded on the ropes (red poppy, sunflower, blue daisy, pink cherry blossom, clover, purple flower), sparkles and flying petals. Our mascot, the cute hedgehog gardener with a straw hat and green overalls, waves happily on the right.
In the center-left, the game logo "Flower Sort" exactly as in the attached logo image (same letters, colors and flowers; spell it F-l-o-w-e-r S-o-r-t).
The logo is the only text. Keep logo and mascot inside the central 80% (edges may be cropped). No other words, no buttons, no watermark, no other logos. Do not reference or imitate any existing game, brand or known character."""

# 画面：(说明, {语言: 标题})
SCENES = {
    'shot_1': (
        "close-up of the game board: six colored pots standing on the wooden rail, a twisted colored rope below each holding 3-4 mixed flowers. A big friendly cartoon glove hand drags a string of two red poppies from one rope toward the rope under the red pot, with a soft motion trail and a glowing dashed landing circle. Sparkles. The red pot rope is almost full of red poppies.",
        {
            'en': 'Sort flowers by color!', 'zh_CN': '拖花分色，轻松解压！', 'zh_TW': '拖花分色，輕鬆紓壓！', 'ja': '花を色ごとに並べよう！',
            'ko': '같은 색 꽃끼리 모아요!', 'de': 'Sortiere Blumen nach Farbe!', 'fr': 'Trie les fleurs par couleur !', 'es': '¡Ordena flores por color!',
            'pt': 'Organize flores por cor!', 'it': 'Ordina i fiori per colore!', 'ru': 'Сортируй цветы по цвету!', 'tr': 'Çiçekleri renge göre diz!',
        },
    ),
    'shot_2': (
        "the satisfying moment of collecting: a rope full of pink cherry blossoms turns into a full blooming pink pot that pops up with a burst of petals and golden sparkles, flying into a wooden shelf at the top that already holds several full flower pots of other colors. Warm glowing light rays behind. The hedgehog mascot cheers below.",
        {
            'en': 'Fill pots, chain combos!', 'zh_CN': '收满花盆，连击不停！', 'zh_TW': '收滿花盆，連擊不停！', 'ja': '鉢を満たしてコンボ連発！',
            'ko': '화분 채우고 콤보 연속!', 'de': 'Töpfe füllen, Combos jagen!', 'fr': 'Remplis les pots, enchaîne !', 'es': '¡Llena macetas y haz combos!',
            'pt': 'Complete vasos e faça combos!', 'it': 'Riempi i vasi, fai combo!', 'ru': 'Собирай горшки и комбо!', 'tr': 'Saksıları doldur, kombo yap!',
        },
    ),
    'shot_3': (
        "a cozy brain-teaser board: one rope wrapped in green leafy vines with a small round wooden sign showing a pink flower (a vine lock), and a soft gray mystery flower with a white question mark on another rope. The hedgehog mascot stands beside the board, finger on chin, a glowing light bulb above its head. Calm pastel sunset-pink sky.",
        {
            'en': '160 clever levels!', 'zh_CN': '160 关烧脑好玩！', 'zh_TW': '160 關燒腦好玩！', 'ja': '全160ステージの頭脳パズル！',
            'ko': '두뇌 퍼즐 160레벨!', 'de': '160 knifflige Level!', 'fr': '160 niveaux malins !', 'es': '¡160 niveles ingeniosos!',
            'pt': '160 fases desafiadoras!', 'it': '160 livelli geniali!', 'ru': '160 хитрых уровней!', 'tr': '160 zekâ dolu seviye!',
        },
    ),
    'shot_4': (
        "fast-paced timed play: a big shiny cartoon stopwatch hovers above the board, flowers and full pots fly quickly with speed lines and golden sparkles, energetic warm light rays. The hedgehog mascot runs excitedly holding a watering can.",
        {
            'en': 'Race the clock in Endless!', 'zh_CN': '无尽模式，限时挑战！', 'zh_TW': '無盡模式，限時挑戰！', 'ja': 'エンドレスで時間と勝負！',
            'ko': '무한 모드로 시간과 승부!', 'de': 'Endlos-Modus gegen die Uhr!', 'fr': 'Le mode Sans fin, chrono !', 'es': '¡Contra reloj en Infinito!',
            'pt': 'Corra contra o tempo!', 'it': 'Sfida il tempo in Infinito!', 'ru': 'Успей на время!', 'tr': 'Sonsuz modda zamana karşı!',
        },
    ),
    'shot_5': (
        "a fan of cute collectible flower cards with rounded white frames spreading out of an open blue-and-gold treasure chest: each card shows one glossy flower — a pink tulip, a sunflower, a pink lotus, a golden tulip, a white lily of the valley, a rainbow rose, a red hibiscus and a purple orchid. Each card glows softly by rarity (white, green, blue, purple, gold). Behind them a dreamy garden with a small cottage and a glass greenhouse.",
        {
            'en': 'Collect cute flower cards!', 'zh_CN': '收集可爱花朵卡片！', 'zh_TW': '收集可愛花朵卡片！', 'ja': 'お花カードを集めよう！',
            'ko': '귀여운 꽃 카드 수집!', 'de': 'Sammle süße Blumenkarten!', 'fr': 'Collectionne les fleurs !', 'es': '¡Colecciona cartas de flores!',
            'pt': 'Colecione cartas de flores!', 'it': 'Colleziona carte fiorite!', 'ru': 'Собирай цветочные карточки!', 'tr': 'Sevimli çiçek kartları topla!',
        },
    ),
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    n = 0
    for name, (scene, texts) in SCENES.items():
        assert set(texts) == set(LANG_NAMES), name
        for lang, text in texts.items():
            (OUT / f'{name}_{lang}.txt').write_text(COMMON.format(lang=LANG_NAMES[lang], text=text, scene=scene) + '\n', encoding='utf-8')
            n += 1
    # 置顶大图只有 logo，各语言共用英文那张（tools/store/export.py 找不到别的语言就用 feature_en）
    (OUT / 'feature_en.txt').write_text(FEATURE + '\n', encoding='utf-8')
    print(f'写了 {n + 1} 份到 {OUT}')


if __name__ == '__main__':
    main()
