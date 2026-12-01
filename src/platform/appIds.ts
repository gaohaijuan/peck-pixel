// App 版(安卓 / 苹果)的广告 ID。这里不 import 任何东西,打包脚本也会读它(检查正式包有没有填好)。
//
// 留空 = 还没申请,用谷歌官方的测试 ID 顶着:能看到写着 “Test Ad” 的测试广告,不产生收入,也不会被判作弊。
// 上架前要填的东西(这里两项 + AdMob 应用 ID + Firebase 配置文件)见 docs/ARCHITECTURE.md 第 7 节“App 版”。
// npm run build:app -- --release 会检查全部填好了,有一项没填就不让打正式包。

/** 激励视频广告单元 ID(在 AdMob 后台建,格式 ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy) */
export const REWARDED_AD_UNIT = { android: 'ca-app-pub-9619339310682073/6694039776', ios: '' };

/** 谷歌官方测试 ID(https://developers.google.com/admob/android/test-ads),只在开发包里用 */
export const TEST_REWARDED_AD_UNIT = { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' };
export const TEST_ADMOB_APP_ID = { android: 'ca-app-pub-3940256099942544~3347511713', ios: 'ca-app-pub-3940256099942544~1458002511' };
