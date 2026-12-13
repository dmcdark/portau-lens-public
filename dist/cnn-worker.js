'use strict';
importScripts('cnn-data.js');
const {code,weights,guard,patches}=portauCNNData;
const decode=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
const net=new WebAssembly.Instance(new WebAssembly.Module(decode(code))).exports;
const buffer=net.memory.buffer;
new Uint8Array(buffer,net.parameters(),230000*4).set(decode(weights));
const gray=new Uint8Array(buffer,net.pixels(),288000);
function ranks(rgb){
 const result=[];
 for(let card=0,k=0;card<8;card++){
  for(let i=0;i<4096;i++,k+=3)gray[i]=Math.min(rgb[k],rgb[k+1],rgb[k+2]);
  const logits=new Float32Array(buffer,net.infer(0,0),14);
  const max=Math.max(...logits);
  result.push([logits.indexOf(max),1/logits.reduce((s,v)=>s+Math.exp(v-max),0)]);
 }
 return result;
}
function locate(low,high){
 let best={score:-Infinity};
 for(const [offset,w,h,scale,active] of patches){
  const [score,x,y]=new Float32Array(buffer,net.locate(offset,w,h,low,high),3);
  if(score>best.score)best={score,x,y,scale,active};
 }
 return best;
}
function sample(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
 if(i<0||i>=287||j<0||j>=999)return 0;
 const p=j*288+i;
 return Math.round((1-v)*((1-u)*gray[p]+u*gray[p+1])+v*((1-u)*gray[p+288]+u*gray[p+289]));
}
function turn(rgba){
 for(let i=0,k=0;i<gray.length;i++,k+=4)gray[i]=Math.min(rgba[k],rgba[k+1],rgba[k+2]);
 const top=locate(188,405),bottom=locate(825,985);
 const best=top.score>bottom.score?top:bottom;
 if(best.score<.60)return null;
 if(top.active===bottom.active&&Math.min(top.score,bottom.score)>.55)return 'unknown';
 const me=(best===bottom)===Boolean(best.active);
 const current=me?bottom:top;
 // The transition model checks only the active portrait ring.
 const {scale,x}=best;
 const cy=current.score>.43?current.y:me?1000-115*scale:316*scale;
 const crop=new Uint8Array(6400);
 for(let j=0;j<80;j++)for(let i=0;i<80;i++)
  crop[j*80+i]=sample(x+(3.6*i-144)*scale,cy+(3.6*j-242)*scale);
 gray.set(crop);
 const [stable,moving]=new Float32Array(buffer,net.infer(1,guard),2);
 return moving>stable?'unknown':me?'me':'opp';
}
self.onmessage=({data})=>self.postMessage(data.length===288000*4?turn(data):ranks(data));
