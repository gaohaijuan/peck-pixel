// npm run build        → dist/web(网页版,可直接部署的静态文件)
// npm run dev          → 同上,并在 http://<本机IP>:5173 起一个带自动重新打包的服务,手机连同一个网络就能试玩
// npm run build:wx     → dist-wx(微信小游戏工程目录,用微信开发者工具打开)

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as esbuild from 'esbuild';

const root = join(import.meta.dirname, '..');
const serve = process.argv.includes('--serve');
const wechat = process.argv.includes('--wechat');
const version: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

const common: esbuild.BuildOptions = {
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !serve,
  sourcemap: serve,
  logLevel: 'info',
  define: { __VERSION__: JSON.stringify(version) },
};

if (wechat) {
  const out = join(root, 'dist-wx');
  mkdirSync(out, { recursive: true });
  await esbuild.build({ ...common, entryPoints: [join(root, 'src/main.wx.ts')], outfile: join(out, 'game.js') });
  writeFileSync(join(out, 'game.json'), JSON.stringify({ deviceOrientation: 'portrait', showStatusBar: false }, null, 2) + '\n');
  // appid 先用游客号;注册好小游戏后换成真实的 appid
  writeFileSync(join(out, 'project.config.json'), JSON.stringify({ appid: 'touristappid', compileType: 'game', projectname: 'peck-pixel', setting: { es6: false, minified: false } }, null, 2) + '\n');
} else {
  const out = join(root, 'dist/web');
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web/index.html'), join(out, 'index.html'));
  const options = { ...common, entryPoints: [join(root, 'src/main.web.ts')], outfile: join(out, 'game.js') };
  if (serve) {
    const ctx = await esbuild.context(options);
    await ctx.watch();
    const { port } = await ctx.serve({ servedir: out, host: '0.0.0.0', port: 5173 });
    console.log(`试玩地址:http://localhost:${port}  (同一网络下的手机用 http://<本机IP>:${port})`);
  } else {
    await esbuild.build(options);
  }
}
