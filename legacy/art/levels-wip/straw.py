from pix import *
W,H=22,26
g=grid(W,H)
hw={6:8,7:9,8:10,9:10,10:10,11:10,12:10,13:10,14:10,15:9,16:9,17:8,18:7,19:6,20:5,21:4,22:2,23:1}
def body(x,y): return y in hw and 11-hw[y]<=x<=10+hw[y]
leaf_rows={2:[(10,11)],3:[(10,11)],4:[(6,8),(10,11),(13,15)],5:[(4,17)],6:[(3,18)],7:[(4,6),(9,12),(15,17)],8:[(5,5),(10,11),(16,16)]}
def leaf(x,y): return any(a<=x<=b for a,b in leaf_rows.get(y,[]))
def inside(x,y): return body(x,y) or leaf(x,y)
for y in range(H):
    for x in range(W):
        if leaf(x,y): g[y][x]='g'
        elif body(x,y): g[y][x]='r'
# 茎深绿,叶子下沿深绿
for y in (2,3):
    for x in (10,11): g[y][x]='d'
for y in range(H):
    for x in range(W):
        if g[y][x]=='g' and (y+1<H and not leaf(x,y+1)) and y>=6: g[y][x]='d'
outline(g, inside)
src=[r[:] for r in g]
K=lambda x,y: not (0<=x<W and 0<=y<H) or src[y][x] in 'k.'
cx=10.5
for y in range(H):
    for x in range(W):
        if src[y][x]!='r': continue
        if (K(x-1,y) or K(x,y-1)) and x<cx and y<15: g[y][x]='h'
        elif K(x+1,y) or K(x,y+1) or (x-cx)+(y-13)>8: g[y][x]='s'
# 籽:交错排开,离边至少一格
for y,start in ((10,4),(13,6),(16,4),(19,6),(21,9)):
    for x in range(start,W,4):
        if g[y][x] in 'rs' and all(src[y+b][x+a]!='k' for a,b in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1))):
            g[y][x]='y'
# 左上高光
for x,y in ((4,9),(5,9),(4,10)): g[y][x]='w'
pal={'k':'#121212','r':'#E8323C','h':'#FF6B5A','s':'#B51F4E','y':'#FFE14D','g':'#7ED957','d':'#3E9E48','w':'#FFE3E0'}
save('straw',g,pal)
