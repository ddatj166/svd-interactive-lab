"""Draw the original Lab webcam sample and encode it to VP9.

Regeneration needs Pillow and FFmpeg with libvpx-vp9. The packaged web app
reads the generated assets directly and has no dependency on either tool.
"""

import math
from pathlib import Path
import random
import subprocess
from PIL import Image, ImageDraw, ImageFilter

out = Path(__file__).resolve().parents[1] / 'assets'
out.mkdir(exist_ok=True)
w,h=640,480
rng=random.Random(42)
room=Image.new('RGB', (w,h))
p=room.load()
for y in range(h):
    for x in range(w):
        base=208-0.045*y+26*math.exp(-((x-186)/230)**2-((y-112)/220)**2)
        n=rng.uniform(-1.3,1.3)
        p[x,y]=tuple(int(base+v+n) for v in (3,0,-10))
d=ImageDraw.Draw(room)
# Flooring, wall trim and quiet shadows
d.polygon([(0,340),(640,340),(640,480),(0,480)], fill=(147,127,109))
for x in range(-680,1280,128):
    d.line([(320+(x-320)*.38,340),(x,480)], fill=(134,115,102),width=2)
for y in (355,378,414,463):
    d.line([(0,y),(w,y)],fill=(139,120,104),width=2)
d.rectangle([0,332,w,344],fill=(157,152,141))
# Window on the left
d.rectangle([38,31,216,263],fill=(118,111,101))
d.rectangle([44,37,208,255],fill=(238,236,218))
for y in range(43,246):
    t=(y-43)/203
    d.line([(51,y),(201,y)], fill=(int(133+107*t),int(162+59*t),int(171+27*t)))
d.polygon([(52,238),(61,191),(100,193),(117,164),(169,170),(202,213),(202,247),(52,247)],fill=(166,172,146))
d.rectangle([120,42,129,251],fill=(236,232,214))
d.rectangle([49,138,203,146],fill=(239,234,218))
d.rectangle([32,251,225,262],fill=(222,214,190))
# Frame on the wall
d.rectangle([419,63,523,178],fill=(125,114,100))
d.rectangle([424,66,519,173],fill=(236,224,200))
d.rectangle([440,80,505,154],fill=(212,168,116))
d.ellipse([455,90,493,128],fill=(225,195,132))
d.polygon([(440,137),(464,113),(486,135),(505,119),(505,154),(440,154)],fill=(125,139,117))
# Sideboard and books
d.rectangle([473,305,627,405],fill=(128,89,66))
d.rectangle([474,334,626,338],fill=(94,65,57))
d.rectangle([474,369,626,373],fill=(94,65,57))
d.rounded_rectangle([464,296,632,312],radius=4,fill=(147,108,81))
for y in (324,354,387):
    d.rounded_rectangle([539,y,557,y+5],radius=2,fill=(181,147,109))
for x,y,col in [(576,263,(109,128,117)),(591,272,(156,112,90)),(607,257,(90,110,105))]:
    d.rectangle([x,y,x+12,295],fill=col)
    d.line([(x+2,y+7),(x+10,y+7)],fill=(195,174,139))
# Plant
d.rounded_rectangle([79,324,129,418],radius=16,fill=(148,96,74))
for x,y,color in [(59,221,(79,116,90)),(97,209,(96,126,97)),(146,224,(74,106,81)),(151,256,(94,125,84)),(46,268,(106,143,99)),(101,245,(83,117,87))]:
    d.line([(104,334),(x+10,y+12)],fill=(82,105,77),width=3)
    d.ellipse([x-8,y-5,x+29,y+28],fill=color)
d.ellipse([79,318,129,335],fill=(92,66,56))
room.save(out/'canh-mau.webp',quality=88)
# Fixed scene with a moving teal object and a cast shadow, for controlled comparison.
cmd=['ffmpeg','-y','-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r','15','-i','-','-an','-c:v','libvpx-vp9','-deadline','good','-cpu-used','4','-crf','29','-b:v','0','-pix_fmt','yuv420p',str(out/'canh-mau.webm')]
with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
    for i in range(132):
        frame=room.copy()
        t=i/15
        if t>2.45:
            x=634-(t-2.45)*105
            if x>-80:
                y=303+16*math.sin(t*1.2)
                shadow=Image.new('RGBA',frame.size,(0,0,0,0))
                ImageDraw.Draw(shadow).ellipse([x-56,y+52,x+75,y+106],fill=(47,39,37,106))
                frame=Image.alpha_composite(frame.convert('RGBA'),shadow.filter(ImageFilter.GaussianBlur(10))).convert('RGB')
                d=ImageDraw.Draw(frame)
                d.rounded_rectangle([x-38,y-57,x+40,y+65],radius=14,fill=(39,108,104),outline=(31,82,82),width=4)
                d.rounded_rectangle([x-34,y-55,x+34,y-10],radius=10,fill=(67,142,131))
                # Similar luminance to the pale wall, with a clear chromatic difference.
                d.rounded_rectangle([x-29,y-49,x+29,y-15],radius=5,fill=(252,207,35))
                d.line([(x-26,y-4),(x+26,y-4)], fill=(90,180,161),width=3)
                d.ellipse([x-9,y+19,x+9,y+37],fill=(222,188,119))
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait(): raise SystemExit(proc.returncode)
