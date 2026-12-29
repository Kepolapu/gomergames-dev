(()=>{'use strict';
const TYPES=[4,6,8,10,12,20,100],MAX=12, $=id=>document.getElementById(id),tray=$('tray'), palette=$('palette'),diceEl=$('dice'), status=$('status'),roll=$('roll'),clear=$('clear');
let dice=[],serial=0,drag=null,hold=null,busy=false,rolled=false;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function random(sides){const n=new Uint32Array(1),limit=4294967296-(4294967296%sides);do{crypto.getRandomValues(n)}while(n[0]>=limit);return n[0]%sides+1;}
function shape(sides,value){const el=document.createElement('span');el.className='shape d'+sides;el.setAttribute('aria-hidden','true');DiceArt.paint(el,sides,value);return el;}
function update(){const cols=dice.length<=1?1:dice.length===2?2:dice.length<=6?3:4;diceEl.dataset.count=String(dice.length);diceEl.style.setProperty('--cols',cols);diceEl.dataset.dense=String(dice.length>6);diceEl.replaceChildren();
for(const d of dice){const b=document.createElement('button');b.type='button';b.className='die';b.dataset.id=d.id;b.disabled=busy;b.setAttribute('aria-label','Remove d'+d.sides+(d.value?' showing '+d.value:'') );b.append(shape(d.sides,d.value??'?'));const l=document.createElement('span');l.textContent='d'+d.sides;b.append(l);b.addEventListener('click',()=>remove(d.id));diceEl.append(b);}
$('empty').hidden=dice.length>0;$('count').textContent=dice.length+' '+(dice.length===1?'die':'dice');$('total').textContent=rolled&&dice.length?dice.reduce((s,d)=>s+(d.value??0),0):'–';roll.disabled=busy||!dice.length;clear.disabled=busy||!dice.length;palette.querySelectorAll('button').forEach(b=>b.disabled=busy);$('press-label').textContent=dice.length?'Hold to pop':'Hold to pop';}
function add(sides){if(busy)return;if(dice.length>=MAX){status.textContent='The popper holds up to '+MAX+' dice.';return;}dice.push({id:++serial,sides,value:null});rolled=false;status.textContent='Ready to pop '+dice.length+' '+(dice.length===1?'die':'dice')+'.';update();}
function remove(id){if(busy)return;dice=dice.filter(d=>d.id!==id);rolled=dice.length>0&&dice.every(d=>d.value!==null);status.textContent=dice.length?'Die removed. Hold to pop again.':'Add dice to begin.';update();}
function inTray(x,y){const r=tray.getBoundingClientRect(),dx=x-(r.left+r.width/2),dy=y-(r.top+r.height/2);return dx*dx+dy*dy<=(r.width/2)**2;}
function stopDrag(){if(!drag)return;drag.ghost?.remove();tray.classList.remove('target');drag=null;}
for(const sides of TYPES){const b=document.createElement('button');b.type='button';b.className='source';b.dataset.sides=sides;b.setAttribute('aria-label','Add d'+sides);b.append(shape(sides,sides));const label=document.createElement('span');label.textContent='d'+sides;b.append(label);palette.append(b);
b.addEventListener('pointerdown',e=>{if(busy||drag||hold||!e.isPrimary||e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,ghost:null};});
b.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6){drag.ghost=shape(sides,sides);drag.ghost.classList.add('ghost');document.body.append(drag.ghost);}if(drag.ghost){drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';tray.classList.toggle('target',inTray(e.clientX,e.clientY));}});
b.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;const moved=!!drag.ghost||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6;const accepted=!moved||inTray(e.clientX,e.clientY);stopDrag();if(accepted)add(sides);});
b.addEventListener('pointercancel',stopDrag);b.addEventListener('lostpointercapture',stopDrag);b.addEventListener('click',e=>{if(e.detail===0)add(sides);});}
function pop(){if(busy||!dice.length||drag)return;busy=true;try{if(typeof navigator.vibrate==="function")navigator.vibrate(35);}catch(_){/* Haptics may be disabled or unsupported. */}const values=dice.map(d=>random(d.sides));status.textContent='Popping…';update();tray.classList.add('popping');let ticks=0;
if(!reduced.matches){for(const b of diceEl.children){const el=b.querySelector('.shape');el.style.setProperty('--x',(Math.random()*28-14)+'px');el.style.setProperty('--y',(-8-Math.random()*18)+'px');el.style.setProperty('--rot',(Math.random()*120-60)+'deg');el.classList.add('toss');}}
const finish=()=>{dice.forEach((d,i)=>d.value=values[i]);rolled=true;busy=false;tray.classList.remove('popping');update();status.textContent='Rolled '+dice.map(d=>'d'+d.sides+': '+d.value).join(', ')+'.';};
if(reduced.matches){finish();return;}const timer=setInterval(()=>{for(let i=0;i<dice.length;i++){const el=diceEl.children[i]?.querySelector('.shape');if(el)DiceArt.paint(el,dice[i].sides,random(dice[i].sides));}if(++ticks>=6){clearInterval(timer);finish();}},80);}
function cancelHold(){hold=null;tray.classList.remove('pressed');$('press-label').textContent='Hold to pop';}
/* Suppress native long-press menus on the game surface, not normal page controls. */
tray.addEventListener('contextmenu',e=>e.preventDefault());
tray.addEventListener('selectstart',e=>e.preventDefault());
tray.addEventListener('touchstart',e=>{if(!e.target.closest('.die'))e.preventDefault();},{passive:false});
tray.addEventListener('touchcancel',cancelHold);
tray.addEventListener('pointerdown',e=>{if(e.target.closest('.die')||busy||drag||hold||!e.isPrimary||e.button!==0||!dice.length)return;e.preventDefault();tray.setPointerCapture(e.pointerId);hold={id:e.pointerId,start:performance.now()};tray.classList.add('pressed');$('press-label').textContent='Release to pop';});
tray.addEventListener('pointerup',e=>{if(hold?.id!==e.pointerId)return;const ok=performance.now()-hold.start>=200&&inTray(e.clientX,e.clientY);cancelHold();if(ok)pop();else status.textContent='Hold the popper, then release to toss.';});
tray.addEventListener('pointercancel',cancelHold);tray.addEventListener('lostpointercapture',cancelHold);roll.addEventListener('click',pop);clear.addEventListener('click',()=>{if(busy)return;dice=[];rolled=false;status.textContent='Add dice to begin.';update();});window.addEventListener('blur',()=>{stopDrag();cancelHold();});update();
})();