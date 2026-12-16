'use strict';
// Run on the desktop and a loopback HTTP server with isolated storage.
// Accept a resources/app directory as the optional argument for a packaged build.
const {app,BrowserWindow,ipcMain}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createServer}=require('./serve.cjs');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'portau-public-ui-'));
app.setPath('userData',tmp);
app.commandLine.appendSwitch('force-device-scale-factor','1');

async function exercise(url){
 const desktop=!url;
 const win=new BrowserWindow({show:false,width:1250,height:920,useContentSize:true,
  webPreferences:{backgroundThrottling:false,sandbox:true,contextIsolation:true,
    ...(desktop?{preload:path.join(root,'desktop/preload.cjs')}:{})}});
 const wc=win.webContents,errors=[];
 const run=code=>wc.executeJavaScript(code,true);
 const load=()=>desktop?win.loadFile(path.join(root,'dist/index.html')):win.loadURL(url);
 const wait=()=>run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 const click=q=>run('document.querySelector('+JSON.stringify(q)+').click()');
 const text=id=>run('document.getElementById('+JSON.stringify(id)+').textContent');
 const read=()=>run("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('portau.lens.match.'))))");
 const edit=(id,value,event='input')=>run("(()=>{const el=document.getElementById('"+id+"');el.value='"+value+"';el.dispatchEvent(new Event('"+event+"'))})()");
 async function card(seat,index,rank){
  await click('#'+seat+' [data-idx="'+index+'"]');await click('#rankgrid [data-val="'+rank+'"]');
 }
 async function resize(width,height){
  win.setContentSize(width,height);await wait();
  assert(await run("document.documentElement.scrollWidth<=innerWidth+1"),'overflow at '+width);
 }
 wc.on('console-message',event=>{if(event.level==='error')errors.push(event.message)});
 await load();
 assert(await run("document.querySelector('footer').textContent.includes('0.8.0')"));
 assert.equal(await run("document.querySelector('#policySelect').value"),'sequence-dealer-v1');
 assert(await run("document.querySelector('[data-recognizer=cnn]').getAttribute('aria-pressed')==='true'"));
 for(const id of ['captureStart','pin','compact'])
  assert.equal(await run("document.getElementById('"+id+"').hidden"),!desktop,id);
 await click('#board [data-rank="1"]');
 for(const [i,r] of [2,4,6,11,5,7,7,12].entries())await card(i<4?'me':'opp',i%4,r);
 await edit('mine',0);await edit('theirs',0);
 const first=(await read()).entries[0];
 assert.equal(first.policy_version,'sequence-dealer-v1');
 assert.equal(first.sequence.count,2);assert.equal(first.sequence.drawn,0);
 assert.equal(await run("document.querySelector('#sequenceCards li').textContent"),'✦?');
 assert.equal(await run("document.querySelectorAll('#sequenceList .stockLine span').length"),94);
 await click('#sequenceDetails summary');
 for(const w of [1024,600,375]){
  await resize(w,840);
  assert(await run("['sequenceList','sequenceCards','policyControl'].every(id=>{const x=document.getElementById(id);return x.scrollWidth<=x.clientWidth+1})"));
 }
 await resize(1250,920);await click('#sequenceDetails summary');
 await click('#depth [data-value="3"]');
 assert(await run("document.querySelector('#sequencePanel').hidden"));
 await click('#depth [data-value="0"]');
 await edit('policySelect','observed-dealer-mix-v1','change');
 assert.equal((await read()).entries[0].recommendation.samples,128);
 await load();
 assert.equal(await run("document.querySelector('#policySelect').value"),'observed-dealer-mix-v1');
 await edit('policySelect','sequence-dealer-v1','change');
 assert.deepEqual((await read()).entries[0].recommendation,first.recommendation);
 await click('#nextEntry');
 await click('#board [data-rank="2"]');await click('#board [data-rank="5"]');
 for(const [i,r] of [4,6,11,5,7,7,12,4].entries())await card(i<4?'me':'opp',i%4,r);
 await edit('mine',2);await edit('theirs',2);
 const game=await read(),second=game.entries.at(-1);
 assert.equal(game.entries.length,2);
 assert.equal(second.sequence.drawn,2);assert.equal(second.sequence.count,1);
 assert.equal(second.sequence.next.rank,12);assert.equal(second.sequence.origin,0);
 await click('#tradeSlots input');
 assert((await read()).entries.at(-1).candidates.some(a=>a.kind==='trade'));
 if(desktop){
  await click('#compact');await resize(454,206);
  assert((await text('floatSequence')).includes('Q'));
  assert(await run("document.querySelector('.float-opacity').getBoundingClientRect().bottom<=innerHeight"));
  await click('#expandPanel');await resize(1250,920);
 }
 await load();
 assert((await text('sequenceStatus')).includes('已抽 2 张'));
 await card('me',3,8);
 const wrong=(await read()).entries.at(-1);
 assert.equal(wrong.policy_version,'observed-dealer-mix-v1');
 assert.equal(wrong.sequence.status,'conflict');
 assert.equal(await text('sequenceCards'),'');
 assert((await text('sequenceStatus')).includes('随机模拟'));
 await card('me',3,5);
 assert.equal((await read()).entries.at(-1).sequence.drawn,2);
 await click('#clear');
 assert(await run("document.getElementById('sequencePanel').hidden"));
 assert.equal(await text('sequenceCards'),'');
 // An optional local, complete 0-0 opening fixture exercises actual CNN inference.
 if(process.env.PORTAU_TEST_OPENING){
  const data=fs.readFileSync(process.env.PORTAU_TEST_OPENING).toString('base64');
  await run("(async()=>{const blob=await(await fetch('data:image/webp;base64,"+data+"')).blob();"+
   "const dt=new DataTransfer();dt.items.add(new File([blob],'opening.webp',{type:'image/webp'}));"+
   "const el=document.getElementById('uploadFile');el.files=dt.files;el.dispatchEvent(new Event('change'))})()");
  for(const recognizer of ['cnn','classic']){
   if(recognizer==='classic')await click('[data-recognizer=classic]');
   for(let i=0;i<120;i++){
    if(await run("document.querySelector('#mode').textContent==='截图识别'"))break;
    await new Promise(r=>setTimeout(r,100));
   }
   const current=(await read()).entries.at(-1);
   assert.equal(current.recognizer,recognizer,await text('notice'));
   assert.equal(current.sequence?.status,'matched',await text('notice'));
   assert.equal(current.sequence.drawn,0);
   assert(current.recommendation);
   console.log('PASS screenshot',recognizer,current.sequence.count,current.recommendation.kind,current.recommendation.rank);
  }
 }
 assert.deepEqual(errors,[]);
 assert(!win.isVisible());
 console.log('PASS',desktop?'desktop':'web','opening, alternatives, skipped draws, trading, reload, correction and mode-specific controls');
 win.destroy();
}
// Keep Electron running when switching between isolated test windows.
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 ipcMain.handle('compact',(_event,flag)=>flag);
 const server=createServer();
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 try{
  await exercise();
  await exercise('http://127.0.0.1:'+server.address().port+'/');
 }finally{server.close()}
 app.quit();
}).catch(err=>{console.error(err);app.exit(1)});
