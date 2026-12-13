let inferenceWorker=null;
const requests=[];
function inferCNN(pixels){
 if(!inferenceWorker){
  inferenceWorker=new Worker('cnn-worker.js');
  inferenceWorker.onmessage=e=>requests.shift().resolve(e.data);
  inferenceWorker.onerror=()=>{
   inferenceWorker.terminate();
   inferenceWorker=null;
   for(const job of requests.splice(0))job.reject(Error('CNN 加载失败，请切换到传统识别。'));
  };
 }
 return new Promise((resolve,reject)=>{
  inferenceWorker.postMessage(pixels,[pixels.buffer]);
  requests.push({resolve,reject});
 });
}
const turnCanvas=document.createElement('canvas');
turnCanvas.width=288;
turnCanvas.height=1000;
const turnContext=turnCanvas.getContext('2d',{willReadFrequently:true});
async function captionActor(source,fallback){
 const height=source.videoHeight||source.height;
 turnContext.drawImage(source,0,0,Math.round(height*.29),height,0,0,288,1000);
 const image=turnContext.getImageData(0,0,288,1000);
 const actor=await inferCNN(new Uint8Array(image.data.buffer));
 document.getElementById('turnStatus').textContent=actor===null?'回合 · 光效判断':
   '文字 + CNN · '+({me:'我方',opp:'庄家',unknown:'等待确认'})[actor];
 return actor??fallback;
}
function cropHands(img,cards){
 const pixels=new Uint8Array(8*64*64*3);
 const {width,height,data}=img;
 let k=0;
 for(const {box:[cx,cy,w,h,s,t]} of cards){
   for(let row=0;row<64;row++)for(let col=0;col<64;col++){
     const u=(col+.5)/64-.5,v=(row+.5)/64-.5;
     const x=Math.max(0,Math.min(width-2,cx+w*u+s*v-.5));
     const y=Math.max(0,Math.min(height-2,cy+h*v+t*u-.5));
     const i=Math.floor(x),j=Math.floor(y),dx=x-i,dy=y-j;
     for(let channel=0;channel<3;channel++){
       const a=4*(j*width+i)+channel,b=a+4*width;
       pixels[k++]=(data[a]*(1-dx)+data[a+4]*dx)*(1-dy)+(data[b]*(1-dx)+data[b+4]*dx)*dy;
     }
   }
 }
 return pixels;
}
async function classifyHands(img,scan){
 const cards=scan.me.concat(scan.opp);
 const result=await inferCNN(cropHands(img,cards));
 const stats=[];
 cards.forEach((card,i)=>{
   const [rank,confidence]=result[i];
   const visible=card.light>=.25;
   stats.push({template:card.rank,rank,confidence});
   card.rank=card.rawRank=visible?rank:null;
   card.code=null;
   card.unsure=card.rawUnsure=!visible||card.light<.44||scan.quality<.50||confidence<.80;
 });
 const minimum=Math.round(100*Math.min(...stats.map(s=>s.confidence)));
 document.getElementById('cnnStatus').textContent='CNN 手牌 · 最低置信度 '+minimum+'%';
 return stats;
}
