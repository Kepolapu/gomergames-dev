'use strict';
const result=document.getElementById('result'), total=document.getElementById('hand-total');
const logDlg=document.getElementById('roll-log'), logEntries=document.getElementById('roll-entries'), logDescription=document.getElementById('log-description');
const key='gomerGames.diceRoller.playerLog.v1', capacity=200;
let entries=[],saveAvailable=true;
function normalize(value){
 if(!Array.isArray(value))return [];
 return value.flatMap(e=>{
  if(!e||typeof e.id!=='string'||typeof e.at!=='string'||!Number.isFinite(Date.parse(e.at)))return [];
  const rolls=Array.isArray(e.rolls)?e.rolls:Array.isArray(e.values)?e.values.map(value=>({sides:e.sides,value})):null;
  if(!rolls||!rolls.length||rolls.length>5||!rolls.every(d=>d&&[6,20].includes(d.sides)&&Number.isInteger(d.value)&&d.value>=1&&d.value<=d.sides))return [];
  return [{id:e.id,at:e.at,rolls}];
 }).slice(0,capacity);
}
function showRoll(rolls){
 const same=rolls.every(d=>d.sides===rolls[0].sides);
 return (same?rolls.length+'d'+rolls[0].sides+': '+rolls.map(d=>d.value).join(', '):
  rolls.map(d=>'D'+d.sides+': '+d.value).join(', '))+' · Total '+rolls.reduce((a,b)=>a+b.value,0);
}
function readLog(){
 try{return normalize(JSON.parse(localStorage.getItem(key)||'[]'));}catch{return [];}
}
try{localStorage.getItem(key);}catch{saveAvailable=false;}
entries=readLog();
const timeFmt=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
function renderLog(){
 logDescription.textContent=(saveAvailable?'Saved on this device.':'Device storage is unavailable. Rolls are kept for this session only.')+
  (entries.length?' Recent rolls, newest first (up to '+capacity+').':' No rolls yet.');
 logEntries.replaceChildren(...entries.map(e=>{
  const li=document.createElement('li'),when=document.createElement('time'),value=document.createElement('b');
  when.dateTime=e.at;when.textContent=timeFmt.format(new Date(e.at));
  value.textContent=showRoll(e.rolls);
  li.append(when,value);return li;
 }));
}
function logRoll(rolls,at){
 const recent=[{id:at+'-'+count+'-'+Math.random().toString(36).slice(2),at,rolls},...readLog(),...entries];
 entries=[...new Map(recent.map(e=>[e.id,e])).values()].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,capacity);
 try{localStorage.setItem(key,JSON.stringify(entries));saveAvailable=true;}catch{saveAvailable=false;}
 if(logDlg.open)renderLog();
}
document.getElementById('open-log').addEventListener('click',()=>{renderLog();logDlg.showModal();});
document.getElementById('close-log').addEventListener('click',()=>logDlg.close());
addEventListener('storage',e=>{if(e.key===key&&saveAvailable){entries=readLog();if(logDlg.open)renderLog();}});
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const ns='http://www.w3.org/2000/svg',phi=(1+Math.sqrt(5))/2;
const v=[];
for(const a of [-1,1]) for(const b of [-1,1]) v.push([0,a,b*phi],[a,b*phi,0],[a*phi,0,b]);
const add=(a,b)=>a.map((t,i)=>t+b[i]), sub=(a,b)=>a.map((t,i)=>t-b[i]);
const scale=(a,t)=>a.map(n=>n*t), dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const unit=a=>scale(a,1/Math.hypot(...a));
const edge=(a,b)=>Math.abs(dot(sub(a,b),sub(a,b))-4)<1e-6;
const faces=[];
for(let a=0;a<v.length;a++)for(let b=a+1;b<v.length;b++)for(let c=b+1;c<v.length;c++){
 let points=[v[a],v[b],v[c]];
 if(!edge(points[0],points[1])||!edge(points[1],points[2])||!edge(points[2],points[0]))continue;
 const center=scale(points.reduce(add),1/3), normal=unit(center);
 if(dot(cross(sub(points[1],points[0]),sub(points[2],points[0])),normal)<0)points=[points[0],points[2],points[1]];
 const up=unit(sub(points[0],center)),right=unit(cross(up,normal));
 faces.push({points,center,normal,up,right});
}
let min=1;
for(const f of faces){
 if(f.number)continue;
 const opposite=faces.find(o=>dot(o.normal,f.normal)<-.999999);
 f.number=min;opposite.number=21-min++;
}
const cube=[
 [1,[0,0,1],[0,1,0]],[6,[0,0,-1],[0,1,0]],
 [2,[1,0,0],[0,1,0]],[5,[-1,0,0],[0,1,0]],
 [3,[0,1,0],[0,0,-1]],[4,[0,-1,0],[0,0,1]],
].map(([number,normal,up])=>{
 const center=normal, right=cross(up,normal);
 const points=[[-1,1],[-1,-1],[1,-1],[1,1]].map(([x,y])=>add(center,add(scale(right,x),scale(up,y))));
 return {number,normal,up,right,center,points};
});
const facesFor=kind=>kind===6?cube:faces;
function makeView(i,kind){
 const svg=document.createElementNS(ns,'svg'), shapes=new Map();
 svg.setAttribute('viewBox','0 0 240 242');svg.setAttribute('focusable','false');
 if(i===0)svg.id='die-drawing';
 for(const f of facesFor(kind)){
  const group=document.createElementNS(ns,'g'),polygon=document.createElementNS(ns,'polygon'),label=document.createElementNS(ns,'text');
  group.setAttribute('data-face',f.number);
  polygon.setAttribute('stroke','#b2dbfb');polygon.setAttribute('stroke-width','1.45');polygon.setAttribute('stroke-linejoin','round');
  label.setAttribute('text-anchor','middle');label.setAttribute('dominant-baseline','central');label.setAttribute('fill','#fff');
  label.textContent=String(f.number);group.append(polygon,label);
  shapes.set(f.number,{group,polygon,label});
 }
 return {svg,shapes,kind,current:orient(facesFor(kind).find(f=>f.number===kind),kind)};
}
const Q=(axis,a)=>[...scale(axis,Math.sin(a/2)),Math.cos(a/2)];
function mul(a,b){
 const v=add(add(scale(a.slice(0,3),b[3]),scale(b.slice(0,3),a[3])),cross(a,b));
 return [...v,a[3]*b[3]-dot(a.slice(0,3),b.slice(0,3))];
}
function rotate(q,v){
 const k=cross(q,v);return add(v,scale(add(scale(k,q[3]),cross(q,k)),2));
}
function slerp(a,b,t){
 let d=dot(a,b);
 if(d<0){b=scale(b,-1);d=-d;}
 if(d>.9995)return unit(add(scale(a,1-t),scale(b,t)));
 const theta=Math.acos(Math.min(1,d)),inv=1/Math.sin(theta);
 return add(scale(a,Math.sin((1-t)*theta)*inv),scale(b,Math.sin(t*theta)*inv));
}
const camera=[0,0,1], light=unit([-.4,.6,1]);
function orient(f,kind){
 const d=dot(f.normal,camera);
 const a=d<-.999999?Q([0,1,0],Math.PI):unit([...cross(f.normal,camera),1+d]);
 const up=rotate(a,f.up);
 const align=Q(camera,Math.PI/2-Math.atan2(up[1],up[0]));
 return unit(mul(Q(unit([.62,.77,.12]),kind===6 ? .49 : .22),mul(align,a)));
}
const at=([x,y],kind)=>{const zoom=kind===6?67:58;return [120+x*zoom,121-y*zoom];};
function draw(view,q){
 const {svg,shapes,kind}=view;
 const surfaces=facesFor(kind).map(f=>({f,n:rotate(q,f.normal),center:rotate(q,f.center)}))
   .filter(x=>x.n[2]>.02).sort((a,b)=>a.center[2]-b.center[2]);
 for(const {f,n,center} of surfaces){
  const {polygon,label}=shapes.get(f.number);
  const coords=f.points.map(p=>at(rotate(q,p),kind).map(x=>x.toFixed(2)).join(','));
  polygon.setAttribute('points',coords.join(' '));
  const brightness=27+Math.max(0,dot(n,light))*22;
  const hue=kind===6?43-f.number%4:258-f.number%5;
  polygon.setAttribute('fill','hsl('+hue+', '+(kind===6?78:59)+'%, '+(brightness+(kind===6?1:4)).toFixed(1)+'%)');
  polygon.setAttribute('stroke',kind===6?'#ffe49b':'#e5d9ff');
  const right=rotate(q,f.right),up=rotate(q,f.up),[cx,cy]=at(center,kind);
  label.setAttribute('transform','matrix('+[right[0],-right[1],-up[0],up[1],cx,cy].map(x=>x.toFixed(4)).join(' ')+')');
  label.setAttribute('opacity',n[2]>.25?'1':'0');
 }
 svg.replaceChildren(...surfaces.map(x=>shapes.get(x.f.number).group));
}
const rand=new Uint32Array(1);
let count=0,rolling=false,audio=null;
function clatter(short){
 const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
 if(!Audio)return;
 try{
  audio??=new Audio();
  const play=()=>{
   const start=audio.currentTime;
   const contacts=short?[0]:[0,.064,.142,.235,.365,.55];
   for(let i=0;i<contacts.length;i++){
    const at=start+contacts[i],amp=short ? .10 : .12-i*.012;
    const n=Math.round(audio.sampleRate*.055),buf=audio.createBuffer(1,n,audio.sampleRate),data=buf.getChannelData(0);
    for(let j=0;j<n;j++)data[j]=(Math.random()*2-1)*Math.exp(-5*j/n);
    const noise=audio.createBufferSource(), filter=audio.createBiquadFilter(), gain=audio.createGain();
    noise.buffer=buf;filter.type='bandpass';filter.frequency.value=1300+i*125;filter.Q.value=.8;
    gain.gain.value=amp; noise.connect(filter).connect(gain).connect(audio.destination);noise.start(at);
    const body=audio.createOscillator(), tail=audio.createGain();
    body.type='triangle';body.frequency.setValueAtTime(250-i*19,at);
    tail.gain.setValueAtTime(amp*.47,at);tail.gain.exponentialRampToValueAtTime(.001,at+.048);
    body.connect(tail).connect(audio.destination);body.start(at);body.stop(at+.054);
   }
  };
  if(audio.state==='running')play();
  else audio.resume().then(()=>{if(audio.state==='running')play();}).catch(()=>{});
 }catch{/* A restricted audio session is not a failed roll. */}
}
function makeRoll(button,targets,output,onDone=null,isHand=false,toss=null){
 if(rolling||!targets.length)return;
 if(typeof globalThis.crypto?.getRandomValues!=='function'){result.className='hint';result.textContent='Random rolls are unavailable in this browser.';return;}
 const rolledAt=new Date().toISOString();
 const rolls=targets.map((view,i)=>{
  const n=view.kind,limit=2**32-(2**32%n);
  do{crypto.getRandomValues(rand);}while(rand[0]>=limit);
  const number=1+rand[0]%n;
  return {view,number,from:view.current,target:orient(facesFor(n).find(f=>f.number===number),n),axis:unit([1-i*.19,.54+i*.18,.7-i*.13])};
 });
 const finish=()=>{
  for(const {view,number,target} of rolls){view.current=target;draw(view,target);view.svg.dataset.result=number;}
  button.removeAttribute('aria-busy');rolling=false;
  syncLabels();
  const picked=rolls.map(x=>({sides:x.view.kind,value:x.number})),sum=picked.reduce((a,b)=>a+b.value,0);
  if(output){output.hidden=false;output.textContent='Last hand roll: '+sum;}
  const names=picked.map(d=>isHand?'D'+d.sides+' '+d.value:d.value).join(', ');
  result.textContent=(isHand?'Hand roll ':'Roll ')+(++count)+': '+names+'.'+(picked.length>1?' Total '+sum+'.':'');
  onDone?.(picked);
  logRoll(picked,rolledAt);
 };
 clatter(reduced.matches);
 if(reduced.matches){toss?.land();finish();return;}
 const began=performance.now();
 rolling=true;button.setAttribute('aria-busy','true');syncLabels();
 if(output)output.hidden=true;
 const flight=toss?.launch();
 const animate=now=>{
  const elapsed=now-began;
  if(elapsed>=(flight?.duration ?? 675)||reduced.matches){flight?.clear();finish();return;}
  for(const [i,{view,axis,from,target}] of rolls.entries()){
   const t=Math.min(1,Math.max(0,(elapsed-(flight?i*flight.stagger:0))/(flight?.travel ?? 675)));
   const eased=1-(1-t)**3;
   draw(view,mul(Q(axis,4*Math.PI*eased),slerp(from,target,eased)));
  }
  requestAnimationFrame(animate);
 };
 requestAnimationFrame(animate);
}
const tableRoot=document.getElementById('table-dice'),palmRoot=document.getElementById('palm-dice'),palm=document.getElementById('palm'),felt=document.getElementById('felt');
const poolType=document.getElementById('pool-type'),poolAdd=document.getElementById('pool-add'),rollHand=document.getElementById('roll-hand');
const handCount=document.getElementById('hand-count'),palmTip=document.getElementById('palm-tip'),tableTip=document.getElementById('table-tip');
const tableKey='gomerGames.diceRoller.tabletop.v1',limitDice=5;
let pieces=[],serial=0,drag=null;
function model(sides,zone='table'){
 const id=++serial,view=makeView(null,sides),btn=document.createElement('button');
 btn.type='button';btn.className='piece';btn.dataset.dieId=id;btn.dataset.sides=sides;
 view.svg.setAttribute('aria-hidden','true');const badge=document.createElement('span');badge.className='die-badge';badge.textContent='D'+sides;
 btn.append(view.svg,badge);draw(view,view.current);
 const piece={id,sides,zone,view,btn,last:null,skipClick:false};
 btn.addEventListener('pointerdown',e=>startDrag(e,piece));
 btn.addEventListener('pointermove',moveDrag);
 btn.addEventListener('pointerup',e=>finishDrag(e,true));
 btn.addEventListener('pointercancel',e=>finishDrag(e,false));
 btn.addEventListener('lostpointercapture',e=>finishDrag(e,false));
 btn.addEventListener('click',e=>{
  if(piece.skipClick){piece.skipClick=false;e.preventDefault();return;}
  if(piece.zone==='table')makeRoll(btn,[view],null,values=>{piece.last=values[0].value;syncLabels();});
 });
 return piece;
}
function readState(){
 try{
  const own=localStorage.getItem(tableKey);
  if(own!==null){
   const list=JSON.parse(own);
   if(Array.isArray(list))return list.filter(d=>d&&[6,20].includes(d.sides)).slice(0,limitDice);
  }else{
   const old=JSON.parse(localStorage.getItem('gomerGames.diceRoller.hand.v1')||'[]');
   if(Array.isArray(old)&&old.length)return old.filter(d=>d&&[6,20].includes(d.sides)).slice(0,limitDice).map(d=>({sides:d.sides,zone:d.selected===false?'table':'hand'}));
  }
 }catch{/* No storage is also a permissible table. */}
 return [];
}
function remember(){
 try{localStorage.setItem(tableKey,JSON.stringify(pieces.map(({sides,zone})=>({sides,zone}))));}catch{/* The table still works in this tab. */}
}
function syncLabels(){
 const count=pieces.filter(p=>p.zone==='hand').length;
 handCount.textContent=count+' '+(count===1?'die':'dice');
 rollHand.disabled=rolling||count===0;
 poolAdd.disabled=rolling||pieces.length>=limitDice;
 poolType.disabled=rolling;
 resetDice.disabled=rolling||(pieces.length===1&&pieces[0].sides===20&&pieces[0].zone==='table');
 palmTip.hidden=count>0;tableTip.hidden=pieces.every(p=>p.zone==='hand');
 for(const p of pieces){
  p.btn.setAttribute('aria-label',(p.zone==='table'?'Roll D':'D')+p.sides+' die '+p.id+(p.last===null?'':', last roll '+p.last)+(p.zone==='hand'?', in hand':''));
  p.btn.dataset.zone=p.zone;
 }
}
function renderZones(){
 const table=pieces.filter(p=>p.zone==='table'), hand=pieces.filter(p=>p.zone==='hand');
 tableRoot.dataset.pool=pieces.length; palmRoot.dataset.count=hand.length;
 // Reserve every die's slot even while it is in the hand. Other dice don't slide when released.
 for(const [i,p] of pieces.entries()){
  p.btn.style.setProperty('--table-column',String([2,1,3,1,3][i]));
  p.btn.style.setProperty('--table-row',String(i<3?1:2));
 }
 tableRoot.replaceChildren(...table.map(p=>p.btn));
 palmRoot.replaceChildren(...hand.map(p=>p.btn));
 syncLabels();
}
const bounds=(e,node)=>{const b=node.getBoundingClientRect();return e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;};
function startDrag(e,piece){
 if(rolling||drag||e.button!==0||!e.isPrimary)return;
 piece.skipClick=false;
 drag={piece,id:e.pointerId,x:e.clientX,y:e.clientY,ghost:null};
 piece.btn.setPointerCapture(e.pointerId);
}
function moveDrag(e){
 if(!drag||e.pointerId!==drag.id)return;
 if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<8)return;
 if(!drag.ghost){
  const ghost=document.createElement('div');ghost.className='drag-ghost';ghost.setAttribute('aria-hidden','true');
  ghost.style.width=drag.piece.btn.getBoundingClientRect().width+'px';
  ghost.append(drag.piece.view.svg.cloneNode(true));document.body.append(ghost);
  drag.ghost=ghost;drag.piece.btn.classList.add('dragging');
 }
 drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';
 palm.classList.toggle('highlight',bounds(e,palm)&&drag.piece.zone!=='hand');
}
function finishDrag(e,drop){
 if(!drag||e.pointerId!==drag.id)return;
 const {piece,ghost}=drag;drag=null;
 if(piece.btn.hasPointerCapture(e.pointerId))piece.btn.releasePointerCapture(e.pointerId);
 if(!ghost)return;
 ghost.remove();piece.btn.classList.remove('dragging');palm.classList.remove('highlight');
 piece.skipClick=true;
 const zone=drop&&bounds(e,palm)?'hand':drop&&bounds(e,felt)?'table':piece.zone;
 if(zone===piece.zone)return;
 piece.zone=zone;renderZones();remember();
 result.textContent='D'+piece.sides+' '+(zone==='hand'?'moved into your hand.':'returned to the table.');
}
poolAdd.addEventListener('click',()=>{
 if(rolling||pieces.length>=limitDice)return;
 const sides=poolType.value==='6'?6:20;
 pieces.push(model(sides));renderZones();remember();result.textContent='D'+sides+' added to the table.';
});
const resetDice=document.getElementById('reset-table');
resetDice.addEventListener('click',()=>{
 if(rolling)return;
 pieces=[model(20)];total.hidden=true;renderZones();remember();result.textContent='One D20 on the table. Roll log kept.';
});
function handToss(hand){
 const travel=720, stagger=58, animations=[];
 const land=()=>{for(const p of hand)p.zone='table';renderZones();remember();};
 return {land,launch(){
  const starts=hand.map(p=>p.btn.getBoundingClientRect());
  land();
  const top=felt.getBoundingClientRect().top;
  for(const [i,p] of hand.entries()){
   if(typeof p.btn.animate!=='function')continue;
   const from=starts[i],to=p.btn.getBoundingClientRect();
   if(!to.width)continue;
   const x=from.left+from.width/2-to.left-to.width/2, y=from.top+from.height/2-to.top-to.height/2;
   const scale=Math.max(.15,Math.min(1.1,from.width/to.width));
   const lift=Math.min(51+i*3,Math.max(10,to.top-top+25));
   const at=(t,z,k)=>'translate('+x*(1-t)+'px,'+(y*(1-t)-z)+'px) scale('+k+')';
   animations.push(p.btn.animate([
    {offset:0,transform:at(0,0,scale),easing:'cubic-bezier(.26,.04,.52,.81)'},
    {offset:.38,transform:at(.62,lift,1.11),easing:'cubic-bezier(.5,.18,.72,1)'},
    {offset:.73,transform:at(.99,0,.91),easing:'ease-out'},
    {offset:.87,transform:at(1,Math.min(12,lift*.34),1.03),easing:'ease-in'},
    {offset:1,transform:at(1,0,1)}
   ],{duration:travel,delay:i*stagger,fill:'both'}));
  }
  const clear=()=>{removeEventListener('resize',clear);for(const a of animations)a.cancel();};
  addEventListener('resize',clear,{once:true});
  return {travel,stagger,duration:travel+Math.max(0,hand.length-1)*stagger,clear};
 }};
}
rollHand.addEventListener('click',()=>{
 const hand=pieces.filter(p=>p.zone==='hand');
 if(drag||!hand.length)return;
 makeRoll(rollHand,hand.map(p=>p.view),total,values=>{
  hand.forEach((p,i)=>p.last=values[i].value);syncLabels();
 },true,handToss(hand));
});
const saved=readState();
pieces=saved.length?saved.map(p=>model(p.sides,p.zone==='hand'?'hand':'table')):[model(20)];
renderZones();
