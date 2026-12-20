import numpy as np, math, os, pickle, sys
from scipy.interpolate import PchipInterpolator, CubicSpline
import vtk
from vtk.util.numpy_support import numpy_to_vtk,vtk_to_numpy
from math import sin,cos,pi
from pathlib import Path
cache=Path(__file__).resolve().parent
def unit(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-10)
def g(x): return np.exp(-x*x)
def sat(x):return np.clip(x,0,1)
def smin(a,b,k):
    return np.minimum(a,b)-np.maximum(k-np.abs(a-b),0)**2/(4*k)
def params(style):
    sx,sy,sz=[[1.02,1.,1.025],[.929,1.045,.93]][style]
    # Forearm, radius and ulna, wrist, palm and metacarpal heads, mm
    levels=np.array([
        [-307,  9, -4,  2,  2],[-304,  9, -4, 34,35],[-299,  9, -4, 41,40],
        [-272,8,-4,46,43],[-235,6,-4,48,44.5],[-190,4,-3,47,43],[-145,3,-3,43,38],
        [-108,1,-2,38.5,33],[-73,0,-1,34.8,27.6],[-45,-.4,0,32.2,23.9],
        [-23,.2,0,31.2,21.6],[-10,0,0,31.5,20.8],[0,0,0,30.9,20.1],
        [12,-1.2,-.3,33,20],[31,-2,-1.1,37.5,20.5],[49,-1.3,-.8,41,19.2],
        [64,-.5,0,44,17.6],[76,-.25,0,45.3,16.2],[87,-2,1,43.3,14.6],
        [94,-6,1,37.5,12.6],[100,-9,2,22,8],[105,-9,2,2,1]],float)
    finger_x=np.array([-32.1,-8.55,14.,34.25]); finger_y=np.array([91,96,91.4,81.])
    finger_z=np.array([2.35,3.5,1.35,-2.8])
    finger_len=np.array([83.,91.,84.2,70.2])
    radius=np.array([10.9,11.05,10.25,9.35])
    if style:
        finger_len+=np.array([2,1,3,1]);radius*=.968
        levels[1:9,3:]*=np.array([.967,.957])
    thumb=np.array([[-18,17,-3],[-38,39,-8],[-55,56,-11],[-68,80,-14],[-75,104,-15.]])
    return np.array([sx,sy,sz]),levels,finger_x,finger_y,finger_z,finger_len,radius,thumb

def loft(t,levels):
    return PchipInterpolator(levels[:,0],levels[:,1:])(np.clip(t,levels[0,0],levels[-1,0])).T
def palm_data(x,y,style):
    ridge=0
    for i,xp in enumerate([-32.1,-8.55,14.,34.25]):
        tendon=xp*(.41+.59*sat((y+5)/96))+.9*np.sin(.045*y+i)
        ridge+=g((x-tendon)/3.7)*(.86+.54*style)*g((y-45)/51)
        ridge+=g((x-xp)/7.9)*g((y-[91,96,91.4,81][i])/10.7)*2.5
    ridge+=1.9*g((x-25.7)/6.5)*g((y+10)/10)
    ridge+=.82*g((x+22)/4.)*g((y+27)/21)
    ridge+=1.3*g((x+13+.17*y)/8)*g((y+133)/69)
    # irregular dorsal veins
    vein=0
    for x0,freq,phase,y0,span,drift in [(11,.044,1,-68,155,.13),(-18,.05,3,-56,111,-.08),(-10,.089,5,32,44,.51),(20,.063,1,-120,100,-.11)]:
        a=x0+3*np.sin(y*freq+phase)+1.12*np.sin(y*.136+phase)+drift*y
        vein+=g((x-a)/1.5)*g((y-y0)/span)
    return ridge+.73*vein,vein
def fprofile(t):
    marks=np.array([-.20,-.08,0,.072,.17,.29,.365,.417,.46,.50,.552,.63,.691,.72,.758,.832,.90,.95,.981,.997,1.0])
    width=[.72,.995,1.015,1,.95,.913,.915,.96,.98,.94,.87,.82,.813,.84,.812,.8,.75,.653,.48,.24,.02]
    height=[.8,1.11,1.113,1.02,.932,.888,.896,.961,.978,.925,.856,.813,.792,.817,.80,.757,.719,.614,.43,.21,.015]
    depth=[0,0,.025,0,-.03,-.067,-.047,.012,.02,-.019,-.087,-.106,-.08,-.072,-.088,-.156,-.19,-.2,-.215,-.21,-.21]
    return PchipInterpolator(marks,np.array([width,height,depth]).T)(np.clip(t,-.2,1)).T
def fdata(i,t,params_):
    _,_,fx,fy,fz,fl,fr,thumb=params_
    width,height,depth=fprofile(t)
    x=fx[i]+np.maximum(t,0)*[-5.1,-.85,3.,7.1][i]+[.9,.35,-.36,-.7][i]*np.sin(t*pi)
    z=fz[i]+depth*fr[i]-np.maximum(t,0)*[1.,.75,1.7,3][i]
    return x,z,width*fr[i],height*fr[i]
