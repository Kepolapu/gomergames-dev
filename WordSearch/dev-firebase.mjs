import {APP_NAME,validateTarget,assertDevConnection} from './dev-target.mjs';
import * as core from './dev-account-core.mjs';
export async function loadDevConfig(){
 const response=await fetch(new URL('./dev-public-config.json',import.meta.url),{cache:'no-store'});
 if(!response.ok)throw Object.assign(new Error('Dev configuration is unavailable.'),{code:'dev/config-unavailable'});
 return response.json();
}
export async function initializeDevFirebase({loadConfig=loadDevConfig,loadSdk=()=>import('./vendor/firebase-sdk.mjs'),location=globalThis.location}={}){
 const target=validateTarget(await loadConfig(),location);
 const sdk=await loadSdk();
 const apps=sdk.getApps();
 if(apps.some(app=>app.options.projectId!==target.projectId||app.name!==APP_NAME))throw Object.assign(new Error('Another Firebase app is already present.'),{code:'dev/wrong-target'});
 let app=apps.find(app=>app.name===APP_NAME);
 if(app&&(app.options.apiKey!==target.firebase.apiKey||app.options.appId!==target.firebase.appId))throw Object.assign(new Error('Dev Firebase app configuration differs.'),{code:'dev/wrong-target'});
 app ||= sdk.initializeApp(target.firebase,APP_NAME);
 const auth=sdk.getAuth(app),db=sdk.getFirestore(app);
 if(target.mode==='emulator'){
  sdk.connectAuthEmulator(auth,target.emulators.auth,{disableWarnings:true});
  sdk.connectFirestoreEmulator(db,target.emulators.firestoreHost,target.emulators.firestorePort);
 }
 const connection={target,auth,db,sdk:{...sdk,getDocFromServer:sdk.getDoc},core};
 assertDevConnection(connection);
 await sdk.setPersistence(auth,sdk.browserLocalPersistence);
 await auth.authStateReady();
 assertDevConnection(connection);
 return connection;
}
let connection;
export function connectDevFirebase(){connection ||=initializeDevFirebase().catch(e=>{connection=null;throw e;});return connection;}
