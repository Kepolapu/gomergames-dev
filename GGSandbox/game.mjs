import {sandboxAccount} from './account.mjs?v=4';
const el=id=>document.getElementById(id),set=(id,s)=>{const e=el(id);if(e.textContent!==s)e.textContent=s};
const say=s=>set('status',s),note=s=>set('match-status',s),court=el('board'),ctx=court.getContext('2d');
const api=location.origin==='https://dev.gomergames.com'?'https://gg-sandbox-dev.gg-sandbox-cloudflare.workers.dev/api/rooms':'./api/rooms';
const key='gg-sandbox-pool-room',codeRx=/^[a-hj-np-z2-9]{4}$/;
const palettes={
 classic:['#429470','#084a38','#713925','#2e1711','#daa567','#bde0c3'],
 blue:['#468cc9','#133f6f','#3b4960','#121a27','#94c8f3','#aee9ff'],
 neon:['#9a57c9','#43226e','#7e3b8c','#311744','#fb93d5','#ffd174']
};
let guest=crypto.randomUUID(),theme='classic';
try{guest=localStorage.getItem('gg-sandbox-guest-id')||guest;localStorage.setItem('gg-sandbox-guest-id',guest);
 const t=localStorage.getItem('gg-pool-style');if(Object.hasOwn(palettes,t))theme=t;
}catch{}
let room='',connecting=false,me='',roster=[],match=null,socket=null,retry=0,delay=500;
let drag=null,aim=null,cursor=null,frame=0,geometry=null,visual=new Map(),lastRev=-1;
const account=sandboxAccount(el,()=>{closeFeed();openFeed()});
const seat=()=>me&&match?match.seat.indexOf(me):-1;
const myTurn=()=>match?.phase==='aim'&&seat()===match.turn;
const cue=()=>match?.balls.find(b=>b[0]===0);
const powerOf=m=>Math.min(1,Math.max(0,(m-16)/320));
const P=[[0,0],[500,0],[1000,0],[0,500],[500,500],[1000,500]];
const colors=['#fef9de','#e9b41b','#1c61b8','#d53536','#8147aa','#e97c2e','#197447','#8c3542','#21232d'];
function choose(t){
 theme=t;document.body.dataset.theme=t;
 document.querySelector('input[name=theme][value='+t+']').checked=true;
 try{localStorage.setItem('gg-pool-style',t)}catch{}queue();
}
choose(theme);
for(const e of document.querySelectorAll('input[name=theme]'))e.onchange=()=>choose(e.value);
for(const id of ['settings','table-settings'])el(id).onclick=()=>{abortAim();el('preferences').showModal()};
function render(){
 el('online').hidden=!room;
 set('online-count','('+roster.length+')');
 el('players').replaceChildren(...roster.map(p=>{
  const li=document.createElement('li');li.textContent=p.name+(p.id===me?' (you)':'');return li;
 }));
 labels();
}
function roomMenu(open){el('room').classList.toggle('room-menu',open);el('table-menu').setAttribute('aria-expanded',String(open));}
el('table-menu').onclick=()=>roomMenu(!el('room').classList.contains('room-menu'));
function tableOnly(active){document.body.classList.toggle('table-only',active);el('table-menu').hidden=!active;if(!active)roomMenu(false);}
function labels(){
 tableOnly(!!match&&!match.practice&&match.phase!=='finished');
 if(!match){for(let i=0;i<2;i++){set('name'+i,'Player '+(i+1));set('group'+i,'');el('p'+i).classList.remove('turn');}el('rematch').hidden=true;return;}
 const s=seat(),n=match.seat.map((id,i)=>roster.find(p=>p.id===id)?.name??'Player '+(i+1));
 set('mode-label',match.mode==='pool9'?'9-ball':'8-ball');
 for(let i=0;i<2;i++){
  set('name'+i,n[i]+(s===i?' (you)':''));
  const group=match.groups[i],left=match.balls.filter(([n])=>n>0&&n!==8&&(group==='solids'?n<8:n>8)).length;
  set('group'+i,match.mode==='pool9'?'':group?group+' · '+left+' left':'Open table');
  el('p'+i).classList.toggle('turn',match.phase!=='waiting'&&match.phase!=='finished'&&match.turn===i);
 }
 el('rematch').hidden=!(match.phase==='finished'&&s>=0);
 const who=s===match.turn?'Your turn':n[match.turn]+'’s turn';
 note(match.practice?(match.phase==='rolling'?'Practice shot in play. Waiting for your opponent.':'Practice · Take a shot while you wait.'):
 match.phase==='waiting'?'Waiting for both players.':
 match.phase==='finished'?(match.winner===s?'You won!':n[match.winner]+' wins.')+' '+match.note:
 match.phase==='rolling'?'Shot in play.':
 who+' · '+(match.hand&&cue()?(myTurn()?'Cue ball placed. Pull back to shoot.':'Cue ball placed.'):match.hand?(match.note.startsWith('Scratch')?'Scratch. ':'Foul. ')+(myTurn()?'Tap the table to place the cue ball.':'Ball in hand.'):
 myTurn()?(match.note==='Fresh rack.'?'Fresh rack. ':'')+'Pull back to aim and shoot.':match.note||'Lining up a shot.'));
}
function queue(){if(!frame)frame=requestAnimationFrame(paint)}
new ResizeObserver(onViewportChange).observe(court);
function paint(){
 frame=0;
 const width=court.clientWidth,height=court.clientHeight;if(!width||!height)return;
 const dpr=Math.min(2.5,devicePixelRatio||1);
 if(court.width!==Math.round(width*dpr)||court.height!==Math.round(height*dpr)){court.width=Math.round(width*dpr);court.height=Math.round(height*dpr);}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 const portrait=matchMedia('(orientation: portrait)').matches,scale=Math.min(width/(portrait?576:1076),height/(portrait?1076:576));
 geometry={portrait,scale,x:width/2,y:height/2};
 ctx.translate(width/2,height/2);ctx.scale(scale,scale);if(portrait)ctx.rotate(Math.PI/2);ctx.translate(-500,-250);
 const R=match?.radius??15, pocket=R+13;
 const [felt,dark,rail,edge,trim,guide]=palettes[theme];
 const grad=(x,y,xx,yy,a,b)=>{const g=ctx.createLinearGradient(x,y,xx,yy);g.addColorStop(0,a);g.addColorStop(1,b);return g};
 const rr=(x,y,w,h,r,f,s,line=1)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(f){ctx.fillStyle=f;ctx.fill()}if(s){ctx.strokeStyle=s;ctx.lineWidth=line;ctx.stroke()}};
 const circle=(x,y,r,f)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=f;ctx.fill()};
 rr(-35,-35,1070,570,33,edge);
 rr(-33,-33,1066,566,31,grad(0,-30,0,530,rail,edge),trim,2);
 rr(-24,-24,1048,548,22,null,myTurn()?guide+'fb':trim+'70',myTurn()?3:2);
 for(let yy of [-25,525])for(let x of [125,250,375,625,750,875]){
  ctx.save();ctx.translate(x,yy);ctx.rotate(Math.PI/4);ctx.fillStyle=trim;ctx.fillRect(-2.5,-2.5,5,5);ctx.restore();
 }
 for(let x of [-25,1025])for(let y of [125,250,375]){ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle=trim;ctx.fillRect(-2.5,-2.5,5,5);ctx.restore();}
 rr(-12,-12,1024,524,19,dark,edge,3);
 const cloth=ctx.createRadialGradient(430,180,40,500,250,590);cloth.addColorStop(0,felt);cloth.addColorStop(1,dark);
 rr(0,0,1000,500,8,cloth,trim+'72',2);
 ctx.save();ctx.globalAlpha=.095;ctx.strokeStyle='#102020';ctx.lineWidth=.55;ctx.beginPath();
 for(let y=4;y<500;y+=4){ctx.moveTo(0,y);ctx.lineTo(1000,y)}ctx.stroke();ctx.restore();
 ctx.strokeStyle=guide+'24';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(250,45);ctx.lineTo(250,455);ctx.stroke();
 circle(250,250,2,guide+'88');circle(690,250,2,guide+'88');
 for(const [x,y] of P){
  const px=x+(x===0?-3:x===1000?3:0),py=y+(y===0?-4:4);
  const g=ctx.createRadialGradient(px,py,7,px,py,pocket);g.addColorStop(0,'#020508');g.addColorStop(1,'#141a21');
  circle(px,py,pocket,trim+'b3');circle(px,py,pocket-2.5,g);
 }
 if(!match)return;
 const fresh=match.revision!==lastRev&&match.phase!=='rolling';lastRev=match.revision;
 let more=false;
 const balls=match.balls.map(([n,x,y])=>{
  const b=visual.get(n);
  if(!b||fresh||Math.hypot(x-b[0],y-b[1])>65){visual.set(n,[x,y]);return [n,x,y];}
  const tween=(a,b)=>Math.abs(a-b)<.22?b:a+(b-a)*.48;
  b[0]=tween(b[0],x);b[1]=tween(b[1],y);
  more ||= b[0]!==x||b[1]!==y;return [n,b[0],b[1]];
 });
 const b=cue();
 if(myTurn()&&b&&aim){
  const angle=aim.angle,dx=Math.cos(angle),dy=Math.sin(angle), power=aim.power;
  let len=Infinity,hit=false;
  for(const [n,x,y] of balls){if(!n)continue;
   const ox=x-b[1],oy=y-b[2],along=ox*dx+oy*dy,perp=ox*dy-oy*dx;
   if(along<=0||Math.abs(perp)>=2*R)continue;
   const touch=along-Math.sqrt((2*R)**2-perp**2);
   if(touch>=0&&touch<len){len=touch;hit=true;}
  }
  const wall=Math.min(dx>0?(1000-R-b[1])/dx:dx<0?(R-b[1])/dx:Infinity,dy>0?(500-R-b[2])/dy:dy<0?(R-b[2])/dy:Infinity);
  if(wall<len){len=Math.max(0,wall);hit=false;}
  ctx.save();ctx.translate(b[1],b[2]);ctx.rotate(angle);
  ctx.lineWidth=2;ctx.setLineDash([5,6]);ctx.strokeStyle=guide;ctx.beginPath();ctx.moveTo(R+1,0);ctx.lineTo(Math.max(R+1,Math.min(150,len)),0);ctx.stroke();ctx.setLineDash([]);
  if(hit){ctx.beginPath();ctx.arc(len,0,R-1,0,Math.PI*2);ctx.stroke();}
  const back=R+8+power*44;rr(-back-160,-4.5,160,9,4,grad(-back-160,0,-back,0,edge,'#f6d39d'),trim,1);
  rr(-back-5,-3.2,6,6.4,2,guide);ctx.restore();
 }
 for(const [n,x,y] of balls)ball(n,x,y);
 if(cursor&&myTurn()&&match.hand){const [x,y]=cursor;ctx.globalAlpha=.55;ball(0,x,y);ctx.globalAlpha=1;}
 if(myTurn()&&match.hand&&!b&&!cursor){
  ctx.save();ctx.translate(500,250);if(portrait)ctx.rotate(-Math.PI/2);
  rr(-129,-24,258,48,13,'#102019f3',guide+'90',1);
  ctx.fillStyle='#ffffff';ctx.font='700 20px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('Tap to place cue ball',0,0);ctx.restore();
 }
 if(more)queue();
 function ball(n,x,y){
  ctx.save();ctx.translate(x,y);if(portrait)ctx.rotate(-Math.PI/2);ctx.scale(R/12,R/12);
  circle(2,3,12.7,'#00120c70');
  const tone=colors[(n-1)%8+1]||colors[0];
  circle(0,0,12,n>=9?'#f4eed6':tone);
  if(n>=9){ctx.save();ctx.beginPath();ctx.arc(0,0,12,0,7);ctx.clip();ctx.fillStyle=tone;ctx.fillRect(-12,-5,24,10);ctx.restore();}
  const sheen=ctx.createRadialGradient(-5,-7,.3,1,2,16);sheen.addColorStop(0,'#ffffff95');sheen.addColorStop(.45,'#ffffff05');sheen.addColorStop(1,'#0000009e');
  circle(0,0,12,sheen);
  if(n){circle(1,0,6.6,'#fffae8');ctx.fillStyle='#202022';ctx.font='800 8.8px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(n,1,.5);}
  ctx.restore();
 }
}
function viewport(){
 const v=window.visualViewport;
 return [v?.scale??1,v?.offsetLeft??0,v?.offsetTop??0];
}
function unchanged(){
 if(!drag)return true;
 const r=court.getBoundingClientRect(),s=drag.bounds;
 return Math.max(Math.abs(r.left-s.left),Math.abs(r.top-s.top),Math.abs(r.width-s.width),Math.abs(r.height-s.height))<1
  &&viewport().every((n,i)=>Math.abs(n-drag.viewport[i])<.02)
  &&drag.transform.portrait===matchMedia('(orientation: portrait)').matches;
}
function onViewportChange(){
 if(!unchanged())abortAim();
 queue();
}
function coords(e,r=drag?.bounds??court.getBoundingClientRect(),g=drag?.transform??geometry){
 if(!g)return null;
 const dx=(e.clientX-r.left-g.x)/g.scale,dy=(e.clientY-r.top-g.y)/g.scale;
 return g.portrait?[500+dy,250-dx]:[500+dx,250+dy];
}
function setAim(a,p){aim={angle:a,power:p};el('power').firstElementChild.style.width=(p*100)+'%';el('cancel').hidden=false;queue();}
function abortAim(){drag=null;aim=null;el('power').firstElementChild.style.width='0%';el('cancel').hidden=true;queue();}
function send(m){if(socket?.readyState===WebSocket.OPEN&&me&&match&&socket.bufferedAmount<4096)socket.send(JSON.stringify({...m,rev:match.revision,practice:!!match.practice}));}
function release(){if(aim&&myTurn()&&aim.power>=.035)send({type:'shot',dx:Math.cos(aim.angle),dy:Math.sin(aim.angle),power:aim.power});abortAim();}
court.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return;
 const p=coords(e);if(!p)return;
 if(document.body.classList.contains('table-only')){
  if(el('room').classList.contains('room-menu')){roomMenu(false);return;}
  if(p[0]<-12||p[0]>1012||p[1]<-12||p[1]>512){roomMenu(true);return;}
 }
 if(!myTurn())return;
 const b=cue();if(match.hand&&!b){send({type:'place',x:p[0],y:p[1]});return;}
 if(!b)return;
 if(match.hand&&Math.hypot(p[0]-b[1],p[1]-b[2])>2*(match.radius??12)){send({type:'place',x:p[0],y:p[1]});return;}
 drag={id:e.pointerId,start:p,cue:[b[1],b[2]],bounds:court.getBoundingClientRect(),transform:{...geometry},viewport:viewport()};court.setPointerCapture(e.pointerId);
 const dx=b[1]-p[0],dy=b[2]-p[1];
 setAim(Math.hypot(dx,dy)>5?Math.atan2(dy,dx):0,0);
};
court.onpointermove=e=>{
 if(!drag||e.pointerId!==drag.id)return;
 if(!unchanged()){abortAim();return;}
 const p=coords(e);if(!p)return;
 const travel=Math.hypot(p[0]-drag.start[0],p[1]-drag.start[1]);
 const dx=drag.cue[0]-p[0],dy=drag.cue[1]-p[1];
 setAim(Math.atan2(dy,dx),powerOf(Math.min(travel,Math.hypot(dx,dy))));
};
court.onpointerup=e=>{if(drag?.id===e.pointerId){court.onpointermove(e);if(drag)release();}};
court.onpointercancel=()=>abortAim();court.onlostpointercapture=()=>{if(drag)abortAim()};
window.addEventListener('orientationchange',abortAim);
window.addEventListener('resize',onViewportChange);
window.visualViewport?.addEventListener('resize',onViewportChange);
window.visualViewport?.addEventListener('scroll',onViewportChange);
el('cancel').onclick=()=>{abortAim();court.focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(aim)abortAim();else if(el('room').classList.contains('room-menu')&&!el('preferences').open)roomMenu(false);}});
court.onkeydown=e=>{
 if(!myTurn()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
 e.preventDefault();
 const [x,y]=cursor||[250,250],b=cue();
 if(match.hand&&!b){
  if(e.key==='Enter'||e.key===' ')send({type:'place',x,y});
  else cursor=[Math.max(13,Math.min(987,x+(e.key==='ArrowLeft'?-15:e.key==='ArrowRight'?15:0))),Math.max(13,Math.min(487,y+(e.key==='ArrowUp'?-15:e.key==='ArrowDown'?15:0)))];
  queue();return;
 }
 if(e.key==='Enter'||e.key===' '){if(aim)release();else setAim(0,.27);return;}
 const a=aim?.angle??0,p=aim?.power??.27;
 setAim(a+(e.key==='ArrowLeft'?-0.035:e.key==='ArrowRight'?.035:0),Math.min(1,Math.max(.04,p+(e.key==='ArrowUp'?.06:e.key==='ArrowDown'?-.06:0))));
};
async function connect(code,create=false){
 if(connecting||room)return;
 connecting=true;say('Connecting.');el('create').disabled=true;
 try{
  const kind=document.querySelector('input[name=mode]:checked').value;
  const opts=create?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{board:{stringValue:''}}})}:{};
  const res=await fetch(api+(create?'?mode='+kind:'/'+code),{cache:'no-store',signal:AbortSignal.timeout(7000),...opts});
  if(!res.ok)throw Error(res.status===404?'Room not found or expired.':res.status===429?'Too many requests. Wait a minute and try again.':'Could not connect. Try again.');
  const d=await res.json();
  if(!['pool8','pool9'].includes(d.mode))throw Error('That code belongs to an older Sandbox game. Create a Pool room.');
  const id=create?d.code:code;if(!codeRx.test(id))throw Error('Could not create room. Try again.');
  room=id;set('roomCode',room.toUpperCase());el('room').hidden=false;el('entry').hidden=true;document.body.classList.add('in-room');
  el('leave').focus();note('Connecting to the room.');render();queue();
  try{sessionStorage.setItem(key,room)}catch{}openFeed();
 }catch(e){say(e.message==='Failed to fetch'?'Could not connect. Try again.':e.message);try{sessionStorage.removeItem(key)}catch{}}
 finally{connecting=false;el('create').disabled=false;}
}
el('create').onclick=()=>void connect('',true);
el('join').onsubmit=e=>{
 e.preventDefault();const code=el('code').value.trim().toLowerCase();
 if(!codeRx.test(code)){say('Enter a four-character room code.');return;}void connect(code);
};
el('leave').onclick=()=>{
 room='';closeFeed();el('room').hidden=true;el('entry').hidden=false;document.body.classList.remove('in-room');
 try{sessionStorage.removeItem(key)}catch{}el('create').focus();say('Left room.');
};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(room.toUpperCase());set('roomCode','Copied');setTimeout(()=>set('roomCode',room.toUpperCase()),1000);}catch{say('Room code '+room.toUpperCase()+'.')}};
el('rematch').onclick=()=>{send({type:'rematch'});court.focus();};
function clearMatch(){me='';roster=[];match=null;visual.clear();cursor=null;abortAim();render();}
function closeFeed(){
 clearTimeout(retry);const old=socket;socket=null;if(old)old.close();clearMatch();
}
function openFeed(){
 if(!room||document.hidden||socket)return;
 const u=new URL(api+'/'+room+'/socket',location.href);u.protocol=u.protocol==='https:'?'wss:':'ws:';
 const ws=new WebSocket(u);socket=ws;
 const timeout=setTimeout(()=>{if(ws.readyState===WebSocket.CONNECTING)ws.close()},7000);
 ws.onopen=async()=>{
  clearTimeout(timeout);if(socket!==ws)return;
  say('');const token=await account.token();
  if(socket===ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(token?{type:'identify',token}:{type:'identify',guest}));
 };
 ws.onmessage=e=>{
  if(socket!==ws)return;
  try{
   const d=JSON.parse(e.data);
   if(d.type==='players'){roster=d.players;render();}
   else if(d.type==='me'){me=d.id;delay=500;render();}
   else if(d.type==='sign-in-error'){account.reject();ws.send(JSON.stringify({type:'identify',guest}));}
   else if(d.type==='pool'){
    if(match&&(d.practice!==match.practice||d.revision!==match.revision||d.phase!==match.phase)){abortAim();cursor=null;}
    match=d;labels();queue();
   }
  }catch{}
 };
 ws.onclose=e=>{
  clearTimeout(timeout);if(socket!==ws)return;
  socket=null;clearMatch();say('');
  if(e.code===4004){note('Room expired. Leave to start a new one.');return}
  note('Connection lost. Retrying.');retry=setTimeout(openFeed,delay);delay=Math.min(10000,delay*2);
 };
}

function resume(){if(!room||document.hidden)return;closeFeed();note('Reconnecting.');openFeed();}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeFeed();else resume()});
window.addEventListener('online',resume);
try{const saved=sessionStorage.getItem(key);if(saved&&codeRx.test(saved))void connect(saved)}catch{}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js?v=8').catch(()=>{});