// 包体压缩：界面图、卡面的 PNG 量化成 256 色调色板（libimagequant，带透明，肉眼无差）。
// 已经是调色板 PNG 的跳过（可以反复跑，不会越压越糊）。
// 用法：node tools/art/compress.mjs [--dry | --check]（--check：有没压过的图就报错，./run.sh check 用）
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const RES = join(ROOT, 'assets/resources');
const DIRS = ['ui/kit', 'ui/icon', 'ui/game', 'ui/bg', 'card', 'ui/decor'];
/** 目录里的 PNG（ui/decor 按空间分了子目录，往下找） */
function pngs(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...pngs(p));
    else if (f.endsWith('.png')) out.push(p);
  }
  return out;
}
const check = process.argv.includes('--check');
const dry = check || process.argv.includes('--dry');

/** PNG 头里的颜色类型：3 = 调色板 */
function isPalette(buf) {
  return buf.length > 25 && buf.readUInt32BE(12) === 0x49484452 && buf[25] === 3;
}

let before = 0;
let after = 0;
let changed = 0;
for (const d of DIRS) {
  // ui/bg 的缩略图在子目录 thumb/ 里，原来就不压（保持原样，只有 ui/decor 往下找）
  const files = d === 'ui/decor' ? pngs(join(RES, d)) : readdirSync(join(RES, d)).filter((f) => f.endsWith('.png')).map((f) => join(RES, d, f));
  for (const p of files) {
    const buf = readFileSync(p);
    before += buf.length;
    if (isPalette(buf)) {
      after += buf.length;
      continue;
    }
    const out = await sharp(buf).png({ palette: true, quality: 95, effort: 10, dither: 1.0, compressionLevel: 9 }).toBuffer();
    if (out.length < buf.length) {
      after += out.length;
      changed++;
      if (!dry) writeFileSync(p, out);
    } else after += buf.length;
  }
}
const mb = (n) => (n / 1048576).toFixed(1);
if (check) {
  if (changed > 0) {
    console.error(`✗ 有 ${changed} 张图没压缩（${mb(before - after)} MB 可省），先跑 ./run.sh art-compress`);
    process.exit(1);
  }
  process.exit(0);
}
console.log(`✓ ${changed} 张压过：${mb(before)} MB → ${mb(after)} MB${dry ? '（--dry，没写文件）' : ''}`);

