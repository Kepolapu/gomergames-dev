"use strict";
const E=FiveDice,KEY="gg-five-dice-dev-score-v1",$=id=>document.getElementById(id);
let s=E.initial();try{const v=JSON.parse(localStorage.getItem(KEY));if(E.valid(v))s=v}catch{}
function save(){try{localStorage.setItem(KEY,JSON.stringify(s));$("save-info").textContent="Saved locally on this device"}catch{$("save-info").textContent="Local saving unavailable"}}
function die(){const b=new Uint8Array(1);do{crypto.getRandomValues(b)}while(b[0]>=252);return b[0]%6+1}
const dots={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
function render(message="",focusKey){const t=E.total(s),opts=E.choices(s),finished=E.done(s),r=E.count(s)+1;
$("total").textContent=t.total;$("extra").textContent=s.extra?"Extra five-alike bonuses: +"+s.extra:"";$("round").textContent=finished?"13 / 13":r+" / 13";
$("upper").textContent=t.upper+" / 63 points";$("bonus").textContent=t.bonus?"✓ +35":"+35";$("remaining").textContent=t.bonus?"Bonus earned":(63-t.upper)+" to go";$("progress").style.width=Math.min(t.upper/63*100,100)+"%";
$("complete").textContent=finished?"Game complete! Final score: "+t.total:"";$("complete").classList.toggle("visible",finished);
$("roll").disabled=!E.canRoll(s);$("roll").textContent=!s.rolls?"Roll dice":"Roll again";$("roll-count").textContent=finished?"Finished":(3-s.rolls)+" roll"+(3-s.rolls===1?"":"s")+" left";
$("hint").textContent=finished?"Start a new game when you're ready.":!s.rolls?"Roll five dice to start.":s.rolls===3?"Choose an unused score below.":"Tap dice to keep them. Roll the rest.";
$("status").textContent=message||(!s.rolls?"":(s.held.every(Boolean)?"All dice held. Choose a score or release a die.":Object.keys(opts).length===1?"Extra five alike: use the highlighted matching number slot.":"Tap an unused score to finish this round."));
$("dice").replaceChildren(...s.dice.map((n,i)=>{let b=document.createElement("button");b.className="die"+(s.held[i]?" held":"")+(n?" rolled":"");b.type="button";b.id="die-"+i;b.disabled=!n||finished||s.rolls===3;b.setAttribute("aria-label","Die "+(i+1)+(n?": "+n:" not rolled")+(s.held[i]?", held":""));b.setAttribute("aria-pressed",String(s.held[i]));if(n)for(let p of dots[n]){const sp=document.createElement("span");sp.className="pip";sp.style.gridArea=(Math.floor(p/3)+1)+"/"+((p%3)+1);b.append(sp)}else b.textContent="·";b.onclick=()=>{s=E.keep(s,i);save();render("",b.id)};return b}));
function rows(id,keys){$(id).replaceChildren(...keys.map(k=>{const used=s.sheet[k]!==null,legal=Object.hasOwn(opts,k),p=used?s.sheet[k]:legal?opts[k]:null,b=document.createElement("button");b.type="button";b.id="score-"+k;b.className="row"+(used?" used":legal?" preview legal":"")+(p===0?" zero":"");b.disabled=used||!legal;const label=document.createElement("span"),sub=document.createElement("small"),pts=document.createElement("span");label.textContent=E.labels[k][0];sub.textContent=E.labels[k][1];label.append(sub);pts.className="points";pts.textContent=p===null?"—":p;b.append(label,pts);b.setAttribute("aria-label",E.labels[k][0]+(used?", recorded "+p+" points":legal?", available "+p+" points":", unavailable"));b.onclick=()=>{if(!Object.hasOwn(E.choices(s),k))return;const apply=()=>{const old=s,next=E.score(s,k);if(next===old)return;s=next;save();render(E.labels[k][0]+": "+p+" points recorded.","roll")};if(p===0)ask("Record zero?","This uses "+E.labels[k][0]+" for the rest of the game.",apply);else apply()};return b}))}
rows("numbers",E.numbers);rows("combos",E.combos);
if(focusKey&&!$(focusKey)?.disabled)$(focusKey)?.focus();
}
let pending=null;
function ask(title,body,fn){pending=fn;$("confirm-title").textContent=title;$("confirm-text").textContent=body;$("confirm").showModal()}
$("cancel").onclick=()=>{$("confirm").close();pending=null};$("confirm").addEventListener("cancel",()=>{pending=null});$("accept").onclick=()=>{const f=pending;pending=null;$("confirm").close();if(f)f()};
$("roll").onclick=()=>{const prev=s;s=E.roll(s,die);if(prev!==s){save();render("","roll")}};
$("help").onclick=()=>$("help-dialog").showModal();$("close-help").onclick=()=>$("help-dialog").close();
$("restart").onclick=()=>{function reset(){s=E.initial();save();render("New game started.","roll")}if(E.done(s)||(!s.rolls&&!E.count(s)))reset();else ask("Start a new game?","Your current scorecard will be replaced on this device.",reset)};
render();
