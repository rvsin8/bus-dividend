"""Verify static delivery only; never substitutes for an in-browser archive download."""
import hashlib,json,pathlib,sys,urllib.request,urllib.parse
print('Ready for hidden origin-scoped asset-check JSON.',flush=True)
settings=json.loads(sys.stdin.readline());base=settings['url'];token=settings['token'];origin=urllib.parse.urlsplit(base)
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None
opener=urllib.request.build_opener(NoRedirect)
result={'scope':'Same-origin private asset byte parity only; no Worker execution claimed','assets':[],'passed':False}
for filename in ['940.1a4c0defc551b091.js','602.0edf69db5878034e.js','app/page-8494b0b57fd16458.js']:
 path='/_next/static/chunks/'+filename;url=urllib.parse.urljoin(base,path)
 assert urllib.parse.urlsplit(url).netloc==origin.netloc and urllib.parse.urlsplit(url).scheme==origin.scheme
 request=urllib.request.Request(url,headers={'OAI-Sites-Authorization':'Bearer '+token})
 with opener.open(request,timeout=45)as response:
  data=response.read();actual=hashlib.sha256(data).hexdigest();expected=hashlib.sha256(pathlib.Path('out'+path).read_bytes()).hexdigest()
  result['assets'].append({'path':path,'status':response.status,'contentType':response.headers.get('Content-Type'),'bytes':len(data),'sha256':actual,'matchesLocal':actual==expected});assert actual==expected
result['passed']=True
pathlib.Path('docs/next-phase/reliability/deployed-assets.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result),flush=True)
