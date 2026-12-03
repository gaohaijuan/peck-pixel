// 脚本和 iOS 原生之间的桥（docs/04 第 5 节）：收 platformNative.ts 发来的 game.* 事件，调广告、震动、分享、统计。
#import <Foundation/Foundation.h>

@interface GameBridge : NSObject
/** App 启动时（application:didFinishLaunchingWithOptions:）调一次：初始化 Firebase（统计） */
+ (void)launch;
/** AppDelegate 启动时调一次：注册事件 */
+ (void)setup;
@end
