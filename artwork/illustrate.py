from PIL import Image, ImageDraw
from pathlib import Path
import math, random
out=Path(__file__).resolve().parents[1]/"dist"
rng=random.Random(20)
w,h=460,220
im=Image.new("RGB",(w,h)); p=ImageDraw.Draw(im)
def mix(a,b,t): return tuple(round(a[i]+(b[i]-a[i])*t) for i in range(3))
for y in range(h): p.line((0,y,w,y),fill=mix((140,207,201),(254,232,165),min(1,y/154)))
def cloud(x,y,s):
    c="#f8efd4"
    for dx,dy,dw,dh in [(0,4,40,3),(5,1,12,5),(13,-3,8,8),(18,-6,11,10),(26,-2,7,7),(34,2,11,5),(-4,7,54,2)]:
        p.rectangle((x+dx*s,y+dy*s,x+(dx+dw)*s,y+(dy+dh)*s),fill=c)
cloud(223,27,0.8); cloud(405,48,0.8); cloud(86,15,0.7); cloud(265,64,0.5)
p.ellipse((338,22,376,60),fill="#ffe598");p.ellipse((341,25,373,57),fill="#fff1b6")
# Pixel ridges are composed of short steps and a limited atmospheric palette.
def ridge(points,col,step=2):
    line=[]
    for (x1,y1),(x2,y2) in zip(points,points[1:]):
        for x in range(x1,x2,step):
            y=round((y1+(y2-y1)*(x-x1)/(x2-x1))/2)*2
            line.extend([(x,y),(x+step,y)])
    p.polygon(line+[(w,h),(0,h)],fill=col)
ridge([(0,139),(50,111),(87,129),(139,92),(173,117),(205,99),(229,104),(264,68),(281,83),(314,57),(328,73),(353,63),(376,88),(416,50),(460,91)],"#a7c4ae")
ridge([(0,137),(66,131),(111,151),(166,119),(196,132),(227,113),(256,120),(287,94),(302,102),(325,85),(340,94),(367,78),(400,107),(434,86),(460,100)],"#79aba0")
ridge([(0,152),(62,146),(118,158),(182,136),(210,141),(235,127),(253,132),(282,115),(311,129),(347,106),(362,109),(381,98),(419,116),(460,88)],"#568e81")
p.polygon([(0,149),(460,131),(460,220),(0,220)],fill="#9fc8af")
for i in range(480):
    y=rng.randrange(138,210); x=rng.randrange(w); length=rng.randrange(2,14)
    p.line((x,y,x+length,y),fill=rng.choice(["#a9cfb2","#c2d8b6","#83b5a2"]))
p.polygon([(0,182),(60,169),(122,175),(160,169),(207,157),(243,153),(297,154),(264,160),(209,167),(167,179),(120,196),(0,206)],fill="#6fa58d")
def pine(x,y,s,shade,light):
    p.rectangle((x-s,y-2*s,x+s,y),fill=shade)
    for dx,dy,dh in [(5,8,6),(4,12,6),(3,15,5),(2,17,4)]:
        pts=[(x,y-(dy+1)*s),(x+dx*s,y-(dy-dh)*s),(x-dx*s,y-(dy-dh)*s)]
        p.polygon(pts,fill=shade)
        p.polygon([pts[0],(x+s,y-(dy-dh+1)*s),pts[2]],fill=light)
for x in range(290,460,4):
    base=129-math.sin((x-300)/55)*7-(x-290)*0.068
    pine(x,int(base),rng.choice([.4,.55,.65]),"#568a76","#6b9d84")
ridge([(0,193),(43,186),(88,186),(122,192),(161,188),(222,204),(283,191),(322,189),(353,176),(393,177),(419,164),(460,160)],"#598b68")
ridge([(0,202),(42,196),(72,196),(117,204),(161,197),(202,210),(254,203),(272,206),(325,196),(351,188),(382,189),(421,174),(460,173)],"#477758")
for i in range(540):
    x=rng.randint(0,459); y=rng.randint(178,219)
    if im.getpixel((x,y)) in [(71,119,88),(89,139,104)]:
        p.line((x,y,x+rng.randrange(1,5),y),fill=rng.choice(["#739864","#91a86d","#537e52"]))
