import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Snapshot} from './types';
import {analyze} from './analysis';
import {citationContent} from './citation-image';
import {citationID,readCitationID} from './citation-reference';
import {annotateCitationPNG} from './citation-png';
import {DEFAULT_CONFIG} from './types';

const snapshot:Snapshot=JSON.parse(readFileSync('public/data/snapshot.json','utf8'));
const sourceHash='0f'.repeat(32),site={origin:'https://example.test/',sourceHash};
describe('portable route citation',()=>{
  it('preserves exact values, row locators, prior bus-lane date, caveat and canonical study URL',()=>{
    const config={...DEFAULT_CONFIG},result=analyze(snapshot,'M15+',config);
    const {manifest:m}=citationContent(result,config,snapshot,site);
    expect(m.before.speed).toBe(result.pre?.speed);expect(m.after.speed).toBe(result.post?.speed);
    expect(m.rawChangePct).toBe(result.pct);expect(m.sourceSha256).toBe(sourceHash);
    expect(m.event.earlierBusLaneDate).toBe('2019-10-07');expect(m.event.date).toBe('2024-06-20');
    expect(m.before.sourceRowIndices.length).toBe(result.pre?.rows);
    for(const i of m.before.sourceRowIndices){
      const row=snapshot.speed_rows[i];
      expect(row.route_id).toBe('M15+');expect(row.day_type).toBe('1');expect(m.before.months).toContain(row.month.slice(0,7));
    }
    expect(m.caption).toContain('7.63 mph');expect(m.caption).toContain('Analysis of MTA Open Data');
    expect(m.caption).toContain('It does not show what caused the change.');
    expect(m.studyURL).toContain(sourceHash);
  });
  it('computes the previous year’s actual matching windows and withholds missing context',()=>{
    const config={...DEFAULT_CONFIG},result=analyze(snapshot,'M15+',config);
    const {manifest:m}=citationContent(result,config,snapshot);
    expect(m.sameMonthsLastYear.before.months).toEqual(['2023-03','2023-04','2023-05']);
    expect(m.sameMonthsLastYear.after.months).toEqual(['2023-09','2023-10','2023-11']);
    expect(m.sameMonthsLastYear.rawChangePct).not.toBeNull();
    const reduced={...snapshot,speed_rows:snapshot.speed_rows.filter(row=>!(row.route_id==='M15+'&&row.month.startsWith('2023-04')))};
    const card=citationContent(analyze(reduced,'M15+',config),config,reduced);
    expect(card.manifest.sameMonthsLastYear.before.speed).toBeNull();
    expect(card.manifest.sameMonthsLastYear.rawChangePct).toBeNull();
    expect(card.context).toContain('incomplete');
  });
  it('reconstructs every setting and source reference from the printed identifier',()=>{
    const config={...DEFAULT_CONFIG,method:'control' as const,window:12 as const,warningDays:0 as const,
      control:'B49',day:'2' as const,period:'Off-Peak' as const};
    const id=citationID('M15+',config,sourceHash)!;
    expect(readCitationID('?c='+id)).toEqual({route:'M15+',config,sourcePrefix:sourceHash.slice(0,12)});
    expect(readCitationID('?c='+id+'extra')).toBeNull();
    expect(citationID('M15+',config,'truncated')).toBeNull();
  });
  it('writes standard uncompressed UTF-8 iTXt before IEND with the full description and manifest',async()=>{
    const pngBase=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC','base64');
    const caption='7.43 mph · March–May. It does not show what caused the change.';
    const url='https://example.test/?view=audit';
    const blob=await annotateCitationPNG(new Blob([pngBase]),caption,url,{sourceSha256:sourceHash,caption});
    const bytes=Buffer.from(await blob.arrayBuffer()),fields=new Map<string,string>();
    for(let p=8;p<bytes.length;){
      const n=bytes.readUInt32BE(p),type=bytes.toString('ascii',p+4,p+8),data=bytes.subarray(p+8,p+8+n);
      if(type==='iTXt'){
        const split=data.indexOf(0);expect([...data.subarray(split,split+5)]).toEqual([0,0,0,0,0]);
        fields.set(data.toString('ascii',0,split),data.toString('utf8',split+5));
      }
      p+=12+n;
    }
    expect(fields.get('Description')).toBe(caption);
    expect(fields.get('StudyURL')).toBe(url);
    expect(JSON.parse(fields.get('CitationManifest')!)).toEqual({caption,sourceSha256:sourceHash});
    expect(bytes.subarray(-12)).toEqual(pngBase.subarray(-12));
  });
});
