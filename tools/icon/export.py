"""Writes Android launcher icons and the Play Store icon.
Run: python3 tools/icon/export.py   (needs Pillow, numpy)"""
import os, numpy as np
from PIL import Image, ImageDraw
from draw import N, P, rgba
from icon import icon
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),"..",".."))
RES=os.path.join(ROOT,"android/app/src/main/res")
bg,fg=icon(); bgi,fgi=bg.im,fg.im
comp=bgi.copy(); comp.alpha_composite(fgi)
# themed (monochrome) layer: tile silhouettes with the 7s and dots cut out
cut={rgba(P[k])[:3] for k in ("ink","red","redS","yel","yelS","blue","blueS","woodDeep")}
mono=Image.new("RGBA",(N,N),(0,0,0,0)); mp=mono.load(); fp=fgi.load()
for y in range(N):
    for x in range(N):
        if fp[x,y][3]==255 and fp[x,y][:3] not in cut: mp[x,y]=(255,255,255,255)
up=lambda im,k: im.resize((im.width*k,im.height*k),Image.NEAREST)
dens={"mdpi":2,"hdpi":3,"xhdpi":4,"xxhdpi":6,"xxxhdpi":8}   # 108dp layers
legacy={"mdpi":48,"hdpi":72,"xhdpi":96,"xxhdpi":144,"xxxhdpi":192}
crop=comp.crop((9,9,45,45))   # the 72dp visible area
for d,k in dens.items():
    o=os.path.join(RES,f"mipmap-{d}"); os.makedirs(o,exist_ok=True)
    up(fgi,k).save(f"{o}/ic_launcher_foreground.png")
    up(bgi,k).save(f"{o}/ic_launcher_background.png")
    up(mono,k).save(f"{o}/ic_launcher_monochrome.png")
    s=legacy[d]; big=up(crop,8).resize((s,s),Image.LANCZOS)
    m=Image.new("L",(s*4,s*4),0); ImageDraw.Draw(m).rounded_rectangle([0,0,s*4-1,s*4-1],radius=int(s*4*0.2),fill=255)
    sq=Image.new("RGBA",(s,s),(0,0,0,0)); sq.paste(big,(0,0),m.resize((s,s),Image.LANCZOS)); sq.save(f"{o}/ic_launcher.png")
    m=Image.new("L",(s*4,s*4),0); ImageDraw.Draw(m).ellipse([0,0,s*4-1,s*4-1],fill=255)
    rd=Image.new("RGBA",(s,s),(0,0,0,0)); rd.paste(big,(0,0),m.resize((s,s),Image.LANCZOS)); rd.save(f"{o}/ic_launcher_round.png")
# Play Store: 512x512 full-bleed square, 72dp area at 14x plus 4px edge padding
a=np.array(up(crop,14).convert("RGB")); a=np.pad(a,((4,4),(4,4),(0,0)),mode="edge")
Image.fromarray(a).save(os.path.join(ROOT,"store/play-icon-512.png"))
print("ok")
