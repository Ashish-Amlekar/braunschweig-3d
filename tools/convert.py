"""Turns the raw LoD2 shapefiles and OSM extract into compact files in web/data."""
import struct, json, math, glob, zlib, collections, statistics, os, random, gzip
from PIL import Image, ImageDraw
from geo import *
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
XMIN, XMAX, ZMIN, ZMAX, CELL = -1000, 1000, -1500, 1500, 20

def area2(p):
    return sum(p[i-1][0]*p[i][1]-p[i][0]*p[i-1][1] for i in range(len(p)))
def cross(o,a,b): return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
def inside(p,a,b,c): return cross(a,b,p)>=0 and cross(b,c,p)>=0 and cross(c,a,p)>=0

def earclip(rings):
    """rings: list of lists of (u,v,point3). First is outer, rest are holes."""
    outer = rings[0] if area2(rings[0])>0 else rings[0][::-1]
    for h in sorted(rings[1:], key=lambda r:-max(q[0] for q in r)):
        h = h if area2(h)<0 else h[::-1]
        j = max(range(len(h)), key=lambda i:h[i][0]); m=h[j]
        i = min(range(len(outer)), key=lambda i:(outer[i][0]-m[0])**2+(outer[i][1]-m[1])**2 + (1e9 if outer[i][0]<m[0] else 0))
        outer = outer[:i+1]+h[j:]+h[:j+1]+outer[i:]
    v=list(outer); out=[]
    while len(v)>3:
        for i in range(len(v)):
            a,b,c=v[i-1],v[i],v[(i+1)%len(v)]
            if cross(a,b,c)<=1e-9: continue
            if any(q[:2] not in (a[:2],b[:2],c[:2]) and inside(q,a,b,c) for q in v): continue
            out.append((a,b,c)); del v[i]; break
        else:
            # degenerate input: drop the flattest corner and carry on
            i=min(range(len(v)), key=lambda i:abs(cross(v[i-1],v[i],v[(i+1)%len(v)])))
            if cross(v[i-1],v[i],v[(i+1)%len(v)])>1e-9: out.append((v[i-1],v[i],v[(i+1)%len(v)]))
            del v[i]
    if len(v)==3 and cross(*v)>1e-9: out.append(tuple(v))
    return out

def normal(r):
    nx=ny=nz=0
    for i in range(len(r)):
        a,b=r[i-1],r[i]
        nx+=(a[1]-b[1])*(a[2]+b[2]); ny+=(a[2]-b[2])*(a[0]+b[0]); nz+=(a[0]-b[0])*(a[1]+b[1])
    l=math.sqrt(nx*nx+ny*ny+nz*nz)
    return (nx/l,ny/l,nz/l) if l>1e-9 else None

def triangulate(rings):
    n=normal(rings[0])
    if not n: return [],None
    k=max(range(3),key=lambda i:abs(n[i])); i,j=[(1,2),(2,0),(0,1)][k]
    flat=[[(p[i],p[j],p) for p in r] for r in rings]
    flip = n[k]<0
    tris=[]
    for t in earclip(flat):
        a,b,c=(q[2] for q in t)
        # earclip emits counter-clockwise in (i,j); restore the source facing
        tris.append((a,c,b) if flip else (a,b,c))
    return tris,n

def read_dbf(path):
    d=open(path,'rb').read(); n,hl,rl=struct.unpack('<IHH',d[4:12]); F={}; p=32; o=1
    while d[p]!=13:
        F[d[p:p+11].split(b'\0')[0].decode()]=(o,d[p+16]); o+=d[p+16]; p+=32
    for i in range(n):
        r=d[hl+i*rl:hl+(i+1)*rl]
        yield {k:r[o:o+l].decode('utf8','replace').strip() for k,(o,l) in F.items() if k in ('gml_id','AbsHoehe','Name')}

