import math
E0,N0,H0=604000.0,5791500.0,70.0
def utm32(lat,lon):
    a=6378137.0;f=1/298.257222101;k0=0.9996
    n=f/(2-f);A=a/(1+n)*(1+n*n/4+n**4/64)
    al=[n/2-2*n*n/3+5*n**3/16,13*n*n/48-3*n**3/5,61*n**3/240]
    p=math.radians(lat);l=math.radians(lon-9)
    c=2*math.sqrt(n)/(1+n)
    t=math.sinh(math.atanh(math.sin(p))-c*math.atanh(c*math.sin(p)))
    x=math.atan2(t,math.cos(l));y=math.atanh(math.sin(l)/math.sqrt(1+t*t))
    E=500000+k0*A*(y+sum(al[j]*math.cos(2*(j+1)*x)*math.sinh(2*(j+1)*y) for j in range(3)))
    N=k0*A*(x+sum(al[j]*math.sin(2*(j+1)*x)*math.cosh(2*(j+1)*y) for j in range(3)))
    return E,N
def local(lat,lon):
    E,N=utm32(lat,lon);return E-E0,-(N-N0)
