from kit2 import Pic
p=Pic(26,26,'m')
# 两只长耳朵、圆脑袋、胖身子
p.ellipse(8.5,6.5,2.4,6.2,'w','earL')
p.ellipse(16.5,6.5,2.4,6.2,'w','earR')
p.ellipse(12.5,14.0,8.2,6.4,'w','head')
p.ellipse(12.5,22.3,6.6,3.9,'w','body')
p.outline()
# 耳朵里粉色
p.ellipse(8.5,6.8,0.9,4.2,'p','earLin',cond=lambda x,y: p.layer[y][x]=='earL')
p.ellipse(16.5,6.8,0.9,4.2,'p','earRin',cond=lambda x,y: p.layer[y][x]=='earR')
# 头和身子之间一道线(下巴)
p.edge_line('head','body')
# 灰白暗面
p.shade('head','w',lo='s',band=0.5,k_lo=0.55)
p.shade('body','w',lo='s',band=0.6,k_lo=0.45)
p.shade('earL','w',lo='s',band=0.8,k_lo=0.6)
p.shade('earR','w',lo='s',band=0.8,k_lo=0.4)
# 脸
for x,y in [(8,12),(9,12),(8,13),(9,13),(16,12),(17,12),(16,13),(17,13)]: p.g[y][x]='k'
p.g[12][8]='w'; p.g[12][16]='w'
p.cells([(12,14),(13,14)],'p','nose')
for x,y in [(11,15),(14,15),(12,16),(13,16)]: p.g[y][x]='k'
p.cells([(6,15),(7,15),(18,15),(19,15)],'p','blush')
# 胡萝卜抱在胸前
for x,y in [(11,21),(12,21),(13,21),(12,22),(13,22),(12,23)]: p.g[y][x]='o'
for x,y in [(13,19),(14,19),(14,20)]: p.g[y][x]='g'
# 底:小星星
def star(x,y):
    for dx,dy in [(0,-1),(-1,0),(0,0),(1,0),(0,1)]:
        if p.inb(x+dx,y+dy) and p.g[y+dy][x+dx]=='m': p.g[y+dy][x+dx]='y'
for sx,sy in [(3,3),(22,3),(2,13),(23,12),(3,23),(22,23)]: star(sx,sy)
for x,y in [(12,2),(6,10),(19,10),(1,18),(24,18),(12,25)]:
    if p.g[y][x]=='m': p.g[y][x]='w'
p.save('bunny',{'k':'#121212','m':'#FFC2D9','w':'#FFFFFF','s':'#A7B2E2','p':'#FF7FA8','o':'#FF8A1F','g':'#3DBE4A','y':'#FFE14D'})
