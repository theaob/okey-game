"""Set of sevens app icon: three okey tiles (red, yellow, blue 7) on felt.
Pixel art on a 54x54 grid (one grid px = 2dp of the 108dp adaptive canvas)."""
from draw import *

def shadow(c,x,y,w,h,a=80):
    for yy in range(y,y+h):
        for xx in range(x,x+w):
            if 0<=xx<c.n and 0<=yy<c.n and c.px[xx,yy][3]==0: c.px[xx,yy]=(0,0,0,a)

SEVEN=["11111","11111","00011","00110","00110","01100","01100","01100"]
RING=["0110","1001","1001","0110"]

def bitmap(c,rows,x,y,col):
    for j,row in enumerate(rows):
        for i,ch in enumerate(row):
            if ch=="1": c.p(x+i,y+j,col)

W,H=10,21
def okey_tile(c,x,y,col):
    """Upright okey tile: ivory face, big 7 with the small ring below it, thick body."""
    c.rect(x+1,y,x+W-2,y+H-1,"ink"); c.rect(x,y+1,x+W-1,y+H-2,"ink")
    c.rect(x+1,y+1,x+W-2,y+H-2,"ivoryDeep")          # body / thickness
    c.rect(x+1,y+1,x+W-2,y+16,"ivory")               # face
    c.rect(x+1,y+17,x+W-2,y+17,"ivoryShade")         # bevel between face and body
    c.rect(x+2,y+1,x+W-3,y+1,"ivoryHi"); c.rect(x+1,y+2,x+1,y+15,"ivoryHi")
    c.rect(x+W-2,y+2,x+W-2,y+16,"ivoryShade")        # right bevel
    c.rect(x+2,y+H-2,x+W-3,y+H-2,"woodDeep")         # underside line
    bitmap(c,SEVEN,x+2,y+2,col)
    bitmap(c,RING,x+3,y+12,col)

def icon():
    bg=C(); felt_bg(bg,"felt"); fg=C()
    tiles=[(13,18,"red"),(31,18,"blue"),(22,16,"yel")]
    for x,y,_ in tiles: shadow(fg,x+2,y+2,W,H)
    for x,y,col in tiles: okey_tile(fg,x,y,col)
    return bg,fg
