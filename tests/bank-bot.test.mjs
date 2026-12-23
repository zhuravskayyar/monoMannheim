import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import * as crypto from 'node:crypto';
const require=createRequire(import.meta.url),D=require('../server/game-data.json'),Auction=require('../server/auction.js');
const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const req=()=>crypto.randomBytes(16).toString('hex');
function setup(){
 const rooms=new Map(),clone=x=>JSON.parse(JSON.stringify(x));
 let dice=[];
 class Pool{
  async connect(){return this} release(){}
  async query(sql,args=[]){
   if(sql.startsWith('SELECT * FROM rooms WHERE payload')){const rows=[...rooms.values()].filter(r=>r.payload.auth[args[0]]===r.payload.host&&!r.payload.closed).map(clone);return {rows,rowCount:rows.length}}
   if(sql.startsWith('INSERT INTO rooms')){const [code,payload]=args;if(rooms.has(code))return {rowCount:0,rows:[]};const r={code,version:1,payload:JSON.parse(payload)};rooms.set(code,r);return {rowCount:1,rows:[clone(r)]}}
   if(sql.startsWith('SELECT * FROM rooms WHERE code')){const r=rooms.get(args[0]);return {rowCount:r?1:0,rows:r?[clone(r)]:[]}}
   if(sql.startsWith('UPDATE rooms')){const [payload,code,version]=args,r=rooms.get(code);if(!r||r.version!==version)return {rowCount:0,rows:[]};r.payload=JSON.parse(payload);r.version++;return {rowCount:1,rows:[clone(r)]}}
   return {rowCount:0,rows:[]}
  }
 }
 const module={exports:{}};
 const fakeCrypto={...crypto,randomInt:(a,b)=>a===1&&b===7&&dice.length?dice.shift():crypto.randomInt(...(b===undefined?[a]:[a,b]))};
 new Function('require','module','process',source)(x=>x==='pg'?{Pool}:x==='node:crypto'?fakeCrypto:x==='../auction.js'?Auction:D,module,{env:{}});
 async function call(secret,action,extra={}){let status,result;const res={setHeader(){},status(s){status=s;return this},json(x){result=x;return this}};await module.exports({method:'POST',body:{secret,action,...extra}},res);return {status,...result}}
 return {rooms,call,roll:(...values)=>{dice=values}};
}
async function room(mode='bot'){
 const api=setup(),a=req(),b=req();
 let x=await api.call(a,'create',{name:'Host',bankerMode:mode,gameMode:mode==='bot'?'manual':'assisted'});
 assert.equal(x.status,200);assert.equal(x.gameMode,'assisted');
 const code=x.code,h=x.id,j=await api.call(b,'join',{code,name:'Guest'});
 assert.equal(j.status,200);
 const start=await api.call(a,'begin',{code});
 assert.equal(start.status,200);assert.equal(start.state.players.length,2);
 const payload=()=>api.rooms.get(code).payload;
 const control=(actor,op,request=req(),asPlayer=false)=>api.call(actor,'op',{code,request,op,asPlayer});
 const state=()=>api.call(a,'state',{code});
 const turn=(actor,type,op={})=>control(actor,{type,serial:payload().state.turn.serial,...op});
 payload().state.turn.actor=h;payload().state.turn.starter=h;
 return {...api,a,b,h,g:j.id,code,payload,control,turn,state};
}
test('bot mode: organizer plays, dice and movements are server-authoritative, confirmed rent and handoff are idempotent',async()=>{
 const r=await room(),{a,b,h,g,payload,control,turn,state}=r;
 assert.ok(payload().state.players.every(p=>p.money===1500));
 assert.equal((await control(a,{type:'pay',from:'bank',to:g,amount:500})).state.players.find(p=>p.id===h).money,1000); // forged source is ignored
 assert.equal((await control(a,{type:'buy',actor:g,id:1})).status,403);
 assert.equal((await control(a,{type:'auction',id:1})).status,403);
 payload().state.assets[5].owner=g;r.roll(2,3);
 assert.equal((await turn(b,'turnRoll')).status,403);
 const roll=await turn(a,'turnRoll');assert.deepEqual(roll.state.turn.dice,[2,3]);assert.equal(roll.state.turn.phase,'move');assert.equal(roll.state.turn.landing.cell,5);
 assert.equal((await turn(a,'turnEnd')).status,409);
 const arrive={type:'turnArrive',serial:roll.state.turn.serial},request=req();
 const land=await control(a,arrive,request);
 assert.equal(land.status,200);assert.equal(land.state.turn.obligations[0].paid,false);
 const balances=x=>x.state.players.map(p=>p.money);
 assert.deepEqual(balances(land),[1000,2000]);
 assert.deepEqual(balances(await control(a,arrive,request)),[1000,2000]);
 assert.deepEqual(balances(await state()),[1000,2000]);
 assert.equal((await turn(a,'turnEnd')).status,409);
 assert.equal((await turn(b,'turnSettle',{key:'rent'})).status,403);
 const confirm={type:'turnSettle',key:'rent',serial:land.state.turn.serial},payment=req();
 assert.deepEqual(balances(await control(a,confirm,payment)),[975,2025]);
 assert.deepEqual(balances(await control(a,confirm,payment)),[975,2025]);
 assert.equal((await control(a,confirm)).status,409);
 assert.equal((await turn(a,'turnEnd')).state.turn.actor,g);
 assert.equal((await turn(a,'turnRoll')).status,403);
});
test('bot credits salary but waits for confirmation of tax and funded debts',async()=>{
 const r=await room(),{a,b,h,g,payload,turn,control,state}=r;
 payload().state.turn.positions[h]=38;r.roll(2,4);let x=await turn(a,'turnRoll');assert.equal(x.state.turn.landing.cell,4);
 x=await turn(a,'turnArrive');assert.deepEqual(x.state.turn.obligations.map(d=>[d.key,d.paid]),[['salary',true],['tax',false]]);assert.equal(x.state.players[0].money,1700);x=await turn(a,'turnSettle',{key:'tax'});assert.equal(x.state.players[0].money,1500);
 // Simulate rent on a later landing with insufficient funds and a remaining deed to mortgage.
 const p=payload();p.state.turn.positions[h]=0;p.state.turn.phase='roll';p.state.players[0].money=0;p.state.assets[1].owner=h;p.state.assets[5].owner=g;
 r.roll(2,3);await turn(a,'turnRoll');x=await turn(a,'turnArrive');assert.equal(x.state.turn.obligations[0].paid,false);assert.equal((await turn(a,'turnEnd')).status,409);
 x=await control(a,{type:'mortgage',id:1});assert.equal(x.status,200);assert.equal(x.state.players[0].money,30);assert.equal(x.state.players[1].money,1500);assert.equal(x.state.turn.obligations[0].paid,false);x=await turn(a,'turnSettle',{key:'rent'});assert.equal(x.state.players[0].money,5);assert.equal(x.state.players[1].money,1525);assert.equal(x.state.turn.obligations[0].paid,true);
 assert.equal((await state()).state.players[0].money,5);assert.equal((await turn(a,'turnEnd')).state.turn.actor,g);
});
test('both players can make direct transfers and consent to a trade without banker privileges',async()=>{
 const r=await room(),{a,b,h,g,payload,control,turn}=r;
 payload().state.assets[1].owner=h;payload().state.assets[3].owner=g;
 const transfer={type:'pay',to:g,amount:20},key=req();let x=await control(a,transfer,key);assert.deepEqual(x.state.players.map(p=>p.money),[1480,1520]);
 assert.deepEqual((await control(a,transfer,key)).state.players.map(p=>p.money),[1480,1520]);
 const propose={type:'tradePropose',to:g,giveIds:[1],wantIds:[3],giveCards:[],wantCards:[],cash:10};
 x=await turn(a,'tradePropose',propose);assert.equal(x.status,200);let offer=x.state.tradeOffer.id;
 assert.equal((await control(a,{type:'tradeAccept',offer})).status,403);
 x=await turn(b,'tradeCounter',{offer,to:h,giveIds:[3],wantIds:[1],giveCards:[],wantCards:[],cash:-15});
 assert.equal(x.status,200);offer=x.state.tradeOffer.id;
 x=await control(a,{type:'tradeAccept',offer});assert.equal(x.status,200);assert.equal(x.state.assets[1].owner,g);assert.equal(x.state.assets[3].owner,h);assert.deepEqual(x.state.players.map(p=>p.money),[1495,1505]);assert.equal(x.state.tradeOffer,null);
});
test('bot automatic cards, purchase and auction; regular assisted mode keeps explicit settlement',async()=>{
 const r=await room(),{a,h,payload,turn,control}=r;
 payload().state.turn.positions[h]=2;payload().mail.decks.chance=['N08'];r.roll(2,3);
 await turn(a,'turnRoll');let x=await turn(a,'turnArrive');assert.equal(x.state.turn.phase,'mail');
 x=await control(a,{type:'mailReveal',letter:x.mail.active.id});assert.equal(x.state.players[0].money,1550);assert.equal(x.state.turn.phase,'land');
 let p=payload();p.state.turn.phase='roll';p.state.turn.positions[h]=0;r.roll(2,3);await turn(a,'turnRoll');x=await turn(a,'turnArrive');assert.equal(x.state.turn.purchase.status,'pending');
 assert.equal((await turn(a,'turnEnd')).status,409);
 x=await turn(a,'turnBuy');assert.equal(x.status,200);assert.equal(x.state.assets[5].owner,h);assert.equal(x.state.players[0].money,1350);
 p=payload();p.state.turn.phase='roll';p.state.turn.positions[h]=0;r.roll(2,4);await turn(a,'turnRoll');await turn(a,'turnArrive');x=await turn(a,'turnDecline');assert.equal(x.state.auction.active.property,6);
 const regular=await room('standard');regular.payload().state.assets[5].owner=regular.g;regular.roll(2,3);await regular.turn(regular.a,'turnRoll');x=await regular.turn(regular.a,'turnArrive');assert.equal(x.state.turn.obligations[0].paid,false);
});
test('bot letters require the charged player to authorize the exact invoice; credits remain automatic',async()=>{
 const r=await room(),{a,b,h,g,payload,turn,control,state}=r;
 payload().state.turn.positions[h]=2;payload().mail.decks.chance=['N13'];r.roll(2,3);
 await turn(a,'turnRoll');let x=await turn(a,'turnArrive');
 x=await control(a,{type:'mailReveal',letter:x.mail.active.id});
 let l=x.mail.active;assert.equal(x.state.players[0].money,1500);
 assert.deepEqual(l.paymentRequests,[{id:h,amount:15,confirmed:false}]);
 const pay=(secret,amount,signature=l.paymentSignature)=>control(secret,{type:'mailConfirm',letter:l.id,signature,amount});
 assert.equal((await pay(b,15)).status,409);assert.equal((await pay(a,14)).status,409);assert.equal((await pay(a,15,'wrong')).status,409);
 x=await pay(a,15);assert.equal(x.status,200);assert.equal(x.state.players[0].money,1485);assert.equal(x.mail.active,null);assert.equal(x.state.turn.phase,'land');
 assert.equal((await state()).state.players[0].money,1485);
 // Birthday money must be authorized by the OTHER player, not the current actor.
 const p=payload();p.state.turn.phase='roll';p.state.turn.positions[h]=0;p.mail.decks.chest=['J06'];r.roll(1,1);
 await turn(a,'turnRoll');x=await turn(a,'turnArrive');x=await control(a,{type:'mailReveal',letter:x.mail.active.id});l=x.mail.active;
 assert.deepEqual(l.paymentRequests,[{id:g,amount:10,confirmed:false}]);assert.equal((await pay(a,10)).status,409);assert.equal(x.state.players[1].money,1500);
 x=await pay(b,10);assert.equal(x.status,200);assert.deepEqual(x.state.players.map(q=>q.money),[1495,1490]);assert.equal(x.mail.active,null);
});
test('frontend uses actual DOM IDs, explicit semi-auto choice and standalone fullscreen manifest',()=>{
 assert.match(html,/gameMode:\$\("mm-game-mode-choice"\)\?\.value/);
 assert.doesNotMatch(html,/\$\("#mm-game-mode-choice"\)/);
 assert.match(html,/name="mm-banker-mode" value="bot"/);
 assert.match(html,/maximum-scale=1, user-scalable=no/);
 const m=JSON.parse(readFileSync(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
 assert.equal(m.display,'fullscreen');assert.equal(m.start_url,'./');
});
test('manual rooms also permit player-to-player offers, without pretending to track physical turns',async()=>{
 const api=setup(),a=req(),b=req();
 const h=await api.call(a,'create',{name:'Host',bankerMode:'standard',gameMode:'manual'}),code=h.code;
 const j=await api.call(b,'join',{code,name:'Guest'});
 await api.call(a,'begin',{code});
 api.rooms.get(code).payload.state.assets[1].owner=j.id;
 const op=(secret,operation)=>api.call(secret,'op',{code,request:req(),asPlayer:true,op:operation});
 const proposed=await op(b,{type:'tradePropose',to:h.id,giveIds:[1],wantIds:[],cash:25});
 assert.equal(proposed.status,200);assert.equal(proposed.state.turn,undefined);
 const accepted=await op(a,{type:'tradeAccept',offer:proposed.state.tradeOffer.id});
 assert.equal(accepted.status,200);assert.equal(accepted.state.assets[1].owner,h.id);
 assert.deepEqual(accepted.state.players.map(p=>p.money),[1475,1525]);
});
if(process.env.MM_BROWSER==='1'){
 test('Chromium: bot lobby, dice, fullscreen purchases and buildings, trade and next turn',async()=>{
  const {chromium}=await import('playwright'),{createServer}=await import('node:http');
  const api=setup(),server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;const errors=[],nativeDialogs=[];
  try{
   browser=await chromium.launch({headless:true});
   const url='http://127.0.0.1:'+server.address().port;
   const page=async()=>{
    const page=await browser.newPage({locale:'en-US',viewport:{width:360,height:800}});
    page.on('pageerror',err=>errors.push(err.message));
    page.on('dialog',d=>{nativeDialogs.push(d.type());d.dismiss()});
    await page.route('**/api/room',async route=>{
     const {secret,action,...body}=route.request().postDataJSON();
     const {status,...result}=await api.call(secret,action,body);
     await route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(result)});
    });
    await page.goto(url);return page;
   };
   const host=await page();
   assert.equal(await host.locator('#mm-game-mode-choice').inputValue(),'assisted');
   await host.locator('input[name="mm-banker-mode"][value="bot"]').check();
   assert.equal(await host.locator('#mm-game-mode-choice').isDisabled(),true);
   await host.locator('#room-name').fill('QA host');
   await host.locator('[data-room="create"]').click();
   await host.locator('.room-host-head strong').waitFor();
   const code=await host.locator('.room-host-head strong').innerText();
   assert.match(code,/^\d{6}$/);
   const guest=await page();await guest.locator('#room-name').fill('QA guest');await guest.locator('#room-code').fill(code);
   await guest.locator('[data-room="join"]').click();await guest.locator('.wallet-shell').waitFor();
   api.roll(6,5,1,2);
   await host.locator('[data-room="begin"]').click();
   await host.locator('[data-turn="turnRoll"]').waitFor();assert.equal(await host.locator('#mm-turn .mm-die').count(),0);
   assert.equal(await host.locator('[data-room="show-bank"]').count(),0);
   assert.equal(await host.locator('.mm-bot-label').innerText(),'Bank bot');
   // Dashboard reflow: the identity precedes the turn, the balance and card share
   // the account, and the four live actions fit inside the viewport.
   await host.bringToFront();
   if(await host.evaluate(()=>!!document.fullscreenElement)){
    await host.locator('#mm-fullscreen').click();await host.waitForFunction(()=>!document.fullscreenElement);
   }
   for(const [width,height] of [[320,700],[360,800],[390,844],[430,932]]){
    await host.setViewportSize({width,height});
    await host.waitForFunction(({width,height})=>innerWidth===width&&innerHeight===height,{width,height});
    await host.evaluate(()=>scrollTo(0,0));
    await host.waitForFunction(()=>document.querySelector('.wallet-shell')?.getAnimations().every(x=>x.playState!=='running'));
    const layout=await host.evaluate(()=>{
     const rect=s=>document.querySelector(s).getBoundingClientRect();
     const account=rect('.mm-wallet-account'),card=rect('.uc-card-front'),actions=rect('.wallet-actions');
     return {fits:document.documentElement.scrollWidth<=innerWidth+1,headerBeforeTurn:rect('.wallet-top').bottom<=rect('#mm-turn').top+1,
      cardInside:card.left>=account.left&&card.right<=account.right&&card.bottom<=account.bottom,
      actionCount:document.querySelectorAll('.wallet-actions>button:not([hidden])').length,
      actionsVisible:actions.bottom<=rect('.uc-wallet-nav').top+1, scrollNeeded:Math.max(0,Math.ceil(actions.bottom-rect('.uc-wallet-nav').top)), boxes:[rect('.wallet-top').height,rect('#mm-turn').height,account.height,actions.height,rect('.uc-wallet-nav').top,actions.bottom,innerHeight]};
    });
    assert.ok(layout.fits&&layout.headerBeforeTurn&&layout.cardInside,JSON.stringify({width,height,layout}));
    assert.equal(layout.actionCount,4);
    // A very short screen may need a small scroll, but all four actions must be reachable.
    assert.ok(layout.scrollNeeded<=(height<=700?60:1),JSON.stringify({width,height,layout}));
    if(!layout.actionsVisible){
     await host.locator('#mm-stat-toggle').scrollIntoViewIfNeeded();
     await host.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
     assert.ok(await host.evaluate(()=>document.querySelector('.wallet-actions').getBoundingClientRect().bottom<=document.querySelector('.uc-wallet-nav').getBoundingClientRect().top+1));
     await host.evaluate(()=>scrollTo(0,0));
    }
    // A compact visual QA sample in CI diagnostics; uses the mock room, never a real player's data.
    if(process.env.GITHUB_ACTIONS==='true'&&width===360){
     const preview=(await host.screenshot({type:'jpeg',quality:48,animations:'disabled'})).toString('base64');
     for(let i=0;i<preview.length;i+=3000)console.log('MM_WALLET_PREVIEW '+(i/3000)+' '+preview.slice(i,i+3000));
    }
   }
   await host.setViewportSize({width:360,height:800});
   await host.locator('#mm-stat-toggle').click();
   await host.locator('#mm-stat-panel').waitFor();
   await host.locator('#mm-stat-toggle').click();
   await host.locator('#mm-stat-panel').waitFor({state:'hidden'});
   await host.evaluate(()=>scrollTo(0,0));
   api.roll(2,3);
   await host.locator('[data-turn="turnRoll"]').click();
   await host.locator('[data-turn="turnArrive"]').waitFor();
   assert.match(await host.locator('#mm-turn .mm-dice b').innerText(),/5/);
   await host.locator('#mm-dice-flight').waitFor();assert.deepEqual(await host.locator('#mm-dice-flight .mm-die-cube').evaluateAll(es=>es.map(e=>Number(e.dataset.value))),[2,3]);assert.equal(await host.locator('#mm-dice-flight .mm-die-face').count(),12);
   await host.locator('[data-turn="turnArrive"]').click();
   await host.bringToFront();
   if(!await host.evaluate(()=>!!document.fullscreenElement))await host.locator('#mm-fullscreen').click();
   await host.waitForFunction(()=>document.fullscreenElement===document.documentElement);
   await host.evaluate(()=>{window.fullscreenLosses=0;document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)window.fullscreenLosses++})});
   const isFullscreen=()=>host.evaluate(()=>document.fullscreenElement===document.documentElement);
   const modal=host.locator('#mm-action-confirm');
   // Cancelling leaves the deed free and does not change fullscreen.
   await host.locator('[data-turn="turnBuy"]').click();
   await modal.waitFor();assert.equal(await isFullscreen(),true);
   assert.match(await modal.locator('h2').innerText(),/200/);assert.equal(await modal.locator('.mm-tap-card').count(),1);
   await modal.locator('.mm-action-cancel').click();await modal.waitFor({state:'detached'});
   assert.equal(api.rooms.get(code).payload.state.assets[5].owner,null);
   assert.equal(await isFullscreen(),true);
   await host.locator('[data-turn="turnBuy"]').click();
   await modal.locator('.mm-action-ok').click();
   await host.locator('[data-turn="turnBuy"]').waitFor({state:'detached'});
   assert.equal(api.rooms.get(code).payload.state.assets[5].owner,api.rooms.get(code).payload.state.players[0].id);
   assert.equal(await isFullscreen(),true);
   // Establish a complete colour group to exercise the nested deed/house purchase sheet.
   const record=api.rooms.get(code);
   record.payload.state.assets[1].owner=record.payload.state.players[0].id;
   record.payload.state.assets[3].owner=record.payload.state.players[0].id;
   record.version++;
   await host.locator('[data-wallet-tab="assets"]').click();
   await host.locator('[data-room="deed"][data-deed-id="1"]').click();
   await host.locator('[data-deed-action="build"]').click();
   await modal.waitFor();assert.equal(await isFullscreen(),true);
   await modal.locator('.mm-action-cancel').click();await modal.waitFor({state:'detached'});
   assert.equal(api.rooms.get(code).payload.state.assets[1].level,0);
   await host.locator('[data-deed-action="build"]').click();
   await modal.locator('.mm-action-ok').click();
   await host.locator('#uc-deed-dialog .uc-build-icons').waitFor();
   assert.equal(api.rooms.get(code).payload.state.assets[1].level,1);
   assert.equal(await isFullscreen(),true);
   assert.equal(await host.evaluate(()=>window.fullscreenLosses),0);
   await host.locator('#uc-deed-close').click();
   await host.locator('[data-wallet-tab="home"]').click();
   await host.locator('[data-wallet-view="home"] [data-room="trade-new"]').click();
   await host.locator('[data-trade-check="giveIds"][value="5"]').check();
   await host.locator('#mm-trade-dialog [data-trade="submit"]').click();
   await guest.locator('#mm-trade-notice [data-trade="open"]').click();
   await guest.locator('#mm-trade-dialog [data-trade="accept"]').click();
   await host.locator('#mm-trade-notice').waitFor({state:'hidden'});
   assert.equal(api.rooms.get(code).payload.state.assets[5].owner,api.rooms.get(code).payload.state.players[1].id);
   await host.locator('[data-turn="turnEnd"]').click();
   await guest.locator('[data-turn="turnRoll"]').waitFor();
   await guest.bringToFront();api.roll(1,2);
   await guest.locator('[data-turn="turnRoll"]').click();
   await guest.locator('[data-turn="turnArrive"]').click();
   await guest.locator('[data-turn="turnSettle"][data-key="rent"]').waitFor();
   const rent=api.rooms.get(code).payload.state.turn.obligations.find(d=>d.key==='rent');
   assert.ok(rent&&!rent.paid);const before=api.rooms.get(code).payload.state.players[1].money;
   await guest.locator('[data-turn="turnSettle"][data-key="rent"]').click();
   const bill=guest.locator('#mm-action-confirm');await bill.locator('.mm-tap-card').waitFor();
   assert.equal(api.rooms.get(code).payload.state.players[1].money,before);
   await bill.locator('.mm-action-ok').click();
   await guest.locator('[data-turn="turnSettle"][data-key="rent"]').waitFor({state:'detached'});
   assert.equal(api.rooms.get(code).payload.state.players[1].money,before-rent.amount);
   await guest.locator('#mm-cash-receipt').waitFor();
   assert.deepEqual(nativeDialogs,[]);assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}
