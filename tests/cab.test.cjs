const test=require('node:test')
const assert=require('node:assert/strict')
const {detect,features,W,H}=require('../src/cab.js')
const {Animator,profile,follow,elbow}=require('../src/motion.js')
// Only the sparse descriptor samples are needed, no user screenshot.
function fixture(dx=0,dy=0,move=0,limit=7){
  const img=new Uint8Array(W*H).fill(90)
  features.slice(0,limit).forEach(([x,y,step,v],id)=>{
    for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
      const index=(y+dy+j*step+(id===5?move:0))*W+x+dx+i*step
      img[index]=Math.round(90+170*v[(j+4)*9+i+4])
    }
  })
  return img
}
test('2ES6 camera translation and independent throttle motion',()=>{
  const initial=detect(fixture())
  assert.equal(initial.count,5)
  const p=detect(fixture(-3,-2,-10),initial)
  assert.deepEqual(p.seen,[true,true])
  assert.deepEqual(p.points.map(([x,y])=>[Math.round(x*W),Math.round(y*H)]),[[130,211],[290,200]])
})
test('2ES6 cold start, linear brightness and missing handles',()=>{
  const p=detect(fixture(-21,-15).map(x=>x*.7+13))
  assert.equal(p.dx,-21)
  assert.equal(p.dy,-15)
  assert.deepEqual(detect(fixture(0,0,0,5)).seen,[false,false])
})
test('no lock on blank frame, random noise, two gauges or invalid dimensions',()=>{
  let seed=123
  for(const img of [fixture(0,0,0,2),new Uint8Array(17),new Uint8Array(W*H),fixture().map(()=>((seed=Math.imul(seed,1664525)+1013904223)>>>24))])
    assert.equal(detect(img),null)
})
test('spring response independent of frame rate',()=>{
  for(const hz of [30,60,120]){
    let x=0,v=0
    for(let i=0;i<hz/10;i++)[x,v]=follow(x,v,1,1/hz,25)
    assert.ok(Math.abs(x-(1-3.5*Math.exp(-2.5)))<1e-9)
  }
})
test('grip releases before travel and closes after landing, elbow link lengths',()=>{
  const a=new Animator(),p=profile()
  p.aux=true;a.goal=1
  a.step(.075,p)
  const r=a.views(p,1,false)[1]
  assert.equal(r.x,p.points[1][0]);assert.ok(r.grip<.9)
  a.step(.67,p)
  assert.equal(a.views(p,1,false,1.64,false)[1].grip,1)
  const [x,y]=elbow(.76,.86,1,1.64)
  assert.ok(Math.abs(Math.hypot(.76-x,.86/1.64-y)-.25)<1e-6)
  assert.ok(Math.abs(Math.hypot(.765-x,1.33/1.64-y)-.29)<1e-6)
})
