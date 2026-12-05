"""Set of sevens app icon: three okey tiles (red, yellow, blue 7) on felt.
Pixel art on a 54x54 grid (one grid px = 2dp of the 108dp adaptive canvas)."""
from draw import *
from PIL import Image

def shadow(c,x,y,w,h,a=80):
    for yy in range(y,y+h):
        for xx in range(x,x+w):
            if 0<=xx<c.n and 0<=yy<c.n and c.px[xx,yy][3]==0: c.px[xx,yy]=(0,0,0,a)

SEVEN=["111111","111111","000011","000110","001100","001100","001100"]
RING=["0110","1001","1001","0110"]

def bitmap(c,rows,x,y,col):
    for j,row in enumerate(rows):
        for i,ch in enumerate(row):
            if ch=="1": c.p(x+i,y+j,col)

W,H=12,20
def okey_tile(c,x,y,col):
    """Upright okey tile: ivory face, big 7 with the small ring below it, thick body."""
    c.rect(x+1,y,x+W-2,y+H-1,"ink"); c.rect(x,y+1,x+W-1,y+H-2,"ink")
    c.rect(x+1,y+1,x+W-2,y+H-2,"ivoryDeep")          # body / thickness
    c.rect(x+1,y+1,x+W-2,y+15,"ivory")               # face
    c.rect(x+1,y+16,x+W-2,y+16,"ivoryShade")         # bevel between face and body
    c.rect(x+2,y+1,x+W-3,y+1,"ivoryHi"); c.rect(x+1,y+2,x+1,y+14,"ivoryHi")
    c.rect(x+W-2,y+2,x+W-2,y+15,"ivoryShade")        # right bevel
    c.rect(x+2,y+H-2,x+W-3,y+H-2,"woodDeep")         # underside line
    bitmap(c,SEVEN,x+3,y+2,col)
    bitmap(c,RING,x+4,y+11,col)

S=8                                   # export scale: 54-grid px -> 432px xxxhdpi
FAN=[("red",20),("yel",0),("blue",-20)]   # left to right; degrees counter-clockwise
PIVOT=(26.5,50)                       # fan pivot, below the tiles like a hand of cards
TOP=16

MONO_CUT={rgba(P[k])[:3] for k in ("ink","red","yel","blue","woodDeep")}
def to_mono(img):
    px=img.load()
    for y in range(img.height):
        for x in range(img.width):
            r,g,b,a=px[x,y]
            px[x,y]=(255,255,255,255) if a==255 and (r,g,b) not in MONO_CUT else (0,0,0,0)
    return img

def icon(mono=False):
    """Returns (background on the 54 grid, foreground at 432x432)."""
    bg=C(); felt_bg(bg,"felt")
    fg=Image.new("RGBA",(N*S,N*S),(0,0,0,0))
    x=round(PIVOT[0]-W/2)
    for col,deg in FAN:
        t=C()
        if not mono: shadow(t,x+1,TOP+2,W,H)
        okey_tile(t,x,TOP,col)
        im=to_mono(t.im) if mono else t.im
        big=im.resize((N*S,N*S),Image.NEAREST)
        big=big.rotate(deg,resample=Image.BICUBIC,center=(PIVOT[0]*S,PIVOT[1]*S))
        fg.alpha_composite(big)
    return bg,fg
