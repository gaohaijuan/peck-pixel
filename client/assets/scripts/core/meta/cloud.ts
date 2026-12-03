// 云存档：本机存档和云端那份怎么选（docs/01 4.13「云存档」）。纯逻辑，读写云端在 services/cloud.ts 和平台层。
//
// 规则（用户 2026-11-27 定：自动选，不弹窗问）：关数高的那份赢；关数一样，存得晚的赢（savedAt，各设备自己的系统时间）。
// 这台设备还没和云端同步过（新装、清了数据）时关数一样算云端赢：新装的第 1 关不会盖掉另一台设备上第 1 关攒的金币。
// 云端那份是别的存档版本（另一台设备装的是新版本）：这一次不读也不写，免得旧版本把新格式的存档改坏。
import { deepCopy, isObject } from '../util';
import * as PlayerData from './playerData';
import type { EconomyConfig } from '../config';
import type { GameSaveCodec } from '../gameplay';
import type { SaveData } from './save';

/** 云端那份的外壳：关数、时间单放一份，比较时不用整份解开 */
export interface CloudPayload {
  v: 1;
  /** 存档进度关 */
  level: number;
  /** 存档的 savedAt（存这份时的 unix 秒） */
  at: number;
  save: Record<string, unknown>;
}

/** same：两边一样；local：用本机的，传上去；cloud：换成云端的；skip：云端是别的存档版本，这次不动 */
export type Choice = 'same' | 'local' | 'cloud' | 'skip';

export function pack(save: SaveData): string {
  const p: CloudPayload = { v: 1, level: save.level, at: save.savedAt, save: save as unknown as Record<string, unknown> };
  return JSON.stringify(p);
}

/** 解云端的文本：空串（云端还没有）、坏了、外壳不对都返回 null */
export function unpack(text: string): CloudPayload | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.save)) return null;
  if (typeof raw.level !== 'number' || typeof raw.at !== 'number') return null;
  return raw as unknown as CloudPayload;
}

/**
 * 选哪一份。cloud 为 null（云端没有，或者那份坏了）时用本机的、传上去盖掉。
 * synced：这台设备和云端同步过（传上去过或者换成过云端的）
 */
export function choose(local: SaveData, cloud: CloudPayload | null, synced: boolean): Choice {
  if (!cloud) return 'local';
  if (cloud.save.version !== PlayerData.VERSION) return 'skip';
  if (cloud.level === local.level && cloud.at === local.savedAt) return 'same';
  if (cloud.level !== local.level) return cloud.level > local.level ? 'cloud' : 'local';
  if (!synced) return 'cloud';
  return cloud.at > local.savedAt ? 'cloud' : 'local';
}

/**
 * 换成云端那份。留本机的：设置（音乐、音效、震动、语言是跟着设备走的），第一次打开的那天取两边早的。
 * 正在打的关（playing）清掉：那一局的现场在另一台设备上，这里续不了，也不按中途离开扣命
 */
export function adopt(local: SaveData, cloud: CloudPayload, eco: EconomyConfig, codec?: GameSaveCodec): SaveData {
  const data = PlayerData.load(deepCopy(cloud.save), eco, codec);
  data.settings = deepCopy(local.settings);
  data.playing = 0;
  const days = [local.installDay, data.installDay].filter((d) => d >= 0);
  data.installDay = days.length ? Math.min(...days) : -1;
  return data;
}
