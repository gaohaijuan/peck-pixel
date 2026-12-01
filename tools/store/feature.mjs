// Play 置顶大图 1024×500:Codex 底图(2:1)缩进安全区 + 程序画的 “Ant Parade” 字标(Lilita One)。
// 用法: node feature.mjs <out.png> <底图.png> <json 参数>
// 参数: patch 盖瑕疵,z 底图高度占比(<1 时四边补边),pad 'mirrorx' 左右改镜像,lines 字标行,cx/cy 字标中心,w 最大宽,size 字号上限
import { chromium } from '/opt/workstation/mcp/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [out, src, json] = process.argv.slice(2);
const P = JSON.parse(json);
const here = dirname(fileURLToPath(import.meta.url));
const font = readFileSync(join(here, '../fonts/LilitaOne-Regular.ttf')).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await b.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
await page.setContent(`<style>@font-face{font-family:L;src:url(data:font/ttf;base64,${font})}html,body{margin:0}canvas{display:block}</style><canvas id=c width=1024 height=500></canvas>`);
await page.evaluate(async ({ img, P }) => {
  await document.fonts.load('100px L');
  const I0 = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = img; });
  // patch:[[x,y,w,h,取色x,取色y],…] 底图坐标，用取色点的颜色盖掉 AI 图里的瑕疵(边缘稍羽化)
  const I = document.createElement('canvas'); I.width = I0.width; I.height = I0.height; const ix = I.getContext('2d'); ix.drawImage(I0, 0, 0);
  for (const [px, py, pw, ph, sx0, sy0] of P.patch || []) {
    const c0 = ix.getImageData(sx0, sy0, 1, 1).data; ix.save(); ix.filter = 'blur(1.5px)'; ix.fillStyle = `rgb(${c0[0]},${c0[1]},${c0[2]})`; ix.fillRect(px, py, pw, ph); ix.restore();
  }
  const c = document.getElementById('c'), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  const W = 1024, H = 500, z = P.z ?? 1;
  const h = H * z * (z < 1 ? 1 : W / H / (I.width / I.height)), w = h * I.width / I.height;
  const dx = (W - w) / 2, dy = (H - h) / 2, sx = w / I.width, sy = h / I.height;
  // 四边补边:拉伸离边 6px 的那一行/列(AI 图最外几像素常有暗边),再把底图边缘羽化盖上去,看不出接缝
  if (dx > 0 || dy > 0) {
    const iw = I.width, ih = I.height, e = 6;
    x.imageSmoothingEnabled = false; // 1px 切片拉伸要用最近邻，双线性会和切片外的透明混成半透明(截图透出白底)
    const f = 22, o = f + 2; // 补边要一直铺到羽化区里面，不然羽化处透底
    x.drawImage(I, e, e, iw - 2 * e, 1, dx, 0, w, dy + o);                // 上
    x.drawImage(I, e, ih - e, iw - 2 * e, 1, dx, dy + h - o, w, dy + o);  // 下
    x.drawImage(I, e, e, 1, ih - 2 * e, 0, dy, dx + o, h);                // 左
    x.drawImage(I, iw - e, e, 1, ih - 2 * e, dx + w - o, dy, dx + o, h);  // 右
    for (const [qx, qy, px, py] of [[0, 0, e, e], [dx + w - o, 0, iw - e, e], [0, dy + h - o, e, ih - e], [dx + w - o, dy + h - o, iw - e, ih - e]])
      x.drawImage(I, px, py, 1, 1, qx, qy, dx + o, dy + o);
    x.imageSmoothingEnabled = true;
    const mx = P.pad === 'mirrorx'; // 左右镜像:背景有物件(罐子)贴边时，拉伸会出横条纹，镜像是无缝的
    if (mx) {
      const bw = (dx + 2) / sx;
      for (const [sx0, tx0] of [[0, 0], [iw - bw, dx + w - 2]]) { x.save(); x.translate(tx0 + dx + 2, dy); x.scale(-1, 1); x.drawImage(I, sx0, 0, bw, ih, 0, 0, dx + 2, h); x.restore(); }
    }
    const t = document.createElement('canvas'); t.width = W; t.height = H; const tx = t.getContext('2d');
    tx.imageSmoothingQuality = 'high'; tx.drawImage(I, dx, dy, w, h); tx.globalCompositeOperation = 'destination-in';
    const gx = tx.createLinearGradient(dx, 0, dx + w, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(f / w, '#000'); gx.addColorStop(1 - f / w, '#000'); gx.addColorStop(1, 'rgba(0,0,0,0)');
    if (!mx) { tx.fillStyle = gx; tx.fillRect(0, 0, W, H); }
    const gy = tx.createLinearGradient(0, dy, 0, dy + h); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(f / h, '#000'); gy.addColorStop(1 - f / h, '#000'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    tx.fillStyle = gy; tx.fillRect(0, 0, W, H);
    x.drawImage(t, 0, 0);
  } else x.drawImage(I, dx, dy, w, h);
  // 字标
  const lines = P.lines, lh = 0.92;
  let size = P.size; x.font = `${size}px L`;
  const widest = Math.max(...lines.map((s) => x.measureText(s).width));
  if (widest > P.w) size = size * P.w / widest;
  x.font = `${size}px L`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
  const total = size * lh * (lines.length - 1);
  const ys = lines.map((_, i) => P.cy - total / 2 + i * size * lh + size * 0.36);
  const each = (fn) => lines.forEach((s, i) => fn(s, P.cx, ys[i]));
  const ow = size * 0.085, ext = size * 0.06;
  // 投影
  x.save(); x.shadowColor = 'rgba(20,6,40,.45)'; x.shadowBlur = size * 0.18; x.shadowOffsetY = size * 0.08;
  x.strokeStyle = '#4A1444'; x.lineWidth = ow * 2; each((s, cx, y) => x.strokeText(s, cx, y + ext)); x.restore();
  // 厚度(往下挤出几层深紫红)
  x.strokeStyle = '#4A1444'; x.fillStyle = '#4A1444'; x.lineWidth = ow * 2;
  for (let k = ext; k > 0; k -= 1) each((s, cx, y) => { x.strokeText(s, cx, y + k); x.fillText(s, cx, y + k); });
  // 描边:紫红外圈 + 细白内圈
  x.strokeStyle = '#7B2A72'; x.lineWidth = ow * 2; each((s, cx, y) => x.strokeText(s, cx, y));
  x.strokeStyle = '#FFF4D6'; x.lineWidth = size * 0.045; each((s, cx, y) => x.strokeText(s, cx, y));
  // 黄色渐变填充
  each((s, cx, y) => { const g = x.createLinearGradient(0, y - size * 0.72, 0, y + size * 0.05); g.addColorStop(0, '#FFE96B'); g.addColorStop(0.55, '#FFC21A'); g.addColorStop(1, '#FF9F0A'); x.fillStyle = g; x.fillText(s, cx, y); });
  // 上半截高光
  const hl = document.createElement('canvas'); hl.width = W; hl.height = H; const hx = hl.getContext('2d');
  hx.font = x.font; hx.textAlign = 'center'; hx.textBaseline = 'alphabetic'; hx.fillStyle = '#fff';
  each((s, cx, y) => hx.fillText(s, cx, y)); hx.globalCompositeOperation = 'source-in';
  ys.forEach((y) => { const g = hx.createLinearGradient(0, y - size * 0.72, 0, y - size * 0.3); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); hx.fillStyle = g; hx.fillRect(0, y - size * 0.8, W, size * 0.5); });
  x.drawImage(hl, 0, 0);
}, { img: 'data:image/png;base64,' + readFileSync(src).toString('base64'), P });
writeFileSync(out, await page.locator('#c').screenshot({ type: 'png' }));
// 50% 预览
await page.evaluate(() => { const c = document.getElementById('c'); c.style.width = '512px'; c.style.height = '250px'; });
writeFileSync(out.replace(/\.png$/, '_50.png'), await page.locator('#c').screenshot({ type: 'png' }));
await b.close();
