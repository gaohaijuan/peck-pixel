// 两个只在生成字体时用的小工具,没有自带类型,这里只写用到的那一点
declare module 'fontkit' {
  export function create(data: Uint8Array): { hasGlyphForCodePoint(cp: number): boolean };
}
declare module 'subset-font' {
  export default function subsetFont(data: Uint8Array, text: string, opt?: { targetFormat?: 'truetype' | 'sfnt' | 'woff' | 'woff2' }): Promise<Uint8Array>;
}
