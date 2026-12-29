/* Procedural faceted resin dice. Projection is visual only; pop.js owns roll results. */
(function(){
"use strict";
const avg=ps=>ps.reduce((s,p)=>s.map((v,i)=>v+p[i]),[0,0,0]).map(v=>v/ps.length);
const sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,n)=>a.map(v=>v*n);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/Math.hypot(...a)),phi=(1+Math.sqrt(5))/2;
function hull(vs){const fs=new Map(),eps=1e-6;
for(let i=0;i<vs.length;i++)for(let j=i+1;j<vs.length;j++)for(let k=j+1;k<vs.length;k++){
let n=cross(sub(vs[j],vs[i]),sub(vs[k],vs[i]));if(Math.hypot(...n)<eps)continue;n=unit(n);
let d=vs.map(p=>dot(n,sub(p,vs[i])));if(d.some(x=>x>eps)&&d.some(x=>x<-eps))continue;
let ids=d.map((x,z)=>Math.abs(x)<eps?z:-1).filter(z=>z>=0);if(ids.length<3)continue;
const key=ids.join(',');if(fs.has(key))continue;
const c=avg(ids.map(i=>vs[i]));if(dot(n,c)<0)n=mul(n,-1);
const u=unit(sub(vs[ids[0]],c)),w=cross(n,u);
ids.sort((a,b)=>Math.atan2(dot(sub(vs[a],c),w),dot(sub(vs[a],c),u))-Math.atan2(dot(sub(vs[b],c),w),dot(sub(vs[b],c),u)));
fs.set(key,{ids,n,c});}return [...fs.values()];}
const icosa=[];for(const a of [-1,1])for(const b of [-1,1])icosa.push([0,a,b*phi],[a,b*phi,0],[a*phi,0,b]);
const cube=[];for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])cube.push([x,y,z]);
const anti=[];for(let i=0;i<5;i++){const a=i*2*Math.PI/5;anti.push([Math.cos(a),Math.sin(a),.55],[Math.cos(a+Math.PI/5),Math.sin(a+Math.PI/5),-.55]);}
const dual=vs=>hull(vs).map(f=>mul(f.n,1/dot(f.n,f.c)));
const models={4:[[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]],6:cube,8:[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],10:dual(anti),12:dual(icosa),20:icosa,100:dual(anti)};
const colors={4:[203,122,36],6:[217,222,209],8:[114,79,187],10:[43,143,207],12:[187,67,88],20:[29,158,120],100:[202,109,42]};
const N=n=>Number(n.toFixed(2)),pts=ps=>ps.map(p=>p.map(N).join(',')).join(' ');
const rgb=(base,k)=>'rgb('+base.map(v=>Math.round(Math.max(0,Math.min(255,v*k)))).join(',')+')';
const light=unit([-.5,.8,1.35]),cache=new Map();
function geometry(sides){
const vs=models[sides],faces=hull(vs), front=faces[0], n=front.n;
const a=vs[front.ids[0]],b=vs[front.ids[1]],u=unit(sub(b,a)),w=cross(n,u);
const rx=sides===6?-.48:-.30,ry=sides===6?.48:.27,rz=sides===6?.07:-.08;
function rotate(p){let x=dot(p,u),y=dot(p,w),z=dot(p,n);[y,z]=[y*Math.cos(rx)-z*Math.sin(rx),y*Math.sin(rx)+z*Math.cos(rx)];[x,z]=[x*Math.cos(ry)+z*Math.sin(ry),-x*Math.sin(ry)+z*Math.cos(ry)];return [x*Math.cos(rz)-y*Math.sin(rz),x*Math.sin(rz)+y*Math.cos(rz),z];}
const tv=vs.map(rotate),maxX=Math.max(...tv.map(p=>p[0])),minX=Math.min(...tv.map(p=>p[0])),maxY=Math.max(...tv.map(p=>p[1])),minY=Math.min(...tv.map(p=>p[1])),scale=103/Math.max(maxX-minX,maxY-minY),cx=(maxX+minX)/2,cy=(maxY+minY)/2;
const project=p=>{const r=rotate(p);return [60+(r[0]-cx)*scale,57-(r[1]-cy)*scale];};
const visible=faces.map((f,index)=>{const rn=rotate(f.n);return {...f,index,rn,z:rotate(f.c)[2],polygon:f.ids.map(i=>project(vs[i]))};}).filter(f=>f.rn[2]>.025).sort((a,b)=>a.z-b.z);
return{vs,front,faces,visible,project,scale};
}
const geoms=Object.fromEntries(Object.keys(models).map(s=>[s,geometry(+s)]));
const pipLayout={1:[[0,0]],2:[[-1,-1],[1,1]],3:[[-1,-1],[0,0],[1,1]],4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],6:[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]]};
function faceNumber(sides,value,f,main){
if(main)return value;
const v=typeof value==='number'?value:1;
if(sides===6){const fs=geoms[6].faces,opposite=i=>fs.findIndex(g=>dot(g.n,fs[i].n)<-.999);const map=new Map([[0,v],[opposite(0),7-v]]);const pairs=[[1,6],[2,5],[3,4]].filter(pair=>!pair.includes(v));let p=0;for(let i=1;i<fs.length;i++){if(map.has(i))continue;const pair=pairs[p++];map.set(i,pair[0]);map.set(opposite(i),pair[1]);}return map.get(f.index);}
return ((v+f.index-1)%sides)+1;
}
function render(sides,value){
const key=sides+':'+value;if(cache.has(key))return cache.get(key);
const g=geoms[sides],base=colors[sides],ivory=sides===6;
let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><defs>';
// Unique IDs per type/value; duplicated SVG instances have identical definitions.
const tag='dp'+sides+'v'+(value==='?'?'u':value);
for(const f of g.visible){const k=.69+.41*Math.max(0,dot(f.rn,light));svg+='<linearGradient id="'+tag+'g'+f.index+'" x1="0" y1="0" x2="0.85" y2="1"><stop stop-color="'+rgb(base,k*1.15)+'"/><stop offset="0.42" stop-color="'+rgb(base,k)+'"/><stop offset="1" stop-color="'+rgb(base,k*.74)+'"/></linearGradient>';}
svg+='</defs><ellipse cx="60" cy="113" rx="35" ry="4" fill="#071712" opacity=".35"/>';
for(const f of g.visible){const c=g.project(f.c),main=f.index===0,k=.69+.41*Math.max(0,dot(f.rn,light)),inner3=f.ids.map(i=>add(f.c,mul(sub(g.vs[i],f.c),.92))),inner=inner3.map(g.project);
svg+='<polygon points="'+pts(f.polygon)+'" fill="'+rgb(base,k*.72)+'" stroke="'+rgb(base,k*.55)+'" stroke-width="1.2" stroke-linejoin="round"/><polygon points="'+pts(inner)+'" fill="url(#'+tag+'g'+f.index+')" stroke="'+rgb(base,k*1.20)+'" stroke-width=".8" stroke-linejoin="round"/>';
const edge=inner[0],edge2=inner[1];svg+='<path d="M'+edge.map(N).join(' ')+' L'+edge2.map(N).join(' ')+'" stroke="#fff" stroke-width=".8" opacity=".32" fill="none"/>';
const v=faceNumber(sides,value,f,main);if(ivory&&v!=='?'){const p0=g.vs[f.ids[0]],p1=g.vs[f.ids[1]],p2=g.vs[f.ids[2]],u=unit(sub(p1,p0)),w=unit(sub(p2,p1)),span=Math.hypot(...sub(p1,p0))*.25;
const pc=g.project(f.c),px=g.project(add(f.c,mul(u,span))),py=g.project(add(f.c,mul(w,span))),mat=[px[0]-pc[0],px[1]-pc[1],py[0]-pc[0],py[1]-pc[1],pc[0],pc[1]].map(N).join(' ');
svg+='<g transform="matrix('+mat+')">';for(const [x,y] of pipLayout[v]||[]){svg+='<circle cx="'+x+'" cy="'+(y+.06)+'" r=".25" fill="#fff" opacity=".8"/><circle cx="'+x+'" cy="'+y+'" r=".235" fill="#232d32"/><circle cx="'+(x-.035)+'" cy="'+(y-.055)+'" r=".1" fill="#0b1116" opacity=".65"/>';}svg+='</g>';
}else{
const minEdge=Math.min(...inner.map((p,i)=>{const q=inner[(i+1)%inner.length];return Math.abs((q[0]-p[0])*(p[1]-c[1])-(p[0]-c[0])*(q[1]-p[1]))/Math.hypot(q[0]-p[0],q[1]-p[1]);}));
const len=String(v).length,font=Math.max(6,Math.min(main?30:17,minEdge*(len>2?1.12:len===2?1.5:1.85)));
const ink=ivory?'#263337':'#fff3ce';
svg+='<text x="'+N(c[0])+'" y="'+N(c[1]+font*.35)+'" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="'+N(font)+'" stroke="'+rgb(base,k*.42)+'" stroke-width="'+(main?1.5:.75)+'" paint-order="stroke" fill="'+ink+'" opacity="'+(main?1:.73)+'">'+v+'</text>';
}}
svg+='</svg>';cache.set(key,svg);return svg;
}
window.DiceArt={paint(el,sides,value){el.dataset.value=String(value);if(sides===6||sides===20){const index=value==='?'?(sides===6?26:27):(sides===6?Number(value)-1:Number(value)+5);const sprite=document.createElement('span');sprite.className='photo-die';sprite.dataset.atlasIndex=String(index);sprite.style.setProperty('--atlas-x',(index%7/6*100)+'%');sprite.style.setProperty('--atlas-y',(Math.floor(index/7)/3*100)+'%');el.replaceChildren(sprite);return;}el.innerHTML=render(sides,value);},faceCounts:Object.fromEntries(Object.keys(geoms).map(s=>[s,geoms[s].faces.length]))};
})();