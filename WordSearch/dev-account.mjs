import {connectDevFirebase,loadDevConfig} from './dev-firebase.mjs';
import {validateTarget,requireTester,assertDevConnection} from './dev-target.mjs';
const SESSION='wordSearch.dev.account.session.v1',SIGNOUT='wordSearch.dev.account.signout.v1';
const $=id=>document.getElementById(id);let pendingUser=null;
function clearHints(){try{localStorage.setItem(SIGNOUT,String(Date.now()));for(const k of [SESSION,'wordSearch.dev.lastAccount.v1','wordSearch.dev.lastIdentity.v1'])localStorage.removeItem(k);}catch{}}
function message(text){$('status').textContent=text;}
async function signOut(){clearHints();pendingUser=null;$('verify-email').hidden=true;try{const c=await connectDevFirebase();assertDevConnection(c);await c.sdk.signOut(c.auth);}catch{}$('sign-out').hidden=true;$('dev-signin').hidden=false;message('Signed out. Word Search progress stays on this device.');}
$('dev-signin').addEventListener('submit',async event=>{
 event.preventDefault();$('sign-in').disabled=true;message('Checking Dev test account…');
 const email=$('email').value.trim(),password=$('password').value;$('password').value='';
 try{
  const c=await connectDevFirebase();assertDevConnection(c);
  const result=await c.sdk.signInWithEmailAndPassword(c.auth,email,password);pendingUser=result.user;
  if(!pendingUser.emailVerified){clearHints();$('verify-email').hidden=false;$('sign-out').hidden=false;message('Verify the synthetic tester email before cloud access. Then sign in again.');return;}
  await requireTester(c,pendingUser);
  localStorage.removeItem(SIGNOUT);localStorage.setItem(SESSION,'1');
  location.replace('./');
 }catch(error){
  await signOut();
  message(error?.code==='dev/tester-not-allowed'||String(error?.code).includes('permission-denied')?'This identity is not provisioned as an approved synthetic Dev tester.':'Dev sign-in did not complete. Check the supplied tester credentials and Dev provisioning.');
 }finally{$('sign-in').disabled=false;}
});
$('verify-email').addEventListener('click',async()=>{try{const c=await connectDevFirebase();assertDevConnection(c);if(!pendingUser||c.auth.currentUser?.uid!==pendingUser.uid)throw Error();await c.sdk.sendEmailVerification(pendingUser,{url:new URL('account.html',location.href).href});message('Verification requested for this tester. Use its verification message, then sign in again.');}catch{message('Verification could not be requested. Ask the Dev coordinator to verify this synthetic account.');}});
$('sign-out').addEventListener('click',signOut);
try{validateTarget(await loadDevConfig(),location,{requireAccounts:false});if(localStorage.getItem(SESSION)==='1'){$('sign-out').hidden=false;}}catch{$('sign-in').disabled=true;message('This account page is available only at the dedicated Word Search Dev target.');}
