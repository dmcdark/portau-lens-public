'use strict';
const assert=require('node:assert/strict');
const {deal,screen}=require('./deal.cjs');
const R=require('../dist/rules.js'),S=require('../dist/sequence.js');
const P=require('../dist/sequence-policy.js');
require('../dist/model.js');

// An opening with a known stock should get deeper analysis before the
// final three gaps. Freeze the search clock for one deterministic layer.
const g=deal(1),input=R.observe(g),sequence=S.infer([screen(g,0)]);
const actions=P.forecast(input,sequence);
const snapshot=structuredClone({input,sequence,actions});
let depth=0;
const clock=globalThis.performance;
try{
 globalThis.performance={now:()=>depth?10000:0};
 P.deepen(input,sequence,actions,(ranked,d)=>{
  depth=d;
  assert.equal(ranked.length,actions.length);
  assert(ranked.every(a=>a.replyEstimate!=null||a.guarantee));
 });
}finally{globalThis.performance=clock}
assert.equal(depth,4);
assert.deepEqual({input,sequence,actions},snapshot);
P.deepen(input,sequence,actions,assert.fail,0);
P.deepen(input,{...sequence,playerTurn:false},actions,assert.fail);

// Exercise the worker message boundary with a synthetic endgame.
const state={board:[1,2,3,4,5,6,7,8,9,10,12,13],jokers:[],mine:14,theirs:18,
 me:[2,3,4,5],opp:[11,1,6,8],tradeSlots:[0,1],canTrade:true,freshSlots:[2,3]};
const draws=[7,11,12,3,2,0,6,9,10,3];
const info={status:'matched',playerTurn:true,eligible:2,offset:47-draws.length,candidates:[{draws,weight:1}]};
const messages=[];
globalThis.self={postMessage:m=>messages.push(structuredClone(m))};
globalThis.importScripts=(...files)=>files.forEach(f=>require('../dist/'+f));
require('../dist/search-worker.js');
self.onmessage({data:{input:state,sequence:info,actions:P.forecast(state,info,{endgameLimit:0})}});
assert.equal(messages.length,1);
const best=messages[0].ranked[0];
assert.equal(best.guarantee,'win');
assert.equal(best.kind,'trade');
assert.equal(best.follow[0].kind,'trade');
assert.equal(best.follow[0].rank,state.me[1-best.slot]);
// Intermediate rankings must never reach the UI.
const deepen=P.deepen;
try{
 P.deepen=(_s,_q,_a,publish)=>{
  publish([{kind:'play',rank:10}],4);
  publish([{kind:'wild',rank:3}],6);
 };
 self.onmessage({data:{input,sequence,actions}});
 assert.deepEqual(messages.slice(1),[{ranked:[{kind:'wild',rank:3}],depth:6}]);
 P.deepen=()=>{};
 self.onmessage({data:{input,sequence,actions}});
 assert.deepEqual(messages.slice(2),[{ranked:actions,depth:0}]);
}finally{P.deepen=deepen}
globalThis.importScripts=()=>{throw new DOMException('Interrupted','NetworkError')};
self.onmessage({data:{input,sequence,actions}});
assert.equal(messages.length,4);
assert.equal(messages.at(-1),null);
console.log('PASS opening deepening, timeout, turn guard and worker endgame');
