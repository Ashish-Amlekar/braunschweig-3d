import struct,sys,collections
base=sys.argv[1]
d=open(base+'.dbf','rb').read()
n,hl,rl=struct.unpack('<IHH',d[4:12])
fields=[];p=32
while d[p]!=13:
    fields.append((d[p:p+11].split(b'\0')[0].decode(),chr(d[p+11]),d[p+16]));p+=32
print(n,rl,fields)
for i in range(0,6):
    r=d[hl+i*rl:hl+(i+1)*rl];o=1;row={}
    for nm,t,l in fields: row[nm]=r[o:o+l].decode('utf8','replace').strip();o+=l
    print(row)
s=open(base+'.shp','rb').read()
print('type',struct.unpack('<i',s[32:36])[0],struct.unpack('<8d',s[36:100]))
p=100;c=0
while p<len(s):
    ln=struct.unpack('>I',s[p+4:p+8])[0]*2;b=s[p+8:p+8+ln];t=struct.unpack('<i',b[:4])[0]
    if c<4:
        np_,npt=struct.unpack('<ii',b[36:44]);print(t,np_,npt)
    p+=8+ln;c+=1
print(c)
