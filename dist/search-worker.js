'use strict';
importScripts('rules.js','observed-dealer.js','model.js','forecast.js','sequence-policy.js');
self.onmessage=({data:{input,sequence,actions}})=>{
 portauSequencePolicy.deepen(input,sequence,actions,(ranked,depth)=>{
  self.postMessage({ranked,depth});
 });
 self.postMessage({done:true});
};
