import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { Script } from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const dict=JSON.parse(html.match(/const dict=(\{[^\n]+\});\nconst languages/)[1]);
const data=JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const cyr=/[\u0400-\u04ff]/u;
test('all dictionary entries contain four nonempty translations',()=>{
 for(const [key,values] of Object.entries(dict)) {
  assert.equal(values.length,4,key);
  for(const value of values) assert.ok(typeof value==='string'&&value.trim(),key);
 }
});
test('all executable inline scripts parse',()=>{
 for(const [,attrs,body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  if(!attrs.includes('application/json')) new Script(body);
 }
});
for(const collection of ['board','properties','chance','chest']){
 test(collection+' localization coverage',()=>{
  const missing=[];
  for(const row of data[collection]) for(const [field,value] of Object.entries(row)){
   if(typeof value==='string'&&cyr.test(value)&&!dict[value])missing.push(row.id+'.'+field+': '+value);
  }
  assert.equal(missing.length,0,missing.join('\n'));
 });
}
if(process.env.MM_BROWSER==='1'){
 test('Chromium: locale switches, persists, RTL and lobby form survives',async()=>{
  const {chromium}=await import('playwright');
  const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
   browser=await chromium.launch({headless:true});
   const context=await browser.newContext({locale:'de-DE',viewport:{width:390,height:844}});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#mm-language [data-mm-lang="de"]').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),'de');
   const bar=page.locator('#mm-language');
   assert.equal(await bar.locator('button').count(),5);
   const initial=await bar.boundingBox();
   assert.ok(initial&&initial.width<=390);
   const flagOrder=await bar.locator('button').evaluateAll(bs=>bs.map(b=>b.dataset.mmLang));
   assert.deepEqual(flagOrder,['uk','de','en','tr','ar']);
   await page.locator('#room-name').fill('Testspieler');
   await page.locator('#room-code').fill('123456');
   for(const [lang,expected,dir] of [['de','Raum erstellen','ltr'],['en','Create room','ltr'],['tr','Oda oluştur','ltr'],['ar','إنشاء غرفة','rtl'],['uk','Створити кімнату','ltr']]){
    await page.locator('#mm-language [data-mm-lang="'+lang+'"]').click();
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.locator('html').getAttribute('dir'),dir);
    const pos=await bar.boundingBox(),panel=await page.locator('#room-panel').boundingBox();
    assert.ok(pos&&panel&&pos.y+pos.height<=panel.y+1,'language bar must reserve space');
    assert.ok(Math.abs(pos.x-initial.x)<1&&Math.abs(pos.y-initial.y)<1,'language bar must not shift in RTL');
    assert.equal(await bar.locator('[aria-pressed="true"]').getAttribute('data-mm-lang'),lang);
    for(const button of await bar.locator('button').all()){const b=await button.boundingBox();assert.ok(b&&b.width>=44&&b.height>=44);}

    assert.ok((await page.locator('[data-room="create"]').innerText()).includes(expected),lang);
    assert.equal(await page.locator('#room-name').inputValue(),'Testspieler');
    assert.equal(await page.locator('#room-code').inputValue(),'123456');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow '+lang);
   }
   await page.locator('#mm-language [data-mm-lang="ar"]').click();
   await page.reload();
   await page.locator('#mm-language [data-mm-lang="de"]').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),'ar');
   assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
   assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}

