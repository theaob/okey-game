"""Set of sevens app icon: three okey tiles (red, yellow, blue 7) on felt.
Pixel art on a 54x54 grid (one grid px = 2dp of the 108dp adaptive canvas)."""
from draw import *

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

def icon():
    bg=C(); felt_bg(bg,"felt"); fg=C()
    tiles=[(11,17,"red"),(31,17,"blue"),(21,15,"yel")]
    for x,y,_ in tiles: shadow(fg,x+2,y+2,W,H)
    for x,y,col in tiles: okey_tile(fg,x,y,col)
    return bg,fg
