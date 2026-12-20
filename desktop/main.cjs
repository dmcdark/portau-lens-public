'use strict';
const {app,BrowserWindow,desktopCapturer,ipcMain,session,dialog,screen}=require('electron');
const path=require('node:path');
const {readFileSync,writeFileSync}=require('node:fs');
const sources=()=>desktopCapturer.getSources({types:['window','screen'],thumbnailSize:{width:0,height:0}});
app.setName('Portau Lens Public');
app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async()=>{
 session.defaultSession.webRequest.onBeforeRequest(({url},done)=>{
  const target=new URL(url);
  const local=target.protocol==='file:'&&!target.host;
  done({cancel:!local&&target.protocol!=='blob:'&&target.protocol!=='data:'});
 });
 const win=new BrowserWindow({width:1250,height:900,autoHideMenuBar:true,
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 let selected=null,normal=null;
 let floatOpacity=.78;
 const positionFile=path.join(app.getPath('userData'),'portau-float-position.json');
 let position=null;
 try{
  const {x,y}=JSON.parse(readFileSync(positionFile,'utf8'));
  if(Number.isInteger(x)&&Number.isInteger(y)&&Math.abs(x)<1e7&&Math.abs(y)<1e7)position={x,y};
 }catch{}
 function saveFloatPosition(){
  if(!normal)return;
  const {x,y}=win.getNormalBounds();
  position={x,y};
  try{writeFileSync(positionFile,JSON.stringify(position),'utf8')}catch{}
 }
 function restoreFloatPosition(){
  const width=470,height=245;
  if(!position){win.setSize(width,height);return}
  const area=screen.getDisplayMatching({...position,width,height}).workArea;
  const x=Math.max(area.x,Math.min(position.x,area.x+area.width-width));
  const y=Math.max(area.y,Math.min(position.y,area.y+area.height-height));
  win.setBounds({x,y,width,height});
 }
 win.on('close',saveFloatPosition);
 function local(event){if(event.senderFrame!==win.webContents.mainFrame)throw Error('Invalid source')}
 ipcMain.handle('sources',async event=>{
  local(event);
  const displays=screen.getAllDisplays(),primary=screen.getPrimaryDisplay();
  return (await sources()).filter(s=>s.id!==win.getMediaSourceId()).map(s=>{
   const d=s.id.startsWith('screen:')&&displays.find(d=>String(d.id)===s.display_id);
   const name=d?s.name+' · '+(d.id===primary.id?'主显示器':'副显示器')+' · '+d.label:s.name;
   return {id:s.id,name};
  });
 });
 ipcMain.handle('select-source',(event,id)=>{local(event);selected=id});
 ipcMain.handle('save-sample',async(event,data)=>{
  local(event);
  const result=await dialog.showSaveDialog(win,{defaultPath:'Portau-sample-'+Date.now()+'.json',filters:[{name:'标注样本',extensions:['json']}]});
  if(result.canceled)return null;
  await require('node:fs/promises').writeFile(result.filePath,data,'utf8');return result.filePath;
 });
 ipcMain.handle('compact',(event,flag)=>{
  local(event);
  if(flag&&!normal){
   normal={bounds:win.getNormalBounds(),pinned:win.isAlwaysOnTop(),max:win.isMaximized()};
   if(normal.max)win.unmaximize();
   restoreFloatPosition();win.setAlwaysOnTop(true);win.setOpacity(floatOpacity);
  }else if(!flag&&normal){
   saveFloatPosition();
   win.setOpacity(1);win.setBounds(normal.bounds);if(normal.max)win.maximize();win.setAlwaysOnTop(normal.pinned);normal=null;
  }
  return !!normal;
 });
 ipcMain.on('float-opacity',(event,value)=>{
  local(event);
  if(!Number.isFinite(value))return;
  floatOpacity=Math.min(1,Math.max(.35,value));
  if(normal)win.setOpacity(floatOpacity);
 });
 ipcMain.handle('pin',(event,flag)=>{local(event);win.setAlwaysOnTop(flag===true);return win.isAlwaysOnTop()});
 session.defaultSession.setDisplayMediaRequestHandler(async(request,done)=>{
  const id=selected;selected=null;
  try{
   if(request.frame!==win.webContents.mainFrame||!id)return done({});
   const video=(await sources()).find(s=>s.id===id);
   done(video?{video}:{});
  }catch{done({})}
 });
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',e=>e.preventDefault());
 await win.loadFile(path.join(__dirname,'../dist/index.html'));
});
app.on('window-all-closed',()=>app.quit());
