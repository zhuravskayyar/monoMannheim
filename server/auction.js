"use strict";
// Room-local auction state is committed together with the existing optimistic SQL version.
// No external timers or in-memory room state. Amounts are integer game euros.
const TURN_MS=45000,MIN_BID=10;
const check=(ok,message,status=409)=>{if(!ok)throw Object.assign(Error(message),{status})};
const activePlayers=s=>s.players.filter(p=>!p.bankrupt);
function book(s){return s.auction||(s.auction={queue:[],active:null,lastResult:null,seq:0})}
function log(s,title,amount,from,to,now){s.log.unshift({title,amount,from,to,at:now,request:null})}
function finish(s,D,now){
 const b=book(s),a=b.active;if(!a)return;
 const winner=s.players.find(p=>p.id===a.leader&&!p.bankrupt),asset=s.assets[a.property],property=D.properties.find(p=>p.id===a.property);
 check(asset&&!asset.owner,"Об’єкт уже має власника");
 if(winner){check(winner.money>=a.bid,"Недостатньо грошей");winner.money-=a.bid;asset.owner=winner.id;asset.level=0;asset.mortgaged=false;log(s,winner.name+" · Аукціон · "+property.name,a.bid,winner.id,"bank",now)}
 b.lastResult={id:a.id,property:a.property,winner:winner?.id||null,amount:winner?a.bid:0,at:now};
 b.active=null;
}
function advance(s,D,now){
 const b=book(s),a=b.active;if(!a)return;
 const eligible=a.order.filter(id=>!a.passed.includes(id)&&id!==a.leader&&s.players.some(p=>p.id===id&&!p.bankrupt&&p.money>=(a.bid?a.bid+1:MIN_BID)));
 if(!eligible.length){finish(s,D,now);return}
 const i=a.order.indexOf(a.turn);
 for(let offset=1;offset<=a.order.length;offset++){const id=a.order[(i+offset+a.order.length)%a.order.length];if(eligible.includes(id)){a.turn=id;a.turnNo++;a.deadline=now+TURN_MS;return}}
}
function startNext(s,D,now){
 const b=book(s);while(!b.active&&b.queue.length){
  const lot=b.queue.shift(),asset=s.assets[lot.property];if(!asset||asset.owner)continue;
  const ids=s.players.map(p=>p.id),index=ids.indexOf(lot.debtor??lot.after);
  const order=ids.slice(index+1).concat(ids.slice(0,index+1)).filter(id=>s.players.some(p=>p.id===id&&!p.bankrupt&&p.money>=MIN_BID));
  b.active={id:++b.seq,property:lot.property,debtor:lot.debtor,order,passed:[],leader:null,bid:0,turn:null,turnNo:0,deadline:now};
  advance(s,D,now);
 }
}
function declare(p,D,id,now=Date.now(),creditor="bank"){
 const s=p.state,q=s.players.find(x=>x.id===id&&!x.bankrupt);if(!q)return false;
 const heir=creditor!=="bank"?s.players.find(x=>x.id===creditor&&x.id!==id&&!x.bankrupt):null;
 q.bankrupt=true;q.bankruptAt=now;const owned=D.properties.filter(d=>s.assets[d.id]?.owner===id);
 if(heir){
  // Hasbro: a player creditor receives all money, property and release cards.
  // Buildings go back to the bank for half price, paid to the creditor.
  // For every mortgaged deed the creditor pays the bank 10% interest at once.
  let cash=q.money;
  for(const d of owned){const a=s.assets[d.id];if(a.level){cash+=d.build/2*a.level;a.level=0}}
  if(cash>0){heir.money+=cash;log(s,q.name+" → "+heir.name+" · Банкрутство",cash,id,heir.id,now)}else log(s,q.name+" · Банкрутство",0,id,heir.id,now);
  q.money=0;
  for(const d of owned){const a=s.assets[d.id];a.owner=heir.id;
   if(a.mortgaged){const fee=d.redeem-d.mortgage,paid=Math.min(fee,heir.money);heir.money-=paid;if(paid)log(s,"Збір банку за заставу · "+d.name,paid,heir.id,"bank",now);if(fee>paid)a.interest=(a.interest||0)+fee-paid}}
 }else{
  if(q.money>0)log(s,q.name+" → Банк · Банкрутство",q.money,id,"bank",now);q.money=0;
  if(owned.length){const b=book(s);for(const d of owned){s.assets[d.id]={owner:null,level:0,mortgaged:false};b.queue.push({property:d.id,debtor:id})}}
  log(s,q.name+" · Банкрутство",0,id,"bank",now);
 }
 const m=p.mail;if(m){if(m.active?.actor===id){m.decks[m.active.deck].push(m.active.card);m.active=null}
  for(const h of m.held.filter(x=>x.actor===id)){if(heir)h.actor=heir.id;else m.decks[h.deck].push(h.card)}
  if(!heir)m.held=m.held.filter(x=>x.actor!==id)}
 return true
}
function reconcile(p,D,now=Date.now()){
 if(!p.started||p.closed)return false;
 const s=p.state;let changed=false;
 const b=s.auction;if(!b)return changed;
 if(b.active&&now>=b.active.deadline){b.active.passed.push(b.active.turn);advance(s,D,now);changed=true}
 if(!b.active&&b.queue.length){startNext(s,D,now);changed=true}
 return changed;
}
function operate(p,D,id,op,now=Date.now()){
 const s=p.state,b=s.auction,a=b?.active;
 check(a&&a.id===op.auctionId&&a.turnNo===op.turnNo,"Ставка застаріла");
 const player=s.players.find(q=>q.id===id&&!q.bankrupt);
 check(player&&a.turn===id&&!a.passed.includes(id),"Зараз не твоя черга",403);
 check(now<a.deadline,"Час ставки минув");
 if(op.type==="auctionPass"){a.passed.push(id)}
 else {check(op.type==="auctionBid","Невідома операція",400);const n=op.amount;
 check(Number.isSafeInteger(n)&&n>=(a.bid?a.bid+1:MIN_BID),"Ставка занадто мала",400);
 check(n<=player.money,"Недостатньо грошей",400);a.bid=n;a.leader=id}
 advance(s,D,now);if(!b.active)startNext(s,D,now);
}
function open(p,D,property,now=Date.now(),after=null){
 const s=p.state,b=book(s),asset=s.assets[property];check(Number.isInteger(property)&&D.properties.some(d=>d.id===property)&&asset&&!asset.owner,"Об’єкт уже має власника",400);check(!b.active&&!b.queue.length,"Триває аукціон");b.queue.push({property,debtor:null,after});startNext(s,D,now);
}
function blocked(s,id){return id!=="bank"&&s.players.some(p=>p.id===id&&p.bankrupt)}
module.exports={reconcile,operate,open,blocked,declare,TURN_MS,MIN_BID};
