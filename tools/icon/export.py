"""Writes Android launcher icons and the Play Store icon.
Run: python3 tools/icon/export.py   (needs Pillow)"""
import os
from PIL import Image, ImageDraw
from icon import icon
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),"..",".."))
RES=os.path.join(ROOT,"android/app/src/main/res")
bg,fg=icon(); _,mono=icon(mono=True)
up=lambda im,k: im.resize((im.width*k,im.height*k),Image.NEAREST)
fit=lambda im,n: im if im.width==n else im.resize((n,n),Image.LANCZOS)
comp=up(bg.im,8); comp.alpha_composite(fg)
dens={"mdpi":2,"hdpi":3,"xhdpi":4,"xxhdpi":6,"xxxhdpi":8}   # 108dp layers
legacy={"mdpi":48,"hdpi":72,"xhdpi":96,"xxhdpi":144,"xxxhdpi":192}
crop=comp.crop((72,72,360,360))   # the 72dp visible area
for d,k in dens.items():
    o=os.path.join(RES,f"mipmap-{d}"); os.makedirs(o,exist_ok=True)
    fit(fg,108*k//2).save(f"{o}/ic_launcher_foreground.png")
    up(bg.im,k).save(f"{o}/ic_launcher_background.png")
    fit(mono,108*k//2).save(f"{o}/ic_launcher_monochrome.png")
    s=legacy[d]; big=crop.resize((s,s),Image.LANCZOS)
    m=Image.new("L",(s*4,s*4),0); ImageDraw.Draw(m).rounded_rectangle([0,0,s*4-1,s*4-1],radius=int(s*4*0.2),fill=255)
    sq=Image.new("RGBA",(s,s),(0,0,0,0)); sq.paste(big,(0,0),m.resize((s,s),Image.LANCZOS)); sq.save(f"{o}/ic_launcher.png")
    m=Image.new("L",(s*4,s*4),0); ImageDraw.Draw(m).ellipse([0,0,s*4-1,s*4-1],fill=255)
    rd=Image.new("RGBA",(s,s),(0,0,0,0)); rd.paste(big,(0,0),m.resize((s,s),Image.LANCZOS)); rd.save(f"{o}/ic_launcher_round.png")
# Play Store: 512x512 full-bleed square of the 72dp visible area
crop.resize((512,512),Image.LANCZOS).convert("RGB").save(os.path.join(ROOT,"store/play-icon-512.png"))
print("ok")
