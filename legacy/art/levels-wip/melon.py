from kit2 import Pic
import math
p=Pic(26,26,'m')
cx,cy,rx,ry=12.5,5.5,12.2,15.2
for y in range(6,26):
    for x in range(26):
        d=math.hypot((x-cx)/rx,(y-cy)/ry)
        if d>1: continue
        if d>0.9: ch='g'
        elif d>0.8: ch='l'
        else: ch='r'
        p.put(x,y,ch,'melon',True)
p.outline()
# 瓜瓤:靠瓜皮一圈和右下暗一点
for y in range(26):
    for x in range(26):
        if p.g[y][x]!='r': continue
        d=math.hypot((x-cx)/rx,(y-cy)/ry)
        if d>0.7 and (x-cx)>-2: p.g[y][x]='R'
# 瓜皮暗面
for y in range(26):
    for x in range(26):
        if p.g[y][x]=='g' and (x-cx)>3: p.g[y][x]='G'
# 脸
for x,y in [(8,10),(9,10),(8,11),(9,11),(16,10),(17,10),(16,11),(17,11)]: p.g[y][x]='k'
p.g[10][8]='w'; p.g[10][16]='w'
for x,y in [(11,13),(14,13),(12,14),(13,14)]: p.g[y][x]='k'
p.cells([(6,12),(7,12),(18,12),(19,12)],'p','blush')
# 籽:竖着两格
for x,y in [(4,8),(21,8),(7,16),(18,16),(12,18),(10,7),(15,7)]:
    p.g[y][x]='k'; p.g[y+1][x]='k'
# 切面上的高光
p.cells([(3,7),(4,7) if False else (2,7)],'w','shine')
# 底上的小爱心(3×3 去掉上中和下两角)
def heart(x,y):
    for dx,dy in [(0,0),(2,0),(0,1),(1,1),(2,1),(1,2)]:
        if p.g[y+dy][x+dx]=='m': p.g[y+dy][x+dx]='p'
for hx,hy in [(2,1),(11,0),(21,1),(1,21),(21,22),(8,23),(15,22)]:
    heart(hx,hy)
for x,y in [(6,3),(17,3),(24,5),(1,5),(4,18),(24,18),(12,24)]:
    if p.g[y][x]=='m': p.g[y][x]='w'
p.save('melon',{'k':'#121212','m':'#BDE3FF','w':'#FFFFFF','g':'#2FA84F','G':'#1E7A3A','l':'#B8F28A','r':'#FF4D5E','R':'#B8173F','p':'#FF8FB8'})
