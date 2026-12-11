const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('portauDesktop',{
 saveLiveLabel:sample=>ipcRenderer.invoke('save-live-label',sample),
 saveSample:data=>ipcRenderer.invoke('save-sample',data),
 sources:()=>ipcRenderer.invoke('sources'),select:id=>ipcRenderer.invoke('select-source',id),
 floatOpacity:value=>ipcRenderer.send('float-opacity',value),
 compact:flag=>ipcRenderer.invoke('compact',flag),
 pin:flag=>ipcRenderer.invoke('pin',flag)
});
