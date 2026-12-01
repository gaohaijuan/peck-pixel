// npm run build        → dist/web(网页版,可直接部署的静态文件)
// npm run dev          → 同上,并在 http://<本机IP>:5173 起一个带自动重新打包的服务,手机连同一个网络就能试玩
// npm run build:wx     → dist-wx(微信小游戏工程目录,用微信开发者工具打开)
// npm run build:app    → dist/app,再 npx cap sync 拷进 android/、ios/ 原生工程(开发包:测试广告)
//   加 -- --release    → 正式包:先检查广告 ID、Firebase 配置文件都填好了,没填好就不打
// npm run apk          → build:app 之后用 gradle 编一个安卓调试包,拷到 dist/apk/<游戏名>-<版本>.apk
// npm run aab          → 正式包检查 + build:app -- --release + gradle 编未签名 AAB,拷到 dist/aab/<游戏名>-<版本>-<code>-unsigned.aab
//                        (签名在 Windows 上做:上传密钥只在那边的保险库里,见 docs/ARCHITECTURE.md 第 7 节)

import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import * as esbuild from 'esbuild';
import { neededChars } from './build-font.ts';

const root = join(import.meta.dirname, '..');
const serve = process.argv.includes('--serve');
const wechat = process.argv.includes('--wechat');
const app = process.argv.includes('--app');
const release = process.argv.includes('--release');
const apk = process.argv.includes('--apk');
const aab = process.argv.includes('--aab');
const version: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

const common: esbuild.BuildOptions = {
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !serve,
  sourcemap: serve,
  logLevel: 'info',
  // 图片:网页版 / App 版直接打进 game.js(data URL);微信版另外改成单独的文件(见下面)
  loader: { '.ttf': 'binary', '.jpg': 'dataurl', '.png': 'dataurl' },
  define: { __VERSION__: JSON.stringify(version), __APP_RELEASE__: JSON.stringify(release) },
};

// 字体只留了用到的字:文字改了没重新生成字体,新字会掉回系统字体,所以这里拦一下
const fontChars = join(root, 'src/fonts/chars.txt');
if (!existsSync(fontChars) || readFileSync(fontChars, 'utf8').trim() !== neededChars()) {
  console.error('界面文字变了,字体里缺字:先跑 npm run font');
  process.exit(1);
}

