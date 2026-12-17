import { DEV_KEY } from './dev-auth-config.mjs';
const root='https://gg-sandbox-dev.gg-sandbox-cloudflare.workers.dev';
const savedKey='gg-sandbox-dev-account-v1';
const handoffRoot=root+'/api/sandbox-auth/';
const PLAY='https://play.gomergames.com/SandboxSignIn/';
const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const valid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const proofKey='gg-sandbox-handoff:';
function proofStore(state,value){
 try{
  if(value){localStorage.setItem(proofKey+state,JSON.stringify(value));return null;}
  const saved=localStorage.getItem(proofKey+state);
  localStorage.removeItem(proofKey+state);
  return JSON.parse(saved);
 }catch{
  if(value){sessionStorage.setItem(proofKey+state,JSON.stringify(value));return null;}
  const saved=sessionStorage.getItem(proofKey+state);
  sessionStorage.removeItem(proofKey+state);
  return JSON.parse(saved);
 }
}
function purgeProofs(){
 try{
  for(const k of Object.keys(localStorage)){
   if(!k.startsWith(proofKey))continue;
   try{const d=JSON.parse(localStorage.getItem(k));if(!d||d.until<=Date.now())localStorage.removeItem(k);}
   catch{localStorage.removeItem(k);}
  }
 }catch{}
}
const enabled=location.origin==='https://dev.gomergames.com';
export function sandboxAccount(el,changed){
 let current=null,pending=null;
 const status=text=>el('account-status').textContent=text;
 const render=()=>{el('dev-account').hidden=!!current;el('sign-in-live').hidden=!!current;el('sign-out').hidden=!current};
 function store(value){current=value;try{if(value)sessionStorage.setItem(savedKey,JSON.stringify(value));else sessionStorage.removeItem(savedKey)}catch{}render()}
 async function request(url,options){
  const r=await fetch(url,{...options,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('Sign-in unavailable');
  return r.json();
 }
 const signedInLabel=p=>status('Signed in as '+p.name+'.');
 function reject(){store(null);status('Sign-in is unavailable. You can still play as a guest.')}
 if(enabled){
  el('account').hidden=false;
  try{
   const s=JSON.parse(sessionStorage.getItem(savedKey));
   if(typeof s?.id==='string'&&(typeof s.refresh==='string'||s.live===true)&&typeof s?.name==='string'&&Number.isFinite(s?.expires)&&(!s.live||s.expires>Date.now())){current=s;signedInLabel(s);}
  }catch{}
  render();
  purgeProofs();
  const exchange=(code,verifier)=>request(handoffRoot+'exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,verifier})});
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('code')||fragment.has('cancel')){
   history.replaceState(null,'',location.pathname+location.search);
   const state=fragment.get('state'),code=fragment.get('code');
   let saved=null;
   if(valid(state))try{saved=proofStore(state)}catch{}
   if(!saved||saved.until<=Date.now()||!valid(saved.verifier))status('Sign-in link expired or opened in a different browser. Start again here.');
   else if(fragment.has('cancel'))status('Sign-in canceled. You can keep playing.');
   else if(valid(code)){
    el('sign-in-live').disabled=true;
    status('Finishing sign-in.');
    pending=exchange(code,saved.verifier).then(d=>{
     if(typeof d.token!=='string'||!d.token.startsWith('s1.')||typeof d.player?.name!=='string'||!Number.isFinite(d.expires))throw Error();
     const newAccount={id:d.token,live:true,expires:d.expires,name:d.player.name};
     store(newAccount);signedInLabel(newAccount);changed();
    }).catch(()=>{if(!current)reject();else signedInLabel(current);}).finally(()=>{pending=null;el('sign-in-live').disabled=false;});
   }
  }
  el('sign-in-live').onclick=async()=>{
   if(pending||current)return;
   el('sign-in-live').disabled=true;
   try{
    const verifier=random(),state=random();
    const challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    proofStore(state,{verifier,until:Date.now()+600000});
    const next=new URL(PLAY);next.search=new URLSearchParams({challenge,state});
    location.assign(next.href);
   }catch{el('sign-in-live').disabled=false;status('This browser could not start sign-in. You can still play as a guest.');}
  };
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
  el('sign-out').onclick=()=>{
   const old=current;store(null);status('Signed out of Sandbox. Playing as a guest.');changed();
   if(old?.live)void request(handoffRoot+'signout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:old.id})}).catch(()=>{});
  };
 }
 return {reject,async token(){
  const atStart=current;
  if(!atStart)return null;
  if(atStart.live){if(atStart.expires>Date.now())return atStart.id;reject();return null;}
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
