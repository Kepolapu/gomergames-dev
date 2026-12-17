import { DEV_KEY } from './dev-auth-config.mjs';
const root='https://gg-sandbox-dev.gg-sandbox-cloudflare.workers.dev';
const savedKey='gg-sandbox-dev-account-v1';
const enabled=location.origin==='https://dev.gomergames.com';
export function sandboxAccount(el,changed){
 let current=null,pending=null;
 const status=text=>el('account-status').textContent=text;
 const render=()=>{el('login').hidden=!!current;el('sign-out').hidden=!current};
 function store(value){current=value;try{if(value)sessionStorage.setItem(savedKey,JSON.stringify(value));else sessionStorage.removeItem(savedKey)}catch{}render()}
 async function request(url,options){
  const r=await fetch(url,{...options,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('Sign-in unavailable');
  return r.json();
 }
 const signedInLabel=p=>status('Signed in as '+p.name+'.');
 function reject(){store(null);status('Dev sign-in is unavailable. You can still play as a guest.')}
 if(enabled){
  el('account').hidden=false;
  try{
   const s=JSON.parse(sessionStorage.getItem(savedKey));
   if(typeof s?.id==='string'&&typeof s?.refresh==='string'&&typeof s?.name==='string'&&Number.isFinite(s?.expires)){current=s;signedInLabel(s);}
  }catch{}
  render();
  el('login').onsubmit=async e=>{
   e.preventDefault();if(pending||current)return;
   const password=el('gg-password').value;el('gg-password').value='';
   el('sign-in').disabled=true;status('Signing in to GG Dev.');
   pending=(async()=>{
    try{
     const data=await request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(DEV_KEY),{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:el('gg-email').value.trim(),password,returnSecureToken:true})
     });
     const player=await request(root+'/api/player',{headers:{Authorization:'Bearer '+data.idToken}});
     store({id:data.idToken,refresh:data.refreshToken,expires:Date.now()+Number(data.expiresIn)*1000,name:player.name});
     signedInLabel(player);changed();
    }catch{reject()}
   })();
   try{await pending}finally{pending=null;el('sign-in').disabled=false}
  };
  el('sign-out').onclick=()=>{store(null);status('Signed out. Playing as a guest.');changed()};
 }
 return {reject,async token(){
  const atStart=current;
  if(!atStart)return null;
  if(atStart.expires>Date.now()+120000)return atStart.id;
  try{
   const d=await request('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(DEV_KEY),{
    method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:atStart.refresh})
   });
   if(current!==atStart)return current?.id||null;
   store({...atStart,id:d.id_token,refresh:d.refresh_token,expires:Date.now()+Number(d.expires_in)*1000});
   return current.id;
  }catch{if(current===atStart)reject();return current?.id||null}
 }};
}