def read_shp(path):
    s=open(path,'rb').read(); p=100
    while p<len(s):
        ln=struct.unpack('>I',s[p+4:p+8])[0]*2; b=s[p+8:p+8+ln]; p+=8+ln
        if struct.unpack('<i',b[:4])[0]!=31: yield []; continue
        np_,n=struct.unpack('<ii',b[36:44])
        starts=list(struct.unpack(f'<{np_}i',b[44:44+4*np_]))+[n]
        types=struct.unpack(f'<{np_}i',b[44+4*np_:44+8*np_])
        o=44+8*np_; xy=struct.unpack(f'<{2*n}d',b[o:o+16*n]); o+=16*n+16
        z=struct.unpack(f'<{n}d',b[o:o+8*n])
        yield [(types[k],[(xy[2*i],xy[2*i+1],z[i]) for i in range(starts[k],starts[k+1])]) for k in range(np_)]

def surfaces(parts):
    cur=None
    for t,pts in parts:
        if t in (0,1):
            for i in range(len(pts)-2):
                tri=[pts[0],pts[i+1],pts[i+2]] if t==1 else ([pts[i],pts[i+1],pts[i+2]] if i%2==0 else [pts[i+1],pts[i],pts[i+2]])
                yield [tri]
            continue
        r=pts[:-1] if len(pts)>1 and pts[0]==pts[-1] else pts
        if len(r)<3: continue
        if t in (3,5) and cur: cur.append(r)
        else:
            if cur: yield cur
            cur=[r]
    if cur: yield cur

osm=json.load(open(os.path.join(ROOT,'data/raw/osm/osm-braunschweig.json'),encoding='utf8'))
def outline(i):
    e=next(e for e in osm['elements'] if e.get('id')==i)
    gs=[e['geometry']] if 'geometry' in e else [m['geometry'] for m in e['members'] if m.get('role')=='outer' and m.get('geometry')]
    return [[local(p['lat'],p['lon']) for p in g] for g in gs]
def within(p,rings):
    c=False
    for r in rings:
        for a,b in zip(r,r[1:]):
            if (a[1]>p[1])!=(b[1]>p[1]) and p[0]<a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]): c=not c
    return c
