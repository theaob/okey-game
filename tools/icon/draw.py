import sys, math
from PIL import Image, ImageDraw
P=dict(ink="#1b1424",ivory="#f6ecd2",ivoryHi="#fffaf0",ivoryShade="#dcc8a0",ivoryDeep="#b0946a",
 feltHi="#3f9468",felt="#2f7a55",feltShade="#256447",feltDeep="#1b4d37",
 woodHi="#b9764a",wood="#8e5632",woodShade="#6b3d22",woodDeep="#4a2815",
 gold="#f2c14e",goldShade="#c48a1c",goldHi="#ffe39a",teal="#2b6f8a",tealHi="#4592ad",tealShade="#1c4c60",
 red="#d93a32",redS="#8e1d1a",yel="#e09a12",yelS="#94600a",blue="#2f6fd6",blueS="#1d3f8a",blk="#2a2430",blkS="#0e0a12",
 plum="#3a2c44",plumHi="#4a3a5a",plumDeep="#251c2e")
N=54
def rgba(h,a=255):
    if isinstance(h,tuple): return h
    h=h.lstrip('#'); return (int(h[0:2],16),int(h[2:4],16),int(h[4:6],16),a)
class C:
    def __init__(s,n=N): s.n=n; s.im=Image.new("RGBA",(n,n),(0,0,0,0)); s.px=s.im.load()
    def p(s,x,y,c):
        if 0<=x<s.n and 0<=y<s.n: s.px[x,y]=rgba(P.get(c,c))
    def rect(s,x0,y0,x1,y1,c):
        for y in range(y0,y1+1):
            for x in range(x0,x1+1): s.p(x,y,c)
# glyphs 3x5 -> drawn scaled by k
G={'1':["010","110","010","010","111"],'0':["111","101","101","101","111"],'7':["111","001","001","010","010"],
   'S':["00100","01110","11111","01110","01010"]}
BIG1=["0110","1110","0110","0110","0110","0110","1111"]
def glyph(c,g,x,y,k,col,sh=None):
    for j,row in enumerate(g):
        for i,ch in enumerate(row):
            if ch=='1':
                if sh: c.rect(x+i*k,y+j*k+1,x+i*k+k-1,y+j*k+k,sh)
    for j,row in enumerate(g):
        for i,ch in enumerate(row):
            if ch=='1': c.rect(x+i*k,y+j*k,x+i*k+k-1,y+j*k+k-1,col)
STAR=["00000100000","00001110000","00001110000","11111111111","01111111110","00111111100","00111111100","01111011110","01110001110","11000000011"]
def star(c,x,y,col,sh,hi):
    for j,row in enumerate(STAR):
        for i,ch in enumerate(row):
            if ch=='1': c.p(x+i,y+j+1,sh)
    for j,row in enumerate(STAR):
        for i,ch in enumerate(row):
            if ch=='1': c.p(x+i,y+j,col)
    c.p(x+5,y+1,hi); c.p(x+4,y+3,hi); c.p(x+3,y+3,hi);c.p(x+2,y+3,hi)
def tile(c,x,y,w,h,base=3):
    # outline
    c.rect(x+1,y,x+w-2,y+h-1,"ink"); c.rect(x,y+1,x+w-1,y+h-2,"ink")
    c.rect(x+1,y+1,x+w-2,y+h-2,"ivoryDeep")          # base/side
    c.rect(x+1,y+1,x+w-2,y+h-2-base,"ivory")          # face
    c.rect(x+1,y+h-2-base,x+w-2,y+h-2-base,"ivoryShade")
    c.rect(x+2,y+1,x+w-3,y+1,"ivoryHi"); c.rect(x+1,y+2,x+1,y+h-4-base,"ivoryHi")
def felt_bg(c, style="felt"):
    cx=cy=(c.n-1)/2
    for y in range(c.n):
        for x in range(c.n):
            d=math.hypot(x-cx,y-cy)/(c.n/2)
            if style=="felt": stops=[(0.45,"feltHi"),(0.75,"felt"),(1.0,"feltShade"),(9,"feltDeep")]
            elif style=="plum": stops=[(0.45,"plumHi"),(0.8,"plum"),(9,"plumDeep")]
            elif style=="teal": stops=[(0.45,"tealHi"),(0.8,"teal"),(9,"tealShade")]
            col=None
            for i,(t,cc) in enumerate(stops):
                if d<t:
                    col=cc
                    # dither band near boundary
                    if i>0 and d>t-0.04-(0) and False: pass
                    break
            # checker dither at band edges
            for i,(t,cc) in enumerate(stops[:-1]):
                if abs(d-t)<0.025 and (x+y)%2==0: col=stops[i+1][1] if d<t else cc
            c.p(x,y,col)
