import { sandboxAccount } from './account.mjs?v=4';
const el=id=>document.getElementById(id);
const account=sandboxAccount(el,()=>{closeFeed();openFeed()});
let guest;try{guest=localStorage.getItem('gg-sandbox-guest-id');if(!guest){guest=crypto.randomUUID();localStorage.setItem('gg-sandbox-guest-id',guest)}}catch{guest=crypto.randomUUID()}
let me='',roster=[];
function renderRoster(){
 el('online').hidden=!room;
 el('online-count').textContent=room?'('+roster.length+')':'';
 el('players').replaceChildren(...roster.map(p=>{const li=document.createElement('li');li.textContent=p.name+(p.id===me?' (you)':'');return li}));
}
const board=el('board'),say=t=>el('status').textContent=t;
const api=location.origin==='https://dev.gomergames.com'
 ? 'https://gg-sandbox-dev.gg-sandbox-cloudflare.workers.dev/api/rooms'
 : './api/rooms';
const key='gg-sandbox-room';let room='',kind='c',selected='',epoch=0,rev='',pieces=[],busy=false,connecting=false;
const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const norm=s=>s.trim().replace(/[\s-]/g,'').toLowerCase();
const display=s=>s.toUpperCase().match(/.{4}/g).join('-');
const shortCode=/^[a-hj-np-z2-9]{4}$/;
const knownCode=/^(?:[a-hj-np-z2-9]{4}|[a-f0-9]{16})$/;
const data=(p,expires)=>({fields:{board:{stringValue:p.map(v=>v.join(':')).join(',')},expires:{timestampValue:expires}}});
async function call(path,opts){const r=await fetch(api+path,{cache:'no-store',signal:AbortSignal.timeout(7000),...opts});if(!r.ok){let e=new Error(r.status===404?'Room not found or expired.':r.status===403?'Room is unavailable or expired.':'Could not connect. Try again.');if(r.status===429)e.message='Too many requests. Wait a minute and try again.';e.code=r.status;throw e}return r.json()}
async function write(path,method,obj){return call(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)})}
function apply(d){if(d.updateTime<=rev)return;rev=d.updateTime;pieces=d.fields.board.stringValue.split(',').filter(Boolean).map(v=>v.split(':'));if(!pieces.some(p=>p[0]===selected))selected='';render()}
function render(){board.replaceChildren(...pieces.map(([id,k,x,y])=>{const b=document.createElement('button');b.className='piece';b.dataset.kind=k;b.style.left=x+'%';b.style.top=y+'%';b.ariaLabel=({c:'Circle',s:'Square',t:'Triangle'})[k];b.ariaPressed=String(id===selected);b.append(document.createElement('i'));b.onclick=e=>{e.stopPropagation();selected=selected===id?'':id;render()};return b}));el('remove').disabled=!selected}
function enter(code,d){epoch++;room=code;selected='';rev='';el('roomCode').textContent=display(code);el('room').hidden=false;el('entry').hidden=true;renderRoster();el('player-status').textContent='Connecting to the player list.';try{sessionStorage.setItem(key,code)}catch{}apply(d);say('Connected.');openFeed()}
async function connect(code,create=false){if(connecting||room)return;connecting=true;const now=epoch;say('Connecting…');try{const d=create?await write('','POST',data([],new Date(Date.now()+3600000).toISOString())):await call('/'+code);if(now===epoch){const roomCode=create?d.code:code;if(create&&!shortCode.test(roomCode))throw new Error('Could not create room. Try again.');enter(roomCode,d)}}catch(e){say(e.message)}finally{connecting=false}}
el('create').onclick=()=>connect('',true);
el('join').onsubmit=e=>{e.preventDefault();const code=norm(el('code').value);if(!shortCode.test(code)){say('Enter a 4-character room code.');return}void connect(code)};
el('leave').onclick=()=>{closeFeed();epoch++;room='';rev='';renderRoster();el('room').hidden=true;el('entry').hidden=false;try{sessionStorage.removeItem(key)}catch{}say('Left room.')};
el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(display(room));say('Room code copied.')}catch{say('Read the room code above.')}};
const choose=k=>{kind=k;selected='';for(const [i,v] of Object.entries({circle:'c',square:'s',triangle:'t'}))el(i).ariaPressed=String(k===v);render()};
el('circle').onclick=()=>choose('c');el('square').onclick=()=>choose('s');el('triangle').onclick=()=>choose('t');choose('c');
async function change(fn){if(!room||busy)return;const code=room,now=epoch;busy=true;try{for(let i=0;i<3;i++){const d=await call('/'+code);if(now!==epoch)return;const arr=d.fields.board.stringValue.split(',').filter(Boolean).map(p=>p.split(':'));const next=fn(arr);if(!next)return;try{const changed=await write('/'+code+'?currentDocument.updateTime='+encodeURIComponent(d.updateTime),'PATCH',data(next,d.fields.expires.timestampValue));if(now===epoch){apply(changed);say('Connected.')}return}catch(e){if(i===2||![400,409,412].includes(e.code))throw e}}}catch(e){if(now===epoch)say(e.message)}finally{busy=false}}
board.onclick=e=>{const r=board.getBoundingClientRect(), clamp=v=>Math.min(93,Math.max(7,Math.round(v*100)));const x=clamp((e.clientX-r.left)/r.width),y=clamp((e.clientY-r.top)/r.height),id=selected,k=kind;void change(a=>{if(id)return a.map(v=>v[0]===id?[id,v[1],x,y]:v);if(a.length>=24){say('Board is full. Remove a piece first.');return}return [...a,[random(4),k,x,y]]})};
el('remove').onclick=()=>{const id=selected;void change(a=>a.filter(v=>v[0]!==id))};
async function refresh(){if(!room||busy||document.hidden)return;const code=room,now=epoch;try{const d=await call('/'+code);if(now===epoch){apply(d);if(el('status').textContent==='Connection lost. Retrying…')say('Reconnected.')}}catch(e){if(now===epoch)say(e.code===403?'Room unavailable or expired. Leave to start a new one.':'Connection lost. Retrying…')}}
let socket=null,retry=0,delay=500;
function closeFeed(){clearTimeout(retry);const old=socket;socket=null;if(old)old.close();me='';roster=[];renderRoster();}
function openFeed(){
 if(!room||document.hidden||socket)return;
 const now=epoch,u=new URL(api+'/'+room+'/socket',location.href);
 u.protocol=location.protocol==='https:'?'wss:':'ws:';
 const ws=new WebSocket(u);socket=ws;
 const timeout=setTimeout(()=>{if(ws.readyState===WebSocket.CONNECTING)ws.close()},7000);
 ws.onopen=async()=>{
  clearTimeout(timeout);if(socket!==ws)return;
  delay=500;say('Connected.');
  const token=await account.token();
  if(socket===ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(token?{type:'identify',token}:{type:'identify',guest}));
 };
 ws.onmessage=e=>{
  if(socket!==ws||now!==epoch)return;
  try{
   const d=JSON.parse(e.data);
   if(d.type==='players'){roster=d.players;renderRoster();el('player-status').textContent='';}
   else if(d.type==='me'){me=d.id;renderRoster();}
   else if(d.type==='sign-in-error'){account.reject();ws.send(JSON.stringify({type:'identify',guest}));}
   else apply(d);
  }catch{}
 };
 ws.onclose=e=>{clearTimeout(timeout);if(socket!==ws||now!==epoch)return;socket=null;me='';roster=[];renderRoster();el('player-status').textContent='Player list disconnected.';
   if(e.code===4004){say('Room expired. Leave to start a new one.');return}
   say('Connection lost. Retrying.');clearTimeout(retry);retry=setTimeout(openFeed,delay);delay=Math.min(10000,delay*2);
 };
}
function resume(){if(!room||document.hidden)return;closeFeed();void refresh();openFeed();}
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeFeed();else resume()});window.addEventListener('online',resume);
try{const saved=sessionStorage.getItem(key);if(knownCode.test(saved))void connect(saved)}catch{}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js?v=4').catch(()=>{});
