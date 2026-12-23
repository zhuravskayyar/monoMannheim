
const {Pool}=require("pg");
const {randomBytes,randomInt,createHash}=require("node:crypto");
const D=require("../game-data.json");
const Auction=require("../auction.js");
function createBankEngine(D){
 const props=D.properties, find=id=>props.find(p=>p.id===Number(id)), group=p=>D.board[p.id].type;
 const fail=m=>{throw Error(m)}, check=(v,m)=>{if(!v)fail(m)}, clone=s=>JSON.parse(JSON.stringify(s));
 const fresh=names=>({version:1,players:names.map((name,i)=>({id:"p"+i,name,money:1500})),assets:Object.fromEntries(props.map(p=>[p.id,{owner:null,level:0,mortgaged:false}])),log:[]});
 const player=(s,id)=>s.players.find(p=>p.id===id);
 const cash=(s,from,to,n)=>{check(Number.isSafeInteger(n)&&n>=0,"Некоректна сума");check(from!==to,"Обери різних учасників");const a=from==="bank"?null:player(s,from),b=to==="bank"?null:player(s,to);check((a||from==="bank")&&(b||to==="bank"),"Гравця не знайдено");check(!a?.bankrupt&&!b?.bankrupt,"Гравець банкрут");if(a){check(a.money>=n,"Недостатньо грошей. Спочатку продай будівлі або оформи заставу.");a.money-=n}if(b){check(Number.isSafeInteger(b.money+n),"Завелика сума");b.money+=n}};
 const family=p=>props.filter(q=>q.kind==="street"&&group(q)===group(p));
 const stock=s=>Object.values(s.assets).reduce((a,x)=>{if(x.level===5)a.hotels--;else a.houses-=x.level;return a},{houses:32,hotels:12});
 const rent=(s,id,dice=7,mode="normal")=>{const p=find(id),a=s.assets[id];if(!p||!a?.owner||a.mortgaged)return 0;if(p.kind==="street")return p.rents[a.level?a.level+1:family(p).every(q=>s.assets[q.id].owner===a.owner)?1:0];const count=props.filter(q=>q.kind===p.kind&&s.assets[q.id].owner===a.owner).length;if(p.kind==="transport")return [25,50,100,200][count-1]*(mode==="double"?2:1);check(Number.isInteger(dice)&&dice>=2&&dice<=12,"Сума кубиків: від 2 до 12");return dice*(mode==="chance"?10:count===2?10:4)};
 function apply(old,op){
 const s=clone(old),p=find(op.id),a=p?s.assets[p.id]:null,actor=player(s,op.actor),name=id=>id==="bank"?"Банк":player(s,id)?.name||"?",own=()=>check(a&&actor&&a.owner===actor.id,"Об'єкт має належати обраному гравцеві"),available=()=>check(p&&a&&!a.owner&&actor,"Вибери вільний об’єкт і гравця");
 let title="",n=0,fee=0;check(!actor?.bankrupt,"Гравець банкрут");
 switch(op.type){
 case "pay": n=Number(op.amount);check(n>0,"Вкажи суму");cash(s,op.from,op.to,n);title=name(op.from)+" → "+name(op.to)+" · "+(op.reason||"Переказ");break;
 case "buy":case "auction":available();n=op.type==="buy"?p.price:Number(op.amount);check(op.type==="buy"||n>=10,"Початкова ставка 10 €");cash(s,actor.id,"bank",n);a.owner=actor.id;title=actor.name+" · "+(op.type==="buy"?"Купівля":"Аукціон")+" · "+p.name;break;
 case "rent":check(p&&a.owner&&actor&&a.owner!==actor.id&&!a.mortgaged,"Оренда не стягується");n=rent(s,p.id,Number(op.dice),op.mode);cash(s,actor.id,a.owner,n);title=actor.name+" → "+name(a.owner)+" · Оренда "+p.name;break;
 case "mortgage":own();check(!a.mortgaged,"Вже заставлено");check(p.kind!=="street"||family(p).every(q=>!s.assets[q.id].level),"Спочатку продай всю забудову групи");n=p.mortgage;cash(s,"bank",actor.id,n);a.mortgaged=true;title="Застава · "+p.name;break;
 case "redeem":own();check(a.mortgaged,"Немає застави");n=p.redeem+(a.interest||0);cash(s,actor.id,"bank",n);a.mortgaged=false;delete a.interest;title="Викуп · "+p.name;break;
 case "build":own();check(p.kind==="street"&&a.level<5,"Будувати тут не можна");{const f=family(p),levels=f.map(q=>s.assets[q.id].level);check(f.every(q=>s.assets[q.id].owner===actor.id&&!s.assets[q.id].mortgaged),"Потрібна повна група без застав");check(a.level===Math.min(...levels),"Будуй рівномірно");check(a.level===4?stock(s).hotels>0:stock(s).houses>0,"Банк не має вільних будівель");n=op.amount==null?p.build:Number(op.amount);check(op.amount==null||n>=p.build,"Ставка не нижча за ціну будівлі");cash(s,actor.id,"bank",n);a.level++;title=(a.level===5?"Готель":"Будинок")+" · "+p.name}break;
 case "sell":own();check(p.kind==="street"&&a.level>0,"Немає будівель");check(a.level===Math.max(...family(p).map(q=>s.assets[q.id].level)),"Продавай рівномірно");check(a.level!==5||stock(s).houses>=4,"У банку немає 4 будинків для заміни готелю");n=p.build/2;a.level--;cash(s,"bank",actor.id,n);title="Продаж будівлі · "+p.name;break;
 case "trade":own();check(player(s,op.to)&&op.to!==actor.id,"Обери іншого гравця");check(p.kind!=="street"||family(p).every(q=>!s.assets[q.id].level),"Спочатку продай забудову групи");n=Number(op.amount);cash(s,op.to,actor.id,n);if(a.mortgaged){fee=op.redeem?p.redeem+(a.interest||0):p.redeem-p.mortgage;cash(s,op.to,"bank",fee);if(op.redeem){a.mortgaged=false;delete a.interest}}a.owner=op.to;title=actor.name+" → "+name(op.to)+" · Обмін "+p.name;break;
 default:fail("Невідома операція");
 }
 const flow=op.type==="pay"?[op.from,op.to]:op.type==="rent"?[actor.id,a.owner]:op.type==="mortgage"||op.type==="sell"?["bank",actor.id]:op.type==="trade"?[op.to,actor.id]:[actor.id,"bank"];
 const at=Date.now(),request=op.request||null;
 s.log.unshift({title,amount:n,at,request,from:flow[0],to:flow[1]});
 if(fee)s.log.unshift({title:"Збір банку за заставу · "+p.name,amount:fee,at,request,from:op.to,to:"bank"});
 return s;
 }
 function validate(s){check(s&&s.version===1&&Array.isArray(s.players)&&s.players.length<=6&&Array.isArray(s.log),"Неправильний файл гри");check(new Set(s.players.map(p=>p.id)).size===s.players.length&&s.players.every(p=>typeof p.id==="string"&&p.id!=="bank"&&typeof p.name==="string"&&p.name.trim().length>0&&Number.isSafeInteger(p.money)&&p.money>=0),"Некоректні гравці");check(s.assets&&Object.keys(s.assets).length===props.length,"Некоректний список власності");for(const p of props){const a=s.assets[p.id];check(a&&(a.owner===null||player(s,a.owner))&&Number.isInteger(a.level)&&a.level>=0&&a.level<=5&&typeof a.mortgaged==="boolean"&&(a.owner||(!a.level&&!a.mortgaged))&&(p.kind==="street"||!a.level),"Некоректна власність");if(a.level){const f=family(p);check(f.every(q=>s.assets[q.id]?.owner===a.owner&&!s.assets[q.id]?.mortgaged),"Некоректна забудова");const levels=f.map(q=>s.assets[q.id].level);check(Math.max(...levels)-Math.min(...levels)<=1,"Нерівномірна забудова")}}check(stock(s).houses>=0&&stock(s).hotels>=0,"Перевищено запас будівель");check(s.log.every(l=>typeof l.title==="string"&&Number.isSafeInteger(l.amount)&&l.amount>=0&&Number.isFinite(l.at)),"Некоректний журнал");return s}
 return {fresh,apply,rent,stock,validate};
}

