'use strict';
importScripts('rules.js','observed-dealer.js','model.js','forecast.js','sequence-policy.js');
self.onmessage=({data:{input,sequence,actions}})=>{
 let ranked=actions,depth=0;
 portauSequencePolicy.deepen(input,sequence,actions,(next,completed)=>{
  ranked=next;
  if(completed)depth=completed;
 });
 self.postMessage({ranked,depth});
};
