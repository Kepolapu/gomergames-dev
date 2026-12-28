(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.FiveDice=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const numbers=["ones","twos","threes","fours","fives","sixes"], combos=["three","four","house","short","long","five","open"], keys=[...numbers,...combos];
const labels={ones:["Ones","Sum of 1s"],twos:["Twos","Sum of 2s"],threes:["Threes","Sum of 3s"],fours:["Fours","Sum of 4s"],fives:["Fives","Sum of 5s"],sixes:["Sixes","Sum of 6s"],three:["Three alike","Total of all dice"],four:["Four alike","Total of all dice"],house:["House","Three + two · 25"],short:["Short run","4 consecutive · 30"],long:["Long run","5 consecutive · 40"],five:["Five alike","All same · 50"],open:["Open score","Total of all dice"]};
function initial(){return {version:1,sheet:Object.fromEntries(keys.map(k=>[k,null])),dice:[null,null,null,null,null],held:[false,false,false,false,false],rolls:0,extra:0}}
function count(s){return keys.filter(k=>s.sheet[k]!==null).length}
function done(s){return count(s)===13}
function total(s){const upper=numbers.reduce((a,k)=>a+(s.sheet[k]??0),0),base=keys.reduce((a,k)=>a+(s.sheet[k]??0),0),bonus=upper>=63?35:0;return {upper,bonus,base,total:base+bonus+s.extra}}
function valid(s){if(!s||s.version!==1||!s.sheet||!Array.isArray(s.dice)||s.dice.length!==5||!Array.isArray(s.held)||s.held.length!==5||!s.held.every(v=>typeof v==="boolean")||!Number.isInteger(s.rolls)||s.rolls<0||s.rolls>3||!Number.isInteger(s.extra)||s.extra<0||s.extra>1200||s.extra%100!==0)return false;
if(keys.some(k=>!Object.hasOwn(s.sheet,k)||(s.sheet[k]!==null&&(!Number.isInteger(s.sheet[k])||s.sheet[k]<0||s.sheet[k]>(numbers.includes(k)?(numbers.indexOf(k)+1)*5:({house:25,short:30,long:40,five:50}[k]??30))))))return false;
if(s.extra&&s.sheet.five!==50)return false;if(done(s)&&s.rolls!==0)return false;if(s.rolls===0)return s.dice.every(v=>v===null)&&s.held.every(v=>!v);return s.dice.every(v=>Number.isInteger(v)&&v>=1&&v<=6)}
function evaluate(d){const counts=Array(7).fill(0);d.forEach(v=>counts[v]++);const sum=d.reduce((a,b)=>a+b,0), max=Math.max(...counts),present=counts.map(v=>v>0);
function run(n){for(let st=1;st<=7-n;st++){if(present.slice(st,st+n).every(Boolean))return true;}return false}
return {...Object.fromEntries(numbers.map((k,i)=>[k,counts[i+1]*(i+1)])),three:max>=3?sum:0,four:max>=4?sum:0,house:counts.includes(3)&&counts.includes(2)?25:0,short:run(4)?30:0,long:run(5)?40:0,five:max===5?50:0,open:sum}}
function choices(s){if(done(s)||!s.rolls)return {};const unused=keys.filter(k=>s.sheet[k]===null),sc=evaluate(s.dice),repeat=sc.five===50&&s.sheet.five===50;
let allowed=unused;if(repeat){const match=numbers[s.dice[0]-1];if(unused.includes(match))allowed=[match];else{const remaining=combos.filter(k=>unused.includes(k));if(remaining.length){allowed=remaining;Object.assign(sc,{house:25,short:30,long:40});}}}
return Object.fromEntries(allowed.map(k=>[k,sc[k]]))}
function canRoll(s){return !done(s)&&s.rolls<3&&(!s.rolls||s.held.some(v=>!v))}
function roll(s,rng){if(!canRoll(s))return s;const dice=s.dice.map((v,i)=>s.held[i]&&s.rolls?v:rng());if(!dice.every(v=>Number.isInteger(v)&&v>=1&&v<=6))throw Error("Invalid die");return {...s,dice,rolls:s.rolls+1}}
function keep(s,i){if(!s.rolls||done(s)||s.rolls>=3||!Number.isInteger(i)||i<0||i>=5)return s;return {...s,held:s.held.map((v,j)=>i===j?!v:v)}}
function score(s,k){const opts=choices(s);if(!Object.hasOwn(opts,k))return s;const repeat=evaluate(s.dice).five===50&&s.sheet.five===50;return {...initial(),sheet:{...s.sheet,[k]:opts[k]},extra:s.extra+(repeat?100:0)}}
return {numbers,combos,keys,labels,initial,count,done,total,valid,evaluate,choices,canRoll,roll,keep,score};
});
