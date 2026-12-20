const token43=/^[A-Za-z0-9_-]{43}$/;
const key=(game)=>'gg-suite-signin:v1:'+game;
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const hash=async value=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const validGame=game=>['tracker'].includes(game);
const consentURL='https://dev.gomergames.com/GGTrackerConsent/';
function check(config,game) {
 const origin=config?.[game], addr=typeof origin==='string'&&/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin);
 if(!validGame(game)||!addr||Object.values(config).filter(v=>v===origin).length!==1)throw Error('Game sign-in is unavailable');
 return origin;
}
function broker(config,game,step){return check(config,game)+'/api/suite-auth/'+game+'/'+step}
async function post(url,data,token){
 const r=await fetch(url,{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
 if(!r.ok)throw Error('Game sign-in did not complete');
 return r.json();
}
export async function begin(config,game){
 if(location.origin!==check(config,game))throw Error('This game origin is not configured');
 const verifier=random(),state=random(),challenge=await hash(verifier);
 sessionStorage.setItem(key(game),JSON.stringify({verifier,state,expires:Date.now()+300000}));
 location.assign(consentURL+'?'+new URLSearchParams({game,challenge,state}));
}
export function readConsent(config){
 if(location.origin!=='https://dev.gomergames.com'||location.pathname!=='/GGTrackerConsent/'||window.top!==window.self)throw Error('Invalid consent origin');
 const params=new URLSearchParams(location.search), game=params.get('game'),state=params.get('state'),challenge=params.get('challenge');
 if([...params.keys()].length!==3||!token43.test(state||'')||!token43.test(challenge||''))throw Error('Invalid consent request');
 check(config,game);
 return Object.freeze({game,state,challenge});
}
export async function authorizeAfterConsent(config,getFreshVerifiedDevToken){
 const {game,state,challenge}=readConsent(config);
 const token=await getFreshVerifiedDevToken();
 if(typeof token!=='string'||!token)throw Error('A verified Dev account is required');
 const {code}=await post(broker(config,game,'authorize'),{challenge},token);
 if(!token43.test(code||''))throw Error('Invalid sign-in code');
 location.replace(check(config,game)+'/#'+new URLSearchParams({code,state}));
}
export function cancelConsent(config){
 const {game,state}=readConsent(config);
 location.replace(check(config,game)+'/#'+new URLSearchParams({cancel:'1',state}));
}
export async function finish(config,game){
 if(location.origin!==check(config,game))throw Error('Wrong game origin');
 const p=new URLSearchParams(location.hash.slice(1));
 if(!p.has('code')&&!p.has('cancel'))return null;
 history.replaceState(null,'',location.pathname+location.search);
 const raw=sessionStorage.getItem(key(game));sessionStorage.removeItem(key(game));
 const pending=JSON.parse(raw||'null');
 if(!pending||pending.expires<=Date.now()||!token43.test(p.get('state')||'')||pending.state!==p.get('state')||[...p.keys()].length!==2)return null;
 if(p.get('cancel')==='1'&&!p.has('code'))return null;
 if(!token43.test(p.get('code')||'')||p.has('cancel'))return null;
 return post(broker(config,game,'exchange'),{code:p.get('code'),verifier:pending.verifier});
}
export async function signout(config,game,token){
 if(location.origin!==check(config,game))throw Error('Wrong game origin');
 return post(broker(config,game,'signout'),{token});
}
