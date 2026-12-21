"""Create a reproducible source handoff, excluding credentials and deployment identity."""
from pathlib import Path
import json,zipfile
root=Path(__file__).resolve().parents[1];out=root/'public/engineering';out.mkdir(parents=True,exist_ok=True)
paths=[]
for name in ['app','components','lib','scripts','tests','docs','public/data','public/fonts','public/type-study']:
    paths.extend(p for p in (root/name).rglob('*')if p.is_file()and '__pycache__'not in p.parts and not ('docs'in p.parts and (p.suffix.lower()in{'.png','.jpg','.zip','.webm','.mp4','.gif','.jpeg'} or p.name.endswith('.heapsnapshot.gz'))))
for name in ['package.json','package-lock.json','tsconfig.json','tsconfig.app.json','tsconfig.tests.json','next.config.mjs','next-env.d.ts','vitest.config.ts','eslint.config.mjs','README.md','SOURCES.md','public/og.png','public/bus-editorial.webp','public/icon.svg','public/apple-touch-icon.png','public/icon-192.png','public/icon-512.png']:
    if (root/name).is_file():paths.append(root/name)
dest=out/'bus-dividend-nextjs-source.zip'
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=6)as z:
    for p in sorted(set(paths)):z.write(p,'bus-dividend/'+str(p.relative_to(root)))
with zipfile.ZipFile(dest)as z:
    assert z.testzip()is None
    assert not any('/.git/'in n or '/.openai/'in n for n in z.namelist())
print(json.dumps({'files':len(set(paths)),'bytes':dest.stat().st_size}))
