/* Rules for the observed web build and the working client hypothesis. */
(()=>{
'use strict';
const client=Object.freeze({id:'client-hypothesis-v1',steal:0,recycle:true,finalRefill:false});
const web=Object.freeze({id:'web-BKvzfauh-v1',steal:1,recycle:false,finalRefill:true});
function profile(id){
 if(id===undefined||id===client.id)return client;
 if(id===web.id)return web;
 throw Error('Unknown rules: '+id);
}
function points(board,r){
 let l=r-1,h=r+1;
 while(l>0&&!board.includes(l))l--;
 while(h<14&&!board.includes(h))h++;
 return !l||h===14?2:r-l===h-r?7:4;
}
function mix(a,rng){
 for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a;
}
// Four copies of each rank, including zero (joker). A joker on a slot
// uses one joker, never a natural card of the represented rank. Subtract
// a known stock to get the discards, or known discards to get the stock.
function unseen(s,excluded=[]){
 const counts=new Int8Array(14).fill(4);
 for(const r of [...s.board.map(x=>s.jokers.includes(x)?0:x),...s.me,...s.opp,...excluded])
  if(!Number.isInteger(r)||r<0||r>13||--counts[r]<0)return null;
 const cards=[];
 for(let r=0;r<14;r++)for(let n=0;n<counts[r];n++)cards.push(r);
 return cards;
}
function start(s,deck,random){
 const rules=profile(s.rules);
 const hands=[s.me.slice(),s.opp.slice()];
 return {rules,board:s.board.slice(),jokers:s.jokers.slice(),hands,scores:[s.mine,s.theirs],
  deck,discard:[...(s.knownDiscard||[])],random,seat:0,turn:1,trades:0,
  eligible:s.canTrade===false?[]:(s.tradeSlots||[]).filter(i=>!s.freshSlots?.includes(i))};
}
function deal(rules,random){
 const deck=mix(Array.from({length:56},(_,i)=>(i+1)%14),random);
 const starter=1+Math.floor(random()*13);
 deck.splice(deck.indexOf(starter),1);
 const me=[],opp=[];
 for(let i=0;i<4;i++){me.push(deck.pop());opp.push(deck.pop())}
 return start({board:[starter],jokers:[],me,opp,mine:0,theirs:0,rules:rules.id,tradeSlots:[0,1,2,3]},deck,random);
}
function observe(g){
 const t=g.seat;
 return {rules:g.rules.id,board:[...g.board],jokers:[...g.jokers],me:[...g.hands[t]],opp:[...g.hands[1-t]],
  mine:g.scores[t],theirs:g.scores[1-t],deckCount:g.deck.length,knownDiscard:[...g.discard],
  tradedThisTurn:g.trades>0,tradeSlots:[...g.eligible],canTrade:g.eligible.length>0};
}
function legal(s){
 if(s.board.length===13)return [];
 const moves=[],rules=profile(s.rules);
 for(const [slot,r] of s.me.entries()){
  if(r===0){
   for(let k=1;k<=13;k++)if(!s.board.includes(k))moves.push({kind:'wild',rank:k,slot,points:points(s.board,k)});
  }else if(r!=null){
   if(!s.board.includes(r))moves.push({kind:'play',rank:r,slot,points:points(s.board,r)});
   else if(s.jokers.includes(r))moves.push({kind:'steal',rank:r,slot,points:rules.steal});
  }
 }
 if(!moves.length)moves.push({kind:'pass',rank:null,points:0});
 if(s.canTrade&&s.mine>0&&(s.deckCount!==0||rules.recycle))
  for(const slot of s.tradeSlots||[])if(s.me[slot]!=null&&!s.freshSlots?.includes(slot))
   moves.push({kind:'trade',rank:s.me[slot],slot,points:-1});
 return moves;
}
function draw(g,h){
 if(!g.deck.length&&g.rules.recycle&&g.discard.length){
  g.deck.push(...mix(g.discard,g.random));g.discard.length=0;
 }
 if(g.deck.length)h.push(g.deck.pop());
}
// Callers select a legal action from the current observation. Remove and append
// so the relative order and eligibility of every surviving card are preserved.
function apply(g,a){
 const t=g.seat,h=g.hands[t],r=a.rank;
 if(g.board.length===13)throw Error('Game already ended');
 if(a.kind==='pass'){
  if(h.some(r=>r!=null&&(r===0||!g.board.includes(r)||g.jokers.includes(r))))throw Error('Hand still has a play');
  g.discard.push(...h);h.length=0;
  for(let i=0;i<4;i++)draw(g,h);
 }else{
  const card=a.kind==='wild'?0:r,slot=a.slot??h.indexOf(card);
  if(slot<0||h[slot]!==card)throw Error('Card position changed');
  if(a.kind==='trade'){
   if(!g.eligible.includes(slot)||g.scores[t]<1||(!g.rules.recycle&&!g.deck.length))throw Error('Illegal exchange');
   g.discard.push(h.splice(slot,1)[0]);g.scores[t]--;g.trades++;draw(g,h);
   g.eligible=g.eligible.filter(i=>i!==slot).map(i=>i>slot?i-1:i);
   return;
  }
  if(!Number.isInteger(r)||r<1||r>13||
     (a.kind==='steal'?!g.jokers.includes(r):!['play','wild'].includes(a.kind)||g.board.includes(r)))throw Error('Illegal placement');
  h.splice(slot,1);
  if(a.kind==='steal'){
   g.jokers.splice(g.jokers.indexOf(r),1);h.push(0);g.scores[t]+=g.rules.steal;
  }else{
   g.scores[t]+=points(g.board,r);g.board.push(r);
   if(a.kind==='wild')g.jokers.push(r);
   if(g.board.length!==13||g.rules.finalRefill)draw(g,h);
  }
 }
 g.seat=1-t;g.turn++;g.trades=0;g.eligible=g.hands[1-t].map((_,i)=>i);
}
const api={client,web,profile,points,mix,unseen,start,deal,observe,legal,apply};
globalThis.portauRules=api;
if(typeof module!=='undefined')module.exports=api;
})();