const E=createBankEngine(D);
function createMailEngine(D,E,randomInt,token){
 const catalog=Object.fromEntries([...D.chance,...D.chest].map(c=>[c.id,c]));
 const cells={chance:[7,22,36],chest:[2,17,33]};
 const check=(v,m,status=400)=>{if(!v)throw Object.assign(Error(m),{status})};
 function shuffle(ids){const a=[...ids];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
 function init(p){return p.mail||(p.mail={decks:{chance:shuffle(D.chance.map(c=>c.id)),chest:shuffle(D.chest.map(c=>c.id))},active:null,held:[],history:[]})}
 function issue(p,actor,deck,cell){const m=init(p);check(!m.active,"Спочатку виконайте попередній лист",409);check(Object.hasOwn(cells,deck),"Невідома колода");check(cell==null||cells[deck].includes(cell),"Некоректна початкова позиція");check(p.state.players.some(q=>q.id===actor&&!q.bankrupt),"Гравця не знайдено");const card=m.decks[deck].shift();check(card,"У колоді немає карток");m.active={id:token(),actor,deck,cell:cell??null,card,phase:"sealed",issuedAt:Date.now()};return m.active}
 function plan(p,l){const id=l.card,actor=l.actor,others=p.state.players.filter(q=>q.id!==actor&&!q.bankrupt),moves={N01:39,N02:0,N03:24,N04:11,N14:5,J12:0};let dest=null,mode="normal",salary=0,jail=false,hold=false,chain=false,transfers=[],property=null,needsDice=false;
 const needsCell=["N03","N04","N05","N06","N07","N10"].includes(id)&&!cells[l.deck].includes(l.cell);
 if(needsCell)return {dest:null,mode,salary,jail,hold,chain,transfers,property,needsDice,needsCell:true,allowedCells:cells[l.deck]};
 const pay=(from,to,n)=>{if(n>0)transfers.push({from,to,amount:n})},bankIn=n=>pay("bank",actor,n),bankOut=n=>pay(actor,"bank",n);
 const plus={N08:50,N16:150,J01:100,J02:50,J03:10,J08:20,J09:100,J10:100,J13:200,J16:25},minus={N13:15,J04:50,J11:100,J14:50};
 if(Object.hasOwn(plus,id))bankIn(plus[id]);else if(Object.hasOwn(minus,id))bankOut(minus[id]);
 else if(Object.hasOwn(moves,id)){dest=moves[id];salary=dest===0||id==="N14"||dest<l.cell?200:0}
 else if(["N05","N06","N07"].includes(id)){const kind=id==="N07"?"utility":"transport",ids=D.properties.filter(q=>q.kind===kind).map(q=>q.id).sort((a,b)=>a-b);dest=ids.find(x=>x>l.cell)??ids[0];salary=dest<l.cell?200:0;mode=kind==="utility"?"chance":"double"}
 else if(id==="N10"){dest=l.cell-3;if(dest===4)bankOut(200);if(dest===33)chain=true}
 else if(id==="N11"||id==="J07"){dest=10;jail=true}
 else if(id==="N09"||id==="J05")hold=true;
 else if(id==="N12"||id==="J15"){let h=0,g=0;for(const x of Object.values(p.state.assets))if(x.owner===actor){if(x.level===5)g++;else h+=x.level}bankOut(id==="N12"?h*25+g*100:h*40+g*115)}
 else if(id==="N15")others.forEach(q=>pay(actor,q.id,50));
 else if(id==="J06")others.forEach(q=>pay(q.id,actor,10));
 else check(false,"Невідомий ефект картки");
 if(salary)transfers.unshift({from:"bank",to:actor,amount:salary});
 if(dest!==null){const prop=D.properties.find(q=>q.id===dest),a=p.state.assets[dest];if(prop&&a){property={id:dest,name:prop.name,owner:a.owner,mode,free:!a.owner,mortgaged:a.mortgaged};if(a.owner&&a.owner!==actor&&!a.mortgaged){needsDice=prop.kind==="utility";if(!needsDice)property.rent=E.rent(p.state,dest,7,mode)}}}
 return {dest,mode,salary,jail,hold,chain,transfers,property,needsDice,needsCell:false};
 }
 function view(p,id){const m=p.mail;if(!m)return {counts:{chance:16,chest:16},active:null,held:[],history:[]};const publicLetter=l=>{const out={id:l.id,actor:l.actor,deck:l.deck,cell:l.cell,phase:l.phase,issuedAt:l.issuedAt};if(l.phase!=="sealed"){out.card=catalog[l.card];out.plan=plan(p,l);out.blocked=l.blocked||null;out.dice=l.dice||null;out.shortfalls=l.shortfalls||[];out.blockedMoves=l.blockedMoves||[];out.paymentRequests=l.paymentRequests||[];out.paymentSignature=l.paymentSignature||null}return out};return {counts:{chance:m.decks.chance.length,chest:m.decks.chest.length},active:m.active?publicLetter(m.active):null,held:m.held.map(l=>({id:l.id,actor:l.actor,deck:l.deck,card:catalog[l.card]})),history:m.history.slice(0,24)}}
 function record(p,title,actor,request){p.state.log.unshift({title,amount:0,at:Date.now(),request,from:null,to:actor})}
 function autoSettle(p){const m=p.mail,l=m?.active;if(!l||l.phase!=="revealed")return false;const request="mail:"+l.id,hadDice=!!l.dice;
 const effect=plan(p,l),card=catalog[l.card];if(effect.needsCell)return false;let next=p.state;const moves=[...effect.transfers];
 if(effect.property?.owner&&effect.property.owner!==l.actor&&!effect.property.mortgaged){
   let n=effect.property.rent;
   if(effect.needsDice){if(!l.dice)l.dice=[randomInt(1,7),randomInt(1,7)];n=E.rent(next,effect.dest,l.dice[0]+l.dice[1],effect.mode)}
   if(n>0)moves.push({from:l.actor,to:effect.property.owner,amount:n})
 }
 const bot=p.bankerMode==="bot",signature=JSON.stringify(moves),oldPaymentState=JSON.stringify([l.paymentSignature,l.paymentRequests,l.approvals,l.blocked,l.shortfalls]);
 if(bot){
  if(l.paymentSignature!==signature){l.paymentSignature=signature;l.approvals=[]}
  const totals=new Map();for(const t of moves)if(t.from!=="bank")totals.set(t.from,(totals.get(t.from)||0)+t.amount);
  l.paymentRequests=[...totals].map(([id,amount])=>({id,amount,confirmed:(l.approvals||[]).includes(id)}));
 }
 try{for(const t of moves)next=E.apply(next,{type:"pay",...t,reason:"Лист · "+card.name,request})}catch(e){if(!e.message.startsWith("Недостатньо грошей"))throw e;const message=p.bankerMode==="bot"?"Недостатньо грошей для виконання листа. Поповніть рахунок або заставте майно.":"Недостатньо грошей для виконання листа. Після поповнення або застави ефект виконається автоматично.";const balances=Object.fromEntries(p.state.players.map(q=>[q.id,q.money]));for(const t of moves){if(t.from!=="bank")balances[t.from]-=t.amount;if(t.to!=="bank")balances[t.to]+=t.amount}const shortfalls=Object.entries(balances).filter(([,n])=>n<0).map(([id,n])=>({id,amount:-n}));const changed=l.blocked!==message||JSON.stringify(l.shortfalls)!==JSON.stringify(shortfalls)||JSON.stringify(l.blockedMoves)!==JSON.stringify(moves);l.blocked=message;l.shortfalls=shortfalls;l.blockedMoves=moves;if(bot){l.approvals=(l.approvals||[]).filter(id=>!shortfalls.some(x=>x.id===id));for(const q of l.paymentRequests)q.confirmed=l.approvals.includes(q.id)}return changed||(!hadDice&&!!l.dice)||bot&&oldPaymentState!==JSON.stringify([l.paymentSignature,l.paymentRequests,l.approvals,l.blocked,l.shortfalls])}
 if(bot){
  l.blocked=null;l.shortfalls=[];l.blockedMoves=moves;
  // Only consented outgoing payments are posted. Bank credits and effects with
  // no player debit proceed immediately; multi-player letters settle atomically.
  if(l.paymentRequests.some(q=>!q.confirmed))return oldPaymentState!==JSON.stringify([l.paymentSignature,l.paymentRequests,l.approvals,l.blocked,l.shortfalls])||(!hadDice&&!!l.dice);
 }
 p.state=next;
 if(effect.hold)m.held.push({id:l.id,actor:l.actor,deck:l.deck,card:l.card});else m.decks[l.deck].push(l.card);
 m.history.unshift({id:l.id,actor:l.actor,deck:l.deck,card,at:Date.now(),dest:effect.dest,hold:effect.hold,jail:effect.jail,free:!!effect.property?.free,dice:l.dice||null,transfers:moves});m.history=m.history.slice(0,60);
 record(p,"Лист виконано · "+card.name,l.actor,request);m.active=null;
 if(effect.chain)issue(p,l.actor,"chest",33);return true
 }

 function operate(p,id,op,request){
 const m=init(p),host=id===p.host,l=m.active;
 if(op.type==="mailIssue"){check(p.gameMode!=="assisted","У режимі ходів лист видається після підтвердження клітинки",409);check(host,"Лише банкір видає листи",403);issue(p,op.actor,op.deck,op.cell);return}
 if(op.type==="mailReveal"){check(l&&l.id===op.letter,"Листа не знайдено",409);check(l.actor===id,"Лист адресований іншому гравцеві",403);l.phase="revealed";return}
 if(op.type==="mailConfirm"){check(p.bankerMode==="bot"&&l&&l.phase==="revealed"&&l.id===op.letter,"Лист уже виконано або не відкрито",409);const q=l.paymentRequests?.find(x=>x.id===id);check(q&&!q.confirmed,"Немає платежу для підтвердження",409);check(op.signature===l.paymentSignature&&op.amount===q.amount,"Платіж змінився",409);check(!l.shortfalls?.some(x=>x.id===id),"Недостатньо грошей для виконання листа",409);l.approvals=[...new Set([...(l.approvals||[]),id])];return}
 if(op.type==="mailPosition"){check(host,"Лише банкір уточнює позицію",403);check(l&&l.id===op.letter&&l.phase==="revealed","Спочатку відкрийте лист",409);check(plan(p,l).needsCell,"Позиція вже визначена або не потрібна",409);check(cells[l.deck].includes(op.cell),"Некоректна початкова позиція");l.cell=op.cell;return}
 if(op.type==="mailSettle"){check(host,"Лише банкір",403);check(l&&l.id===op.letter&&l.phase==="revealed","Лист уже виконано або не відкрито",409);return}
 if(op.type==="mailUse"||op.type==="mailTrade"){
 const held=m.held.find(x=>x.id===op.letter);check(held,"Картку не знайдено",409);check(host,"Банкір підтверджує операцію",403);
 if(op.type==="mailUse"){m.held=m.held.filter(x=>x.id!==held.id);m.decks[held.deck].push(held.card);record(p,"Використано картку виходу · "+catalog[held.card].name,held.actor,request)}
 else{check(op.to!==held.actor&&p.state.players.some(q=>q.id===op.to&&!q.bankrupt),"Обери іншого гравця");check(Number.isSafeInteger(op.amount)&&op.amount>=0,"Некоректна ціна");if(op.amount)p.state=E.apply(p.state,{type:"pay",from:op.to,to:held.actor,amount:op.amount,reason:"Обмін картки виходу",request});held.actor=op.to;record(p,"Передано картку виходу",op.to,request)}return
 }
 check(false,"Невідома операція");
 }
 return {init,issue,plan,view,operate,autoSettle};
}
const Mail=createMailEngine(D,E,randomInt,()=>randomBytes(16).toString("hex"));
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:3,idleTimeoutMillis:10000});
const token=()=>randomBytes(16).toString("hex");
const hash=t=>createHash("sha256").update(t).digest("hex");
const check=(x,m,status=400)=>{if(!x)throw Object.assign(Error(m),{status})};

