'use strict'
;(()=>{
const $=id=>document.getElementById(id)
const {clamp,Animator,profile,decode,match,patch}=Motion
const service=window.desktop
const anim=new Animator(),can=$('view'),stage=$('stage')
const markers=Array.from($('markers').children)
let studio=true,overlay=false,style=0,quality=1024,prof,playing=false,t0=0,tilt=1.12,pan=.05,zoom=1
let refRatio=1149/700,grip=.37,mode='manual',stream,refs=null,offsets,epoch=0
let lock=null,misses=0,nextSearch=0,ambient=.57,apiAt=0,apiValues=[],auxRef=null
const automatic=()=>$('auto').checked&&$('profile').selectedIndex<2
const capturing=()=>mode==='vision'||mode==='hybrid'
function status(message,found=false){
  $('recognition').textContent=message
  $('recognition').dataset.found=String(found)
}
function clearLock(){
  lock=null;misses=0;nextSearch=0;auxRef=null;ambient=.57
  anim.offset=[[0,0],[0,0],[0,0]];anim.speed=[[0,0],[0,0],[0,0]]
  anim.to=[[0,0],[0,0],[0,0]]
  can.style.opacity='1';stale=true
}
let renderer,last=0,stale=true,clean=0
function note(s=''){$('notice').textContent=s;$('notice').hidden=!s}
function store(key,value){try{localStorage.setItem('handts.v1.'+key,JSON.stringify(value))}catch{}}
function read(key,def){try{return JSON.parse(localStorage.getItem('handts.v1.'+key))??def}catch{return def}}
function persist(){store('profile'+$('profile').selectedIndex,prof);stale=true}
function layout(){
  const w=$('space').clientWidth,h=$('space').clientHeight
  stage.style.width=(studio?w:Math.min(w,h*refRatio))+'px'
  stage.style.height=(studio?h:Math.min(h,w/refRatio))+'px'
  stale=true
}
new ResizeObserver(layout).observe($('space'))
function resetOrbit(){tilt=1.12;pan=.05;zoom=1;stale=true}
function modeText(){
  $('side').textContent=anim.goal?'Тормоз · № 254':'Тормоз · № 395'
  $('brake').textContent=anim.goal?'Кран № 395':'Кран № 254'
  $('brake').disabled=!prof.aux||mode!=='manual'
  $('legend').textContent=studio?(style?'Б  /  С браслетом':'А  /  Классика'):$('profile').value
  $('tip').textContent=studio?'Перетащите модель для поворота · Колесо для масштаба':'Слева — белый контроллер. Справа — чёрный тормоз.'
  $('play').innerHTML=playing?'Ⅱ &nbsp; Пауза':'▶ &nbsp; Анимация'
  if(prof.aux&&!studio&&$('adjust').open)$('tip').textContent='Точка № 254 примерная. Уточните её по своей кабине.'
}
function updateMarkers(){
  $('markers').hidden=studio||!$('adjust').open
  markers.forEach((el,i)=>{
    const p=(lock?.points[i]||prof.points[i]).map((x,j)=>x+($('end').checked?prof.travel[i][j]:0))
    el.style.left=p[0]*100+'%';el.style.top=p[1]*100+'%';el.hidden=i===2&&!prof.aux
  })
  stale=true
}
function view(isStudio){
  const changed=studio!==isStudio
  studio=isStudio
  can.classList.toggle('cab-shadow',!studio)
  can.style.opacity=!studio&&stream&&automatic()&&!lock?'0':'1'
  if(changed){grip=studio&&mode==='manual'?.37:1;$('grip').value=grip*100;labels()}
  $('studio').classList.toggle('selected',studio);$('cab').classList.toggle('selected',!studio)
  $('video').hidden=studio||!stream;$('back').hidden=studio||!!stream||!$('back').src
  $('grid').hidden=!studio&&(! $('back').hidden||!!stream)
  modeText();updateMarkers();layout()
}
function labels(){
  for(const k of ['grip','control','train']){
    const el=$(k);el.parentNode.querySelector('output').textContent=el.value+'%'
  }
}
function sync(){
  $('scale').value=100*prof.scale;$('light').value=100*prof.light
  $('size').textContent=$('scale').value+'%';$('lux').textContent=$('light').value+'%'
  $('aux').checked=prof.aux;$('roll').value=prof.roll
  document.querySelector('.aux').hidden=!prof.aux
  ;['angL','angR','angA'].forEach((id,i)=>$(id).value=prof.angles[i])
  if(!prof.aux)anim.goal=0
  modeText();updateMarkers()
}
function resample(){
  clearLock()
  refs=null;anim.to=[[0,0],[0,0],[0,0]]
  if(stream)$('info').textContent=automatic()?'Поиск 2ЭС6…':'Проверьте метки и нажмите «Запомнить вручную».'
}
function chooseProfile(reset=false){
  const k=$('profile').selectedIndex
  prof=reset?profile():read('profile'+k,profile())
  store('active',k);resample();sync();persist()
  $('auto').disabled=k===2
  if(!stream&&$('back').naturalWidth&&mode==='manual')scanPhoto()
  else status(automatic()?'Ожидание кадра 2ЭС6':'Ручная калибровка')
}
function manual(){
  anim.target[0]=Number($('control').value)/100
  anim.target[1+anim.goal]=Number($('train').value)/100
  grip=Number($('grip').value)/100;labels();stale=true
}
function stop(){playing=false;modeText();stale=true}
$('studio').onclick=()=>view(true)
$('cab').onclick=()=>view(false)
$('resetView').onclick=()=>{resetOrbit();stop();if(mode==='manual'){$('control').value=$('train').value=0;anim.goal=0;$('grip').value=studio?37:100;manual();modeText()}}
$('a').onclick=()=>load(0);$('b').onclick=()=>load(1)
$('quality').onchange=()=>load(style)
$('defaults').onclick=()=>chooseProfile(true)
$('profile').onchange=()=>{chooseProfile();view(false)}
$('adjust').ontoggle=()=>{if($('adjust').open)view(false);updateMarkers();modeText()}
$('end').onchange=()=>{
  if(mode==='manual'){
    $('control').value=$('train').value=$('end').checked?100:0
    stop();manual()
  }
  updateMarkers()
}
for(const k of ['aux','light','scale','roll','angL','angR','angA']){
  $(k).oninput=()=>{
    prof.aux=$('aux').checked;prof.light=$('light').value/100;prof.scale=$('scale').value/100
    prof.roll=+$('roll').value;prof.angles=['angL','angR','angA'].map(id=>+$(id).value)
    if(k==='aux'){resample();if(!stream&&$('back').naturalWidth)scanPhoto()}
    sync();persist()
  }
}
markers.forEach((marker,i)=>{
  marker.onpointerdown=e=>{
    if(i<2&&automatic()){$('auto').checked=false;$('auto').onchange()}
    marker.setPointerCapture(e.pointerId)
  }
  marker.onpointermove=e=>{
    if(!marker.hasPointerCapture(e.pointerId))return
    const b=stage.getBoundingClientRect()
    const at=[clamp((e.clientX-b.left)/b.width,.012,.988),clamp((e.clientY-b.top)/b.height,.012,.988)]
    if($('end').checked)prof.travel[i]=at.map((x,j)=>x-prof.points[i][j])
    else prof.points[i]=at
    resample();persist();updateMarkers()
  }
})
$('picture').onclick=()=>$('photo').click()
$('photo').onchange=()=>{
  const f=$('photo').files[0]
  if(f&&['image/jpeg','image/png','image/webp'].includes(f.type)){
    if(stream){$('mode').value='manual';setMode()}
    if($('back').src.startsWith('blob:'))URL.revokeObjectURL($('back').src)
    $('back').src=URL.createObjectURL(f)
  }
}
$('back').onload=()=>{refRatio=$('back').naturalWidth/$('back').naturalHeight;view(false);scanPhoto()}
$('back').onerror=()=>note('Этот снимок не удалось открыть')
let start
can.onpointerdown=e=>{can.setPointerCapture(e.pointerId);start=[e.clientX,e.clientY,pan,tilt]}
can.onpointermove=e=>{
  if(studio&&can.hasPointerCapture(e.pointerId)&&start){
    pan=start[2]+.009*(e.clientX-start[0]);tilt=start[3]+.009*(e.clientY-start[1]);stale=true
  }
}
can.onwheel=e=>{if(studio){zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.4,3.5);e.preventDefault();stale=true}}
for(const k of ['grip','control','train'])$(k).oninput=()=>{stop();manual()}
$('play').onclick=()=>{playing=!playing;t0=performance.now();modeText()}
$('brake').onclick=()=>{stop();anim.goal=1-anim.goal;$('train').value=anim.target[1+anim.goal]*100;modeText();labels()}
async function load(n){
  style=n;quality=+$('quality').value
  $('a').classList.toggle('selected',!n);$('b').classList.toggle('selected',!!n)
  $('mesh').textContent=quality<=512?'Облегчённая сетка · до 30 кадров/с':'Полная сетка · до 120 кадров/с'
  $('count').textContent='Загрузка…'
  store('style',style);store('quality',quality);modeText();note()
  try{
    await renderer.load(n,quality)
    $('count').textContent=renderer.count.toLocaleString('ru-RU')+' треугольников'
    stale=true
  }catch(e){note(e.message);$('count').textContent='Ошибка загрузки'}
}
function render(now){
  requestAnimationFrame(render)
  if(now-last<(quality<=512?32:8))return
  const dt=clamp((now-last)*.001,0,.09);last=now
  if(playing){
    const t=(now-t0)*.001
    const loop=t%9
    anim.goal=Number(prof.aux&&loop>4.1&&loop<8.25)
    anim.target=[.5-.5*Math.cos(t*1.24),.5-.5*Math.cos(t*1.73),.5-.5*Math.cos(t*1.3)]
    grip=studio?.54+.46*Math.cos(t*2.15):.92+.08*Math.cos(t*2.15)
    $('control').value=anim.target[0]*100;$('train').value=anim.target[anim.goal+1]*100;$('grip').value=grip*100
    modeText();labels();stale=true
  }
  if((!studio&&$('alive').checked)||stale||anim.hand!==anim.goal||anim.target.some((v,i)=>Math.abs(v-anim.value[i])>.0005)||
    anim.to.some((p,i)=>p.some((v,j)=>Math.abs(v-anim.offset[i][j])>.00012)))clean=2
  if(clean<=0)return
  clean--;stale=false
  anim.step(dt,prof)
  const poses=studio&&!overlay?[-1,1].map((s,i)=>({
    studio:true,x:.5,y:.5,grip:grip*(i?1-.94*Math.sin(Math.PI*anim.hand):1),
    scale:zoom*Math.min(1.85,2.05*can.clientHeight/can.clientWidth),pitch:tilt,yaw:pan,
    roll:s*.04+(i?anim.value[1+anim.goal]:-anim.value[0])*.18
  })):anim.views(prof,grip,capturing(),can.clientWidth/Math.max(can.clientHeight,1),$('alive').checked)
  if(lock&&!studio){
    for(const [i,pose] of poses.entries()){
      pose.scale*=lock.s
      if(!stream){
        const at=lock.points[i]
        const blend=i?1-anim.hand:1
        pose.x+=(at[0]-prof.points[i][0])*blend
        pose.y+=(at[1]-prof.points[i][1])*blend
      }
    }
  }
  const light=prof.light*($('ambient').checked?ambient/.57:1)
  renderer.render(poses,studio&&!overlay?1:clamp(light,.18,1.25),quality<=512?1:Math.min(devicePixelRatio,1.75),$('sleeve').checked)
}
// Selected-window tracking. No frames are written or transmitted.
const sample=document.createElement('canvas');sample.width=Cab.W
const ctx=sample.getContext('2d',{willReadFrequently:true})
function gray(video=$('video')){
  const height=video.videoHeight||video.naturalHeight
  if(!height)return null
  const w=sample.width,h=Math.round(w*height/(video.videoWidth||video.naturalWidth))
  if(h<1||h>1024)return null
  if(sample.height!==h)sample.height=h
  ctx.drawImage(video,0,0,w,h)
  const rgba=ctx.getImageData(0,0,w,h).data
  const data=new Uint8Array(w*h);data.width=w
  for(let i=0;i<data.length;i++)data[i]=(rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])>>2
  return data
}
function describe(found){
  status('2ЭС6 · '+found.count+'/5 ориентиров · '+['тяга','тормоз'].map((name,i)=>name+(found.seen[i]?' ✓':' ≈')).join(' · '),true)
}
function scanPhoto(){
  clearLock()
  if(!automatic()){status('Ручная калибровка');return}
  const img=gray($('back'))
  lock=img&&Cab.detect(img)
  if(lock){ambient=lock.light;describe(lock)}
  else status('Кабина не распознана. Используется профиль вручную.')
  updateMarkers()
}
for(const id of ['auto','alive','ambient','sleeve']){
  $(id).checked=read(id,$(id).checked)
  $(id).onchange=()=>{
    store(id,$(id).checked);stale=true
    if(id==='auto'){
      resample();status(automatic()?'Поиск 2ЭС6…':'Ручная калибровка')
      if(!stream&&$('back').naturalWidth&&mode==='manual')scanPhoto()
      $('adjust').open=!automatic()
    }
  }
}
function acquire(img){
  const now=performance.now()
  if(!lock&&now<nextSearch)return
  const hit=img&&Cab.detect(img,lock)
  if(!hit){
    if(lock&&++misses<3)return
    clearLock();nextSearch=now+600
    can.style.opacity=studio?'1':'0'
    status('Поиск 2ЭС6… Проверьте ракурс или отключите автопоиск.')
    return
  }
  misses=0;can.style.opacity='1'
  const first=!lock
  if(lock)hit.s=lock.s+.35*(hit.s-lock.s)
  ambient=first?hit.light:ambient+.12*(hit.light-ambient)
  const api=mode==='hybrid'&&now-apiAt<1800
  const h=img.length/Cab.W
  if(prof.aux){
    const [x,y]=prof.points[2]
    const px=x*Cab.W*hit.s+hit.dx,py=y*Cab.H*hit.s+hit.dy
    if(!auxRef)auxRef=patch(img,Math.round(px),Math.round(py),6,6)
    const shift=auxRef&&match(img,auxRef,[px-auxRef.x,py-auxRef.y],22)
    hit.points.push(shift?[(auxRef.x+shift[0])/Cab.W,(auxRef.y+shift[1])/h]:[px/Cab.W,py/h])
    hit.seen.push(!!shift)
  }
  for(const [i,point] of hit.points.entries()){
    const old=lock?.points[i]
    const telemetry=api&&apiValues[i]!=null
    if(i&&old&&hit.seen[i]&&lock.seen[i]&&!telemetry){
      const motion=Math.hypot((point[0]-old[0])*Cab.W-hit.dx+lock.dx,(point[1]-old[1])*h-hit.dy+lock.dy)
      if(motion>2.5&&Math.abs(hit.s-lock.s)<.01)anim.goal=i-1
    }
    anim.to[i]=point.map((v,j)=>{
      const base=prof.points[i][j]
      if(!hit.seen[i]&&telemetry)return v-base+prof.travel[i][j]*apiValues[i]*hit.s*(j?Cab.H/h:1)
      if(!hit.seen[i]&&old&&!telemetry){
        const motion=j?(hit.dy-lock.dy)/h:(hit.dx-lock.dx)/Cab.W
        point[j]=clamp(old[j]+motion)
        return point[j]-base
      }
      return v-base
    })
    if(first)anim.offset[i]=anim.to[i].slice()
  }
  lock=hit;describe(hit);stale=true;modeText()
  if($('adjust').open)updateMarkers()
}
function track(){
  if(!stream||!capturing())return
  if(automatic()){if(lock||performance.now()>=nextSearch)acquire(gray());return}
  if(!refs)return
  const img=gray()
  if(!img||sample.height!==refs.h){resample();return}
  const delta=[0,0,0],lost=[]
  refs.items.forEach((ref,i)=>{
    const at=match(img,ref,offsets[i])
    if(at){
      delta[i]=Math.hypot(at[0]-offsets[i][0],at[1]-offsets[i][1])
      offsets[i]=at;anim.to[i]=[at[0]/sample.width,at[1]/sample.height]
    }else lost.push(['контроллер','тормоз','№ 254'][i])
  })
  if(delta[1]>2)anim.goal=0
  else if(prof.aux&&delta[2]>2)anim.goal=1
  $('info').textContent=lost.length?'Потеряна метка — '+lost.join(', '):'Отслеживание включено'
  modeText()
}
setInterval(track,65)
function stopCapture(){
  clearLock()
  if(stream)stream.getTracks().forEach(t=>t.stop())
  stream=null;refs=null;$('video').srcObject=null
  refRatio=$('back').naturalWidth/$('back').naturalHeight||1149/700
}
async function windows(){
  const sources=await service.windows()
  $('windows').replaceChildren(...sources.map(w=>new Option(w.name,w.id)))
}
$('capture').onclick=async()=>{
  try{
    const epochBefore=epoch
    $('capture').disabled=true
    stopCapture();await service.select($('windows').value)
    if(epochBefore!==epoch)return
    const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:20,max:24}},audio:false})
    if(epoch!==epochBefore){s.getTracks().forEach(t=>t.stop());return}
    stream=s
    s.getVideoTracks()[0].onended=()=>{if(s===stream){
      stopCapture();view(false);status('Окно закрыто')
      if(overlay)service.top(false).catch(e=>note(e.message))
      $('info').textContent='Окно закрыто'
    }}
    const v=$('video');v.srcObject=s;await v.play()
    if(epochBefore!==epoch||stream!==s)return
    refRatio=v.videoWidth/v.videoHeight;view(false);$('adjust').open=!automatic();resample()
    if(automatic()){$('info').textContent='Автопоиск 2ЭС6';track()}
  }catch(e){$('info').textContent='Не удалось показать окно. Обновите список. '+e.message}
  finally{$('capture').disabled=false}
}
$('track').onclick=()=>{
  const img=gray()
  if(!stream||!img){$('info').textContent='Сначала покажите окно игры.';return}
  if(automatic()){$('auto').checked=false;$('auto').onchange()}
  const items=prof.points.slice(0,prof.aux?3:2).map(([x,y])=>patch(img,Math.round(x*sample.width),Math.round(y*sample.height)))
  if(items.includes(null)){$('info').textContent='Сдвиньте метку на контрастную границу рукоятки.';return}
  offsets=[[0,0],[0,0],[0,0]];refs={items,h:sample.height}
  $('adjust').open=false;track()
}
async function poll(id){
  if(id!==epoch)return
  try{
    const vals=decode(await service.controls(+$('port').value))
    if(id!==epoch)return
    if(vals.every(v=>v==null))throw Error('Подходящие органы управления не найдены')
    apiAt=performance.now();apiValues=vals
    anim.set(vals,prof.aux)
    $('info').textContent=['Тяга','№ 395','№ 254'].map((s,i)=>s+' '+(vals[i]==null?'—':Math.round(100*vals[i])+'%')).join('  ·  ')
    $('connection').textContent='Open Rails';$('control').value=anim.target[0]*100;$('train').value=anim.target[1+anim.goal]*100
    labels();modeText()
  }catch(e){
    if(id===epoch&&mode==='hybrid'){$('connection').textContent='Только окно';$('info').textContent='Open Rails недоступен. Продолжаю по изображению.'}
    else if(id===epoch){$('connection').textContent='Нет данных';$('info').textContent='Проверьте веб-сервер и порт. '+e.message}
  }
  if(id===epoch)setTimeout(()=>poll(id),550)
}
function setMode(){
  epoch++;stop();stopCapture();resample()
  mode=$('mode').value
  apiAt=0;apiValues=[];status(automatic()?'Ожидание кадра 2ЭС6':'Ручная калибровка')
  $('vision').hidden=!capturing();$('remote').hidden=mode!=='api'&&mode!=='hybrid'
  $('connection').textContent=$('mode').selectedOptions[0].textContent
  for(const id of ['play','grip','control','train'])$(id).disabled=mode!=='manual'
  $('info').textContent=''
  anim.init=false;anim.target=[0,0,0];anim.goal=0
  $('control').value=$('train').value=0
  view(false);grip=1;$('grip').value=100;labels()
  if(mode==='manual'&&$('back').naturalWidth)scanPhoto()
  if(mode==='api'||mode==='hybrid')poll(epoch)
  if(capturing())windows().catch(e=>$('info').textContent=e.message)
}
if(service){
  document.body.classList.add('electron')
  $('min').onclick=()=>service.min();$('exit').onclick=()=>service.close()
  $('refresh').onclick=()=>windows().catch(e=>$('info').textContent=e.message)
  $('mode').onchange=setMode
  $('top').onclick=()=>{
    if(capturing()&&(!stream||!(automatic()?lock:refs)))return note('Сначала захватите окно и дождитесь распознавания или запомните хват.')
    note();service.top(true).catch(e=>note(e.message))
  }
  service.onTop(on=>{
    overlay=on;document.body.classList.toggle('overlay',on)
    if(on)view(false)
    layout();stale=true
  })
}
try{
  renderer=new HandRenderer(can)
  $('profile').selectedIndex=read('active',0)
  $('quality').value=String(read('quality',1024))
  if(window.localReference)$('back').src=window.localReference
  chooseProfile();view(!window.localReference);labels()
  load(read('style',0));requestAnimationFrame(render)
}catch(e){note(e.message)}
})()
