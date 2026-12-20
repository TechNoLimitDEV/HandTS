from texture import uv
from geometry import *
from scipy.spatial.transform import Rotation as R
import json,struct
root=cache.parent
def ease(x):
    x=sat(x);return x*x*(3-2*x)
def normals(v,f):
    a,b,c=v[f.T];n=np.zeros_like(v);fn=np.cross(b-a,c-a)
    for l in f.T:np.add.at(n,l,fn)
    return unit(n)
def gridface(m,n,closem=False,closen=False):
    i,j=np.meshgrid(np.arange(m-1+int(closem)),np.arange(n-1+int(closen)),indexing='ij')
    i=i.ravel();j=j.ravel()
    a=i*n+j;b=((i+1)%m)*n+j;c=((i+1)%m)*n+(j+1)%n;d=i*n+(j+1)%n
    return np.r_[np.stack([a,b,c],axis=-1),np.stack([a,c,d],axis=-1)]
def basis(v,side):
    return np.array(v)[...,[0,2,1]]*[side,1,-1]
def rig(P):
    S,levels,fx,fy,fz,fl,fr,thumb=P
    j=[(0,-234,0),(0,0,0)]
    parents=[-1,0];names=['Forearm','Wrist']
    for i,name in enumerate(['Index','Middle','Ring','Little','Thumb']):
        for k,t in enumerate([0,.442,.72] if i<4 else [0,.36,.692]):
            parents.append(1 if k==0 else len(j)-1)
            names.append(name+'.'+str(k+1))
            if i<4:
                cx,cz,w,h=fdata(i,np.array([t]),P)
                j.append((cx[0],fy[i]+fl[i]*t,cz[0]-1.))
            else:j.append(thumb[k+1])
    return np.array(j),parents,names
def skinweights(v,P):
    S,levels,fx,fy,fz,fl,fr,thumb=P
    x,y,z=v.T
    wts=np.zeros((len(v),17))
    fore=ease((y+26.)/51.); wts[:,0]=1-fore;wts[:,1]=fore
    # finger weights fade into interdigital webs
    thumbZone=ease((-x-24-23*ease((y-36)/42))/9)*ease((y-5)/28)
    finger=np.argmin(np.abs(x[:,None]-fx[None,:]-sat((y[:,None]-fy[None,:])/fl[None,:])*[-5.1,-.85,3.,7.1]),axis=1)
    for i in range(4):
        cy=y-fy[i];p0=ease((cy+16.5)/31.5)*(finger==i)*(1-thumbZone)
        p1=ease((cy-fl[i]*.442+10.2)/20.4)*p0
        p2=ease((cy-fl[i]*.72+8.8)/17.6)*p1
        wts[:,1]-=p0;wts[:,2+3*i:5+3*i]=np.stack((p0-p1,p1-p2,p2),axis=1)
    p0=thumbZone*ease((y-x-54)/43)
    p1=ease((y-.6*x-76)/27)*p0
    p2=ease((y-.3*x-89)/22)*p1
    wts[:,1]-=p0;wts[:,14:]=np.stack((p0-p1,p1-p2,p2),axis=1)
    return wts
