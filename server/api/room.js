
const {Pool}=require("pg");
const {randomBytes,randomInt,createHash}=require("node:crypto");
const D=require("../game-data.json");
function createBankEngine(D){
 const props=D.properties, find=id=>props.find(p=>p.id===Number(id)), group=p=>D.board[p.id].type;
 const fail=m=>{throw Error(m)}, check=(v,m)=>{if(!v)fail(m)}, clone=s=>JSON.parse(JSON.stringify(s));
 const fresh=names=>({version:1,players:names.map((name,i)=>({id:"p"+i,name,money:1500})),assets:Object.fromEntries(props.map(p=>[p.id,{owner:null,level:0,mortgaged:false}])),log:[]});
 const player=(s,id)=>s.players.find(p=>p.id===id);
 const cash=(s,from,to,n)=>{check(Number.isSafeInteger(n)&&n>=0,"Некоректна сума");check(from!==to,"Обери різних учасників");const a=from==="bank"?null:player(s,from),b=to==="bank"?null:player(s,to);check((a||from==="bank")&&(b||to==="bank"),"Гравця не знайдено");if(a){check(a.money>=n,"Недостатньо грошей. Спочатку продай будівлі або оформи заставу.");a.money-=n}if(b){check(Number.isSafeInteger(b.money+n),"Завелика сума");b.money+=n}};
 const family=p=>props.filter(q=>q.kind==="street"&&group(q)===group(p));
 const stock=s=>Object.values(s.assets).reduce((a,x)=>{if(x.level===5)a.hotels--;else a.houses-=x.level;return a},{houses:32,hotels:12});
 const rent=(s,id,dice=7,mode="normal")=>{const p=find(id),a=s.assets[id];if(!p||!a.owner||a.mortgaged)return 0;if(p.kind==="street")return p.rents[a.level?a.level+1:family(p).every(q=>s.assets[q.id].owner===a.owner)?1:0];const count=props.filter(q=>q.kind===p.kind&&s.assets[q.id].owner===a.owner).length;if(p.kind==="transport")return [25,50,100,200][count-1]*(mode==="double"?2:1);check(Number.isInteger(dice)&&dice>=2&&dice<=12,"Сума кубиків: від 2 до 12");return dice*(mode==="chance"?10:count===2?10:4)};
 function apply(old,op){
 const s=clone(old),p=find(op.id),a=p?s.assets[p.id]:null,actor=player(s,op.actor),name=id=>id==="bank"?"Банк":player(s,id)?.name||"?",own=()=>check(a&&actor&&a.owner===actor.id,"Об'єкт має належати обраному гравцеві"),available=()=>check(p&&a&&!a.owner&&actor,"Вибери вільний об’єкт і гравця");
 let title="",n=0;
 switch(op.type){
 case "pay": n=Number(op.amount);check(n>0,"Вкажи суму");cash(s,op.from,op.to,n);title=name(op.from)+" → "+name(op.to)+" · "+(op.reason||"Переказ");break;
 case "buy":case "auction":available();n=op.type==="buy"?p.price:Number(op.amount);check(op.type==="buy"||n>=10,"Початкова ставка 10 €");cash(s,actor.id,"bank",n);a.owner=actor.id;title=actor.name+" · "+(op.type==="buy"?"Купівля":"Аукціон")+" · "+p.name;break;
 case "rent":check(p&&a.owner&&actor&&a.owner!==actor.id&&!a.mortgaged,"Оренда не стягується");n=rent(s,p.id,Number(op.dice),op.mode);cash(s,actor.id,a.owner,n);title=actor.name+" → "+name(a.owner)+" · Оренда "+p.name;break;
 case "mortgage":own();check(!a.mortgaged,"Вже заставлено");check(p.kind!=="street"||family(p).every(q=>!s.assets[q.id].level),"Спочатку продай всю забудову групи");n=p.mortgage;cash(s,"bank",actor.id,n);a.mortgaged=true;title="Застава · "+p.name;break;
 case "redeem":own();check(a.mortgaged,"Немає застави");n=p.redeem;cash(s,actor.id,"bank",n);a.mortgaged=false;title="Викуп · "+p.name;break;
 case "build":own();check(p.kind==="street"&&a.level<5,"Будувати тут не можна");{const f=family(p),levels=f.map(q=>s.assets[q.id].level);check(f.every(q=>s.assets[q.id].owner===actor.id&&!s.assets[q.id].mortgaged),"Потрібна повна група без застав");check(a.level===Math.min(...levels),"Будуй рівномірно");check(a.level===4?stock(s).hotels>0:stock(s).houses>0,"Банк не має вільних будівель");n=op.amount==null?p.build:Number(op.amount);check(op.amount==null||n>=p.build,"Ставка не нижча за ціну будівлі");cash(s,actor.id,"bank",n);a.level++;title=(a.level===5?"Готель":"Будинок")+" · "+p.name}break;
 case "sell":own();check(p.kind==="street"&&a.level>0,"Немає будівель");check(a.level===Math.max(...family(p).map(q=>s.assets[q.id].level)),"Продавай рівномірно");check(a.level!==5||stock(s).houses>=4,"У банку немає 4 будинків для заміни готелю");n=p.build/2;a.level--;cash(s,"bank",actor.id,n);title="Продаж будівлі · "+p.name;break;
 case "trade":own();check(player(s,op.to)&&op.to!==actor.id,"Обери іншого гравця");check(p.kind!=="street"||family(p).every(q=>!s.assets[q.id].level),"Спочатку продай забудову групи");n=Number(op.amount);cash(s,op.to,actor.id,n);if(a.mortgaged){cash(s,op.to,"bank",op.redeem?p.redeem:p.redeem-p.mortgage);if(op.redeem)a.mortgaged=false}a.owner=op.to;title=actor.name+" → "+name(op.to)+" · Обмін "+p.name;break;
 default:fail("Невідома операція");
 }
 s.log.unshift({title,amount:n,at:Date.now(),request:op.request||null,from:op.type==="build"?op.actor:op.type==="sell"?"bank":op.from||null,to:op.type==="build"?"bank":op.type==="sell"?op.actor:op.to||null});return s;
 }
 function validate(s){check(s&&s.version===1&&Array.isArray(s.players)&&s.players.length>=1&&s.players.length<=6&&Array.isArray(s.log),"Неправильний файл гри");check(new Set(s.players.map(p=>p.id)).size===s.players.length&&s.players.every(p=>typeof p.id==="string"&&p.id!=="bank"&&typeof p.name==="string"&&p.name.trim().length>0&&Number.isSafeInteger(p.money)&&p.money>=0),"Некоректні гравці");check(s.assets&&Object.keys(s.assets).length===props.length,"Некоректний список власності");for(const p of props){const a=s.assets[p.id];check(a&&(a.owner===null||player(s,a.owner))&&Number.isInteger(a.level)&&a.level>=0&&a.level<=5&&typeof a.mortgaged==="boolean"&&(a.owner||(!a.level&&!a.mortgaged))&&(p.kind==="street"||!a.level),"Некоректна власність");if(a.level)check(family(p).every(q=>s.assets[q.id]?.owner===a.owner&&!s.assets[q.id]?.mortgaged),"Некоректна забудова")}check(stock(s).houses>=0&&stock(s).hotels>=0,"Перевищено запас будівель");check(s.log.every(l=>typeof l.title==="string"&&Number.isSafeInteger(l.amount)&&l.amount>=0&&Number.isFinite(l.at)),"Некоректний журнал");return s}
 return {fresh,apply,rent,stock,validate};
}

