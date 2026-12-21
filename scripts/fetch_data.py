"""Pin official source responses and prepare a checked camera-route snapshot."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import gzip
import hashlib
import json
from pathlib import Path
import re
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen

LEGACY = ['M15+','M23+','B44+','B46+','Q44+','BX12+','B41','S79+','M60+','Q53+']
CONTROLS = ['M1','M5','B48','B49']
BRANCHES = ['M14A+', 'M14D+']
SPEED, EVENTS, SEGMENTS = 'cudb-vcni', 'ki2b-sg5y', 'kufs-yh3x'
GEOGRAPHY, PAST_SEGMENTS = 'gthc-hcne', '58t6-89vi'
NY = 'https://data.ny.gov'
NYC = 'https://data.cityofnewyork.us'
START = '2023-01-01T00:00:00'
SNAPSHOT_LIMIT = 50000
CORE_FIELDS = {
    SPEED: {'month','route_id','day_type','period','trip_type','total_operating_time','total_mileage','average_speed'},
    EVENTS: {'route','program','implementation_date'},
    SEGMENTS: {'year','month','day_of_week','hour_of_day','route_id','direction','stop_order'}
}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(',',':'), allow_nan=False).encode()


def query(dataset, params):
    return f'{NY}/resource/{dataset}.json?' + urlencode(params)


def normalize(route):
    return route.upper().replace('SBS','+').replace(' ','').replace('-','')


def aliases(route):
    if route.endswith('+'):
        root = route[:-1]
        return [route, root + ' SBS', root + '-SBS', root + 'SBS']
    return [route]


def pull(out, label, url):
    """Hash exact response bytes before JSON processing, keep those bytes in a deterministic gzip."""
    for attempt in range(3):
        try:
            request = Request(url,headers={'User-Agent':'BusDividendResearch/2.0','Accept':'application/json, application/geo+json'})
            with urlopen(request,timeout=45) as response:
                body = response.read()
            value = json.loads(body)
            break
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)
    raw_path = f'raw/{label}.json.gz'
    (out / raw_path).write_bytes(gzip.compress(body,mtime=0))
    count = len(value) if isinstance(value,list) else (len(value.get('features',[])) if value.get('type')=='FeatureCollection' else 1)
    return value,{'query_url':url,'file':raw_path,'rows':count,'bytes':len(body),'sha256':sha(body),'retrieved_at':now()}



def collect_route_queries(out, manifest):
    """Record a direct count for every register route including SBS aliases and all operators."""
    meta=next(m for m in manifest['datasets'] if m['id']==SPEED)

    def check(record):
        route=record['route']
        label='route-alias-'+route.lower().replace('+','-sbs')
        literals=','.join("'"+item.replace("'", "''")+"'" for item in aliases(route))
        query_url=query(SPEED,{'$select':'route_id,count(*) as observations',
            '$where':f"month >= '{START}' AND upper(route_id) in({literals})",
            '$group':'route_id','$order':'route_id','$limit':20})
        rows,rec=pull(out,label,query_url)
        count=sum(int(row['observations']) for row in rows)
        if count!=record['sourceRowCount'] or len(rows)>=20 or any(normalize(row['route_id'])!=route for row in rows):
            raise ValueError(f'Direct route query and full source catalog disagree for {route}')
        rec.update(dataset_id=SPEED,label=label,title=meta['title'],source_schema=meta['schema'],source_updated_at=meta['updated_at'])
        record.update(aliasQuery=query_url,aliasPull=label,aliasCount=count)
        if record['presentInV12Extract']:
            status='already included'
        elif record['status']=='verified-inputs':
            status='added'
        elif count==0:
            status='absent from source under register ID'
        else:
            status='observations present; comparison window incomplete'
        record['investigation']=status
        return rec

    with ThreadPoolExecutor(max_workers=5) as pool:
        manifest['pulls'].extend(pool.map(check,manifest['routes']))
    manifest['queriesCompletedAt']=now()


def checked_list(rows, ceiling, name):
    if not isinstance(rows,list) or not rows or len(rows)>=ceiling:
        raise ValueError(f'{name}: empty or truncated response ({len(rows)} rows)')


def validate_speeds(rows):
    keys=set()
    for r in rows:
        key=tuple(r[k] for k in ('route_id','month','day_type','period','trip_type'))
        if key in keys:
            raise ValueError(f'Duplicate observation: {key}')
        keys.add(key)
        hours=Decimal(r['total_operating_time'])
        miles=Decimal(r['total_mileage'])
        speed=Decimal(r['average_speed'])
        if not all(v.is_finite() for v in (hours,miles,speed)) or hours<=0 or miles<0 or abs(miles/hours-speed)>Decimal('0.00001'):
            raise ValueError(f'Invalid speed or mileage/hour ratio: {key}')


def month_after(day,offset):
    n=day.year*12+day.month-1+offset
    return f'{n//12:04d}-{n%12+1:02d}'


def default_windows(launch):
    return ([month_after(launch,i) for i in (-3,-2,-1)],
            [month_after(launch+timedelta(days=60),i) for i in (1,2,3)])


def branch_context(speeds, launches):
    """Report identified services separately, without imputing a branch launch or combined speed."""
    if 'M14+' not in launches:
        return []
    launch=launches['M14+']
    before,after=default_windows(launch)
    def estimate(route,months):
        rows=[r for r in speeds if normalize(r['route_id'])==route and r['day_type']=='1' and r['month'][:7] in months]
        seen={r['month'][:7] for r in rows}
        if seen!=set(months): return None
        hours=sum(Decimal(r['total_operating_time']) for r in rows)
        miles=sum(Decimal(r['total_mileage']) for r in rows)
        return dict(miles=str(miles),hours=str(hours),mph=str(miles/hours),rowCount=len(rows))
    return [dict(route=route,referenceRoute='M14+',referenceDate=launch.isoformat(),
        beforeMonths=before,afterMonths=after,before=estimate(route,before),after=estimate(route,after),
        note='Calendar comparison using the M14 SBS register date; separate branch launch dates are unverified.')
        for route in BRANCHES]


def simplify_geo(value):
    if value.get('type')!='FeatureCollection' or len(value.get('features',[]))!=5:
        raise ValueError('Expected the five NYC borough features')
    def ring(points):
        if len(points)<4: raise ValueError('Incomplete boundary ring')
        result=points[::max(1,len(points)//500)]
        if result[-1]!=result[0]: result.append(result[0])
        return result
    for f in value['features']:
        g=f['geometry']
        if g['type']=='MultiPolygon':
            g['coordinates']=[[ring(r)for r in p]for p in g['coordinates']]
        elif g['type']=='Polygon':
            g['coordinates']=[ring(r)for r in g['coordinates']]
        else:
            raise ValueError('Unexpected boundary geometry')
    return value


def verify_pins(directory):
    """Validate all pinned downloads and that the browser snapshot contains the identical records."""
    directory=Path(directory)
    manifest=json.loads((directory/'source-manifest.json').read_bytes())
    raw_snapshot=(directory/'snapshot.json').read_bytes()
    snapshot=json.loads(raw_snapshot)
    if manifest.get('schema')!='bus-dividend.sources/1' or manifest.get('snapshotSHA256')!=sha(raw_snapshot):
        raise ValueError('Pinned manifest snapshot identity is wrong')
    if manifest.get('geographyArtifactSHA256')!=sha((directory/'boroughs.json').read_bytes()):
        raise ValueError('The published borough geometry changed')
    entries={record['label']:record for record in manifest['pulls']}
    if len(entries)!=len(manifest['pulls']):
        raise ValueError('Duplicate pinned pull labels')
    decoded={}
    for key,rec in entries.items():
        if not re.fullmatch('[a-z0-9-]+',key) or rec['file']!=f'raw/{key}.json.gz':
            raise ValueError('Invalid pinned download path')
        data=gzip.decompress((directory/rec['file']).read_bytes())
        if sha(data)!=rec['sha256'] or len(data)!=rec['bytes']:
            raise ValueError(f'Pinned source bytes have changed: {key}')
        value=json.loads(data)
        count=len(value) if isinstance(value,list) else len(value.get('features',[])) if value.get('type')=='FeatureCollection' else 1
        if count!=rec['rows']:
            raise ValueError(f'Pinned source count has changed: {key}')
        decoded[key]=value
    for rec in entries.values():
        meta=decoded[rec['dataset_id']+'-schema']
        schema={col['fieldName']:col['dataTypeName']for col in meta['columns']}
        updated=datetime.fromtimestamp(meta['rowsUpdatedAt'],timezone.utc).isoformat()
        if rec['source_schema']!=schema or rec['title']!=meta['name'] or rec['source_updated_at']!=updated:
            raise ValueError(f'Pinned schema or title differs: {rec["label"]}')
    for key, field in [('monthly-speeds','speed_rows'),('camera-register','events'),('segment-speeds','segments')]:
        if decoded[key]!=snapshot[field]:
            raise ValueError(f'Snapshot records differ from raw {key}')
        source=next((s for s in snapshot['sources'] if s['id']==entries[key]['dataset_id']),None)
        if not source or any(source[k]!=entries[key][k] for k in ('sha256','query_url','retrieved_at','rows','title')) or source['updated_at']!=entries[key]['source_updated_at']:
            raise ValueError(f'Source metadata differs from raw {key}')
    if json_bytes(simplify_geo(decoded['borough-boundaries']))!=(directory/'boroughs.json').read_bytes():
        raise ValueError('Borough geometry differs from the simplified original boundaries')
    launches={normalize(e['route']):date.fromisoformat(e['implementation_date'][:10]) for e in decoded['camera-register'] if e['program']=='ACE'}
    if manifest['branchContext']!=branch_context(decoded['monthly-speeds'],launches):
        raise ValueError('M14 branch values differ from the recorded source observations')
    validate_speeds(snapshot['speed_rows'])
    latest=max(r['month'][:7]for r in snapshot['speed_rows'])
    if manifest['dataThrough']!=latest:
        raise ValueError('Observation end month differs from the source')
    counts={r['route_id']:int(r['observations'])for r in decoded['route-counts']}
    rows=manifest['routes']
    if [r['route'] for r in rows]!=snapshot['study_routes']:
        raise ValueError('Coverage register differs from pinned routes')
    if any(r['sourceRowCount']!=counts.get(r['matchedRouteId'],0)for r in rows):
        raise ValueError('Coverage source counts differ from pinned route catalog')
    for route in rows:
        label=route['aliasPull']
        aliases_found=decoded[label]
        if entries[label]['query_url']!=route['aliasQuery'] or route['aliases']!=aliases(route['route']) or any(normalize(r['route_id'])!=route['route'] for r in aliases_found):
            raise ValueError(f"Direct route alias evidence differs for {route['route']}")
        count=sum(int(r['observations']) for r in aliases_found)
        if route['sourceRowCount']!=count or route['aliasCount']!=count:
            raise ValueError(f"Direct route count differs for {route['route']}")
    return manifest['snapshotSHA256']


def fetch_snapshot(out):
    out=Path(out)
    (out/'raw').mkdir(parents=True,exist_ok=True)
    metas={}
    pulls=[]
    def capture(label,url,ds):
        value,record=pull(out,label,url)
        record.update(dataset_id=ds,label=label)
        pulls.append(record)
        return value,record

    ids=[SPEED,EVENTS,SEGMENTS,PAST_SEGMENTS,GEOGRAPHY]
    def metadata(ds):
        base=NYC if ds==GEOGRAPHY else NY
        url=f'{base}/api/views/{ds}.json'
        data,rec=pull(out,ds+'-schema',url)
        schema={col['fieldName']:col['dataTypeName'] for col in data['columns']}
        if not CORE_FIELDS.get(ds,set()) <= schema.keys():
            raise ValueError(f'Unexpected {ds} source schema')
        rec.update(label=ds+'-schema',dataset_id=ds)
        updated=datetime.fromtimestamp(data['rowsUpdatedAt'],timezone.utc).isoformat()
        return ds,dict(id=ds,title=data['name'],url=f'{base}/d/{ds}',updated_at=updated,schema=schema),rec
    with ThreadPoolExecutor(max_workers=5) as pool:
        for ds,meta,rec in pool.map(metadata,ids):
            metas[ds]=meta
            pulls.append(rec)

    events,er=capture('camera-register',query(EVENTS,{'$limit':1000,'$order':'implementation_date,route'}),EVENTS)
    checked_list(events,1000,'Camera register')
    if len({(normalize(e['route']),e['program']) for e in events})!=len(events):
        raise ValueError('Duplicate camera program events require reconciliation')
    roster={normalize(e['route']) for e in events if e['program']=='ACE'}
    if not set(LEGACY)<=roster:
        raise ValueError('Legacy camera cohort changed; review before publishing')
    sort_key=lambda s:[int(x) if x.isdigit() else x for x in re.split(r'(\d+)',s)]
    study_routes=LEGACY+sorted(roster-set(LEGACY),key=sort_key)
    catalog,cr=capture('route-counts',query(SPEED,{'$select':'route_id,count(*) as observations',
        '$where':f"month >= '{START}'",'$group':'route_id','$order':'route_id','$limit':2000}),SPEED)
    checked_list(catalog,2000,'Speed route catalog')
    actual={}
    counts={}
    for row in catalog:
        label=row['route_id'];key=normalize(label)
        if not re.fullmatch(r'[A-Z0-9+]+',key):
            continue
        if key in actual and actual[key]!=label:
            raise ValueError(f'Ambiguous speed route aliases: {key}')
        actual[key]=label
        counts[label]=int(row['observations'])
    if not set(LEGACY+CONTROLS)<=actual.keys():
        raise ValueError('Missing source routes in the baseline or comparisons')
    names=sorted({actual[r] for r in roster|set(CONTROLS+BRANCHES) if r in actual})
    quoted="("+','.join("'"+n.replace("'","''")+"'"for n in names)+")"
    where=f"month >= '{START}' AND route_id in{quoted}"
    speeds,sr=capture('monthly-speeds',query(SPEED,{'$where':where,'$limit':SNAPSHOT_LIMIT,
        '$order':'route_id,month,day_type,period,trip_type'}),SPEED)
    checked_list(speeds,SNAPSHOT_LIMIT,'Monthly speeds')
    if sum(counts[n]for n in names)!=len(speeds):
        raise ValueError('Detail count differs from the route catalog; source changed during retrieval')
    validate_speeds(speeds)

    latest,_=capture('segment-year',query(SEGMENTS,{'$select':'max(year) as year'}),SEGMENTS)
    year=int(latest[0]['year'])
    latest,_=capture('segment-month',query(SEGMENTS,{'$select':'max(month) as month','$where':f'year={year}'}),SEGMENTS)
    month=int(latest[0]['month'])
    seg_where=f"year={year} AND month={month} AND day_of_week='Tuesday' AND hour_of_day=8 AND route_id in{quoted}"
    segments,tr=capture('segment-speeds',query(SEGMENTS,{'$where':seg_where,'$limit':20000,
        '$order':'route_id,direction,stop_order'}),SEGMENTS)
    checked_list(segments,20000,'Segment context')
    geo_url=NYC+'/resource/'+GEOGRAPHY+'.geojson?'+urlencode({'$limit':6,'$order':'borocode'})
    geo,_=capture('borough-boundaries',geo_url,GEOGRAPHY)
    geo=simplify_geo(geo)

    through=max(r['month'][:7] for r in speeds)
    available={}
    for row in speeds:
        if row['day_type']=='1':
            available.setdefault(normalize(row['route_id']),set()).add(row['month'][:7])
    lookup={normalize(e['route']):date.fromisoformat(e['implementation_date'][:10])for e in events if e['program']=='ACE'}
    route_evidence=[]
    for route in study_routes:
        pre,post=default_windows(lookup[route])
        observed=available.get(route,set())
        missing=[m for m in pre+post if m not in observed]
        status=('verified-inputs' if not missing else 'unresolved-branches' if route=='M14+' and route not in actual else
                'later-months' if post[-1]>through else 'incomplete-months' if observed else 'absent-from-source')
        name=actual.get(route)
        route_evidence.append(dict(route=route,status=status,matchedRouteId=name,aliases=aliases(route),
            sourceRowCount=counts.get(name,0),catalogQuery=cr['query_url'],sourceDataQuery=sr['query_url'],
            before=pre,after=post,requiredThrough=post[-1],missingMonths=missing,
            presentInV12Extract=route in LEGACY,availableThrough=through))
    sources=[dict(id=ds,title=metas[ds]['title'],url=metas[ds]['url'],updated_at=metas[ds]['updated_at'],
        query_url=rec['query_url'],rows=rec['rows'],sha256=rec['sha256'],retrieved_at=rec['retrieved_at'])
        for ds,rec in ((SPEED,sr),(EVENTS,er),(SEGMENTS,tr))]
    retrieved=now()
    snapshot=dict(schema='bus-dividend.snapshot/1.0',retrieved_at=retrieved,sources=sources,
        route_crosswalk=actual,study_routes=study_routes,speed_rows=speeds,events=events,segments=segments,
        segment_slice=dict(year=year,month=month,day='Tuesday',hour=8),
        validation=dict(mileage_hour_ratio_verified=len(speeds),duplicate_keys=0),geography_source=geo_url,
        notes=['Each monthly speed matches mileage divided by operating hours within 0.00001 mph.',
        'Camera dates are program implementation dates in the register. First-fine dates can differ.',
        'The segment slice supplies single-hour descriptive context. It is separate from the monthly comparison.'])
    payload=json_bytes(snapshot);fingerprint=sha(payload)
    (out/'snapshot.json').write_bytes(payload)
    (out/'snapshot.sha256').write_text(fingerprint+'\n')
    (out/'boroughs.json').write_bytes(json_bytes(geo))
    for rec in pulls:
        meta=metas[rec['dataset_id']]
        rec.update(title=meta['title'],source_updated_at=meta['updated_at'],source_schema=meta['schema'])
    manifest=dict(schema='bus-dividend.sources/1',retrieved_at=retrieved,snapshotSHA256=fingerprint,
        dataThrough=through,datasets=list(metas.values()),pulls=pulls,routes=route_evidence,
        branchContext=branch_context(speeds,lookup),geographyArtifactSHA256=sha((out/'boroughs.json').read_bytes()),
        scope='The monthly catalog query groups all source route identifiers with no operator filter. The source schema provides no operator field. The historical segment table is cataloged for reference and contributes no observations to this study.')
    collect_route_queries(out,manifest)
    (out/'source-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
    summary=['# Pinned sources','',f'Collected {retrieved}. Monthly observations through {through}.',
        f'Snapshot SHA-256: `{fingerprint}`.','',
        'Exact query, source update time, retrieval time, schema, row count, uncompressed SHA-256 and raw file are recorded for every pull in source-manifest.json.','',
        '| Source | Rows in snapshot | Source update (UTC) |','| --- | ---: | --- |']
    for item in sources:
        summary.append(f"| [{item['title']}]({item['url']}) | {item['rows']} | {item['updated_at']} |")
    summary+=['',manifest['scope'],'','The 2023–2024 segment catalog is 58t6-89vi. The current single-time map slice comes from kufs-yh3x. Borough boundaries come from NYC data gthc-hcne.']
    (out/'SOURCES.md').write_text('\n'.join(summary)+'\n')
    verify_pins(out)
    print(f'{len(study_routes)} camera routes; {len(speeds)} monthly observations through {through}; {len(segments)} map segments; SHA-256 {fingerprint}',flush=True)


if __name__=='__main__':
    raise SystemExit('Use npm run data:refresh -- --output /absolute/path/new-candidate.tar.gz')
