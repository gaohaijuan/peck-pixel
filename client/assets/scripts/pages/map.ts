// 地图（docs/09）：一眼看到所有章节。
// 每个章节一张竖版卡（两列）：这片章节的整张局内背景当画面，上面章节名，下面「第 N–M 关」和进度条（过了几关 / 20）；
// 还没到的章节是灰的、中间一把锁，写「第 N 关解锁」；现在所在的章节贴一面「当前」、轻轻呼吸。点开了的章节进它那一页的选关格子。
import { Color, Mask, Node, Sprite } from 'cc';
import * as Meta from '../core/meta/meta';
import * as Chapters from '../core/meta/chapters';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { WHITE_INK, at, box, fit, img, lazyImg, onTap, opacity, progressBar, setInk, slice, text, textWidth } from '../ui/kit';
import { Screen } from '../ui/screen';
import { Scroller } from '../ui/scroll';
import { HEAD_BOTTOM, PAGE_BOTTOM, Page, enterStagger, pageHead, ui } from '../ui/shell';

/** 一张章节卡多大（竖版，两列；横条只截到一截背景，看着空，改竖版卡）、卡之间空多少 */
const CARD_W = 330;
const CARD_H = 470;
const GAP_X = 24;
const GAP_Y = 26;
/** 没到的章节画面压暗一点（再灰掉），还看得出是什么地方 */
const DIM = new Color(185, 192, 210, 255);

export class MapPage extends Page {
  private root!: Node;
  private view: Node | null = null;

  build(root: Node): void {
    this.root = root;
  }

  override show(): void {
    this.render();
  }

  override refresh(): void {
    this.render();
  }

  private render(): void {
    this.view?.destroy();
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    const bg = lazyImg(v, 'bg/home', Math.max(Screen.W, Screen.H / 1.5), Math.max(Screen.H, Screen.W * 1.5));
    bg.setSiblingIndex(0);
    pageHead(v, tr('MAP_TITLE'));
    const total = App.config.levelCount;
    // 关卡不循环（docs/01 4.12）：起始关超过总关数的章节不出，最后一章到最后一关为止
    const seas = Chapters.list(App.config.eco).filter((sea) => sea.levelFrom <= total);
    const level = App.save.data.level;
    const reach = App.reach();
    const cur = Chapters.forLevel(App.config.eco, Meta.levelFile(level, total));
    const y0 = Screen.headTop - HEAD_BOTTOM - 10;
    const y1 = Screen.bottom + PAGE_BOTTOM;
    const sc = new Scroller(v, Screen.W, y0 - y1);
    at(sc.node, 0, (y0 + y1) / 2);
    const rowH = CARD_H + GAP_Y;
    const cards = seas.map((sea, i) => {
      const from = sea.levelFrom;
      const to = Math.min((seas[i + 1]?.levelFrom ?? total + 1) - 1, total);
      const c = this.card(sc.content, i, sea.id, from, to, level, reach >= from, i === cur);
      at(c, (i % 2 === 0 ? -1 : 1) * (CARD_W + GAP_X) / 2, -CARD_H / 2 - Math.floor(i / 2) * rowH - 10);
      return c;
    });
    sc.setContentHeight(Math.ceil(seas.length / 2) * rowH + 20);
    // 打开时停在现在的章节那一行，上面露出一点前一行
    sc.scrollTo(Math.max(0, Math.floor(cur / 2) * rowH - CARD_H * 0.25));
    enterStagger(cards.slice(Math.max(0, cur - (cur % 2) - 2), cur - (cur % 2) + 4), 0.05);
  }

  /** 一张章节卡（竖版）：整张局内背景当画面，上面章节名牌，下面一条关卡范围 + 进度 */
  private card(parent: Node, i: number, id: string, from: number, to: number, level: number, open: boolean, current: boolean): Node {
    const n = slice(parent, 'kit/panel_blue', CARD_W, CARD_H, `sea${i}`);
    // 画面：局内背景是 2:3 的竖图，四边留出卡的边
    const pw = CARD_W - 22;
    const ph = CARD_H - 30;
    const pic = box('pic', n, pw, ph);
    at(pic, 0, 4);
    pic.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    // 章节背景的景物都在底部和两边、上面是空天空：图按卡宽铺满、底边对齐，卡里看到的是下半截的景物。
    // 用 512×768 的缩略图（client/tools/art/thumbs.py），不用整张 1024×1536 的背景（6 张解开约 36 MB）
    const iw = Math.max(pw, ph / 1.5);
    const im = lazyImg(pic, `bg/thumb/thumb_chapter_${id}`, iw, iw * 1.5);
    at(im, 0, -ph / 2 + (iw * 1.5) / 2);
    if (!open) {
      const sp = im.getComponent(Sprite);
      if (sp) {
        sp.grayscale = true;
        sp.color = DIM;
      }
    }
    // 上：章节名
    // 章节名牌 300 宽、字能放 270（0.4.0 换粗体字后英文「Applewood Dawn」等要 262，原来 240 放不下）
    const name = slice(n, 'kit/title_plate', 300, 62, 'name');
    at(name, 0, ph / 2 - 30);
    fit(text(name, tr(`CHAPTER_${i + 1}`), 32), 270, 32, 22);
    // 下：半透明深色底，第一行关卡范围，第二行进度条或「第 N 关解锁」
    const lowH = 100;
    const low = box('low', n, pw, lowH);
    at(low, 0, 4 - ph / 2 + lowH / 2);
    const shade = img(low, 'kit/white', pw, lowH, 'shade');
    (shade.getComponent(Sprite) as Sprite).color = new Color(40, 22, 8, 160);
    setInk(low, WHITE_INK);
    at(text(low, tr('MAP_RANGE', from, to), 28).node, 0, 24);
    if (open) {
      const all = to - from + 1;
      const done = Math.max(0, Math.min(to, level - 1) - from + 1);
      const bar = progressBar(low, pw - 50, 30, done >= all ? 'green' : 'blue');
      at(bar.node, 0, -22);
      bar.set(done / all);
      at(text(bar.node, `${done}/${all}`, 22).node, 0, 1);
    } else {
      const lk = text(low, tr('H_UNLOCKS_AT', from), 26);
      at(lk.node, 18, -22);
      at(img(low, 'kit/ic_lock', 32, 32, 'lock'), -textWidth(lk) / 2 - 4, -22);
      // 画面中间一把大锁
      at(img(n, 'kit/ic_lock', 84, 84, 'bigLock'), 0, 30);
    }
    if (current) {
      // 现在所在的章节：画面上贴一面「当前」、整张卡轻轻呼吸
      const tag = slice(n, 'kit/btn_yellow', 120, 50, 'current');
      at(tag, 0, 4 - ph / 2 + lowH + 34);
      at(text(tag, tr('LV_CURRENT'), 26).node, 0, 2);
      fx.breathe(n, 0.015, 1.6);
    }
    if (!open) opacity(n).opacity = 230;
    onTap(n, () => {
      if (!open) {
        fx.shake(n, 6);
        sfx('blocked');
        ui.toast(tr('LV_LOCKED'));
        return;
      }
      sfx('tap');
      ui.go('levels', { sea: i });
    }, { sound: null });
    return n;
  }
}
