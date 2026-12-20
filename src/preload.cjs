const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('desktop',{
  asset:name=>ipcRenderer.invoke('asset',name),
  windows:()=>ipcRenderer.invoke('windows'),
  select:id=>ipcRenderer.invoke('select',id),
  controls:port=>ipcRenderer.invoke('controls',port),
  top:on=>ipcRenderer.invoke('top',on),
  onTop:fn=>ipcRenderer.on('overlay',(_,on)=>fn(on)),
  close:()=>ipcRenderer.send('close'),min:()=>ipcRenderer.send('min')
})
