'use strict'
const {app,BrowserWindow,ipcMain,desktopCapturer,globalShortcut,screen,session}=require('electron')
const path=require('node:path')
const readControls=require('./openrails.cjs')
const fs=require('node:fs/promises')
let win,previous,selected,windows=new Map()
const notify=(key,...args)=>{if(win&&!win.isDestroyed())win.webContents.send(key,...args)}
function overlay(on){
  if(on===Boolean(previous))return
  if(on){
    previous=win.getBounds()
    win.setBounds(screen.getDisplayMatching(previous).bounds)
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true,'screen-saver')
    win.setFocusable(false)
  }else{
    win.setFocusable(true)
    win.setAlwaysOnTop(false)
    win.setIgnoreMouseEvents(false)
    win.setBounds(previous)
    previous=null
    win.show();win.focus()
  }
  notify('overlay',on)
}
app.whenReady().then(()=>{
  win=new BrowserWindow({width:1380,height:865,minWidth:870,minHeight:635,frame:false,
    transparent:true,show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',event=>event.preventDefault())
  session.defaultSession.setDisplayMediaRequestHandler((req,callback)=>{
    const source=selected;selected=null
    if(req.frame===win.webContents.mainFrame && source && !req.audioRequested)callback({video:source})
    else callback({})
  })
  ipcMain.handle('asset',async(_,file)=>{
    const model=/^models\/(A_Classic|B_Bracelet)(_Lite)?\.glb$/
    const skin=/^assets\/skin[01]-(256|512|1024|2096|4000)\.jpg$/
    if(typeof file!=='string'||(!model.test(file)&&!skin.test(file)))throw Error('Неизвестный ресурс')
    return new Uint8Array(await fs.readFile(path.join(__dirname,'..',file)))
  })
  ipcMain.handle('windows',async()=>{
    const items=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0},fetchWindowIcons:false})
    windows=new Map(items.filter(w=>w.name&&!w.name.startsWith('HandTS')).map(w=>[w.id,w]))
    return [...windows.values()].map(({id,name})=>({id,name}))
  })
  ipcMain.handle('select',(_,id)=>{selected=windows.get(id);windows.clear();if(!selected)throw Error('Снова выберите окно')})
  ipcMain.handle('controls',(_,port)=>readControls(port))
  const hotkey=globalShortcut.register('CommandOrControl+Alt+H',()=>overlay(!previous))
  ipcMain.handle('top',(_,v)=>{if(!hotkey)throw Error('Сочетание Ctrl+Alt+H занято');overlay(!!v)})
  ipcMain.on('close',()=>win.close())
  ipcMain.on('min',()=>win.minimize())
  win.once('ready-to-show',()=>win.show())
  win.loadFile(path.join(__dirname,'../index.html'))
})
app.on('will-quit',()=>globalShortcut.unregisterAll())
app.on('window-all-closed',()=>app.quit())
