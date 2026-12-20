from geometry import *
from PIL import Image, ImageDraw, ImageFilter
def uv(x,y,back=0):return (.012+(x+103)*.00274+.5*back,.018+(196-y)*.00188)
def texture(st):
    np.random.seed(932+st)
    R=np.random.uniform
    P=params(st);S,levels,fx,fy,fz,fl,fr,thumb=P
    n=4000
    X=(np.arange(n//2,dtype='f')/n-.012)/.00274-103; Y=196-(np.arange(n,dtype='f')/n-.018)/.00188
    x=X[None,:];y=Y[:,None]
    base=[(190,132,100),(220,164,132)][st]
    # skin tone and sun exposure
    def noise(sz):
        a=np.clip(np.random.normal(128,36,(sz,max(1,sz//2))),0,255).astype('uint8')
        return (np.asarray(Image.fromarray(a).resize((n//2,n),Image.Resampling.BICUBIC),dtype='f')-128)/36
    mottling=sum(noise(sz)*scale for sz,scale in [(15,2.5),(32,1.6),(74,1.2),(185,1.55),(600,1.7),(1600,2.15),(3600,3.95)])
    out=Image.new('RGB',(n,n))
    for side in [0,1]:
        c=mottling[:,:,None]+np.array(base,dtype='f')
        def tint(mask,rgb):
            c[:]+=mask[:,:,None]*np.array(rgb,dtype='f')
        tint(noise(110),[1.9,-.1,-.3])
        tint(g((y-13)/28),[-4,-4,-3])
        if not side:
            for i in range(0,n,200):
                _,v=palm_data(x,y[i:i+200],st)
                c[i:i+200]+=v[:,:,None]*[-11,-4,1.2]
            tint(g((x+24)/15)*g((y-40)/32),[4,3,1])
            tint(g((y+155)/133),[-7,-6,-6])
            for i in range(4):
                tint(g((x-fx[i])/9.9)*g((y-fy[i])/10),[5,-10,-8])
        else:
            tint(sat((y-1)/50),[13,5,8])
            tint(g((x-4)/24)*g((y-47)/28),[6,10,10])
        for i in range(4):
            for t in [.443,.724,.96]:
                cx,cz,w,h=fdata(i,np.array([t]),P)
                tint(g((x-cx[0])/9)*g((y-fy[i]-t*fl[i])/7.5),[3,-12,-8])
        out.paste(Image.fromarray(np.clip(c,0,255).astype('uint8')),(side*n//2,0))
    D=ImageDraw.Draw(out,'RGBA')
    def pt(x,y):return tuple(int(it*n) for it in uv(x,y,side))
    def line(p,col,w=1): D.line([pt(*xy) for xy in p],col,width=w,joint='curve')
    for side in [0,1]:
        for _ in range(36000):
            xx=R(-87,58); yy=R(-303,190);r=R(.08,.38)
            D.ellipse([pt(xx-r,yy+r),pt(xx+r,yy-r)],fill=(101,48,25,int(R(5,37))))
        for i in range(4):
            for t in [.438,.722]:
                cx,cz,w,h=fdata(i,np.array([t]),P)
                for j in range(11):
                    cy=fy[i]+fl[i]*t+R(-4,4)
                    hw=w[0]*R(.16,.88)
                    ofs=R(-2,2);arch=R(-1.9,1)
                    path=[(cx[0]+ofs+u*hw,cy+u*u*arch+R(-.19,.19)) for u in np.linspace(-1,1,12)]
                    line(path,(77,28,14,int(R(15,61))),int(R(1,4)))
                    line([(a,b-.29) for a,b in path],(255,220,188,30),2)
            if not side:
                for _ in range(24):
                    xx=fx[i]+R(-6,6);yy=fy[i]+R(-5,6)
                    line([(xx,yy),(xx+R(-2,2),yy+R(.6,2))],(98,38,25,34))
        for j in range(15):
            yy=R(-13,8);xx=R(-11,11);h=R(.5,3.5)
            line([(xx+u*R(16,18),yy+u*u*h+R(-.15,.15)) for u in np.linspace(-1,1,28)],(82,33,18,int(R(11,43)) if side else 12),2)
        if side:
            for k in range(3):
                for _ in range(4):
                    xx=R(-1,1); yy=R(-1,1)
                    path=[(xx+a,yy+b) for a,b in [[(-37,67),(-18,65),(-6,60),(12,56),(27,50)],[(-31,66),(-17,58),(-9,46),(-6,28),(-9,12)],[(34,67),(19,69),(0,71),(-15,79)]][k]]
                    line(path,(116,60,27,41),int(R(1,4)))
    # Individually tapered, curved hairs on forearm, hand and proximal phalanges
    side=0
    for j in range([3000,1860][st]):
        yy=R(-298,68);a,b,w,h=loft(np.array([yy]),levels)[:,0]
        xx=a+R(-.976,.976)*w
        if yy>-3 and R(0,1)>.32:continue
        if yy>0 and xx>23:continue
        if yy>-41 and R(0,1)>.65:continue
        L=R(4,15)*(.59 if yy>-14 else 1.)
        direction=R(-.67,.22)+.35*sin(yy*.049+xx*.067)-.18*(xx-a)/w
        curve=R(-.89,1.28)
        p=[(xx+L*u*sin(direction+u*curve),yy-L*u*cos(direction+u*curve)) for u in np.linspace(0,1,10)]
        alpha=int(R(66,178)) if st==0 else int(R(55,146))
        D.ellipse([pt(xx-.21,yy+.21),pt(xx+.21,yy-.21)],fill=(70,40,22,50))
        line([(u+.19,v-.14) for u,v in p],(77,27,17,33),3)
        line(p[:6],(40,23,18,alpha),int(R(1.1,2.65)))
        line(p[5:],(46,28,17,int(.77*alpha)))
    for i in range(4):
        for j in range([31,19][st]):
            xx=fx[i]+R(-5.8,5.8);yy=fy[i]+fl[i]*R(.054,.27);dx=R(-2,2);dy=R(1,5)
            line([(xx,yy),(xx+dx*.34,yy+dy*.54),(xx+dx,yy+dy)],(49,28,21,int(R(47,137))))
    for m in [256,512,1024,2096,4000]:
        img=out.resize((m,m),Image.Resampling.LANCZOS)
        img.save(cache.parent/'assets'/f'skin{st}-{m}.jpg',quality=93,subsampling=0)
if __name__=='__main__':
    texture(0);texture(1)
