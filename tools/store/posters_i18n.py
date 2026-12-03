"""生成各语言商店竖图配置（tools/store/posters_<lang>.json）。画面 = art/raw/store-v4/src/<lang>/s1..s5，构图、点缀和英文定稿一样，只换标题和字体。
标题按当地休闲游戏说法写，手动断成两行（不靠自动换行，不断词）；法语感叹号前用不换行空格。
用法：python tools/store/posters_i18n.py  然后  python tools/store/compose_posters.py tools/store/posters_<lang>.json art/raw/store-v4/<lang>
"""
import json, os, copy
HERE = os.path.dirname(os.path.abspath(__file__))
NB = ' '
T = {
 'en':    [["Sort fruits", "by color!"], ["Fill baskets,", "chain combos!"], ["Mystery bags", "& icy twists!"], ["Collect 48", "orchard cards!"], ["160 juicy", "levels!"]],
 'zh_CN': [["按颜色挂水果！"], ["装满篮子，", "连击不停！"], ["神秘纸袋，", "冰冻挑战！"], ["集齐 48 张", "果园卡！"], ["160 个", "多汁关卡！"]],
 'zh_TW': [["按顏色掛水果！"], ["裝滿籃子，", "連擊不停！"], ["神秘紙袋，", "冰凍挑戰！"], ["集齊 48 張", "果園卡！"], ["160 個", "多汁關卡！"]],
 'ja':    [["フルーツを", "色ごとに仕分け！"], ["かごを満たして", "連続コンボ！"], ["なぞの紙袋と", "氷のしかけ！"], ["果樹園カードを", "48枚集めよう！"], ["みずみずしい", "160ステージ！"]],
 'ko':    [["색깔별로", "과일 정리!"], ["바구니 채우고", "연속 콤보!"], ["비밀 봉투와", "꽁꽁 얼음!"], ["과수원 카드", "48장 모으기!"], ["상큼한", "160 스테이지!"]],
 'de':    [["Obst nach Farben", "sortieren!"], ["Körbe füllen,", "Combos ketten!"], ["Wundertüten &", "eisige Tricks!"], ["Sammle 48", "Obstgarten-Karten!"], ["160 saftige", "Level!"]],
 'fr':    [["Trie les fruits", f"par couleur{NB}!"], ["Paniers remplis,", f"combos en série{NB}!"], ["Sacs mystère et", f"pièges glacés{NB}!"], ["Collectionne 48", f"cartes du verger{NB}!"], ["160 niveaux", f"juteux{NB}!"]],
 'es':    [["¡Ordena frutas", "por color!"], ["¡Llena cestas y", "encadena combos!"], ["¡Bolsas sorpresa", "y retos helados!"], ["¡Colecciona 48", "cartas del huerto!"], ["¡160 niveles", "jugosos!"]],
 'pt':    [["Separe as frutas", "por cor!"], ["Encha cestas,", "faça combos!"], ["Sacolas surpresa e", "desafios gelados!"], ["Colecione 48", "cartas do pomar!"], ["160 fases", "suculentas!"]],
 'it':    [["Ordina la frutta", "per colore!"], ["Riempi i cesti,", "concatena combo!"], ["Sacchetti sorpresa", "e sfide di ghiaccio!"], ["Colleziona 48", "carte del frutteto!"], ["160 livelli", "succosi!"]],
 'ru':    [["Разложи фрукты", "по цвету!"], ["Полные корзины", "и комбо!"], ["Тайные пакеты", "и лёд!"], ["Собери 48", "карт сада!"], ["160 сочных", "уровней!"]],
 'tr':    [["Meyveleri renge", "göre ayır!"], ["Sepetleri doldur,", "kombo yap!"], ["Sürpriz keseler", "ve buz engelleri!"], ["48 bahçe kartı", "topla!"], ["160 sulu", "bölüm!"]],
}
FONT = {'zh_CN': 'LXGW975YuanSC-700W.ttf', 'zh_TW': 'LXGW975YuanSC-700W.ttf', 'ja': 'MPLUSRounded1c-Bold.ttf', 'ko': 'Jua-Regular.ttf',
        'ru': 'MPLUSRounded1c-Bold.ttf', 'tr': 'MPLUSRounded1c-Bold.ttf'}
base = json.load(open(os.path.join(HERE, 'posters_en.json')))
SHOT = {'shot1': 's1.png', 'shot2': 's2.jpg', 'shot3': 's3.png', 'shot4': 's4.png', 'shot5': 's5.png'}
for lang, titles in T.items():
    if lang == 'en':
        continue
    out = []
    for i, c in enumerate(base):
        c = copy.deepcopy(c)
        k = c['out'].split('_')[0]
        c['out'] = f'{k}_{lang}.png'
        c['shot'] = f'{lang}/{SHOT[k]}'
        c['title'] = titles[i]
        if lang in FONT:
            c['font'] = FONT[lang]
        out.append(c)
    json.dump(out, open(os.path.join(HERE, f'posters_{lang}.json'), 'w'), ensure_ascii=False, indent=1)
print('ok', len(T) - 1)
