import {checksum} from './export';
import {validateSnapshot,normalizeRoute} from './analysis';
import {COHORT,studyRoutes,CONTROLS,type Study,type Config,type Cost} from './types';

function configIsValid(c:unknown):c is Config {
 if(!c||typeof c!=='object'||Array.isArray(c))return false;
 const v=c as Config;
 return [3,6,12].includes(v.window)&&['1','2'].includes(v.day)&&['All','Peak','Off-Peak'].includes(v.period)&&['before_after','year_matched','control'].includes(v.method)&&CONTROLS.includes(v.control)&&[0,60].includes(v.warningDays);
}
export async function validateStudy(input:unknown):Promise<Study>{
 if(!input||typeof input!=='object')throw new Error('Choose the study.json file from a Bus Dividend archive.');
 const s=input as Study;
 if(typeof s.id!=='string'||!s.id||s.id.length>120||typeof s.title!=='string'||!s.title.trim()||s.title.length>120||typeof s.note!=='string'||s.note.length>4000||typeof s.createdAt!=='string'||!Number.isFinite(Date.parse(s.createdAt))||!configIsValid(s.config))throw new Error('This study has invalid title, notes, dates, route, or comparison settings.');
 const snapshot=validateSnapshot(s.snapshot);
 const routes=studyRoutes(snapshot);
 if(!routes.includes(s.route))throw new Error('The saved route is invalid for its source register.');
 if(!snapshot.study_routes&&!COHORT.every(route=>snapshot.speed_rows.some(row=>normalizeRoute(row.route_id)===route)))throw new Error('The study must include all ten study routes.');
 const boroughs=new Set(['All boroughs',...snapshot.speed_rows.map(r=>r.borough)]);
 if(!boroughs.has(s.borough)||!s.costs||typeof s.costs!=='object'||Array.isArray(s.costs))throw new Error('This study has invalid borough or cost assumptions.');
 for(const [route,v]of Object.entries(s.costs)){
  const c=v as Cost;
  if(!routes.includes(route)||!c||!Number.isFinite(c.annualCost)||c.annualCost<=0||c.annualCost>1e10||typeof c.note!=='string'||c.note.length>1000)throw new Error('This study has an invalid cost assumption.');
 }
 if(typeof s.checksum!=='string'||!/^[a-f0-9]{64}$/.test(s.checksum)||await checksum(snapshot)!==s.checksum)throw new Error('The source fingerprint does not match this study. Use an unchanged study.json export. Your current work has not been replaced.');
 return {...s,snapshot};
}
