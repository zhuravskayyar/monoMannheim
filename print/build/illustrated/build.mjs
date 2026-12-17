// Illustrated Mono Mannheim board: HTML layout -> Chromium PDF/PNG.
// Usage: node build.mjs <repoDir> <artDir> <outDir>
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {pathToFileURL, fileURLToPath} from 'node:url';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');

const [repo, artDir, outDir] = process.argv.slice(2).map(p => path.resolve(p));
const here = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(outDir, {recursive: true});
const html = readFileSync(path.join(repo, 'index.html'), 'utf8');
const D = JSON.parse(html.match(/<script[^>]*id="data"[^>]*>([\s\S]*?)<\/script>/)[1]);
const U = JSON.parse(readFileSync(path.join(repo, 'i18n/ui.json'), 'utf8'));
const LANGS = (process.env.LANGS || 'uk,de,en,tr,ar').split(',');
const tr = (lang, s) => {
  if (lang === 'uk') return s;
  const v = U[s]?.[lang];
  if (!v) throw Error('Missing translation ' + lang + ': ' + s);
  return v;
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const art = n => pathToFileURL(path.join(artDir, n)).href;
const fontCss = ['noto-sans/400.css', 'noto-sans/700.css', 'noto-sans/800.css', 'noto-sans-arabic/400.css', 'noto-sans-arabic/700.css', 'noto-sans-arabic/800.css']
  .map(f => '<link rel="stylesheet" href="' + pathToFileURL(path.join(here, 'node_modules/@fontsource', f)).href + '">').join('');

// Board geometry in millimetres (landscape, ratio of A-series printable area).
const BW = 584, BH = 410, C = 52, W = (BW - 2 * C) / 9, H = (BH - 2 * C) / 9;
const ink = '#18383b';

function cellBox(i) {
  // Returns centre, unrotated width/height and rotation (outer edge = cell bottom).
  if (i === 0) return {x: BW - C / 2, y: BH - C / 2, w: C, h: C, rot: 0};
  if (i === 10) return {x: C / 2, y: BH - C / 2, w: C, h: C, rot: 90};
  if (i === 20) return {x: C / 2, y: C / 2, w: C, h: C, rot: 180};
  if (i === 30) return {x: BW - C / 2, y: C / 2, w: C, h: C, rot: 270};
  if (i < 10) return {x: BW - C - (i - .5) * W, y: BH - C / 2, w: W, h: C, rot: 0};
  if (i < 20) return {x: C / 2, y: BH - C - (i - 10 - .5) * H, w: H, h: C, rot: 90};
  if (i < 30) return {x: C + (i - 20 - .5) * W, y: C / 2, w: W, h: C, rot: 180};
  return {x: BW - C / 2, y: C + (i - 30 - .5) * H, w: H, h: C, rot: 270};
}

function boardHTML(lang) {
  const draw = tr(lang, 'Витягнути картку');
  const cells = D.board.map(b => {
    const i = b.id, p = D.properties.find(q => q.id === i), g = cellBox(i), corner = i % 10 === 0;
    const band = p?.kind === 'street' ? D.colors[b.type] : null;
    const amount = p ? p.price + ' €' : i === 0 ? '+200 €' : i === 4 ? '−200 €' : i === 38 ? '−100 €' : i === 30 ? '→ 10' : (b.type === 'Шанс' || b.type === 'Громадська колода') ? draw : '';
    const neg = i === 4 || i === 38, pos = i === 0, small = !p && !corner && !neg && !pos;
    return '<div class="cell' + (corner ? ' corner' : '') + (g.w < 40 ? ' narrow' : '') + '" data-cell="' + i + '" style="left:' + (g.x - g.w / 2) + 'mm;top:' + (g.y - g.h / 2) + 'mm;width:' + g.w + 'mm;height:' + g.h + 'mm;transform:rotate(' + g.rot + 'deg)">' +
      (band ? '<div class="band" style="background:' + band + '"></div>' : '') +
      '<div class="name" dir="auto">' + esc(tr(lang, b.name)) + '</div>' +
      '<div class="pic"><img src="' + art('cell-' + String(i).padStart(2, '0') + '.png') + '" alt=""></div>' +
      (amount ? '<div class="amount' + (neg ? ' neg' : pos ? ' pos' : small ? ' small' : '') + '" dir="auto">' + esc(amount) + '</div>' : '') +
      '<div class="num">' + String(i).padStart(2, '0') + '</div></div>';
  }).join('');
  const deck = (img, title, color) => '<div class="deck" style="--deck:' + color + '"><img src="' + art(img) + '" alt=""><b dir="auto">' + esc(title) + '</b><small dir="auto">' + esc(tr(lang, 'Тут лежать картки')) + '</small></div>';
  return '<div class="board" lang="' + lang + '">' +
    '<div class="center">' +
    '<img class="deco palace" src="' + art('palace.png') + '" alt=""><img class="deco tower" src="' + art('water-tower.png') + '" alt="">' +
    '<img class="deco harbor" src="' + art('harbor.png') + '" alt=""><img class="deco park" src="' + art('luisenpark.png') + '" alt="">' +
    '<div class="logo"><span dir="ltr">MONO MANNHEIM</span><small dir="auto">' + esc(tr(lang, 'Термінів немає')) + '</small></div>' +
    '<div class="decks">' + deck('jobcenter.png', tr(lang, 'Джобцентр'), '#55877e') + deck('adventures.png', tr(lang, 'Німецькі пригоди'), '#bd5035') + '</div>' +
    '</div>' + cells + '</div>';
}

const CSS = `
@page{margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}
body{font-family:'Noto Sans','Noto Sans Arabic',sans-serif;color:${ink};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{contain:strict;position:relative;overflow:hidden;background:#fff;break-after:page}.page:last-child{break-after:auto}
.clip{contain:strict;position:absolute;overflow:hidden}
.board{position:absolute;left:0;top:0;width:${BW}mm;height:${BH}mm;background:#fbf8ee;border:.5mm solid ${ink};transform-origin:0 0}
.center{position:absolute;left:${C}mm;top:${C}mm;width:${BW - 2 * C}mm;height:${BH - 2 * C}mm;border:.35mm solid ${ink};
 background-color:#eef2e6;background-image:linear-gradient(#dfe7d6 .25mm,transparent .25mm),linear-gradient(90deg,#dfe7d6 .25mm,transparent .25mm);background-size:16mm 16mm;background-position:-.1mm -.1mm}
.deco{position:absolute;object-fit:contain}
.palace{left:6mm;top:8mm;width:150mm;height:100mm}.tower{right:12mm;top:6mm;width:100mm;height:118mm}
.harbor{left:6mm;bottom:6mm;width:150mm;height:110mm}.park{right:8mm;bottom:6mm;width:125mm;height:115mm}
.logo{position:absolute;left:50%;top:16mm;transform:translateX(-50%);background:${ink};color:#fff;border-radius:5mm;padding:5mm 13mm 4mm;text-align:center;box-shadow:0 1mm 0 #0d2224}
.logo span{display:block;font:800 17mm/1 'Noto Sans',sans-serif;letter-spacing:.4mm;white-space:nowrap}
.logo small{display:block;white-space:nowrap;margin-top:2.4mm;font:700 5.2mm/1.15 'Noto Sans','Noto Sans Arabic',sans-serif;color:#e7c47b;letter-spacing:.3mm;text-transform:uppercase}
.decks{position:absolute;left:50%;top:150mm;transform:translate(-50%,-50%);display:flex;gap:26mm}
.deck{width:84mm;height:98mm;border:.6mm solid #8fa69c;border-radius:5mm;background:#fdfcf6;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:3mm 4mm 5mm;box-shadow:0 1.2mm 0 #c9d4c6;border-top:3mm solid var(--deck)}
.deck img{width:72mm;height:56mm;object-fit:contain;margin-bottom:auto;margin-top:5mm}
.deck b{white-space:nowrap;font:800 6.4mm/1.1 'Noto Sans','Noto Sans Arabic',sans-serif;text-transform:uppercase;text-align:center;color:${ink}}
.deck small{margin-top:1.6mm;font:600 3.6mm/1.2 'Noto Sans','Noto Sans Arabic',sans-serif;color:#536969;text-align:center}
.cell{position:absolute;background:#fffdf6;border:.3mm solid ${ink};display:flex;flex-direction:column;align-items:center;overflow:hidden;padding:0 1.2mm 1mm}
.cell.corner{background:#f4efdf}
.band{flex:none;height:6.5mm;margin:0 -1.2mm;align-self:stretch;border-bottom:.3mm solid ${ink}}
.name{flex:none;height:11.5mm;width:100%;display:flex;align-items:center;justify-content:center;text-align:center;font:800 3.7mm/1.12 'Noto Sans','Noto Sans Arabic',sans-serif;overflow:hidden;padding-top:.8mm;overflow-wrap:anywhere;hyphens:manual}
.narrow .name{font-size:3.15mm}.corner .name{height:13mm;font-size:4.1mm}
.pic{flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center}
.pic img{max-width:100%;max-height:100%;object-fit:contain}
.amount{flex:none;font:800 4.2mm/1.15 'Noto Sans','Noto Sans Arabic',sans-serif;white-space:nowrap;padding-bottom:1.3mm}
.amount.neg{color:#b8322c}.amount.pos{color:#1f7a45}.amount.small{font-size:2.6mm;font-weight:600;color:#536969}
.num{position:absolute;left:1.2mm;bottom:.7mm;font:600 2mm/1 'Noto Sans',sans-serif;color:#6b7f78}
.mark{position:absolute;font:600 2.4mm/1 'Noto Sans','Noto Sans Arabic',sans-serif;color:#536969;white-space:nowrap}
.glue{position:absolute;border:0 dashed #8a9b95}
.tick{position:absolute;background:${ink}}
`;

// Shrinks every label until it fits its box (no overflow, no clipping).
const FIT = `<script>window.fitReady=document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{throw Error('img '+i.src)})))).then(()=>{
for(const el of document.querySelectorAll('.name,.amount,.deck b,.logo small')){let fs=parseFloat(getComputedStyle(el).fontSize),n=0;const free=el.matches('.deck b,.logo small');
 const over=()=>free?el.getBoundingClientRect().width>el.parentElement.getBoundingClientRect().width*.94:(el.scrollHeight>el.clientHeight+.5||el.scrollWidth>el.clientWidth+.5||(el.classList.contains('amount')&&el.getBoundingClientRect().width>el.parentElement.getBoundingClientRect().width));
 if(el.matches('.amount')){el.style.maxWidth='100%';el.style.overflow='hidden'}
 while(over()&&n++<60){fs*=.95;el.style.fontSize=fs+'px'}
 if(over())throw Error('Label does not fit: '+el.textContent)}
return true})</script>`;

function doc(lang, pages) {
  return '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8">' + fontCss + '<style>' + CSS + '</style></head><body>' + pages + FIT + '</body></html>';
}

const PX = 96 / 25.4;
// Single sheet: page w x h, board scaled into printable area with 5 mm margins.
function single(lang, pw, ph, label) {
  const s = Math.min((pw - 10) / BW, (ph - 10) / BH), bw = BW * s, bh = BH * s, x = (pw - bw) / 2, y = (ph - bh) / 2;
  const page = '<div class="page" style="width:' + pw + 'mm;height:' + ph + 'mm"><div class="clip" style="left:' + x + 'mm;top:' + y + 'mm;width:' + bw + 'mm;height:' + bh + 'mm">' +
    boardHTML(lang).replace('class="board"', 'class="board" style="zoom:' + s + '"') + '</div></div>';
  return {html: doc(lang, page), w: pw, h: ph, label};
}

// Tiled: cols x rows sheets of pw x ph, 5 mm margin, 10 mm overlap between neighbours.
function tiled(lang, cols, rows, pw, ph, label) {
  const aw = pw - 10, ah = ph - 10, cw = cols * aw - (cols - 1) * 10, ch = rows * ah - (rows - 1) * 10;
  const s = Math.min(cw / BW, ch / BH), bw = BW * s, bh = BH * s, ox = (cw - bw) / 2, oy = (ch - bh) / 2;
  let pages = '';
  const n = cols * rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c + 1, sx = c * (aw - 10), sy = r * (ah - 10);
    let extra = '';
    // Corner ticks around printable area.
    for (const [tx, ty] of [[5, 5], [pw - 5, 5], [5, ph - 5], [pw - 5, ph - 5]]) {
      extra += '<div class="tick" style="left:' + (tx - (tx < pw / 2 ? 4 : 0)) + 'mm;top:' + (ty - .1) + 'mm;width:4mm;height:.2mm;' + (tx < pw / 2 ? '' : 'transform:translateX(0)') + '"></div>';
    }
    // Overlap guide: where the next sheet's printable edge lands.
    if (c < cols - 1) extra += '<div class="glue" style="left:' + (5 + aw - 10) + 'mm;top:5mm;height:' + ah + 'mm;border-left-width:.25mm"></div>';
    if (r < rows - 1) extra += '<div class="glue" style="top:' + (5 + ah - 10) + 'mm;left:5mm;width:' + aw + 'mm;border-top-width:.25mm"></div>';
    extra += '<div class="mark" dir="ltr" style="left:6mm;top:1.3mm">MONO MANNHEIM · ' + label + ' · ' + k + '/' + n + ' · 10 mm · 100%</div>';
    pages += '<div class="page" style="width:' + pw + 'mm;height:' + ph + 'mm"><div class="clip" style="left:5mm;top:5mm;width:' + aw + 'mm;height:' + ah + 'mm">' +
      '<div style="position:absolute;left:' + (ox - sx) + 'mm;top:' + (oy - sy) + 'mm">' +
      boardHTML(lang).replace('class="board"', 'class="board" style="zoom:' + s + '"') + '</div></div>' + extra + '</div>';
  }
  return {html: doc(lang, pages), w: pw, h: ph, label, pages: n};
}