function createTurnEngine(D,E,Mail,randomInt,check){
 const alive=p=>p.state.players.filter(x=>!x.bankrupt);
 const player=(p,id)=>p.state.players.find(x=>x.id===id);
 function init(p){if(p.gameMode!=="assisted")return;const ids=alive(p).map(x=>x.id);p.state.turn={actor:ids[0],round:1,serial:1,phase:"roll",positions:Object.fromEntries(ids.map(id=>[id,0])),jail:{},doubles:0,dice:null,landing:null,mailId:null};}
 function next(p){p.state.tradeOffer=null;const previousRound=p.state.turn.round;const t=p.state.turn,all=p.state.players,from=all.findIndex(x=>x.id===t.actor);for(let n=1;n<=all.length;n++){const ix=(from+n)%all.length;if(!all[ix].bankrupt){const s0=Math.max(0,all.findIndex(x=>x.id===t.starter)),rel=i=>(i-s0+all.length)%all.length;if(rel(ix)<=rel(from))t.round++;t.actor=all[ix].id;break}}t.serial++;t.phase="roll";t.doubles=0;t.dice=null;t.landing=null;t.mailId=null;t.extra=false;delete t.obligations;delete t.purchase;if(p.rulesVersion===2)Rules.onNext(p,previousRound);}
 function landing(p,t,cell,salary=0,fee=0,forcedJail=false){
 const a=p.state.assets[cell],prop=D.properties.find(x=>x.id===cell),sum=t.dice?t.dice[0]+t.dice[1]:7;let kind="rest",amount=0,owner=null;
 if(prop&&a){owner=a.owner;kind=!owner?"free":owner===t.actor?"own":a.mortgaged?"mortgaged":"rent";amount=kind==="free"?prop.price:kind==="rent"?E.rent(p.state,cell,sum):0}
 else if(cell===4||cell===38){kind="tax";amount=cell===4?200:100;owner="bank"}
 else if([7,22,36].includes(cell))kind="chance";else if([2,17,33].includes(cell))kind="chest";
 if(forcedJail)kind="jail";
 return {cell,kind,amount,owner,salary,fee};
 }
 function jail(p,t){t.positions[t.actor]=10;t.jail[t.actor]=1;t.extra=false;t.doubles=0;t.landing=landing(p,t,10,0,0,true);t.phase="move"}
 function operate(p,id,op){
 const t=p.state.turn;check(t&&p.gameMode==="assisted","Режим ходів вимкнено",409);check(id===t.actor&&player(p,id)&&!player(p,id).bankrupt,"Зараз хід іншого гравця",403);check(op.serial===t.serial,"Хід уже змінився",409);check(!p.state.auction?.active,"Триває аукціон",409);
 if(op.type==="turnRelease"){if(p.rulesVersion===2&&p.variant==="hardcore")check(t.clockRemaining==null&&Date.now()<(t.deadline||0),"Час ходу минув",409);check(t.phase==="roll"&&t.jail[id],"Гравець не у в’язниці",409);if(p.rulesVersion===2){const held=p.mail?.held.find(x=>x.actor===id);if(held){p.mail.held=p.mail.held.filter(x=>x.id!==held.id);p.mail.decks[held.deck].push(held.card)}else p.state=E.apply(p.state,{type:"pay",from:id,to:"bank",amount:50,reason:"Вихід з в’язниці"});delete p.state.turn.jail[id];p.state.turn.serial++;return}delete t.jail[id];t.serial++;return}
 if(op.type==="turnRoll"){
 if(p.rulesVersion===2&&p.variant==="hardcore")check(t.clockRemaining==null&&Date.now()<(t.deadline||0),"Час ходу минув",409);
 check(t.phase==="roll"&&!p.mail?.active,"Спочатку завершіть попередню дію",409);t.dice=[randomInt(1,7),randomInt(1,7)];const sum=t.dice[0]+t.dice[1],double=t.dice[0]===t.dice[1];t.serial++;
 let fee=0;const jailed=t.jail[id];if(jailed){t.extra=false;if(!double&&jailed<3){t.jail[id]++;t.landing={cell:10,kind:"jailWait",amount:0,owner:null,salary:0,fee:0};t.phase="land";return}if(!double)fee=50;delete t.jail[id]}else{t.doubles=double?t.doubles+1:0;t.extra=double;if(t.doubles===3){jail(p,t);return}}
 const from=t.positions[id]??0,cell=(from+sum)%D.board.length,salary=from+sum>=D.board.length?200:0;t.positions[id]=cell;if(cell===30){jail(p,t);t.landing.salary=salary;t.landing.fee=fee;return}t.landing=landing(p,t,cell,salary,fee);t.phase="move";return
 }
 if(op.type==="turnArrive"){
 check(t.phase==="move","Позицію вже підтверджено",409);check(!p.mail?.active,"Спочатку завершіть попередній лист",409);t.serial++;t.phase="land";const l=t.landing;if(p.rulesVersion===2)Rules.arrive(p);if(l.kind==="chance"||l.kind==="chest"){const letter=Mail.issue(p,id,l.kind,l.cell);t.mailId=letter.id;t.phase="mail"}return
 }
 if(op.type==="turnEnd"){
 check(t.phase==="land"&&!p.mail?.active,"Спочатку завершіть дію на клітинці",409);if(p.rulesVersion===2){check(Rules.clear(p),"Спочатку виконайте всі розрахунки та рішення щодо купівлі",409);}
 if(t.extra&&!t.jail[id]){t.serial++;t.phase="roll";t.dice=null;t.landing=null;t.extra=false;delete t.obligations;delete t.purchase;if(p.rulesVersion===2)Rules.deadline(p)}else next(p);return
 }
 check(false,"Невідома операція");
 }
 function reconcile(p){
 const t=p.state.turn;if(!t||t.phase==="finished")return false;if(!player(p,t.actor)||player(p,t.actor).bankrupt){if(p.state.auction?.active||p.state.auction?.queue?.length)return false;if(alive(p).length<1){if(t.phase==="finished")return false;t.phase="finished";t.serial++;return true}next(p);return true}
 if(t.phase!=="mail")return false;
 const record=p.mail?.history.find(x=>x.id===t.mailId);if(!record)return false;
 if(record.dest!=null){t.positions[t.actor]=record.dest;if(record.jail){t.jail[t.actor]=1;t.extra=false;t.doubles=0}}
 if(p.mail.active&&p.mail.active.actor===t.actor){t.mailId=p.mail.active.id;t.serial++;return true}
 t.landing={cell:t.positions[t.actor],kind:"mailDone",amount:0,owner:null,salary:0,fee:0,mailMoved:record.dest!=null};if(p.rulesVersion===2&&record.free)t.purchase={cell:record.dest,status:"pending"};t.phase="land";t.serial++;return true
 }
 return {init,operate,reconcile};
}
const Turn=createTurnEngine(D,E,Mail,randomInt,check);
// Hasbro: the highest roll of two dice starts; ties roll again. Play then continues in seating order.
function firstPlayer(p){const t=p.state.turn;if(!t)return;let tied=p.state.players.filter(x=>!x.bankrupt).map(x=>x.id);const rolls={};for(let n=0;n<50&&tied.length>1;n++){const r={};for(const id of tied){const d=[randomInt(1,7),randomInt(1,7)];r[id]=d[0]+d[1];(rolls[id]=rolls[id]||[]).push(d)}const best=Math.max(...tied.map(id=>r[id]));tied=tied.filter(id=>r[id]===best)}t.actor=tied[0];t.starter=tied[0];t.firstRolls=rolls}


