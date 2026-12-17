/* Mannheim vector print generator. Inject opentype.js, pako, Noto fonts and game catalogue. */
function generatePrintAssets(ot,pako,latin,arabic,D,dict,selected=["uk","de","en","tr","ar"]){
const langs=["uk","de","en","tr","ar"],ink="#18383b",N=x=>String(Math.round(x*1000)/1000),esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;"),rgb=c=>[1,3,5].map(i=>N(parseInt(c.slice(i,i+2),16)/255)).join(" ");
const loc=(lang,key)=>lang==="uk"?key:(dict[key]?.[langs.indexOf(lang)-1]??key);
const rows=[
["МАНГАЙМ","ТЕРМІНІВ НЕМАЄ","ДЖОБЦЕНТР","НІМЕЦЬКІ ПРИГОДИ","КОЛОДА КАРТОК","СТАРТ","Податкова","Міграційна служба|У гостях","Неділя|Безкоштовна стоянка","Документ відсутній!|До служби","Нахцалюнг","На 10","Безкоштовно","Ігрове поле","Фактичний розмір","Верх","Низ","Ліво","Право","нахлест"],
["MANNHEIM","KEINE TERMINE","JOBCENTER","DEUTSCHE ABENTEUER","KARTENSTAPEL","START","Finanzamt","Ausländerbehörde|Zu Besuch","Sonntag|Frei parken","Dokument fehlt!|Zur Behörde","Nachzahlung","Feld 10","Kostenlos","Spielplan","Tatsächliche Größe","Oben","Unten","Links","Rechts","Überlappung"],
["MANNHEIM","NO APPOINTMENTS","JOBCENTER","GERMAN ADVENTURES","CARD DECK","START","Tax office","Immigration office|Just visiting","Sunday|Free parking","Document missing!|Go to office","Extra bill","Space 10","Free","Game board","Actual size","Top","Bottom","Left","Right","Overlap"],
["MANNHEIM","RANDEVU YOK","JOBCENTER","ALMANYA MACERALARI","KART DESTESİ","BAŞLANGIÇ","Vergi dairesi","Göçmenlik dairesi|Ziyaretçi","Pazar|Ücretsiz otopark","Belge eksik!|Daireye git","Ek fatura","10. kare","Ücretsiz","Oyun tahtası","Gerçek boyut","Üst","Alt","Sol","Sağ","Bindirme"],
["مانهايم","لا توجد مواعيد","مكتب العمل","مغامرات ألمانيا","مجموعة البطاقات","البداية","مصلحة الضرائب","دائرة الهجرة|زيارة فقط","الأحد|موقف مجاني","وثيقة ناقصة|اذهب إلى الدائرة","فاتورة إضافية","10","مجاني","لوحة اللعبة","الحجم الفعلي","أعلى","أسفل","يسار","يمين","تداخل"]];
const fields="title tag chest chance deck start tax jail free goJail extra go park titleUI actual top bottom left right overlap".split(" ");
const L=Object.fromEntries(langs.map((k,i)=>[k,Object.fromEntries(fields.map((f,j)=>[f,rows[i][j]]))]));
const QA=[],font=s=>/[\u0600-\u06ff]/u.test(s)?arabic:latin;
function pathFor(s,size,x,y,maxW,maxH=Infinity){
 const f=font(s),glyphs=f.stringToGlyphs(s);if(glyphs.some(g=>g.index===0))throw Error("Missing glyph: "+s);
 let p=f.getPath(s,0,0,size),b=p.getBoundingBox();
 size*=Math.min(1,maxW/Math.max(1,b.x2-b.x1),maxH/Math.max(1,b.y2-b.y1));p=f.getPath(s,0,0,size);b=p.getBoundingBox();
 const dx=x-(b.x1+b.x2)/2,dy=y-(b.y1+b.y2)/2;
 return {commands:p.commands.map(c=>{let o={...c};for(const k of ["x","x1","x2"])if(k in o)o[k]+=dx;for(const k of ["y","y1","y2"])if(k in o)o[k]+=dy;return o}),box:{x1:b.x1+dx,x2:b.x2+dx,y1:b.y1+dy,y2:b.y2+dy},size,s};
}
function wrap(s,maxW,size,maxLines){let lines=[];for(const part of s.split("|")){let line="";for(const word of part.replaceAll("-","- ").split(/\s+/)){if(line&&font(line+" "+word).getAdvanceWidth(line+" "+word,size)>maxW){lines.push(line);line=word}else line+=(line?" ":"")+word}if(line)lines.push(line)}return lines.length>maxLines?[...lines.slice(0,maxLines-1),lines.slice(maxLines-1).join(" ")]:lines}
function board(lang){
 const l=L[lang],art=[],labels=[],ids=[];
 const R=(x,y,w,h,fill,stroke=null,sw=1)=>art.push({k:"r",x,y,w,h,fill,stroke,sw});
 const line=(x,y,x2,y2,stroke)=>art.push({k:"l",x,y,x2,y2,stroke,sw:1});
 const G=(x,y,rot,id)=>art.push({k:"g",x,y,rot,id});const end=()=>art.push({k:"e"});
 const T=(s,x,y,size,fill,maxW,maxH=Infinity,area=null)=>{const a=pathFor(s,size,x,y,maxW,maxH);if(area&&(a.box.x1<area[0]-.02||a.box.x2>area[2]+.02||a.box.y1<area[1]-.02||a.box.y2>area[3]+.02))throw Error("Label outside tile: "+s);art.push({k:"p",...a,fill});labels.push(a.size)};
 R(0,0,1000,1000,"#f3f0e2");R(140,140,720,720,"#e1e9d8",ink,2);
 for(let i=0;i<9;i++){line(180+i*80,155,180+i*80,845,"#c9d6c3");line(155,180+i*80,845,180+i*80,"#c9d6c3")}
 G(500,500,-35);R(-292,-75,584,150,ink);R(-282,-65,564,130,null,"#d7b363",2);T(l.title,0,-23,54,"#ffffff",520,51);T(l.tag,0,34,27,"#e7c47b",500,30);end();
 for(const [x,y,title,fill] of [[325,305,l.chest,"#55877e"],[675,695,l.chance,"#bd5035"]]){G(x,y,-35);R(-91,-61,182,122,fill,ink,2);const lines=wrap(title,160,20,2);lines.forEach((v,j)=>T(v,0,-15+(j-(lines.length-1)/2)*22,20,"#ffffff",166,19));T(l.deck,0,30,12,"#ffffff",164,18);end()}
 const overrides={0:l.start,4:l.tax,10:l.jail,20:l.free,30:l.goJail,38:l.extra},arNames={5:"المحطة المركزية",12:"الكهرباء",15:"الترام",25:"الحافلة",28:"المياه"};
 for(const b of D.board){
  const i=b.id,corner=i%10===0;let x,y,rot;ids.push(i);
  if(i===0){x=930;y=930;rot=0}else if(i===10){x=70;y=930;rot=90}else if(i===20){x=70;y=70;rot=180}else if(i===30){x=930;y=70;rot=270}else if(i<10){x=860-(i-.5)*80;y=930;rot=0}else if(i<20){x=70;y=860-(i-10-.5)*80;rot=90}else if(i<30){x=140+(i-20-.5)*80;y=70;rot=180}else{x=930;y=140+(i-30-.5)*80;rot=270}
  const p=D.properties.find(p=>p.id===i),W=corner?140:80,band=p?.kind==="street"?D.colors[b.type]:null;
  G(x,y,rot,i);R(-W/2,-70,W,140,corner?"#e8e4d4":"#faf7ed",ink,1.6);if(band)R(-40,-70,80,24,band,ink,1);
  const icon=p?.kind==="transport"?(i===5?"DB":i===35?"":"RNV"):p?.kind==="utility"?"MVV":b.type==="Шанс"?"?":b.type==="Громадська колода"?"J":i===0?"€":i===10?"10":i===20?"P":i===30?"10":i===4||i===38?"€":"";
  if(icon)T(icon,0,-38,corner?30:23,b.type==="Шанс"?"#bd5035":"#365e5b",W-14,32,[-W/2+4,-65,W/2-4,-19]);
  const name=overrides[i]??(lang==="ar"?arNames[i]:undefined)??loc(lang,b.name);
  const size=corner?15:12.6,top=band?-38:icon?-15:-42,bottom=35,lines=wrap(name,W-12,size,corner?3:4),step=Math.min(size*1.52,(bottom-top)/Math.max(1,lines.length)),mid=(top+bottom)/2;
  for(let j=0;j<lines.length;j++)T(lines[j],0,mid+(j-(lines.length-1)/2)*step,size,ink,W-12,step-1,[-W/2+5,top-1,W/2-5,bottom+1]);
  const amount=p?p.price+" €":i===0?"+200 €":i===4?"-200 €":i===38?"-100 €":i===30?l.go:i===20?l.park:"";
  if(amount)T(amount,0,51,corner?15:13,ink,W-12,17,[-W/2+5,41,W/2-5,61]);T(String(i).padStart(2,"0"),-W/2+12,64,7.5,"#526a62",18,9,[-W/2+2,59,-W/2+24,69]);end();
 }
 R(1,1,998,998,null,ink,2);if(ids.length!==40||new Set(ids).size!==40)throw Error("ids");QA.push({lang,tiles:ids.length,labels:labels.length,minSize:Math.min(...labels),missingGlyphs:0});return art;
}
function svgPath(cmds){return cmds.map(c=>c.type==="Z"?"Z":c.type==="M"||c.type==="L"?c.type+N(c.x)+" "+N(c.y):c.type==="Q"?"Q"+[c.x1,c.y1,c.x,c.y].map(N).join(" "):"C"+[c.x1,c.y1,c.x2,c.y2,c.x,c.y].map(N).join(" ")).join(" ")}
function pdfPath(cmds){let x=0,y=0,sx=0,sy=0,out=[];for(const c of cmds){if(c.type==="M"){x=sx=c.x;y=sy=c.y;out.push(N(x)+" "+N(y)+" m")}else if(c.type==="L"){x=c.x;y=c.y;out.push(N(x)+" "+N(y)+" l")}else if(c.type==="Q"){out.push([x+(c.x1-x)*2/3,y+(c.y1-y)*2/3,c.x+(c.x1-c.x)*2/3,c.y+(c.y1-c.y)*2/3,c.x,c.y].map(N).join(" ")+" c");x=c.x;y=c.y}else if(c.type==="C"){out.push([c.x1,c.y1,c.x2,c.y2,c.x,c.y].map(N).join(" ")+" c");x=c.x;y=c.y}else if(c.type==="Z"){out.push("h");x=sx;y=sy}}return out.join("\n")}
function toSVG(art,lang){return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000" role="img" aria-label="'+esc(L[lang].titleUI)+'" xml:lang="'+lang+'"><title>'+esc(L[lang].titleUI)+'</title>'+art.map(o=>o.k==="g"?'<g'+(o.id!=null?' data-cell="'+o.id+'"':'')+' transform="translate('+o.x+' '+o.y+') rotate('+o.rot+')">':o.k==="e"?"</g>":o.k==="r"?'<rect x="'+o.x+'" y="'+o.y+'" width="'+o.w+'" height="'+o.h+'" fill="'+(o.fill||"none")+'"'+(o.stroke?' stroke="'+o.stroke+'" stroke-width="'+o.sw+'"':'')+'/>':o.k==="l"?'<path d="M'+o.x+' '+o.y+'L'+o.x2+' '+o.y2+'" stroke="'+o.stroke+'" stroke-width="'+o.sw+'"/>':'<path aria-label="'+esc(o.s)+'" fill="'+o.fill+'" d="'+svgPath(o.commands)+'"/>').join("")+"</svg>"}
function toPDFArt(art){return art.map(o=>{if(o.k==="g"){const cos=Math.cos(o.rot*Math.PI/180),sin=Math.sin(o.rot*Math.PI/180);return "q "+[N(cos),N(sin),N(-sin),N(cos),o.x,o.y].join(" ")+" cm"}if(o.k==="e")return"Q";if(o.k==="r")return (o.fill?rgb(o.fill)+" rg ":"")+(o.stroke?rgb(o.stroke)+" RG "+o.sw+" w ":"")+[o.x,o.y,o.w,o.h].map(N).join(" ")+" re "+(o.fill&&o.stroke?"B":o.fill?"f":"S");if(o.k==="l")return rgb(o.stroke)+" RG "+o.sw+" w "+o.x+" "+o.y+" m "+o.x2+" "+o.y2+" l S";return rgb(o.fill)+" rg\n"+pdfPath(o.commands)+"\nf"}).join("\n")}
const mm=n=>n*72/25.4,num=n=>String(Math.round(n*100000)/100000),rect=(x,y,w,h)=>[x,y,w,h].map(num).join(" ")+" re";
const sizes={a2:{w:420,h:594,board:390},a3:{w:297,h:420,board:287}};
const single=id=>{const {w,h,board}=sizes[id];return [{w,h,board,x:(w-board)/2,y:(h-board)/2,vw:board,vh:board,label:id.toUpperCase()+" | "+board+" x "+board+" mm | 100%"}]};
const tiles2=Array.from({length:4},(_,i)=>{const col=i%2,row=Math.floor(i/2);return {w:210,h:297,board:390,x:5,y:48.5,vw:200,vh:200,ox:col*190,oy:row*190,cutsX:[5+(col?5:195)],cutsY:[48.5+(row?5:195)],label:"A2 | A4 "+(i+1)+"/4 | 10 mm | 100%",row,col}});
const tiles3=Array.from({length:2},(_,i)=>({w:297,h:210,board:287,x:5,y:30.75,vw:287,vh:148.5,ox:0,oy:i*138.5,cutsY:[30.75+(i?5:143.5)],label:"A3 | A4 "+(i+1)+"/2 | 10 mm | 100%",row:i}));
const variants=[["a2",single("a2")],["a3",single("a3")],["a2-4xa4",tiles2],["a3-2xa4",tiles3]];
function makePDF(boardStream,pages,lang){
 const l=L[lang],bytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0)),compressed=s=>pako.deflate(bytes(s),{level:9}),streamObj=(extra,raw)=>{const b=compressed(raw);return [bytes("<< "+extra+" /Filter /FlateDecode /Length "+b.length+" >>\nstream\n"),b,bytes("\nendstream")]};
 const objects=[null,[bytes("<< /Type /Catalog /Pages 2 0 R >>")],null,streamObj("/Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 1000 1000] /Resources << >>",boardStream)],kids=[];
 for(const p of pages){
  const id=objects.length;kids.push(id+" 0 R");objects.push([bytes("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+num(mm(p.w))+" "+num(mm(p.h))+"] /Resources << /XObject << /Board 3 0 R >> >> /Contents "+(id+1)+" 0 R >>")]);
  const scale=mm(p.board)/1000,x=mm(p.x),y=mm(p.y);let stream="q 1 0 0 -1 0 "+num(mm(p.h))+" cm\nq "+rect(x,y,mm(p.vw),mm(p.vh))+" W n\n"+[num(scale),0,0,num(scale),num(x-mm(p.ox||0)),num(y-mm(p.oy||0))].join(" ")+" cm\n/Board Do\nQ\n";
  const x0=p.x,y0=p.y,x1=p.x+p.vw,y1=p.y+p.vh,tick=(x,y,dx,dy)=>num(mm(x))+" "+num(mm(y))+" m "+num(mm(x+dx))+" "+num(mm(y+dy))+" l S\n";
  stream+="0.30 0.35 0.34 RG 0.45 w\n";
  for(const xx of [x0,x1])for(const yy of [y0,y1]){const dx=xx===x0?-1:1,dy=yy===y0?-1:1;stream+=tick(xx+dx*1,yy,dx*3,0)+tick(xx,yy+dy*1,0,dy*3)}
  for(const xx of p.cutsX||[])stream+=tick(xx,y0-1,0,-3)+tick(xx,y1+1,0,3);for(const yy of p.cutsY||[])stream+=tick(x0-1,yy,-3,0)+tick(x1+1,yy,3,0);
  const label=pathFor(p.label,10,mm(p.w/2),mm(p.h-14),mm(p.w-15),12);stream+="0.18 0.23 0.22 rg\n"+pdfPath(label.commands)+"\nf\n";
  const caption=p.row==null?l.actual:(p.row?l.bottom:l.top)+(p.col==null?"":" "+(p.col?l.right:l.left))+" "+l.overlap;
  const info=pathFor(caption,9,mm(p.w/2),mm(p.h-7),mm(p.w-15),12);stream+=pdfPath(info.commands)+"\nf\nQ";objects.push(streamObj("",stream));
 }
 objects[2]=[bytes("<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>")];
 const chunks=[bytes("%PDF-1.4\n%"),Uint8Array.from([226,227,207,211,10])],offsets=[0];let pos=chunks.reduce((n,a)=>n+a.length,0);const push=b=>{chunks.push(b);pos+=b.length};
 for(let i=1;i<objects.length;i++){offsets.push(pos);push(bytes(i+" 0 obj\n"));for(const b of objects[i])push(b);push(bytes("\nendobj\n"))}
 const xref=pos;push(bytes("xref\n0 "+objects.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+objects.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n"));
 const out=new Uint8Array(pos);let at=0;for(const b of chunks){out.set(b,at);at+=b.length}for(let i=1;i<offsets.length;i++)if(String.fromCharCode(...out.slice(offsets[i],offsets[i]+String(i+" 0 obj").length))!==i+" 0 obj")throw Error("xref");return out;
}
const assets=[];
for(const lang of selected){const art=board(lang),svg=toSVG(art,lang),pdfArt=toPDFArt(art);if(svg.match(/data-cell="\d+"/g)?.length!==40)throw Error("ids");assets.push({path:"print/mannheim-board-"+lang+".svg",content:svg,encoding:"utf-8"});for(const [id,pages] of variants){const b=makePDF(pdfArt,pages,lang);assets.push({path:"print/mannheim-"+id+"-"+lang+".pdf",content:b,encoding:"base64"})}}
return {assets,QA};
}
if(typeof module!=="undefined")module.exports=generatePrintAssets;
