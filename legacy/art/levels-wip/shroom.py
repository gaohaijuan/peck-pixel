from kit2 import Pic
import math
p=Pic(26,26,'m')
# 红伞盖(上半个椭圆 + 下沿平)、奶白菌柄带脸
cx,cy=12.5,11.5
for y in range(26):
    for x in range(26):
        if ((x-cx)/11.6)**2+((y-cy)/9.2)**2<=1 and y<=13: p.put(x,y,'r','cap',True)
p.ellipse(12.5,19.0,6.2,6.4,'c','stem',cond=lambda x,y: y>=13)
p.outline()
p.edge_line('cap','stem')
p.shade('cap','r',lo='R',cx=12.5,cy=11.5,rx=11.6,ry=9.2,band=0.6,k_lo=0.35)
p.shade('stem','c',lo='C',band=0.7,k_lo=0.4)
# 伞盖上的白点
def dot(x,y,big):
    pts=[(x,y),(x+1,y),(x,y+1),(x+1,y+1)] if big else [(x,y)]
    for a,b in pts:
        if p.g[b][a] in 'rR': p.g[b][a]='w'
for x,y,b in [(6,6,True),(12,4,True),(18,6,True),(3,10,False),(9,9,True),(16,10,True),(21,10,False),(14,7,False)]: dot(x,y,b)
# 脸
for x,y in [(9,17),(9,18),(16,17),(16,18)]: p.g[y][x]='k'
for x,y in [(11,19),(14,19),(12,20),(13,20)]: p.g[y][x]='k'
p.cells([(7,19),(8,19),(17,19),(18,19)],'p','blush')
# 草地和小花
for x in range(26):
    for y in (24,25):
        if p.g[y][x]=='m': p.g[y][x]='g'
for x in range(0,26,3):
    if p.g[23][x]=='m': p.g[23][x]='g'
def flower(x,y):
    for dx,dy in [(0,-1),(-1,0),(1,0),(0,1)]:
        if p.inb(x+dx,y+dy) and p.g[y+dy][x+dx]=='m': p.g[y+dy][x+dx]='w'
    if p.g[y][x]=='m': p.g[y][x]='p'
for fx,fy in [(3,18),(22,17),(2,2),(23,3),(21,22),(4,22)]: flower(fx,fy)
p.save('shroom',{'k':'#121212','m':'#A6DBFF','w':'#FFFFFF','r':'#FF3B4E','R':'#C2183A','c':'#FFDDA6','C':'#D9A05A','p':'#FF8FB8','g':'#4CC75A'})
