import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { Script } from 'node:vm';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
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
    // Joining now enters the real browser fullscreen mode. Leave it before resizing
    // the emulated viewport so the existing responsive-layout checks still run.
    if(await page.evaluate(()=>!!document.fullscreenElement)){
     await page.locator('#mm-fullscreen').click();
     await page.waitForFunction(()=>!document.fullscreenElement);
    }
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

async function verifyBankerModes(source,gameData,crypto,assert){
 const {randomBytes,randomInt,createHash}=crypto;
 const rooms=new Map();const clone=x=>JSON.parse(JSON.stringify(x));
 class Pool {
  async connect(){return this} release(){}
  async query(sql,args=[]){
   if(sql.startsWith('SELECT * FROM rooms WHERE payload')){const [key]=args;const rows=[...rooms.values()].filter(r=>r.payload.auth[key]===r.payload.host&&!r.payload.closed).map(clone);return {rows,rowCount:rows.length}}
   if(sql.startsWith('INSERT INTO rooms')){const [code,payload]=args;if(rooms.has(code))return {rowCount:0,rows:[]};const r={code,version:1,payload:JSON.parse(payload)};rooms.set(code,r);return {rowCount:1,rows:[clone(r)]}}
   if(sql.startsWith('SELECT * FROM rooms WHERE code')){const r=rooms.get(args[0]);return {rowCount:r?1:0,rows:r?[clone(r)]:[]}}
   if(sql.startsWith('UPDATE rooms')){const [payload,code,version]=args,r=rooms.get(code);if(!r||r.version!==version)return {rowCount:0,rows:[]};r.payload=JSON.parse(payload);r.version++;return {rowCount:1,rows:[clone(r)]}}
   return {rowCount:0,rows:[]}
  }
 }
 const module={exports:{}};
 new Function('require','module','process',source)(name=>name==='pg'?{Pool}:name==='node:crypto'?crypto:name==='../auction.js'?require('../server/auction.js'):gameData,module,{env:{}});
 const keys=Array.from({length:10},()=>randomBytes(16).toString('hex'));
 async function call(secret,action,extra={}){let status,result;const res={setHeader(){},status(s){status=s;return this},json(x){result=x;return this}};await module.exports({method:'POST',body:{secret,action,...extra}},res);return {status,...result}}
 const std=await call(keys[0],'create',{name:'Host'});
 assert.equal(std.bankerMode,'standard');assert.equal(std.state.players.length,1);assert.equal(std.state.players[0].id,std.id);
 const j=await call(keys[1],'join',{code:std.code,name:'Player'});
 assert.equal(j.status,200);const start=await call(keys[0],'begin',{code:std.code});assert.equal(start.state.players.length,2);assert.ok(start.state.players.every(p=>p.money===1500));
 const request=randomBytes(16).toString('hex'),op={type:'pay',to:j.id,amount:50,from:'bank'};
 const pay=await call(keys[0],'op',{code:std.code,asPlayer:true,request,op});
 assert.equal(pay.status,200);assert.equal(pay.state.players.find(p=>p.id===std.id).money,1450);assert.equal(pay.state.players.find(p=>p.id===j.id).money,1550);
 const retry=await call(keys[0],'op',{code:std.code,asPlayer:true,request,op});assert.equal(retry.state.players[0].money,1450);
 const denied=await call(keys[0],'op',{code:std.code,asPlayer:true,request:randomBytes(16).toString('hex'),op:{type:'buy',actor:j.id,id:1}});assert.equal(denied.status,403);
 const bank=await call(keys[2],'create',{name:'Banker',bankerMode:'banker-only'});assert.equal(bank.bankerMode,'banker-only');assert.equal(bank.state.players.length,0);
 assert.equal((await call(keys[2],'begin',{code:bank.code})).status,400);
 for(let i=3;i<9;i++)assert.equal((await call(keys[i],'join',{code:bank.code,name:'Player '+i})).status,200);
 assert.equal((await call(keys[9],'join',{code:bank.code,name:'Extra'})).status,409);
 const begun=await call(keys[2],'begin',{code:bank.code});assert.equal(begun.state.players.length,6);assert.ok(begun.state.players.every(p=>p.money===1500));assert.ok(begun.state.players.every(p=>p.id!==bank.id));
 assert.equal((await call(keys[2],'cardDesign',{code:bank.code,design:'graphite'})).status,403);
 assert.equal((await call(keys[2],'op',{code:bank.code,asPlayer:true,request:randomBytes(16).toString('hex'),op:{type:'pay',to:begun.state.players[0].id,amount:50}})).status,403);
 const admin=await call(keys[2],'op',{code:bank.code,request:randomBytes(16).toString('hex'),op:{type:'pay',from:'bank',to:begun.state.players[0].id,amount:200}});assert.equal(admin.state.players[0].money,1700);
 const resume=await call(keys[2],'state',{code:bank.code});assert.equal(resume.bankerMode,'banker-only');assert.equal(resume.state.players.length,6);
 // Drive real API handler through a mortgage bankruptcy and two authenticated bids.
 const req=()=>randomBytes(16).toString('hex');
 const hostOp=op=>call(keys[0],'op',{code:std.code,request:req(),op});
 const playerOp=(secret,op,request=req())=>call(secret,'op',{code:std.code,request,op});
 assert.equal((await hostOp({type:'buy',actor:std.id,id:1})).status,200);
 const mortgage=await hostOp({type:'mortgage',actor:std.id,id:1});assert.equal(mortgage.status,200);
 const debtor=mortgage.state.players.find(p=>p.id===std.id);
 const zero=await hostOp({type:'pay',from:std.id,to:'bank',amount:debtor.money});
 assert.equal(zero.status,200);assert.equal(!!zero.state.players.find(p=>p.id===std.id).bankrupt,false);assert.equal(zero.state.assets[1].owner,std.id);
 assert.equal((await hostOp({type:'bankrupt',actor:std.id,to:std.id})).status,400);assert.equal((await playerOp(keys[1],{type:'bankrupt',actor:std.id,to:'bank'})).status,403);
 const bankrupted=await hostOp({type:'bankrupt',actor:std.id,to:'bank'});
 assert.equal(bankrupted.status,200);assert.equal(bankrupted.state.players.find(p=>p.id===std.id).bankrupt,true);
 assert.equal(bankrupted.state.assets[1].owner,null);
 const auction=bankrupted.state.auction.active;assert.equal(auction.turn,j.id);
 const forbidden=await hostOp({type:'pay',from:'bank',to:j.id,amount:10});assert.equal(forbidden.status,409);
 const wrong=await playerOp(keys[0],{type:'auctionBid',auctionId:auction.id,turnNo:auction.turnNo,amount:10});assert.equal(wrong.status,403);
 const opBid={type:'auctionBid',auctionId:auction.id,turnNo:auction.turnNo,amount:10},bidRequest=req();
 const before=bankrupted.state.players.find(p=>p.id===j.id).money;
 const won=await playerOp(keys[1],opBid,bidRequest);assert.equal(won.status,200);assert.equal(won.state.assets[1].owner,j.id);assert.equal(won.state.players.find(p=>p.id===j.id).money,before-10);
 const duplicate=await playerOp(keys[1],opBid,bidRequest);assert.equal(duplicate.status,200);assert.equal(duplicate.state.players.find(p=>p.id===j.id).money,before-10);
 const badPay=await playerOp(keys[0],{type:'pay',to:j.id,amount:1});assert.equal(badPay.status,400);
 // Banker-only host can run an auction but cannot make bids.
 const startedAuction=await call(keys[2],'op',{code:bank.code,request:req(),op:{type:'auction',id:3}});assert.equal(startedAuction.status,200);
 const lot=startedAuction.state.auction.active;
 assert.equal((await call(keys[2],'op',{code:bank.code,request:req(),op:{type:'auctionBid',auctionId:lot.id,turnNo:lot.turnNo,amount:10}})).status,403);

}

