"""Check the pixels Safari/Chromium actually painted in the native select control."""
from pathlib import Path
from PIL import Image
for engine in ('chromium','webkit'):
    p=Path('docs/next-phase/product/review')/(engine+'-route-picker.png')
    image=Image.open(p).convert('RGB')
    pixels=list(image.crop((4,4,image.width-4,image.height-4)).getdata())
    dark=sum(1 for r,g,b in pixels if r>g and r<145 and b<90)
    light=sum(1 for r,g,b in image.crop((7,5,image.width//2,image.height-5)).getdata() if min(r,g,b)>175)
    if dark < len(pixels)*0.55 or light < 30:
        raise ValueError(f'{engine}: route field or light selected text was not painted')
    print(engine, 'visible colored field and selected route lettering', dark, light)
