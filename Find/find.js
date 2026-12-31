'use strict';
// Coordinates and ring radii on a single 1536 × 1024 panel.
const tidal = {
  spot: [[444,245,56],[1411,361,119],[710,451,54],[433,803,51],[846,866,145]],
  hunt: [[269,106,62,"Net float"],[1414,99,80,"Cactus"],[343,300,41,"Cap badge"],[1114,298,39,"Red-roof cottage"],[1163,526,101,"Lantern"],[706,692,83,"Quill"],[136,893,107,"Crab"],[1391,837,97,"Starfish"]]
};
const $ = s => document.querySelector(s);
const frames = [...document.querySelectorAll('.frame')];
const stage = $('#stage'), list = $('ul'), dialog = $('dialog');
const picnic = {
  spot: [[265,258,31],[703,166,49],[695,663,56],[1164,693,89],[843,795,112]],
  hunt: [[460,192,61,"Butterfly"],[527,314,55,"Windmill"],[479,600,56,"Mouse"],[710,509,84,"Sunflower"],[149,832,96,"Snail"],[338,750,115,"Boot"],[578,824,94,"Watermelon"],[1375,826,121,"Beach ball"]]
};
const rounds = [
  {name:'Tidal Post Office',prefix:'Tidal',alt:'Otter at a seaside post office',targets:tidal},
  {name:'Orchard Picnic',prefix:'Orchard',alt:'Squirrel playing music at an autumn picnic',targets:picnic},
  {
    "name": "Snowfall Bakery",
    "prefix": "Bakery",
    "alt": "A rabbit selling pastries in a snowy mountain village",
    "targets": {
      "spot": [
        [
          175,
          205,
          99
        ],
        [
          1438,
          88,
          77
        ],
        [
          981,
          396,
          47
        ],
        [
          1147,
          655,
          64
        ],
        [
          630,
          895,
          66
        ]
      ],
      "hunt": [
        [
          582,
          263,
          81,
          "Bell"
        ],
        [
          1301,
          294,
          49,
          "Cable car"
        ],
        [
          739,
          389,
          83,
          "Lantern"
        ],
        [
          564,
          536,
          62,
          "Jam jar"
        ],
        [
          1432,
          589,
          84,
          "Bird"
        ],
        [
          155,
          894,
          111,
          "Gingerbread"
        ],
        [
          1093,
          905,
          104,
          "Gift"
        ],
        [
          1343,
          905,
          127,
          "Pretzel"
        ]
      ]
    }
  },
  {
    "name": "River Safari",
    "prefix": "River",
    "alt": "A panda exploring a jungle river by canoe",
    "targets": {
      "spot": [
        [
          221,
          404,
          178
        ],
        [
          468,
          234,
          67
        ],
        [
          1233,
          489,
          79
        ],
        [
          859,
          694,
          58
        ],
        [
          955,
          885,
          72
        ]
      ],
      "hunt": [
        [
          235,
          140,
          131,
          "Toucan"
        ],
        [
          1121,
          159,
          122,
          "Monkey"
        ],
        [
          1438,
          112,
          98,
          "Bananas"
        ],
        [
          1300,
          324,
          87,
          "Dragonfly"
        ],
        [
          862,
          409,
          86,
          "Binoculars"
        ],
        [
          1405,
          463,
          60,
          "Frog"
        ],
        [
          217,
          812,
          137,
          "Turtle"
        ],
        [
          612,
          843,
          93,
          "Fish"
        ]
      ]
    }
  }
];
function read(key) {
  try {return JSON.parse(localStorage.getItem(key))} catch {return null}
}
const storage='gg.find.v2';
const legacy=read('gg.find.tidal.1');
const saved=read(storage);
let mode=(saved?.mode ?? legacy?.mode)==='hunt'?'hunt':'spot';
const active={spot:0,hunt:0};
const records=rounds.map((round,index)=>{
  const record={};
  for(const key of ['spot','hunt']){
    // Fall back to the original save only if this slot has never been saved.
    const ids=read(storage+'.'+index+'.'+key) ?? (index===0?legacy?.[key]:[]);
    record[key]=new Set(Array.isArray(ids)?ids.filter(i=>Number.isInteger(i)&&round.targets[key][i]):[]);
  }
  return record;
});
for(const key of Object.keys(active)){
  const index=saved?.active?.[key];
  if(Number.isInteger(index) && rounds[index])active[key]=index;
  $('#'+key).onclick=()=>select(key);
}
let targets,progress,revision=0;
const roundButton=$('#round');
roundButton.onclick=()=>{
  active[mode]=(active[mode]+1)%rounds.length;
  select(mode);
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
  $('#fit').textContent=+z.toFixed(1)+'×';
  $('#in').disabled=z>=5;
  $('#out').disabled=z<=1;
  marks();
}
function zoom(scale,u=.5,v=.5) {
  const k=clamp(scale,1,5)/z;
  camera(scale,u-(u-dx)*k,v-(v-dy)*k);
}
function layout(){
  const w=stage.clientWidth,h=stage.clientHeight;
  const side=Math.min((w-8)/2,h*1.5), stacked=Math.min(w,(h-8)*.75);
  const row=side>=stacked;
  width=Math.floor(mode==='hunt'?Math.min(w,h*1.5):Math.max(side,stacked));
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
    targets[mode].forEach(([x,y,r],i)=>{
      if(!progress[mode].has(i)&&hint!==i)return;
      const ring=document.createElement('i');
      if(i===hint)ring.className='halo';
      const d=Math.max(21,2*r*width*z/1536)*(hint===i?1.5:1);
      ring.style.cssText='left:'+x/15.36+'%;top:'+y/10.24+'%;width:'+d+'px;height:'+d+'px;transform:translate(-50%,-50%) scale('+1/z+')';
      scene.append(ring);
    });
  }
}
function render(){
  const done=progress[mode], total=targets[mode].length, complete=done.size===total;
  $('output').textContent=done.size+' / '+total;
  $('strong').hidden=!complete;
  $('#zoom').hidden=complete;
  $('#hint').hidden=complete;
  $('#reset').setAttribute('aria-label',complete?'Replay':'Restart this mode');
  list.replaceChildren();
  if(mode==='hunt')targets.hunt.forEach((t,i)=>{
    const li=document.createElement('li');
    li.textContent=t[3];
    if(done.has(i)){li.className='found';li.setAttribute('aria-label',t[3]+' found')}
    list.append(li);
  });
  if(complete)camera(); else marks();
  const current=active[mode]+1;
  const next=complete && current<rounds.length;
  roundButton.textContent=next?'Next ›':current+'/'+rounds.length+' ›';
  roundButton.classList.toggle('next',next);
  roundButton.setAttribute('aria-label','Round '+current+', go to round '+(current%rounds.length+1));
  try{
    localStorage.setItem(storage+'.'+active[mode]+'.'+mode,JSON.stringify([...done]));
    localStorage.setItem(storage,JSON.stringify({mode,active}));
  }catch{}
}
function select(key){
  points.clear();hint=-1;mode=key;clearTimeout(timer);
  const index=active[mode],round=rounds[index],ticket=++revision;
  targets=round.targets;progress=records[index];
  stage.setAttribute('aria-label',round.name);
  stage.classList.add('loading');
  const images=frames.map((frame,i)=>{
    const img=frame.querySelector('img');
    const src=round.prefix+(i?'-B.png':'-A.png');
    if(img.getAttribute('src')!==src)img.src=src;
    if(!i)img.alt=round.alt;
    return img;
  });
  function ready(){
    if(ticket===revision && images.every(img=>img.complete && img.naturalWidth===1536))
      stage.classList.remove('loading');
  }
  images.forEach(img=>{img.onload=ready});
  ready();
  for(const k of Object.keys(targets))$('#'+k).setAttribute('aria-pressed',String(k===key));
  frames[1].hidden=mode==='hunt';
  list.hidden=mode==='spot';
  camera();render();layout();
}
function tap(f,e){
  const b=f.getBoundingClientRect();
  const u=(e.clientX-b.left)/b.width,v=(e.clientY-b.top)/b.height;
  if(u<0||u>=1||v<0||v>=1)return;
  const x=(u-dx)*1536/z,y=(v-dy)*1024/z;
  const px=b.width*z/1536;
  // Bound enlarged tap areas by half the nearest center distance.
  const all=targets[mode];
  const hit=all.findIndex(([cx,cy,r],i)=>{
    const limit=Math.min(...all.map(([a,b],j)=>i===j?Infinity:Math.hypot(a-cx,b-cy)/2));
    const radius=Math.min(limit,Math.max(19/px,r+5/px));
    return Math.hypot(x-cx,y-cy)<radius;
  });
  if(hit>=0){
    if(progress[mode].has(hit))return;
    progress[mode].add(hit); hint=-1;render();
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
    if(stage.classList.contains("loading")||e.button!==0||progress[mode].size===targets[mode].length)return;
    f.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,f});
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
    if(p&&!p.moved&&Math.hypot(p.x0-e.clientX,p.y0-e.clientY)<6)tap(f,e);
  };
  f.onpointercancel=f.onlostpointercapture=e=>points.delete(e.pointerId);
  f.onwheel=e=>{
    e.preventDefault();
    if(progress[mode].size===targets[mode].length)return;
    const b=f.getBoundingClientRect();
    zoom(z*Math.exp(-e.deltaY*.002),(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height);
  };
}
$('#in').onclick=()=>zoom(z*1.6);
$('#out').onclick=()=>zoom(z/1.6);
$('#fit').onclick=()=>camera();
$('#hint').onclick=()=>{
  clearTimeout(timer);
  hint=targets[mode].findIndex((_,i)=>!progress[mode].has(i));
  camera();timer=setTimeout(()=>{hint=-1;marks()},3200);
};
function restart(){progress[mode].clear();select(mode)}
$('#reset').onclick=()=>{
  if(progress[mode].size===targets[mode].length||!progress[mode].size)restart();
  else {dialog.returnValue='';dialog.showModal()};
};
dialog.onclose=()=>{if(dialog.returnValue==='yes')restart()};
stage.onkeydown=e=>{
  if(progress[mode].size===targets[mode].length)return;
  const delta={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[e.key];
  if(delta){e.preventDefault();camera(z,dx+delta[0],dy+delta[1])}
  if(e.key==='+')zoom(z*1.6);
  if(e.key==='-')zoom(z/1.6);
};
new ResizeObserver(layout).observe(stage);
select(mode);
