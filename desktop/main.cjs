'use strict';
const {app,BrowserWindow,desktopCapturer,ipcMain,session,dialog,screen}=require('electron');
const path=require('node:path');
const sources=()=>desktopCapturer.getSources({types:['window','screen'],thumbnailSize:{width:0,height:0}});
app.setName('Portau Lens Public');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1250,height:900,autoHideMenuBar:true,
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,backgroundThrottling:false}});
 let selected=null,normal=null;
 let floatOpacity=.78;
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
 ipcMain.handle('save-live-label',async(event,{id,metadata,png})=>{
  local(event);
  if(typeof id!=='string'||! /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw Error('样本标识无效');
  const fs=require('node:fs/promises'),dir=path.join(app.getPath('userData'),metadata?.schema==='portau-turn-frame-v1'?'dealer-turns':'live-samples');
  await fs.mkdir(dir,{recursive:true});
  const image=path.join(dir,id+'.png'),label=path.join(dir,id+'.json');
  if(png){
   await fs.writeFile(image+'.tmp',new Uint8Array(png));
   await fs.rename(image+'.tmp',image);
  }else await fs.access(image);
  await fs.writeFile(label+'.tmp',JSON.stringify({...metadata,image:id+'.png'}));
  await fs.rename(label+'.tmp',label);
  return dir;
 });
 ipcMain.handle('compact',(event,flag)=>{
  local(event);
  if(flag&&!normal){
   normal={bounds:win.getNormalBounds(),pinned:win.isAlwaysOnTop(),max:win.isMaximized()};
   if(normal.max)win.unmaximize();win.setSize(470,245);win.setAlwaysOnTop(true);win.setOpacity(floatOpacity);
  }else if(!flag&&normal){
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
