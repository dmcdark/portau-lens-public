(()=>{
'use strict';
const R=globalThis.portauRules||(typeof require==='function'&&require('./rules.js'));
// Probabilities apply when the best available action is 2 points, a retrieval,
// or a forced redraw respectively. These are scenarios, not client estimates.
const profiles=[
 {name:'no-paid',two:0,retrieve:0,blocked:0,cap:1},
 {name:'moderate',two:.3,retrieve:.6,blocked:1,cap:1},
 {name:'frequent',two:.6,retrieve:.8,blocked:1,cap:4},
];
function policy({two,retrieve,blocked,cap}){
 if(![two,retrieve,blocked].every(p=>Number.isFinite(p)&&p>=0&&p<=1)||!Number.isInteger(cap)||cap<0||cap>4)throw Error('Invalid dealer profile');
 return (s,random,trades)=>{
  let best=null;
  const moves=R.legal(s),perCard=new Array(s.me.length).fill(-Infinity);
  for(const m of moves){
   if(m.kind==='trade')continue;
   if(!best||m.points>best.points)best=m;
   if(m.slot!=null)perCard[m.slot]=Math.max(perCard[m.slot],m.points);
  }
  const p=best.kind==='pass'?blocked:best.kind==='steal'?retrieve:best.points===2?two:0;
  if(p>0&&trades<cap&&random()<p){
   let discard=null;
   for(const m of moves)if(m.kind==='trade'&&(!discard||perCard[m.slot]<perCard[discard.slot]))discard=m;
   if(discard)return discard;
  }
  return best;
 };
}
const api={profiles,policy,policies:profiles.map(policy)};
globalThis.portauObservedDealer=api;
if(typeof module!=='undefined')module.exports=api;
})();
