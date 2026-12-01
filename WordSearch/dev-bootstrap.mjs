import {loadDevConfig} from './dev-firebase.mjs';
import {validateTarget} from './dev-target.mjs';
try{
 const target=validateTarget(await loadDevConfig(),location,{requireAccounts:false});
 if(target.offlineEnabled===true&&'serviceWorker'in navigator){
  const register=()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
  if(document.readyState==='complete')void register();else window.addEventListener('load',register,{once:true});
 }
}catch{ /* Wrong host/project never initializes accounts or registers this worker. */ }