const E=createBankEngine(D);
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:3,idleTimeoutMillis:10000});
const token=()=>randomBytes(16).toString("hex");
const hash=t=>createHash("sha256").update(t).digest("hex");
const check=(x,m,status=400)=>{if(!x)throw Object.assign(Error(m),{status})};
const secret=t=>typeof t==="string"&&/^[a-f0-9]{32}$/.test(t);
const nameOK=n=>typeof n==="string"&&n.trim().length>0&&n.trim().length<=32;
const reply=(res,row,id)=>res.status(200).json({code:row.code,version:Number(row.version),id,started:row.payload.started,closed:!!row.payload.closed,state:row.payload.state,online:row.payload.state.players.filter(p=>Date.now()-(row.payload.lastSeen?.[p.id]||0)<30000).map(p=>p.id)});
module.exports=async(req,res)=>{
res.setHeader("Access-Control-Allow-Origin","https://zhuravskayyar.github.io");
res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS,GET");
res.setHeader("Access-Control-Allow-Headers","Content-Type,Authorization");
res.setHeader("Cache-Control","no-store");
if(req.method==="OPTIONS")return res.status(204).end();
if(req.method==="GET"){try{await pool.query("SELECT 1");return res.status(200).json({service:"monomannheim-server",status:"ok",version:1})}catch{return res.status(503).json({status:"database unavailable"})}}
if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
try{
 const body=typeof req.body==="string"?JSON.parse(req.body):req.body||{},action=body.action;
 check(JSON.stringify(body).length<12000,"Запит завеликий",413);check(secret(body.secret),"Недійсний ключ сесії",401);const h=hash(body.secret);
 if(action==="create"){
 check(nameOK(body.name),"Некоректне ім’я");const name=body.name.trim();
 const existing=await pool.query("SELECT * FROM rooms WHERE payload->'auth' ? $1 AND payload->>'host'=(payload->'auth'->>$1) AND COALESCE(payload->>'closed','false')='false' ORDER BY updated_at DESC LIMIT 1",[h]);if(existing.rowCount)return reply(res,existing.rows[0],existing.rows[0].payload.host);
 for(let i=0;i<8;i++){const code=String(randomInt(100000,1000000)),id=token(),state=E.fresh([name]);state.players[0].id=id;state.players[0].money=0;const payload={host:id,auth:{[h]:id},started:false,state,requests:{},lastSeen:{[id]:Date.now()}};const q=await pool.query("INSERT INTO rooms(code,payload) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING *",[code,JSON.stringify(payload)]);if(q.rowCount)return reply(res,q.rows[0],id)}
 throw Object.assign(Error("Не вдалося створити кімнату"),{status:503})}
 check(typeof body.code==="string"&&/^\d{6}$/.test(body.code),"Некоректний код");
 for(let attempt=0;attempt<12;attempt++){
 const q=await pool.query("SELECT * FROM rooms WHERE code=$1",[body.code]);check(q.rowCount,"Кімнату не знайдено",404);
 const row=q.rows[0],p=row.payload;let id=p.auth[h],changed=false;check(!p.closed,"Кімнату закрито",410);
 if(action==="join"&&!id){check(!p.started,"Партія вже почалася",409);check(nameOK(body.name),"Некоректне ім’я");const name=body.name.trim();check(p.state.players.length<6,"Кімната заповнена",409);check(!p.state.players.some(x=>x.name.toLowerCase()===name.toLowerCase()),"Ім’я зайняте",409);id=token();p.auth[h]=id;p.state.players.push({id,name,money:0});changed=true}
 check(id,"Немає доступу до кімнати",403);
 if(action==="begin"){check(id===p.host,"Лише банкір",403);if(p.started)return reply(res,row,id);check(p.state.players.length>=2,"Потрібно 2–6 гравців");p.started=true;p.state.players.forEach(x=>x.money=1500);changed=true}
 else if(action==="op"){check(p.started,"Партія ще не почалася",409);check(secret(body.request),"Некоректний ID платежу");const key=id+":"+body.request;if(p.requests[key])return reply(res,row,id);const op=body.op;check(op&&typeof op==="object","Операція відсутня");
 try{if(id!==p.host){if(op.type==="pay"){check(op.to!==id,"Обери іншого отримувача");p.state=E.apply(p.state,{type:"pay",from:id,to:op.to,amount:op.amount,reason:"Оплата карткою",request:key})}else if(op.type==="build"||op.type==="sell"){check(Number.isInteger(op.id),"Некоректний об’єкт");check(p.state.assets[op.id]?.owner===id,"Це не твоя власність",403);p.state=E.apply(p.state,{type:op.type,id:op.id,actor:id,request:key})}else{check(false,"Операція лише для банкіра",403)}}else{check(["pay","buy","auction","rent","mortgage","redeem","build","sell","trade"].includes(op.type),"Невідома операція");p.state=E.apply(p.state,{...op,request:key})}}catch(e){throw Object.assign(Error(e.message),{status:e.status||400})}p.requests[key]=true;changed=true}
 else if(action==="close"){check(id===p.host,"Лише банкір",403);p.closed=true;changed=true}else check(action==="state"||action==="join","Невідома дія");
 p.lastSeen=p.lastSeen||{};if(Date.now()-(p.lastSeen[id]||0)>10000||changed){p.lastSeen[id]=Date.now();changed=true}if(!changed)return reply(res,row,id);
 const update=await pool.query("UPDATE rooms SET payload=$1::jsonb,version=version+1,updated_at=now() WHERE code=$2 AND version=$3 RETURNING *",[JSON.stringify(p),body.code,row.version]);if(update.rowCount)return reply(res,update.rows[0],id);
 }throw Object.assign(Error("Сервер зайнятий, повтори операцію"),{status:503});
}catch(e){const status=e.status||500;if(status===500)console.error("room error",e.code||"internal");return res.status(status).json({error:status===500?"Внутрішня помилка сервера":e.message})}
};
