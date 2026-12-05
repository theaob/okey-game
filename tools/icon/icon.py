"""Set of sevens app icon: pixel art on a 54x54 grid (one grid px = 2dp of the 108dp adaptive canvas)."""
from draw import *
def shadow(c,x,y,w,h,a=80):
    for yy in range(y,y+h):
        for xx in range(x,x+w):
            if 0<=xx<c.n and 0<=yy<c.n and c.px[xx,yy][3]==0: c.px[xx,yy]=(0,0,0,a)
def icon():
    bg=C(); felt_bg(bg,"felt"); fg=C()
    for x,y,col,sh in [(14,20,"red","redS"),(21,17,"yel","yelS"),(28,14,"blue","blueS")]:
        shadow(fg,x+2,y+2,12,18)
        tile(fg,x,y,12,18,base=3)
        glyph(fg,G["7"],x+2,y+2,2,col,None)
    return bg,fg
