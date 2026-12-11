'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
if (!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
require(path.join(__dirname,'..','dist','log.js'));
const make=globalThis.makePortauLog;
assert.equal(typeof make,'function','globalThis.makePortauLog');
const copy=o=>JSON.parse(JSON.stringify(o));
function local(){
 const map=new Map();
 const writable=()=>{if (s.blocked) throw Object.assign(new Error('simulated capacity limit'),{name:'QuotaExceededError'})};
 const s={
  blocked:false,
  get length(){return map.size},
  key(i){return Array.from(map.keys())[i]??null},
  getItem(k){return map.get(String(k))??null},
  setItem(k,v){writable();map.set(String(k),String(v))},
  removeItem(k){writable();map.delete(String(k))},
  clear(){writable();map.clear()}
 };
 return s;
}
const a={state:{board:[6,7],me:[1,3,4,6],opp:[9,4,0,0],jokers:[]},scores:{player:4,dealer:2},recommendation:{kind:'play',rank:4,points:2},actual_action:null};
const b={state:{board:[4,6,7,9],me:[1,3,8,6],opp:[12,4,0,0],jokers:[]},scores:{player:6,dealer:4},recommendation:{kind:'play',rank:8,points:7},actual_action:null};
const c=copy(b);
c.state.me[1]=2;
c.scores.dealer=5;
function verify(match,expected){
 assert.ok(match&&match.match_id,'A real match has an id');
 assert.equal(match.entries.length,expected.length,'Step count');
 match.entries.forEach((e,i)=>{
  const got=e.snapshot||e;
  for(const k of Object.keys(expected[i]))assert.deepEqual(got[k],expected[i][k],'Step '+(i+1)+' '+k);
 });
}
const cases=[];
function test(label,fn){cases.push([label,fn])}
test('empty and repeated finish never add empty rounds',()=>{
 const s=local(),log=make(s);
 assert.equal(log.current(),null);
 assert.equal(log.finish(),null);
 assert.equal(log.finish(),null);
 assert.deepEqual(make(s).history(),[]);
});
test('append, deduplicate, correct the current step and restore on reload',()=>{
 const s=local(),log=make(s);
 const shot=copy(a);
 log.record(shot,true);
 const id=log.current().match_id;
 shot.state.me[0]=13;
 shot.scores.player=44;
 verify(log.current(),[a]);
 log.record(copy(a),true);
 verify(log.current(),[a]);
 log.record(copy(b),true);
 verify(log.current(),[a,b]);
 log.record(copy(c),false);
 verify(log.current(),[a,c]);
 const restored=make(s);
 assert.equal(restored.current().match_id,id);
 verify(restored.current(),[a,c]);
 assert.deepEqual(restored.history(),[]);
 restored.record(copy(c),true);
 verify(restored.current(),[a,c]);
});
test('first manual edit starts a match, archive closes it and a new match is isolated',()=>{
 const s=local(),log=make(s);
 log.record(copy(a),false);
 log.record(copy(b),true);
 const id=log.current().match_id;
 const saved=log.finish();
 assert.equal(saved.match_id,id);
 verify(saved,[a,b]);
 assert.equal(log.current(),null);
 assert.equal(log.finish(),null);
 const second=make(s);
 assert.equal(second.current(),null);
 assert.equal(second.history().length,1);
 verify(second.history()[0],[a,b]);
 second.record(copy(b),true);
 const id2=second.current().match_id;
 assert.notEqual(id2,id);
 second.record(copy(c),false);
 verify(second.current(),[c]);
 verify(second.history()[0],[a,b]);
 verify(second.finish(),[c]);
 const after=make(s);
 assert.equal(after.current(),null);
 const archive=after.history();
 assert.equal(archive.length,2);
 verify(archive.find(m=>m.match_id===id),[a,b]);
 verify(archive.find(m=>m.match_id===id2),[c]);
 assert.equal(after.finish(),null);
 assert.equal(make(s).history().length,2);
});
test('failed archive preserves the previous round and the active steps, retry archives once',()=>{
 const s=local(),log=make(s);
 log.record(copy(a),true);
 const id1=log.finish().match_id;
 log.record(copy(b),true);
 log.record(copy(c),true);
 const id2=log.current().match_id;
 s.blocked=true;
 assert.throws(()=>log.finish(),'Storage writes must fail visibly');
 assert.equal(log.current().match_id,id2);
 verify(log.current(),[b,c]);
 s.blocked=false;
 const onDisk=make(s);
 assert.equal(onDisk.current().match_id,id2);
 verify(onDisk.current(),[b,c]);
 assert.equal(onDisk.history().length,1);
 assert.equal(onDisk.history()[0].match_id,id1);
 verify(log.finish(),[b,c]);
 const final=make(s);
 assert.equal(final.current(),null);
 assert.equal(final.history().length,2);
 verify(final.history().find(m=>m.match_id===id1),[a]);
 verify(final.history().find(m=>m.match_id===id2),[b,c]);
});
let passed=0;
for(const [name,fn] of cases){
 try{fn();console.log('PASS',name);passed++}
 catch(e){console.error('FAIL',name,e);process.exitCode=1}
}
console.log(passed+'/'+cases.length+' round-log checks passed');

// Regression for competing tabs and manually supplied training labels.
{
 const storage=local(),first=make(storage);
 first.record(copy(a),true);
 const id=first.current().match_id;
 const stale=make(storage);
 first.record(copy(b),true);
 assert.throws(()=>stale.record(copy(c),true),/另一标签页/);
 verify(make(storage).current(),[a,b]);
 first.action(id,0,{kind:'play',rank:4});
 first.record(copy(c),false);
 assert.deepEqual(first.current().entries[0].actual_action,{kind:'play',rank:4});
 assert.equal(first.current().entries[1].actual_action,null);
 const ended=first.finish();
 assert.equal(ended.final_scores,null);
 assert.equal(ended.outcome,null);
 const set=first.setFinal(id,27,34);
 assert.deepEqual(set.final_scores,{player:27,dealer:34});
 assert.equal(set.outcome,'loss');
 assert.throws(()=>first.setFinal(id,-1,34));
 console.log('PASS concurrent updates and unknown versus manually entered labels');
}

{
 const storage=local(),book=make(storage),row={...copy(a),uncertain:[],candidates:[a.recommendation]};
 book.record(row);const archived=book.finish();const restored=make(local());
 assert.equal(restored.restore({schema_version:1,matches:[archived]}),1);
 assert.deepEqual(restored.history()[0],archived);assert.equal(restored.restore(archived),0);
 assert.throws(()=>restored.restore({...archived,outcome:'draw'}));
 console.log('PASS full match import, duplicate and conflict preservation');
}