for x,y,s in [(18,196,1.65),(37,191,1.2),(60,190,.72),(311,195,.75),(333,191,.9),(382,188,1.1),(397,183,1.7),(425,177,2.35),(448,182,3.1),(463,176,2)]:
    pine(x,y,s,"#315e50","#467c63")
for i in range(36):
    x=rng.randrange(w);y=rng.randrange(190,220)
    if im.getpixel((x,y)) in [(71,119,88),(89,139,104)]:
        p.rectangle((x,y,x+1,y+1),fill=rng.choice(["#f3d686","#ced7a3"]))
# A tiny cabin overlooking the lake.
x,y=360,176
p.rectangle((x-10,y-12,x+11,y),fill="#b98257");p.rectangle((x-8,y-8,x-4,y-4),fill="#ffdfa0")
p.rectangle((x+3,y-7,x+7,y),fill="#654e40");p.rectangle((x+4,y-20,x+7,y-12),fill="#755950")
p.polygon([(x-14,y-12),(x-1,y-23),(x+15,y-12)],fill="#784f40")
p.line((x-14,y-12,x-1,y-23),fill="#bb8061",width=2)
im.resize((920,440),Image.Resampling.NEAREST).save(out/"valley.png",optimize=True)
def pixel(name,rows,colors,scale):
    a=Image.new("RGBA",(len(rows[0]),len(rows)),(0,0,0,0))
    for y,row in enumerate(rows):
        for x,c in enumerate(row):
            if c in colors:a.putpixel((x,y),colors[c])
    a.resize((a.width*scale,a.height*scale),Image.Resampling.NEAREST).save(out/(name+".png"))
coin=[".....dddddd.....","...ddyyyyyydd...","..dyywwwwwyyyd..",".dywwyyyyyyyoed.",".dywyyoooyyyoed.","dywyyyoooyyyooed","dywyyyowoyyyooed","dywyyyowoyyyooed","dywyyyoooyyyooed",".dyyyyoooyyooed.",".dyyyyyyyyoooed.","..dyyyyyyoooed..","...ddoooooedd...",".....ddeddd....."]
pixel("coin",coin,{"d":(137,93,42,255),"y":(255,202,74,255),"w":(255,238,149,255),"o":(229,160,55,255),"e":(188,123,46,255)},5)
leaf=["...........ddd..","........dddggd..","......ddgghhgd..","....ddgghhhggd..","...dgghhhhggd...","..dgghhhgsggd...","..dghhhgsggd....","..dghhgsggd.....","..dggsgggd......","..ddsggdd.......","...sddd.........","..ss............"]
pixel("leaf",leaf,{"d":(53,117,79,255),"g":(103,171,103,255),"h":(155,202,121,255),"s":(71,134,78,255)},5)
gift=[".....rr..rr.....","....rwwrrwwr....","....rrrwwrrr....","..dddddddddddd..","..dggggrrggggd..","..dghggrrghggd..","..dddddddddddd..","...dgggrrgggd...","...dghgrrgggd...","...dghgrrgggd...","...dgggrrgggd...","...dddddddddd..."]
pixel("gift",gift,{"d":(55,103,83,255),"g":(99,166,128,255),"h":(154,204,153,255),"r":(202,143,49,255),"w":(255,214,117,255)},5)
icon=Image.new("RGB",(192,192),"#204f40"); q=ImageDraw.Draw(icon)
q.ellipse((18,57,178,171),fill="#b7d7a3"); q.rectangle((0,112,192,192),fill="#91bf8f")
q.polygon([(0,160),(60,111),(111,144),(192,96),(192,192),(0,192)],fill="#549077")
q.ellipse((76,33,121,78),fill="#ffdb82")
q.polygon([(0,175),(63,148),(120,164),(192,119),(192,192),(0,192)],fill="#2a6350")
icon.save(out/"icon.png");icon.resize((512,512),Image.Resampling.NEAREST).save(out/"icon-512.png")
