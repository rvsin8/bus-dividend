"""Create an indexed review sheet for every captured PNG; original PNGs stay intact."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import sys,json
folder=Path(sys.argv[1]);files=sorted(folder.glob('*.png'));dest=folder/'sheets';dest.mkdir(exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',12)
index=[]
for start in range(0,len(files),8):
 sheet=Image.new('RGB',(1440,1900),'#dddddd');draw=ImageDraw.Draw(sheet)
 for j,p in enumerate(files[start:start+8]):
  with Image.open(p)as original:
   original.load();im=original.convert('RGB');index.append({'file':p.name,'width':im.width,'height':im.height,'sheet':start//8})
   im.thumbnail((346,880));x=(j%4)*360;y=(j//4)*950;draw.text((x+5,y+8),p.name,font=font,fill='black');sheet.paste(im,(x+(360-im.width)//2,y+38))
 sheet.save(dest/f'sheet-{start//8:02}.jpg',quality=90)
(folder/'review-index.json').write_text(json.dumps(index,indent=2));print(json.dumps({'images':len(files),'sheets':(len(files)+7)//8}))