const browser = await chromium.launch();
const report = [];
for (const lang of LANGS) {
  const variants = {
    'a2': single(lang, 594, 420, 'A2'),
    'a3': single(lang, 420, 297, 'A3'),
    'a2-4xa4': tiled(lang, 2, 2, 297, 210, 'A2 · 4 × A4'),
    'a3-2xa4': tiled(lang, 2, 1, 210, 297, 'A3 · 2 × A4'),
  };
  for (const [id, v] of Object.entries(variants)) {
    const page = await browser.newPage({viewport: {width: Math.round(v.w * PX), height: Math.round(v.h * PX)}});
    const file = path.join(outDir, 'tmp-' + id + '-' + lang + '.html');
    writeFileSync(file, v.html);
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => window.fitReady);
    await page.pdf({path: path.join(outDir, 'mannheim-' + id + '-' + lang + '.pdf'), width: v.w + 'mm', height: v.h + 'mm', printBackground: true, preferCSSPageSize: false});
    if (id === 'a2' || id === 'a3') {
      // Raw high-resolution render; Python finalises exact 300 dpi pixel size.
      const target = Math.round(v.w / 25.4 * 300);
      await page.close();
      const big = await browser.newPage({viewport: {width: Math.round(v.w * PX), height: Math.round(v.h * PX)}, deviceScaleFactor: target / Math.round(v.w * PX)});
      await big.goto(pathToFileURL(file).href);
      await big.evaluate(() => window.fitReady);
      await big.screenshot({path: path.join(outDir, 'raw-' + id + '-' + lang + '.png')});
      if (id === 'a2') {
        const prev = await browser.newPage({viewport: {width: Math.round(v.w * PX), height: Math.round(v.h * PX)}, deviceScaleFactor: 1100 / Math.round(v.w * PX)});
        await prev.goto(pathToFileURL(file).href);
        await prev.evaluate(() => window.fitReady);
        await prev.screenshot({path: path.join(outDir, 'preview-' + lang + '.png')});
        await prev.close();
      }
      await big.close();
    } else await page.close();
    report.push(lang + ' ' + id + ' ok');
  }
}
await browser.close();
console.log(report.join('\n'));
