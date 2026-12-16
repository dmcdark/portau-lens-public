'use strict';
const assert=require('node:assert/strict');
const R=require('../dist/rules.js'),F=require('../dist/forecast.js'),S=require('../dist/sequence.js');
const D=require('../dist/discard.js');
const {deal,screen}=require('./deal.cjs');
const sorted=a=>a.slice().sort((a,b)=>a-b);
const slots=[0,1,2,3];
const base={board:[1,5,10],jokers:[5],me:[2,2,2,2],opp:[5,1,10,7],mine:5,theirs:4,canTrade:true,tradeSlots:slots};
const act=(g,kind,slot,rank)=>{
 const a=R.legal(R.observe(g)).find(a=>a.kind===kind&&(slot==null||a.slot===slot)&&(rank==null||a.rank===rank));
 assert(a,kind);R.apply(g,a);
};
{
 const s={...base,knownDiscard:[0,0,0,5,5],deckCount:21};
 const d=F.pool(s);
 assert.equal(d.length,40);
 assert(!d.includes(2)&&!d.includes(0));
 assert.deepEqual(d.filter(x=>x===0||x===5),[5]);
 const rng=F.rng(426),original=structuredClone(s);
 for(let i=0;i<100;i++){
  const {state,deck}=F.partition(s,d,rng);
  assert.equal(deck.length,21);assert.equal(state.knownDiscard.length,24);
  assert.deepEqual(sorted(deck.concat(state.knownDiscard)),R.unseen(s));
  assert.deepEqual(sorted(deck),R.unseen(s,state.knownDiscard));
  const g=R.start(state,deck,rng);
  act(g,'trade',1);
  assert.equal(g.discard.at(-1),2);
  assert.equal(g.deck.length,20);
  assert.deepEqual(sorted(g.deck),R.unseen(R.observe(g),g.discard));
 }
 assert.deepEqual(s,original);
 assert.equal(R.unseen(s,[2]),null);
 assert.throws(()=>F.partition({...s,deckCount:41},d,rng));
 assert.throws(()=>F.pool({...s,knownDiscard:[2]}));
 assert.deepEqual(D.attach(s,{known:[2],deckCount:8}),base);
 const noStock={...base,knownDiscard:R.unseen(base),deckCount:0};
 assert.equal(F.pool(noStock).length,0);
 assert(F.forecastPortau(noStock,{samples:20}).every(a=>Number.isFinite(a.delta)&&!a.unresolved));
}
{
 const s={...base,me:[2,2,4,3]},g=R.start(s,[8,9,2],F.rng(1));
 const tracker=D.createTracker({ordered:false}),f=()=>screen(g,0);
 const first=f();
 assert(!tracker.observe(first).pile.complete);
 act(g,'trade',0);
 const next=f(),q=tracker.observe(next);
 assert.deepEqual(q.pile.known,[2]);
 assert.equal(q.pile.count,null);assert.equal(q.pile.deckCount,null);
 assert.deepEqual(tracker.observe(next),q);
 q.pile.known.push(13);
 assert.deepEqual(tracker.observe(next).pile.known,[2]);
 assert.equal(tracker.observe({...next,uncertain:['me1']}).pile,null);
 const correction=structuredClone(next);correction.state.me[2]=12;
 assert.equal(tracker.observe(correction).pile,null);
 act(g,'trade',0);
 const third=f();
 assert.deepEqual(tracker.observe(third).pile.known,[2,2]);
 assert.deepEqual(D.infer([first,third],{ordered:false}).pile.known,[2,2]);
 first.recommendation={kind:'trade',rank:4};
 first.actual_action={kind:'pass'};
 first.discard_history={observed:[0,0],complete:true};
 assert.deepEqual(D.infer([first,next,third]).pile.known,[2,2]);
 act(g,'play',0);
 assert.deepEqual(tracker.observe(f()).pile.known,[2,2]);
 act(g,'steal',0);
 assert.equal(g.hands[1].at(-1),0);
 assert.deepEqual(tracker.observe(f()).pile.known,[2,2]);
 assert.deepEqual(tracker.observe(screen(deal(542),0)).pile.known,[]);
}
{
 const start={...base,jokers:[],me:[1,1,5,10]};
 for(let left=0;left<=4;left++){
  const deck=[2,3,4,6].slice(0,left);
  const discard=R.unseen(start,deck);
  const g=R.start({...start,knownDiscard:discard},deck.slice().reverse(),F.rng(39));
  const before=screen(g,0);
  act(g,'pass');
  assert.deepEqual(g.hands[0].slice(0,left),deck);
  assert.equal(g.discard.length,left===4?discard.length+4:0);
  assert.deepEqual(sorted(g.deck),R.unseen(R.observe(g),g.discard));
  const step=D.transition(S.frame(before),S.frame(screen(g,0)));
  assert.equal(step.draws,4);assert.deepEqual(step.discard,start.me);
 }
 // A joker stays on the board until taken with a natural card.
 const g=R.start({...start,me:[0,1,5,10],opp:[7,3,4,6]},[9,8],F.rng(80));
 const frames=[screen(g,0)];
 act(g,'wild',0,7);
 frames.push(screen(g,0));
 act(g,'steal',0,7);
 frames.push(screen(g,0));
 assert.deepEqual(g.deck,[9]);assert.deepEqual(g.discard,[]);
 assert.deepEqual(D.infer(frames,{ordered:false}).pile.known,[]);
}
{
 const frame=S.frame(screen(deal(357392),0));
 const s={me:frame.hands[0],opp:frame.hands[1],board:frame.board,jokers:frame.jokers};
 const a=R.unseen(s,[3,3,0]),b=R.unseen(s,[3,3,3]);
 const pile=D.fromStock(frame,[{draws:a,weight:8},{draws:b,weight:1}]);
 assert.deepEqual(pile.known,[3,3]);
 assert.equal(pile.count,3);assert.equal(pile.deckCount,44);assert(!pile.complete);
 const input=D.attach(s,pile);
 const sample=F.partition(input,F.pool(input),F.rng(12));
 assert.equal(sample.deck.length,44);assert.equal(sample.state.knownDiscard.length,3);
 assert.equal(D.fromStock(frame,[{draws:a},{draws:b.slice(1)}]),null);
}
{
 const g=deal(357392),entries=[screen(g,0)];
 for(const [kind,rank] of [['play',2],['play',5],['trade',4],['play',6],['trade',7],['trade',7],['play']]){
  act(g,kind,null,rank);entries.push(screen(g,0));
 }
 const q=D.infer(entries);
 assert.deepEqual(q.pile.known,[4,7,7]);
 assert.equal(q.pile.count,3);assert.equal(q.pile.deckCount,40);
 assert(q.pile.complete);
 const sparse=D.infer([entries[0],entries[2],entries[4],entries[7]]);
 assert.deepEqual(sparse.pile,q.pile);
 assert.deepEqual(D.infer(entries,{ordered:false}).pile.known,q.pile.known);
 assert.equal(D.infer([...entries,entries[0]]).pile.count,0);
}
{
 // A single image can span the end of the stock and multiple exchanges.
 // The first K has been recycled. The old 6 and 4 are newly discarded,
 // but the intermediate order cannot be reconstructed from the last frame.
 const g=deal(21),frames=[];
 for(let i=0;i<=51;i++){
  frames.push(screen(g,0));
  if(i===51)break;
  const legal=R.legal(R.observe(g));
  R.apply(g,legal.find(a=>a.kind==='trade')||legal[0]);
 }
 const exact=D.infer(frames),gap=D.infer([...frames.slice(0,49),frames[51]]);
 assert.equal(exact.status,'recycled');assert.equal(gap.status,'recycled');
 assert.equal(exact.pile.deckCount,34);assert.equal(gap.pile.deckCount,34);
 assert.deepEqual(exact.pile.known,[4,6]);assert(exact.pile.complete);
 assert.deepEqual(gap.pile.known,[]);assert(!gap.pile.complete);assert.equal(gap.pile.count,2);
 assert.equal(D.infer(frames.slice(0,49)).status,'exhausted');
}
// Neither mode may report a discard that is actually in the live stock.
const rng=F.rng(298142),pick=xs=>xs[Math.floor(rng()*xs.length)];
let checked=0,refills=0,crossing=0;
for(let i=0;i<100;i++){
 const g=deal(Math.floor(1000000*rng())),all=D.createTracker(),visible=D.createTracker({ordered:false});
 const late=D.createTracker({ordered:false});
 let mixed=false;
 for(let n=0;g.board.length<13;n++){
  assert(n<220);
  const frame=screen(g,i%2);
  assert(D.minimumStock(S.frame(frame))<=g.deck.length);
  for(const tracker of [all,visible]){
   const q=tracker.observe(frame);
   assert(q.pile.complete);
   assert.deepEqual(q.pile.known,sorted(g.discard));
   assert.equal(q.pile.deckCount,g.deck.length);
   if(mixed){assert.equal(q.status,'recycled');assert.deepEqual(q.preview,[])}
   checked++;
  }
  if(n>=5&&g.seat===i%2){
   const q=late.observe(frame),left=g.discard.slice();
   for(const r of q.pile?.known||[]){
    const at=left.indexOf(r);assert(at>=0);left.splice(at,1);
   }
  }
  const moves=R.legal(R.observe(g)),trades=moves.filter(a=>a.kind==='trade');
  const before=g.deck.length;
  const a=trades.length&&rng()<(i%4<2?.98:.31)?pick(trades):pick(moves.filter(m=>m.kind!=='trade'));
  R.apply(g,a);
  if(g.deck.length>before){
   mixed=true;refills++;
   if(a.kind==='pass'&&before)crossing++;
  }
 }
}
assert(refills>0&&crossing>0);
console.log('PASS',checked,'discard observations, partial histories, stock conservation and',refills,'reshuffles');