test('banker modes and player-scoped room operations',async()=>verifyBankerModes(readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8'),JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8')),await import('node:crypto'),assert));
if(process.env.MM_BROWSER==='1'){
 test('Chromium: standard host switches to the same wallet; banker-only host has no wallet',async()=>{
  const {chromium}=await import('playwright');
  const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
   browser=await chromium.launch({headless:true});
   for(const bankerMode of ['standard','banker-only']){
    const page=await browser.newPage({locale:'en-US',viewport:{width:320,height:700}});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    const host={id:'host',name:'Host',money:1500},players=[...(bankerMode==='standard'?[host]:[]),{id:'p1',name:'One',money:1500},{id:'p2',name:'Two',money:1500}];
    const state={version:1,players,assets:Object.fromEntries(data.properties.map(p=>[p.id,{owner:null,level:0,mortgaged:false}])),log:[]},mail={active:null,held:[],history:[],counts:{chance:16,chest:16}};
    let creates=0;
    await page.route('**/api/room',async route=>{
     const body=route.request().postDataJSON();if(body.action==='create'){creates++;assert.equal(body.bankerMode,bankerMode)}
     await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({id:'host',code:'123456',version:1,bankerMode,started:true,online:players.map(p=>p.id),rejoins:[],state,mail})});
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#room-name').fill('Host');
    assert.equal(await page.locator('input[name="mm-banker-mode"][value="standard"]').isChecked(),true);
    await page.locator('input[name="mm-banker-mode"][value="'+bankerMode+'"]').check();
    await page.locator('[data-room="create"]').click();await page.locator('.bt-shell').waitFor();
    if(bankerMode==='standard'){
     await page.locator('[data-room="show-wallet"]').click();await page.locator('.wallet-shell').waitFor();
     assert.equal(await page.locator('.wallet-top h2').innerText(),'Host');
     await page.reload();await page.locator('.wallet-shell').waitFor();
     await page.locator('[data-room="show-bank"]').click();await page.locator('.bt-shell').waitFor();
    }else{assert.equal(await page.locator('[data-room="show-wallet"]').count(),0);assert.equal(await page.locator('.room-members>span').count(),2)}
    assert.equal(creates,1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.deepEqual(errors,[]);await page.close();
   }
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}


test('guided turns enforce ownership, phase, stale requests, rent, doubles and jail',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function createTurnEngine('),source.indexOf('const Turn=createTurnEngine('));
 const factory=new Script(body+'\ncreateTurnEngine').runInNewContext();
 const D=JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8'));
 let dice=[2,3,1,1,1,1,1,1];
 const E={rent:()=>25},Mail={issue:()=>({id:'letter'})},check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const T=factory(D,E,Mail,()=>dice.shift(),check);
 const p={gameMode:'assisted',state:{players:[{id:'a'},{id:'b'}],assets:{5:{owner:'b',level:0,mortgaged:false}}}};
 T.init(p);
 const act=(id,type,serial=p.state.turn.serial)=>T.operate(p,id,{type,serial});
 assert.throws(()=>act('b','turnRoll'));act('a','turnRoll');assert.equal(p.state.turn.landing.cell,5);assert.equal(p.state.turn.landing.amount,25);
 assert.throws(()=>act('a','turnRoll'));assert.throws(()=>act('a','turnEnd'));act('a','turnArrive');act('a','turnEnd');assert.equal(p.state.turn.actor,'b');
 p.state.turn.positions.b=9;
 for(let i=0;i<2;i++){act('b','turnRoll');act('b','turnArrive');act('b','turnEnd');}
 act('b','turnRoll');assert.equal(p.state.turn.positions.b,10);assert.equal(p.state.turn.landing.kind,'jail');assert.equal(p.state.turn.jail.b,1);
});


test('player trade is restricted to the active turn and settles both deeds atomically',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8');
 const bank=new Script(source.slice(source.indexOf('function createBankEngine('),source.indexOf('const E=createBankEngine('))+'\ncreateBankEngine').runInNewContext();
 const factory=new Script(source.slice(source.indexOf('function createTradeEngine('),source.indexOf('const Trade=createTradeEngine('))+'\ncreateTradeEngine').runInNewContext();
 const D=JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8')),E=bank(D);
 const check=(v,m)=>{if(!v)throw Error(m)},T=factory(D,E,()=>'offer1',check);
 const p={gameMode:'assisted',state:E.fresh(['A','B','C'])};
 p.state.turn={actor:'p0',phase:'land',serial:1};p.state.assets[1].owner='p0';p.state.assets[3].owner='p1';
 const propose={type:'tradePropose',give:1,want:3,to:'p1',cash:50,serial:1};
 assert.throws(()=>T.operate(p,'p1',propose,'r1'));T.operate(p,'p0',propose,'r2');
 assert.throws(()=>T.operate(p,'p2',{type:'tradeAccept',offer:'offer1'},'r3'));
 p.state.players[1].money=0;assert.throws(()=>T.operate(p,'p1',{type:'tradeAccept',offer:'offer1'},'r4'));assert.equal(p.state.assets[1].owner,'p0');assert.equal(p.state.assets[3].owner,'p1');
 p.state.players[1].money=1500;T.operate(p,'p1',{type:'tradeAccept',offer:'offer1'},'r5');
 assert.equal(p.state.assets[1].owner,'p1');assert.equal(p.state.assets[3].owner,'p0');assert.equal(p.state.players[0].money,1550);assert.equal(p.state.players[1].money,1450);
 assert.throws(()=>T.operate(p,'p1',{type:'tradeAccept',offer:'offer1'},'r6'));
 T.operate(p,'p0',{...propose,give:3,want:null,cash:0},'r7');p.state.turn.actor='p1';assert.equal(T.reconcile(p),true);assert.equal(p.state.tradeOffer,null);
});


test('new guided room rules block debt and allow explicit settlement and purchase',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8'),D=JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8'));
 const E=new Script(source.slice(source.indexOf('function createBankEngine('),source.indexOf('const E=createBankEngine('))+'\ncreateBankEngine').runInNewContext()(D);
 const R=new Script(source.slice(source.indexOf('function createRules('),source.indexOf('const Rules=createRules('))+'\ncreateRules').runInNewContext({randomInt:()=>1})(D,E,require('../server/auction.js'),(v,m)=>{if(!v)throw Error(m)});
 const p={rulesVersion:2,variant:'business',state:E.fresh(['A','B'])};p.state.turn={actor:'p0',phase:'land',serial:2,dice:[2,3],round:1,landing:{cell:5,kind:'rent',salary:0,fee:0}};p.state.assets[5].owner='p1';R.init(p);R.arrive(p);assert.equal(R.clear(p),false);R.operate(p,'p0',{type:'turnSettle',key:'rent',serial:2},'rent');assert.equal(R.clear(p),true);assert.equal(p.state.players[0].money,1475);
 p.state.turn.landing={cell:3,kind:'free',salary:0,fee:0};R.arrive(p);R.operate(p,'p0',{type:'turnBuy',serial:2},'buy');assert.equal(p.state.assets[3].owner,'p0');assert.equal(R.clear(p),true);
 R.operate(p,'p0',{type:'loanTake',serial:2},'loan');R.operate(p,'p0',{type:'invest',serial:2},'invest');p.state.turn.round=2;R.onNext(p,1);assert.equal(p.state.economy.loans.p0,210);assert.equal(p.state.economy.investments.p0,103);
});


