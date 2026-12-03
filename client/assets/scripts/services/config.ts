// 配置表（数值只在这里，CLAUDE.md 硬性约束 5）。两份：
//   外壳 config/*.json：economy（经济）、ads（广告位与频控）、cards（收藏卡）、shell_ui（庆祝/失败/提示的时间点）、theme（主题表）、decor（布置小空间）、skin（部件的影子边，./run.sh theme 生成）
//   玩法 config/game/<玩法 id>/*.json：levels（关卡索引）、levels/level_XXXX（每关一份，./run.sh level-gen / level-import 生成）、tuning（玩法手感，玩法块自己读）、
//   玩法块另外要的（GameplayModule.configFiles，比如排序玩法的出题参数 gen）
// 启动时读一次外壳的和关卡索引；每关的文件进关时读。
import { JsonAsset, resources } from 'cc';
import type { AdsConfig, CardDef, DecorConfig, EconomyConfig, OffersConfig, ShellUiConfig } from '../core/config';
import { levelFileName, type GameRules, type LevelBase, type LevelKind } from '../core/gameplay';
import type { LevelIndex } from '../core/levels/table';
import type { Theme } from '../core/theme';

function describe(v: unknown): string {
  if (typeof v !== 'object' || v === null) return String(v);
  const o = v as Record<string, unknown>;
  return `${v.constructor?.name} keys=${Object.keys(o).join(',')} json=${typeof o.json}`;
}

export function loadJson<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, JsonAsset, (err: Error | null, asset: JsonAsset) => {
      // 成功时 Cocos 传的 err 是 undefined 而不是声明里的 null，只能按真假判断
      if (err) reject(err);
      else if (asset === null || asset === undefined || asset.json === null || asset.json === undefined)
        reject(new Error(`配置表读不出来: ${path}（${describe(asset)}）`));
      else resolve(asset.json as T);
    });
  });
}

export interface SkinMeta {
  pieces: Record<string, { kind: string; w: number; h: number; m: [number, number, number, number] }>;
}

export class Config {
  eco!: EconomyConfig;
  ads!: AdsConfig;
  ui!: ShellUiConfig;
  theme!: Theme;
  skin!: SkinMeta;
  levels!: LevelIndex;
  /** 玩法的手感数值（config/game/<玩法 id>/tuning.json，玩法块自己解释） */
  tuning: Record<string, unknown> = {};
  /** 玩法块另外要的配置（名字 → 内容） */
  game: Record<string, unknown> = {};
  cards: CardDef[] = [];
  /** 布置小空间的表（config/decor.json，docs/01 4.21）；总开关关着也照读（很小） */
  decor: DecorConfig = { spaces: [] };
  /** 内购商品（config/offers.json）；没有这个文件 = 不卖东西 */
  offers: OffersConfig = { offers: [] };
  cardById = new Map<string, CardDef>();
  private levelCache = new Map<number, LevelBase>();

  constructor(
    private readonly rules: GameRules<LevelBase, unknown, unknown>,
    private readonly files: string[] = [],
  ) {}

  private get dir(): string {
    return `config/game/${this.rules.id}`;
  }

  async load(): Promise<void> {
    const [eco, ads, cards, ui, theme, skin, levels, tuning, decor, offers] = await Promise.all([
      loadJson<EconomyConfig>('config/economy'),
      loadJson<AdsConfig>('config/ads'),
      loadJson<{ cards: CardDef[] }>('config/cards'),
      loadJson<ShellUiConfig>('config/shell_ui'),
      loadJson<Theme>('config/theme'),
      loadJson<SkinMeta>('config/skin'),
      loadJson<LevelIndex>(`${this.dir}/levels`),
      loadJson<Record<string, unknown>>(`${this.dir}/tuning`),
      loadJson<DecorConfig>('config/decor'),
      loadJson<OffersConfig>('config/offers').catch(() => ({ offers: [] }) as OffersConfig),
    ]);
    const extra = await Promise.all(this.files.map((f) => loadJson<unknown>(`${this.dir}/${f}`)));
    this.files.forEach((f, i) => (this.game[f] = extra[i]));
    this.ui = ui;
    this.eco = eco;
    this.ads = ads;
    this.theme = theme;
    this.skin = skin;
    this.levels = levels;
    this.tuning = tuning;
    this.decor = decor;
    this.offers = offers;
    this.cards = cards.cards;
    for (const c of this.cards) this.cardById.set(c.id, c);
  }

  /** 关卡总数（不循环：超过就是全部通关，Meta.allCleared） */
  get levelCount(): number {
    return this.levels.total;
  }

  /** 第 id 关是普通关、难关还是超难关（关卡索引里写着） */
  kindOf(id: number): LevelKind {
    return this.levels.levels[id - 1]?.kind ?? 'normal';
  }

  /** 读一关（config/game/<玩法 id>/levels/level_XXXX.json），按玩法规则校验；读过的留着 */
  async loadLevel(id: number): Promise<LevelBase> {
    const hit = this.levelCache.get(id);
    if (hit) return hit;
    const raw = await loadJson<unknown>(`${this.dir}/levels/${levelFileName(id)}`);
    // 目标过关率、机制可以只写在索引里
    const e = this.levels.levels[id - 1];
    const { level, issues } = this.rules.parseLevel(raw);
    if (!level) throw new Error(`第 ${id} 关的数据不对：${issues.map((i) => i.msg).join('；')}`);
    if (e && level.pass === undefined && e.pass !== undefined) level.pass = e.pass;
    if (e && !level.mechanics && e.mechanics) level.mechanics = e.mechanics;
    this.levelCache.set(id, level);
    return level;
  }
}
