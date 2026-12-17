// Card sheets (property deeds, Chance, Community Chest) -> A4 PDFs, one file per deck and language.
// Pages alternate: front sheet, back sheet (backs mirrored for long-edge duplex).
// Usage: node build.mjs <repoDir> <fontsourceDir> <outDir>
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');

const [repo, fonts, outDir] = process.argv.slice(2).map(p => path.resolve(p));
mkdirSync(outDir, {recursive: true});
const LANGS = (process.env.LANGS || 'uk,de,en,tr,ar').split(',');
const DECKS = ['properties', 'chance', 'chest'];
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.js': 'text/javascript'};
const server = createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  const file = u.startsWith('/@fontsource/') ? path.join(fonts, u.slice(13)) : path.join(repo, u === '/' ? 'index.html' : u);
  if (!file.startsWith(repo) && !file.startsWith(fonts) || !existsSync(file)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
  r.end(readFileSync(file));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const fontCss = ['noto-sans/400.css', 'noto-sans/700.css', 'noto-sans/800.css', 'noto-sans-arabic/400.css', 'noto-sans-arabic/700.css', 'noto-sans-arabic/800.css'];
const browser = await chromium.launch();
for (const lang of LANGS) {
  const page = await browser.newPage({viewport: {width: 1200, height: 900}});
  await page.addInitScript(l => { try { localStorage.setItem('mm.locale.v1', l) } catch {} }, lang);
  await page.goto(base);
  await page.locator('.room-link').click();
  for (const deck of DECKS) {
    await page.locator('[data-view="' + deck + '"]').click();
    await page.waitForTimeout(300);
    const fronts = await page.$$eval('#view .sheet', s => s.map(x => x.outerHTML));
    await page.locator('#side').click();
    await page.waitForTimeout(300);
    const backs = await page.$$eval('#view .sheet', s => s.map(x => x.outerHTML));
    if (fronts.length !== backs.length) throw Error('Sheet count mismatch ' + deck);
    await page.evaluate(([f, b, css]) => {
      document.getElementById('view').innerHTML = '<div class="sheet-wrap">' + f.map((x, i) => x + b[i]).join('') + '</div>';
      for (const c of css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/@fontsource/' + c; document.head.appendChild(l); }
      const st = document.createElement('style');
      st.textContent = '.print-card,.print-card *{font-family:"Noto Sans","Noto Sans Arabic",sans-serif!important}';
      document.head.appendChild(st);
    }, [fronts, backs, fontCss]);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.emulateMedia({media: 'print'});
    const file = path.join(outDir, 'mannheim-cards-' + deck + '-' + lang + '.pdf');
    writeFileSync(file, await page.pdf({preferCSSPageSize: true, printBackground: true}));
    console.log(path.basename(file), fronts.length * 2, 'pages');
    await page.emulateMedia({media: 'screen'});
    await page.locator('#side').click();
  }
  await page.close();
}
await browser.close();
server.close();
