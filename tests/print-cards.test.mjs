import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['uk', 'de', 'en', 'tr', 'ar'];
// Pages alternate front/back: 28 deeds = 4 sheets, 16 cards = 2 sheets.
const PAGES = {properties: 8, chance: 4, chest: 4};

for (const lang of LANGS) test('card PDFs ' + lang, () => {
  for (const [deck, pages] of Object.entries(PAGES)) {
    const b = readFileSync(path.join(root, 'print/cards/mannheim-cards-' + deck + '-' + lang + '.pdf'));
    assert.equal(b.subarray(0, 5).toString(), '%PDF-');
    assert.equal(b.toString('latin1').match(/\/Type\s*\/Page[^s]/g)?.length, pages, deck + ' ' + lang);
    assert.match(b.toString('latin1'), /\/MediaBox\s*\[0 0 59[45]\.\d+ 841\.\d+\]/, 'A4 ' + deck + ' ' + lang);
  }
});

if (process.env.MM_BROWSER === '1') {
  test('Chromium: print studio views render; phones get the ready card PDF', async () => {
    const {chromium} = await import('playwright');
    const server = createServer((req, res) => {
      const f = path.join(root, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(root) || !existsSync(f)) { res.statusCode = 404; return res.end(); }
      res.setHeader('content-type', f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream');
      res.end(readFileSync(f));
    });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    let browser;
    try {
      browser = await chromium.launch({headless: true});
      const context = await browser.newContext({locale: 'en-US', viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => localStorage.setItem('mm.locale.v1', 'en'));
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.locator('.room-link').click();
      await page.locator('[data-view="board"]').click();
      assert.ok(await page.locator('.mm-print-board').isVisible());
      assert.ok(await page.locator('#print').isHidden());
      for (const deck of Object.keys(PAGES)) {
        await page.locator('[data-view="' + deck + '"]').click();
        assert.ok(await page.locator('#print').isVisible(), 'print button for ' + deck);
        const href = await page.locator('.mm-card-pdf').getAttribute('href');
        assert.equal(href, 'print/cards/mannheim-cards-' + deck + '-en.pdf');
        assert.ok(existsSync(path.join(root, href)));
        assert.equal(await page.locator('#view .sheet').count(), PAGES[deck] / 2);
      }
      const [popup] = await Promise.all([context.waitForEvent('page'), page.locator('#print').click()]);
      await popup.close();
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      server.close();
    }
  });
}
