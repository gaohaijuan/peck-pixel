#!/usr/bin/env node
// 按仓库根目录的 game.json 改写各平台的构建配置和原生工程（docs/10-开发底座.md）。
// ./package.sh 选择微信或原生平台 打包前自动跑；改了 game.json 也可以单独跑：node tools/native/apply.mjs
// 只改下面列出的那几处，别的不动；重复跑结果一样。
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = join(ROOT, 'client');
const game = JSON.parse(readFileSync(join(ROOT, 'game.json'), 'utf8'));
const changed = [];

function write(path, text) {
  const old = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (old === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  changed.push(path.slice(ROOT.length + 1));
}

function edit(path, fn) {
  write(path, fn(readFileSync(path, 'utf8')));
}

const json = (v) => JSON.stringify(v, null, 2) + '\n';
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 工程名：只留字母数字（Xcode / Gradle 工程名里有空格容易出问题） */
const projectName = game.name.en.replace(/[^A-Za-z0-9]/g, '') || game.codeName;
/**
 * 游戏里的语言代码 → iOS 的 .lproj、Android 的 values 目录（繁体给台湾和香港各一份）。
 * 英文是 iOS 的 Base 和 Android 的默认 values；要加语言先在这里加一行，再把代码写进 game.json 的 languages
 */
const LOCALES = {
  en: { ios: 'en', android: [] },
  zh_CN: { ios: 'zh-Hans', android: ['zh-rCN'] },
  zh_TW: { ios: 'zh-Hant', android: ['zh-rTW', 'zh-rHK'] },
  ja: { ios: 'ja', android: ['ja'] },
  ko: { ios: 'ko', android: ['ko'] },
  de: { ios: 'de', android: ['de'] },
  fr: { ios: 'fr', android: ['fr'] },
  es: { ios: 'es', android: ['es'] },
  pt: { ios: 'pt-BR', android: ['pt'] },
  it: { ios: 'it', android: ['it'] },
  ru: { ios: 'ru', android: ['ru'] },
  tr: { ios: 'tr', android: ['tr'] },
};
const appLangs = game.languages.app;
for (const l of appLangs) if (!LOCALES[l]) throw new Error(`game.json 的 languages.app 里有 ${l}，apply.mjs 的 LOCALES 里没有`);
/** 广告总开关（game.json 的 ads.enabled）：关掉时三端都没有广告，原生包里不带广告 SDK */
const adsOn = game.ads.enabled === true;
// 内购（docs/01 4.22）：game.json 的 iap.enabled；关掉时 Android 不链结算库、脚本没有 iap 能力（商店只剩看广告）
const iapOn = game.iap?.enabled === true;
/**
 * 上架包（package.sh 的 iOS IPA、Android AAB，GAME_RELEASE=1）才用 AdMob 后台的真实广告位；其它包（Xcode 工程、模拟器、APK、
 * run.sh 试玩）用 game.json 的 ads.test 里 Google 官方的测试广告位：测试时点到真广告会被 AdMob 判成无效流量。
 * AdMob 应用 ID 一直用真的（UMP 的同意弹窗按它在后台的设置出）。微信的广告位只有一套（微信官方的流量主）
 */
const release = process.env.GAME_RELEASE === '1';
const units = (platform) => (release || !game.ads.test?.[platform] ? game.ads[platform] : game.ads.test[platform]);
/**
 * 云存档（docs/01 4.13）：iOS 用 iCloud 键值存储（ios.cloudSave，签 iCloud 权限）；Android 用 Play 游戏服务的存档
 * （android.playGamesAppId 是 Play 管理中心里 Play 游戏服务的项目 ID，一串数字，空着 = 没有）；微信用云开发数据库（wechat.cloudEnv）
 */
const cloudIos = game.ios?.cloudSave === true;
const playGamesAppId = String(game.android?.playGamesAppId ?? '').trim();
const cloudAndroid = playGamesAppId !== '';

/**
 * 上架包的检查：game.json 里还是占位值就停下，列出要换的（测试反馈 2026-11-23：原来写着「真实广告位」，
 * 实际 game.json 的 ads.ios / ads.android 本身就是 Google 测试 ID，打出来的上架包照样是测试广告）。
 * GAME_PLATFORM（ios / android）只查这一端；确实要用占位值打包（比如先传内部测试轨道）：ALLOW_PLACEHOLDER=1
 */
const GOOGLE_TEST_PUB = 'ca-app-pub-3940256099942544';
function releaseProblems(platform) {
  const out = [];
  const isTest = (v) => typeof v === 'string' && v.includes(GOOGLE_TEST_PUB);
  if (!game.privacyPolicy) out.push('privacyPolicy（隐私政策网址）是空的');
  if (!game.terms) out.push('terms（用户协议网址）是空的');
  if (!game.contactEmail) out.push('contactEmail（联系邮箱）是空的');
  const p = game[platform] ?? {};
  const id = platform === 'ios' ? p.bundleId : p.packageName;
  if (!id || /^com\.example\./.test(id)) out.push(`${platform}.${platform === 'ios' ? 'bundleId' : 'packageName'} 还是占位值（${id || '空'}）`);
  if (platform === 'ios' && !p.team) out.push('ios.team（Apple Team ID）是空的');
  if (platform === 'android' && cloudAndroid && !/^\d+$/.test(playGamesAppId)) out.push(`android.playGamesAppId 格式不对（应为 Play 游戏服务的项目 ID，一串数字）：${playGamesAppId}`);
  if (adsOn) {
    // 应用 ID 和三个广告位都要有、不是测试 ID、格式对（复查反馈：原来空的、缺键的都能过）
    const appId = String(p.admobAppId ?? '').trim();
    if (!appId) out.push(`${platform}.admobAppId 是空的`);
    else if (isTest(appId)) out.push(`${platform}.admobAppId 还是 Google 的示例应用 ID`);
    else if (!/^ca-app-pub-\d+~\d+$/.test(appId)) out.push(`${platform}.admobAppId 格式不对（应为 ca-app-pub-数字~数字）：${appId}`);
    const units = game.ads[platform] ?? {};
    for (const k of ['rewarded', 'interstitial', 'banner']) {
      const v = String(units[k] ?? '').trim();
      // 激励视频必须有；插屏、横幅空着 = 这一版不出（工作室基线第 31 条默认只用激励视频），填了才查
      if (!v) {
        if (k === 'rewarded') out.push(`ads.${platform}.${k} 是空的`);
        continue;
      }
      if (isTest(v)) out.push(`ads.${platform}.${k} 还是 Google 的测试广告位`);
      else if (!/^ca-app-pub-\d+\/\d+$/.test(v)) out.push(`ads.${platform}.${k} 格式不对（应为 ca-app-pub-数字/数字）：${v}`);
    }
  }
  return out;
}
if (release) {
  const platforms = process.env.GAME_PLATFORM ? [process.env.GAME_PLATFORM] : ['ios', 'android'];
  const problems = platforms.flatMap(releaseProblems);
  if (problems.length > 0) {
    console.error(`✗ 上架包还不能打，game.json 里这些还是占位值：\n${problems.map((x) => `  - ${x}`).join('\n')}`);
    if (process.env.ALLOW_PLACEHOLDER !== '1') {
      console.error('  换成正式的再打；确实要先用占位值打（内部测试）：ALLOW_PLACEHOLDER=1 ./package.sh');
      process.exit(1);
    }
    console.error('  ALLOW_PLACEHOLDER=1：照样打，这个包不能上架');
  }
}
if (adsOn) console.log(release ? '· 上架包：用 game.json 的 ads.ios / ads.android（AdMob 后台建的广告位）' : '· 测试包：用 Google 的测试广告位（上架包才用 game.json 里的正式广告位）');

// 1. 游戏运行时读的平台配置（platform/platformConfig.ts）
write(
  join(CLIENT, 'assets/resources/config/platform.json'),
  json({
    name: game.name,
    version: game.version,
    languages: { app: game.languages.app, wechat: game.languages.wechat },
    adsEnabled: adsOn,
    // 设置里「隐私政策」打开的网页
    privacyPolicy: game.privacyPolicy ?? '',
    // 设置 → 隐私与条款：用户协议网页、联系邮箱
    terms: game.terms ?? '',
    contactEmail: game.contactEmail ?? '',
    // 设置里「给个好评」打开的商店页：Android 按包名（还是 com.example 占位时不给）；iOS 要 game.json 的 ios.appStoreId（上架后 App Store Connect 里的数字 ID）
    store: {
      android: game.android?.packageName && !game.android.packageName.startsWith('com.example.') ? `https://play.google.com/store/apps/details?id=${game.android.packageName}` : '',
      ios: game.ios?.appStoreId ? `https://apps.apple.com/app/id${game.ios.appStoreId}?action=write-review` : '',
    },
    // IPA、AAB 和正式网页版（package.sh 第 4 项，GAME_WEB_RELEASE=1）关闭测试模式，包括设置标题的连点入口。
    // 网页版不是商店包，广告位照样用测试的（网页本来就没有广告）
    storeRelease: release || process.env.GAME_WEB_RELEASE === '1',
    levelLab: game.levelLab !== false,
    // 布置小空间的总开关（docs/01 4.21）
    decor: game.decor !== false,
    ads: { ios: units('ios'), android: units('android'), wechat: game.ads.wechat },
    // 云存档（docs/01 4.13）：脚本按这个决定有没有（hasCapability('cloud_save')）
    cloud: { ios: cloudIos, android: cloudAndroid, wechat: game.wechat?.cloudEnv ?? '' },
    // 内购：脚本按这个决定有没有（hasCapability('iap')，iOS、Android；微信小游戏不做）
    iap: iapOn,
  }),
);

// 2. 各平台的 Cocos 构建配置
const buildConfig = (platform) => join(CLIENT, 'build-config', `${platform}.json`);
for (const platform of ['ios', 'android', 'wechatgame']) {
  const path = buildConfig(platform);
  if (!existsSync(path)) continue;
  edit(path, (s) => {
    const c = JSON.parse(s);
    c.packages = c.packages ?? {};
    if (platform === 'ios') {
      c.name = projectName;
      c.packages.ios = { ...c.packages.ios, packageName: game.ios.bundleId, developerTeam: game.ios.team ?? '', targetVersion: game.ios.minVersion };
    } else if (platform === 'android') {
      c.name = projectName;
      c.packages.android = { ...c.packages.android, packageName: game.android.packageName, apiLevel: game.android.targetSdk };
    } else {
      c.packages.wechatgame = { ...c.packages.wechatgame, appid: game.wechat.appid };
    }
    return json(c);
  });
}

// 3. iOS：Info.plist 的版本号、广告那几项（AdMob 应用 ID、跟踪授权说明、SKAdNetwork）；各语言的应用名；链不链广告 SDK
const ios = join(CLIENT, 'native/engine/ios');
if (existsSync(ios)) {
  const plistValue = (s, key, value) => s.replace(new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`), `$1${xml(value)}$2`);
  // 广告那几项：开着广告时放在 ITSAppUsesNonExemptEncryption 前面；关掉时整段去掉
  // （没有跟踪授权弹窗却写了 NSUserTrackingUsageDescription，审核会问）
  const AD_KEYS = /\t<key>GADApplicationIdentifier<\/key>[\s\S]*?<key>SKAdNetworkItems<\/key>\s*<array>[\s\S]*?<\/array>\n/;
  const adKeys = [
    '\t<key>GADApplicationIdentifier</key>',
    `\t<string>${xml(game.ios.admobAppId)}</string>`,
    '\t<key>NSUserTrackingUsageDescription</key>',
    `\t<string>${xml(game.ios.trackingText.en)}</string>`,
    '\t<key>SKAdNetworkItems</key>',
    '\t<array>',
    '\t\t<dict>',
    '\t\t\t<key>SKAdNetworkIdentifier</key>',
    '\t\t\t<string>cstr6suwn9.skadnetwork</string>',
    '\t\t</dict>',
    '\t</array>',
    '',
  ].join('\n');
  edit(join(ios, 'Info.plist'), (s) => {
    // 支持的语言：系统设成这些语言时，系统界面（应用名、权限弹窗）跟着用这种语言
    const locs = appLangs.map((l) => `\t\t<string>${LOCALES[l].ios}</string>`).join('\n');
    s = s.replace(/(<key>CFBundleLocalizations<\/key>\s*<array>)[\s\S]*?(\s*<\/array>)/, `$1\n${locs}$2`);
    s = plistValue(s, 'CFBundleDisplayName', game.name.en);
    s = plistValue(s, 'CFBundleShortVersionString', game.version);
    // iOS 的构建号可以单独加（game.json 的 ios.build：同一版本号重传 App Store Connect 要换构建号），没有就用全局的 build
    s = plistValue(s, 'CFBundleVersion', String(game.ios.build ?? game.build));
    s = s.replace(AD_KEYS, '');
    if (adsOn) s = s.replace('\t<key>ITSAppUsesNonExemptEncryption</key>', `${adKeys}\t<key>ITSAppUsesNonExemptEncryption</key>`);
    return s;
  });
  const strings = (lang) =>
    `/* 由 tools/native/apply.mjs 按 game.json 生成 */\n"CFBundleDisplayName" = "${game.name[lang]}";\n` +
    (adsOn ? `"NSUserTrackingUsageDescription" = "${game.ios.trackingText[lang]}";\n` : '');
  // 各语言的 InfoPlist.strings 由 CMakeLists 构建完拷进 .app（GAME_LPROJ 列目录；Cocos 的模板不带它们，不拷的话各语言的应用名进不了包）
  const lproj = ['Base', ...appLangs.map((l) => LOCALES[l].ios)].join(' ');
  // 工程名：Cocos 构建时也会这样改写，先写好免得每次构建都有改动；GAME_ADS：链不链广告 SDK；GAME_CLOUD：签不签 iCloud 权限（云存档）
  edit(join(ios, 'CMakeLists.txt'), (s) =>
    s
      .replace(/set\(APP_NAME "[^"]*"/, `set(APP_NAME "${projectName}"`)
      .replace(/set\(GAME_ADS (ON|OFF)\)/, `set(GAME_ADS ${adsOn ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_CLOUD (ON|OFF)\)/, `set(GAME_CLOUD ${cloudIos ? 'ON' : 'OFF'})`)
      .replace(/set\(GAME_LPROJ [^)]*\)/, `set(GAME_LPROJ ${lproj})`),
  );
  write(join(ios, 'Base.lproj/InfoPlist.strings'), strings('en'));
  for (const l of appLangs) write(join(ios, `${LOCALES[l].ios}.lproj/InfoPlist.strings`), strings(l));
}

// 4. Android：版本号、AdMob 应用 ID、各语言的应用名；带不带广告 SDK（GAME_ADS）和广告 ID 权限；带不带 Play 游戏服务（GAME_CLOUD，云存档）
const android = join(CLIENT, 'native/engine/android');
if (existsSync(android)) {
  edit(join(android, 'app/build.gradle'), (s) =>
    s
      .replace(/versionCode \d+/, `versionCode ${game.build}`)
      .replace(/versionName "[^"]*"/, `versionName "${game.version}"`)
      .replace(/def GAME_ADS = (true|false)/, `def GAME_ADS = ${adsOn}`)
      .replace(/def GAME_CLOUD = (true|false)/, `def GAME_CLOUD = ${cloudAndroid}`)
      .replace(/def GAME_IAP = (true|false)/, `def GAME_IAP = ${iapOn}`),
  );
  // 广告 ID 权限（连同 Privacy Sandbox 的两个）：关掉广告时显式去掉（tools:node="remove"），Play 后台的「广告 ID」声明就能选不用。
  // AdMob 和 Firebase Analytics 的库都会把它们合并进来，所以开着 Analytics 也要去
  // Privacy Sandbox 的三项（ACCESS_ADSERVICES_*）不管开不开广告一律去掉（公司规矩：用户层技能 game-studio-pipeline 07 第 2 节），清单里写死 tools:node="remove"
  const AD_PERMS = ['com.google.android.gms.permission.AD_ID'];
  edit(join(android, 'app/AndroidManifest.xml'), (s) => {
    s = s.replace(/(android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"\s*android:value=")[^"]*(")/, `$1${game.android.admobAppId}$2`);
    for (const p of AD_PERMS) {
      const re = new RegExp(`<uses-permission android:name="${p.replace(/\./g, '\\.')}"[^>]*/>`);
      s = s.replace(re, `<uses-permission android:name="${p}"${adsOn ? '' : ' tools:node="remove"'}/>`);
    }
    // 应用内购买权限：开着内购时保留（结算库要），关掉时删掉（依赖库合并进来的，带着 Play 会标「含应用内购买」）
    s = s.replace(/<uses-permission android:name="com\.android\.vending\.BILLING"[^>]*\/>/, `<uses-permission android:name="com.android.vending.BILLING"${iapOn ? '' : ' tools:node="remove"'}/>`);
    // AdMob 的全屏广告页换了铺进刘海的主题；关掉广告时没有广告 SDK、也就没有这个类，整个声明去掉
    s = s.replace(
      /<activity\s+android:name="com\.google\.android\.gms\.ads\.AdActivity"[^>]*\/>/,
      adsOn
        ? '<activity\n            android:name="com.google.android.gms.ads.AdActivity"\n            android:theme="@style/GameAdTheme"\n            tools:replace="android:theme"/>'
        : '<activity\n            android:name="com.google.android.gms.ads.AdActivity"\n            tools:node="remove"/>',
    );
    // Play 游戏服务的项目 ID：配了才写（没有 Play 游戏 SDK 时写了也没用）；值是字符串资源，直接写数字会被当成整数读
    s = s.replace(
      /<!-- GAME_PGS_APP_ID -->|<meta-data\s+android:name="com\.google\.android\.gms\.games\.APP_ID"[^>]*\/>/,
      cloudAndroid
        ? '<meta-data android:name="com.google.android.gms.games.APP_ID"\n            android:value="@string/game_services_project_id" />'
        : '<!-- GAME_PGS_APP_ID -->',
    );
    return s;
  });
  const label = (s, name) => s.replace(/(<string name="game_app_name">)[^<]*(<\/string>)/, `$1${xml(name)}$2`);
  edit(join(android, 'res/values/strings.xml'), (s) => label(s, game.name.en));
  write(
    join(android, 'res/values/games.xml'),
    `<resources>\n    <!-- Play 游戏服务的项目 ID（云存档，tools/native/apply.mjs 按 game.json 的 android.playGamesAppId 生成） -->\n    <string name="game_services_project_id" translatable="false">${xml(playGamesAppId)}</string>\n</resources>\n`,
  );
  const localeXml = (name) =>
    `<resources>\n    <!-- 这种系统语言下的应用名（tools/native/apply.mjs 按 game.json 生成） -->\n    <string name="game_app_name">${xml(name).replace(/'/g, "\\'")}</string>\n</resources>\n`;
  for (const l of appLangs) for (const q of LOCALES[l].android) write(join(android, `res/values-${q}/strings.xml`), localeXml(game.name[l]));
}

console.log(changed.length ? `✓ 按 game.json 改了：\n  ${changed.join('\n  ')}` : '✓ 各平台配置和 game.json 一致');