if(process.env.MM_BROWSER==='1'){
 test('Chromium: sent mail receipt localizes both decks without translating player names',async()=>{
  const {chromium}=await import('playwright');
  const sent=html.match(/function sentMarkup\(\)\{[^\n]+\}/)[0];
  const title=html.match(/const mailTitle=d=>[^;]+;/)[0];
  const fixture=(name,deck)=>new Script(title+'\n'+sent+'\nsentMarkup()').runInNewContext({
   mailReceipt:{name,deck},mailPlane:()=>'',esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  });
  const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
   browser=await chromium.launch({headless:true});
   const page=await browser.newPage({locale:'de-DE',viewport:{width:320,height:700}});
   const errors=[];page.on('pageerror',err=>errors.push(err.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#mm-language [data-mm-lang="de"]').waitFor();
   const cases=[['de','Jobcenter','Deutsche Abenteuer'],['en','Jobcenter','German adventures'],['tr','Jobcenter','Almanya maceraları'],['ar','مكتب العمل','مغامرات ألمانيا'],['uk','Джобцентр','Німецькі пригоди']];
   for(const name of ['Ярослав','Банк','أحمد']){
    for(const deck of ['chest','chance']){
     await page.evaluate(markup=>{
      let dialog=document.getElementById('qa-mail');
      if(!dialog){dialog=document.createElement('dialog');dialog.id='qa-mail';dialog.style.cssText='width:calc(100% - 24px);max-width:380px;padding:18px';document.body.append(dialog)}
      dialog.innerHTML=markup;
      if(!dialog.open)dialog.show();
     },fixture(name,deck));
     for(const [lang,chest,chance] of cases){
      await page.evaluate(lang=>window.mmLocale.set(lang),lang);
      assert.equal(await page.locator('#qa-mail .mm-sent-deck').innerText(),deck==='chest'?chest:chance,lang+' '+deck);
      assert.equal(await page.locator('#qa-mail .mm-sent-recipient').innerText(),name);
      const expected=lang==='uk'?'Лист надіслано':dict['Лист надіслано'][['de','en','tr','ar'].indexOf(lang)];
      assert.equal(await page.locator('#qa-mail h2').innerText(),expected);
      const a=await page.locator('#qa-mail [data-mm="active"]').boundingBox(),b=await page.locator('#qa-mail [data-mm="close"]').boundingBox();
      assert.ok(a&&b&&b.y>=a.y+a.height,'buttons must not overlap');
     }
    }
   }
   assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}

if(process.env.MM_BROWSER==='1'){
 test('Chromium: mixed labels, localized ledger, player and banker screens across five locales',async()=>{
  const {chromium}=await import('playwright');
  const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
   browser=await chromium.launch({headless:true});
   const names=['Ярослав','Банк','أحمد'];
   const players=names.map((name,i)=>({name,id:'p'+i,money:1500,design:'graphite'}));
   const assets=Object.fromEntries(data.properties.map(p=>[p.id,{owner:[1,3].includes(p.id)?'p0':null,level:0,mortgaged:false}]));
   const log=[{title:'Ярослав · Купівля · Шенау',amount:60,at:1,from:'p0',to:'bank'},{title:'Банк → Ярослав · Переказ',amount:50,at:2,from:'p1',to:'p0'},{title:'Застава · Шенау',amount:30,at:3,from:'bank',to:'p0'}];
   const state={version:1,players,assets,log},mail={active:null,held:[],history:[],counts:{chance:16,chest:16}};
   const langs=['de','en','tr','ar','uk'];
   const tr=(key,l)=>l==='uk'?key:dict[key][langs.indexOf(l)];
   for(const role of ['host','player']){
    const page=await browser.newPage({locale:'de-DE',viewport:{width:390,height:844}});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/api/room',async route=>{
     await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({id:'p0',code:'123456',version:1,started:true,online:players.map(p=>p.id),rejoins:[],state,mail})});
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#room-name').fill(names[0]);
    if(role==='player')await page.locator('#room-code').fill('123456');
    await page.locator('[data-room="'+(role==='host'?'create':'join')+'"]').click();
    await page.locator(role==='host'?'.bt-shell':'.wallet-shell').waitFor();
    for(const width of [320,390,430]){
     await page.setViewportSize({width,height:844});
     const bar=page.locator('#mm-language'),panel=page.locator('#room-panel');
     const b=await bar.boundingBox(),p=await panel.boundingBox();
     assert.ok(b&&p&&b.x>=0&&b.x+b.width<=width&&b.y+b.height<=p.y+1,'language strip must fit '+role+' at '+width);
    }
    await page.setViewportSize({width:390,height:844});
    for(const l of langs){
     await page.locator('#mm-language [data-mm-lang="'+l+'"]').click();
     const translated=await page.evaluate(({source,names,properties})=>window.mmLedger(source,names,properties),{source:log[0].title,names,properties:data.properties});
     assert.equal(translated,'Ярослав · '+tr('Купівля',l)+' · '+tr('Шенау',l));
     assert.equal(await page.evaluate(()=>window.mmT('16 карток у колоді')),tr('{n} карток у колоді',l).replace('{n}','16') === '{n} карток у колоді'?'16 карток у колоді':tr('{n} карток у колоді',l).replace('{n}','16'));
     assert.equal(await page.evaluate(()=>window.mmT('Застава · Шенау')),tr('Застава',l)+' · '+tr('Шенау',l));
     assert.equal(await page.evaluate(()=>window.mmT('Монополія · 2/2')),tr('Монополія',l)+' · 2/2');
     if(role==='host'){
      await page.locator('[data-bt-tab="property"]').click();
      assert.ok((await page.locator('.bt-proplist').innerText()).includes(tr('Шенау',l)));
      await page.locator('[data-bt-tab="history"]').click();
      assert.ok((await page.locator('.bt-ledger').innerText()).includes(translated));
      await page.locator('[data-bt-tab="mail"]').click();
      assert.ok((await page.locator('.mm-decks').innerText()).includes(tr('Джобцентр',l)));
     }else{
      await page.locator('[data-wallet-tab="assets"]').click();
      assert.ok((await page.locator('[data-wallet-view="assets"]').innerText()).includes(tr('Монополія',l)));
      await page.locator('[data-room="deed"][data-deed-id="1"]').click();
      assert.equal(await page.locator('#uc-deed-dialog h2').innerText(),tr('Шенау',l));
      await page.locator('#uc-deed-close').click();
      await page.locator('[data-wallet-tab="history"]').click();
      assert.ok((await page.locator('[data-wallet-view="history"]').innerText()).includes(translated));
      await page.locator('[data-wallet-tab="players"]').click();
      assert.ok((await page.locator('[data-wallet-view="players"]').innerText()).includes('Банк'));
      await page.locator('[data-room="pay"][data-target="p1"]').click();
      assert.equal(await page.locator('.uc-pay-route b').nth(1).innerText(),'Банк');
      await page.locator('#pay-close').click();
     }
    }
    assert.deepEqual(errors,[]);
    await page.close();
   }
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}
