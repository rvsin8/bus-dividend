"""Build a 1200x630 preview from the committed M15 SBS observations."""
import json
from datetime import date,timedelta
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

root=Path(__file__).resolve().parents[1]
source=json.loads((root/'public/data/snapshot.json').read_text())
route='M15+'
launch=date.fromisoformat(next(event['implementation_date'][:10] for event in source['events'] if event['route']==route and event['program']=='ACE'))
def months(start,offset):
    base=start.year*12+start.month-1+offset
    return [date((base+i)//12,(base+i)%12+1,1) for i in range(3)]
def rate(window):
    groups=[[row for row in source['speed_rows'] if row['route_id']==source['route_crosswalk'][route] and row['day_type']=='1' and row['month'][:7]==month.strftime('%Y-%m')] for month in window]
    if not all(groups):raise ValueError('Incomplete default comparison')
    rows=sum(groups,[])
    return sum(float(row['total_mileage']) for row in rows)/sum(float(row['total_operating_time']) for row in rows)
def interval(window):
    return window[0].strftime('%b %Y')+' – '+window[-1].strftime('%b %Y')
before=months(launch,-3);after=months(launch+timedelta(days=60),1)
def font(name,size):
    return ImageFont.truetype(str(root/'public/type-study'/(name+'.woff2')),size)
im=Image.new('RGB',(1200,630),'#FDF8F1');d=ImageDraw.Draw(im)
ink='#5D1D2E';muted='#484D40'
d.text((62,34),'Bus Dividend',font=font('fraunces-0',43),fill=ink)
d.text((65,112),'M15 SBS  /  Weekday buses',font=font('sourcesans3-1',38),fill=ink)
for x,window,phase,color in [(64,before,'Before','#CAEB7E'),(630,after,'After','#FBCDD3')]:
    d.rectangle((x,188,x+506,198),fill=color)
    d.text((x,218),phase,font=font('sourcesans3-1',29),fill=muted)
    d.text((x,255),f'{rate(window):.2f} mph',font=font('fraunces-0',74),fill=ink)
    d.text((x,355),interval(window),font=font('sourcesans3-0',32),fill=muted)
d.line((64,425,1136,425),fill='#D0B391',width=2)
d.text((64,454),'Two periods. The change cannot be attributed to cameras alone.',font=font('sourcesans3-0',32),fill=ink)
latest=max(row['month'] for row in source['speed_rows'])[:7]
d.text((64,547),'MTA Open Data  ·  Observations through '+date.fromisoformat(latest+'-01').strftime('%B %Y'),font=font('sourcesans3-0',28),fill=muted)
im.save(root/'public/og.png',optimize=True)
