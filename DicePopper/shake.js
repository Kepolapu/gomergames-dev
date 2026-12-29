/* A deliberate half-second shake, independent of roll generation. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DiceShake=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const DURATION=500, PEAK=9.5, QUIET=4, MAX_GAP=520, MIN_GAP=85, MIN_PEAKS=3, REARM=550, COOLDOWN=2000;
  const valid=v=>v&&[v.x,v.y,v.z].every(x=>typeof x==='number'&&Number.isFinite(x));
  const magnitude=v=>Math.hypot(...v);
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const vector=v=>[v.x,v.y,v.z];
  class Detector {
    constructor(){this.reset();}
    reset(){this.clear();this.gravity=null;this.sampleAt=null;this.locked=false;this.quietAt=null;this.lockAt=null;}
    clear(){this.start=null;this.last=null;this.direction=null;this.peaks=0;}
    suppress(now){this.clear();this.locked=true;this.lockAt=now;this.quietAt=null;}
    sample(event,now,eligible=true){
      if(!Number.isFinite(now))return false;
      if(this.sampleAt!==null&&(now<this.sampleAt||now-this.sampleAt>1000)){this.clear();this.gravity=null;this.quietAt=null;}
      const dt=this.sampleAt===null?16:Math.max(1,now-this.sampleAt);this.sampleAt=now;
      let a;
      if(valid(event.acceleration))a=vector(event.acceleration);
      else if(valid(event.accelerationIncludingGravity)){
        const raw=vector(event.accelerationIncludingGravity);
        if(!this.gravity){this.gravity=raw;return false;}
        const alpha=Math.exp(-Math.min(dt,1000)/360);
        this.gravity=this.gravity.map((g,i)=>alpha*g+(1-alpha)*raw[i]);
        a=raw.map((v,i)=>v-this.gravity[i]);
      }else{this.clear();this.quietAt=null;return false;}
      const strength=magnitude(a);
      if(this.locked){
        if(strength<QUIET){
          if(this.quietAt===null)this.quietAt=now;
          if(now-this.quietAt>=REARM&&now-this.lockAt>=COOLDOWN){this.locked=false;this.clear();}
        }else this.quietAt=null;
        return false;
      }
      if(!eligible){this.clear();return false;}
      if(this.last!==null&&now-this.last>MAX_GAP)this.clear();
      if(strength<PEAK)return false;
      const dir=a.map(x=>x/strength);
      if(this.start===null){this.start=now;this.last=now;this.direction=dir;this.peaks=1;return false;}
      if(now-this.last<MIN_GAP||dot(dir,this.direction)>-.15)return false;
      this.last=now;this.direction=dir;this.peaks++;
      if(now-this.start>=DURATION&&this.peaks>=MIN_PEAKS){this.suppress(now);return true;}
      return false;
    }
  }
  function install({button,canRoll,onRoll}){
    const detector=new Detector();
    if(!button||!window.isSecureContext||typeof window.DeviceMotionEvent!=='function'||!(navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches))return {suppress:()=>{}};
    const needsPermission=typeof DeviceMotionEvent.requestPermission==='function';
    let enabled=false,granted=!needsPermission,pending=false,seen=false;
    button.hidden=false;
    function label(){
      button.textContent=pending?'Motion permission…':enabled?'Shake to pop: On (0.5s)':granted?'Shake to pop: Off':'Enable shake to pop';
      button.setAttribute('aria-pressed',String(enabled));
    }
    function motion(e){
      if(!enabled||document.hidden)return;
      if(!seen&&(valid(e.acceleration)||valid(e.accelerationIncludingGravity)))seen=true;
      if(detector.sample(e,performance.now(),canRoll()))onRoll();
    }
    function setEnabled(on){
      enabled=on;detector.reset();seen=false;
      window.removeEventListener('devicemotion',motion);
      if(on)window.addEventListener('devicemotion',motion,{passive:true});
      label();
    }
    button.addEventListener('click',async()=>{
      if(pending)return;
      if(enabled){setEnabled(false);return;}
      if(!granted){
        pending=true;label();
        try{granted=(await DeviceMotionEvent.requestPermission())==='granted';}
        catch(_){granted=false;}
        pending=false;
        if(!granted){label();button.textContent='Motion blocked • retry';return;}
      }
      setEnabled(true);
    });
    document.addEventListener('visibilitychange',()=>detector.reset());
    window.addEventListener('pagehide',()=>detector.reset());
    window.addEventListener('blur',()=>detector.reset());
    setEnabled(granted);
    return {suppress:()=>detector.suppress(performance.now())};
  }
  return {Detector,install,DURATION};
});