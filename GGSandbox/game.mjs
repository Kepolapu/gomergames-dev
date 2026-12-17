import {sandboxAccount} from './account.mjs?v=4';
const el=id=>document.getElementById(id),set=(id,s)=>{const e=el(id);if(e.textContent!==s)e.textContent=s};
const say=s=>set('status',s),note=s=>set('match-status',s);
const court=el('board'),colors=['Mint','Coral'];
let guest=crypto.randomUUID();
try{guest=localStorage.getItem('gg-sandbox-guest-id')||guest;localStorage.setItem('gg-sandbox-guest-id',guest)}catch{}
const api=location.origin==='https://dev.gomergames.com'
 ? 'https://gg-sandbox-dev.gg-sandbox-cloudflare.workers.dev/api/rooms' : './api/rooms';
const key='gg-sandbox-pong-room',codeRx=/^[a-hj-np-z2-9]{4}$/;
let room='',connecting=false,me='',roster=[],match=null,socket=null,retry=0,delay=500,pendingY=null,lastSend=0;
let visual={x:400,y:250,p:[250,250]},frame=0;
const account=sandboxAccount(el,()=>{closeFeed();openFeed()});
const seat=()=>me&&match?match.seat.indexOf(me):-1;
function render(){
 el('online').hidden=!room;
 set('online-count',room?'('+roster.length+')':'');
 el('players').replaceChildren(...roster.map(p=>{
  const li=document.createElement('li');li.textContent=p.name+(p.id===me?' (you)':'');return li;
 }));
 labels();
}
function labels(){
 const s=seat();
 for(let i=0;i<2;i++){
  const who=roster.find(p=>p.id===match?.seat[i]);
  set(i?'right-name':'left-name',colors[i]+(who?' · '+who.name+(s===i?' (you)':''):''));
  set(i?'right-score':'left-score',String(match?.score[i]??0));
 }
 el('rematch').hidden=!(match?.phase==='finished'&&s>=0);
 if(!match)return;
 const msg={waiting:'Waiting for another player.',paused:'Paused. Move a paddle to resume.',
 serve:'Get ready to serve.',playing:'Rally in play.',finished:match.winner===s?'You won!':colors[match.winner]+' wins.'}[match.phase];
 note((s<0?'Watching.':'You control '+colors[s]+'.')+' '+msg+(match.phase==='waiting'?'':' '+match.score.join(' to ')+'.'));
}
function paint(){
 frame=0;if(!match)return;
 const {p,x,y}=match;
 const mix=(a,b)=>Math.abs(a-b)<.5?b:a+(b-a)*.52;
 visual.x=mix(visual.x,x);visual.y=mix(visual.y,y);
 el('ball').setAttribute('cx',visual.x);el('ball').setAttribute('cy',visual.y);
 let more=visual.x!==x||visual.y!==y;
 for(let i=0;i<2;i++){visual.p[i]=mix(visual.p[i],p[i]);el(i?'right':'left').setAttribute('y',visual.p[i]-52);more ||= visual.p[i]!==p[i]}
 if(more)frame=requestAnimationFrame(paint);
}
async function connect(code,create=false){
 if(connecting||room)return;
 connecting=true;say('Connecting.');el('create').disabled=true;
 try{
  const opts=create?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{board:{stringValue:''}}})}:{};
  const res=await fetch(api+(create?'?mode=pong':'/'+code),{cache:'no-store',signal:AbortSignal.timeout(7000),...opts});
  if(!res.ok)throw Error(res.status===404?'Room not found or expired.':res.status===429?'Too many requests. Wait a minute and try again.':'Could not connect. Try again.');
  const d=await res.json();
  if(d.mode!=='pong')throw Error('That is an older Sandbox room. Create a new room for Pong.');
  const id=create?d.code:code;if(!codeRx.test(id))throw Error('Could not create room. Try again.');
  room=id;set('roomCode',room.toUpperCase());el('room').hidden=false;el('entry').hidden=true;
  el('leave').focus();note('Connecting to the match.');render();
  try{sessionStorage.setItem(key,room)}catch{}openFeed();
 }catch(e){say(e.message==='Failed to fetch'?'Could not connect. Try again.':e.message);try{sessionStorage.removeItem(key)}catch{}}
 finally{connecting=false;el('create').disabled=false}
}
el('create').onclick=()=>void connect('',true);
el('join').onsubmit=e=>{
 e.preventDefault();const code=el('code').value.trim().toLowerCase();
 if(!codeRx.test(code)){say('Enter a four-character room code.');return}void connect(code);
};
el('leave').onclick=()=>{
 room='';closeFeed();el('room').hidden=true;el('entry').hidden=false;
 try{sessionStorage.removeItem(key)}catch{}el('create').focus();say('Left room.');
};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(room.toUpperCase());say('Room code copied.')}catch{say('Room code '+room.toUpperCase()+'.')}};
function send(m){if(socket?.readyState===WebSocket.OPEN&&me&&socket.bufferedAmount<4096)socket.send(JSON.stringify(m))}
el('rematch').onclick=()=>{send({type:'rematch'});court.focus()};
function flush(){
 if(pendingY===null)return;
 send({type:'paddle',y:pendingY});pendingY=null;lastSend=performance.now();
}
function move(y){
 if(seat()<0)return;
 pendingY=Math.max(52,Math.min(448,y));
 if(performance.now()-lastSend>=40)flush();
}
setInterval(flush,45);
function point(e){const r=court.getBoundingClientRect();move((e.clientY-r.top)/r.height*500)}
court.onpointerdown=e=>{if(e.isPrimary&&seat()>=0&&e.button===0){court.setPointerCapture(e.pointerId);point(e)}};
court.onpointermove=e=>{if(e.isPrimary&&(e.pointerType==='mouse'||court.hasPointerCapture(e.pointerId)))point(e)};
court.onkeydown=e=>{
 const i=seat();if(i<0||!['ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();move((pendingY??match.p[i])+(e.key==='ArrowUp'?-30:30));
};
function clearMatch(){
 me='';roster=[];match=null;pendingY=null;
 if(frame){cancelAnimationFrame(frame);frame=0}render();
}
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
  say('Connected.');const token=await account.token();
  if(socket===ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(token?{type:'identify',token}:{type:'identify',guest}));
 };
 ws.onmessage=e=>{
  if(socket!==ws)return;
  try{
   const d=JSON.parse(e.data);
   if(d.type==='players'){roster=d.players;render();}
   else if(d.type==='me'){me=d.id;delay=500;render();}
   else if(d.type==='sign-in-error'){account.reject();ws.send(JSON.stringify({type:'identify',guest}));}
   else if(d.type==='pong'){
    if(!match||d.phase==='serve'&&match.phase!=='serve'||d.phase==='finished'||d.phase==='waiting')visual={x:d.x,y:d.y,p:d.p.slice()};
    match=d;labels();if(!frame)frame=requestAnimationFrame(paint);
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
function resume(){if(!room||document.hidden)return;closeFeed();note('Reconnecting.');openFeed()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeFeed();else resume()});
window.addEventListener('online',resume);
try{const saved=sessionStorage.getItem(key);if(saved&&codeRx.test(saved))void connect(saved)}catch{}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js?v=5').catch(()=>{});
