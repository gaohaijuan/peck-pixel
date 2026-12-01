// 第二步:用 fg432 + 母版出 Android 各密度资源、Play 512、遮罩预览
import { chromium } from '/opt/workstation/mcp/node_modules/playwright-core/index.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [outDir, masterPath, BG] = process.argv.slice(2);
const du = (p) => 'data:image/png;base64,' + readFileSync(p).toString('base64');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await b.newPage();
const files = await page.evaluate(async ({ fg, master, BG }) => {
  const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h || w; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; return [c, x]; };
  const F = await load(fg), M = await load(master);
  const out = {};
  const scaled = (img, n) => { // 逐级减半缩小,避免一步缩太多发糊/锯齿
    let src = img, w = img.width;
    while (w / 2 >= n) { const [c, x] = cv(w / 2); x.drawImage(src, 0, 0, w / 2, w / 2); src = c; w = w / 2; }
    const [c, x] = cv(n); x.drawImage(src, 0, 0, n, n); return c;
  };
  // 单色层:前景轮廓,深色部位(瞳孔、嘴、紫红描边、方块缝)挖空,保留形状细节
  const [mc, mx] = cv(432); mx.drawImage(F, 0, 0); const md = mx.getImageData(0, 0, 432, 432), d = md.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const t = Math.min(1, Math.max(0, (L - 0.22) / 0.12));
    d[i + 3] = Math.round(d[i + 3] * t); d[i] = d[i + 1] = d[i + 2] = 255;
  }
  mx.putImageData(md, 0, 0);
  // 合成图(背景色 + 前景),裁中间 72dp 可见区 = 288px
  const [comp, cx] = cv(432); cx.fillStyle = BG; cx.fillRect(0, 0, 432, 432); cx.drawImage(F, 0, 0);
  const [vis, vx] = cv(288); vx.drawImage(comp, 72, 72, 288, 288, 0, 0, 288, 288);
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  const shape = (x, n, kind) => {
    x.beginPath();
    if (kind === 'circle') x.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
    else if (kind === 'round') x.roundRect(0, 0, n, n, n * 0.2);
    else if (kind === 'squircle') { // 超椭圆 n=4
      for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.02) { const c = Math.cos(a), s = Math.sin(a); const px = n / 2 + n / 2 * Math.sign(c) * Math.abs(c) ** 0.5, py = n / 2 + n / 2 * Math.sign(s) * Math.abs(s) ** 0.5; a ? x.lineTo(px, py) : x.moveTo(px, py); }
    } else if (kind === 'drop') { x.moveTo(n / 2, 0); x.arc(n / 2, n / 2, n / 2, -Math.PI / 2, Math.PI, true); x.lineTo(0, n); x.lineTo(n / 2, n); x.arc(n / 2, n / 2, n / 2, Math.PI / 2, -Math.PI / 2, true); x.lineTo(n, 0); x.closePath(); x.rect(0, 0, 0, 0); }
    x.closePath();
  };
  const masked = (src, n, kind, pad = 0) => { const [c, x] = cv(n); x.save(); shape(x, n, kind); x.clip(); x.drawImage(scaled(src, n), 0, 0); x.restore(); return c; };
  for (const [k, f] of Object.entries(dens)) {
    out[`mipmap-${k}/ic_launcher_foreground.png`] = scaled(F, 108 * f).toDataURL();
    out[`mipmap-${k}/ic_launcher_monochrome.png`] = scaled(mc, 108 * f).toDataURL();
    out[`mipmap-${k}/ic_launcher.png`] = masked(vis, 48 * f, 'round').toDataURL();
    out[`mipmap-${k}/ic_launcher_round.png`] = masked(vis, 48 * f, 'circle').toDataURL();
  }
  out['play-512.png'] = scaled(M, 512).toDataURL();
  out['fg432.png'] = F.src; out['mono432.png'] = mc.toDataURL(); out['comp432.png'] = comp.toDataURL();
  // 预览:四种遮罩 192px + 单色主题(深/浅)+ 48px 彩色/灰度 + 安全圈
  const [p, px] = cv(1240, 560); px.fillStyle = '#e9e6f2'; px.fillRect(0, 0, 1240, 560);
  px.font = '16px sans-serif'; px.fillStyle = '#333';
  ['circle', 'squircle', 'round', 'drop'].forEach((kind, i) => { px.drawImage(masked(vis, 192, kind), 20 + i * 212, 20); px.fillText(kind, 20 + i * 212, 232); });
  // 单色主题
  const tint = (bg, fgc) => { const [c, x] = cv(192); x.save(); shape(x, 192, 'circle'); x.clip(); x.fillStyle = bg; x.fillRect(0, 0, 192, 192);
    const [t, tx] = cv(288); tx.drawImage(mc, 72, 72, 288, 288, 0, 0, 288, 288); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = fgc; tx.fillRect(0, 0, 288, 288);
    x.drawImage(scaled(t, 192), 0, 0); x.restore(); return c; };
  px.drawImage(tint('#1f2633', '#c6d4ff'), 868, 20); px.fillText('themed dark', 868, 232);
  px.drawImage(tint('#dbe3ff', '#1d2b5c'), 20, 260); px.fillText('themed light', 20, 472);
  // 完整 108dp 层 + 安全圈(66dp)和可见区(72dp)
  const [g, gx] = cv(192); gx.drawImage(scaled(comp, 192), 0, 0); gx.strokeStyle = '#fff'; gx.setLineDash([4, 4]);
  gx.beginPath(); gx.arc(96, 96, 96 * 66 / 108, 0, 7); gx.stroke(); gx.strokeStyle = '#ff0'; gx.strokeRect(96 - 64, 96 - 64, 128, 128);
  px.drawImage(g, 232, 260); px.fillStyle = '#333'; px.fillText('full layer: 66dp circle / 72dp box', 232, 472);
  // 48px
  const sm = masked(vis, 48, 'circle'); px.drawImage(sm, 452, 280); px.drawImage(masked(vis, 48, 'squircle'), 512, 280);
  const [gr, grx] = cv(48); grx.filter = 'grayscale(1)'; grx.drawImage(sm, 0, 0); px.drawImage(gr, 572, 280);
  px.fillStyle = '#111'; px.fillRect(452, 340, 180, 70); px.drawImage(sm, 462, 351); px.drawImage(gr, 522, 351);
  px.fillStyle = '#333'; px.fillText('48px', 452, 432);
  px.drawImage(scaled(M, 192), 660, 260); px.fillText('Play 512 (master)', 660, 472);
  out['preview.png'] = p.toDataURL();
  return out;
}, { fg: du(outDir + '/fg432.png'), master: du(masterPath), BG });
for (const [name, url] of Object.entries(files)) { const f = outDir + '/' + name; mkdirSync(f.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); }
console.log(Object.keys(files).length, 'files');
await b.close();
