// Minimal glTF 2.0 reader for the bundled, tightly packed, skinned GLBs.
(function () {
'use strict'
const mul=(a,b)=>{
  const c=new Float32Array(16)
  for(let j=0;j<16;j+=4)for(let i=0;i<4;i++)c[i+j]=a[i]*b[j]+a[i+4]*b[j+1]+a[i+8]*b[j+2]+a[i+12]*b[j+3]
  return c
}
function trs([x,y,z,w],[a,b,c]=[0,0,0]){
  return [1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),0,2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),0,
    2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y),0,a,b,c,1]
}
const rot=(i,t)=>{let q=[0,0,0,Math.cos(t/2)];q[i]=Math.sin(t/2);return trs(q)}
const trans=(x,y,z)=>trs([0,0,0,1],[x,y,z])
function readGLB(bytes){
  const head=new DataView(bytes), len=head.getUint32(12,true)
  if(head.getUint32(0,true)!==0x46546c67 || bytes.byteLength!==head.getUint32(8,true))throw Error('Повреждён GLB')
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)))
  function get(i){
    const a=doc.accessors[i],v=doc.bufferViews[a.bufferView]
    const T={5126:Float32Array,5123:Uint16Array,5121:Uint8Array}[a.componentType]
    return new T(bytes,28+len+v.byteOffset,v.byteLength/T.BYTES_PER_ELEMENT)
  }
  const grip=doc.animations.find(a=>a.name==='Grip'), pose={}
  for(const ch of grip.channels)pose[ch.target.node]=get(grip.samplers[ch.sampler].output)
  return doc.skins.map((skin,id)=>{
    const bind=get(skin.inverseBindMatrices)
    const bones=skin.joints.map((n,k)=>{
      const parent=skin.joints.findIndex(p=>doc.nodes[p].children?.includes(n))
      return {parent,xyz:doc.nodes[n].translation,q:pose[n],ib:bind.slice(k*16,k*16+16)}
    })
    function matrices(t){
      const world=[],out=new Float32Array(16*bones.length)
      bones.forEach(({parent,xyz,q,ib},i)=>{
        // Stagger fingers, retaining exact open and closed poses.
        const phase=i<2?0:[.05,.09,.13,.17,0][Math.floor((i-2)/3)]||0
        const curl=Math.max(0,Math.min(1,(t-phase)/(1-phase)))
        const v=Array.from(q.subarray(0,4),(x,k)=>x*(1-curl)+q[4+k]*curl),m=Math.hypot(...v)
        const local=trs(v.map(x=>x/m),xyz)
        world.push(parent<0?local:mul(world[parent],local))
        out.set(mul(world[i],ib),16*i)
      })
      return out
    }
    return {matrices,parts:doc.meshes[id].primitives.map(p=>({
      mat:p.material,indices:get(p.indices),attrs:Object.fromEntries(Object.entries(p.attributes).map(([k,v])=>[k,get(v)]))
    }))}
  })
}
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec2 texcoord;
layout(location=3) in vec3 color;
layout(location=4) in vec4 joints;
layout(location=5) in vec4 weights;
uniform mat4 bones[17], model;
uniform vec4 screen;
out vec3 normal, albedo;
out float arm;
out vec2 uv;
void main(){
  ivec4 j=ivec4(joints);
  mat4 m=model*(bones[j.x]*weights.x+bones[j.y]*weights.y+bones[j.z]*weights.z+bones[j.w]*weights.w);
  vec3 p=(m*vec4(pos,1.)).xyz;
  gl_Position=vec4(screen.xy+p.xy*screen.zw,-p.z,1.);
  normal=mat3(m)*norm;
  arm=pos.z; uv=texcoord; albedo=color;
}`
const frag=`#version 300 es
precision highp float;
in vec3 normal,albedo;
in float arm;
uniform float sleeve;
in vec2 uv;
uniform int material;
uniform sampler2D image;
uniform float light;
out vec4 pixel;
void main(){
  vec3 n=normalize(normal);
  if(n.z<0.)n=-n;
  vec3 base=albedo;
  if(material==0){
    vec3 skin=texture(image,uv).rgb;
    base*=pow(skin,vec3(2.2));
    float l=dot(skin,vec3(.33));
    n=normalize(n+vec3(-dFdx(l),-dFdy(l),0.)*.40);
  }
  if(sleeve>.5 && arm>.066){
    float rib=.86+.14*cos(arm*1450.);
    base=vec3(.016,.027,.046)*rib*(arm<.079?.62:1.);
  }
  vec3 L=normalize(vec3(-.5,.85,.56));
  vec3 H=normalize(L+vec3(0.,0.,1.));
  float key=max(0.,(dot(n,L)+.24)/1.24);
  float rim=pow(1.-max(n.z,0.),3.)*.33;
  vec3 diffuse=vec3(.29,.305,.33)+vec3(.89,.83,.78)*key+vec3(.32,.41,.54)*max(0.,dot(n,normalize(vec3(.85,.65,-.1))));
  bool metal=material==3||material==4;
  float spec=pow(max(0.,dot(n,H)),metal?42.:25.)*(metal?.63:material==1?.105:.024);
  vec3 rgb=base*diffuse+spec+rim*vec3(.105,.152,.176);
  if(metal)rgb+=base*(pow(n.y*.5+.5,4.)*2.1+rim);
  rgb=pow(max(rgb,vec3(0)),vec3(1./2.2))*light*mix(vec3(.81,1.,.87),vec3(1.),min(light,1.));
  pixel=vec4(rgb,1.);
}`
async function readBytes(path){
  if(window.embedded?.[path]){
    const b=atob(window.embedded[path])
    const a=new Uint8Array(b.length)
    for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i)
    return a.buffer
  }
  if(window.desktop){
    const bytes=await window.desktop.asset(path)
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  }
  const response=await fetch(path)
  if(!response.ok)throw Error('Не удалось открыть '+path)
  return response.arrayBuffer()
}
class HandRenderer{
  constructor(canvas){
    const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:false})
    if(!gl)throw Error('Требуется WebGL 2. Проверьте аппаратное ускорение браузера.')
    this.gl=gl;this.canvas=canvas;this.revision=0
    const program=gl.createProgram()
    for(const [type,code] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
      const shader=gl.createShader(type)
      gl.shaderSource(shader,code);gl.compileShader(shader)
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program,shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST)
    for(const name of ['model','screen','material','bones','light','sleeve'])this[name]=gl.getUniformLocation(program,name)
    this.texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.texture)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    this.buffers=[];this.arrays=[]
  }
  async load(style,quality){
    const id=++this.revision,gl=this.gl
    if(quality>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw Error('Выберите меньшее разрешение текстуры')
    const label=style?'B_Bracelet':'A_Classic'
    const [data,jpg]=await Promise.all([readBytes('models/'+label+(quality<=512?'_Lite':'')+'.glb'),readBytes('assets/skin'+style+'-'+quality+'.jpg')])
    const bmp=await createImageBitmap(new Blob([jpg],{type:'image/jpeg'}))
    if(id!==this.revision){bmp.close();return}
    const hands=readGLB(data)
    this.buffers.forEach(b=>gl.deleteBuffer(b));this.arrays.forEach(a=>gl.deleteVertexArray(a))
    this.buffers=[];this.arrays=[]
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bmp)
    gl.generateMipmap(gl.TEXTURE_2D);bmp.close()
    const upload=(target,a)=>{
      const b=gl.createBuffer();this.buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,a,gl.STATIC_DRAW)
    }
    this.count=0
    for(const hand of hands)for(const p of hand.parts){
      const vao=gl.createVertexArray();this.arrays.push(vao);gl.bindVertexArray(vao)
      ;['POSITION','NORMAL','TEXCOORD_0','COLOR_0','JOINTS_0','WEIGHTS_0'].forEach((attr,i)=>{
        const a=p.attrs[attr];if(!a)return
        upload(gl.ARRAY_BUFFER,a);gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i,[3,3,2,3,4,4][i],i===4?gl.UNSIGNED_BYTE:gl.FLOAT,false,0,0)
      })
      upload(gl.ELEMENT_ARRAY_BUFFER,p.indices);p.vao=vao;p.size=p.indices.length;this.count+=p.size/3
      delete p.attrs;delete p.indices
    }
    gl.bindVertexArray(null)
    this.hands=hands
  }
  render(views,brightness,ratio,sleeve=false){
    const gl=this.gl,c=this.canvas
    const w=Math.round(c.clientWidth*ratio),h=Math.round(c.clientHeight*ratio)
    if(!w||!h)return
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;gl.viewport(0,0,w,h)}
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    if(!this.hands)return
    gl.uniform1f(this.light,brightness);gl.uniform1f(this.sleeve,sleeve?1:0)
    views.forEach(({x,y,scale,grip,pitch,yaw,roll,studio},i)=>{
      const s=i?1:-1
      const pivot=studio?trans(0,0,-.055):trans(-s*.136,.036,i?.117:.146)
      const m=[rot(0,pitch),rot(1,yaw),rot(2,roll),pivot].reduce(mul)
      gl.uniformMatrix4fv(this.model,false,m)
      gl.uniformMatrix4fv(this.bones,false,this.hands[i].matrices(grip))
      gl.uniform4f(this.screen,x*2-1,1-2*y,2*scale,2*scale*w/h)
      for(const part of this.hands[i].parts){
        gl.bindVertexArray(part.vao)
        gl.uniform1i(this.material,part.mat)
        gl.drawElements(gl.TRIANGLES,part.size,gl.UNSIGNED_SHORT,0)
      }
    })
  }
}
window.HandRenderer=HandRenderer
})()