function createTradeEngine(D,E,token,check){
 const prop=id=>D.properties.find(x=>x.id===id),person=(p,id)=>p.state.players.find(x=>x.id===id&&!x.bankrupt);
 const active=(p,id)=>!!person(p,id)&&(!p.state.turn||p.state.turn.actor===id&&p.state.turn.phase!=="finished");
 const available=(p,id,owner)=>{const a=p.state.assets[id],q=prop(id);return !!q&&!!a&&a.owner===owner&&(q.kind!=="street"||D.properties.filter(x=>x.kind==="street"&&D.board[x.id].type===D.board[id].type).every(x=>!p.state.assets[x.id].level))};
 const held=(p,id,owner)=>p.mail?.held?.some(x=>x.id===id&&x.actor===owner);
 const list=(v,old)=>Array.isArray(v)?v:old==null?[]:[old],deeds=(o,k)=>list(o[k+"Ids"],o[k]),cards=(o,k)=>o[k+"Cards"]||[];
 const valid=(p,o)=>active(p,o.turnActor||o.from)&&!!person(p,o.from)&&!!person(p,o.to)&&["give","want"].every(k=>{const owner=k==="give"?o.from:o.to;return deeds(o,k).every((id,i)=>available(p,id,owner)&&p.state.assets[id].mortgaged===(o[k+"Mortgages"]?.[i]??o[k+"Mortgage"]))&&cards(o,k).every(id=>held(p,id,owner))});
 function reconcile(p){const o=p.state.tradeOffer;if(o&&(!valid(p,o)||p.state.auction?.active)){p.state.tradeOffer=null;return true}return false}
 function make(p,id,op,to,turnActor){
  check(id!==to&&!!person(p,id)&&!!person(p,to),"Обери іншого гравця");
  const giveIds=list(op.giveIds,op.give),wantIds=list(op.wantIds,op.want),giveCards=op.giveCards??[],wantCards=op.wantCards??[];
  const validIds=(a,owner)=>Array.isArray(a)&&a.length<=28&&new Set(a).size===a.length&&a.every(id=>Number.isInteger(id)&&available(p,id,owner));
  const validCards=(a,owner)=>Array.isArray(a)&&a.length<=2&&new Set(a).size===a.length&&a.every(id=>typeof id==="string"&&held(p,id,owner));
  check(validIds(giveIds,id)&&validIds(wantIds,to)&&validCards(giveCards,id)&&validCards(wantCards,to),"Власність недоступна для обміну");check(giveIds.length+wantIds.length+giveCards.length+wantCards.length>0,"Додайте власність або картку");check(Number.isSafeInteger(op.cash)&&Math.abs(op.cash)<=1000000000,"Некоректна сума");
  return {id:token(),from:id,to,turnActor,giveIds,wantIds,giveCards,wantCards,give:giveIds[0]??null,want:wantIds[0]??null,giveMortgages:giveIds.map(id=>p.state.assets[id].mortgaged),wantMortgages:wantIds.map(id=>p.state.assets[id].mortgaged),cash:op.cash,at:Date.now()}
 }
 function operate(p,id,op,request){
  check(p.state.turn?.phase!=="finished","Партія завершена",409);const old=p.state.tradeOffer;
  if(op.type==="tradePropose"||op.type==="tradeCounter"){
   check(!p.state.turn||op.serial===p.state.turn.serial,"Хід уже змінився",409);check(!p.state.auction?.active&&!p.mail?.active,"Спочатку завершіть поточну дію",409);
   if(op.type==="tradePropose"){check(active(p,id),"Пропонувати обмін можна лише у свій хід",403);check(!old,"Спочатку завершіть попередню угоду",409);p.state.tradeOffer=make(p,id,op,op.to,id)}
   else{check(old&&old.id===op.offer&&old.to===id&&valid(p,old),"Пропозиція вже недоступна",409);p.state.tradeOffer=make(p,id,op,old.from,old.turnActor||old.from)}return
  }
  check(old&&old.id===op.offer,"Пропозиція вже недоступна",409);
  if(op.type==="tradeCancel"){check(id===old.from,"Лише автор пропозиції",403);p.state.tradeOffer=null;return}
  check(id===old.to,"Лише отримувач пропозиції",403);
  if(op.type==="tradeReject"){p.state.tradeOffer=null;return}
  check(op.type==="tradeAccept","Невідома операція");check(valid(p,old)&&!p.state.auction?.active&&!p.mail?.active,"Умови угоди змінилися",409);
  let next=p.state;
  if(old.cash)next=E.apply(next,{type:"pay",from:old.cash>0?old.to:old.from,to:old.cash>0?old.from:old.to,amount:Math.abs(old.cash),reason:"Обмін",request});
  for(const id of deeds(old,"give"))next=E.apply(next,{type:"trade",id,actor:old.from,to:old.to,amount:0,request});
  for(const id of deeds(old,"want"))next=E.apply(next,{type:"trade",id,actor:old.to,to:old.from,amount:0,request});
  if(p.mail){for(const id of cards(old,"give"))p.mail.held.find(x=>x.id===id).actor=old.to;for(const id of cards(old,"want"))p.mail.held.find(x=>x.id===id).actor=old.from}
  next.tradeOffer=null;p.state=next;
 }
 return {operate,reconcile};
}
const Trade=createTradeEngine(D,E,token,check);

