from pix import *
import math
W=H=26
g=grid(W,H)
cx=cy=12.5
R,r0=11.6,3.6
def rad(x,y): return math.hypot(x-cx,y-cy)
def inside(x,y): return r0 < rad(x,y) <= R
drips={3:2,6:1,9:3,13:2,16:1,19:3,22:1}  # 糖霜往外圈垂下来几格(按 x)
for y in range(H):
    for x in range(W):
        if not inside(x,y): continue
        d=rad(x,y)
        a=math.atan2(y-cy,x-cx)
        edge=R-2.1+0.95*math.sin(a*7+0.6)
        icing = r0+1.4 < d < edge
        nx,ny=(x-cx)/R,(y-cy)/R
        lit=-(nx*0.6+ny*0.8)
        if icing:
            g[y][x]='P' if lit>0.45 else ('Q' if lit<-0.45 else 'p')
        else:
            g[y][x]='D' if lit>0.2 else ('E' if lit<-0.3 else 'd')
# 内圈的面朝向和外圈相反(洞的上沿背光)
for y in range(H):
    for x in range(W):
        if inside(x,y) and rad(x,y)<=r0+1.4:
            g[y][x]='E' if y<cy else 'D'
outline(g, inside)
# 彩色糖针(两格长,横的竖的交错)
spr=[(7,7,'b',0),(14,6,'y',1),(18,9,'w',0),(6,12,'y',1),(17,14,'b',1),(9,17,'w',0),(13,18,'b',0),(19,17,'y',0),(10,5,'w',1),(5,16,'b',0),(20,12,'w',1)]
for x,y,c,v in spr:
    for i in range(2):
        xx,yy=(x,y+i) if v else (x+i,y)
        if g[yy][xx] in 'pPQ': g[yy][xx]=c
pal={'k':'#121212','p':'#FF6FA8','P':'#FFA8CB','Q':'#D9468A','d':'#E8A45A','D':'#F7C98A','E':'#B8692E','b':'#3FB8F5','y':'#FFE14D','w':'#FFFFFF'}
save('donut',g,pal)