def thumbf(t,thumb):
    knots=[-.43,0,0.36,0.692,1]
    origin=PchipInterpolator(knots,thumb)(np.clip(t,-.43,1)).T
    width=PchipInterpolator([-.43,-.2,0,.18,.36,.51,.61,.69,.76,.85,.918,.96,.99,1],
        [11,17,17.6,14.2,12.95,11.15,10.88,11.09,10.68,10.6,9.7,8.2,5.2,.2])(np.clip(t,-.43,1))
    return origin,width
def grid(style,pitch=1.04):
    P=params(style); S,levels,fx,fy,fz,fl,fr,thumb=P
    origin=np.array([-101,-313,-58]); nx,ny,nz=np.ceil(np.array([163,520,112])/pitch).astype(int)
    xs,ys,zs=[(origin[i]+pitch*np.arange(n)).astype('f') for i,n in enumerate([nx,ny,nz])]
    x=xs[None,None,:];y=ys[None,:,None];z=zs[:,None,None]
    a,b,w,h=loft(ys,levels).astype('f')[:,:,None]
    ridge,vein=palm_data(x,y,style)
    shape=2.15+.54*g((y-69)/46)
    u=(x-a)/w
    arch=-3.8*u**2*g((y-70)/41)-1.8*u*g((y-76)/29)
    upper=h+ridge
    lower=h+2.8*g((x+20)/12)*g((y-42)/21)+2.0*g((x-23)/9)*g((y-44)/30)-4.8*g((x-6)/17)*g((y-48)/24)
    Z=z-b-arch
    d=((np.abs(u)**shape+np.abs(Z/np.where(Z>0,upper,lower))**shape)**(1/shape)-1)*h
    d=np.maximum(np.maximum(d,y-levels[-1,0]),levels[0,0]-y).astype('f')
    for i in range(4):
        t=(ys-fy[i])/fl[i];c,m,r,h=fdata(i,t,P)
        c,m,r,h=[v.astype('f')[:,None] for v in (c,m,r,h)]
        region=(ys>fy[i]-.2*fl[i]-5)&(ys<fy[i]+fl[i]+5)
        v=(z-m[region])/h[region]
        f=((np.abs((x-c[region])/r[region])**2.18+np.abs(v)**2.18)**(1/2.18)-1)*np.minimum(r[region],h[region])
        f=np.maximum(f,np.maximum((y[:,region]-fy[i]-fl[i]),fy[i]-.20*fl[i]-y[:,region]))
        d[:,region]=smin(d[:,region],f,1.12+6.6*sat((fy[i]+21-y[:,region])/23))
    # thumb and thenar eminence
    ti=np.linspace(-.43,1,68); centers,radii=thumbf(ti,thumb)
    dt=np.full_like(d,150)
    for j in range(len(ti)-1):
        A=centers[:,j].astype('f');B=centers[:,j+1].astype('f');D=B-A
        sl=tuple(slice(max(0,int((A[i]-origin[i]-27)/pitch)),int((A[i]-origin[i]+27)/pitch)) for i in (2,1,0))
        X=x[:,:,sl[2]]-A[0];Y=y[:,sl[1]]-A[1];Z=z[sl[0]]-A[2]
        q=sat((X*D[0]+Y*D[1]+Z*D[2])/np.dot(D,D))
        dist=np.sqrt((X-D[0]*q)**2+(Y-D[1]*q)**2+((Z-D[2]*q)*.985)**2)
        dt[sl]=np.minimum(dt[sl],dist-(radii[j]+q*(radii[j+1]-radii[j])))
    d=smin(d,dt,11.3*sat((88-y)/34)+1.4)
    # web between thumb and index
    web=(np.sqrt(((x+40+.36*(y-50))/14)**2+((y-51)/24)**2+((z+5)/8)**2)-1)*8
    d=smin(d,web,7.)
    vol=vtk.vtkImageData();vol.SetOrigin(*origin);vol.SetDimensions(nx,ny,nz);vol.SetSpacing(pitch,pitch,pitch)
    vol.GetPointData().SetScalars(numpy_to_vtk(d.astype('f').ravel(),deep=True))
    surf=vtk.vtkFlyingEdges3D();surf.SetInputData(vol);surf.SetValue(0,0);surf.Update()
    sm=vtk.vtkWindowedSincPolyDataFilter();sm.SetInputData(surf.GetOutput());sm.SetNumberOfIterations(22);sm.SetPassBand(.083);sm.NormalizeCoordinatesOn();sm.Update()
    for low,count in enumerate([20500,5350]):
        dec=vtk.vtkQuadricDecimation();dec.SetInputData(sm.GetOutput());dec.SetTargetReduction(1-count/sm.GetOutput().GetNumberOfPolys());dec.VolumePreservationOn();dec.Update()
        triang=dec.GetOutput()
        p=vtk_to_numpy(triang.GetPoints().GetData()).astype(float)
        faces=vtk_to_numpy(triang.GetPolys().GetConnectivityArray()).reshape(-1,3)
        hull=p[faces]
        if (np.cross(hull[:,1]-hull[:,0],hull[:,2]-hull[:,0])*hull[:,0]).sum()<0: faces=faces[:,::-1]
        np.savez(cache/f'skin{style}{low}.npz',v=p,f=faces)
        print(style,low,p.shape,faces.shape)
if __name__=='__main__':
    for i in range(2):grid(i)
