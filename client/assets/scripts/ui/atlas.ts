// 动态图集（docs/polish.md 第 7 节）：小图和位图缓存的字运行时拼到 2048 的大图上合批。
// 图集只往后加、不回收：字换了内容、页面重建，都占新地方，旧地方要等整张图集空了才放掉。玩一阵子就碎成好几张，
// 同一页的东西散在不同图集里，合批越来越差（首测：玩几关后主页从 11 次绘制涨到 48 次，5 张图集用满）。
// 办法：换页时图集到了 REPACK_AT 张，就清空重拼——所有精灵和字标脏，下一帧按新页面的画法顺序重新进图集。
// 标脏要连「贴图变了」一起标（renderData.textureDirty）：合批按渲染数据里记的贴图哈希比，不重算的话还是旧图集的哈希，
// 明明都在新图集里也合不上（实测重拼后局内 14 → 35 次；标了以后 14 → 4 次）。
import { Label, Node, Sprite, director, dynamicAtlasManager } from 'cc';

/** 到几张就重拼（Boot 里图集是 4096、最多 2 张） */
const REPACK_AT = 2;

function markAll(n: Node): void {
  for (const c of n.components) {
    if (c instanceof Sprite || c instanceof Label) {
      if (c.renderData) c.renderData.textureDirty = true;
      c.markForUpdateRenderData();
    }
  }
  for (const ch of n.children) markAll(ch);
}

/** 换页时调：图集碎了就清空，场景里所有精灵、字（包括藏起来的页面）重新进图集。返回有没有重拼 */
export function tidyAtlas(force = false): boolean {
  if (!dynamicAtlasManager.enabled) return false;
  if (!force && dynamicAtlasManager.atlasCount < REPACK_AT) return false;
  const scene = director.getScene();
  if (!scene) return false;
  // reset：图集里每张小图还原成自己的原图（UV 跟着算回去），图集贴图销毁；标脏后下一帧画的时候重新拼
  dynamicAtlasManager.reset();
  markAll(scene);
  return true;
}
