from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from fontTools.ttLib import TTFont
root=Path(__file__).resolve().parents[1];out=root/'public';cache=root/'.sites-runtime/asset-fonts';cache.mkdir(parents=True,exist_ok=True)
for slug in ['fraunces-0','sourcesans3-0','sourcesans3-1']:
 f=TTFont(out/'type-study'/f'{slug}.woff2');f.flavor=None;f.save(cache/f'{slug}.ttf')
def font(slug,size):return ImageFont.truetype(str(cache/f'{slug}.ttf'),size)
svg='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="20" fill="#FDF8F1"/><path d="M16 24h35v80H16z" fill="#CAEB7E"/><path d="M77 24h35v80H77z" fill="#FBCDD3"/><path d="M14 68l21-5 19 4 22-8 20 5 18-4" fill="none" stroke="#AB0243" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M64 18v92" stroke="#5D1D2E" stroke-width="2" stroke-dasharray="4 5"/></svg>'''
(out/'icon.svg').write_text(svg)
for size,name in [(180,'apple-touch-icon.png'),(192,'icon-192.png'),(512,'icon-512.png')]:
 scale=size*4/128;icon=Image.new('RGB',(size*4,size*4),'#FDF8F1');pen=ImageDraw.Draw(icon)
 pen.rectangle(tuple(round(v*scale) for v in (16,24,51,104)),fill='#CAEB7E');pen.rectangle(tuple(round(v*scale) for v in (77,24,112,104)),fill='#FBCDD3')
 pen.line([(round(x*scale),round(y*scale))for x,y in [(14,68),(35,63),(54,67),(76,59),(96,64),(114,60)]],fill='#AB0243',width=round(7*scale),joint='curve')
 for y in range(18,110,9):pen.line([(round(64*scale),round(y*scale)),(round(64*scale),round((y+4)*scale))],fill='#5D1D2E',width=max(1,round(2*scale)))
 icon.resize((size,size),Image.Resampling.LANCZOS).save(out/name,optimize=True)
im=Image.new('RGB',(1200,630),'#FDF8F1');d=ImageDraw.Draw(im)
d.text((64,48),'Bus Dividend',font=font('fraunces-0',38),fill='#5D1D2E');d.line((64,118,1136,118),fill='#D0B391',width=2)
d.text((64,176),'The evidence behind',font=font('fraunces-0',62),fill='#5D1D2E');d.text((64,254),'NYC bus speeds.',font=font('fraunces-0',70),fill='#5D1D2E')
d.text((68,382),'Compare windows. Keep the source.',font=font('sourcesans3-0',29),fill='#484D40')
d.rectangle((818,190,920,416),fill='#CAEB7E');d.rectangle((1010,190,1112,416),fill='#FBCDD3');d.line([(790,320),(860,301),(927,317),(990,286),(1055,306),(1138,292)],fill='#AB0243',width=9,joint='curve');d.line((964,166,964,445),fill='#5D1D2E',width=2)
d.text((832,458),'Before',font=font('sourcesans3-1',26),fill='#484D40');d.text((1032,458),'After',font=font('sourcesans3-1',26),fill='#484D40')
im.save(out/'og.png',optimize=True)
print('Created identity-derived Open Graph and icon assets.')
