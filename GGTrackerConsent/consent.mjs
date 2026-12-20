import {readConsent,authorizeAfterConsent,cancelConsent} from './suite-client.mjs';
import {enabled,origins} from './config.mjs';
const el=id=>document.getElementById(id), status=text=>el('status').textContent=text;
let connection,busy=false;
function render(){
 if(!connection||busy)return;
 const user=connection.auth.currentUser;
 const ok=user&&!user.isAnonymous&&user.emailVerified;
 el('login').hidden=!!ok;
 el('allow').hidden=!ok;
 status(ok?'Nothing is shared until you choose to connect.':'Sign in with an approved Dev test account.');
}
async function init(){
 if(!enabled){status('Dev account sign-in is not enabled. You can keep playing as a guest.');return}
 readConsent(origins);
 el('cancel').disabled=false;
 el('cancel').onclick=()=>{if(!busy)cancelConsent(origins)};
 const [{initializeDevFirebase},{requireTester}]=await Promise.all([import('/WordSearch/dev-firebase.mjs'),import('/WordSearch/dev-target.mjs')]);
 connection=await initializeDevFirebase({location:{href:'https://dev.gomergames.com/WordSearch/'}});
 connection.sdk.onAuthStateChanged(connection.auth,render);
 window.addEventListener('focus',render);
 el('allow').onclick=async()=>{
  if(busy)return;busy=true;el('allow').disabled=el('cancel').disabled=true;
  status('Checking your approved Dev tester identity.');
  try{await authorizeAfterConsent(origins,async()=>{
   const user=await requireTester(connection);
   const token=await user.getIdToken(true);
   if(connection.auth.currentUser?.uid!==user.uid)throw Error('Account changed');
   return token;
  })}catch{status('Could not verify this Dev account. Try again or cancel.')}
  finally{busy=false;el('allow').disabled=el('cancel').disabled=false}
 };
 render();
}
void init().catch(()=>status('This Dev sign-in request is invalid or unavailable. Return to the game and continue as a guest.'));

