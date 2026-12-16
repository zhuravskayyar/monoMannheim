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
   await page.locator('#mm-language-select').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),'de');
   await page.locator('#room-name').fill('Testspieler');
   await page.locator('#room-code').fill('123456');
   for(const [lang,expected,dir] of [['de','Raum erstellen','ltr'],['en','Create room','ltr'],['tr','Oda oluştur','ltr'],['ar','إنشاء غرفة','rtl'],['uk','Створити кімнату','ltr']]){
    await page.locator('#mm-language-select').selectOption(lang);
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.locator('html').getAttribute('dir'),dir);
    assert.ok((await page.locator('[data-room="create"]').innerText()).includes(expected),lang);
    assert.equal(await page.locator('#room-name').inputValue(),'Testspieler');
    assert.equal(await page.locator('#room-code').inputValue(),'123456');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'horizontal overflow '+lang);
   }
   await page.locator('#mm-language-select').selectOption('ar');
   await page.reload();
   await page.locator('#mm-language-select').waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),'ar');
   assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
   assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}
