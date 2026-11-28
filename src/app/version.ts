// 版本号:打包时由 tools/build.ts 从 package.json 注入。直接用 node 跑测试时没有注入,显示 0.0.0。
// 每出一个试玩版,package.json 的 version 加一个子版本(0.1.0 → 0.1.1 → …),暂停页和窗口标题会跟着变。
declare const __VERSION__: string;

export const VERSION: string = typeof __VERSION__ === 'string' ? __VERSION__ : '0.0.0';
