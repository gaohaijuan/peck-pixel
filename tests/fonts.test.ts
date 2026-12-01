// 字体只留了用到的字(tools/build-font.ts)。文字改了没重新生成字体,这里就不过。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { neededChars } from '../tools/build-font.ts';

test('字体里的字和界面文字对得上(对不上就跑 npm run font)', () => {
  const have = readFileSync(join(import.meta.dirname, '../src/fonts/chars.txt'), 'utf8').trim();
  assert.equal(have, neededChars());
});
