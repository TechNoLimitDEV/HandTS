const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {Animator,profile,patch,match,decode}=require('../src/motion.js')
test('2ES6 reference points: white controller, black train brake, auxiliary opt-in',()=>{
 const p=profile()
 assert.deepEqual(p.points.slice(0,2).map(([x,y])=>[Math.round(x*1149),Math.round(y*700)]),[[399,668],[876,605]])
 assert.equal(p.aux,false)
 p.points[0][0]=.9
 assert.notEqual(profile().points[0][0],.9)
})
test('Open Rails GET payload, late controls and missing values',()=>{
 const r=(TypeName,RangeFraction)=>({TypeName,RangeFraction})
 assert.deepEqual(decode([r('THROTTLE:0',.4),r('ENGINE_BRAKE',1.1),r('TRAIN_BRAKE',-.2)]),[.4,0,1])
 assert.deepEqual(decode([r('TRAIN_BRAKE',.1),r('TRAIN_BRAKE',.6),r('Throttle',null)]),[null,.1,null])
 assert.deepEqual(decode([{typeName:'REGULATOR',rangeFraction:.29}]),[.29,null,null])
 assert.throws(()=>decode({}))
})
test('only a change in auxiliary brake triggers transfer, then return to main brake',()=>{
 const a=new Animator(),p=profile()
 a.set([.2,.3,.4],true);assert.equal(a.goal,0)
 a.set([.2,.3,.9],false);assert.equal(a.goal,0)
 p.aux=true;a.set([null,.3,.5],true);assert.equal(a.goal,1)
 assert.equal(a.target[0],.2)
 a.step(.34,p);const hand=a.views(p,1,false)[1]
 assert.ok(hand.grip<.15&&hand.y<.82)
 a.step(.5,p);assert.equal(a.hand,1)
 a.set([null,.4,.2],true);assert.equal(a.goal,0)
 a.step(1,p);assert.equal(a.hand,0)
})
test('tracking estimates displacement and rejects flat background',()=>{
 const data=new Uint8Array(90*92);data.width=90
 assert.equal(patch(data,15,30),null)
 for(let x=35;x<47;x++)for(let y=29;y<53;y++)data[y*90+x]=x*y%256
 const ref=patch(data,40,39),shifted=new Uint8Array(data.length)
 shifted.width=90;shifted.set(data.subarray(0,-720),90*7-6)
 assert.deepEqual(match(shifted,ref),[-6,7])
 assert.equal(match(Object.assign(new Uint8Array(90*92),{width:90}),ref),null)
})
for(const file of fs.readdirSync('models').filter(x=>x.endsWith('.glb'))){
 test(file+' • both hands, 34 joints, three animations and valid indexed geometry',()=>{
   const b=fs.readFileSync('models/'+file)
   assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length)
   const n=b.readUInt32LE(12),g=JSON.parse(b.toString('utf8',20,20+n))
   assert.equal(g.buffers[0].byteLength+28+n,b.length)
   assert.deepEqual(g.skins.map(s=>s.joints.length),[17,17])
   assert.deepEqual(g.animations.map(a=>a.name),['Grip','Controller','Brake_395_to_254'])
   for(const v of g.bufferViews)assert.ok(v.byteOffset+v.byteLength<=g.buffers[0].byteLength)
   const view=i=>{
     const v=g.bufferViews[g.accessors[i].bufferView],start=28+n+v.byteOffset
     return b.subarray(start,start+v.byteLength)
   }
   for(const m of g.meshes)for(const p of m.primitives){
     const len=g.accessors[p.attributes.POSITION].count
     const idx=view(p.indices),weights=view(p.attributes.WEIGHTS_0),joints=view(p.attributes.JOINTS_0)
     for(let i=0;i<idx.length;i+=2)assert.ok(idx.readUInt16LE(i)<len)
     for(let i=0;i<len;i++){
       let sum=0
       for(let k=0;k<4;k++){sum+=weights.readFloatLE(16*i+k*4);assert.ok(joints[i*4+k]<17)}
       assert.ok(Math.abs(sum-1)<.00001)
     }
   }
 })
}
test('texture files have the actual requested dimensions',()=>{
 for(const id of [0,1])for(const r of [256,512,1024,2096,4000]){
   const b=fs.readFileSync('assets/skin'+id+'-'+r+'.jpg')
   const i=b.indexOf(Buffer.from([255,192]));assert.ok(i>0)
   assert.equal(b.readUInt16BE(i+5),r);assert.equal(b.readUInt16BE(i+7),r)
 }
})
test('loopback API adapter makes a read-only request to the exact Open Rails endpoint',async t=>{
 const api=require('../src/openrails.cjs'),http=require('node:http')
 const server=http.createServer((req,res)=>{
   assert.equal(req.method,'GET')
   assert.equal(req.url,'/API/CABCONTROLS')
   res.end(JSON.stringify([{TypeName:'TRAIN_BRAKE',RangeFraction:.72}]))
 })
 await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve))
 t.after(()=>{server.closeAllConnections();server.close()})
 await assert.rejects(api(65536))
 assert.deepEqual(decode(await api(server.address().port)),[null,.72,null])
})