function createRules(D,E,Auction,check){
 const get=(p,id)=>p.state.players.find(q=>q.id===id&&!q.bankrupt);
 const net=(s,id)=>{const q=s.players.find(x=>x.id===id);return (q?.money||0)+D.properties.reduce((n,d)=>{const a=s.assets[d.id];return n+(a?.owner===id?(a.mortgaged?d.mortgage:d.price)+(a.level||0)*(d.build||0):0)},0)-(s.economy?.loans?.[id]||0)+(s.economy?.investments?.[id]||0)};
 const snapshot=p=>{const e=p.state.economy;if(!e)return;const t=p.state.turn;if(!t)return;e.history.push({round:t.round,values:Object.fromEntries(p.state.players.map(q=>[q.id,net(p.state,q.id)]))});if(e.history.length>120)e.history.shift()};
 function init(p){const e=p.state.economy={variant:p.variant||"classic",loans:{},investments:{},history:[],event:null,winners:null,teams:{}};if(p.variant==="team")p.state.players.forEach((q,i)=>e.teams[q.id]=i%2);snapshot(p);manualSnapshot(p);deadline(p)}
 function deadline(p){const t=p.state.turn;if(t&&p.variant==="hardcore"){delete t.clockRemaining;t.deadline=Date.now()+60000}}
 function clock(p,now=Date.now()){const t=p.state.turn;if(!t||p.variant!=="hardcore"||t.phase!=="roll")return false;const paused=!!(p.state.auction?.active||p.state.auction?.queue?.length||p.mail?.active);if(paused&&t.clockRemaining==null){t.clockRemaining=Math.max(0,(t.deadline||now+60000)-now);delete t.deadline;return true}if(!paused&&t.clockRemaining!=null){t.deadline=now+t.clockRemaining;delete t.clockRemaining;return true}return false}
 function finish(p,ids){p.state.economy.winners=ids;p.state.tradeOffer=null;p.state.turn.phase="finished";p.state.turn.serial++;delete p.state.turn.deadline;snapshot(p)}
 function onNext(p,previousRound){
  const t=p.state.turn,e=p.state.economy;if(!e)return;deadline(p);
  if(t.round<=previousRound)return;
  if(p.variant==="quick"&&t.round>15){const alive=p.state.players.filter(q=>!q.bankrupt),max=Math.max(...alive.map(q=>net(p.state,q.id)));finish(p,alive.filter(q=>net(p.state,q.id)===max).map(q=>q.id));return}
  if(p.variant==="business")for(const q of p.state.players){const n=e.loans[q.id]||0;if(n&&!q.bankrupt)e.loans[q.id]=Math.min(1000000000,n+Math.ceil(n*0.05));const v=e.investments?.[q.id]||0;if(v&&!q.bankrupt)e.investments[q.id]=Math.min(1000000000,v+Math.floor(v*0.03))}
  if(p.variant==="crisis"&&t.round%3===0){const bonus=randomInt(2)===1;const affected=[];for(const q of p.state.players.filter(x=>!x.bankrupt)){const amount=bonus?100:Math.min(50,q.money);if(amount)p.state=E.apply(p.state,{type:"pay",from:bonus?"bank":q.id,to:bonus?q.id:"bank",amount,reason:bonus?"Економічне відновлення":"Економічна криза"});affected.push({id:q.id,amount:bonus?amount:-amount})}p.state.economy.event={round:t.round,bonus,affected}}
  snapshot(p);
 }
 function arrive(p){const t=p.state.turn,l=t.landing;if(!l)return;t.obligations=[];if(l.salary)t.obligations.push({key:"salary",from:"bank",to:t.actor,amount:l.salary,paid:false});if(l.fee)t.obligations.push({key:"fee",from:t.actor,to:"bank",amount:l.fee,paid:false});
  const a=p.state.assets[l.cell],d=D.properties.find(x=>x.id===l.cell);
  if(d&&a){if(!a.owner)t.purchase={cell:l.cell,status:"pending"};else if(a.owner!==t.actor&&!a.mortgaged){const amount=E.rent(p.state,l.cell,t.dice.reduce((a,b)=>a+b,0));if(amount)t.obligations.push({key:"rent",from:t.actor,to:a.owner,amount,paid:false})}}
  if(l.kind==="tax")t.obligations.push({key:"tax",from:t.actor,to:"bank",amount:l.amount,paid:false});
 }
 function mailPayment(p,from,to){return !!p.mail?.active?.blockedMoves?.some(x=>x.from===from&&x.to===to)}
 function mailRecovery(p,id){return !!(p.mail?.active?.phase==="revealed"&&p.mail.active.shortfalls?.some(x=>x.id===id))}
 function remaining(d){return Math.max(0,d.amount-(d.settled||0))}
 function checkDebtRef(p,from,to,ref,amount){if(ref==null)return;const t=p.state.turn;check(t&&ref.serial===t.serial&&Array.isArray(ref.keys)&&ref.keys.length>0&&ref.keys.every(k=>t.obligations?.some(d=>d.key===k&&!d.paid&&d.from===from&&d.to===to))&&(!Number.isSafeInteger(ref.remaining)||ref.remaining===t.obligations.filter(d=>ref.keys.includes(d.key)&&d.from===from&&d.to===to).reduce((n,d)=>n+remaining(d),0)),"Розрахунок уже змінено. Відкрийте платіж повторно",409)}
 function credit(p,from,to,amount){const t=p.state.turn;if(!t||!["land","mail"].includes(t.phase))return;let left=amount,rent=0;for(const debt of t.obligations||[]){if(debt.paid||debt.from!==from||debt.to!==to||left<=0)continue;const n=Math.min(left,remaining(debt));debt.settled=(debt.settled||0)+n;left-=n;if(debt.key==="rent")rent+=n;if(!remaining(debt))debt.paid=true}if(rent&&p.state.log[0])p.state.log[0].rentAmount=rent}
 function clear(p){const t=p.state.turn;return !t.obligations?.some(x=>!x.paid)&&(!t.purchase||t.purchase.status!=="pending")}
 function autoSettle(p){
  const t=p.state.turn;if(p.bankerMode!=="bot"||p.rulesVersion!==2||!t||!["land","mail"].includes(t.phase)||p.state.auction?.active)return false;
  let changed=false;
  for(const key of (t.obligations||[]).map(d=>d.key)){
   const d=p.state.turn.obligations.find(x=>x.key===key);if(d.paid||d.from!=="bank")continue;
   const amount=remaining(d);
   if(d.to!=="bank"&&!get(p,d.to))continue;
   if(amount)p.state=E.apply(p.state,{type:"pay",from:d.from,to:d.to,amount,reason:d.key==="rent"?"Оренда":d.key==="tax"?"Податок":d.key==="salary"?"Старт":"Вихід з в’язниці",request:"bot:"+t.serial+":"+key});
   const paid=p.state.turn.obligations.find(x=>x.key===key);paid.paid=true;paid.settled=paid.amount;changed=true;
  }
  return changed;
 }
 function operate(p,id,op,request){
  const t=p.state.turn;check(p.rulesVersion===2&&t&&t.phase!=="finished"&&get(p,id)&&(t.actor===id||mailRecovery(p,id)&&["turnBankrupt","loanTake","withdraw"].includes(op.type)),"Операція лише у свій хід",403);check(op.serial===t.serial,"Хід уже змінився",409);check(!p.state.auction?.active,"Триває аукціон",409);if(p.variant==="hardcore"&&t.phase==="roll")check(t.clockRemaining==null&&Date.now()<(t.deadline||0),"Час ходу минув",409);
  if(op.type==="turnBankrupt"){
   check(["land","mail"].includes(t.phase),"Спочатку підтвердьте позицію");const q=get(p,id),letter=p.mail?.active;
   const ordinary=(t.obligations||[]).filter(d=>!d.paid&&d.from===id).map(d=>({from:id,to:d.to,amount:remaining(d)}));
   const mailDebtor=letter?.phase==="revealed"&&letter.shortfalls?.some(x=>x.id===id);
   const mailOut=mailDebtor?(letter.blockedMoves||[]).filter(d=>d.from===id):[],mailIn=mailDebtor?(letter.blockedMoves||[]).filter(d=>d.to===id):[];
   const due=[...ordinary,...mailOut],total=due.reduce((n,d)=>n+d.amount,0),incoming=mailIn.reduce((n,d)=>n+d.amount,0);
   check(total>q.money+incoming,"Заборгованість можна сплатити");check(!(t.obligations||[]).some(d=>!d.paid&&d.to===id),"Спочатку отримайте кошти");check(!(p.state.economy.investments?.[id]>0),"Спочатку виведіть інвестиції");check(p.variant!=="business"||(p.state.economy.loans[id]||0)+200>1000,"Спочатку використайте доступний кредит");check(!D.properties.some(d=>{const a=p.state.assets[d.id];return a.owner===id&&(!a.mortgaged||a.level)}),"Спочатку використайте доступну заставу");
   // Pay actual creditors in obligation order, never above their debt. A cancelled letter's incoming bank salary is credited once before liquidation.
   let next=p.state;
   if(letter?.actor===id)for(const d of mailIn){if(d.from==="bank"||get(p,d.from)?.money>=d.amount)next=E.apply(next,{type:"pay",...d,reason:"Лист · Банкрутство",request})}
   for(const d of due){const amount=Math.min(d.amount,next.players.find(x=>x.id===id).money);if(amount&& (d.to==="bank"||next.players.some(x=>x.id===d.to&&!x.bankrupt)))next=E.apply(next,{type:"pay",from:id,to:d.to,amount,reason:"Банкрутство",request})}
   p.state=next;const heirs={};for(const d of due)if(d.to!=="bank"&&get(p,d.to))heirs[d.to]=(heirs[d.to]||0)+d.amount;Auction.declare(p,D,id,Date.now(),Object.entries(heirs).sort((a,b)=>b[1]-a[1])[0]?.[0]||"bank");return
  }if(op.type==="turnSettle"){check(["land","mail"].includes(t.phase),"Спочатку підтвердьте позицію",409);const debt=t.obligations?.find(x=>x.key===op.key&&!x.paid);check(debt,"Розрахунок уже виконано",409);const next=E.apply(p.state,{type:"pay",from:debt.from,to:debt.to,amount:remaining(debt),reason:debt.key==="rent"?"Оренда":debt.key==="tax"?"Податок":debt.key==="salary"?"Старт":"Вихід з в’язниці",request});const paid=next.turn.obligations.find(x=>x.key===debt.key);paid.settled=paid.amount;paid.paid=true;p.state=next;return}
  if(op.type==="turnBuy"||op.type==="turnDecline"){check(t.phase==="land"&&t.purchase?.status==="pending","Рішення щодо купівлі вже прийнято",409);const cell=t.purchase.cell;check(!p.state.assets[cell].owner,"Об’єкт уже має власника",409);if(op.type==="turnBuy"){check(p.bankerMode!=="bot"||!t.obligations?.some(d=>!d.paid),"Спочатку виконайте всі розрахунки",409);p.state=E.apply(p.state,{type:"buy",id:cell,actor:id,request});p.state.turn.purchase.status="bought"}else{t.purchase.status="auction";Auction.open(p,D,cell,Date.now(),id)}return}
  check(p.variant==="business","Кредити доступні лише в режимі Бізнесмен",403);const e=p.state.economy,loan=e.loans[id]||0;
  if(op.type==="loanTake"){check(loan+200<=1000,"Ліміт кредиту 1000 €");p.state=E.apply(p.state,{type:"pay",from:"bank",to:id,amount:200,reason:"Кредит",request});p.state.economy.loans[id]=loan+200;return}
  if(op.type==="invest"||op.type==="withdraw"){const v=e.investments?.[id]||0,amount=op.type==="invest"?100:Math.min(100,v);check(amount>0,"Немає інвестицій");check(op.type!=="invest"||v+100<=1000000000,"Завелика сума");p.state=E.apply(p.state,{type:"pay",from:op.type==="invest"?id:"bank",to:op.type==="invest"?"bank":id,amount,reason:op.type==="invest"?"Інвестиція":"Виведення інвестиції",request});p.state.economy.investments=p.state.economy.investments||{};p.state.economy.investments[id]=v+(op.type==="invest"?amount:-amount);return}check(op.type==="loanRepay"&&loan>0,"Немає кредиту");const amount=Math.min(loan,200);p.state=E.apply(p.state,{type:"pay",from:id,to:"bank",amount,reason:"Погашення кредиту",request});p.state.economy.loans[id]=loan-amount
 }
 function reconcile(p){
  const t=p.state.turn,e=p.state.economy;if(!t||!e)return false;if(t.phase==="finished"){if(e.winners===null){e.winners=[];return true}return false}
  const clockChanged=clock(p);const live=p.state.players.filter(x=>!x.bankrupt);
  if(!p.state.auction?.active&&!p.state.auction?.queue?.length){if(p.variant==="team"){const teams=new Set(live.map(x=>e.teams[x.id]));if(teams.size<=1){finish(p,p.state.players.filter(q=>teams.has(e.teams[q.id])).map(q=>q.id));return true}}else if(live.length<=1){finish(p,live.map(x=>x.id));return true}}
  if(t.obligations?.some(d=>!d.paid&&d.to!=="bank"&&p.state.players.some(q=>q.id===d.to&&q.bankrupt))){for(const d of t.obligations)if(d.to!=="bank"&&p.state.players.some(q=>q.id===d.to&&q.bankrupt))d.paid=true;return true}if(t.purchase?.status==="pending"&&p.state.assets[t.purchase.cell]?.owner){t.purchase.status="resolved";return true}
  // Only an untouched roll can time out. Never skip a physical move or unpaid debt.
  if(p.variant==="hardcore"&&t.phase==="roll"&&t.deadline&&Date.now()>=t.deadline&&!p.state.auction?.active&&!p.mail?.active){const all=p.state.players,i=all.findIndex(q=>q.id===t.actor),previous=t.round;for(let n=1;n<=all.length;n++){const ix=(i+n)%all.length;if(!all[ix].bankrupt){if(ix<=i)t.round++;t.actor=all[ix].id;break}}t.serial++;t.doubles=0;t.dice=null;t.landing=null;t.extra=false;delete t.obligations;delete t.purchase;p.state.tradeOffer=null;onNext(p,previous);return true}
  return clockChanged
 }
 function manualSnapshot(p){if(!p.state.economy||p.state.turn)return false;const e=p.state.economy,values=Object.fromEntries(p.state.players.map(q=>[q.id,net(p.state,q.id)])),last=e.history[e.history.length-1];if(last&&JSON.stringify(last.values)===JSON.stringify(values)&&last.logCount===p.state.log.length)return false;e.history.push({round:(last?.round||0)+1,values,logCount:p.state.log.length});if(e.history.length>120)e.history.shift();return true}
 return {init,deadline,onNext,arrive,clear,autoSettle,operate,reconcile,net,credit,checkDebtRef,mailRecovery,mailPayment,manualSnapshot,clock};
}
const Rules=createRules(D,E,Auction,check);



