/* Forecast conditional on the observed opening and subsequent draws. Plan
   paid exchanges up to the end of this turn. Recompute replies from the current hand. */
(()=>{
'use strict';
const R=globalThis.portauRules||(typeof require==='function'&&require('./rules.js'));
const F=globalThis.portauForecast||(typeof require==='function'&&require('./forecast.js'));
const D=globalThis.portauObservedDealer||(typeof require==='function'&&require('./observed-dealer.js'));
const id='sequence-dealer-v1';
const empty=()=>({win:0,draw:0,loss:0,delta:0,samples:0});
const compare=F.compareOutcomes;
function add(out,x,p){
 for(const k of ['win','draw','loss','delta'])out[k]+=x[k]*p;
 out.samples+=x.samples;
}
// All search state is local to one observation. Only consume cards on
// which every remaining candidate agrees. Never assume a reshuffle order.
function commonDraws(rows){
 const prefix=rows[0].draws.slice();
 const divergence=prefix.findIndex((r,i)=>rows.some(row=>row.draws[i]!==r));
 if(divergence>=0)prefix.length=divergence;
 return prefix;
}
function defend(s,rows,actions,limit,mode,search){
 if(!actions||limit<2)return actions;
 const prefix=commonDraws(rows);
 if(!prefix.length)return actions;
 const root=R.start(s,prefix.reverse(),null),horizon=search?.horizon??(s.board.length>=10?Infinity:2);
 const late=horizon===Infinity;
 const memo=new Map(),unknown={lo:-1,hi:1},fixed=n=>({lo:n,hi:n});
 const mask=h=>h.reduce((m,r)=>m|1<<r,0);
 const complete=rows.every(r=>r.draws.length===prefix.length);
 let remaining=limit-1;
 function step(g,a){
  const last=g.board.length===12&&(a.kind==='play'||a.kind==='wild');
  if(g.deck.length<(last||a.kind==='steal'?0:a.kind==='pass'?4:1))return unknown;
  const next={...g,board:g.board.slice(),jokers:g.jokers.slice(),hands:g.hands.map(h=>h.slice()),
   scores:g.scores.slice(),deck:g.deck.slice(),discard:[]};
  R.apply(next,a);
  return visit(next);
 }
 function visit(g){
  const gaps=13-g.board.length,d=g.scores[0]-g.scores[1];
  // Either player can decline all paid draws. Each gap pays at most 7.
  if(!gaps||Math.abs(d)>7*gaps)return fixed(Math.sign(d));
  const us=g.seat===0,board=mask(g.board),wild=mask(g.jokers);
  // Filled natural ranks stay dead until a reshuffle. Preserve positions
  // for the suggested follow-up, and keep every live rank distinct.
  const card=r=>board&1<<r&&!(wild&1<<r)?-1:r;
  const position=[g.seat,board,wild,g.deck.length,mask(g.eligible),...g.scores,
   ...g.hands[0].map(card),...g.hands[1].map(card)].join('.');
  const k=late?position:g.turn+'|'+position;
  if(search?.solved.has(position))return search.solved.get(position);
  if(memo.has(k))return memo.get(k);
  if(--remaining<0||search&&(search.expired||performance.now()>=search.deadline)){
   if(search)search.expired=true;
   return unknown;
  }
  const visible=R.observe(g);
  if(us&&s.canTrade===false)visible.canTrade=false;
  if(g.turn>horizon){
   // After both turns, estimate the leaf using the known remaining stock.
   if(!complete)return unknown;
   const discard=R.unseen(visible,g.deck);
   if(!discard)return unknown;
   const result=F.run({...visible,knownDiscard:discard},g.deck.slice(),null,mode,F.rng(17),D.policies[0],s.canTrade!==false);
   const leaf=result?{...unknown,estimate:Math.sign(result[0]-result[1])}:unknown;
   memo.set(k,leaf);return leaf;
  }
  const choose=us?Math.max:Math.min,initial=us?-1:1;
  let lo=initial,hi=initial,estimate=initial,best;
  const seen=new Set();
  const preferred=search?.order.get(position);
  const priority=a=>preferred&&a.kind===preferred.kind&&a.slot===preferred.slot&&a.rank===preferred.rank?10:a.points;
  for(const a of R.legal(visible).sort((a,b)=>priority(b)-priority(a))){
   const tag=a.kind+card(a.rank);
   if(seen.has(tag))continue;
   seen.add(tag);
   const v=step(g,a),score=v.lo===v.hi?v.lo:v.estimate;
   if(!best||(us?v.lo>lo:v.hi<hi)||(!late&&score!==undefined&&
      (us?v.lo===lo&&score>estimate:v.hi===hi&&score<estimate)))best=a;
   lo=choose(lo,v.lo);hi=choose(hi,v.hi);
   estimate=score===undefined||estimate===undefined?undefined:choose(estimate,score);
   if(us?lo===1:hi===-1)break;
   // An extreme estimate settles the two-turn comparison only.
   // Leave the unexplored side of the proof interval open.
   if(!late&&estimate===(us?1:-1)){
    if(us)hi=1;else lo=-1;
    break;
   }
  }
  const value={lo,hi,estimate,best};
  if(remaining>=0&&!search?.expired){
   memo.set(k,value);
   if(search){
    search.order.set(position,best);
    if(lo===hi)search.solved.set(position,value);
   }
  }
  return value;
 }
 const values=actions.map(a=>step(root,a));
 const estimated=!late&&!search?.expired&&values.every(v=>v.lo===v.hi||v.estimate!==undefined);
 if(search)search.estimated=estimated;
 for(const [i,a] of actions.entries()){
  const v=values[i];
  if(v.lo===v.hi)a.solved=true;
  if(a.guarantee&&!(a.guarantee==='draw'&&v.lo===1))continue;
  if(v.lo>=0||v.hi===-1)delete a.replyEstimate;
  if(v.lo===1)a.guarantee='win';
  else if(v.lo===0)a.guarantee='draw';
  else if(v.hi===-1)a.guarantee='loss';
  else if(estimated)a.replyEstimate=v.estimate;
  if(a.kind==='trade'&&(a.guarantee||estimated)){
   if(v.best){
    const {kind,rank,slot}=v.best;
    const hand=s.me.filter((_,j)=>j!==a.slot).concat(prefix.at(-1));
    a.follow=[{draw:prefix.at(-1),probability:1,kind,rank:kind==='trade'?hand[slot]:rank,slot}];
   }else delete a.follow;
  }
 }
 const rank=a=>({win:3,draw:2,loss:-2}[a.guarantee]??a.replyEstimate??0);
 return actions.sort((a,b)=>rank(b)-rank(a)||compare(a,b));
}
// Near the end, enumerate responses under each dealer profile instead of
// sampling coins. A profile remains hidden. Its probability is updated only
// when a visible move would distinguish it. A divergent draw, reshuffle or
// excessive tree discards the whole search and uses weighted rollouts.
function endgame(s,rows,limit){
 const prefix=commonDraws(rows),memo=new Map(),stop=Symbol('limit');
 const margin=s.mine-s.theirs;
 const mask=h=>h.reduce((m,r)=>m|1<<r,0);
 function after(g,a,weights){
  const last=g.board.length===12&&(a.kind==='play'||a.kind==='wild');
  const needed=last||a.kind==='steal'?0:a.kind==='pass'?4:1;
  if(g.deck.length<needed)throw stop;
  const next={...g,board:g.board.slice(),jokers:g.jokers.slice(),hands:g.hands.map(h=>h.slice()),
   scores:g.scores.slice(),deck:g.deck.slice(),discard:[]};
  R.apply(next,a);
  if(last){
   const d=next.scores[0]-next.scores[1];
   return {win:+(d>0),draw:+(d===0),loss:+(d<0),delta:d-margin,samples:0};
  }
  return visit(next,weights);
 }
 function visit(g,weights,root=false){
  const k=[g.seat,g.trades,mask(g.eligible),mask(g.board),mask(g.jokers),g.deck.length,
   ...g.scores,...g.hands[0],...g.hands[1],...weights].join('.');
  if(memo.has(k))return memo.get(k);
  if(--limit<0)throw stop;
  const visible=R.observe(g);
  let value;
  if(g.seat===1){
   const {best,discard}=D.choices(visible);
   const p=D.profiles.map(profile=>discard?D.probability(best,g.trades,profile):0);
   value=empty();
   for(const action of [best,discard]){
    if(!action)continue;
    const mass=weights.map((w,i)=>w*(action===best?1-p[i]:p[i]));
    const chance=mass.reduce((a,b)=>a+b,0);
    if(chance)add(value,after(g,action,mass.map(v=>v/chance)),chance);
   }
  }else{
   if(s.canTrade===false)visible.canTrade=false;
   const legal=R.legal(visible);
   if(!root&&g.board.length===12){
    const close=legal.find(a=>(a.kind==='play'||a.kind==='wild')&&visible.mine+a.points>visible.theirs);
    if(close){
     const result={...close,...after(g,close,weights)};
     memo.set(k,result);return result;
    }
   }
   const seen=new Set(),actions=[];
   for(const a of legal){
    const tag=a.kind+a.rank;
    if(a.kind!=='trade'&&seen.has(tag))continue;
    seen.add(tag);
    const child=after(g,a,weights),score=empty();
    add(score,child,1);
    if(root&&a.kind==='trade')score.follow=[{draw:g.deck.at(-1),probability:1,kind:child.kind,rank:child.rank,slot:child.slot}];
    if(root&&g.board.length===12&&(a.kind==='play'||a.kind==='wild'))
     Object.assign(score,{exact:true,end:[s.mine+a.points,s.theirs],line:[{kind:a.kind,rank:a.rank,points:a.points}]});
    actions.push({...a,...score,enumerated:true});
   }
   actions.sort(compare);
   if(root)return actions;
   value=actions[0];
  }
  memo.set(k,value);
  return value;
 }
 try{return visit(R.start(s,prefix.reverse(),null),D.profiles.map(()=>1/D.profiles.length),true)}
 catch(error){if(error!==stop)throw error;return null}
}
function forecast(s,info,{rounds=6,endgameLimit=2400}={}){
 if(!Number.isInteger(rounds)||rounds<1||!Number.isInteger(endgameLimit)||endgameLimit<0)throw Error('Invalid rollout or endgame budget');
 if(info?.status!=='matched'||!info.playerTurn||!info.candidates?.length||s.board.length>=13||
    R.profile(s.rules)!==R.client)return null;
 const rows=info.candidates.map(({draws,weight},i)=>({draws,weight,i,discard:R.unseen(s,draws)}));
 if(rows.some(r=>!r.discard||r.draws.length!==47-info.offset||!r.draws.length||!(r.weight>0)))return null;
 const options={...s,tradeSlots:(s.tradeSlots||[]).filter(i=>i<info.eligible&&!s.freshSlots?.includes(i)),freshSlots:[]};
 const margin=s.mine-s.theirs,cache=new Map();
 const model=globalThis.portauWeights;
 const mode=model&&(!model.format||model.format==='margin32-v1'&&model.rules_version===R.client.id)?2:1;
 const rank=actions=>defend(options,rows,actions,endgameLimit,mode);
 if(s.board.length>=10&&endgameLimit){
  const actions=endgame(options,rows,endgameLimit);
  if(actions)return rank(actions);
 }
 // Use the same dealer coins for competing actions. The no-paid scenario
 // is deterministic until the initial stock runs out. Profiles have equal
 // weight regardless of the number of trials and the number of seed matches.
 const coins=F.rng(0x41b35^s.board.reduce((m,r)=>m|1<<r,0));
 const scenarios=D.policies.flatMap((dealer,i)=>{
  const n=i===0&&rows[0].draws.length>=24?1:rounds;
  return Array.from({length:n},()=>({dealer,seed:coins()*4294967296|0,weight:1/(n*D.policies.length)}));
 });
 function finish(state,group,a,total){
  const out=empty();
  if(state.board.length===12&&(a.kind==='play'||a.kind==='wild')){
   const end=[state.mine+a.points,state.theirs],d=end[0]-end[1];
   return {...out,win:+(d>0),draw:+(d===0),loss:+(d<0),delta:d-margin,
    exact:true,end,line:[{kind:a.kind,rank:a.rank,points:a.points}]};
  }
  for(const row of group){
   const deck=row.draws.slice().reverse(),start={...state,knownDiscard:row.discard};
   for(const {dealer,seed,weight} of scenarios){
    const result=F.run(start,deck.slice(),a,mode,F.rng(seed),dealer,s.canTrade!==false);
    if(!result)return null;
    const d=result[0]-result[1],p=weight*row.weight/total;
    out.win+=p*+(d>0);out.draw+=p*+(d===0);out.loss+=p*+(d<0);
    out.delta+=p*(d-margin);out.samples++;
   }
  }
  return out;
 }
 function plan(state,group){
  // The order of removing a subset of original cards doesn't change the
  // surviving hand or the observed draw prefix. Reuse that subtree.
  const k=[group.map(x=>x.i).join(','),state.me.join(','),state.mine,state.tradeSlots.join(',')].join('|');
  if(cache.has(k))return cache.get(k);
  const seen=new Set(),actions=[],total=group.reduce((n,r)=>n+r.weight,0);
  for(const a of R.legal(state)){
   if(a.kind!=='trade'){
    const key=a.kind+a.rank;
    if(seen.has(key))continue;
    seen.add(key);
    const score=finish(state,group,a,total);
    if(!score)return null;
    actions.push({...a,...score});
    continue;
   }
   if(!group[0].draws.length)continue;
   // The next choice can depend on the rank just revealed. It cannot
   // depend on which of two still indistinguishable decks is the true one.
   const branches=new Map();
   for(const row of group){
    const draw=row.draws[0];
    if(!branches.has(draw))branches.set(draw,[]);
    branches.get(draw).push({...row,draws:row.draws.slice(1),discard:[...row.discard,a.rank]});
   }
   const score=empty(),follow=[];
   for(const [draw,next] of branches){
    const g=R.start(state,[draw],null);
    R.apply(g,a);
    const after=R.observe(g);
    after.deckCount=next[0].draws.length;
    const best=plan(after,next)?.[0];
    if(!best)return null;
    const p=next.reduce((n,r)=>n+r.weight,0)/total;
    add(score,best,p);
    follow.push({draw,probability:p,kind:best.kind,rank:best.rank,slot:best.slot});
   }
   actions.push({...a,...score,follow});
  }
  cache.set(k,actions.sort(compare));
  return actions;
 }
 return rank(plan(options,rows));
}
// Each pass uses a fresh horizon-dependent cache. Exact results and move
// ordering survive across passes, but only within this observation.
function deepen(s,info,initial,publish,budget){
 if(!initial?.length||info?.status!=='matched'||!info.playerTurn||!info.candidates?.length)return;
 const rows=info.candidates,prefix=commonDraws(rows);
 if(!prefix.length||initial[0].guarantee==='win'||initial.every(a=>a.solved))return;
 const start=performance.now(),gaps=13-s.board.length;
 const ms=budget??Math.min(1800,600+80*s.board.length+25*initial.length);
 const options={...s,tradeSlots:(s.tradeSlots||[]).filter(i=>i<info.eligible&&!s.freshSlots?.includes(i)),freshSlots:[]};
 const search={solved:new Map(),order:new Map(),deadline:start+ms,expired:false};
 let actions=initial;
 function pass(horizon,deadline){
  search.deadline=deadline;search.expired=false;search.horizon=horizon;
  const next=actions.map(a=>({...a}));
  defend(options,rows,next,120000,globalThis.portauWeights?2:1,search);
  const improved=next.some(a=>a.guarantee&&!actions.some(b=>b.kind===a.kind&&b.rank===a.rank&&b.slot===a.slot&&b.guarantee===a.guarantee));
  if(improved||search.estimated){
   actions=next;
   publish(actions,search.expired||!Number.isFinite(horizon)?null:horizon);
  }
  return actions[0].guarantee==='win'||actions.every(a=>a.solved);
 }
 // Reserve time for a terminal proof even when the next layer is too wide.
 const cutoff=start+ms*(gaps<=3 ? .25 : .65);
 if(rows.every(r=>r.draws.length===prefix.length)){
  for(let depth=4;depth<=gaps+prefix.length&&performance.now()<cutoff;depth+=2){
   if(pass(depth,cutoff))return;
   if(search.expired)break;
  }
 }
 if(performance.now()<start+ms)pass(Infinity,start+ms);
}
const api={id,forecast,deepen};
globalThis.portauSequencePolicy=api;
if(typeof module!=='undefined')module.exports=api;
})();
