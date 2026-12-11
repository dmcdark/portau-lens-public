/* One synchronous, atomic write per match. No images or identifying file names. */
(()=>{
'use strict';
const prefix='portau.lens.match.v1.';
const copy=v=>JSON.parse(JSON.stringify(v));
const now=()=>new Date().toISOString();
const fresh=()=>({
 schema_version:1,match_id:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
 started_at:now(),ended_at:null,final_scores:null,outcome:null,entries:[]
});
function isNextPortauRound(prev,obs){
 const s=obs.state,ps=prev?.scores;
 if(!prev?.recognized||!ps||obs.score.me!==0||obs.score.opp!==0||s.board.length!==1||s.jokers.length)return false;
 if(obs.uncertain.some(k=>k.startsWith('b'))||![s.me,s.opp].every(hand=>hand.length===4&&hand.every(Number.isInteger)))return false;
 return prev.state.board.filter(r=>!prev.uncertain?.includes('b'+r)).length>=2;
}
globalThis.isNextPortauRound=isNextPortauRound;
function entryPolicy(row){return row?.mode==='search'?'visible-search-v1':row?.policy_version}
globalThis.portauEntryPolicy=entryPolicy;
function makePortauLog(storage){
 const games=new Map(), originals=new Map();
 let active=null;
 for(let n=0;n<storage.length;n++){
   const key=storage.key(n);
   if(!key?.startsWith(prefix))continue;
   const raw=storage.getItem(key);
   const m=JSON.parse(raw);
   if(!m||prefix+m.match_id!==key||!Array.isArray(m.entries)||m.schema_version!==1)throw Error('日志格式异常');
   games.set(m.match_id,m);originals.set(m.match_id,raw);
   if(!m.ended_at&&(!active||m.updated_at>games.get(active).updated_at))active=m.match_id;
 }
 function commit(m){
   const id=m.match_id,k=prefix+id;
   if(storage.getItem(k)!==(originals.get(id)??null))throw Error('另一标签页已更新日志，请刷新后重试。');
   m.updated_at=now();
   const raw=JSON.stringify(m);
   storage.setItem(k,raw);
   originals.set(id,raw);games.set(id,m);
   return copy(m);
 }
 const current=()=>active?copy(games.get(active)):null;
 const history=()=>copy(Array.from(games.values()).filter(m=>m.ended_at).sort((a,b)=>b.ended_at.localeCompare(a.ended_at)));
 function record(data,append=true){
   const game=current()||fresh(),entries=game.entries,prev=entries.at(-1);
   const row=copy(data);
   const same=prev&&prev.actor===row.actor&&JSON.stringify([prev.state,prev.scores])===JSON.stringify([row.state,row.scores]);
   if(prev&&(same||!append)){
     if(prev.policy_history)row.policy_history=copy(prev.policy_history);
     if(entryPolicy(prev)&&entryPolicy(prev)!==entryPolicy(row)){
       (row.policy_history??=[]).push({policy_version:entryPolicy(prev),recommendation:prev.recommendation??null});
     }
     row.index=prev.index;row.captured_at=prev.captured_at;
     row.actual_action=prev.actual_action??null;
     // Preserve the initial OCR observation through corrections or duplicate imports.
     if(prev.recognized)row.recognized=prev.recognized;
     entries[entries.length-1]=row;
   }else{
     row.index=entries.length+1;row.captured_at=now();row.actual_action=null;
     entries.push(row);
   }
   game.policy_versions=[...new Set(entries.flatMap(e=>[...(e.policy_history||[]).map(h=>h.policy_version),entryPolicy(e)]).filter(Boolean))];
   const saved=commit(game);active=game.match_id;return saved;
 }
 function result(m,a,b){
   if(![a,b].every(v=>Number.isInteger(v)&&v>=0&&v<=99))throw Error('请填写完整比分。');
   m.final_scores={player:a,dealer:b};m.outcome=a>b?'win':a<b?'loss':'draw';
 }
 function finish(){
   const m=current();
   if(!m?.entries.length)return null;
   const last=m.entries.at(-1),s=last.scores;
   if(last.state.board.length===13&&s?.player!=null&&s.dealer!=null&&!last.uncertain?.length)result(m,s.player,s.dealer);
   m.ended_at=now();
   const saved=commit(m);active=null;return saved;
 }
 function setFinal(id,a,b){
   const game=copy(games.get(id));
   if(!game.ended_at)throw Error('请先结束本局。');
   if(a===null&&b===null){game.final_scores=null;game.outcome=null}
   else result(game,a,b);
   return commit(game);
 }
 function action(id,n,choice){
   const game=copy(games.get(id));
   game.entries[n].actual_action=choice?copy(choice):null;
   return commit(game);
 }
 function remove(id){
   if(!games.get(id)?.ended_at)throw Error('只能删除已保存的对局。');
   const k=prefix+id;
   if(storage.getItem(k)!==originals.get(id))throw Error('日志发生变化，请刷新。');
   storage.removeItem(k);games.delete(id);originals.delete(id);
 }
 function restore(doc){
  const items=doc.matches??[doc],pending=[],ids=new Set();
  if(doc.schema_version!==1||!Array.isArray(items))throw Error('不支持此格式');
  for(const m of items){
   if(!m||m.schema_version!==1||typeof m.match_id!=='string'||!m.match_id||ids.has(m.match_id)||!Array.isArray(m.entries))throw Error('对局标识异常');
   ids.add(m.match_id);
   for(const row of m.entries){
    const s=row.state;
    if(!s||!['me','opp','board','jokers'].every(k=>Array.isArray(s[k])&&s[k].every(r=>r===null||Number.isInteger(r)&&r>=0&&r<=13))||
       !row.scores||!Array.isArray(row.uncertain)||!Array.isArray(row.candidates))throw Error('牌局记录不完整');
   }
   if(games.has(m.match_id)){
    if(JSON.stringify(games.get(m.match_id))!==JSON.stringify(m))throw Error('相同对局已有不同版本，请分别保留两个文件');
   }else pending.push(m);
  }
  if(pending.filter(m=>!m.ended_at).length>(active?0:1))throw Error('请先归档当前对局再恢复未结束的对局');
  for(const m of pending){
   const k=prefix+m.match_id,raw=JSON.stringify(m);
   if(storage.getItem(k)!==null)throw Error('另一标签页已导入此局');
   storage.setItem(k,raw);games.set(m.match_id,m);originals.set(m.match_id,raw);
   if(!m.ended_at)active=m.match_id;
  }
  return pending.length;
 }
 return {record,finish,history,current,setFinal,action,remove,restore};
}
globalThis.makePortauLog=makePortauLog;
})();
