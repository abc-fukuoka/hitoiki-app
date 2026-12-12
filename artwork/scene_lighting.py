"""Render dawn, dusk and night from the approved daytime location artwork."""
from pathlib import Path
import json
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist" / "scenes"
# Caverns, underwater views, and orbital interiors have their own ambient light.
ENCLOSED = {83, 98, 157, 158, 172, 174, 175}
SETTLED = set(range(41, 76)) | set(range(101, 126)) | set(range(151, 176)) | {1, 6, 12, 18, 26, 30, 35, 50}
def unit_image(array):
    return Image.fromarray(np.uint8(np.clip(array, 0, 1)*255+.5))

def render(source, number):
    rgb=np.asarray(source,dtype='float32')/255
    h,w=rgb.shape[:2]
    y,x=np.mgrid[0:h,0:w]; y=y/(h-1); x=x/(w-1)
    r,g,b=rgb.transpose(2,0,1)
    lum=.27*r+.56*g+.17*b
    # Only colour connected, open sky; keep blue windows and streams in the artwork.
    candidate=((b>r*.97)&(b>g*.88)&(g>.43)&(lum>.44)) | ((lum>.78)&(b>.67))
    candidate &= y<.57
    seed=np.zeros((h,w),bool);seed[0]=candidate[0]
    sky=ndimage.binary_propagation(seed,mask=candidate)
    if number in ENCLOSED: sky[:]=False
    # Blue mountain ridges can touch the sky in a panorama. Blend the grading
    # with the original detail and reserve celestial objects for open sky.
    mask=ndimage.gaussian_filter(sky.astype(float),.75)[:,:,None]
    local_range=ndimage.maximum_filter(lum,7)-ndimage.minimum_filter(lum,7)
    clear_sky=sky & (y<.25) & (local_range<.13) & (b>g) & (g>r)
    rng=np.random.default_rng(number)
    sun_x=.57+rng.random()*.28
    if sky.any():
        horizon=np.max(sky,axis=0) # valid sky columns
        values=np.where(horizon,sky.shape[0]-np.argmax(sky[::-1],axis=0),0)
        sun_y=min(.35,max(.09,values[int(sun_x*(w-1))]/h-.065))
    else: sun_y=.18
    distance=((x-sun_x)*w/h)**2+(y-sun_y)**2
    glow=np.exp(-distance*12)
    for label in ('morning','evening','night'):
        if label=='morning':
            land=rgb*[.91,.90,.88]+[.058,.063,.083]
            mist=np.exp(-((y-.52)/.14)**2)*(.11+.06*np.sin(x*13))
            land=land*(1-mist[:,:,None])+mist[:,:,None]*[1,.88,.76]
            land+=glow[:,:,None]*[.13,.077,.019]
            sky_top=np.array([.61,.75,.83]); sky_base=np.array([1,.86,.67])
        elif label=='evening':
            land=rgb*[.79,.52,.47]+[.085,.043,.091]
            land+=glow[:,:,None]*[.18,.085,.021]
            sky_top=np.array([.54,.41,.64]);sky_base=np.array([1,.65,.36])
        else:
            land=rgb*[.22,.31,.47]+[.012,.026,.081]
            # Warm window light in settled landscapes is tied to painted details.
            lit=(r-g>.115)&(g-b>.065)&(r>.63)&(y>.22)
            if number in SETTLED:
                lamp=ndimage.gaussian_filter(lit.astype(float),.6)*.7
                land+=lamp[:,:,None]*[.64,.37,.085]
            sky_top=np.array([.035,.071,.19]);sky_base=np.array([.16,.29,.43])
        height=np.clip(y/.49,0,1)[:,:,None]
        skytone=sky_top*(1-height)+sky_base*height
        cloud=np.clip((lum-.59)/.4,0,1)[:,:,None]
        skytone+=cloud*([.019,.021,.045] if label=='night' else [.11,.11,.10])
        if label!='night':
            skytone+=glow[:,:,None]*[.16,.10,.044]

        else:
            stars=(rng.random((h,w))>.994)&clear_sky

        sky_mix=mask*(.55 if label=='night' else .52)
        result=land*(1-sky_mix)+skytone*sky_mix
        if label=='night':
            result[stars]=[.61,.72,.84]
        unit_image(result).save(OUT/f"{number:03}-{label}.webp",quality=86,method=4)

def main(atlas_dir):
    OUT.mkdir(exist_ok=True)
    rows=json.loads((atlas_dir/'scenes.json').read_text())
    names=[name for group in rows for row in group for name in row.split('|')]
    assert len(names)==175
    (ROOT/'dist'/'scene-names.js').write_text('const sceneNames = '+json.dumps(names,ensure_ascii=False)+';\n')
    for group in range(len(rows)):
        atlas=Image.open(atlas_dir/f'atlas-{group}.png').convert('RGB')
        w,h=atlas.size
        for i in range(25):
            n=group*25+i+1;col=i%5;row=i//5
            pic=atlas.crop((round(w*col/5)+2,round(h*row/5)+2,round(w*(col+1)/5)-2,round(h*(row+1)/5)-2))
            pic.save(OUT/f'{n:03}-day.webp',quality=90,method=4)
            render(pic,n)
if __name__=='__main__':main(Path(sys.argv[1]))
