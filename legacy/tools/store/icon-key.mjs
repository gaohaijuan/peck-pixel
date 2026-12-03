// 图标各规格:前景抠品红底 → 自适应前景/单色层/旧版图标/Play 512/遮罩预览。全部在无窗口浏览器的 canvas 里做。
import { chromium } from '/opt/workstation/mcp/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [fgPath, masterPath, outDir, Rarg] = process.argv.slice(2);
const R = Number(Rarg || 132);
const du = (p) => 'data:image/png;base64,' + readFileSync(p).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await b.newPage();
const res = await page.evaluate(async ({ fg, master, R }) => {
  const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; };
  const F = await load(fg), M = await load(master);
  // 1. 抠品红:按到 #FF00FF 的距离算透明度,半透明边缘反解出原色(去品红溢色)
  const W = F.width, H = F.height, k = cv(W, H), kx = k.getContext('2d');
  kx.drawImage(F, 0, 0); const id = kx.getImageData(0, 0, W, H), d = id.data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], bl = d[i + 2];
    const dist = Math.hypot(r - 255, g, bl - 255);
    let a = Math.min(1, Math.max(0, (dist - 40) / 80));
    if (a > 0 && a < 1) {
      d[i] = Math.min(255, Math.max(0, (r - (1 - a) * 255) / a));
      d[i + 1] = Math.min(255, Math.max(0, g / a));
      d[i + 2] = Math.min(255, Math.max(0, (bl - (1 - a) * 255) / a));
    }
    d[i + 3] = Math.round(a * 255);
    if (a > 0.5) { const p = i / 4, x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  kx.putImageData(id, 0, 0);
  // 2. 外接圆:以包围盒中心为圆心,迭代往最远点挪一点,得到近似最小外接圆
  const pts = [];
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) if (d[(y * W + x) * 4 + 3] > 128) pts.push([x, y]);
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, step = 0.1;
  for (let it = 0; it < 400; it++) {
    let far = pts[0], fd = 0;
    for (const p of pts) { const q = (p[0] - cx) ** 2 + (p[1] - cy) ** 2; if (q > fd) { fd = q; far = p; } }
    cx += (far[0] - cx) * step; cy += (far[1] - cy) * step; step *= 0.985;
  }
  let rmax = 0; for (const p of pts) rmax = Math.max(rmax, Math.hypot(p[0] - cx, p[1] - cy));
  // 3. 背景色:母版里离主体远的地方取样,取中位数
  const mc = cv(M.width, M.height), mx = mc.getContext('2d'); mx.drawImage(M, 0, 0);
  const samp = []; for (const [sx, sy] of [[60, 60], [600, 1200], [1190, 1190], [1200, 60], [627, 20], [30, 627], [1220, 700], [300, 1230]]) { const p = mx.getImageData(sx, sy, 1, 1).data; samp.push([p[0], p[1], p[2]]); }
  const center = mx.getImageData(Math.round(M.width * 0.3), Math.round(M.height * 0.1), 1, 1).data;
  // 4. 432 前景
  const fg432 = cv(432), fx = fg432.getContext('2d'); fx.imageSmoothingQuality = 'high';
  const s = R / rmax; fx.translate(216, 216); fx.scale(s, s); fx.translate(-cx, -cy); fx.drawImage(k, 0, 0);
  return { url: fg432.toDataURL(), W, H, bbox: [x0, y0, x1, y1], cx, cy, rmax, s, samp, center: [...center].slice(0, 3) };
}, { fg: du(fgPath), master: du(masterPath), R });
mkdirSync(outDir, { recursive: true });
writeFileSync(outDir + '/fg432.png', Buffer.from(res.url.split(',')[1], 'base64'));
delete res.url; console.log(JSON.stringify(res));
await b.close();
