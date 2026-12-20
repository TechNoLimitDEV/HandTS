'use strict'
;(()=>{
const $=id=>document.getElementById(id)
const {clamp,Animator,profile,decode,match,patch}=Motion
const service=window.desktop
const anim=new Animator(),can=$('view'),stage=$('stage')
const markers=Array.from($('markers').children)
let studio=true,overlay=false,style=0,quality=1024,prof,playing=false,t0=0,tilt=1.12,pan=.05,zoom=1
let refRatio=1149/700,grip=.37,mode='manual',stream,refs=null,offsets,epoch=0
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
    const p=prof.points[i].map((x,j)=>x+($('end').checked?prof.travel[i][j]:0))
    el.style.left=p[0]*100+'%';el.style.top=p[1]*100+'%';el.hidden=i===2&&!prof.aux
  })
  stale=true
}
function view(isStudio){
  const changed=studio!==isStudio
  studio=isStudio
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
  refs=null;anim.to=[[0,0],[0,0],[0,0]]
  if(stream)$('info').textContent='Проверьте метки и нажмите «Запомнить».'
}
function chooseProfile(reset=false){
  const k=$('profile').selectedIndex
  prof=reset?profile():read('profile'+k,profile())
  store('active',k);resample();sync();persist()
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
    if(k==='aux')resample()
    sync();persist()
  }
}
markers.forEach((marker,i)=>{
  marker.onpointerdown=e=>marker.setPointerCapture(e.pointerId)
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
$('back').onload=()=>{refRatio=$('back').naturalWidth/$('back').naturalHeight;view(false)}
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
  $('mesh').textContent=quality<=512?'Облегчённая сетка · до 30 кадров/с':'Полная сетка · до 60 кадров/с'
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
  if(now-last<(quality<=512?31:14))return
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
  if(stale||anim.hand!==anim.goal||anim.target.some((v,i)=>Math.abs(v-anim.value[i])>.0005)||
    anim.to.some((p,i)=>p.some((v,j)=>Math.abs(v-anim.offset[i][j])>.00012)))clean=2
  if(clean<=0)return
  clean--;stale=false
  anim.step(dt,prof)
  const poses=studio&&!overlay?[-1,1].map((s,i)=>({
    studio:true,x:.5,y:.5,grip:grip*(i?1-.94*Math.sin(Math.PI*anim.hand):1),
    scale:zoom*Math.min(1.85,2.05*can.clientHeight/can.clientWidth),pitch:tilt,yaw:pan,
    roll:s*.04+(i?anim.value[1+anim.goal]:-anim.value[0])*.18
  })):anim.views(prof,grip,mode==='vision')
  renderer.render(poses,studio&&!overlay?1:prof.light,quality<=512?1:Math.min(devicePixelRatio,1.75))
}
// Selected-window tracking. No frames are written or transmitted.
const sample=document.createElement('canvas');sample.width=576
const ctx=sample.getContext('2d',{willReadFrequently:true})
function gray(){
  const video=$('video')
  if(!video.videoHeight)return null
  const w=sample.width,h=Math.round(w*video.videoHeight/video.videoWidth)
  if(sample.height!==h)sample.height=h
  ctx.drawImage(video,0,0,w,h)
  const rgba=ctx.getImageData(0,0,w,h).data
  const data=new Uint8Array(w*h);data.width=w
  for(let i=0;i<data.length;i++)data[i]=(rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])>>2
  return data
}
function track(){
  if(!stream||!refs||mode!=='vision')return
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
setInterval(track,105)
function stopCapture(){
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
    stopCapture();await service.select($('windows').value)
    const epochBefore=epoch
    const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:12,max:15}},audio:false})
    if(epoch!==epochBefore){s.getTracks().forEach(t=>t.stop());return}
    stream=s
    s.getVideoTracks()[0].onended=()=>{if(s===stream){stopCapture();view(false);$('info').textContent='Окно закрыто'}}
    const v=$('video');v.srcObject=s;await v.play()
    refRatio=v.videoWidth/v.videoHeight;view(false);$('adjust').open=true;resample()
  }catch(e){$('info').textContent='Не удалось показать окно. Обновите список. '+e.message}
}
$('track').onclick=()=>{
  const img=gray()
  if(!img){$('info').textContent='Сначала покажите окно игры.';return}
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
    anim.set(vals,prof.aux)
    $('info').textContent=['Тяга','№ 395','№ 254'].map((s,i)=>s+' '+(vals[i]==null?'—':Math.round(100*vals[i])+'%')).join('  ·  ')
    $('connection').textContent='Open Rails';$('control').value=anim.target[0]*100;$('train').value=anim.target[1+anim.goal]*100
    labels();modeText()
  }catch(e){
    if(id===epoch){$('connection').textContent='Нет данных';$('info').textContent='Проверьте веб-сервер и порт. '+e.message}
  }
  if(id===epoch)setTimeout(()=>poll(id),550)
}
function setMode(){
  epoch++;stop();stopCapture();resample()
  mode=$('mode').value
  $('vision').hidden=mode!=='vision';$('remote').hidden=mode!=='api'
  $('connection').textContent=$('mode').selectedOptions[0].textContent
  for(const id of ['play','grip','control','train'])$(id).disabled=mode!=='manual'
  $('info').textContent=''
  anim.init=false;anim.target=[0,0,0];anim.goal=0
  $('control').value=$('train').value=0
  view(false);grip=1;$('grip').value=100;labels()
  if(mode==='api')poll(epoch)
  if(mode==='vision')windows().catch(e=>$('info').textContent=e.message)
}
if(service){
  document.body.classList.add('electron')
  $('min').onclick=()=>service.min();$('exit').onclick=()=>service.close()
  $('refresh').onclick=()=>windows().catch(e=>$('info').textContent=e.message)
  $('mode').onchange=setMode
  $('top').onclick=()=>service.top(true).catch(e=>note(e.message))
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