const secret=t=>typeof t==="string"&&/^[a-f0-9]{32}$/.test(t);
const nameOK=n=>typeof n==="string"&&n.trim().length>0&&n.trim().length<=32;
const normalizedName=n=>n.trim().normalize("NFC").toLowerCase();
const REJOIN_TTL=10*60*1000;
const rejoinList=p=>Object.values(p.rejoins||{}).filter(r=>r.status==="pending"&&Date.now()-r.at<REJOIN_TTL).map(r=>({request:r.request,name:p.state.players.find(x=>x.id===r.player)?.name||"",at:r.at}));
const reply=(res,row,id)=>res.status(200).json({code:row.code,version:Number(row.version),id,bankerMode:row.payload.bankerMode||"standard",gameMode:row.payload.gameMode||"manual",started:row.payload.started,closed:!!row.payload.closed,state:row.payload.state,mail:Mail.view(row.payload,id),rejoins:id===row.payload.host?rejoinList(row.payload):[],online:row.payload.state.players.filter(p=>Date.now()-(row.payload.lastSeen?.[p.id]||0)<30000).map(p=>p.id)});
module.exports=async(req,res)=>{
res.setHeader("Access-Control-Allow-Origin","https://zhuravskayyar.github.io");
res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS,GET");
res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
res.setHeader("Cache-Control","no-store");
if(req.method==="OPTIONS")return res.status(204).end();
if(req.method==="GET"){try{await pool.query("SELECT 1");return res.status(200).json({service:"monomannheim-server",status:"ok",version:12})}catch{return res.status(503).json({status:"database unavailable"})}}
if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
try{
 let body;try{body=typeof req.body==="string"?JSON.parse(req.body):req.body}catch{throw Object.assign(Error("Некоректний JSON"),{status:400})}
 check(body&&typeof body==="object"&&!Array.isArray(body),"Некоректний запит");const action=body.action;
 check(JSON.stringify(body).length<12000,"Запит завеликий",413);check(secret(body.secret),"Недійсний ключ сесії",401);const h=hash(body.secret);
 if(action==="create"){
 check(nameOK(body.name),"Некоректне ім’я");const name=body.name.trim();const variant=body.variant??"classic";check(variant==="classic","Доступні лише класичні правила Hasbro");const gameMode=body.bankerMode==="bot"?"assisted":body.gameMode??"manual";check(variant==="classic"||gameMode==="assisted","Потрібні керовані ходи");check(["manual","assisted"].includes(gameMode),"Некоректний режим гри");const bankerMode=body.bankerMode??"standard";check(["standard","banker-only","bot"].includes(bankerMode),"Некоректний режим банкіра");
 // Serialize create/retry for the same host key across all server instances.
 const client=await pool.connect();
 try{
 await client.query("BEGIN");
 await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[h]);
 const existing=await client.query("SELECT * FROM rooms WHERE payload->'auth' ? $1 AND payload->>'host'=(payload->'auth'->>$1) AND COALESCE(payload->>'closed','false')='false' ORDER BY updated_at DESC LIMIT 1",[h]);
 if(existing.rowCount){await client.query("COMMIT");return reply(res,existing.rows[0],existing.rows[0].payload.host)}
 for(let i=0;i<8;i++){const code=String(randomInt(100000,1000000)),id=token(),state=E.fresh(bankerMode!=="banker-only"?[name]:[]);if(state.players.length){state.players[0].id=id;state.players[0].money=0}const payload={host:id,bankerMode,gameMode,variant,rulesVersion:2,auth:{[h]:id},started:false,state,requests:{},lastSeen:{[id]:Date.now()}};const q=await client.query("INSERT INTO rooms(code,payload) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING *",[code,JSON.stringify(payload)]);if(q.rowCount){await client.query("COMMIT");return reply(res,q.rows[0],id)}}
 throw Object.assign(Error("Не вдалося створити кімнату"),{status:503})
 }catch(e){try{await client.query("ROLLBACK")}catch{}throw e}finally{client.release()}
 }
 check(typeof body.code==="string"&&/^\d{6}$/.test(body.code),"Некоректний код");
 for(let attempt=0;attempt<12;attempt++){
 const q=await pool.query("SELECT * FROM rooms WHERE code=$1",[body.code]);check(q.rowCount,"Кімнату не знайдено",404);
 const row=q.rows[0],p=row.payload;let id=p.auth[h],changed=false;check(!p.closed,"Кімнату закрито",410);
 if(action==="join"&&!id){
 check(nameOK(body.name),"Некоректне ім’я");const name=body.name.trim(),existing=p.state.players.find(x=>normalizedName(x.name)===normalizedName(name));
 if(existing){
 check(existing.id!==p.host,"Банкір входить зі свого збереженого браузера",403);
 p.rejoins=p.rejoins||{};let r=p.rejoins[h];
 if(r&&Date.now()-r.at<REJOIN_TTL){check(r.player===existing.id,"Запит уже подано для іншого гравця",409);check(r.status!=="rejected","Банкір відхилив запит",403);if(r.status==="pending")return res.status(202).json({rejoinPending:true,code:row.code,name:existing.name})}
 for(const [k,v] of Object.entries(p.rejoins))if(Date.now()-v.at>=REJOIN_TTL)delete p.rejoins[k];
 check(Object.keys(p.rejoins).length<24,"Забагато запитів. Спробуй пізніше",429);
 p.rejoins[h]={request:token(),player:existing.id,at:Date.now(),status:"pending"};
 const update=await pool.query("UPDATE rooms SET payload=$1::jsonb,version=version+1,updated_at=now() WHERE code=$2 AND version=$3 RETURNING *",[JSON.stringify(p),body.code,row.version]);
 if(update.rowCount)return res.status(202).json({rejoinPending:true,code:row.code,name:existing.name});continue;
 }
 check(!p.started,"Партія вже почалася. Введи ім’я наявного гравця.",409);check(p.state.players.length<6,"Кімната заповнена",409);id=token();p.auth[h]=id;p.state.players.push({id,name,money:0});changed=true
 }
 check(id,"Немає доступу до кімнати",403);
 if(action==="begin"){check(id===p.host,"Лише банкір",403);if(p.started)return reply(res,row,id);check(p.state.players.length>=2,"Потрібно 2–6 гравців");if(p.variant==="team")check([4,6].includes(p.state.players.length),"Командна гра: 4 або 6 гравців");p.started=true;p.state.players.forEach(x=>x.money=1500);Mail.init(p);Turn.init(p);firstPlayer(p);if(p.rulesVersion===2)Rules.init(p);changed=true}
 else if(action==="cardDesign"){check(["graphite","chalk","sage","ocean","berry","quadrate","tram","waves","bloom","studio"].includes(body.design),"Невідомий дизайн");const q=p.state.players.find(q=>q.id===id);check(q,"Гравця не знайдено",403);if(q.design!==body.design){q.design=body.design;changed=true}}
 else if(action==="op"){check(p.started,"Партія ще не почалася",409);check(secret(body.request),"Некоректний ID платежу");const key=id+":"+body.request;if(p.requests[key])return reply(res,row,id);const op=body.op;check(op&&typeof op==="object","Операція відсутня");check(p.state.turn?.phase!=="finished","Партія завершена",409);const playerScope=p.bankerMode==="bot"||id!==p.host||body.asPlayer===true;if(playerScope)check(p.state.players.some(q=>q.id===id),"Гравця не знайдено",403);
 try{if(["turnSettle","turnBuy","turnDecline","loanTake","loanRepay","invest","withdraw","turnBankrupt"].includes(op.type)){Rules.operate(p,id,op,key)}else if(["tradePropose","tradeCounter","tradeAccept","tradeReject","tradeCancel"].includes(op.type)){Trade.operate(p,id,op,key)}else if(["turnRoll","turnArrive","turnEnd","turnRelease"].includes(op.type)){Turn.operate(p,id,op)}else if(["auctionBid","auctionPass"].includes(op.type)){Auction.operate(p,D,id,op)}else if(op.type==="bankrupt"){check(id===p.host&&!playerScope,"Операція лише для банкіра",403);check(p.gameMode!=="assisted","У режимі ходів банкрутство оголошує сам гравець",409);check(!p.state.auction?.active,"Триває аукціон",409);check(p.state.players.some(x=>x.id===op.actor&&!x.bankrupt),"Гравця не знайдено",404);check(op.to==="bank"||p.state.players.some(x=>x.id===op.to&&x.id!==op.actor&&!x.bankrupt),"Обери кредитора");Auction.declare(p,D,op.actor,Date.now(),op.to)}else if(op.type==="auction"){check(id===p.host&&!playerScope,"Операція лише для банкіра",403);Auction.open(p,D,op.id)}else {check(!p.state.auction?.active,"Триває аукціон",409);if(playerScope)check(!Auction.blocked(p.state,id),"Гравець банкрут",403);if(["mailIssue","mailReveal","mailConfirm","mailPosition","mailSettle","mailUse","mailTrade"].includes(op.type)){if(playerScope)check(["mailReveal","mailConfirm"].includes(op.type),"Операція лише для банкіра",403);Mail.operate(p,id,op,key)}else if(playerScope){if(op.type==="pay"){if(p.rulesVersion===2){check(!Rules.mailPayment(p,id,op.to),"Лист виконується автоматично",409);Rules.checkDebtRef(p,id,op.to,op.debtRef)}check(op.to!==id,"Обери іншого отримувача");p.state=E.apply(p.state,{type:"pay",from:id,to:op.to,amount:op.amount,reason:"Оплата карткою",request:key});if(p.rulesVersion===2)Rules.credit(p,id,op.to,Number(op.amount))}else if(["build","sell","mortgage","redeem"].includes(op.type)){if(["mortgage","redeem"].includes(op.type))check(p.rulesVersion===2&&p.state.turn?.phase!=="finished"&&(p.state.turn?.actor===id||Rules.mailRecovery(p,id)),"Операція лише у свій хід",403);check(Number.isInteger(op.id),"Некоректний об’єкт");check(p.state.assets[op.id]?.owner===id,"Це не твоя власність",403);p.state=E.apply(p.state,{type:op.type,id:op.id,actor:id,request:key})}else{check(false,"Операція лише для банкіра",403)}}else{if(p.rulesVersion===2&&p.state.turn){if(op.type==="pay")check(!Rules.mailPayment(p,op.from,op.to),"Лист виконується автоматично",409);const t=p.state.turn;if(op.type==="rent"&&op.actor===t.actor&&Number(op.id)===t.landing?.cell)check(false,"Гравець підтверджує оренду самостійно",409);if(op.type==="buy"&&Number(op.id)===t.purchase?.cell&&t.purchase.status==="pending")check(false,"Гравець сам обирає купівлю",409)}if(op.type==="trade")check(p.gameMode!=="assisted","У режимі керованих ходів гравці самі підтверджують обмін",403);check(["pay","buy","auction","rent","mortgage","redeem","build","sell","trade"].includes(op.type),"Невідома операція");p.state=E.apply(p.state,{...op,request:key});if(p.rulesVersion===2&&op.type==="pay")Rules.credit(p,op.from,op.to,Number(op.amount))}}}catch(e){throw Object.assign(Error(e.message),{status:e.status||400})}p.requests[key]=true;changed=true}
 else if(action==="rejoinApprove"||action==="rejoinReject"){check(id===p.host,"Лише банкір",403);const entry=Object.entries(p.rejoins||{}).find(([k,r])=>r.request===body.request);check(entry,"Запит не знайдено",404);const [key,r]=entry;check(Date.now()-r.at<REJOIN_TTL,"Запит прострочено",410);if(r.status==="pending"){check(r.player!==p.host&&p.state.players.some(x=>x.id===r.player),"Гравця не знайдено",409);if(action==="rejoinApprove"){p.auth[key]=r.player;r.status="approved"}else r.status="rejected";changed=true}else check(r.status===(action==="rejoinApprove"?"approved":"rejected"),"Запит уже оброблено",409)}
 else if(action==="close"){check(id===p.host,"Лише банкір",403);p.closed=true;changed=true}else check(action==="state"||action==="join","Невідома дія");
 if(!p.closed&&p.started){if(Auction.reconcile(p,D))changed=true;if(Rules.autoSettle(p))changed=true;if(!p.state.auction?.active&&(p.bankerMode!=="bot"||!p.state.turn?.obligations?.some(d=>!d.paid))&&Mail.autoSettle(p))changed=true;if(Auction.reconcile(p,D))changed=true;if(Turn.reconcile(p))changed=true;if(Trade.reconcile(p))changed=true;if(p.rulesVersion===2){if(Rules.reconcile(p))changed=true;if(Rules.manualSnapshot(p))changed=true;}}
 p.lastSeen=p.lastSeen||{};if(Date.now()-(p.lastSeen[id]||0)>10000||changed){p.lastSeen[id]=Date.now();changed=true}if(!changed)return reply(res,row,id);
 const update=await pool.query("UPDATE rooms SET payload=$1::jsonb,version=version+1,updated_at=now() WHERE code=$2 AND version=$3 RETURNING *",[JSON.stringify(p),body.code,row.version]);if(update.rowCount)return reply(res,update.rows[0],id);
 }throw Object.assign(Error("Сервер зайнятий, повтори операцію"),{status:503});
}catch(e){const status=e.status||500;if(status===500)console.error("room error",e.code||"internal");return res.status(status).json({error:status===500?"Внутрішня помилка сервера":e.message})}
};
