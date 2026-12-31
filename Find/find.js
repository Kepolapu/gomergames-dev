'use strict';
// Coordinates and ring radii on a single 1536 Ã— 1024 panel.
const $ = s => document.querySelector(s);
const frames = [...document.querySelectorAll('.frame')];
const stage = $('#stage'), dialog = $('dialog');
function read(key) {
  try {return JSON.parse(localStorage.getItem(key))} catch {return null}
}
const storage='gg.find.styles.v1';
const picker=$('#style');
const resume=read(storage);
const oldIndex=read('gg.find.v2')?.active?.spot;
const initial=sets.story.find(r=>r.legacyIndex===oldIndex);
let style=(resume==='print'||resume==='gouache')?resume:'story',rounds=sets[style];
function startIndex(){
  const id=read(storage+'.last.'+style);
  return Math.max(0,rounds.findIndex(r=>r.id===(id??initial?.id)));
}
let active=startIndex();
picker.value=style;
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const key=r=>storage+'.scene.'+r.id;
const records=new Map();
for(const r of Object.values(sets).flat()){
  let ids=read(key(r));
  if(!Array.isArray(ids)){
    const old=Number.isInteger(r.legacyIndex)?read('gg.find.v2.'+r.legacyIndex+'.spot')??(r.legacyIndex===0?read('gg.find.tidal.1')?.spot:null):null;
    ids=Array.isArray(old)?old.filter(i=>Number.isInteger(i)&&r.targetIds[i]).map(i=>r.targetIds[i]):[];
    if(Array.isArray(old))put(key(r),[...new Set(ids)]);
  }
  records.set(r.id,new Set(ids.map(id=>r.targetIds.indexOf(id)).filter(i=>i>=0)));
}
function saveFinds(){
  const r=rounds[active];
  put(key(r),[...progress].map(i=>r.targetIds[i]));
}
picker.onchange=()=>{
  if(!sets[picker.value]?.length){picker.value=style;return}
  style=picker.value;rounds=sets[style];active=startIndex();select();
};

