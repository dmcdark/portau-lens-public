'use strict';
self.onmessage=({data:{input,sequence,actions}})=>{
 // A replaced observation can terminate the worker during local imports.
 // An active worker reports load failure through the normal fallback path.
 try{
  importScripts('rules.js','observed-dealer.js','model.js','forecast.js','sequence-policy.js');
 }catch(error){
  if(error.name!=='NetworkError')throw error;
  self.postMessage(null);
  return;
 }
 let ranked=actions,depth=0;
 portauSequencePolicy.deepen(input,sequence,actions,(next,completed)=>{
  ranked=next;
  if(completed)depth=completed;
 });
 self.postMessage({ranked,depth});
};
