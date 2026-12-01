# 手画像素画的小工具:形状 mask → 自动一格纯黑外轮廓 → 按光向上明暗
import json
def grid(W,H,fill='.'): return [[fill]*W for _ in range(H)]
def outline(g, inside, ch='k'):
    H=len(g); W=len(g[0])
    for y in range(H):
        for x in range(W):
            if inside(x,y): continue
            if any(0<=x+a<W and 0<=y+b<H and inside(x+a,y+b) for a,b in ((1,0),(-1,0),(0,1),(0,-1))): g[y][x]=ch
def save(name, g, pal, bg=None):
    art=[''.join(r) for r in g]
    json.dump({'art':art,'palette':pal},open(name+'.json','w'))
    print('\n'.join(art))
    from collections import Counter
    print(Counter(''.join(art)))