if (wechat) {
  const out = join(root, 'dist-wx');
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'src/fonts/ui.ttf'), join(out, 'fonts/ui.ttf'));
  cpSync(join(root, 'src/fonts/num.ttf'), join(out, 'fonts/num.ttf'));
  // 微信包里图片是单独的文件(art/ 下),代码里拿到的是文件路径
  await esbuild.build({ ...common, loader: { '.ttf': 'binary', '.jpg': 'file', '.png': 'file' }, assetNames: 'art/[name]', entryPoints: [join(root, 'src/main.wx.ts')], outfile: join(out, 'game.js') });
  writeFileSync(join(out, 'game.json'), JSON.stringify({ deviceOrientation: 'portrait', showStatusBar: false }, null, 2) + '\n');
  // appid 先用游客号;注册好小游戏后换成真实的 appid
  writeFileSync(join(out, 'project.config.json'), JSON.stringify({ appid: 'touristappid', compileType: 'game', projectname: 'peck-pixel', setting: { es6: false, minified: false } }, null, 2) + '\n');
} else if (app) {
  if (aab && !release) throw new Error('AAB 只打正式包:加 --release');
  if (release) checkRelease();
  const out = join(root, 'dist/app');
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web/index.html'), join(out, 'index.html'));
  // Firebase 插件的网页实现会引用 firebase 包;App 里走原生实现,用不到,不打进包
  await esbuild.build({ ...common, entryPoints: [join(root, 'src/main.app.ts')], outfile: join(out, 'game.js'), external: ['firebase/*'] });
  syncNativeVersion();
  execFileSync('npx', ['cap', 'sync'], { cwd: root, stdio: 'inherit' });
  if (apk) buildApk();
  if (aab) buildAab();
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

/** 正式包上架前要填的东西,一项一项查(说明见 docs/ARCHITECTURE.md 第 7 节“App 版”) */
function checkRelease(): void {
  const missing: string[] = [];
  const ids = readFileSync(join(root, 'src/platform/appIds.ts'), 'utf8');
  const unit = ids.match(/REWARDED_AD_UNIT = \{ android: '([^']*)', ios: '([^']*)' \}/);
  if (!unit?.[1]) missing.push('src/platform/appIds.ts:安卓激励视频广告单元 ID');
  const testApp = /ca-app-pub-3940256099942544~/;
  const strings = join(root, 'android/app/src/main/res/values/strings.xml');
  if (!existsSync(strings) || testApp.test(readFileSync(strings, 'utf8'))) missing.push('android/app/src/main/res/values/strings.xml:admob_app_id 还是谷歌测试 ID');
  if (!existsSync(join(root, 'android/app/google-services.json'))) missing.push('android/app/google-services.json(Firebase 后台下载)');
  // 首版只上 Google Play(2026-12-01):苹果那边的广告 ID、Firebase 配置文件不查
  const legal = JSON.parse(readFileSync(join(root, 'src/data/legal.json'), 'utf8')) as { privacy: string; terms: string };
  if (!/^https:\/\/www\.tengdagames\.com\/games\/[a-z0-9-]+\/privacy\//.test(legal.privacy)) missing.push('src/data/legal.json:隐私政策网址不是官网的游戏法律页');
  if (!/^https:\/\/www\.tengdagames\.com\/games\/[a-z0-9-]+\/terms\//.test(legal.terms)) missing.push('src/data/legal.json:用户协议网址不是官网的游戏法律页');
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  if (!/release \{[^}]*minifyEnabled true[^}]*proguard-android-optimize\.txt/.test(gradle)) missing.push('android/app/build.gradle:正式包要开 R8(minifyEnabled true + proguard-android-optimize.txt)');
  const cap = JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8')) as { appId: string };
  if (cap.appId.startsWith('com.example') || !cap.appId.startsWith('com.tengdagames.')) missing.push(`capacitor.config.json:appId 还是占位的 ${cap.appId}(上架后不能再改,定了正式名字再改)`);
  if (missing.length) {
    console.error('正式包还缺这些,先填好再打:\n' + missing.map((m) => '  · ' + m).join('\n'));
    process.exit(1);
  }
}

/** 原生工程的版本号跟着 package.json 走:versionName = 0.1.3,versionCode = 0×10000 + 1×100 + 3 */
function syncNativeVersion(): void {
  const [a, b, c] = version.split('.').map(Number);
  const code = a * 10000 + b * 100 + c;
  const gradle = join(root, 'android/app/build.gradle');
  if (existsSync(gradle)) {
    const s = readFileSync(gradle, 'utf8').replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${version}"`);
    writeFileSync(gradle, s);
  }
  const pbx = join(root, 'ios/App/App.xcodeproj/project.pbxproj');
  if (existsSync(pbx)) {
    const s = readFileSync(pbx, 'utf8').replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${code};`);
    writeFileSync(pbx, s);
  }
}

/** 用 gradle 编安卓调试包。JAVA_HOME / ANDROID_HOME 没设就用本机默认装的位置 */
function buildApk(): void {
  const env = { ...process.env };
  env.JAVA_HOME ??= join(homedir(), '.local/opt/jdk-21');
  env.ANDROID_HOME ??= join(homedir(), 'Android/Sdk');
  const props = join(root, 'android/local.properties');
  if (!existsSync(props)) writeFileSync(props, `sdk.dir=${env.ANDROID_HOME}\n`);
  execFileSync('./gradlew', ['assembleDebug', '--no-daemon', '-q', '--max-workers=4'], { cwd: join(root, 'android'), stdio: 'inherit', env });
  const name = (JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8')).appName as string).replace(/\s+/g, '');
  // 不能放 dist/app:那是 App 的网页目录,会被整个打进下一个安装包
  mkdirSync(join(root, 'dist/apk'), { recursive: true });
  const dest = join(root, `dist/apk/${name}-${version}.apk`);
  copyFileSync(join(root, 'android/app/build/outputs/apk/debug/app-debug.apk'), dest);
  console.log(`安卓调试包:${dest}`);
}

/** 用 gradle 编未签名的正式 AAB(R8 开着)。上一次的产物先删掉,只认这次的(10b H) */
function buildAab(): void {
  const env = { ...process.env };
  env.JAVA_HOME ??= join(homedir(), '.local/opt/jdk-21');
  env.ANDROID_HOME ??= join(homedir(), 'Android/Sdk');
  const props = join(root, 'android/local.properties');
  if (!existsSync(props)) writeFileSync(props, `sdk.dir=${env.ANDROID_HOME}\n`);
  const built = join(root, 'android/app/build/outputs/bundle/release/app-release.aab');
  rmSync(built, { force: true });
  execFileSync('./gradlew', ['bundleRelease', '--no-daemon', '-q', '--max-workers=4'], { cwd: join(root, 'android'), stdio: 'inherit', env });
  const name = (JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8')).appName as string).replace(/\s+/g, '');
  const [a, b, c] = version.split('.').map(Number);
  mkdirSync(join(root, 'dist/aab'), { recursive: true });
  const dest = join(root, `dist/aab/${name}-${version}-${a * 10000 + b * 100 + c}-unsigned.aab`);
  copyFileSync(built, dest);
  console.log(`安卓正式包(未签名):${dest}`);
  // 原生调试符号:包里的 .so 都是依赖库带的(本机没装 NDK,AGP 的 debugSymbolLevel 用不了),
  // 按 Play 要求的“每个 ABI 一个目录”把合并后的 .so 打成 zip,和 AAB 一起上传(去掉 Play 的“缺少调试符号”警告)
  const libs = join(root, 'android/app/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib');
  if (existsSync(libs)) {
    const sym = dest.replace(/-unsigned\.aab$/, '-native-debug-symbols.zip');
    rmSync(sym, { force: true });
    execFileSync('python3', ['-c', 'import shutil,sys; shutil.make_archive(sys.argv[1][:-4], "zip", sys.argv[2])', sym, libs], { stdio: 'inherit' });
    console.log(`原生调试符号:${sym}`);
  }
}
