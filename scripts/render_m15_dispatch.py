"""Reproduce the documented M15 SBS weekday opening comparison from frozen source data."""
import argparse
import hashlib
import json
from calendar import month_abbr
from pathlib import Path
from xml.sax.saxutils import escape

FROZEN = '20af4df22000f606ee4833d8a32746190e255818730a58b881611cfb829d6f6f'
MONTHS = [f'2024-{m:02}' for m in range(3, 12)]
PERIODS = ('Off-Peak', 'Peak')
BEFORE = MONTHS[:3]
AFTER = MONTHS[-3:]

def observations(path):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != FROZEN:
        raise ValueError('Unexpected frozen snapshot; no figure generated')
    data = json.loads(raw)
    events = {e['program']: e['implementation_date'][:10] for e in data['events'] if e['route'] == 'M15+'}
    if events != {'ABLE':'2019-10-07','ACE':'2024-06-20'}:
        raise ValueError('Unexpected M15+ implementation record')
    months = {}
    for month in MONTHS:
        rows = [r for r in data['speed_rows'] if r['route_id']=='M15+' and r['month'][:7]==month and r['day_type']=='1']
        if sorted(r['period'] for r in rows) != sorted(PERIODS) or any(r['trip_type'] != 'SBS' for r in rows):
            raise ValueError(f'Incomplete weekday all-periods panel: {month}')
        miles = sum(float(r['total_mileage']) for r in rows)
        hours = sum(float(r['total_operating_time']) for r in rows)
        if hours <= 0:
            raise ValueError('Nonpositive operating hours')
        months[month] = (miles,hours,miles/hours)
    return months

def aggregate(months, selected):
    miles = sum(months[m][0] for m in selected)
    hours = sum(months[m][1] for m in selected)
    return miles,hours,miles/hours

