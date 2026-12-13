/* Capture only after explicit selection. Compare recognized observations so
   animation outside the table cannot create a second log entry. */
function installCapture({useCNN,blocked,recognize,accept,stale,stopped,matchId}){
 const el=id=>document.getElementById(id);
 const start=el('captureStart'),status=el('captureStatus'),dialog=el('sourcePicker');
 const desktop=window.portauDesktop;
 const video=document.createElement('video'),canvas=document.createElement('canvas');
 const native=document.createElement('canvas');
 // Portrait coordinates are measured in frame heights. Keeping the original
 // height lets the identical classifier read only the narrow left HUD strip.
 const portrait=document.createElement('canvas');
 const portraitCtx=portrait.getContext('2d',{willReadFrequently:true});
 let nextScan=0,seenActor=null,pendingActor=null,pendingSince=0;
 let waiting=null;
 function show(isWaiting,message){
  if(waiting!==isWaiting){stale(isWaiting);waiting=isWaiting}
  if(status.textContent!==message)status.textContent=message;
 }
 const actorText={me:'我方回合',opp:'等待庄家行动',unknown:'请核对行动方'};
 function copyNative(){
  if(native.width!==video.videoWidth||native.height!==video.videoHeight){
   native.width=video.videoWidth;native.height=video.videoHeight;
  }
  nativeCtx.drawImage(video,0,0);
 }
 const nativeCtx=native.getContext('2d');
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 video.muted=true;video.playsInline=true;
 let sourceName='';
 let stream=null,timer=0,generation=0,previous='',last='',lastFrame=-1;
 let dealerSaved=false,retryAfter=0,episodeId=null;
 let cleanSince=null;
 function saveDealerFrame(actor,id){
  if(!desktop||actor!=='opp'||dealerSaved||Date.now()<retryAfter)return;
  dealerSaved=true;
  const frameId=episodeId??=crypto.randomUUID();
  const metadata={schema:'portau-turn-frame-v1',frame_id:frameId,captured_at:new Date().toISOString(),
   match_id:matchId(),detected_actor:actor,reviewed_actor:null,source_width:native.width,source_height:native.height};
  // toBlob snapshots this canvas now, before the next video tick can replace it.
  native.toBlob(async blob=>{
   try{
    if(!blob)throw Error('原图编码失败');
    const dir=await desktop.saveLiveLabel({id:frameId,metadata,png:await blob.arrayBuffer()});
    if(id===generation)el('dealerSampleStatus').textContent='庄家回合原图已保存 · '+dir;
   }catch(err){
    if(id!==generation)return;
    if(episodeId===frameId){dealerSaved=false;retryAfter=Date.now()+5000}
    el('dealerSampleStatus').textContent='庄家回合原图保存失败：'+err.message;
   }
  },'image/png');
 }
 function stop(message='实时识别已停止'){
  cleanSince=null;dealerSaved=false;retryAfter=0;episodeId=null;
  seenActor=null;pendingActor=null;waiting=null;nextScan=0;generation++;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;
  video.srcObject=null;previous='';last='';lastFrame=-1;start.disabled=false;start.textContent='实时抓取';status.textContent=message;
  stale(false);stopped();
 }
 async function tick(id){
  if(id!==generation)return;
  try{
   if(!blocked()&&video.readyState>=2&&video.currentTime!==lastFrame){
    lastFrame=video.currentTime;
    const scale=Math.min(1,3840/video.videoWidth,2160/video.videoHeight);
    const w=Math.round(video.videoWidth*scale),h=Math.round(video.videoHeight*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    const pw=Math.min(video.videoWidth,Math.ceil(video.videoHeight*.29)),ph=video.videoHeight;
    if(portrait.width!==pw||portrait.height!==ph){portrait.width=pw;portrait.height=ph}
    portraitCtx.drawImage(video,0,0,pw,ph,0,0,pw,ph);
    const scanDue=performance.now()>=nextScan;
    if(scanDue)copyNative();
    const fallback=readPortauActor(portraitCtx.getImageData(0,0,pw,ph));
    const actor=useCNN()?await captionActor(portrait,fallback):fallback;
    if(id!==generation)return;

    if(actor!==seenActor){
     const now=performance.now();
     if(pendingActor!==actor){pendingActor=actor;pendingSince=now;return}
     // Brief gaps in the portrait effect occur even on an unchanged table.
     // A prolonged gap still suppresses advice and allows manual confirmation.
     if(actor==='unknown'&&seenActor!==null&&now-pendingSince<1200){
      if(now-pendingSince>=450)show(true,'头像暂不可见，等待确认行动方');
      return;
     }
     seenActor=actor;pendingActor=null;previous='';nextScan=0;cleanSince=null;
     if(actor==='me'){dealerSaved=false;episodeId=null;retryAfter=0}
     show(true,actorText[actor]+' · 正在确认牌面');
     return;
    }
    if(pendingActor!==null){pendingActor=null;nextScan=0}
    if(!scanDue)return;
    ctx.drawImage(native,0,0,w,h);
    const pixels=ctx.getImageData(0,0,w,h);
    let obs;
    try{obs=await recognize(pixels,actor)}catch(err){
     if(id!==generation)return;
     cleanSince=null;previous='';show(true,'等待牌桌：'+err.message);
     nextScan=performance.now()+650;return;
    }
    if(id!==generation)return;
    if(obs.placementGlow){
     cleanSince=null;previous='';nextScan=performance.now()+180;
     show(true,actorText[actor]+' · 等待放牌特效结束');return;
    }
    nextScan=performance.now()+650;
    const key=JSON.stringify([obs.state,obs.score,obs.uncertain,obs.split,obs.actor]);
    if(!obs.state.board.length||obs.state.me.every(r=>r===null)||obs.state.opp.every(r=>r===null)){
     cleanSince=null;previous='';show(true,'等待完整游戏牌桌');
    }else if(previous!==key){previous=key;cleanSince=performance.now();nextScan=0;show(true,actorText[actor]+' · 正在确认牌面稳定')}
    else{
     if(performance.now()-cleanSince<200){nextScan=0;return}
     if(key!==last){
      if(!accept(canvas,obs,native))throw Error('日志未能保存，请停止抓取后检查存储');
      last=key;
     }
     saveDealerFrame(obs.actor,id);
     show(false,'实时识别中 · '+(sourceName?sourceName+' · ':'')+w+'×'+h+' · '+actorText[obs.actor]);
    }
   }
  }catch(err){if(id===generation)stop('抓取停止：'+err.message);return}
  finally{if(id===generation)timer=setTimeout(()=>tick(id),100)}
 }
 async function begin(){
  start.disabled=true;
  try{
   if(!navigator.mediaDevices?.getDisplayMedia)throw Error('请使用桌面版或 localhost 页面');
   stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:8,max:8}},audio:false});
   stream.getVideoTracks()[0].onended=()=>stop('共享窗口已关闭');
   video.srcObject=stream;await video.play();start.textContent='停止抓取';start.disabled=false;
   stale(true);tick(++generation);
  }catch(err){stop('未开始抓取：'+err.message)}
 }
 start.onclick=async()=>{
  if(stream){stop();return}
  if(!desktop){await begin();return}
  try{
   const items=await desktop.sources(),select=el('sourceList');select.replaceChildren();
   for(const item of items)select.add(new Option(item.name,item.id));
   const game=items.find(item=>/warframe/i.test(item.name));if(game)select.value=game.id;
   dialog.showModal();
  }catch(err){status.textContent='无法列出窗口：'+err.message}
 };
 el('sourceConfirm').onclick=async()=>{
  const id=el('sourceList').value;if(!id)return;
  sourceName=el('sourceList').selectedOptions[0].textContent;
  dialog.close();try{await desktop.select(id);await begin()}catch(err){stop(err.message)}
 };
 const pin=el('pin');pin.hidden=!desktop;
 pin.onclick=async()=>pin.setAttribute('aria-pressed',String(await desktop.pin(pin.getAttribute('aria-pressed')!=='true')));
 window.addEventListener('pagehide',()=>stop());
 function rescan(){
  if(!stream)return false;
  if(start.disabled)return true;
  clearTimeout(timer);
  previous='';seenActor=null;pendingActor=null;lastFrame=-1;nextScan=0;cleanSince=null;
  show(true,'已切换识别模式，正在重新识别');
  tick(++generation);
  return true;
 }
 return {stopCapture:()=>{if(stream)stop()},rescan};
}
