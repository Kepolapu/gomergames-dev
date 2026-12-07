'use strict';
const die=document.getElementById('die'),face=document.getElementById('face'),result=document.getElementById('result');
const limit=2**32-(2**32%20),rand=new Uint32Array(1);
let count=0;
die.addEventListener('click',()=>{
 if(typeof globalThis.crypto?.getRandomValues!=='function'){result.className='hint';result.textContent='Random rolls are unavailable in this browser.';return;}
 do{crypto.getRandomValues(rand);}while(rand[0]>=limit);
 const n=1+(rand[0]%20);
 face.textContent=n;
 result.textContent='Roll '+(++count)+': '+n+'.';
 die.classList.remove('rolled');void die.offsetWidth;die.classList.add('rolled');
});
