// 图片打包时变成字符串:网页版 / App 版是 data URL(整包一个 game.js),微信版是包里的文件路径(esbuild 的 file 方式)
declare module '*.jpg' {
  const src: string;
  export default src;
}
declare module '*.png' {
  const src: string;
  export default src;
}
