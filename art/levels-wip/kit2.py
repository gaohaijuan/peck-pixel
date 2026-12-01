# 关卡画小工具 v2:分层画形状 → 自动一格纯黑外轮廓 → 按左上光上明暗 → 检查颜色差
import json, math
from collections import Counter
class Pic:
    def __init__(s, W, H, bg='m'):
        s.W, s.H = W, H
        s.g = [[bg]*W for _ in range(H)]
        s.bg = bg
        s.subject = [[False]*W for _ in range(H)]
        s.layer = [[None]*W for _ in range(H)]
    def inb(s,x,y): return 0<=x<s.W and 0<=y<s.H
    def ellipse(s, cx, cy, rx, ry, ch, name=None, subject=True, cond=None):
        for y in range(s.H):
            for x in range(s.W):
                if ((x-cx)/rx)**2+((y-cy)/ry)**2 <= 1.0 and (cond is None or cond(x,y)):
                    s.put(x,y,ch,name,subject)
    def rect(s, x0, y0, x1, y1, ch, name=None, subject=True):
        for y in range(y0,y1+1):
            for x in range(x0,x1+1): s.put(x,y,ch,name,subject)
    def cells(s, pts, ch, name=None, subject=True):
        for x,y in pts: s.put(x,y,ch,name,subject)
    def rows(s, spec, ch, name=None, subject=True):
        # spec: {y: [(x0,x1),...]}
        for y,runs in spec.items():
            for a,b in runs:
                for x in range(a,b+1): s.put(x,y,ch,name,subject)
    def put(s,x,y,ch,name,subject):
        if not s.inb(x,y): return
        s.g[y][x]=ch
        if subject: s.subject[y][x]=True
        if name: s.layer[y][x]=name
    def outline(s, ch='k'):
        out=[]
        for y in range(s.H):
            for x in range(s.W):
                if s.subject[y][x]: continue
                if any(s.inb(x+a,y+b) and s.subject[y+b][x+a] for a,b in ((1,0),(-1,0),(0,1),(0,-1))): out.append((x,y))
        for x,y in out: s.g[y][x]=ch; s.subject[y][x]=True
    def edge_line(s, a, b, ch='k'):
        # 在 a 层里、贴着 b 层的格子画一道线(分开两块同时又连着的部分)
        pts=[]
        for y in range(s.H):
            for x in range(s.W):
                if s.layer[y][x]!=a: continue
                if any(s.inb(x+dx,y+dy) and s.layer[y+dy][x+dx]==b for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))): pts.append((x,y))
        for x,y in pts: s.g[y][x]=ch
    def shade(s, name, base, hi=None, lo=None, cx=None, cy=None, rx=None, ry=None, band=1.0, k_hi=-0.45, k_lo=0.45):
        # 层里离边近、朝左上的变亮,朝右下的变暗
        pts=[(x,y) for y in range(s.H) for x in range(s.W) if s.layer[y][x]==name and s.g[y][x]==base]
        if not pts: return
        xs=[p[0] for p in pts]; ys=[p[1] for p in pts]
        cx = (min(xs)+max(xs))/2 if cx is None else cx
        cy = (min(ys)+max(ys))/2 if cy is None else cy
        rx = max(1,(max(xs)-min(xs))/2) if rx is None else rx
        ry = max(1,(max(ys)-min(ys))/2) if ry is None else ry
        for x,y in pts:
            nx,ny=(x-cx)/rx,(y-cy)/ry
            d=math.hypot(nx,ny)
            t=(nx*0.6+ny*0.8)
            if lo and t>k_lo and d>1-band*0.5: s.g[y][x]=lo
            elif hi and t<k_hi and d>1-band*0.5: s.g[y][x]=hi
    def save(s, name, pal):
        art=[''.join(r) for r in s.g]
        json.dump({'art':art,'palette':pal},open(name+'.json','w'))
        used=sorted(set(''.join(art)))
        print('\n'.join(art))
        c=Counter(''.join(art)); print(dict(c))
        # 颜色差(OKLab):同一关任意两色
        def lab(h):
            r,g,b=[int(h[i:i+2],16)/255 for i in (1,3,5)]
            f=lambda v: v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4
            r,g,b=f(r),f(g),f(b)
            l=0.4122214708*r+0.5363325363*g+0.0514459929*b; m=0.2119034982*r+0.6806995451*g+0.1073969566*b; q=0.0883024619*r+0.2817188376*g+0.6299787005*b
            l,m,q=[v**(1/3) for v in (l,m,q)]
            return (0.2104542553*l+0.7936177850*m-0.0040720468*q, 1.9779984951*l-2.4285922050*m+0.4505937099*q, 0.0259040371*l+0.7827717662*m-0.8086757660*q)
        worst=(9,None)
        for i,a in enumerate(used):
            for b in used[i+1:]:
                d=math.dist(lab(pal[a]),lab(pal[b]))
                if d<worst[0]: worst=(d,(a,b))
        print(f'{name}: {len(used)} 色, 最近的两色 {worst[1]} 差 {worst[0]:.3f}')
