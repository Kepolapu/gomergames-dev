'use strict';
const die=document.getElementById('die'), stage=document.getElementById('dice-stage'), result=document.getElementById('result'), total=document.getElementById('total');
const picker=document.getElementById('die-kind'), quantity=document.getElementById('die-count');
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
let sides=20;
const facesFor=kind=>kind===6?cube:faces;
function makeView(i,kind=sides){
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
  polygon.setAttribute('fill','hsl('+(210-f.number%5)+', 57%, '+brightness.toFixed(1)+'%)');
  const right=rotate(q,f.right),up=rotate(q,f.up),[cx,cy]=at(center,kind);
  label.setAttribute('transform','matrix('+[right[0],-right[1],-up[0],up[1],cx,cy].map(x=>x.toFixed(4)).join(' ')+')');
  label.setAttribute('opacity',n[2]>.25?'1':'0');
 }
 svg.replaceChildren(...surfaces.map(x=>shapes.get(x.f.number).group));
}
const rand=new Uint32Array(1);
let count=0,rolling=false,views=[],audio=null;
function setup(announce=false){
 if(rolling)return;
 sides=picker.value==='6'?6:20;
 const number=Math.max(1,Math.min(5,Number(quantity.value)||1));
 const word=sides===6?'six':'twenty';
 die.dataset.quantity=number;
 die.setAttribute('aria-label',number===1?'Roll the '+word+'-sided die':'Roll '+number+' '+word+'-sided dice');
 views=Array.from({length:number},(_,i)=>makeView(i));
 stage.replaceChildren(...views.map(view=>view.svg));
 for(const view of views)draw(view,view.current);
 total.hidden=true; total.textContent='';
 if(announce)result.textContent=(number===1?'One '+word+'-sided die':number+' '+word+'-sided dice')+' selected. Ready to roll.';
}
picker.addEventListener('change',()=>setup(true)); quantity.addEventListener('change',()=>setup(true));
setup();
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
function makeRoll(button,targets,output,onDone=null,isHand=false){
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
  button.removeAttribute('aria-busy');picker.disabled=quantity.disabled=false;rolling=false;
  syncHandControls();
  const picked=rolls.map(x=>({sides:x.view.kind,value:x.number})),sum=picked.reduce((a,b)=>a+b.value,0);
  output.hidden=!isHand&&picked.length===1;output.textContent=(isHand?'Hand total ':'Total ')+sum;
  const names=picked.map(d=>isHand?'D'+d.sides+' '+d.value:d.value).join(', ');
  result.textContent=(isHand?'Hand roll ':'Roll ')+(++count)+': '+names+'.'+(picked.length>1?' Total '+sum+'.':'');
  onDone?.(picked);
  logRoll(picked,rolledAt);
 };
 clatter(reduced.matches);
 if(reduced.matches){finish();return;}
 const began=performance.now();
 rolling=true;picker.disabled=quantity.disabled=true;button.setAttribute('aria-busy','true');syncHandControls();
 output.hidden=true;
 const animate=now=>{
  const t=Math.min(1,Math.max(0,(now-began)/675));
  if(t===1||reduced.matches){finish();return;}
  const eased=1-(1-t)**3;
  for(const {view,axis,from,target} of rolls)draw(view,mul(Q(axis,4*Math.PI*eased),slerp(from,target,eased)));
  requestAnimationFrame(animate);
 };
 requestAnimationFrame(animate);
}
die.addEventListener('click',()=>makeRoll(die,views,total));
const handList=document.getElementById('hand-dice'),handSummary=document.getElementById('hand-summary'),handTotal=document.getElementById('hand-total');
const handType=document.getElementById('hand-type'),addHand=document.getElementById('add-hand'),rollHand=document.getElementById('roll-hand');
const handKey='gomerGames.diceRoller.hand.v1',maxHand=5;
let hand=[], handId=0;
try{
 const saved=JSON.parse(localStorage.getItem(handKey)||'[]');
 if(Array.isArray(saved)){
  hand=saved.filter(d=>d&&[6,20].includes(d.sides)).slice(0,maxHand).map(d=>({id:++handId,sides:d.sides,selected:d.selected!==false}));
 }
}catch{/* Device storage is optional. */}
function saveHand(){
 try{localStorage.setItem(handKey,JSON.stringify(hand.map(({sides,selected})=>({sides,selected}))));}catch{/* Keep the current hand on screen. */}
}
function syncHandControls(){
 const picked=hand.filter(d=>d.selected).length;
 handSummary.textContent=hand.length?picked+' of '+hand.length+' selected':'No dice added';
 addHand.disabled=rolling||hand.length>=maxHand;
 handType.disabled=rolling;
 rollHand.disabled=rolling||picked===0;
 for(const control of handList.querySelectorAll('input,button'))control.disabled=rolling;
}
function renderHand(){
 const list=hand.map(item=>{
  item.view??=makeView(null,item.sides);
  draw(item.view,item.view.current);
  item.view.svg.setAttribute('aria-hidden','true');
  const li=document.createElement('li'), controls=document.createElement('div'), label=document.createElement('label');
  li.className='hand-die';li.dataset.id=item.id;li.dataset.selected=item.selected;
  controls.className='hand-die-actions';
  const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=item.selected;
  const name='D'+item.sides+' die '+item.id;
  checkbox.setAttribute('aria-label','Include '+name);
  label.append(checkbox,'D'+item.sides);
  checkbox.addEventListener('change',()=>{
   item.selected=checkbox.checked;li.dataset.selected=item.selected;
   syncHandControls();saveHand();
  });
  const remove=document.createElement('button');remove.type='button';remove.className='remove-die';
  remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+name);
  remove.addEventListener('click',()=>{
   if(rolling)return;
   hand=hand.filter(d=>d!==item);
   renderHand();saveHand();addHand.focus();result.textContent=name+' removed.';
  });
  item.readout=document.createElement('p');item.readout.className='hand-value';
  item.readout.textContent=item.last===undefined?'Not rolled':name+': '+item.last;
  controls.append(label,remove);li.append(controls,item.view.svg,item.readout);
  return li;
 });
 handList.replaceChildren(...list);
 syncHandControls();
}
addHand.addEventListener('click',()=>{
 if(rolling||hand.length>=maxHand)return;
 const kind=handType.value==='6'?6:20;
 const item={id:++handId,sides:kind,selected:true};
 hand.push(item);renderHand();saveHand();
 if(addHand.disabled)rollHand.focus();
 result.textContent='D'+kind+' added to hand. '+handSummary.textContent+'.';
});
rollHand.addEventListener('click',()=>{
 const selected=hand.filter(d=>d.selected);
 makeRoll(rollHand,selected.map(d=>d.view),handTotal,rolls=>{
  for(let i=0;i<selected.length;i++){
   selected[i].last=rolls[i].value;
   selected[i].readout.textContent='D'+selected[i].sides+' die '+selected[i].id+': '+selected[i].last;
  }
 },true);
});
renderHand();