def box(x0,x1,z0,z1): return [[(x0,z0),(x1,z0),(x1,z1),(x0,z1),(x0,z0)]]
# index = landmark id used by the viewer
LANDMARKS=[None, outline(23802102), outline(5412)+box(50,63,-40,-27), box(-39,36,-48,2), outline(243689993)]
# the TU main building shares one record with its neighbours, so it is tagged face by face
TU=box(263,317,-1082,-970)+box(205,263,-1078,-1043)
buildings=collections.defaultdict(list)
pos=bytearray(); attr=bytearray(); ground=collections.defaultdict(list); ids=set(); partstats=collections.Counter()
for shp in sorted(glob.glob(os.path.join(ROOT,'data/extracted/*/*.shp'))):
    for row,parts in zip(read_dbf(shp[:-3]+'dbf'),read_shp(shp)):
        if not parts: continue
        partstats.update(t for t,_ in parts)
        base=float(row['AbsHoehe']); gid=row['gml_id']; ids.add(gid); seed=zlib.crc32(gid.encode())&255
        for rings in surfaces(parts):
            rings=[[(x-E0,y-N0,z) for x,y,z in r] for r in rings]
            c=rings[0][0]
            if not (XMIN<=c[0]<=XMAX and ZMIN<=-c[1]<=ZMAX): continue
            tris,n=triangulate(rings)
            if not tris: continue
            zs=[p[2] for r in rings for p in r]
            if abs(n[2])>0.97 and max(zs)<base+0.4:   # ground slab: not drawn
                ground[(int((c[0]-XMIN)//CELL),int((-c[1]-ZMIN)//CELL))].append(base); continue
            kind = 0 if abs(n[2])<0.2 else (2 if abs(n[2])>0.97 else 1)
            ground[(int((c[0]-XMIN)//CELL),int((-c[1]-ZMIN)//CELL))].append(base)
            for tri in tris: buildings[gid].append((tri,kind,seed,base))
tagged=collections.Counter()
for gid,faces in buildings.items():
    roofs=[(sum(p[0] for p in t)/3,-sum(p[1] for p in t)/3) for t,k,_,_ in faces if k]
    mark=0
    for i,rings in enumerate(LANDMARKS):
        if rings and roofs and sum(within(p,rings) for p in roofs)>len(roofs)/2: mark=i
    tagged[mark]+=1
    for tri,kind,seed,base in faces:
        face=5 if within((sum(p[0] for p in tri)/3,-sum(p[1] for p in tri)/3),TU) else mark
        for x,y,z in tri:
            if z<base+0.1: z-=1.5             # sink footings into the terrain
            pos+=struct.pack('<3h',*(max(-32767,min(32767,round(v*20))) for v in (x,z-H0,-y)))
            attr+=bytes((kind|face<<2,seed))
print('tagged',dict(tagged))
print('buildings',len(ids),'vertices',len(attr)//2,'part types',dict(partstats))
def save(name, data):
    open(os.path.join(ROOT,'web/data',name+'.gz'),'wb').write(gzip.compress(data,9,mtime=0))
save('buildings.bin',struct.pack('<I',len(attr)//2)+pos+attr)

# terrain estimated from building base heights
nx=(XMAX-XMIN)//CELL+1; nz=(ZMAX-ZMIN)//CELL+1
g={k:statistics.median(v) for k,v in ground.items() if 0<=k[0]<nx and 0<=k[1]<nz}
known=dict(g)
while len(g)<nx*nz:
    new={}
    for i in range(nx):
        for j in range(nz):
            if (i,j) in g: continue
            nb=[g[q] for q in ((i-1,j),(i+1,j),(i,j-1),(i,j+1)) if q in g]
            if nb: new[(i,j)]=sum(nb)/len(nb)
    g.update(new)
for it in range(12):
    s={}
    for (i,j),v in g.items():
        nb=[g[q] for q in ((i-1,j),(i+1,j),(i,j-1),(i,j+1)) if q in g]
        a=sum(nb)/len(nb)
        s[(i,j)]=(v+a)/2 if (i,j) in known and it<3 else a*0.8+v*0.2
    g=s
heights=[round(g[(i,j)]-H0,2) for j in range(nz) for i in range(nx)]
print('terrain range',min(heights),max(heights))

# map layers
def xz(geom): return [[round(v,1) for v in local(p['lat'],p['lon'])] for p in geom]
def stitch(segs):
    segs=[list(s) for s in segs]; rings=[]
    while segs:
        r=segs.pop()
        grew=True
        while r[0]!=r[-1] and grew:
            grew=False
            for i,s in enumerate(segs):
                if s[0]==r[-1]: r+=s[1:]
                elif s[-1]==r[-1]: r+=s[::-1][1:]
                else: continue
                segs.pop(i); grew=True; break
        if len(r)>2: rings.append(r)
    return rings
def areakind(t):
    if t.get('natural')=='water' or t.get('waterway')=='riverbank' or t.get('landuse') in('basin','reservoir'): return 'water'
    if t.get('natural') in('wood','scrub') or t.get('landuse')=='forest': return 'wood'
    if t.get('leisure') in('park','garden') or t.get('landuse') in('grass','meadow','village_green','recreation_ground','cemetery','allotments'): return 'green'
    if t.get('leisure') in('pitch','playground'): return 'pitch'
    if t.get('place')=='square' or (t.get('highway')=='pedestrian' and t.get('area')=='yes') or 'area:highway' in t: return 'plaza'
W={'motorway':12,'trunk':12,'primary':12,'secondary':11,'tertiary':9,'residential':7,'unclassified':7,'living_street':6,'pedestrian':7,'service':3.5,'footway':2,'path':2,'cycleway':2,'steps':2,'track':3}
areas=[]; lines=[]; trees=[]
for e in osm['elements']:
    t=e.get('tags',{})
    if e['type']=='node':
        if t.get('natural')=='tree': trees.append([round(v,1) for v in local(e['lat'],e['lon'])])
        continue
    k=areakind(t)
    if e['type']=='relation':
        if k:
            outer=stitch([xz(m['geometry']) for m in e.get('members',[]) if m.get('role')=='outer' and m.get('geometry')])
            inner=stitch([xz(m['geometry']) for m in e.get('members',[]) if m.get('role')=='inner' and m.get('geometry')])
            if outer: areas.append({'k':k,'r':outer+inner})
        continue
    if 'geometry' not in e: continue
    p=xz(e['geometry'])
    if k and len(p)>3 and p[0]==p[-1]: areas.append({'k':k,'r':[p]}); continue
    if t.get('tunnel') not in (None,'no') or t.get('covered')=='yes': continue
    h=t.get('highway'); w=t.get('waterway'); r=t.get('railway')
    if h:
        h=h.replace('_link','')
        if h in W:
            lines.append({'k':'path' if W[h]<=2 else ('walk' if h in('pedestrian','living_street') else 'road'),'w':W[h],'p':p})
            way=t.get('oneway') or ('yes' if t.get('junction')=='roundabout' else '')
            if way in('yes','1','true'): lines[-1]['o']=1
            elif way=='-1': lines[-1]['o']=-1
    elif w in('river','canal','stream','ditch'): lines.append({'k':'water','w':{'river':17,'canal':14,'stream':4,'ditch':2}[w],'p':p})
    elif r in('rail','tram'): lines.append({'k':r,'w':3 if r=='rail' else 2,'p':p})
    elif t.get('natural')=='tree_row':
        for a,b in zip(p,p[1:]):
            d=math.dist(a,b)
            for i in range(int(d//9)+1):
                f=i*9/max(d,1e-6); trees.append([round(a[0]+(b[0]-a[0])*f,1),round(a[1]+(b[1]-a[1])*f,1)])
# scatter more trees in woods and parks, keeping clear of water, streets, tracks and buildings
mask=Image.new('1',(XMAX-XMIN,ZMAX-ZMIN),0); draw=ImageDraw.Draw(mask)
def px(p): return [(x-XMIN,z-ZMIN) for x,z in p]
for a in areas:
    if a['k']=='water':
        for r in a['r']: draw.polygon(px(r),fill=1)
for l in lines: draw.line(px(l['p']),fill=1,width=int(l['w']+3),joint='curve')
for gid,faces in buildings.items():
    for tri,kind,_,_ in faces:
        if kind:
            q=px([(p[0],-p[1]) for p in tri]); draw.polygon(q,fill=1); draw.line(q+q[:1],fill=1,width=4)
def free(x,z): return XMIN<x<XMAX and ZMIN<z<ZMAX and not mask.getpixel((int(x-XMIN),int(z-ZMIN)))
rand=random.Random(42)
trees=[t for t in trees if XMIN<t[0]<XMAX and ZMIN<t[1]<ZMAX]
for a in areas:
    spacing={'wood':8,'green':17}.get(a['k'])
    if not spacing: continue
    xs,zs=zip(*a['r'][0])
    x=max(XMIN,min(xs))
    while x<min(XMAX,max(xs)):
        z=max(ZMIN,min(zs))
        while z<min(ZMAX,max(zs)):
            p=(x+(rand.random()-0.5)*spacing, z+(rand.random()-0.5)*spacing)
            if free(*p) and within(p,a['r']): trees.append([round(p[0],1),round(p[1],1)])
            z+=spacing
        x+=spacing
print('areas',len(areas),'lines',len(lines),'trees',len(trees))
save('city.json',json.dumps({'bounds':[XMIN,XMAX,ZMIN,ZMAX],'terrain':{'cell':CELL,'nx':nx,'nz':nz,'h':heights},'areas':areas,'lines':lines,'trees':trees},
     separators=(',',':')).encode())
