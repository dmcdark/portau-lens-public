/* Local, rank-only hypothesis for the client shuffle. The tracker accepts
   observations, never a predicted move, a seed or a saved prediction. */
(()=>{
'use strict';
const R=globalThis.portauRules||(typeof require==='function'&&require('./rules.js'));
const initial=Uint8Array.from({length:56},(_,i)=>i<52?i%13+1:0);
// Both the product and the modulus round to binary32. The latter becomes
// 2^31, so taking its remainder is equivalent to keeping the low 31 bits.
const step=x=>Math.fround(x*48271)&0x7fffffff;
const code=h=>((h[0]*14+h[1])*14+h[2])*14+h[3];
function key(starter,a,b){
 const x=code(a),y=code(b);
 return (starter*38416+Math.min(x,y))*38416+Math.max(x,y);
}
let index;
function prepare(){
 if(index)return;
 // Seeds sharing the first pick and second state have identical shuffles.
 // Collapse those first, so only ~50k complete deals have to be generated.
 const pairs=new Map();
 for(let seed=0;seed<1000000;seed++){
  const x=step(seed),k=step(x)*64+x%56;
  pairs.set(k,(pairs.get(k)||0)+1);
 }
 const groups=new Map(),pool=new Uint8Array(56),cards=new Uint8Array(56);
 for(const [pair,weight] of pairs){
  let x=Math.floor(pair/64);
  pool.set(initial);
  for(let i=0;i<56;i++){
   if(i>=2)x=step(x);
   const j=i===0?pair%64:x%(56-i);
   cards[i]=pool[j];pool[j]=pool[55-i];
  }
  let pos=8;
  while(!cards[pos])pos++;
  const k=key(cards[pos],[cards[0],cards[2],cards[4],cards[6]],[cards[1],cards[3],cards[5],cards[7]]);
  // Only remove the starter. Skipped jokers remain at the top of the deck.
  cards.copyWithin(9,8,pos);
  const tail=String.fromCharCode(...cards.subarray(9));
  let rows=groups.get(k);
  if(!rows)groups.set(k,rows=[]);
  const prior=rows.find(row=>row.tail===tail);
  if(prior)prior.weight+=weight;
  else rows.push({tail,weight});
 }
 index=groups;
}
function lookup(starter,me,opp){
 prepare();
 return (index.get(key(starter,me,opp))||[]).map(({tail,weight})=>
  ({draws:Array.from(tail,c=>c.charCodeAt(0)),weight})).sort((a,b)=>b.weight-a.weight);
}
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const subset=(a,b)=>a.every(v=>b.includes(v));
const equal=(a,b)=>a.length===b.length&&subset(a,b);
const sameFrame=(a,b)=>same(a.scores,b.scores)&&equal(a.board,b.board)&&equal(a.jokers,b.jokers)&&
 same(a.hands[0],b.hands[0])&&same(a.hands[1],b.hands[1]);
function frame(row){
 const s=row?.state,z=[row?.scores?.player,row?.scores?.dealer];
 if(row?.uncertain?.length||!s||!z.every(v=>Number.isInteger(v)&&v>=0)||
    ![s.board,s.jokers,s.me,s.opp].every(Array.isArray)||s.me.length!==4||s.opp.length!==4||
    !s.board.length||s.board.includes(0)||!subset(s.jokers,s.board)||
    [s.board,s.jokers].some(h=>new Set(h).size!==h.length))return null;
 const n=Array(14).fill(0);
 for(const r of [...s.board,...s.me,...s.opp])if(!Number.isInteger(r)||r<0||r>13)return null;
 for(const r of [...s.board.map(r=>s.jokers.includes(r)?0:r),...s.me,...s.opp])if(++n[r]>4)return null;
 return {scores:z,board:s.board,jokers:s.jokers,hands:[s.me,s.opp]};
}
// If capture began just after the opening play(s), undo up to one ordinary
// placement per player. Neither player could have paid before scoring.
function early(f){
 const n=f.board.length-1;
 if(n===0){
  if(f.jokers.length||f.scores.some(Boolean))return [];
  return lookup(f.board[0],...f.hands).map(row=>({...row,offset:0,turns:[0,5]}));
 }
 if(n>2||!f.scores.includes(2))return [];
 const seen=new Map(),out=[];
 function undo(board,hands,seat,left,draws){
  if(!left){
   if(f.jokers.includes(board[0]))return;
   const k=key(board[0],...hands);
   for(const row of lookup(board[0],...hands)){
    if(!draws.every((r,i)=>r===row.draws[i]))continue;
    const id=k+'|'+row.draws.join(',');
    const turn=(n===1?seat:1-seat)*5;
    if(!seen.has(id)){
     const entry={...row,offset:n,turns:[]};
     seen.set(id,entry);out.push(entry);
    }
    const {turns}=seen.get(id);
    if(!turns.includes(turn))turns.push(turn);
   }
   return;
  }
  const h=hands[seat];
  for(const r of board){
   const before=board.filter(x=>x!==r);
   if(R.points(before,r)!==f.scores[seat])continue;
   const card=f.jokers.includes(r)?0:r;
   for(let i=0;i<4;i++){
    const original=h.slice(0,3);
    original.splice(i,0,card);
    const old=hands.slice();old[seat]=original;
    undo(before,old,1-seat,left-1,[h[3],...draws]);
   }
  }
 }
 for(const seat of [0,1])if(n===2||f.scores[1-seat]===0)undo(f.board,f.hands,seat,n,[]);
 return out;
}
const slots=[0,1,2,3];
// Replay a bounded gap between stable observations. A placement consumes
// one card, an exchange one, a retrieval none, and a forced redraw four.
// Each path has the same prior as its source deck, even with duplicate ranks.
function advance(from,to,rows){
 if(!subset(from.board,to.board)||to.jokers.some(r=>from.board.includes(r)&&!from.jokers.includes(r)))return [];
 if(to.board.length-from.board.length>3)return null;
 const bounds=new Map(),out=[];
 function maxGain(board){
  const todo=to.board.filter(r=>!board.includes(r));
  if(!todo.length)return 0;
  const k=todo.join(',');
  if(!bounds.has(k))bounds.set(k,Math.max(...todo.map(r=>R.points(board,r)+maxGain([...board,r]))));
  return bounds.get(k);
 }
 const maxActions=12;
 let budget=5000;
 for(const row of rows){
  const found=new Map(),visited=new Set(),last=row.draws.length;
  function walk(g,depth){
   if(budget<0)return;
   if(sameFrame(g,to)){
    const offset=last-g.deck.length;
    if(!found.has(offset))found.set(offset,new Set());
    found.get(offset).add(g.seat*5+g.trades);
    return;
   }
   if(depth>=maxActions||!g.deck.length&&g.jokers.length===0)return;
   const gain=maxGain(g.board),cost=g.scores[0]+g.scores[1]+gain-to.scores[0]-to.scores[1];
   if(cost<0||g.scores.some((v,i)=>v+gain<to.scores[i]))return;
   // Every unfilled target adds at least two points. Excess points must
   // be spent on trades. Those actions draw one card, not a full hand.
   const moves=to.board.length-g.board.length,steps=maxActions-depth;
   const d0=g.scores[0]-to.scores[0],d1=g.scores[1]-to.scores[1];
   const minTrades=Math.max(0,d0,d1,d0+d1+2*moves);
   if(moves+minTrades>steps)return;
   const latest=4*steps-3*(moves+minTrades);
   for(const t of [0,1]){
    if(g.scores[t]===to.scores[t]&&same(g.hands[t],to.hands[t]))continue;
    // Every action appends a card. Only a retrieved joker can arrive
    // without being present in the still-reachable part of the stock.
    const end=to.hands[t][3];
    if(end&&!g.deck.includes(end,-latest))return;
    // With board and score settled, only a forced redraw can change this
    // hand. That requires every card to be blocked.
    if(!gain&&g.jokers.length===to.jokers.length&&g.scores[t]===to.scores[t]&&
       g.hands[t].some(r=>!g.board.includes(r)||g.jokers.includes(r)))return;
   }
   const id=[g.seat,g.trades,g.deck.length,...g.scores,code(g.hands[0]),code(g.hands[1]),
    g.board.reduce((m,r)=>m|1<<r,0),g.jokers.reduce((m,r)=>m|1<<r,0)].join('.');
   if(visited.has(id))return;
   visited.add(id);budget--;
   for(const a of R.legal(R.observe(g))){
    if(a.kind==='trade'&&!cost||a.kind==='steal'&&to.jokers.includes(a.rank))continue;
    if((a.kind==='play'||a.kind==='wild')&&(!to.board.includes(a.rank)||a.kind==='play'&&to.jokers.includes(a.rank)))continue;
    if(g.deck.length<(a.kind==='steal'?0:a.kind==='pass'?4:1))continue;
    const next={...g,board:g.board.slice(),jokers:g.jokers.slice(),hands:g.hands.map(h=>h.slice()),
     scores:g.scores.slice(),deck:g.deck.slice(),discard:[]};
    R.apply(next,a);
    walk(next,depth+1);
   }
  }
  for(const turn of row.turns){
   const trades=turn%5;
   walk({...from,seat:turn>=5?1:0,trades,eligible:slots.slice(0,4-trades),
    rules:R.client,turn:1,discard:[],deck:row.draws.slice(row.offset).reverse()},0);
  }
  if(budget<0)return null;
  // Without a unique cursor, a single shuffled deck could receive its
  // weight twice. Abstain instead of guessing how many cards were drawn.
  if(found.size>1)return null;
  for(const [offset,turns] of found)out.push({...row,offset,turns:[...turns]});
 }
 return out;
}
// Different continuations can agree on the same card at a given position.
function drawOptions(candidates,i){
 const weights=new Map();
 let total=0;
 for(const {draws,weight} of candidates){
  const rank=draws[i];
  if(rank===undefined)continue;
  weights.set(rank,(weights.get(rank)||0)+weight);
  total+=weight;
 }
 return Array.from(weights,([rank,n])=>({rank,probability:n/total})).sort((a,b)=>b.probability-a.probability);
}
function distribution(rows,origin){
 const options=new Map(),offset=rows[0].offset;
 if(rows.some(row=>row.offset!==offset))return {status:'gap'};
 for(const row of rows){
  const draws=row.draws.slice(offset),k=draws.join(',');
  if(!options.has(k))options.set(k,{draws,weight:0});
  options.get(k).weight+=row.weight;
 }
 const candidates=[...options.values()].sort((a,b)=>b.weight-a.weight);
 const total=candidates.reduce((n,row)=>n+row.weight,0);
 const preview=candidates[0].draws.slice(0,8).map((_,i)=>drawOptions(candidates,i)[0]);
 const turns=rows.flatMap(row=>row.turns);
 return {status:offset>=47?'exhausted':'matched',candidates,offset,total,preview,origin,
  playerTurn:turns.some(t=>t<5),eligible:4-Math.max(0,...turns.filter(t=>t<5))};
}
function createTracker(){
 let anchor=null,rows=[],origin=0;
 function observe(row){
  // The final placement does not refill the three-card hand.
  if(row?.state?.board?.length===13&&!row.uncertain?.length){anchor=null;rows=[];return {status:'finished'}}
  const f=frame(row);
  if(!f)return {status:'incomplete'};
  if(anchor&&sameFrame(f,anchor))return distribution(rows,origin);
  // A missed board symbol for one frame is common. Reject that frame,
  // but keep the last verified position for recovery on the next scan.
  if(!anchor||f.board.length===1&&!f.scores.some(Boolean)){
   anchor=null;rows=[];origin=f.board.length-1;
   if(origin>2)return {status:'missing'};
   rows=early(f);
   if(!rows.length)return {status:origin?'missing':'unmatched'};
  }else{
   const restart=f.board.length<anchor.board.length&&f.board.length<=3&&f.scores.includes(2);
   const next=restart?early(f):advance(anchor,f,rows);
   if(!next?.length)return {status:next?'conflict':'gap'};
   if(restart)origin=f.board.length-1;
   rows=next;
  }
  anchor=f;
  return distribution(rows,origin);
 }
 return {observe};
}
function infer(entries){
 const tracker=createTracker();
 let result={status:'missing'};
 for(const row of entries)result=tracker.observe(row);
 return result;
}
const api={prepare,lookup,drawOptions,createTracker,infer,frame,sameFrame};
globalThis.portauSequence=api;
if(typeof module!=='undefined')module.exports=api;
})();
