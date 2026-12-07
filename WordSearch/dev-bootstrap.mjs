import {loadDevConfig} from './dev-firebase.mjs';
import {validateTarget} from './dev-target.mjs';

const status = document.getElementById('offline-readiness');
const preparing = 'Preparing offline play. Keep this page open until it is ready.';
const unavailable = 'Offline play is not ready. Reopen while connected to try again.';
function show(text) {
 if (!status) return;
 if (status.textContent !== text) status.textContent = text;
 status.hidden = false;
}

function probe(worker) {
 return new Promise(resolve => {
  const {port1, port2} = new MessageChannel();
  const finish = ready => { clearTimeout(timer); port1.close(); resolve(ready); };
  const timer = setTimeout(() => finish(false), 60000);
  port1.onmessage = ({data}) => finish(data?.type === 'wordsearch-offline-status' && data.ready === true);
  try { worker.postMessage({type:'wordsearch-check-offline'}, [port2]); }
  catch { finish(false); }
 });
}

async function register() {
 try {
  const registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'});
  const watched = new WeakSet();
  let request = 0;
  const sync = async () => {
   const current = ++request;
   const active = registration.active;
   const installing = registration.installing || registration.waiting;
   for (const worker of [active, installing]) {
    if (worker && !watched.has(worker)) {
     watched.add(worker);
     worker.addEventListener('statechange', sync);
    }
   }
   if (active?.state !== 'activated') {
    show(installing || active ? preparing : unavailable);
    return;
   }
   const ready = await probe(active);
   if (request !== current) return;
   if (ready && navigator.serviceWorker.controller !== active) {
    show('Offline files are installed. Reopen Word Search to play offline.');
   } else show(ready ? 'Ready to play offline.' : installing ? preparing : unavailable);
  };
  registration.addEventListener('updatefound', sync);
  navigator.serviceWorker.addEventListener('controllerchange', sync);
  window.addEventListener('online', sync);
  window.addEventListener('pageshow', sync);
  void sync();
 } catch { show(unavailable); }
}

try {
 const target = validateTarget(await loadDevConfig(), location, {requireAccounts:false});
 if (target.offlineEnabled === true && 'serviceWorker' in navigator) {
  show(preparing);
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', register, {once:true});
 }
} catch { /* Wrong host/project never initializes accounts or registers this worker. */ }
