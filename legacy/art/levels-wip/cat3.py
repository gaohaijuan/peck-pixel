import json
W=H=28
L={3:".......k......",4:"......kok.....",5:"......kpok....",6:"......kppokkkk",
7:"......kooooooo",8:"......kooooooo",9:".....koooooooo",10:".....kooowkooo",
11:".....koookkooo",12:".....koookkowp",13:".....kppoowwwk",14:".....kooowwwkw",
15:"......koowwwww",16:".......koocccc",17:"........kkkkkk",
18:".........kowww",19:".........kowww",20:".........kowww",21:".........kocww",
22:".........kkwwk",23:".........kkwwk",24:"..........kkkk",25:"..........nnnn"}
g=[['.']*W for _ in range(H)]
for y,s in L.items():
    assert len(s)==14,(y,len(s))
    for x,ch in enumerate(s):
        g[y][x]=ch; g[y][27-x]=ch
g[10][17],g[10][18]='w','k'
for x in (11,13,14,16): g[7][x]=g[8][x]='r'
tail={18:[(22,'kk')],19:[(21,'krrk')],20:[(21,'kook')],21:[(21,'kork')],22:[(19,'kkook')],23:[(19,'oook')],24:[(18,'kkkk')]}
for y,runs in tail.items():
    for x,s in runs:
        for i,ch in enumerate(s): g[y][x+i]=ch
src=[r[:] for r in g]
def outer(yy,xx):
    if src[yy][xx]!='k': return False
    return any(0<=yy+a<H and 0<=xx+b<W and src[yy+a][xx+b] in '.n' for a,b in ((0,1),(0,-1),(1,0),(-1,0)))
for y in range(1,H-1):
    for x in range(1,W-1):
        if src[y][x]!='o': continue
        if (outer(y,x-1) or (outer(y-1,x) and x<=9)) and x<=12: g[y][x]='y'
        elif (outer(y,x+1) or outer(y+1,x)) and x>=15: g[y][x]='r'
# 背景:两色竖条纹(每条 2 格)
for y in range(H):
    for x in range(W):
        if g[y][x]=='.': g[y][x]='m' if (x//2)%2==0 else 'l'
for cx,cy in [(2,3),(25,5),(3,21)]:
    for dx,dy in [(0,-1),(-1,0),(0,0),(1,0),(0,1)]: g[cy+dy][cx+dx]='w'
for x,y in [(1,14),(26,16),(24,26)]: g[y][x]='w'
art=[''.join(r) for r in g]
print('\n'.join(art))
pal={'k':'#121212','y':'#FFB347','o':'#F58A2C','r':'#C8502A','w':'#FFF6E4','c':'#F0C990','p':'#FF8FB1','m':'#9FE3D2','l':'#C9F1E6','n':'#72CDB8'}
json.dump({'art':art,'palette':pal},open('cat.json','w'))
