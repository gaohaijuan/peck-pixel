// QA 调试接口（工作室基准 01 第 5.2 节「本机测试的标准做法」，docs/10 第 9 节）：
// 调试构建、网址带 ?debug=1 时挂到 window.__game；252 上用 Playwright connectOverCDP 调，
// 跳页面、跳关、发奖励都走这里，不靠一下一下点按钮。正式构建（DEBUG = false）或不带 debug=1 时不挂。
// 调试用，字直接写、不进翻译表。
import { director } from 'cc';
import { App } from '../services/app';
import { ui } from '../ui/shell';
import { closeAllPopups, popupCount } from '../ui/popup';
import { agePopup, helpPopup, livesPopup, needCoins, oddsPopup, privacyPopup, settingsPopup, switchLanguage } from '../ui/popups';
import { signInPopup } from '../pages/signin';
import { profilePopup } from '../pages/profile';
import type { PlayPage } from '../pages/play';
import * as Flow from '../pages/flow';
import * as Store from '../services/store';
import * as Offers from '../core/meta/offers';

/** 能直接打开的弹窗 */
const POPUPS: Record<string, () => void> = {
  settings: () => settingsPopup('home'),
  pause: () => settingsPopup('pause'),
  lives: () => livesPopup(),
  signin: () => signInPopup(() => ui.refresh()),
  profile: () => profilePopup(),
  age: () => agePopup(() => undefined),
  help: () => helpPopup(),
  odds: () => oddsPopup(),
  privacy: () => privacyPopup(),
  // 金币不足（差 300）：有金币包在卖时带「就地买金币包」按钮
  needCoins: () => needCoins(300),
};

export interface QaGrant {
  coins?: number;
  /** 生命：加到几条（不超上限以外的部分也照写，测「满了」用） */
  lives?: number;
  /** 道具：{ hint: 3 } = 提示 +3（键是 economy.json 的道具 id） */
  tools?: Record<string, number>;
  /** 转盘额外次数 */
  wheel?: number;
}

let speed = 1;
let patched = false;

/** 时间倍率：改 director 每帧的 dt（补间、动效、局内的钟都跟着走） */
function setSpeed(k: number): number {
  speed = Math.min(20, Math.max(0.05, Number(k) || 1));
  if (!patched) {
    patched = true;
    const tick = director.tick.bind(director);
    director.tick = (dt: number) => tick(dt * speed);
  }
  return speed;
}

function game(): PlayPage | null {
  return ui.currentName === 'game' ? ui.page<PlayPage>('game') : null;
}

function state(): Record<string, unknown> {
  const s = App.save.data;
  const g = game();
  return {
    page: ui.currentName,
    popups: popupCount(),
    level: s.level,
    playing: g ? g.arg.level : 0,
    status: g?.view?.status() ?? '',
    coins: s.coins,
    lives: s.lives.count,
    tools: { ...s.tools },
    speed,
  };
}

export function install(query: Record<string, string>, debug: boolean): void {
  if (!debug || query.debug !== '1') return;
  const api = {
    /** 现在在哪、存档几样关键数 */
    state,
    /** 注册过的页面名 */
    pages: () => ui.pageNames(),
    /** 打开某一页（没开放的功能会进锁页，试玩模式下全开） */
    openPage: (name: string, arg?: unknown) => {
      closeAllPopups();
      ui.go(name, arg);
      return ui.currentName;
    },
    popups: () => Object.keys(POPUPS),
    openPopup: (name: string) => {
      const f = POPUPS[name];
      if (!f) throw new Error(`没有这个弹窗：${name}（${Object.keys(POPUPS).join(', ')}）`);
      f();
      return popupCount();
    },
    closePopups: () => {
      closeAllPopups();
      return popupCount();
    },
    /** 进第 n 关 */
    playLevel: (n: number) => {
      closeAllPopups();
      // 已经在局内：同一页再进只会接着打这一局（局内页恢复进行中的那局），先回主页再进
      // 同一帧里连切两页，局内页的淡入停在 0（整页透明），所以先回主页、隔一帧再进
      const level = Math.max(1, Math.min(App.config.levelCount, Math.trunc(n)));
      if (ui.currentName !== 'game') {
        ui.go('game', { level });
        return ui.currentName;
      }
      ui.go('home');
      setTimeout(() => ui.go('game', { level }), 50);
      return 'game';
    },
    /** 局内：直接过关（走正常的入账、庆祝、结算页） */
    win: () => {
      const g = game();
      if (!g || g.ending || g.ended) return false;
      closeAllPopups();
      g.ending = true;
      Flow.won(g);
      return true;
    },
    /** 局内：直接判输（走复活 / 失败弹窗） */
    lose: () => {
      const g = game();
      if (!g || g.ending || g.ended) return false;
      closeAllPopups();
      g.ending = true;
      Flow.lose(g);
      return true;
    },
    /** 动画加速：2 = 两倍速，1 = 正常 */
    speed: setSpeed,
    /** 直接发奖励，写存档，刷新当前页和顶栏 */
    give: (g: QaGrant) => {
      const s = App.save.data;
      if (g.coins) s.coins = Math.max(0, s.coins + Math.trunc(g.coins));
      if (g.lives !== undefined) s.lives.count = Math.max(0, Math.trunc(g.lives));
      for (const [id, n] of Object.entries(g.tools ?? {})) s.tools[id] = Math.max(0, (s.tools[id] ?? 0) + Math.trunc(n));
      if (g.wheel) s.wheel.extra = Math.max(0, s.wheel.extra + Math.trunc(g.wheel));
      App.save.write();
      ui.refresh();
      return state();
    },
    /** 把进度设到第 n 关（选关、功能解锁跟着变） */
    setLevel: (n: number) => {
      App.save.data.level = Math.max(1, Math.min(App.config.levelCount, Math.trunc(n)));
      App.save.write();
      ui.refresh();
      return state();
    },
    language: (lang: string) => switchLanguage(lang),
    /** 局内：当前的场地对象（玩法块的 GameView，点测时读它的内部状态）；不在局内是 null */
    view: () => game()?.view ?? null,
    /** 现在看得到的商品 id */
    offers: () => Store.visible().map((o) => o.id),
    /** 走正常的购买流程买一件（调试平台是模拟商店）：返回结果和买完的存档 */
    buy: async (id: string) => {
      const o = Offers.byId(App.config.offers, id);
      if (!o) throw new Error(`没有这个商品：${id}`);
      const r = await Store.buy(o, 'qa');
      ui.refresh();
      return { result: r, state: state() };
    },
  };
  (globalThis as unknown as Record<string, unknown>).__game = api;
  console.log('[qa] window.__game ready');
}