test('optional modes: quick winner, crisis, hardcore and team rules',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8'),D=JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8'));
 const E=new Script(source.slice(source.indexOf('function createBankEngine('),source.indexOf('const E=createBankEngine('))+'\ncreateBankEngine').runInNewContext()(D);
 const R=new Script(source.slice(source.indexOf('function createRules('),source.indexOf('const Rules=createRules('))+'\ncreateRules').runInNewContext({randomInt:()=>1})(D,E,require('../server/auction.js'),(v,m)=>{if(!v)throw Error(m)});
 const make=(variant,n=2)=>{const p={rulesVersion:2,variant,state:E.fresh(Array.from({length:n},(_,i)=>'P'+i))};p.state.turn={actor:'p0',phase:'roll',serial:1,round:1};R.init(p);return p};
 const q=make('quick');q.state.players[0].money=1600;q.state.turn.round=16;R.onNext(q,15);assert.equal(q.state.turn.phase,'finished');assert.equal(q.state.economy.winners[0],'p0');
 const c=make('crisis');c.state.turn.round=3;R.onNext(c,2);assert.equal(c.state.players[0].money,1600);assert.equal(c.state.economy.event.round,3);
 const h=make('hardcore');h.state.turn.deadline=0+1;assert.equal(R.reconcile(h),true);assert.equal(h.state.turn.actor,'p1');
 const t=make('team',4);t.state.players[1].bankrupt=t.state.players[3].bankrupt=true;assert.equal(R.reconcile(t),true);assert.equal(t.state.economy.winners.join(','),'p0,p2');
});