def buildgeo(st,low):
    P=params(st);S,levels,fx,fy,fz,fl,fr,thumb=P
    data=np.load(cache/f'skin{st}{low}.npz')
    v=data['v'];f=data['f'];n=normals(v,f)
    # independent UV islands share smooth normals
    back=n[f,2].mean(1)<-.24
    fi=f+len(v)*back[:,None]
    idx,remap=np.unique(fi.flatten(),return_inverse=True)
    ids=idx%len(v)
    v=v[ids];n=n[ids];f=remap.reshape(-1,3)
    tex=np.array(uv(v[:,0],v[:,1],(idx>=len(data['v'])).astype(float))).T
    x,y,z=v.T
    occ=np.ones(len(x))
    for i in range(3):
        X=(fx[i]+fx[i+1])*.5;Y=min(fy[i],fy[i+1])
        occ-=.38*g((x-X)/5.8)*g((y-Y-11)/35)*g(z/10)
    occ-=.20*g((x+45)/10)*g((y-72)/14)
    if st:occ-=.43*g((y+33)/12)
    cols=np.tile(occ[:,None],(1,3))
    pieces=[(0,v,f,n,tex,cols,skinweights(v,P))]
    def piece(mat,v,f,col,joint,normal=None):
        v=np.array(v).reshape(-1,3);f=np.array(f)
        wts=np.zeros((len(v),17));wts[:,joint]=1
        col=np.array(col).reshape(-1,3)
        pieces.append((mat,v,f,normals(v,f) if normal is None else normal,np.zeros((len(v),2)),np.broadcast_to(col,(len(v),3)),wts))
    for i in range(5):
        m,k=(7,7) if low else (13,13)
        colors=[];points=[]
        for r in np.linspace(0,1,m):
            for u in np.linspace(-1,1,k):
                s=.81+r*.163 if i<4 else .754+r*.19
                hw=([6.5,6.75,6.12,5.36,7.8][i])*(.665+.335*min(1,(4*min(r,1-r))**.41))
                if i<4:
                    q=np.array([s]);cx,cz,w,h=fdata(i,q,P);xx=u*hw
                    p=[cx[0]+xx,fy[i]+s*fl[i],cz[0]+h[0]*(1-abs(xx/w[0])**2.18)**(1/2.18)+.47-.39*u*u]
                else:
                    o,b=thumbf(np.array([s]),thumb);o=o[:,0]
                    normal=unit(np.array([-.82,-.18,.54]));axis=unit(np.array([-.26,.963,-.05]))
                    tang=unit(np.cross(axis,normal))
                    p=o+normal*(math.sqrt(b[0]**2-(u*hw)**2)+.57-.31*u*u)+tang*u*hw
                color=np.array([.69,.376,.318] if st==0 else [.81,.466,.405])
                if r<.14*(1-u*u):color=color*.7+[.27,.191,.168]
                if r>.899:color=color*.57+[.34,.279,.242]
                colors.append(color*(1-.26*abs(u)**4));points.append(p)
        f=gridface(m,k)[:,::-1]
        piece(1,points,f,colors,4+i*3)
    # braided bracelet with two leather cords, copper rings and steel clasp
    if st:
        for band in range(5):
            m,k=(64,6) if low else (152,10)
            vs=[];cs=[]
            for t in np.arange(m)*2*pi/m:
                j=band-2
                if band<3:
                    phase=t*17+band*2*pi/3
                    dy=2.74*sin(phase);dr=1.51*cos(phase*2);radius=1.68
                    color=[[.037,.025,.021],[.112,.052,.024],[.052,.029,.026]][band]
                else:
                    dy=[-7.2,7.2][band-3];dr=.05;radius=1.94
                    color=[.028,.018,.017]
                for a in np.arange(k)*2*pi/k:
                    yy=-33+dy+radius*sin(a)
                    ax,az,ww,hh=loft(np.array([yy]),levels)[:,0]
                    d=dr+radius*cos(a)+2.45
                    vs.append([ax+(ww+d+.57)*sin(t),yy,az+(hh+d+1.38)*cos(t)])
                    cs.append(np.array(color)*(1+.13*sin(t*53)))
            piece(2,vs,gridface(m,k,True,True),cs,0)
        def clasp(t0,width,material,rgb,dy,hw,thick):
            m,k=(5,8) if low else (13,16)
            vs=[]
            for t in np.linspace(t0-width,t0+width,m):
                for a in np.arange(k)*2*pi/k:
                    yy=-33+dy+hw*np.sign(sin(a))*abs(sin(a))**.32
                    ax,az,ww,hh=loft(np.array([yy]),levels)[:,0]
                    d=3.12+thick*np.sign(cos(a))*abs(cos(a))**.32
                    vs.append([ax+(ww+d+.57)*sin(t),yy,az+(hh+d+1.38)*cos(t)])
            faces=gridface(m,k,False,True)
            caps=[]
            for j in range(1,k-1):
                caps.extend([[0,j+1,j],[-k,-k+j,-k+j+1]])
            piece(material,vs,np.r_[faces,np.array(caps)%len(vs)],rgb,0)
        clasp(.31,.225,3,[.23,.25,.25],0,9.91,3.61)
        clasp(.31,.145,2,[.026,.032,.036],0,8,3.84)
        for th in [.205,.245,.285]:clasp(th,.009,4,[.79,.38,.1],0,4.3,4.16)
        for th in [-.58,-.48,.95,1.05]:
            for dy in [-7.2,7.2]:clasp(th,.029,4,[.49,.213,.068],dy,2.31,2.21)
    # extra tapered silhouette hairs on the full mesh
    if not low:
        np.random.seed(322+st);R1=np.random.uniform
        x,y,z=v.T;ids=np.flatnonzero((y<-48)&(y>-288)&(n[:,2]>-.1))
        short=np.random.choice(ids,size=[445,286][st],replace=False)
        vs=[];fs=[];col=[];ns=[]
        for ii in short:
            a=v[ii];nn=n[ii]
            along=unit(np.cross(nn,[1.,.1,.04]))
            if along[1]>0:along=-along
            perp=unit(np.cross(along,nn));ln=R1(4,12)
            off=R1(-5,5);h=R1(1,3)
            start=len(vs);w=R1(.04,.106)
            for d in [0,.42,.77,1]:
                p=a+along*d*ln+nn*(h*(sin(d*2.45))-.07)+perp*d*d*off
                for side in [-1,1]:
                    vs.append(p+perp*side*w*(1-.91*d));ns.append(nn)
                col.extend([[.056,.027,.014]]*2)
            fs.extend(gridface(4,2)+start)
        piece(5,vs,fs,col,0,np.array(ns))
    parts=[]
    for mat in range(6):
        part=[p for p in pieces if p[0]==mat]
        if not part:continue
        _,V,F,N,UV,C,W=zip(*part)
        f=np.vstack([arr+offset for arr,offset in zip(F,np.cumsum([0]+list(map(len,V))))])
        matwt=np.maximum(np.vstack(W),0)
        joints=np.argsort(-matwt,axis=1)[:,:4]
        weights=np.take_along_axis(matwt,joints,axis=1)
        weights/=np.sum(weights,axis=1)[:,None]
        parts.append([mat,np.vstack(V)*S,f,unit(np.vstack(N)/S),np.vstack(UV),np.vstack(C),joints,weights])
    return parts
