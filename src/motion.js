'use strict'
const Motion=(()=>{
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
  const mix=(x,y,t)=>x+(y-x)*t
  const smooth=t=>t*t*(3-2*t)
  // Pixel references are normalized against the 1149 x 700 driver's view.
  function profile(){
    return {points:[[399/1149,668/700],[876/1149,605/700],[.912,.937]],
      travel:[[0,-.072],[.013,.082],[.052,-.014]],scale:.94,light:.57,aux:false,
      angles:[-13,13,20],roll:49}
  }
  function decode(rows){
    if(!Array.isArray(rows))throw Error('Нет списка органов управления')
    const aliases=[['THROTTLE','REGULATOR','THROTTLEREGULATOR','ORTSTHROTTLE','COMBINEDPOWERHANDLE'],
      ['TRAINBRAKE','TRAINBRAKES','TRAINBRAKECONTROLLER','ORTSTRAINBRAKE','BRAKE395'],
      ['ENGINEBRAKE','ENGINEBRAKES','LOCOMOTIVEBRAKE','INDEPENDENTBRAKE','ORTSENGINEBRAKE','BRAKE254']]
    const keys=new Map()
    for(const row of rows){
      const key=String(row?.TypeName??row?.typeName??'').split(':')[0].toUpperCase().replace(/[^A-Z0-9]/g,'')
      const v=row?.RangeFraction??row?.rangeFraction
      if(key&&!keys.has(key)&&typeof v==='number'&&Number.isFinite(v))keys.set(key,clamp(v))
    }
    return aliases.map(names=>keys.get(names.find(n=>keys.has(n)))??null)
  }
  // Exact critically damped spring for a constant target over dt.
  function follow(x,v,target,dt,w){
    const d=x-target,b=v+w*d,e=Math.exp(-w*dt)
    return [target+(d+b*dt)*e,(v-w*b*dt)*e]
  }
  const minimumJerk=t=>t*t*t*(10+t*(-15+6*t))
  // Two links in screen space, distances measured in viewport widths.
  function elbow(x,y,side,aspect){
    const sx=.53+side*.235,sy=1.33/aspect
    const dx=x-sx,dy=y/aspect-sy,d=Math.max(.0001,Math.hypot(dx,dy))
    const reach=clamp(d,.041,.539),along=(.29**2-.25**2+reach**2)/(2*reach)
    const rise=Math.sqrt(Math.max(0,.29**2-along**2))
    return [sx+(along*dx-side*rise*dy)/d,sy+(along*dy+side*rise*dx)/d]
  }
  class Animator{
    constructor(){
      this.clock=0;this.velocity=[0,0,0];this.speed=[[0,0],[0,0],[0,0]]
      this.target=[0,0,0];this.value=[0,0,0];this.hand=0;this.goal=0
      this.offset=[[0,0],[0,0],[0,0]];this.to=[[0,0],[0,0],[0,0]];this.init=false
    }
    set(values,allowAux){
      const delta=values.map((v,i)=>v==null?0:Math.abs(v-this.target[i]))
      if(this.init){
        if(delta[1]>.008)this.goal=0
        else if(allowAux&&delta[2]>.008)this.goal=1
      }
      this.target=values.map((v,i)=>v??this.target[i]);this.init=true
    }
    step(dt,prof){
      this.clock+=dt
      if(!prof.aux)this.goal=0
      this.hand+=clamp(this.goal-this.hand,-dt/.74,dt/.74)
      for(let i=0;i<3;i++){
        ;[this.value[i],this.velocity[i]]=follow(this.value[i],this.velocity[i],this.target[i],dt,25)
        for(let j=0;j<2;j++){
          ;[this.offset[i][j],this.speed[i][j]]=follow(this.offset[i][j],this.speed[i][j],this.to[i][j],dt,34)
        }
      }
    }
    views(prof,grip,vision,aspect=1149/700,alive=true){
      const t=minimumJerk(clamp((this.hand-.12)/.76)),lift=Math.sin(Math.PI*t)
      const release=minimumJerk(clamp(Math.min(this.hand,1-this.hand)/.27))
      const points=prof.points.map((p,i)=>p.map((x,j)=>x+(vision?this.offset[i][j]:prof.travel[i][j]*this.value[i])))
      return [-1,1].map((s,i)=>{
        const angle=i?mix(prof.angles[1],prof.angles[2],t):prof.angles[0]
        const v=vision?clamp((i?mix(this.offset[1][1],this.offset[2][1],t):this.offset[0][1])/(prof.travel[i][1]||1)):i?mix(this.value[1],this.value[2],t):this.value[0]
        const x=i?mix(points[1][0],points[2][0],t)-.018*lift:points[0][0]
        const y=i?mix(points[1][1],points[2][1],t)-.106*lift:points[0][1]
        const [ex,ey]=elbow(x,y,s,aspect)
        const turn=clamp(Math.atan2(ex-x,ey-y/aspect),-.95,.95)
        const breath=alive?Math.sin(this.clock*1.51+i*.2)*.009:0
        const tension=alive?.009*(1+Math.sin(this.clock*2.37+i)):0
        return {x,y,pitch:.71+(i?lift*.19:0)-v*.105+breath,
          roll:-s*prof.roll*Math.PI/180+.12*turn,
          yaw:angle*Math.PI/180+s*v*.081+.19*turn+(i?.23*lift:0),
          scale:prof.scale,grip:clamp(grip*(1-tension)*(i?1-.94*release:1))}
      })
    }
  }
  // Translation-only template matching on a small grayscale patch of the chosen window.
  // A patch excludes its own frame border. Low-contrast or lost targets stay still.
  function patch(frame,x,y,w=7,h=10){
    if(x<w||x+w>=frame.width||y<h||y+h>=frame.length/frame.width)return null
    const samples=[]
    let min=255,max=0
    for(let j=-h;j<=h;j+=2)for(let i=-w;i<=w;i+=2){
      const v=frame[(y+j)*frame.width+x+i];if(v===undefined)return null
      min=Math.min(min,v);max=Math.max(max,v);samples.push([j*frame.width+i,v])
    }
    return max-min<10?null:{x,y,w,h,samples}
  }
  function match(frame,p,prev=[0,0],radius=32){
    if(!p)return null
    const {x,y,w,h,samples}=p,W=frame.width,H=frame.length/W
    let cost=Infinity,hit=null
    for(let j=Math.max(h-y,-radius);j<=Math.min(H-h-1-y,radius);j++)
      for(let i=Math.max(w-x,-radius);i<=Math.min(W-w-1-x,radius);i++){
        const base=(y+j)*W+x+i
        let sum=(Math.abs(i-prev[0])+Math.abs(j-prev[1]))*.036*samples.length
        for(let n=0;n<samples.length&&sum<cost;n++)sum+=Math.abs(frame[base+samples[n][0]]-samples[n][1])
        if(sum<cost){cost=sum;hit=[i,j]}
      }
    return cost/samples.length<15?hit:null
  }
  return {follow,elbow,profile,decode,Animator,match,patch,clamp}
})()
if(typeof module!=='undefined')module.exports=Motion