let targets,progress,revision=0;
const roundButton=$('#round');
roundButton.onclick=()=>{
  active=(active+1)%rounds.length;
  select();
};
const points = new Map();
const clamp = (v,a,b)=>Math.max(a, Math.min(b,v));
let z=1, dx=0, dy=0, width=0, hint=-1, timer, pinch;
function camera(scale=1,x=0,y=0) {
  z=clamp(scale,1,5);
  dx=clamp(x,1-z,0);
  dy=clamp(y,1-z,0);
  for(const f of frames)
    f.firstElementChild.style.transform='translate('+dx*100+'%,'+dy*100+'%) scale('+z+')';
  $('#fit').textContent=+z.toFixed(1)+'Ã—';
  $('#in').disabled=z>=5;
  $('#out').disabled=z<=1;
  marks();
}
function zoom(scale,u=.5,v=.5) {
  const k=clamp(scale,1,5)/z;
  camera(scale,u-(u-dx)*k,v-(v-dy)*k);
}
function cancelInput(){
  const pending=[...points];
  points.clear();pinch=null;
  for(const [id,p] of pending)if(p.f.hasPointerCapture(id))p.f.releasePointerCapture(id);
}
window.addEventListener('resize',cancelInput);
window.addEventListener('orientationchange',cancelInput);
window.addEventListener('blur',cancelInput);
function layout(){
  cancelInput();
  const w=stage.clientWidth,h=stage.clientHeight;
  const side=Math.min((w-8)/2,h*1.5), stacked=Math.min(w,(h-8)*.75);
  const row=side>=stacked;
  width=Math.floor(Math.max(side,stacked));
  stage.style.flexDirection=row?'row':'column';
  for(const f of frames){
    f.style.width=width+'px';
    f.style.height=width/1.5+'px';
  }
  marks();
}
function marks(){
  for(const f of frames){
    const scene=f.firstElementChild;
    scene.querySelectorAll('i').forEach(e=>e.remove());
    targets.forEach(([x,y,r],i)=>{
      if(!progress.has(i)&&hint!==i)return;
      const ring=document.createElement('i');
      if(i===hint)ring.className='halo';
      const d=Math.max(21,2*r*width*z/1536)*(hint===i?1.5:1);
      ring.style.cssText='left:'+x/15.36+'%;top:'+y/10.24+'%;width:'+d+'px;height:'+d+'px;transform:translate(-50%,-50%) scale('+1/z+')';
      scene.append(ring);
    });
  }
}
function render(){
  const done=progress, total=targets.length, complete=done.size===total;
  $('output').textContent=done.size+' / '+total;
  $('strong').hidden=!complete;
  $('#zoom').hidden=complete;
  $('#hint').hidden=complete;
  $('#reset').setAttribute('aria-label',complete?'Replay':'Restart this round');
  if(complete)camera(); else marks();
  const current=active+1;
  const next=complete && current<rounds.length;
  roundButton.textContent=next?'Next â€º':current+'/'+rounds.length+(rounds.length>1?' â€º':'');
  roundButton.classList.toggle('next',next);
  roundButton.setAttribute('aria-label','Round '+current+', go to round '+(current%rounds.length+1));
  roundButton.disabled=rounds.length===1;
  put(storage,style);
  put(storage+'.last.'+style,rounds[active].id);
}
const loadStatus=$('#loadStatus'),retry=$('#retry');
let slow;
retry.onclick=()=>select(true);
function select(retrying=false){
  cancelInput();hint=-1;clearTimeout(timer);clearTimeout(slow);
  const round=rounds[active],ticket=++revision;
  targets=round.targets;progress=records.get(round.id);
  stage.setAttribute('aria-label',round.name);
  stage.classList.add('loading');
  loadStatus.hidden=retry.hidden=true;
  camera();render();layout();
  $('#reset').disabled=$('#hint').disabled=true;
  function notice(message){
    if(ticket!==revision)return;
    clearTimeout(slow);
    loadStatus.querySelector('span').textContent=message;
    loadStatus.hidden=retry.hidden=false;
  }
  slow=setTimeout(()=>notice('Still loadingâ€¦'),5000);
  const images=frames.map((frame,i)=>{
    const old=frame.querySelector('img');
    const src=round.prefix+(i?'-B.png':'-A.png');
    if(old.dataset.file===src && valid(old))return old;
    const img=new Image();
    img.draggable=false;
    img.alt=i?'The same scene with five changes':round.alt;
    img.dataset.file=src;
    img.onload=img.onerror=check;
    old.onload=old.onerror=null;
    old.removeAttribute('src');
    old.replaceWith(img);
    img.src=src+(retrying && location.protocol!=='file:'?'?retry='+Date.now():'');
    return img;
  });
  function valid(img){
    return img.complete && img.naturalWidth===1536 && img.naturalHeight===1024;
  }
  function check(){
    if(ticket!==revision)return;
    if(images.some(img=>img.complete&&!valid(img)))return notice('Image unavailable');
    if(!images.every(valid))return;
    clearTimeout(slow);
    stage.classList.remove('loading');
    loadStatus.hidden=retry.hidden=true;
    $('#reset').disabled=$('#hint').disabled=false;
  }
  check();
}
// Prefer a real shape edge over a neighboring target's touch tolerance.
// Only allow subpixel rounding slack beyond the supplemental scanlines.
function edgeHit(x,y,px){
  let best=-1, distance=Math.min(5,1.45/px)+0.71;
  for(const [i,row,left,right] of edgeSpans[rounds[active].prefix]||[]){
    const d=Math.hypot(x-clamp(x,left,right),y-row);
    if(d<distance){distance=d;best=i}
  }
  return best;
}
function tap(f,e){
  const b=f.getBoundingClientRect();
  const u=(e.clientX-b.left)/b.width,v=(e.clientY-b.top)/b.height;
  if(u<0||u>=1||v<0||v>=1)return;
  const x=(u-dx)*1536/z,y=(v-dy)*1024/z;
  const px=b.width*z/1536;
  // Bound enlarged tap areas by half the nearest center distance.
  const all=targets;
  const edge=edgeHit(x,y,px);
  const hit=edge>=0?edge:all.findIndex(([cx,cy,r],i)=>{
    const limit=Math.min(...all.map(([a,b],j)=>i===j?Infinity:Math.hypot(a-cx,b-cy)/2));
    const radius=Math.min(limit,Math.max(19/px,r+5/px));
    return Math.hypot(x-cx,y-cy)<radius;
  });
  if(hit>=0){
    if(progress.has(hit))return;
    progress.add(hit);saveFinds(); hint=-1;render();
  }else{
    const m=document.createElement('i');m.className='miss';
    m.style.left=u*100+'%';m.style.top=v*100+'%';f.append(m);
    setTimeout(()=>m.remove(),310);
  }
}
function pair(){
  const [a,b]=points.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
for(const f of frames){
  f.onpointerdown=e=>{
    if(stage.classList.contains("loading")||e.button!==0||progress.size===targets.length)return;
    f.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,f,box:f.getBoundingClientRect(),z,dx,dy});
    if(points.size>1)for(const p of points.values())p.moved=true;
    if(points.size===2)pinch=pair();
  };
  f.onpointermove=e=>{
    const p=points.get(e.pointerId);
    if(!p)return;
    if(!p.moved&&Math.hypot(e.clientX-p.x0,e.clientY-p.y0)<6)return;
    p.moved=true;
    const x=p.x,y=p.y;
    p.x=e.clientX;p.y=e.clientY;
    const b=f.getBoundingClientRect();
    if(points.size===1)camera(z,dx+(p.x-x)/b.width,dy+(p.y-y)/b.height);
    else if(points.size===2){
      const next=pair();
      if([...points.values()].every(q=>q.f===f)){
        const k=clamp(z*next.d/pinch.d,1,5)/z;
        camera(z*k,(next.x-b.left-k*(pinch.x-b.left))/b.width+dx*k,(next.y-b.top-k*(pinch.y-b.top))/b.height+dy*k);
      }
      pinch=next;
    }
  };
  f.onpointerup=e=>{
    const p=points.get(e.pointerId);points.delete(e.pointerId);
    if(!p || p.f!==f || stage.classList.contains('loading'))return;
    const b=f.getBoundingClientRect();
    if(['x','y','width','height'].some(k=>b[k]!==p.box[k]) || z!==p.z || dx!==p.dx || dy!==p.dy)return;
    if(!p.moved&&Math.hypot(p.x0-e.clientX,p.y0-e.clientY)<6)tap(f,e);
  };
  f.onpointercancel=f.onlostpointercapture=e=>points.delete(e.pointerId);
  f.onwheel=e=>{
    e.preventDefault();
    if(progress.size===targets.length)return;
    const b=f.getBoundingClientRect();
    zoom(z*Math.exp(-e.deltaY*.002),(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height);
  };
}
$('#in').onclick=()=>zoom(z*1.6);
$('#out').onclick=()=>zoom(z/1.6);
$('#fit').onclick=()=>camera();
$('#hint').onclick=()=>{
  clearTimeout(timer);
  hint=targets.findIndex((_,i)=>!progress.has(i));
  camera();timer=setTimeout(()=>{hint=-1;marks()},3200);
};
function restart(){progress.clear();saveFinds();select()}
$('#reset').onclick=()=>{
  if(progress.size===targets.length||!progress.size)restart();
  else {dialog.returnValue='';dialog.showModal()};
};
dialog.onclose=()=>{if(dialog.returnValue==='yes')restart()};
stage.onkeydown=e=>{
  if(progress.size===targets.length)return;
  const delta={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[e.key];
  if(delta){e.preventDefault();camera(z,dx+delta[0],dy+delta[1])}
  if(e.key==='+')zoom(z*1.6);
  if(e.key==='-')zoom(z/1.6);
};
new ResizeObserver(layout).observe(stage);
select();