def quat(vec,s):
    return R.from_rotvec(np.radians(basis(vec,s)*s)).as_quat().tolist()
def pose(s,close,tilt=0,rot=0):
    a=[quat([tilt,0,rot],s),quat([4-5*close,-6-4*close,-3+4*close],s)]
    for i in range(4):
        a.append(quat([-10-i*2-(33+i*1.6)*close,0,close*[-2.6,-1,2,4.8][i]],s))
        a.append(quat([-8-i*2-(64-i*1.1)*close,0,0],s))
        a.append(quat([-4-i*1.7-37*close,0,0],s))
    a.extend([quat([-5-16*close,-4-42*close,-4-16*close],s),quat([-5-8*close,-3-13*close,-9-34*close],s),quat([-1-7*close,-3-4*close,-6-26*close],s)])
    return a
def writeglb(st,low):
    parts=buildgeo(st,low);P=params(st)
    mats=[]
    for i,(label,met,rough) in enumerate([('Skin',0,.68),('Nails',0,.37),('Braided leather',0,.59),('Clasp',.81,.27),('Brass',.72,.31),('Hair',0,.75)]):
        pbr={'metallicFactor':met,'roughnessFactor':rough}
        if i==0:pbr['baseColorTexture']={'index':0}
        mats.append(dict(name=label,pbrMetallicRoughness=pbr,doubleSided=True))
    gl={'asset':{'version':'2.0','generator':'Driver Hands | custom parametric mesh'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'skins':[],'animations':[],'buffers':[],'bufferViews':[],'accessors':[],'materials':mats,'images':[],'textures':[{'source':0}]}
    binbuf=bytearray()
    def view(b):
        while len(binbuf)%4:binbuf.append(0)
        gl['bufferViews'].append(dict(buffer=0,byteOffset=len(binbuf),byteLength=len(b)));binbuf.extend(b)
        return len(gl['bufferViews'])-1
    def acc(v,typ='f',bounds=False):
        v=np.ascontiguousarray(v,dtype=typ)
        a=dict(bufferView=view(v.tobytes()),componentType={'f':5126,'H':5123,'B':5121}[typ],count=len(v),type={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[1 if v.ndim==1 else v.shape[1]])
        if bounds:a.update(min=v.reshape(len(v),-1).min(0).tolist(),max=v.reshape(len(v),-1).max(0).tolist())
        gl['accessors'].append(a);return len(gl['accessors'])-1
    def node(**kw):
        gl['nodes'].append(kw);return len(gl['nodes'])-1
    gl['images']=[dict(mimeType='image/jpeg',bufferView=view((root/'assets'/f'skin{st}-{256 if low else 1024}.jpg').read_bytes()))]
    anim=[]
    for name,times in [('Grip',[0,.6,1.3,2,2.6]),('Controller',[0,.5,1.25,2]),('Brake_395_to_254',[0,.5,.82,1.16,1.52,1.88,2.6,3.,3.36,3.7,4.02,4.52])]:
        an=dict(name=name,channels=[],samplers=[])
        anim.append((an,acc(times,bounds=True)))
        gl['animations'].append(an)
    def channel(clip,idx,what,vals):
        an,t=anim[clip]
        an['channels'].append(dict(sampler=len(an['samplers']),target={'node':idx,'path':what}))
        an['samplers'].append({'input':t,'output':acc(vals),'interpolation':'LINEAR'})
    for s in [-1,1]:
        side='R' if s>0 else 'L'
        primitives=[]
        shift=np.array([.136*s,0,0])
        for mat,v,f,n,uv0,colors,joints,weights in parts:
            if s>0 and mat in (2,3,4):continue
            attrs=dict(POSITION=acc(basis(v,s)*.001+shift,bounds=True),NORMAL=acc(basis(n,s)),COLOR_0=acc(colors),JOINTS_0=acc(joints,'B'),WEIGHTS_0=acc(weights))
            if mat==0:attrs['TEXCOORD_0']=acc(uv0)
            primitives.append(dict(attributes=attrs,indices=acc((f[:,::-1] if s<0 else f).flatten(),'H'),material=mat))
        meshidx=len(gl['meshes'])
        gl['meshes'].append(dict(name='Hand.'+side,primitives=primitives))
        gl['scenes'][0]['nodes'].append(node(name='Hand.'+side,mesh=meshidx,skin=len(gl['skins'])))
        j,parents,names=rig(P);p=basis(j*P[0],s)*.001+shift
        binds=np.tile(np.eye(4),(len(p),1,1));binds[:,3,:3]=-p
        nodes=[]
        for i,b in enumerate(parents):
            nodes.append(node(name=names[i]+'.'+side,translation=(p[i]-(p[b] if b>=0 else 0)).tolist()))
            if b>=0:gl['nodes'][nodes[b]].setdefault('children',[]).append(nodes[-1])
        gl['scenes'][0]['nodes'].append(nodes[0])
        gl['skins'].append(dict(name='Arm.'+side,joints=nodes,skeleton=nodes[0],inverseBindMatrices=acc(binds.reshape(-1,16))))
        grips=[0,1,1,.18,0]
        ctr=[(1,0,0),(1,3,-5),(1,-3,6),(1,0,0)] if s<0 else [(1,0,0)]*4
        transition=[(1,0,0),(1,0,-6),(.08,6,-6),(0,10,-9),(.1,5,-14),(1,0,-16),(1,0,-20),(.08,6,-17),(0,10,-9),(.12,5,-4),(1,0,0),(1,0,0)] if s>0 else [(1,0,0)]*12
        for clip,vals in enumerate([[(x,0,0) for x in grips],ctr,transition]):
            qs=np.array([pose(s,*x) for x in vals])
            for i,bone in enumerate(nodes):channel(clip,bone,'rotation',qs[:,i])
        if s>0:
            trans=[0,0,.09,.48,.93,1,1,.91,.5,.07,0,0]
            channel(2,nodes[0],'translation',np.array([p[0]+[.056*t,0,.076*t] for t in trans]))
        else:channel(1,nodes[0],'translation',np.array([p[0]+[0,0,d] for d in (0,-.046,.035,0)]))
    while len(binbuf)%4:binbuf.append(0)
    gl['buffers']=[dict(byteLength=len(binbuf))]
    js=json.dumps(gl,separators=(',',':')).encode()
    js+=b' '*(-len(js)%4)
    path=root/'models'/(('B_Bracelet' if st else 'A_Classic')+('_Lite' if low else '')+'.glb')
    path.write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(js)+len(binbuf),len(js),0x4E4F534A)+js+struct.pack('<II',len(binbuf),0x004E4942)+binbuf)
    print(path,len(binbuf),sum(len(q[2])*(1 if q[0] in (2,3,4) else 2) for q in parts),'triangles')
if __name__=='__main__':
    for i in range(2):
        for j in range(2):writeglb(i,j)