test('regressions: exact debts, mail insolvency, investment protection, hardcore pause and manual history',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8'),D=JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8'));
 const extract=(name,after)=>source.slice(source.indexOf('function '+name+'('),source.indexOf(after))+'\n'+name;
 const E=new Script(extract('createBankEngine','const E=createBankEngine(')).runInNewContext()(D),Auction=require('../server/auction.js');
 let seq=0,dice=[];const randomInt=(a,b)=>b===undefined?0:(dice.shift()??a),check=(v,m)=>{if(!v)throw Error(m)};
 const Mail=new Script(extract('createMailEngine','const Mail=createMailEngine(')).runInNewContext()(D,E,randomInt,()=>String(++seq));
 const R=new Script(extract('createRules','const Rules=createRules(')).runInNewContext({randomInt})(D,E,Auction,check);
 const T=new Script(extract('createTurnEngine','const Turn=createTurnEngine(')).runInNewContext({Rules:R})(D,E,Mail,randomInt,check);
 const make=(variant='classic')=>{const p={started:true,gameMode:'assisted',rulesVersion:2,variant,state:E.fresh(['A','B','C'])};T.init(p);R.init(p);Mail.init(p);return p};
 const p=make();p.state.assets[5].owner='p1';dice=[2,3];T.operate(p,'p0',{type:'turnRoll',serial:1});T.operate(p,'p0',{type:'turnArrive',serial:2});
 const ref={serial:3,keys:['rent'],remaining:25};R.checkDebtRef(p,'p0','p1',ref);
 p.state=E.apply(p.state,{type:'pay',from:'p0',to:'p1',amount:10});R.credit(p,'p0','p1',10);assert.throws(()=>R.checkDebtRef(p,'p0','p1',ref));
 assert.equal(p.state.turn.obligations[0].settled,10);R.operate(p,'p0',{type:'turnSettle',key:'rent',serial:3},'r');assert.equal(p.state.players[0].money,1475);assert.equal(p.state.players[1].money,1525);assert.equal(R.clear(p),true);
 const m=make();m.state.players[0].money=0;m.state.turn.phase='mail';m.state.turn.mailId='m';m.mail.active={id:'m',actor:'p0',deck:'chest',cell:2,card:'J11',phase:'revealed'};Mail.autoSettle(m);assert.equal(R.mailRecovery(m,'p0'),true);R.operate(m,'p0',{type:'turnBankrupt',serial:1},'b');assert.equal(m.state.players[0].bankrupt,true);assert.equal(m.mail.active,null);
 const j=make();j.state.players[1].money=5;j.state.turn.phase='mail';j.state.turn.mailId='j';j.mail.active={id:'j',actor:'p0',deck:'chest',cell:2,card:'J06',phase:'revealed'};Mail.autoSettle(j);R.operate(j,'p1',{type:'turnBankrupt',serial:1},'b');Mail.autoSettle(j);T.reconcile(j);assert.equal(j.state.players[0].money,1515);assert.equal(j.state.turn.phase,'land');
 const b=make('business');b.state.players[0].money=0;b.state.assets[1]={owner:'p0',level:0,mortgaged:true};b.state.economy.investments.p0=500;Auction.reconcile(b,D);assert.equal(!!b.state.players[0].bankrupt,false);
 const k=make();k.state.players[0].money=100;k.state.turn.phase='land';k.state.turn.obligations=[{key:'fee',from:'p0',to:'bank',amount:50,paid:false},{key:'rent',from:'p0',to:'p1',amount:60,paid:false}];R.operate(k,'p0',{type:'turnBankrupt',serial:1},'b');assert.equal(k.state.players[1].money,1550);
 const hc=make('hardcore');hc.state.turn.deadline=1;assert.throws(()=>T.operate(hc,'p0',{type:'turnRoll',serial:1}));R.reconcile(hc);assert.equal(hc.state.turn.actor,'p1');
 const pause=make('hardcore'),now=Date.now();pause.state.turn.deadline=now+20000;Auction.open(pause,D,1,now);R.clock(pause,now);assert.equal(pause.state.turn.clockRemaining,20000);
 for(let i=0;pause.state.auction.active&&i<10;i++){const lot=pause.state.auction.active;Auction.operate(pause,D,lot.turn,{type:'auctionPass',auctionId:lot.id,turnNo:lot.turnNo},now+1000)}
 R.clock(pause,now+90000);assert.equal(pause.state.turn.deadline,now+110000);assert.equal(pause.state.turn.actor,'p0');
 const manual=make();delete manual.state.turn;manual.state.economy.history=[];R.manualSnapshot(manual);assert.equal(R.manualSnapshot(manual),false);manual.state=E.apply(manual.state,{type:'pay',from:'p0',to:'p1',amount:25});assert.equal(R.manualSnapshot(manual),true);assert.equal(manual.state.economy.history.length,2);
});
