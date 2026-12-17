import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const require=createRequire(import.meta.url), A=require('../server/auction.js'),D=require('../server/game-data.json');
const fixture=()=>({started:true,state:{players:['a','b','c','d'].map((id,i)=>({id,name:id,money:i===0?0:100})),assets:Object.fromEntries(D.properties.map(x=>[x.id,{owner:null,level:0,mortgaged:false}])),log:[]}});
const bid=(p,id,amount,now=1001)=>{const a=p.state.auction.active;A.operate(p,D,id,{type:'auctionBid',auctionId:a.id,turnNo:a.turnNo,amount},now)};
const pass=(p,id,now=1002)=>{const a=p.state.auction.active;A.operate(p,D,id,{type:'auctionPass',auctionId:a.id,turnNo:a.turnNo},now)};
test('server engine syntax',()=>{new Script(readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8'))});
test('no automatic bankruptcy at zero; bankruptcy to the bank auctions every deed',()=>{const p=fixture();p.state.assets[1]={owner:'a',level:0,mortgaged:true};p.state.assets[3]={owner:'a',level:0,mortgaged:true};assert.equal(A.reconcile(p,D,1000),false);assert.equal(!!p.state.players[0].bankrupt,false);p.state.players[0].money=7;A.declare(p,D,'a',1000);assert.equal(p.state.players[0].bankrupt,true);assert.equal(p.state.players[0].money,0);assert.equal(A.reconcile(p,D,1000),true);assert.equal(p.state.assets[1].owner,null);assert.equal(p.state.assets[3].mortgaged,false);assert.equal(p.state.auction.active.property,1);assert.equal(p.state.auction.queue.length,1);assert.equal(p.state.auction.active.turn,'b')});
test('bankruptcy to a player: creditor takes cash, deeds, building value and release cards; pays 10% interest',()=>{const p=fixture();p.state.players[0].money=40;p.state.players[1].money=10;p.state.assets[1]={owner:'a',level:0,mortgaged:true};p.state.assets[5]={owner:'a',level:0,mortgaged:false};p.state.assets[37]={owner:'a',level:0,mortgaged:true};p.mail={active:null,held:[{id:'h',actor:'a',deck:'chest',card:'J05'}],decks:{chance:[],chest:[]}};A.declare(p,D,'a',1000,'b');assert.equal(p.state.players[0].bankrupt,true);assert.equal(p.state.players[0].money,0);for(const id of [1,5,37])assert.equal(p.state.assets[id].owner,'b');assert.equal(p.state.assets[1].mortgaged,true);assert.equal(p.state.assets[5].mortgaged,false);assert.equal(p.state.players[1].money,29);assert.equal(p.state.assets[37].interest,undefined);assert.deepEqual(p.mail.held,[{id:'h',actor:'b',deck:'chest',card:'J05'}]);assert.deepEqual(p.mail.decks.chest,[]);assert.equal(p.state.auction?.queue?.length||0,0);const q=fixture();q.state.players[1].money=0;q.state.assets[37]={owner:'a',level:0,mortgaged:true};A.declare(q,D,'a',1000,'b');assert.equal(q.state.assets[37].owner,'b');assert.equal(q.state.assets[37].interest,18);const r=fixture();r.state.players[1].money=0;r.state.assets[1]={owner:'a',level:2,mortgaged:false};r.state.assets[3]={owner:'a',level:2,mortgaged:false};A.declare(r,D,'a',1000,'b');assert.equal(r.state.players[1].money,100);assert.equal(r.state.assets[1].level,0);assert.equal(r.state.assets[3].owner,'b')});
test('declined purchase auction starts with the player after the one who declined',()=>{const p=fixture();A.open(p,D,1,1000,'c');assert.equal(p.state.auction.active.turn,'d');const q=fixture();A.open(q,D,1,1000,'d');assert.equal(q.state.auction.active.turn,'b')});
test('turns, balance validation, stale operation, passes, winner only pays and next lot',()=>{const p=fixture();p.state.assets[1]={owner:'a',level:0,mortgaged:true};p.state.assets[3]={owner:'a',level:0,mortgaged:true};A.declare(p,D,'a',1000);A.reconcile(p,D,1000);const a=p.state.auction.active;assert.throws(()=>bid(p,'c',10));assert.throws(()=>bid(p,'b',9));assert.throws(()=>bid(p,'b',101));bid(p,'b',10);assert.equal(p.state.players[1].money,100);assert.equal(a.turn,'c');assert.throws(()=>A.operate(p,D,'c',{type:'auctionBid',auctionId:a.id,turnNo:1,amount:20},1002));bid(p,'c',25,1002);pass(p,'d',1003);assert.equal(a.turn,'b');bid(p,'b',30,1004);assert.equal(a.turn,'c');pass(p,'c',1005);assert.equal(p.state.assets[1].owner,'b');assert.equal(p.state.players[1].money,70);assert.equal(p.state.players[2].money,100);assert.equal(p.state.auction.active.property,3);assert.equal(p.state.auction.lastResult.amount,30);assert.equal(p.state.log.filter(x=>x.amount===30).length,1);assert.equal(A.blocked(p.state,'a'),true)});
test('timeout, no bids, banker-only is not in player list, room isolation',()=>{const p=fixture(),other=fixture();A.open(p,D,1,1000);assert.equal(p.state.auction.active.turn,'b');assert.throws(()=>bid(p,'host',10));assert.throws(()=>bid(p,'b',10,46000));A.reconcile(p,D,46000);assert.equal(p.state.auction.active.turn,'c');pass(p,'c',46001);pass(p,'d',46002);assert.equal(p.state.auction.active,null);assert.equal(p.state.auction.lastResult.winner,null);assert.equal(p.state.assets[1].owner,null);assert.equal(other.state.auction,undefined)});
test('only remaining bidder is offered a turn, can buy, unaffordable challengers skipped',()=>{const p=fixture();p.state.players[2].money=0;p.state.players[3].money=9;A.open(p,D,1,1000);assert.equal(p.state.auction.active.turn,'b');bid(p,'b',10);assert.equal(p.state.auction.active,null);assert.equal(p.state.assets[1].owner,'b');assert.equal(p.state.players[1].money,90)});
test('bankruptcy releases held and sealed mail cards without duplication',()=>{const p=fixture();p.state.assets[1]={owner:'a',level:0,mortgaged:true};p.mail={active:{actor:'a',deck:'chance',card:'N01'},held:[{actor:'a',deck:'chest',card:'J05'},{actor:'b',deck:'chance',card:'N09'}],decks:{chance:[],chest:[]}};A.declare(p,D,'a',1000);A.reconcile(p,D,1000);assert.equal(p.mail.active,null);assert.deepEqual(p.mail.decks,{chance:['N01'],chest:['J05']});assert.equal(p.mail.held.length,1);A.reconcile(p,D,1001);assert.equal(p.mail.decks.chance.length,1)});

if(process.env.MM_BROWSER==='1'){
 test('Chromium: bankrupt player and live auction on separate mobile clients in five languages',async()=>{
  const {chromium}=await import('playwright'),{createServer}=await import('node:http');
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const dict=JSON.parse(html.match(/const dict=(\{[^\n]+\});\nconst languages/)[1]);
  const p=fixture();p.state.players=p.state.players.slice(0,3);p.state.players[0].name='Ярослав';p.state.players[1].name='Julia';p.state.players[2].name='أحمد';p.state.assets[1]={owner:'a',level:0,mortgaged:true};A.declare(p,D,'a',Date.now());A.reconcile(p,D,Date.now());
  let version=1;const mail={active:null,held:[],history:[],counts:{chance:16,chest:16}};
  const server=createServer((req,res)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end(html)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;const pages={};const errors=[];
  try{
   browser=await chromium.launch({headless:true});
   for(const id of ['a','b','c']){
    const page=await browser.newPage({locale:'de-DE',viewport:{width:360,height:800}});pages[id]=page;page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/api/room',async route=>{
     const body=route.request().postDataJSON();let status=200,response;
     try{if(body.action==='op'){A.operate(p,D,id,body.op);version++}response={id,code:'123456',version,started:true,bankerMode:'standard',online:['a','b','c'],rejoins:[],state:p.state,mail}}
     catch(e){status=e.status||400;response={error:e.message}}
     await route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(response)});
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#room-name').fill(p.state.players.find(q=>q.id===id).name);
    await page.locator('#room-code').fill('123456');await page.locator('[data-room="join"]').click();
    await page.locator('#mm-auction .mm-auction-card').waitFor();
   }
   assert.equal(await pages.a.locator('#mm-auction .mm-bankrupt').count(),1);
   assert.equal(await pages.a.locator('[data-auction="bid"]').count(),0);
   assert.equal(await pages.c.locator('[data-auction="bid"]').count(),0);
   for(const [i,l] of ['de','en','tr','ar','uk'].entries()){
    const b=pages.b;await b.locator('[data-mm-lang="'+l+'"]').click();
    const expected=l==='uk'?'Зробити ставку':dict['Зробити ставку'][i];
    assert.equal(await b.locator('[data-auction="bid"]').innerText(),expected);
    assert.equal(await b.locator('#mm-auction .mm-auction-lot h2').innerText(),l==='uk'?'Шенау':dict['Шенау'][i]);
    const flag=await b.locator('#mm-language').boundingBox(),auction=await b.locator('#mm-auction').boundingBox();
    assert.ok(flag&&auction&&flag.y+flag.height<=auction.y+1,'language bar above auction');
    assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   }
   await pages.b.locator('[data-auction-amount]').fill('10');await pages.b.locator('[data-auction="bid"]').click();
   await pages.c.locator('[data-auction="bid"]').waitFor();await pages.c.locator('[data-auction-amount]').fill('20');await pages.c.locator('[data-auction="bid"]').click();
   await pages.b.locator('[data-auction="pass"]').waitFor();await pages.b.locator('[data-auction="pass"]').click();
   await pages.c.locator('#mm-auction .mm-auction-result').waitFor();
   assert.equal(p.state.assets[1].owner,'c');assert.equal(p.state.players[2].money,80);assert.equal(p.state.players[1].money,100);
   assert.deepEqual(errors,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
 });
}

test('Hasbro start: highest two-dice roll begins, ties re-roll, rounds count from the starter',()=>{
 const source=readFileSync(new URL('../server/api/room.js',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function firstPlayer('),source.indexOf('\n',source.indexOf('function firstPlayer(')));
 let dice=[3,3, 6,5, 5,6, 2,2, 2,1];
 const firstPlayer=new Script(body+'\nfirstPlayer').runInNewContext({randomInt:()=>dice.shift()});
 const p={state:{players:[{id:'a'},{id:'b'},{id:'c'},{id:'d',bankrupt:true}],turn:{actor:'a',round:1}}};
 firstPlayer(p);
 assert.equal(p.state.turn.actor,'b');assert.equal(p.state.turn.starter,'b');assert.equal(JSON.stringify(p.state.turn.firstRolls),JSON.stringify({a:[[3,3]],b:[[6,5],[2,2]],c:[[5,6],[2,1]]}));
 const turnBody=source.slice(source.indexOf('function createTurnEngine('),source.indexOf('const Turn=createTurnEngine('));
 const T=new Script(turnBody+'\ncreateTurnEngine').runInNewContext()(JSON.parse(readFileSync(new URL('../server/game-data.json',import.meta.url),'utf8')),{rent:()=>0},{issue:()=>({id:'x'})},(()=>{let k=0;return()=>[1,2][k++%2]})(),(ok,m)=>{if(!ok)throw Error(m)});
 const q={gameMode:'assisted',state:{players:[{id:'a'},{id:'b'},{id:'c'}],assets:{}}};T.init(q);q.state.turn.actor='b';q.state.turn.starter='b';
 const end=()=>{const t=q.state.turn;T.operate(q,t.actor,{type:'turnRoll',serial:t.serial});T.operate(q,t.actor,{type:'turnArrive',serial:q.state.turn.serial});T.operate(q,q.state.turn.actor,{type:'turnEnd',serial:q.state.turn.serial})};
 end();assert.equal(q.state.turn.actor+q.state.turn.round,'c1');end();assert.equal(q.state.turn.actor+q.state.turn.round,'a1');end();assert.equal(q.state.turn.actor+q.state.turn.round,'b2');
});
