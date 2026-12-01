export const DEV_PROJECT = 'gomer-games-dev';
export const DEMO_PROJECT = 'demo-gomer-games-dev';
export const DEV_ORIGIN = 'https://dev.gomergames.com';
export const APP_NAME = 'wordsearch-dev';
const fail=(code,message)=>Object.assign(new Error(message),{code});
const uidOK=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
export function assertUid(uid){if(!uidOK(uid))throw fail('dev/invalid-uid','Invalid Dev tester identity.');return uid;}
export function validateTarget(config,location=globalThis.location,{requireAccounts=true}={}){
 let url;try{url=new URL(location.href);}catch{throw fail('dev/wrong-target','Dev location is unavailable.');}
 if(!config||config.schemaVersion!==1||!url.pathname.startsWith('/WordSearch/'))throw fail('dev/wrong-target','Word Search Dev target required.');
 const firebase=config.firebase;
 const emulator=config.mode==='emulator';
 if(emulator){
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.origin!==config.testOrigin||config.emulators?.auth!=='http://127.0.0.1:8799'||config.emulators?.firestoreHost!=='127.0.0.1'||config.emulators?.firestorePort!==8781)throw fail('dev/wrong-target','Explicit loopback emulators required.');
 }else if(config.mode!=='hosted'||url.origin!==DEV_ORIGIN)throw fail('dev/wrong-target','Only the dedicated Dev hostname is permitted.');
 const project=emulator?DEMO_PROJECT:DEV_PROJECT;
 if(!firebase||firebase.projectId!==project||firebase.authDomain!==project+'.firebaseapp.com'||typeof firebase.apiKey!=='string'||firebase.apiKey.length<10||typeof firebase.messagingSenderId!=='string'||!/^\d+$/.test(firebase.messagingSenderId)||!new RegExp('^1:'+firebase.messagingSenderId+':web:[A-Za-z0-9_-]+$').test(firebase.appId)||Object.keys(firebase).some(k=>!['apiKey','authDomain','projectId','appId','messagingSenderId'].includes(k)))throw fail('dev/wrong-target','Dedicated Dev SDK configuration required.');
 if(requireAccounts&&config.accountsEnabled!==true)throw fail('dev/not-ready','Dev test accounts are not enabled.');
 return Object.freeze({...config,firebase:Object.freeze({...firebase}),projectId:project,origin:url.origin,appName:APP_NAME});
}
export function assertDevConnection(connection){
 const target=connection?.target;
 if(!target||![DEV_PROJECT,DEMO_PROJECT].includes(target.projectId)||target.firebase?.projectId!==target.projectId)throw fail('dev/wrong-target','Unverified Dev connection.');
 for(const client of [connection.auth,connection.db]){
  if(client?.app?.name!==APP_NAME||client.app.options.projectId!==target.projectId||client.app.options.appId!==target.firebase.appId||client.app.options.apiKey!==target.firebase.apiKey)throw fail('dev/wrong-target','A Firebase client points outside this Dev app.');
 }
 if(target.mode==='hosted'&&target.origin!==DEV_ORIGIN)throw fail('dev/wrong-target','Hosted Dev origin mismatch.');
 if(target.mode==='emulator'&&(!connection.auth.emulatorConfig||connection.auth.emulatorConfig.host!=='127.0.0.1'||connection.auth.emulatorConfig.port!==8799||connection.db._settings?.host!=='127.0.0.1:8781'||connection.db._settings?.ssl!==false))throw fail('dev/wrong-target','An emulator client is not connected to loopback.');
 return connection;
}
export async function requireTester(connection,user=connection.auth.currentUser){
 assertDevConnection(connection);
 if(!user||!user.emailVerified)throw fail('cloud/account-unavailable','Use a verified synthetic Dev test account.');
 assertUid(user.uid);
 const {sdk,db}=connection;
 const snapshot=await sdk.getDocFromServer(sdk.doc(db,'wordSearchDevTesters',user.uid));
 const value=snapshot.exists()?snapshot.data():null;
 if(!value||value.schemaVersion!==1||value.scope!=='wordsearch-dev'||value.uid!==user.uid||value.enabled!==true||value.synthetic!==true||Object.keys(value).some(k=>!['schemaVersion','scope','uid','enabled','synthetic'].includes(k)))throw fail('dev/tester-not-allowed','This identity is not an approved synthetic Dev tester.');
 if(connection.auth.currentUser?.uid!==user.uid)throw fail('cloud/account-unavailable','The test account changed.');
 return user;
}