def render(months):
    b = aggregate(months, BEFORE)
    a = aggregate(months, AFTER)
    delta = 100 * (a[2]/b[2]-1)
    paper,ink,burg,sub,line,pale = '#fff9ec','#30261e','#70293d','#68594f','#d2b8a3','#f4e8d3'
    result=['<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="790" viewBox="0 0 1240 790" role="img" aria-labelledby="title desc">','<title id="title">M15 SBS dispatch ledger</title>',f'<desc id="desc">Frozen November 11, 2026 data. March to May 2024 {b[2]:.2f} mph; September to November {a[2]:.2f} mph; {delta:+.1f}% descriptive change. ACE launch and warning months excluded. Prior ABLE in 2019; this is not a causal result.</desc>']
    def rect(x,y,w,h,fill,stroke=None,rx=0):
        result.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"'+(f' stroke="{stroke}"' if stroke else '')+'/>')
    def rule(x1,y1,x2,y2,color=line,width=1,dash=None):
        result.append(f'<path d="M{x1} {y1}L{x2} {y2}" stroke="{color}" stroke-width="{width}"'+(f' stroke-dasharray="{dash}"' if dash else '')+'/>')
    def text(x,y,value,size=18,color=ink,weight=400,anchor='start',family='DejaVu Sans'):
        result.append(f'<text x="{x}" y="{y}" fill="{color}" font-family="{family},sans-serif" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}">{escape(str(value))}</text>')
    rect(0,0,1240,790,paper)
    rect(35,32,1170,117,burg,rx=5)
    rect(50,47,160,87,'#fff9ec',rx=3)
    text(130,84,'M15',42,burg,700,'middle','DejaVu Sans Condensed')
    text(130,116,'SELECT BUS',15,burg,700,'middle')
    text(235,75,'BUS DIVIDEND / DISPATCH LEDGER',18,'#f4d5a8',700,family='DejaVu Sans Mono')
    text(235,115,'Weekday service • 2024 comparison',32,'#fff9ec',700)
    text(1180,74,'FROZEN SNAPSHOT',13,'#f4d5a8',700,'end','DejaVu Sans Mono')
    text(1180,104,'11 NOV 2026',21,'#fff9ec',700,'end','DejaVu Sans Mono')
    # Trip tickets as an analytical time strip, not a route map or a service schedule.
    text(35,183,'BEFORE / THREE FULL MONTHS',17,burg,700)
    text(455,183,'EXCLUDED / LAUNCH + WARNING',17,sub,700)
    text(855,183,'AFTER / THREE FULL MONTHS',17,burg,700)
    for i,m in enumerate(MONTHS):
        x=35+i*130
        selected=m in BEFORE or m in AFTER
        fill='#f9edcf' if m in BEFORE else '#ead9dc' if m in AFTER else '#ebe5da'
        rect(x,205,120,177,fill,stroke=line,rx=4)
        # Perforation separates the ticket date from observed speed.
        rule(x+5,253,x+115,253,line,1,'3 5')
        text(x+60,239,month_abbr[int(m[5:])].upper(),20,burg if selected else sub,700,'middle','DejaVu Sans Mono')
        if selected:
            text(x+60,307,f'{months[m][2]:.2f}',35,burg,700,'middle','DejaVu Sans Condensed')
            text(x+60,331,'mph',15,sub,400,'middle')
            text(x+60,360,'2 strata',14,sub,400,'middle','DejaVu Sans Mono')
        else:
            text(x+60,297,'NOT IN',17,sub,700,'middle','DejaVu Sans Mono')
            text(x+60,321,'WINDOW',17,sub,700,'middle','DejaVu Sans Mono')
            text(x+60,358,'ACE launch' if i==3 else 'warning rule',13,sub,400,'middle')
    rule(35,399,1205,399,burg,2)
    text(35,426,'Snapshot records ACE launch 20 Jun 2024; prior ABLE 7 Oct 2019.',19,ink,700)
    text(35,451,'The implementation month and warning months are excluded by the analysis rule, not a verified fine calendar.',15,sub)
    # Weighted denominators, unlike the arithmetic mean of monthly speeds.
    rect(35,480,470,160,pale,stroke=line,rx=4)
    rect(735,480,470,160,'#ead9dc',stroke=line,rx=4)
    for x,label,v in [(55,'BEFORE · MARCH–MAY',b),(755,'AFTER · SEPTEMBER–NOVEMBER',a)]:
        text(x,510,label,16,burg,700)
        text(x,555,f'{v[2]:.2f} mph',39,burg,700,'start','DejaVu Sans Condensed')
        text(x,590,f'{v[0]:,.2f} service miles',18,ink,400,'start','DejaVu Sans Mono')
        text(x,615,f'÷ {v[1]:,.2f} operating hours',18,ink,400,'start','DejaVu Sans Mono')
    text(620,528,'CHANGE',16,sub,700,'middle','DejaVu Sans Mono')
    text(620,577,f'{delta:+.1f}%',49,burg,700,'middle','DejaVu Sans Condensed')
    text(620,608,'descriptive',15,sub,400,'middle')
    rule(35,660,1205,660,burg,2)
    text(35,694,'WHAT THIS SHOWS',15,burg,700,'start','DejaVu Sans Mono')
    text(35,725,'Slower in the after window. Not evidence that enforcement caused the decline.',23,ink,700)
    text(35,751,'Source: MTA Bus Speeds (cudb-vcni), camera program dates (ki2b-sg5y). Weighted miles ÷ hours; weekday, both periods.',14,sub)
    text(35,774,'Snapshot SHA-256: '+FROZEN[:20]+'… · independent research, not an MTA schedule or agency product.',13,sub,400,'start','DejaVu Sans Mono')
    return '\n'.join(result+['</svg>'])+'\n'

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--snapshot',type=Path,default=Path('public/data/snapshot.json'))
    parser.add_argument('--output',type=Path,default=Path('docs/figures/m15-dispatch-ledger.svg'))
    args=parser.parse_args()
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(render(observations(args.snapshot)),encoding='utf-8')

if __name__ == '__main__':
    main()
