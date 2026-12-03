// 字体文件打包时直接变成一段字节(esbuild 的 binary 方式),不用另外下载
declare module '*.ttf' {
  const data: Uint8Array;
  export default data;
}
